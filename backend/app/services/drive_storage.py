import io
import logging
import re
import uuid
from datetime import datetime
from zoneinfo import ZoneInfo

from ..config import settings

logger = logging.getLogger(__name__)


def _safe_filename(original_name: str) -> str:
    clean = re.sub(r"[^a-zA-Z0-9._-]+", "_", original_name).strip("_")
    stamp = datetime.now(ZoneInfo(settings.default_timezone)).strftime("%Y%m%d_%H%M%S")
    short_id = uuid.uuid4().hex[:6]
    return f"{stamp}_{short_id}_{clean or 'bill'}"


class DriveStorageService:
    """
    Stores bill files in Google Drive (organized by YYYY/MM folders) when configured,
    with seamless fallback to local disk (`backend/uploads/`) for instant local testing.
    """

    def __init__(self) -> None:
        self._service = None

    def _get_drive_service(self):
        if self._service is not None:
            return self._service

        from google.oauth2 import service_account
        from googleapiclient.discovery import build

        scopes = ["https://www.googleapis.com/auth/drive.file"]
        creds = service_account.Credentials.from_service_account_file(
            settings.google_drive_credentials_file,
            scopes=scopes,
        )
        self._service = build("drive", "v3", credentials=creds, cache_discovery=False)
        return self._service

    def _find_or_create_folder(self, service, folder_name: str, parent_id: str | None) -> str:
        query_parts = [
            f"name='{folder_name}'",
            "mimeType='application/vnd.google-apps.folder'",
            "trashed=false",
        ]
        if parent_id:
            query_parts.append(f"'{parent_id}' in parents")

        res = (
            service.files()
            .list(q=" and ".join(query_parts), spaces="drive", fields="files(id, name)")
            .execute()
        )
        files = res.get("files", [])
        if files:
            return files[0]["id"]

        metadata = {
            "name": folder_name,
            "mimeType": "application/vnd.google-apps.folder",
        }
        if parent_id:
            metadata["parents"] = [parent_id]

        folder = service.files().create(body=metadata, fields="id").execute()
        return folder["id"]

    def upload_bill(self, file_bytes: bytes, original_name: str, mime_type: str) -> dict:
        stored_name = _safe_filename(original_name)

        if settings.is_google_drive_configured:
            try:
                from googleapiclient.http import MediaIoBaseUpload

                service = self._get_drive_service()
                now = datetime.now(ZoneInfo(settings.default_timezone))
                root_id = settings.google_drive_root_folder_id or None
                year_folder = self._find_or_create_folder(service, str(now.year), root_id)
                month_folder = self._find_or_create_folder(service, now.strftime("%m-%B"), year_folder)

                file_metadata = {
                    "name": stored_name,
                    "parents": [month_folder],
                }
                media = MediaIoBaseUpload(
                    io.BytesIO(file_bytes),
                    mimetype=mime_type,
                    resumable=True,
                )
                uploaded = (
                    service.files()
                    .create(
                        body=file_metadata,
                        media_body=media,
                        fields="id, webViewLink",
                    )
                    .execute()
                )
                file_id = uploaded["id"]

                # Allow anyone with the link in the company to view the bill from the Web Sheet
                try:
                    service.permissions().create(
                        fileId=file_id,
                        body={"type": "anyone", "role": "reader"},
                    ).execute()
                except Exception as perm_exc:
                    logger.warning("Could not set public reader permission on Drive file %s: %s", file_id, perm_exc)

                return {
                    "file_name": stored_name,
                    "storage_provider": "google_drive",
                    "drive_file_id": file_id,
                    "file_url": uploaded.get("webViewLink", f"https://drive.google.com/file/d/{file_id}/view"),
                }
            except Exception as exc:
                logger.exception("Google Drive upload failed, falling back to local vault: %s", exc)

        # Local Bill Vault fallback
        dest = settings.uploads_dir / stored_name
        dest.write_bytes(file_bytes)
        return {
            "file_name": stored_name,
            "storage_provider": "local",
            "drive_file_id": None,
            "file_url": f"/api/files/{stored_name}",
        }


drive_storage = DriveStorageService()
