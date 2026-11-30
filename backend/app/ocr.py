import base64
import csv
import io
import ipaddress
import os
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Literal

import fitz
from fastapi import (
    APIRouter,
    File,
    Form,
    HTTPException,
    Request,
    UploadFile,
    status,
)
from pydantic import BaseModel

from backend.app.extraction import (
    CONFIDENCE_THRESHOLD_NOTICE,
    FieldCandidate,
    parse_field_candidates,
)

MAX_UPLOAD_BYTES = 10 * 1024 * 1024
MAX_PAGES = 20
MAX_PAGE_DIMENSION_POINTS = 1440
MAX_OCR_RENDER_EDGE = 2500
MAX_PREVIEW_EDGE = 900
MAX_PREVIEW_BYTES = 8 * 1024 * 1024
TESSERACT_TIMEOUT_SECONDS = 20
MIN_TEXT_LAYER_WORDS = 20
Y_TOLERANCE = 0.006

router = APIRouter(tags=["local-synthetic-ocr"])


class BoundingBox(BaseModel):
    x: float
    y: float
    width: float
    height: float


class OcrWord(BaseModel):
    line_id: str
    text: str
    confidence: float | None
    source_bounds: BoundingBox


class OcrPage(BaseModel):
    page_number: int
    status: Literal["text-detected", "no-text-detected"]
    text: str
    average_word_confidence: float | None
    words: list[OcrWord]
    preview_data_url: str
    preview_width: int
    preview_height: int


class LocalOcrResult(BaseModel):
    mode: Literal["local-synthetic-ocr"]
    data_notice: Literal["synthetic-demo-only"]
    processing_notice: str
    confidence_threshold_notice: str
    page_count: int
    pages: list[OcrPage]
    candidates: list[FieldCandidate]


def _tesseract_tsv(image_png: bytes) -> str:
    if shutil.which("tesseract") is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Local Tesseract OCR is not installed or is not available on "
                "the backend PATH."
            ),
        )

    try:
        result = subprocess.run(
            [
                "tesseract",
                "stdin",
                "stdout",
                "--psm",
                "6",
                "-l",
                "eng",
                "tsv",
            ],
            input=image_png,
            capture_output=True,
            timeout=TESSERACT_TIMEOUT_SECONDS,
            check=False,
        )
    except subprocess.TimeoutExpired as error:
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="OCR timed out while processing a page.",
        ) from error
    except OSError as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The local OCR process could not be started.",
        ) from error

    if result.returncode != 0:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Local OCR could not process a page.",
        )

    return result.stdout.decode("utf-8", errors="replace")


def _parse_tesseract_tsv(
    tsv: str,
    image_width: int,
    image_height: int,
) -> tuple[str, list[OcrWord], float | None]:
    reader = csv.DictReader(io.StringIO(tsv), delimiter="\t")
    words: list[OcrWord] = []
    confidences: list[float] = []

    try:
        for row in reader:
            if row["level"] != "5":
                continue

            text = row["text"].strip()
            if not text:
                continue

            confidence_value = float(row["conf"])
            confidence = round(confidence_value, 2) if confidence_value >= 0 else None
            if confidence is not None:
                confidences.append(confidence)

            left = int(row["left"])
            top = int(row["top"])
            width = int(row["width"])
            height = int(row["height"])
            words.append(
                OcrWord(
                    line_id="",
                    text=text,
                    confidence=confidence,
                    source_bounds=BoundingBox(
                        x=max(0.0, min(1.0, left / image_width)),
                        y=max(0.0, min(1.0, top / image_height)),
                        width=max(0.0, min(1.0, width / image_width)),
                        height=max(0.0, min(1.0, height / image_height)),
                    ),
                )
            )
    except (KeyError, ValueError, ZeroDivisionError) as error:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Local OCR returned an invalid response.",
        ) from error

    text = _rows_from_words(words)
    average_confidence = (
        round(sum(confidences) / len(confidences), 2) if confidences else None
    )
    return text, words, average_confidence


