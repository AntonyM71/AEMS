import logging
import os
import types
from datetime import date
from io import BytesIO
from pathlib import Path
from typing import Any
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from fpdf import FPDF
from PIL import Image
from sqlalchemy.orm import Session

from app.competition_management.competition_management import (
    ImageKind,
    get_competition_image,
)
from app.scoring.customScoringEndpoints import (
    HeatInfoResponse,
    HeatScoresResponse,
    PhaseScoresResponse,
    calculate_heat_scores_response,
    calculate_phase_scores,
    get_heat_info_logic,
)
from db.client import get_transaction_session
from db.models import Competition, Event, Heat, Phase

pdf_router = APIRouter(tags=["pdf generation"])

FIRST_NAME_HEADER = "First Name"
LAST_NAME_HEADER = "Last Name"

font_directory = Path("./fonts/")
BRAND_FONT = "inter-tight"
_FOOTER_Y_FROM_BOTTOM_MM = -15
_TITLE_ROW_HEIGHT_MM = 10
_LOGO_HEIGHT_MM = 7.5
_LOGO_MAX_WIDTH_MM = 60
_LOGO_GAP_MM = 2
_SIGNATURE_BLOCK_WIDTH_MM = 70
_SIGNATURE_HEIGHT_MM = 20
_SIGNATURE_GAP_ABOVE_MM = 8
_SIGNATURE_LABEL_HEIGHT_MM = 6


class BrandPDF(FPDF):
    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)
        self.add_fonts()

    def add_fonts(self) -> None:
        if "PYTEST_CURRENT_TEST" not in os.environ:
            for style, file in [
                ("", "InterTight-Light.ttf"),
                ("B", "InterTight-Medium.ttf"),
                ("I", "InterTight-LightItalic.ttf"),
                ("BI", "InterTight-MediumItalic.ttf"),
            ]:
                self.add_font(
                    BRAND_FONT, style=style, fname=Path(font_directory, file).as_posix()
                )
            self.set_font(family=BRAND_FONT, style="", size=12)
        else:
            self.set_font(family="Helvetica", style="", size=12)


def sanitize_filename(filename: str) -> str:
    """Make a user-supplied name safe to drop into a Content-Disposition header.

    Removes control characters (CR/LF would allow header injection) and the
    characters that are invalid in filenames or act as header-parameter
    delimiters (`;`, `,`).
    """
    filename = "".join(c for c in filename if ord(c) >= 32 and ord(c) != 127)
    filename = filename.strip(". ")
    # `;` and `,` are Content-Disposition parameter/value delimiters (RFC 6266);
    # the rest are invalid in filenames on common filesystems.
    invalid_chars = '<>:"/\\|?*;,'
    for char in invalid_chars:
        filename = filename.replace(char, "_")
    return filename


def get_footer_text() -> str:
    return "Athlete Event Management System - Enquiries: kayak.freestyle.app@gmail.com"


def fit_image(image: bytes, max_width: float, max_height: float) -> tuple[float, float]:
    """The largest (width, height) within the bounds that keeps the aspect ratio."""
    with Image.open(BytesIO(image)) as opened:
        aspect_ratio = opened.width / opened.height
    width = min(max_height * aspect_ratio, max_width)
    return width, width / aspect_ratio


def draw_logo(pdf: FPDF, logo: bytes) -> float:
    """Draw the logo at the top right of the title row; return the width it takes."""
    width, height = fit_image(logo, _LOGO_MAX_WIDTH_MM, _LOGO_HEIGHT_MM)
    pdf.image(
        BytesIO(logo),
        x=pdf.w - pdf.r_margin - width,
        y=pdf.t_margin + (_TITLE_ROW_HEIGHT_MM - height) / 2,
        w=width,
        h=height,
    )
    return width + _LOGO_GAP_MM


def draw_title_row(pdf: FPDF, title: str, logo: bytes | None) -> None:
    """Centre the title on the page, clear of the logo, shrinking it to fit."""
    logo_width = draw_logo(pdf, logo) if logo else 0
    title_width = pdf.epw - 2 * logo_width
    text_width = pdf.get_string_width(title)
    if text_width > title_width:
        pdf.set_font(size=pdf.font_size_pt * title_width / text_width)
    pdf.set_x(pdf.l_margin + logo_width)
    pdf.cell(
        title_width,
        _TITLE_ROW_HEIGHT_MM,
        text=title,
        align="C",
        new_x="LMARGIN",
        new_y="NEXT",
    )


