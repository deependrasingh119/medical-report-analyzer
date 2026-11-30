import re
from collections.abc import Sequence
from typing import Literal, Protocol

from pydantic import BaseModel

PLACEHOLDER_MIN_CONFIDENCE = 80.0
CONFIDENCE_THRESHOLD_NOTICE = (
    "The 80% OCR cutoff is an unvalidated prototype placeholder, not a "
    "clinical threshold."
)

_NUMBER_PATTERN = re.compile(r"(?<![\w.])[+-]?\d+(?:[.,]\d+)?")
_INTERVAL_PATTERN = re.compile(
    r"(?<![\w.])[+-]?\d+(?:[.,]\d+)?\s*(?:-|–|—|to)\s*"
    r"[+-]?\d+(?:[.,]\d+)?",
    re.IGNORECASE,
)
_AMBIGUOUS_PATTERN = re.compile(r"[�|]|\b[Il]\d|\d[Il]\b")
_NON_UNIT_TOKENS = {"h", "l", "high", "low", "!", "*", "↑", "↓"}


class BoundsLike(Protocol):
    x: float
    y: float
    width: float
    height: float


class WordLike(Protocol):
    line_id: str
    text: str
    confidence: float | None
    source_bounds: BoundsLike | None


class PageLike(Protocol):
    page_number: int
    words: Sequence[WordLike]


class CandidateBounds(BaseModel):
    x: float
    y: float
    width: float
    height: float


class FieldCandidate(BaseModel):
    candidate_id: str
    raw_text: str
    test_name: str | None
    value: str | None
    unit: str | None
    reference_interval: str | None
    page_number: int
    source_bounds: CandidateBounds | None
    source_word_bounds: list[CandidateBounds]
    confidence: float | None
    status: Literal["needs-review", "unverified"]
    reasons: list[str]


def _combined_bounds(words: Sequence[WordLike]) -> CandidateBounds | None:
    if not words or any(word.source_bounds is None for word in words):
        return None

    bounds = [word.source_bounds for word in words]
    left = min(bound.x for bound in bounds if bound is not None)
    top = min(bound.y for bound in bounds if bound is not None)
    right = max(
        bound.x + bound.width for bound in bounds if bound is not None
    )
    bottom = max(
        bound.y + bound.height for bound in bounds if bound is not None
    )
    return CandidateBounds(
        x=left,
        y=top,
        width=right - left,
        height=bottom - top,
    )


def _word_bounds(words: Sequence[WordLike]) -> list[CandidateBounds]:
    return [
        CandidateBounds(
            x=word.source_bounds.x,
            y=word.source_bounds.y,
            width=word.source_bounds.width,
            height=word.source_bounds.height,
        )
        for word in words
        if word.source_bounds is not None
    ]


def _candidate_fields(
    raw_text: str,
) -> tuple[str | None, str | None, str | None, str | None]:
    interval_match = _INTERVAL_PATTERN.search(raw_text)
    result_match = next(
        (
            match
            for match in _NUMBER_PATTERN.finditer(raw_text)
            if interval_match is None or match.start() < interval_match.start()
        ),
        None,
    )
    if result_match is None:
        test_name = (
            raw_text[: interval_match.start()]
            if interval_match is not None
            else raw_text
        )
        return (
            test_name.strip(" \t:;,.|") or None,
            None,
            None,
            interval_match.group().strip() if interval_match is not None else None,
        )

    test_name = raw_text[: result_match.start()].strip(" \t:;,.|")
    tail = raw_text[result_match.end() :]
    interval_match = _INTERVAL_PATTERN.search(tail)

    reference_interval: str | None = None
    if interval_match is not None:
        reference_interval = interval_match.group().strip()
        unit_text = tail[: interval_match.start()].strip(" \t:;,")
    else:
        unit_text = tail.strip(" \t:;,")

    unit_token = unit_text.split(maxsplit=1)[0].strip(" ,;:") if unit_text else ""
    unit = (
        unit_token
        if unit_token and unit_token.casefold() not in _NON_UNIT_TOKENS
        else None
    )

    return (
        test_name or None,
        result_match.group().strip(),
        unit,
        reference_interval,
    )


def parse_field_candidates(
    pages: Sequence[PageLike],
) -> list[FieldCandidate]:
    candidates: list[FieldCandidate] = []

    for page in pages:
        lines: dict[str, list[WordLike]] = {}
        for word in page.words:
            lines.setdefault(word.line_id, []).append(word)

        for line_index, words in enumerate(lines.values(), start=1):
            raw_text = " ".join(word.text.strip() for word in words).strip()
            if not (
                _NUMBER_PATTERN.search(raw_text)
                or _INTERVAL_PATTERN.search(raw_text)
            ):
                continue

            test_name, value, unit, reference_interval = _candidate_fields(
                raw_text
            )
            confidence_values = [
                word.confidence
                for word in words
                if word.confidence is not None
            ]
            confidence = (
                round(sum(confidence_values) / len(confidence_values), 2)
                if confidence_values
                else None
            )
            source_bounds = _combined_bounds(words)
            source_word_bounds = _word_bounds(words)
            reasons: list[str] = []

            if (
                confidence is not None
                and confidence < PLACEHOLDER_MIN_CONFIDENCE
            ):
                reasons.append("below-unvalidated-confidence-placeholder")
            if test_name is None:
                reasons.append("test-name-missing-or-unreadable")
            if value is None:
                reasons.append("value-missing-or-unreadable")
            if unit is None:
                reasons.append("unit-missing-or-unreadable")
            if reference_interval is None:
                reasons.append("reference-interval-missing-or-unreadable")
            if _AMBIGUOUS_PATTERN.search(raw_text):
                reasons.append("ambiguous-characters")
            if source_bounds is None:
                reasons.append("source-location-unavailable")

            candidates.append(
                FieldCandidate(
                    candidate_id=f"page-{page.page_number}-line-{line_index}",
                    raw_text=raw_text,
                    test_name=test_name,
                    value=value,
                    unit=unit,
                    reference_interval=reference_interval,
                    page_number=page.page_number,
                    source_bounds=source_bounds,
                    source_word_bounds=source_word_bounds,
                    confidence=confidence,
                    status="needs-review" if reasons else "unverified",
                    reasons=reasons or ["manual-verification-required"],
                )
            )

    return candidates