def _rows_from_words(words: list[OcrWord]) -> str:
    """Group words into visual rows by vertical position, left to right."""
    ordered = sorted(words, key=lambda word: word.source_bounds.y)
    rows: list[list[OcrWord]] = []
    for word in ordered:
        center = word.source_bounds.y + word.source_bounds.height / 2
        if rows:
            last = rows[-1]
            last_center = sum(
                item.source_bounds.y + item.source_bounds.height / 2
                for item in last
            ) / len(last)
            if abs(center - last_center) <= Y_TOLERANCE:
                last.append(word)
                continue
        rows.append([word])

    ordered_rows: list[OcrWord] = []
    row_text: list[str] = []
    for row_index, row in enumerate(rows, start=1):
        left_to_right = sorted(row, key=lambda word: word.source_bounds.x)
        line_id = f"visual-row-{row_index}"
        for word in left_to_right:
            word.line_id = line_id
        ordered_rows.extend(left_to_right)
        row_text.append(" ".join(word.text for word in left_to_right))

    words[:] = ordered_rows
    return "\n".join(row_text)


def _validated_page_rect(page: fitz.Page) -> fitz.Rect:
    rectangle = page.rect
    if (
        rectangle.width <= 0
        or rectangle.height <= 0
        or rectangle.width > MAX_PAGE_DIMENSION_POINTS
        or rectangle.height > MAX_PAGE_DIMENSION_POINTS
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="A PDF page has unsupported dimensions.",
        )
    return rectangle


def _render_page_preview(page: fitz.Page) -> tuple[bytes, int, int]:
    rectangle = _validated_page_rect(page)
    preview_scale = min(
        1.0,
        MAX_PREVIEW_EDGE / max(rectangle.width, rectangle.height),
    )
    preview_pixmap = page.get_pixmap(
        matrix=fitz.Matrix(preview_scale, preview_scale),
        alpha=False,
    )
    return (
        preview_pixmap.tobytes("jpg", jpg_quality=55),
        preview_pixmap.width,
        preview_pixmap.height,
    )


def _render_ocr_page(page: fitz.Page) -> tuple[bytes, int, int]:
    rectangle = _validated_page_rect(page)
    scale = min(
        200 / 72,
        MAX_OCR_RENDER_EDGE / max(rectangle.width, rectangle.height),
    )
    pixmap = page.get_pixmap(matrix=fitz.Matrix(scale, scale), alpha=False)
    return pixmap.tobytes("png"), pixmap.width, pixmap.height


def _text_layer_page(page: fitz.Page) -> tuple[str, list[OcrWord]] | None:
    """Read embedded text when at least 20 non-empty words are available."""
    rect = page.rect
    raw_words = [
        word
        for word in page.get_text("words")
        if word[4].strip()
    ]  # (x0, y0, x1, y1, word, block, line, wordno)
    if (
        len(raw_words) < MIN_TEXT_LAYER_WORDS
        or rect.width <= 0
        or rect.height <= 0
    ):
        return None

    words: list[OcrWord] = []
    for x0, y0, x1, y1, text, _, _, _ in raw_words:
        text = text.strip()
        words.append(
            OcrWord(
                line_id="",
                text=text,
                confidence=None,  # embedded text has no OCR confidence
                source_bounds=BoundingBox(
                    x=max(0.0, min(1.0, (x0 - rect.x0) / rect.width)),
                    y=max(0.0, min(1.0, (y0 - rect.y0) / rect.height)),
                    width=max(0.0, min(1.0, (x1 - x0) / rect.width)),
                    height=max(0.0, min(1.0, (y1 - y0) / rect.height)),
                ),
            )
        )
    return _rows_from_words(words), words