def phase_pdf_header(
    pdf: FPDF,
    competition_metadata: Competition,
    event_metadata: Event,
    phase_metadata: Phase,
    logo: bytes | None,
) -> None:
    def header(self: FPDF) -> None:
        pdf.set_font(size=24)
        draw_title_row(
            pdf,
            f"{competition_metadata.name},{event_metadata.name}, {phase_metadata.name} Scores",
            logo,
        )
        pdf.set_font(size=12)
        pdf.cell(
            0,
            10,
            text=f"Competition: {competition_metadata.name}",
            align="L",
            new_x="LMARGIN",
        )
        pdf.cell(0, 10, text=f"Event: {event_metadata.name}", align="C")
        pdf.cell(
            0,
            10,
            text=f"Phase: {phase_metadata.name}",
            align="R",
            new_x="LMARGIN",
            new_y="NEXT",
        )

        pdf.cell(
            0,
            10,
            text=f"Number of Runs: {phase_metadata.number_of_runs}",
            align="L",
            new_x="LMARGIN",
        )
        pdf.cell(
            0,
            10,
            text=f"Number of Scoring Runs: {phase_metadata.number_of_runs_for_score}",
            align="C",
            new_x="LMARGIN",
        )
        pdf.cell(
            0,
            10,
            text="Bold scores confirmed by chief judge, italic are not.",
            align="R",
            new_x="LMARGIN",
            new_y="NEXT",
        )

    pdf.header = types.MethodType(header, pdf)


def draw_signature_block(pdf: FPDF, signature: bytes | None) -> None:
    """Right-aligned after the content, moved whole onto a new page rather than split.

    Without a stored signature the line is left blank to sign by hand.
    """
    block_height = (
        _SIGNATURE_GAP_ABOVE_MM + _SIGNATURE_HEIGHT_MM + _SIGNATURE_LABEL_HEIGHT_MM
    )
    if pdf.will_page_break(block_height):
        pdf.add_page()
    left = pdf.w - pdf.r_margin - _SIGNATURE_BLOCK_WIDTH_MM
    rule_y = pdf.get_y() + _SIGNATURE_GAP_ABOVE_MM + _SIGNATURE_HEIGHT_MM
    if signature:
        width, height = fit_image(
            signature, _SIGNATURE_BLOCK_WIDTH_MM, _SIGNATURE_HEIGHT_MM
        )
        pdf.image(BytesIO(signature), x=left, y=rule_y - height, w=width, h=height)
    pdf.line(left, rule_y, left + _SIGNATURE_BLOCK_WIDTH_MM, rule_y)
    pdf.set_xy(left, rule_y)
    pdf.set_font(style="", size=12)
    today = date.today()
    pdf.cell(_SIGNATURE_BLOCK_WIDTH_MM / 2, _SIGNATURE_LABEL_HEIGHT_MM, "Chief Judge")
    pdf.cell(
        _SIGNATURE_BLOCK_WIDTH_MM / 2,
        _SIGNATURE_LABEL_HEIGHT_MM,
        f"{today.day} {today:%b %Y}",
        align="R",
    )


def setup_pdf_footer(
    pdf: FPDF, text: str | None = None, *, include_page_numbers: bool = True
) -> FPDF:
    """Must be called right after creating the PDF, before adding any pages."""
    footer_text = text if text is not None else get_footer_text()

    def footer(self: FPDF) -> None:
        self.set_y(_FOOTER_Y_FROM_BOTTOM_MM)

        current_font = self.font_family
        current_style = self.font_style
        current_size = self.font_size

        if (
            "PYTEST_CURRENT_TEST" not in os.environ
            and hasattr(self, "font_family")
            and self.font_family == BRAND_FONT
        ):
            self.set_font(BRAND_FONT, "", 10)
        else:
            self.set_font("Helvetica", "", 10)

        self.cell(0, 5, footer_text, align="L")

        if include_page_numbers:
            self.cell(0, 5, f"Page {self.page_no()}/{{nb}}", align="R")

        self.set_font(current_font, current_style, current_size)

    pdf.footer = types.MethodType(footer, pdf)
    pdf.alias_nb_pages(alias="{nb}")

    return pdf


def create_pdf_response(pdf: FPDF, filename: str) -> Response:
    safe_filename = sanitize_filename(filename)
    ascii_fallback = safe_filename.encode("ascii", "replace").decode().replace("?", "_")
    headers = {
        "Content-Disposition": (
            f'inline; filename="{ascii_fallback}"; '
            f"filename*=UTF-8''{quote(safe_filename)}"
        )
    }
    return Response(
        content=bytes(pdf.output()), media_type="application/pdf", headers=headers
    )


