from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from sqlalchemy import text

from .config import settings
from .database import Base, SessionLocal, engine
from .routers import analytics, auth_users, automation, bills, categories, sheets
from .services.auth_service import seed_default_users
from .services.category_service import seed_default_categories

# Create tables on startup (PostgreSQL or SQLite dev fallback)
Base.metadata.create_all(bind=engine)
with engine.begin() as _conn:
    try:
        if settings.is_postgres:
            _conn.execute(text("ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url VARCHAR(500)"))
    except Exception:
        pass
with SessionLocal() as _db:
    seed_default_categories(_db)
    seed_default_users(_db)

app = FastAPI(
    title="Bill Calculator & Bill Store System (Sri Lanka — LKR)",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_users.router)
app.include_router(bills.router)
app.include_router(categories.router)
app.include_router(analytics.router)
app.include_router(automation.router)
app.include_router(sheets.router)


@app.get("/api/health")
def health_check():
    return {
        "status": "ok",
        "database": "postgresql" if settings.is_postgres else "sqlite_dev_fallback",
        "storage": "google_drive" if settings.is_google_drive_configured else "local_vault_fallback",
        "gemini_ai_configured": bool(settings.gemini_api_key),
        "gemini_model": settings.gemini_model,
        "currency": settings.default_currency,
        "timezone": settings.default_timezone,
    }


@app.get("/api/files/{filename}")
def serve_local_bill_file(filename: str):
    # Prevent path traversal
    safe_path = (settings.uploads_dir / filename).resolve()
    if not str(safe_path).startswith(str(settings.uploads_dir.resolve())) or not safe_path.exists():
        raise HTTPException(status_code=404, detail="Bill file not found")
    return FileResponse(safe_path)