async def extract_synthetic_pdf(
    upload: UploadFile,
    synthetic_confirmation: bool,
) -> LocalOcrResult:
    if not synthetic_confirmation:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Confirm that the file is fictional and contains no personal data.",
        )

    with tempfile.TemporaryDirectory(prefix="carelens-ocr-") as temp_dir:
        source_path = Path(temp_dir) / "report.pdf"
        total_bytes = 0
        header = b""

        with source_path.open("xb") as target:
            while chunk := await upload.read(64 * 1024):
                total_bytes += len(chunk)
                if total_bytes > MAX_UPLOAD_BYTES:
                    raise HTTPException(
                        status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                        detail="The PDF must be 10 MB or smaller.",
                    )
                if len(header) < 5:
                    header += chunk[: 5 - len(header)]
                target.write(chunk)

        if total_bytes == 0 or not header.startswith(b"%PDF-"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Upload a valid PDF document.",
            )

        try:
            document = fitz.open(source_path)
        except (fitz.FileDataError, fitz.EmptyFileError) as error:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="The uploaded document is not a readable PDF.",
            ) from error

        with document:
            if document.is_encrypted:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Encrypted PDFs are not supported.",
                )
            if document.page_count < 1:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="The PDF contains no pages.",
                )
            if document.page_count > MAX_PAGES:
                raise HTTPException(
                    status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                    detail="The PDF must contain 20 pages or fewer.",
                )

            pages: list[OcrPage] = []
            total_preview_bytes = 0
            for page_index in range(document.page_count):
                page = document.load_page(page_index)
                layer = _text_layer_page(page)
                preview_jpeg, preview_width, preview_height = (
                    _render_page_preview(page)
                )
                total_preview_bytes += len(preview_jpeg)
                if total_preview_bytes > MAX_PREVIEW_BYTES:
                    raise HTTPException(
                        status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                        detail=(
                            "The rendered previews are too large. Try a PDF "
                            "with fewer pages or smaller page dimensions."
                        ),
                    )

                if layer is not None:
                    text, words = layer
                    average_confidence = None
                else:
                    ocr_png, image_width, image_height = _render_ocr_page(page)
                    tsv = _tesseract_tsv(ocr_png)
                    text, words, average_confidence = _parse_tesseract_tsv(
                        tsv, image_width, image_height
                    )
                pages.append(
                    OcrPage(
                        page_number=page_index + 1,
                        status="text-detected" if text else "no-text-detected",
                        text=text,
                        average_word_confidence=average_confidence,
                        words=words,
                        preview_data_url=(
                            "data:image/jpeg;base64,"
                            + base64.b64encode(preview_jpeg).decode("ascii")
                        ),
                        preview_width=preview_width,
                        preview_height=preview_height,
                    )
                )

    return LocalOcrResult(
        mode="local-synthetic-ocr",
        data_notice="synthetic-demo-only",
        processing_notice=(
            "OCR transcription only; unverified and not clinical advice. "
            "This local demo does not save the uploaded PDF or call an AI service."
        ),
        confidence_threshold_notice=CONFIDENCE_THRESHOLD_NOTICE,
        page_count=len(pages),
        pages=pages,
        candidates=parse_field_candidates(pages),
    )


@router.post(
    "/demo/ocr",
    response_model=LocalOcrResult,
    summary="Extract text from a temporary synthetic PDF",
    description=(
        "Local development demo only. Requires confirmation that the document "
        "is fictional and contains no personal data. Embedded PDF text is used "
        "when available; local Tesseract handles short or image-only pages. "
        "The file is processed temporarily, not persisted, and not sent to AI."
    ),
)
async def ocr_synthetic_report(
    request: Request,
    file: UploadFile = File(...),
    synthetic_confirmation: bool = Form(...),
) -> LocalOcrResult:
    if os.environ.get("CARELEN_ENABLE_LOCAL_SYNTHETIC_OCR") != "1":
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="The local synthetic OCR demo is disabled.",
        )

    client = request.client
    try:
        is_loopback = (
            client is not None
            and ipaddress.ip_address(client.host).is_loopback
        )
    except ValueError:
        is_loopback = False

    if not is_loopback:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="The local synthetic OCR demo only accepts loopback requests.",
        )

    return await extract_synthetic_pdf(file, synthetic_confirmation)
