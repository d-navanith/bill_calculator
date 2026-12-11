from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from ..database import get_db
from ..services.bill_service import get_analytics_summary

router = APIRouter(prefix="/api/analytics", tags=["Analytics"])


@router.get("/summary")
def analytics_summary(
    year: int | None = Query(default=None),
    month: int | None = Query(default=None, ge=1, le=12),
    category: str | None = Query(default=None),
    vendor: str | None = Query(default=None),
    db: Session = Depends(get_db),
):
    return get_analytics_summary(db, year=year, month=month, category=category, vendor=vendor)
