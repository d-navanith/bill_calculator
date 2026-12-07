from datetime import date
from decimal import Decimal

from sqlalchemy import extract, func
from sqlalchemy.orm import Session, joinedload

from ..models import Bill, BillLineItem, Vendor, now_slst
from ..schemas import BillCreate, BillUpdate


def get_or_create_vendor(db: Session, vendor_name: str, category_hint: str | None = None) -> Vendor:
    normalized = vendor_name.strip() or "Unknown Vendor"
    vendor = db.query(Vendor).filter(func.lower(Vendor.name) == normalized.lower()).first()
    if vendor:
        return vendor
    vendor = Vendor(name=normalized, category_hint=category_hint)
    db.add(vendor)
    db.flush()
    return vendor


def check_duplicate_bill(
    db: Session,
    vendor_name: str,
    invoice_number: str | None,
    total_amount: float | Decimal,
    bill_date: date | None,
) -> str | None:
    if invoice_number and invoice_number.strip():
        existing = (
            db.query(Bill)
            .filter(
                func.lower(Bill.vendor_name) == vendor_name.strip().lower(),
                func.lower(Bill.invoice_number) == invoice_number.strip().lower(),
            )
            .first()
        )
        if existing:
            return (
                f"Possible duplicate: Bill #{existing.id} from '{existing.vendor_name}' "
                f"with invoice '{existing.invoice_number}' (Rs. {existing.total_amount:,.2f}) already exists."
            )

    if bill_date and float(total_amount) > 0:
        existing = (
            db.query(Bill)
            .filter(
                func.lower(Bill.vendor_name) == vendor_name.strip().lower(),
                Bill.bill_date == bill_date,
                Bill.total_amount == Decimal(str(round(float(total_amount), 2))),
            )
            .first()
        )
        if existing:
            return (
                f"Possible duplicate: Bill #{existing.id} from '{existing.vendor_name}' "
                f"on {existing.bill_date} for Rs. {existing.total_amount:,.2f} already exists."
            )
    return None


def create_bill(db: Session, payload: BillCreate) -> Bill:
    vendor = get_or_create_vendor(db, payload.vendor_name, payload.category)

    bill = Bill(
        entry_timestamp=now_slst(),
        updated_at=now_slst(),
        bill_date=payload.bill_date,
        due_date=payload.due_date,
        invoice_number=payload.invoice_number,
        account_number=payload.account_number,
        category=payload.category,
        vendor_id=vendor.id,
        vendor_name=vendor.name,
        item_summary=payload.item_summary,
        quantity=payload.quantity,
        currency=payload.currency or "LKR",
        subtotal=payload.subtotal,
        tax_amount=payload.tax_amount,
        discount_amount=payload.discount_amount,
        total_amount=payload.total_amount,
        payment_method=payload.payment_method,
        status=payload.status,
        decision=payload.decision,
        checker=payload.checker,
        notes=payload.notes,
        file_name=payload.file_name,
        file_mime_type=payload.file_mime_type,
        storage_provider=payload.storage_provider,
        drive_file_id=payload.drive_file_id,
        file_url=payload.file_url,
        ai_confidence=payload.ai_confidence,
        source=payload.source,
    )

    for item in payload.line_items:
        bill.line_items.append(
            BillLineItem(
                description=item.description,
                quantity=item.quantity,
                unit_price=item.unit_price,
                line_total=item.line_total,
            )
        )

    db.add(bill)
    db.commit()
    db.refresh(bill)
    return bill


def list_bills(
    db: Session,
    year: int | None = None,
    month: int | None = None,
    category: str | None = None,
    status: str | None = None,
    vendor: str | None = None,
    search: str | None = None,
) -> list[Bill]:
    q = db.query(Bill).options(joinedload(Bill.line_items))

    if year:
        q = q.filter(
            extract("year", func.coalesce(Bill.bill_date, Bill.entry_timestamp)) == year
        )
    if month:
        q = q.filter(
            extract("month", func.coalesce(Bill.bill_date, Bill.entry_timestamp)) == month
        )
    if category and category != "All":
        q = q.filter(Bill.category == category)
    if status and status != "All":
        q = q.filter(Bill.status == status)
    if vendor and vendor != "All":
        q = q.filter(Bill.vendor_name == vendor)
    if search and search.strip():
        term = f"%{search.strip()}%"
        q = q.filter(
            Bill.vendor_name.ilike(term)
            | Bill.item_summary.ilike(term)
            | Bill.invoice_number.ilike(term)
            | Bill.category.ilike(term)
            | Bill.checker.ilike(term)
        )

    return q.order_by(Bill.entry_timestamp.desc(), Bill.id.desc()).all()


