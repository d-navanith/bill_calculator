from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..models import AppSetting, AuditLog, User, now_slst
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
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    changes = []
    if payload.full_name and payload.full_name.strip() != user.full_name:
        user.full_name = payload.full_name.strip()
        changes.append("name")

    if payload.email and payload.email.strip().lower() != user.email.lower():
        dup = (
            db.query(User)
            .filter(func.lower(User.email) == payload.email.strip().lower(), User.id != user.id)
            .first()
        )
        if dup:
            raise HTTPException(status_code=400, detail="Email is already in use.")
        user.email = payload.email.strip().lower()
        changes.append("email")

    if payload.new_password:
        if len(payload.new_password) < 6:
            raise HTTPException(status_code=400, detail="New password must be at least 6 characters.")
        if not payload.current_password or not verify_password(payload.current_password, user.password_hash):
            raise HTTPException(status_code=400, detail="Current password is incorrect.")
        user.password_hash = hash_password(payload.new_password)
        changes.append("password")

    db.commit()
    db.refresh(user)
    if changes:
        log_audit(db, action="UPDATE_PROFILE", entity="user", details=f"Updated {', '.join(changes)}", user=user)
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


# --- Super Admin: Audit History ---
@router.get("/audit", response_model=list[AuditLogOut])
def list_audit_logs(
    action: str | None = Query(default=None),
    limit: int = Query(default=150, le=500),
    _: User = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    q = db.query(AuditLog)
    if action and action != "All":
        q = q.filter(AuditLog.action == action)
    return q.order_by(AuditLog.timestamp.desc(), AuditLog.id.desc()).limit(limit).all()


# --- Shared System Setting: Google Sheet URL ---
@router.get("/settings/sheet-url")
def get_sheet_url(db: Session = Depends(get_db)):
    row = db.query(AppSetting).filter(AppSetting.key == "google_sheet_url").first()
    url = row.value if row and row.value else (settings.google_sheet_url or "")
    return {"google_sheet_url": url}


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
