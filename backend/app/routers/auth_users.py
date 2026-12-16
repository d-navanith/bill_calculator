from datetime import datetime
import uuid
from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..models import AppSetting, AuditLog, SecurityAlert, User, now_slst
from ..services.auth_service import (
    create_access_token,
    get_current_user,
    hash_password,
    log_audit,
    require_super_admin,
    verify_password,
)

router = APIRouter(prefix="/api", tags=["Auth, Users & Audit"])


class LoginRequest(BaseModel):
    email: str
    password: str


class UserOut(BaseModel):
    id: int
    full_name: str
    email: str
    role: str
    avatar_url: str | None = None
    is_active: bool
    created_at: datetime
    last_login_at: datetime | None

    model_config = ConfigDict(from_attributes=True)


class ProfileUpdate(BaseModel):
    full_name: str | None = None
    email: str | None = None
    current_password: str | None = None
    new_password: str | None = None


class AdminCreateUser(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=150)
    email: str = Field(..., min_length=4, max_length=200)
    password: str = Field(..., min_length=6, max_length=128)
    role: str = Field(default="admin")


class AdminUpdateUser(BaseModel):
    full_name: str | None = None
    email: str | None = None
    role: str | None = None
    is_active: bool | None = None
    new_password: str | None = None


class AuditLogOut(BaseModel):
    id: int
    timestamp: datetime
    user_id: int | None
    user_name: str
    user_role: str
    action: str
    entity: str
    details: str

    model_config = ConfigDict(from_attributes=True)


class SheetUrlPayload(BaseModel):
    google_sheet_url: str


@router.post("/auth/login")
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(func.lower(User.email) == payload.email.strip().lower()).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="Your account has been disabled by Super Admin.")

    user.last_login_at = now_slst()
    db.commit()
    db.refresh(user)

    token = create_access_token(user)
    log_audit(db, action="LOGIN", entity="auth", details=f"{user.full_name} ({user.role}) logged in", user=user)
    return {"access_token": token, "user": UserOut.model_validate(user)}


@router.get("/auth/me", response_model=UserOut)
def get_me(user: User = Depends(get_current_user)):
    return user


@router.patch("/auth/profile", response_model=UserOut)
def update_my_profile(
    payload: ProfileUpdate,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    old_name = user.full_name
    old_email = user.email
    changes = []
    password_changed = False
    ip = request.headers.get("x-forwarded-for", request.client.host if request.client else "unknown").split(",")[0].strip()
    ua = (request.headers.get("user-agent") or "")[:200]

    if payload.full_name and payload.full_name.strip() != user.full_name:
        user.full_name = payload.full_name.strip()
        changes.append(f'Name: "{old_name}" -> "{user.full_name}"')

    if payload.email and payload.email.strip().lower() != user.email.lower():
        dup = (
            db.query(User)
            .filter(func.lower(User.email) == payload.email.strip().lower(), User.id != user.id)
            .first()
        )
        if dup:
            raise HTTPException(status_code=400, detail="Email is already in use.")
        user.email = payload.email.strip().lower()
        changes.append(f'Email: "{old_email}" -> "{user.email}"')

    if payload.new_password:
        if len(payload.new_password) < 6:
            raise HTTPException(status_code=400, detail="New password must be at least 6 characters.")
        if not payload.current_password or not verify_password(payload.current_password, user.password_hash):
            log_audit(db, action="PASSWORD_CHANGE_FAILED", entity="security", details=f"{user.full_name} entered wrong current password [{ip}]", user=user)
            raise HTTPException(status_code=400, detail="Current password is incorrect.")
        user.password_hash = hash_password(payload.new_password)
        password_changed = True

    db.commit()
    db.refresh(user)
    if password_changed:
        log_audit(db, action="PASSWORD_CHANGED", entity="security", details=f"{user.full_name} ({user.email}) changed their account password [{ip}]", user=user)
        db.add(SecurityAlert(
            severity="critical",
            event_type="PASSWORD_CHANGED",
            actor_id=user.id,
            actor_name=user.full_name,
            actor_email=user.email,
            actor_role=user.role,
            title=f"{user.full_name} changed their password",
            details=f"Account {user.email} updated their login password from Settings.",
            ip_address=ip,
            user_agent=ua,
            is_read=False,
        ))
        db.commit()
    if changes:
        diff_text = " · ".join(changes)
        log_audit(db, action="UPDATE_PROFILE", entity="user", details=f"Updated profile ({diff_text}) [{ip}]", user=user)
        if user.role != "super_admin":
            db.add(SecurityAlert(
                severity="medium",
                event_type="PROFILE_UPDATED",
                actor_id=user.id,
                actor_name=user.full_name,
                actor_email=user.email,
                actor_role=user.role,
                title=f"{user.full_name} updated profile details",
                details=diff_text,
                ip_address=ip,
                user_agent=ua,
                is_read=False,
            ))
            db.commit()
    return user


ALLOWED_AVATAR_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}


