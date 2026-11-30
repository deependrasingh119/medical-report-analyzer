import fitz

ROWS = [
    ("Hemoglobin", "13.4", "g/dL", "12.0-16.0"),
    ("WBC Count", "7200", "/uL", "4000-11000"),
    ("Platelets", "250000", "/uL", "150000-410000"),
    ("RBC Count", "4.7", "million/uL", "4.2-5.4"),
    ("Hematocrit", "41", "%", "36-46"),
    ("Glucose Fasting", "92", "mg/dL", "70-99"),
    ("Creatinine", "0.9", "mg/dL", "0.6-1.2"),
    ("Cholesterol Total", "185", "mg/dL", "0-200"),
]


def build(path: str, scanned: bool = False) -> None:
    document = fitz.open()
    page = document.new_page(width=595, height=842)
    page.insert_text(
        (50, 60), "SAMPLE DIAGNOSTICS LAB - SYNTHETIC REPORT", fontsize=14
    )
    page.insert_text(
        (50, 82),
        "Patient: DEMO PATIENT (fictional)   Date: 01-01-2026",
        fontsize=10,
    )
    page.insert_text(
        (50, 120), "Test Value Unit Reference-Interval", fontsize=10
    )
    y = 145
    for name, value, unit, reference_interval in ROWS:
        page.insert_text(
            (50, y),
            f"{name} {value} {unit} {reference_interval}",
            fontsize=11,
        )
        y += 24
    page.insert_text(
        (50, y + 30),
        "Fictional data for software demonstration only.",
        fontsize=9,
    )

    if scanned:
        pixmap = page.get_pixmap(dpi=200, alpha=False)
        image = pixmap.tobytes("jpeg", jpg_quality=85)
        flattened = fitz.open()
        flattened_page = flattened.new_page(width=595, height=842)
        flattened_page.insert_image(flattened_page.rect, stream=image)
        flattened.save(path)
        flattened.close()
        document.close()
    else:
        document.save(path)
        document.close()


if __name__ == "__main__":
    build("sample_lab_report.pdf")
    build("sample_lab_report_scanned.pdf", scanned=True)
    print("Created sample_lab_report.pdf and sample_lab_report_scanned.pdf")