def update_bill(db: Session, bill_id: int, payload: BillUpdate) -> Bill | None:
    bill = db.query(Bill).filter(Bill.id == bill_id).first()
    if not bill:
        return None

    data = payload.model_dump(exclude_unset=True)
    if "vendor_name" in data and data["vendor_name"]:
        vendor = get_or_create_vendor(db, data["vendor_name"], data.get("category") or bill.category)
        bill.vendor_id = vendor.id
        data["vendor_name"] = vendor.name

    for key, value in data.items():
        setattr(bill, key, value)

    bill.updated_at = now_slst()
    db.commit()
    db.refresh(bill)
    return bill


def delete_bill(db: Session, bill_id: int) -> bool:
    bill = db.query(Bill).filter(Bill.id == bill_id).first()
    if not bill:
        return False
    db.delete(bill)
    db.commit()
    return True


def get_analytics_summary(db: Session, year: int | None = None, month: int | None = None) -> dict:
    bills = list_bills(db, year=year, month=month)

    total_bills = len(bills)
    total_spend = sum((float(b.total_amount) for b in bills), 0.0)
    total_tax = sum((float(b.tax_amount) for b in bills), 0.0)
    pending_count = sum(1 for b in bills if b.status == "Pending Review")
    verified_count = sum(1 for b in bills if b.status == "Verified")
    paid_count = sum(1 for b in bills if b.status == "Paid")
    approved_count = sum(1 for b in bills if b.decision == "Approve")

    by_category: dict[str, dict] = {}
    by_vendor: dict[str, dict] = {}
    by_month: dict[str, dict] = {}

    for b in bills:
        amt = float(b.total_amount)
        # Category aggregation
        c = by_category.setdefault(b.category, {"category": b.category, "count": 0, "total_lkr": 0.0})
        c["count"] += 1
        c["total_lkr"] = round(c["total_lkr"] + amt, 2)

        # Vendor aggregation
        v = by_vendor.setdefault(
            b.vendor_name,
            {"vendor_name": b.vendor_name, "category": b.category, "count": 0, "total_lkr": 0.0},
        )
        v["count"] += 1
        v["total_lkr"] = round(v["total_lkr"] + amt, 2)

        # Monthly trend aggregation
        ref_dt = b.bill_date or b.entry_timestamp.date()
        ym = f"{ref_dt.year}-{ref_dt.month:02d}"
        m = by_month.setdefault(ym, {"month": ym, "count": 0, "total_lkr": 0.0})
        m["count"] += 1
        m["total_lkr"] = round(m["total_lkr"] + amt, 2)

    categories_sorted = sorted(by_category.values(), key=lambda x: x["total_lkr"], reverse=True)
    vendors_sorted = sorted(by_vendor.values(), key=lambda x: x["total_lkr"], reverse=True)
    months_sorted = sorted(by_month.values(), key=lambda x: x["month"])

    return {
        "currency": "LKR",
        "kpis": {
            "total_bills": total_bills,
            "total_spend_lkr": round(total_spend, 2),
            "total_tax_lkr": round(total_tax, 2),
            "pending_review": pending_count,
            "verified": verified_count,
            "paid": paid_count,
            "approved": approved_count,
            "top_vendor": vendors_sorted[0]["vendor_name"] if vendors_sorted else "—",
            "top_category": categories_sorted[0]["category"] if categories_sorted else "—",
        },
        "by_category": categories_sorted,
        "by_vendor": vendors_sorted,
        "by_month": months_sorted,
    }