@router.post("/auth/profile/avatar", response_model=UserOut)
async def upload_profile_avatar(
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    mime = file.content_type or ""
    if mime not in ALLOWED_AVATAR_TYPES:
        raise HTTPException(status_code=400, detail="Only JPG, PNG, or WebP images are allowed for profile photos.")
    data = await file.read()
    if not data or len(data) > 5 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Profile photo must be under 5 MB.")

    ext = ALLOWED_AVATAR_TYPES[mime]
    filename = f"avatar_u{user.id}_{uuid.uuid4().hex[:8]}{ext}"
    dest = settings.uploads_dir / filename
    dest.write_bytes(data)

    user.avatar_url = f"/api/files/{filename}"
    db.commit()
    db.refresh(user)
    log_audit(db, action="UPDATE_PROFILE", entity="user", details="Updated profile photo", user=user)
    return user


@router.delete("/auth/profile/avatar", response_model=UserOut)
def remove_profile_avatar(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user.avatar_url = None
    db.commit()
    db.refresh(user)
    log_audit(db, action="UPDATE_PROFILE", entity="user", details="Removed profile photo", user=user)
    return user


# --- Super Admin: User Management ---
@router.get("/users", response_model=list[UserOut])
def list_users(
    _: User = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    return db.query(User).order_by(User.id.asc()).all()


@router.post("/users", response_model=UserOut, status_code=201)
def create_user(
    payload: AdminCreateUser,
    actor: User = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    email_clean = payload.email.strip().lower()
    if db.query(User).filter(func.lower(User.email) == email_clean).first():
        raise HTTPException(status_code=400, detail="A user with this email already exists.")
    role = "super_admin" if payload.role == "super_admin" else "admin"
    u = User(
        full_name=payload.full_name.strip(),
        email=email_clean,
        password_hash=hash_password(payload.password),
        role=role,
        is_active=True,
    )
    db.add(u)
    db.commit()
    db.refresh(u)
    log_audit(db, action="CREATE_USER", entity="user", details=f"Created {u.full_name} ({u.email}) as {u.role}", user=actor)
    return u


@router.patch("/users/{user_id}", response_model=UserOut)
def update_user(
    user_id: int,
    payload: AdminUpdateUser,
    actor: User = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    u = db.query(User).filter(User.id == user_id).first()
    if not u:
        raise HTTPException(status_code=404, detail="User not found.")

    if payload.full_name is not None:
        u.full_name = payload.full_name.strip()
    if payload.email is not None:
        u.email = payload.email.strip().lower()
    if payload.role in ("admin", "super_admin"):
        u.role = payload.role
    if payload.is_active is not None:
        if u.id == actor.id and not payload.is_active:
            raise HTTPException(status_code=400, detail="You cannot disable your own account.")
        u.is_active = payload.is_active
    if payload.new_password:
        if len(payload.new_password) < 6:
            raise HTTPException(status_code=400, detail="Password must be at least 6 characters.")
        u.password_hash = hash_password(payload.new_password)

    db.commit()
    db.refresh(u)
    log_audit(db, action="UPDATE_USER", entity="user", details=f"Updated user {u.full_name} ({u.email})", user=actor)
    return u


@router.delete("/users/{user_id}")
def delete_user(
    user_id: int,
    actor: User = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    if user_id == actor.id:
        raise HTTPException(status_code=400, detail="You cannot delete your own account.")
    u = db.query(User).filter(User.id == user_id).first()
    if not u:
        raise HTTPException(status_code=404, detail="User not found.")
    email = u.email
    db.delete(u)
    db.commit()
    log_audit(db, action="DELETE_USER", entity="user", details=f"Deleted user {email}", user=actor)
    return {"deleted": True, "id": user_id}


# --- Super Admin: Audit History & Silent Security Alerts ---
@router.get("/audit", response_model=list[AuditLogOut])
def list_audit_logs(
    action: str | None = Query(default=None),
    limit: int = Query(default=250, le=500),
    _: User = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    q = db.query(AuditLog)
    if action and action != "All":
        q = q.filter(AuditLog.action == action)
    return q.order_by(AuditLog.timestamp.desc(), AuditLog.id.desc()).limit(limit).all()


@router.get("/security/alerts")
def list_security_alerts(
    _: User = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    rows = db.query(SecurityAlert).order_by(SecurityAlert.created_at.desc(), SecurityAlert.id.desc()).limit(150).all()
    alerts = [
        {
            "id": a.id,
            "created_at": a.created_at.isoformat(),
            "severity": a.severity,
            "event_type": a.event_type,
            "actor_id": a.actor_id,
            "actor_name": a.actor_name,
            "actor_email": a.actor_email,
            "actor_role": a.actor_role,
            "title": a.title,
            "details": a.details,
            "ip_address": a.ip_address,
            "user_agent": a.user_agent,
            "is_read": a.is_read,
        }
        for a in rows
    ]
    unread_count = sum(1 for a in alerts if not a["is_read"])
    return {"unread_count": unread_count, "alerts": alerts}


@router.post("/security/alerts/{alert_id}/read")
def mark_security_alert_read(
    alert_id: int,
    _: User = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    a = db.query(SecurityAlert).filter(SecurityAlert.id == alert_id).first()
    if a:
        a.is_read = True
        db.commit()
    return {"ok": True, "id": alert_id}


@router.post("/security/alerts/read-all")
def mark_all_security_alerts_read(
    _: User = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    db.query(SecurityAlert).filter(SecurityAlert.is_read == False).update({"is_read": True})  # noqa: E712
    db.commit()
    return {"ok": True}


# --- Shared System Setting: Google Sheet URL & Auto-Sync Webhook ---
@router.get("/settings/sheet-url")
def get_sheet_url(db: Session = Depends(get_db)):
    row = db.query(AppSetting).filter(AppSetting.key == "google_sheet_url").first()
    wh = db.query(AppSetting).filter(AppSetting.key == "google_sheet_webhook_url").first()
    url = row.value if row and row.value else (settings.google_sheet_url or "")
    return {
        "google_sheet_url": url,
        "google_sheet_webhook_url": (wh.value or "") if wh else "",
    }


@router.put("/settings/sheet-url")
def save_sheet_url(
    payload: SheetUrlPayload,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    clean = payload.google_sheet_url.strip()
    row = db.query(AppSetting).filter(AppSetting.key == "google_sheet_url").first()
    if row:
        row.value = clean
        row.updated_at = now_slst()
    else:
        db.add(AppSetting(key="google_sheet_url", value=clean))
    db.commit()
    log_audit(db, action="UPDATE_SHEET_URL", entity="settings", details=f"Updated Google Sheet URL to {clean}", user=user)
    return {"google_sheet_url": clean, "saved": True}


@router.put("/settings/sheet-webhook")
def save_sheet_webhook(
    payload: dict,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from ..services.sheets_sync import sheets_sync
    clean = str(payload.get("google_sheet_webhook_url") or "").strip()
    row = db.query(AppSetting).filter(AppSetting.key == "google_sheet_webhook_url").first()
    if row:
        row.value = clean
        row.updated_at = now_slst()
    else:
        db.add(AppSetting(key="google_sheet_webhook_url", value=clean))
    db.commit()
    log_audit(db, action="UPDATE_SHEET_WEBHOOK", entity="settings", details="Updated Google Sheet Auto-Sync Webhook", user=user)
    sync_result = sheets_sync.sync_all_bills(db) if clean else {"synced": False, "error": "Webhook cleared."}
    return {"google_sheet_webhook_url": clean, "saved": True, "sync_result": sync_result}
