"""
Verify live connections to:
1. PostgreSQL (DATABASE_URL)
2. Google Gemini API (GEMINI_API_KEY)
3. Google Drive API v3 (GOOGLE_DRIVE_CREDENTIALS_FILE + GOOGLE_DRIVE_ROOT_FOLDER_ID)
"""

import sys
from pathlib import Path

from sqlalchemy import text

from app.config import settings
from app.database import Base, engine


def check_postgres() -> bool:
    print("\n[1/3] Checking PostgreSQL...")
    if not settings.is_postgres:
        print("  ! DATABASE_URL is not set to PostgreSQL (currently using SQLite dev fallback).")
        return False
    try:
        from urllib.parse import urlparse
        import psycopg

        u = urlparse(settings.resolved_database_url.replace("+psycopg", ""))
        db_name = u.path.lstrip("/")
        admin_conn = psycopg.connect(
            host=u.hostname,
            port=u.port or 5432,
            user=u.username,
            password=u.password,
            dbname="postgres",
            autocommit=True,
            connect_timeout=5,
        )
        with admin_conn.cursor() as cur:
            cur.execute("SELECT 1 FROM pg_database WHERE datname = %s", (db_name,))
            if not cur.fetchone():
                cur.execute(f'CREATE DATABASE "{db_name}"')
                print(f"  OK  Created PostgreSQL database '{db_name}'")
        admin_conn.close()

        with engine.connect() as conn:
            ver = conn.execute(text("SELECT version()")).scalar()
        Base.metadata.create_all(bind=engine)
        print(f"  OK  Connected to PostgreSQL & tables verified: {ver.split(',')[0]}")
        return True
    except Exception as exc:
        print(f"  ERR PostgreSQL connection failed: {exc}")
        return False


def check_gemini() -> bool:
    print("\n[2/3] Checking Gemini API...")
    if not settings.gemini_api_key:
        print("  ! GEMINI_API_KEY is empty in .env")
        return False
    try:
        from google import genai

        client = genai.Client(api_key=settings.gemini_api_key)
        res = client.interactions.create(
            model=settings.gemini_model,
            input="Reply with exactly: OK",
        )
        print(f"  OK  Gemini ({settings.gemini_model}) responded: {(res.output_text or '').strip()}")
        return True
    except Exception as exc:
        print(f"  ERR Gemini API failed: {exc}")
        return False


def check_google_drive() -> bool:
    print("\n[3/3] Checking Google Drive...")
    if not settings.google_drive_credentials_file:
        print("  ! GOOGLE_DRIVE_CREDENTIALS_FILE is empty in .env")
        return False
    cred_path = Path(settings.google_drive_credentials_file)
    if not cred_path.exists():
        print(f"  ERR Credentials file not found: {cred_path}")
        return False
    try:
        from app.services.drive_storage import drive_storage

        service = drive_storage._get_drive_service()
        if settings.google_drive_root_folder_id:
            folder = (
                service.files()
                .get(fileId=settings.google_drive_root_folder_id, fields="id, name")
                .execute()
            )
            print(f"  OK  Google Drive connected! Target folder: '{folder['name']}' ({folder['id']})")
        else:
            about = service.about().get(fields="user(emailAddress)").execute()
            print(f"  OK  Google Drive connected as: {about['user']['emailAddress']} (no root folder ID set yet)")
        return True
    except Exception as exc:
        print(f"  ERR Google Drive failed: {exc}")
        return False


if __name__ == "__main__":
    ok_pg = check_postgres()
    ok_ai = check_gemini()
    ok_gd = check_google_drive()
    print("\nSummary:", {"postgresql": ok_pg, "gemini_ai": ok_ai, "google_drive": ok_gd})
    sys.exit(0 if (ok_pg and ok_ai and ok_gd) else 1)