def build_phase_pdf_content(
    pdf: FPDF,
    phase_metadata: Phase,
    phase_scores: PhaseScoresResponse,
) -> None:
    """pdf's header/footer must already be configured."""
    pdf.add_page()

    with pdf.table(
        col_widths=(1, 3, 3, 1, 3, *([2] * phase_metadata.number_of_runs), 2, 3),
        line_height=pdf.font_size * 1.2,
    ) as table:
        header = table.row()
        header.cell("Rank")
        header.cell(FIRST_NAME_HEADER)
        header.cell(LAST_NAME_HEADER)
        header.cell("Bib")
        header.cell("Affiliation")

        for i in range(phase_metadata.number_of_runs):
            header.cell(f"Run {i + 1}")
        header.cell("Total Score")
        header.cell("Notes")

        for athlete in phase_scores.scores:
            row = table.row()
            row.cell(str(athlete.ranking) if athlete.ranking else "-")

            row.cell(athlete.first_name)
            row.cell(athlete.last_name)
            row.cell(str(athlete.bib_number))
            row.cell(athlete.affiliation or "")
            runs_confirmed = []
            for i in range(phase_metadata.number_of_runs):
                runs_confirmed.append(
                    True
                    if i < len(athlete.run_scores) and athlete.run_scores[i].locked
                    else False
                )
                pdf.set_font(
                    style="B"
                    if i < len(athlete.run_scores) and athlete.run_scores[i].locked
                    else "I"
                )
                row.cell(
                    "0"
                    if i >= len(athlete.run_scores)
                    else "DNS"
                    if athlete.run_scores[i].did_not_start
                    else str(athlete.run_scores[i].mean_run_score)
                )
            pdf.set_font(style="B" if all(runs_confirmed) else "I")

            row.cell(
                f"{athlete.total_score:.2f}"
                if athlete.total_score is not None
                else "0.00"
            )
            pdf.set_font("")
            row.cell(athlete.reason if athlete.reason else "")


def build_heat_pdf_page(
    pdf: FPDF,
    heat_info: Heat,
    competition_metadata: Competition,
    heat_athlete_info: list[HeatInfoResponse],
    logo: bytes | None,
) -> None:
    pdf.add_page()
    pdf.set_font(size=24)
    draw_title_row(pdf, f"Competition: {competition_metadata.name}", logo)
    pdf.set_font(size=20)
    pdf.cell(
        0,
        10,
        text=f"Heat: {heat_info.name}",
        align="C",
        new_x="LMARGIN",
        new_y="NEXT",
    )
    pdf.set_font(size=12)

    with pdf.table(col_widths=(3, 3, 3, 1, 3, 3)) as table:
        header = table.row()
        header.cell(FIRST_NAME_HEADER)
        header.cell(LAST_NAME_HEADER)
        header.cell("Event Name")
        header.cell("Bib")
        header.cell("Affiliation")

        header.cell("Previous Round Rank")

        for athlete in heat_athlete_info:
            row = table.row()

            row.cell(athlete.first_name)
            row.cell(athlete.last_name)
            row.cell(athlete.event_name)
            row.cell(str(athlete.bib))
            row.cell(athlete.affiliation or "")
            row.cell(str(athlete.last_phase_rank) if athlete.last_phase_rank else "")


def build_heat_results_pdf_content(
    pdf: FPDF,
    competition: Competition,
    heat_info: Heat,
    heat_scores: HeatScoresResponse,
    max_runs: int,
    logo: bytes | None,
) -> None:
    """pdf's footer must already be configured."""
    pdf.add_page()
    pdf.set_font(size=24)
    draw_title_row(pdf, "Heat Results", logo)
    pdf.set_font(size=20)
    pdf.cell(
        0,
        10,
        text=f"{competition.name}",
        align="L",
        new_x="LMARGIN",
    )

    pdf.cell(
        0,
        10,
        text=f"Heat: {heat_info.name}",
        align="R",
        new_x="LMARGIN",
        new_y="NEXT",
    )
    pdf.set_font(size=12)

    with pdf.table(col_widths=(3, 3, 1, 3, *([2] * max_runs))) as table:
        header = table.row()
        header.cell(FIRST_NAME_HEADER)
        header.cell(LAST_NAME_HEADER)
        header.cell("Bib")
        header.cell("Affiliation")

        for i in range(max_runs):
            header.cell(f"Run: {i + 1}")

        for athlete in heat_scores.scores:
            row = table.row()

            row.cell(athlete.first_name)
            row.cell(athlete.last_name)
            row.cell(str(athlete.bib_number))
            row.cell(athlete.affiliation or "")

            for i in range(max_runs):
                if i < len(athlete.run_scores):
                    style = "B" if athlete.run_scores[i].locked else "I"
                else:
                    style = ""
                pdf.set_font(style=style)
                row.cell(
                    ""
                    if i >= len(athlete.run_scores)
                    else "DNS"
                    if athlete.run_scores[i].did_not_start
                    else str(athlete.run_scores[i].mean_run_score)
                )
            pdf.set_font(style="")


