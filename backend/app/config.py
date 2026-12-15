from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


ROOT_DIR = Path(__file__).resolve().parents[2]
BACKEND_DIR = Path(__file__).resolve().parents[1]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(ROOT_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    database_url: str = ""
    gemini_api_key: str = ""
    gemini_model: str = "gemini-4-hydrogen"

    google_drive_credentials_file: str = ""
    google_drive_root_folder_id: str = ""
    google_sheet_id: str = ""
    google_sheet_tab_name: str = "Bill Log"
    google_sheet_auto_sync: bool = True

    default_currency: str = "LKR"
    default_timezone: str = "Asia/Colombo"

    playwright_headless: bool = True

    @property
    def resolved_database_url(self) -> str:
        if self.database_url and self.database_url.strip():
            url = self.database_url.strip()
            if url.startswith("postgres://"):
                url = url.replace("postgres://", "postgresql+psycopg://", 1)
            elif url.startswith("postgresql://") and "+psycopg" not in url:
                url = url.replace("postgresql://", "postgresql+psycopg://", 1)
            return url
        sqlite_path = BACKEND_DIR / "bill_store.db"
        return f"sqlite:///{sqlite_path.as_posix()}"

    @property
    def is_postgres(self) -> bool:
        return self.resolved_database_url.startswith("postgresql")

    @property
    def uploads_dir(self) -> Path:
        path = BACKEND_DIR / "uploads"
        path.mkdir(parents=True, exist_ok=True)
        return path

    @property
    def is_google_drive_configured(self) -> bool:
        return bool(
            self.google_drive_credentials_file
            and Path(self.google_drive_credentials_file).exists()
        )

    @property
    def is_google_sheets_configured(self) -> bool:
        return bool(self.google_sheet_id and self.is_google_drive_configured)

    @property
    def google_sheet_url(self) -> str | None:
        if not self.google_sheet_id:
            return None
        return f"https://docs.google.com/spreadsheets/d/{self.google_sheet_id}/edit"


settings = Settings()
