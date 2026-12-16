import csv
import io
from datetime import date

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..schemas import (
    BILL_CATEGORIES,
    BILL_STATUSES,
    DECISION_OPTIONS,
    BillCreate,
    BillResponse,
    BillUpdate,
    UploadExtractResponse,
)
from ..models import User
from ..services.ai_extractor import extract_bill_with_ai
from ..services.auth_service import get_optional_user, log_audit
from ..services.bill_service import (
    check_duplicate_bill,
    create_bill,
    delete_bill,
    get_calendar_month_summary,
    list_bills,
    update_bill,
)
from ..services.category_service import list_categories
from ..services.drive_storage import drive_storage
from ..services.sheets_sync import sheets_sync

router = APIRouter(prefix="/api/bills", tags=["Bills"])

ALLOWED_MIME_TYPES = {
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/heic",
    "application/pdf",
}


@router.get("/meta")
def get_bill_metadata():
    return {
        "categories": BILL_CATEGORIES,
        "statuses": BILL_STATUSES,
        "decisions": DECISION_OPTIONS,
        "currency": "LKR",
        "timezone": "Asia/Colombo",
    }


@router.post("/upload-extract", response_model=UploadExtractResponse)
async def upload_and_extract_bill(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    mime_type = file.content_type or "application/octet-stream"
    if mime_type not in ALLOWED_MIME_TYPES:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type '{mime_type}'. Allowed: PDF, JPG, PNG, WebP, HEIC.",
        )

    file_bytes = await file.read()
    if not file_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    # 1. Store original file in Google Drive (or local vault fallback)
    stored = drive_storage.upload_bill(file_bytes, file.filename or "bill", mime_type)

    # 2. Extract bill fields using Gemini 4 Hydrogen with live company categories
    cat_names = [c.name for c in list_categories(db)]
    extracted, ai_used, ai_warning = extract_bill_with_ai(
        file_bytes, mime_type, file_name=file.filename or "bill", allowed_categories=cat_names
    )

    # 3. Check for possible duplicates
    parsed_date: date | None = None
    if extracted.bill_date:
        try:
            parsed_date = date.fromisoformat(extracted.bill_date)
        except ValueError:
            parsed_date = None

    dup_warning = check_duplicate_bill(
        db,
        vendor_name=extracted.vendor_name,
        invoice_number=extracted.invoice_number,
        total_amount=extracted.total_amount,
        bill_date=parsed_date,
    )

    return UploadExtractResponse(
        extracted=extracted,
        file_name=stored["file_name"],
        file_mime_type=mime_type,
        storage_provider=stored["storage_provider"],
        drive_file_id=stored["drive_file_id"],
        file_url=stored["file_url"],
        ai_used=ai_used,
        ai_warning=ai_warning,
        duplicate_warning=dup_warning,
    )


@router.get("/calendar")
def get_calendar_summary(
    year: int = Query(...),
    month: int = Query(..., ge=1, le=12),
    category: str | None = Query(default=None),
    status: str | None = Query(default=None),
    db: Session = Depends(get_db),
):
    return {
        "year": year,
        "month": month,
        "days": get_calendar_month_summary(db, year, month, category=category, status=status),
    }


@router.get("", response_model=list[BillResponse])
def get_bills(
    year: int | None = Query(default=None),
    month: int | None = Query(default=None, ge=1, le=12),
    day: date | None = Query(default=None),
    category: str | None = Query(default=None),
    status: str | None = Query(default=None),
    vendor: str | None = Query(default=None),
    search: str | None = Query(default=None),
    db: Session = Depends(get_db),
):
    return list_bills(
        db,
        year=year,
        month=month,
        day=day,
        category=category,
        status=status,
        vendor=vendor,
        search=search,
    )


@router.post("", response_model=BillResponse, status_code=201)
def create_new_bill(
    payload: BillCreate,
    user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    bill = create_bill(db, payload)
    log_audit(
        db,
        action="CREATE_BILL",
        entity="bill",
        details=f"Added bill #{bill.id}: {bill.vendor_name} ({bill.category}) - Rs. {bill.total_amount:,.2f}",
        user=user,
    )
    if settings.google_sheet_auto_sync and settings.is_google_sheets_configured:
        sheets_sync.sync_all_bills(db)
    return bill


@router.patch("/{bill_id}", response_model=BillResponse)
def patch_bill(
    bill_id: int,
    payload: BillUpdate,
    user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    updated = update_bill(db, bill_id, payload)
    if not updated:
        raise HTTPException(status_code=404, detail="Bill not found")
    log_audit(
        db,
        action="UPDATE_BILL",
        entity="bill",
        details=f"Updated bill #{bill_id} ({updated.vendor_name}) — status={updated.status}, decision={updated.decision}, category={updated.category}",
        user=user,
    )
    if settings.google_sheet_auto_sync and settings.is_google_sheets_configured:
        sheets_sync.sync_all_bills(db)
    return updated


@router.delete("/{bill_id}")
def remove_bill(
    bill_id: int,
    user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    ok = delete_bill(db, bill_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Bill not found")
    log_audit(db, action="DELETE_BILL", entity="bill", details=f"Deleted bill #{bill_id}", user=user)
    return {"deleted": True, "id": bill_id}


@router.get("/export/csv")
def export_bills_csv(
    year: int | None = Query(default=None),
    month: int | None = Query(default=None, ge=1, le=12),
    db: Session = Depends(get_db),
):
    bills = list_bills(db, year=year, month=month)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "No",
            "Entry Date & Time (SLST)",
            "Bill Date",
            "Invoice No",
            "Category",
            "Vendor / Company",
            "Item / Description",
            "Qty",
            "Subtotal (LKR)",
            "Tax (LKR)",
            "Total Cost (LKR)",
            "Status",
            "Decision",
            "Checker",
            "Storage",
            "Bill File Link",
        ]
    )
    for idx, b in enumerate(bills, start=1):
        writer.writerow(
            [
                idx,
                b.entry_timestamp.strftime("%Y-%m-%d %H:%M:%S"),
                b.bill_date.isoformat() if b.bill_date else "",
                b.invoice_number or "",
                b.category,
                b.vendor_name,
                b.item_summary,
                b.quantity,
                f"{b.subtotal:.2f}",
                f"{b.tax_amount:.2f}",
                f"{b.total_amount:.2f}",
                b.status,
                b.decision,
                b.checker,
                b.storage_provider,
                b.file_url or "",
            ]
        )

    buf.seek(0)
    filename = f"bill_log_{year or 'all'}_{month or 'all'}.csv"
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