@pdf_router.get("/phase_pdf/{phase_id}", status_code=status.HTTP_200_OK)
def phase_pdf(
    phase_id: str,
    *,
    signed: bool = False,
    db: Session = Depends(get_transaction_session),
) -> Response:
    """With `signed`, the PDF ends with a chief judge signature block."""
    try:
        phase_scores = calculate_phase_scores(phase_id=phase_id, db=db)
        phase_metadata = db.query(Phase).filter(Phase.id == phase_id).one()
        event_metadata = (
            db.query(Event).filter(Event.id == phase_metadata.event_id).one()
        )
        competition_metadata = (
            db.query(Competition)
            .filter(Competition.id == event_metadata.competition_id)
            .one()
        )

        logo = get_competition_image(db, competition_metadata.id, ImageKind.LOGO)
        pdf = BrandPDF(orientation="L", format="A4")
        phase_pdf_header(
            pdf, competition_metadata, event_metadata, phase_metadata, logo
        )
        setup_pdf_footer(pdf, text=None, include_page_numbers=True)
        build_phase_pdf_content(pdf, phase_metadata, phase_scores)
        if signed:
            draw_signature_block(
                pdf,
                get_competition_image(db, competition_metadata.id, ImageKind.SIGNATURE),
            )

        filename = (
            f"{competition_metadata.name} - {event_metadata.name} - "
            f"{phase_metadata.name} results.pdf"
        )
        return create_pdf_response(pdf, filename)

    except Exception as e:
        logging.exception("Error Creating PDF")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(e)
        ) from e


@pdf_router.get("/heat_pdf", status_code=status.HTTP_200_OK)
def heat_pdf(
    heat_ids: list[str] = Query(None),
    db: Session = Depends(get_transaction_session),
) -> Response:
    try:
        if not heat_ids:
            return Response(
                status_code=404, content="Please provide a list of Heat IDs"
            )
        heat_info_list = (
            db.query(Heat).where(Heat.id.in_(heat_ids)).order_by(Heat.name.asc()).all()
        )
        if not heat_info_list or len(heat_info_list) != len(heat_ids):
            return Response(
                status_code=404,
                content="Could not find any heat Info corresponding to provided IDs",
            )

        pdf = BrandPDF(orientation="L", format="A4")
        setup_pdf_footer(pdf, None, include_page_numbers=True)

        for heat_info in heat_info_list:
            competition_metadata = (
                db.query(Competition)
                .filter(Competition.id == heat_info.competition_id)
                .one()
            )
            heat_athlete_info = get_heat_info_logic(heat_id=heat_info.id, db=db)
            logo = get_competition_image(db, competition_metadata.id, ImageKind.LOGO)
            build_heat_pdf_page(
                pdf, heat_info, competition_metadata, heat_athlete_info, logo
            )

        first_competition = (
            db.query(Competition)
            .filter(Competition.id == heat_info_list[0].competition_id)
            .one()
        )
        if len(heat_info_list) == 1:
            filename = (
                f"{first_competition.name} - {heat_info_list[0].name} startlist.pdf"
            )
        else:
            # Multiple heats: indicate count to avoid overly long filenames
            filename = (
                f"{first_competition.name} - {len(heat_info_list)} heats startlist.pdf"
            )

        return create_pdf_response(pdf, filename)

    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(e)
        ) from e


@pdf_router.get("/heat_results_pdf", status_code=status.HTTP_200_OK)
def heat_results_pdf(
    heat_id: str = Query(None),
    db: Session = Depends(get_transaction_session),
) -> Response:
    try:
        if not heat_id:
            return Response(
                status_code=404, content="Please provide a list of Heat IDs"
            )
        heat_scores = calculate_heat_scores_response(heat_id=heat_id, db=db)

        heat_info = db.query(Heat).filter(Heat.id == heat_id).one()

        max_runs = max([len(a.run_scores) for a in heat_scores.scores])
        competition = (
            db.query(Competition)
            .filter(Competition.id == heat_info.competition_id)
            .one()
        )

        pdf = BrandPDF(orientation="L", format="A4")
        setup_pdf_footer(pdf, None, include_page_numbers=True)
        build_heat_results_pdf_content(
            pdf,
            competition,
            heat_info,
            heat_scores,
            max_runs,
            get_competition_image(db, competition.id, ImageKind.LOGO),
        )

        filename = f"{competition.name} - {heat_info.name} results.pdf"
        return create_pdf_response(pdf, filename)

    except Exception as e:
        logging.exception("Error Creating PDF")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(e)
        ) from e
