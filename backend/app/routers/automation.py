from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..automation.portal_runner import list_available_portals, run_portal_automation
from ..database import get_db
from ..models import AutomationRun
from ..schemas import AutomationRunResponse

router = APIRouter(prefix="/api/automation", tags=["Playwright Automation"])


@router.get("/portals")
def get_portals():
    return {"portals": list_available_portals()}


@router.get("/runs", response_model=list[AutomationRunResponse])
def get_runs(db: Session = Depends(get_db)):
    return (
        db.query(AutomationRun)
        .order_by(AutomationRun.started_at.desc())
        .limit(30)
        .all()
    )


@router.post("/run/{portal_id}", response_model=AutomationRunResponse)
async def trigger_portal_run(portal_id: str, db: Session = Depends(get_db)):
    return await run_portal_automation(db, portal_id)
