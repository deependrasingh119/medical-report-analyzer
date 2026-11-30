from dataclasses import dataclass

from backend.app.extraction import (
    CONFIDENCE_THRESHOLD_NOTICE,
    parse_field_candidates,
)


@dataclass(frozen=True)
class Bounds:
    x: float
    y: float
    width: float
    height: float


@dataclass(frozen=True)
class Word:
    line_id: str
    text: str
    confidence: float | None
    source_bounds: Bounds | None


@dataclass(frozen=True)
class Page:
    page_number: int
    words: list[Word]


def _page(
    text: str,
    *,
    confidence: float | None = 96.0,
    page_number: int = 1,
    bounds: bool = True,
) -> Page:
    words = [
        Word(
            line_id="block-1-line-1",
            text=part,
            confidence=confidence,
            source_bounds=(
                Bounds(x=index * 0.1, y=0.2, width=0.08, height=0.02)
                if bounds
                else None
            ),
        )
        for index, part in enumerate(text.split())
    ]
    return Page(page_number=page_number, words=words)


def test_extracts_candidate_fields_and_combines_source_bounds() -> None:
    candidates = parse_field_candidates(
        [_page("Hemoglobin 13.4 g/dL 12.0-16.0")]
    )

    assert len(candidates) == 1
    candidate = candidates[0]
    assert candidate.raw_text == "Hemoglobin 13.4 g/dL 12.0-16.0"
    assert candidate.test_name == "Hemoglobin"
    assert candidate.value == "13.4"
    assert candidate.unit == "g/dL"
    assert candidate.reference_interval == "12.0-16.0"
    assert candidate.page_number == 1
    assert candidate.source_bounds is not None
    assert candidate.source_bounds.x == 0
    assert candidate.source_bounds.y == 0.2
    assert len(candidate.source_word_bounds) == 4
    assert candidate.source_word_bounds[0].x == 0
    assert candidate.status == "unverified"
    assert candidate.reasons == ["manual-verification-required"]


def test_missing_unit_and_interval_are_never_invented() -> None:
    candidate = parse_field_candidates([_page("Hemoglobin 13.4")])[0]

    assert candidate.value == "13.4"
    assert candidate.unit is None
    assert candidate.reference_interval is None
    assert candidate.status == "needs-review"
    assert "unit-missing-or-unreadable" in candidate.reasons
    assert "reference-interval-missing-or-unreadable" in candidate.reasons


def test_missing_value_keeps_reference_range_and_requires_review() -> None:
    candidate = parse_field_candidates(
        [_page("Hemoglobin 12.0-16.0")]
    )[0]

    assert candidate.test_name == "Hemoglobin"
    assert candidate.value is None
    assert candidate.reference_interval == "12.0-16.0"
    assert candidate.status == "needs-review"
    assert "value-missing-or-unreadable" in candidate.reasons


def test_ambiguous_characters_require_review_and_preserve_raw_text() -> None:
    raw_text = "Hemo|globin 13.4 g/dL 12.0-16.0"
    candidate = parse_field_candidates([_page(raw_text)])[0]

    assert candidate.raw_text == raw_text
    assert candidate.test_name == "Hemo|globin"
    assert candidate.status == "needs-review"
    assert "ambiguous-characters" in candidate.reasons


def test_low_confidence_uses_documented_unvalidated_placeholder() -> None:
    candidate = parse_field_candidates(
        [
            _page(
                "Hemoglobin 13.4 g/dL 12.0-16.0",
                confidence=65.0,
            )
        ]
    )[0]

    assert candidate.status == "needs-review"
    assert candidate.confidence == 65.0
    assert "below-unvalidated-confidence-placeholder" in candidate.reasons
    assert "unvalidated prototype placeholder" in CONFIDENCE_THRESHOLD_NOTICE


def test_missing_confidence_does_not_alone_require_review() -> None:
    candidate = parse_field_candidates(
        [_page("Hemoglobin 13.4 g/dL 12.0-16.0", confidence=None)]
    )[0]

    assert candidate.confidence is None
    assert candidate.status == "unverified"
    assert "below-unvalidated-confidence-placeholder" not in candidate.reasons


def test_unavailable_source_bounds_are_not_generated() -> None:
    candidate = parse_field_candidates(
        [_page("Hemoglobin 13.4 g/dL 12.0-16.0", bounds=False)]
    )[0]

    assert candidate.source_bounds is None
    assert "source-location-unavailable" in candidate.reasons


def test_empty_page_returns_no_candidates() -> None:
    assert parse_field_candidates([Page(page_number=1, words=[])]) == []
