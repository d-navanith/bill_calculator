import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import AuditLog, User, now_slst

TOKEN_SECRET = os.getenv("AUTH_SECRET", "htsk-bill-calculator-sl-secret-key-2026").encode("utf-8")
TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7  # 7 days

security = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    dk = hashlib.scrypt(password.encode("utf-8"), salt=salt.encode("utf-8"), n=16384, r=8, p=1)
    return f"scrypt${salt}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        scheme, salt, hex_dk = stored_hash.split("$")
        if scheme != "scrypt":
            return False
        dk = hashlib.scrypt(password.encode("utf-8"), salt=salt.encode("utf-8"), n=16384, r=8, p=1)
        return hmac.compare_digest(dk.hex(), hex_dk)
    except Exception:
        return False


def create_access_token(user: User) -> str:
    payload = {
        "sub": user.id,
        "email": user.email,
        "role": user.role,
        "exp": int(time.time()) + TOKEN_TTL_SECONDS,
    }
    raw = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    b64 = base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")
    sig = hmac.new(TOKEN_SECRET, b64.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{b64}.{sig}"


def decode_access_token(token: str) -> dict | None:
    try:
        b64, sig = token.split(".", 1)
        expected = hmac.new(TOKEN_SECRET, b64.encode("ascii"), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig, expected):
            return None
        padded = b64 + "=" * (-len(b64) % 4)
        payload = json.loads(base64.urlsafe_b64decode(padded))
        if payload.get("exp", 0) < int(time.time()):
            return None
        return payload
    except Exception:
        return None


def seed_default_users(db: Session) -> None:
    defaults = [
        ("S. Admin", "superadmin@htsk.lk", "SuperAdmin@123", "super_admin"),
        ("Terance", "terance@htsk.lk", "Admin@123", "admin"),
    ]
    added = False
    for full_name, email, pwd, role in defaults:
        exists = db.query(User).filter(func.lower(User.email) == email.lower()).first()
        if not exists:
            db.add(
                User(
                    full_name=full_name,
                    email=email,
                    password_hash=hash_password(pwd),
                    role=role,
                    is_active=True,
                )
            )
            added = True
    if added:
        db.commit()


def log_audit(
    db: Session,
    action: str,
    entity: str,
    details: str,
    user: User | None = None,
) -> None:
    entry = AuditLog(
        timestamp=now_slst(),
        user_id=user.id if user else None,
        user_name=user.full_name if user else "System",
        user_role=user.role if user else "system",
        action=action,
        entity=entity,
        details=details,
    )
    db.add(entry)
    db.commit()


def get_optional_user(
    creds: HTTPAuthorizationCredentials | None = Depends(security),
    db: Session = Depends(get_db),
) -> User | None:
    if not creds:
        return None
    payload = decode_access_token(creds.credentials)
    if not payload:
        return None
    user = db.query(User).filter(User.id == payload.get("sub")).first()
    if not user or not user.is_active:
        return None
    return user


def get_current_user(user: User | None = Depends(get_optional_user)) -> User:
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please log in.",
        )
    return user


def require_super_admin(user: User = Depends(get_current_user)) -> User:
    if user.role != "super_admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Super Admin (S. Admin) privileges required.",
        )
    return user
