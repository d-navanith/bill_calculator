from fastapi import APIRouter, Depends
from fastapi.responses import PlainTextResponse
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..models import Bill
from ..services.sheets_sync import build_formula_tsv, sheets_sync

router = APIRouter(prefix="/api/sheets", tags=["Google Sheets Automation"])


@router.get("/status")
def get_sheets_status():
    return {
        "sheet_id": settings.google_sheet_id or None,
        "tab_name": settings.google_sheet_tab_name,
        "sheet_url": settings.google_sheet_url,
        "auto_sync_enabled": settings.google_sheet_auto_sync,
        "api_ready": settings.is_google_sheets_configured,
    }


@router.post("/sync")
def trigger_sheets_sync(db: Session = Depends(get_db)):
    return sheets_sync.sync_all_bills(db)


@router.get("/export/formulas-tsv", response_class=PlainTextResponse)
def export_formulas_tsv(db: Session = Depends(get_db)):
    bills = db.query(Bill).order_by(Bill.entry_timestamp.asc(), Bill.id.asc()).all()
    return build_formula_tsv(bills)
