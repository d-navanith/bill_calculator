import json
import logging
import urllib.request
from sqlalchemy.orm import Session

from ..config import settings
from ..models import AppSetting, Bill

logger = logging.getLogger(__name__)

SHEET_HEADERS = [
    "No",
    "Entry Date & Time (SLST)",
    "Bill Date",
    "Invoice / Bill No",
    "Category",
    "Vendor / Company",
    "Item / Description",
    "Qty",
    "Subtotal (LKR)",
    "Tax (LKR)",
    "Total Cost (LKR)",
    "Status",
    "Bill File Link",
    "Checker",
    "Decision",
]


def build_sheet_rows_with_formulas(bills: list[Bill]) -> list[list]:
    """
    Build the full Google Sheet grid (Row 1 Banner, Row 2 Live Formula KPI Bar,
    Row 3 spacer, Row 4 Column Headers, Row 5+ Bills with live row formulas).
    """
    banner_row = [
        "BILL & EXPENSE LOG — SRI LANKA (LKR)",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "Auto-Synced",
    ]
    kpi_row = [
        "Total Bills",
        "=COUNTA(F5:F)",
        "Total Spend (LKR)",
        "=SUM(K5:K)",
        "Total Tax (LKR)",
        "=SUM(J5:J)",
        "Avg Bill (LKR)",
        "=IFERROR(AVERAGE(K5:K),0)",
        "Pending",
        '=COUNTIF(L5:L,"Pending Review")',
        "Verified",
        '=COUNTIF(L5:L,"Verified")',
        "Paid",
        '=COUNTIF(L5:L,"Paid")',
        '=COUNTIF(O5:O,"Approve")&" Approved"',
    ]
    spacer_row = [""] * len(SHEET_HEADERS)

    rows: list[list] = [banner_row, kpi_row, spacer_row, SHEET_HEADERS]

    for idx, b in enumerate(bills, start=5):
        file_cell = ""
        if b.file_url:
            if b.file_url.startswith("http"):
                file_cell = f'=HYPERLINK("{b.file_url}","View Bill")'
            else:
                file_cell = b.file_url

        rows.append(
            [
                "=ROW()-4",
                b.entry_timestamp.strftime("%Y-%m-%d %H:%M:%S") if b.entry_timestamp else "",
                b.bill_date.isoformat() if b.bill_date else "",
                b.invoice_number or "",
                b.category,
                b.vendor_name,
                b.item_summary or "",
                int(b.quantity or 1),
                float(b.subtotal or 0),
                float(b.tax_amount or 0),
                f"=I{idx}+J{idx}",
                b.status,
                file_cell,
                b.checker or "Unassigned",
                b.decision or "Pending",
            ]
        )

    return rows


def build_formula_tsv(bills: list[Bill]) -> str:
    """Return tab-separated sheet text with live Google Sheets formulas for 1-click paste into A1."""
    rows = build_sheet_rows_with_formulas(bills)
    lines = []
    for r in rows:
        cells = [str(c).replace("\t", " ").replace("\n", " ") for c in r]
        lines.append("\t".join(cells))
    return "\n".join(lines)


class GoogleSheetsSyncService:
    """Syncs PostgreSQL bills + live Google Sheets formulas into the target Google Sheet."""

    def __init__(self) -> None:
        self._service = None

    def _get_sheets_service(self):
        if self._service is not None:
            return self._service

        from google.oauth2 import service_account
        from googleapiclient.discovery import build

        scopes = ["https://www.googleapis.com/auth/spreadsheets"]
        creds = service_account.Credentials.from_service_account_file(
            settings.google_drive_credentials_file,
            scopes=scopes,
        )
        self._service = build("sheets", "v4", credentials=creds, cache_discovery=False)
        return self._service

    def _ensure_tab_and_style(self, service, spreadsheet_id: str, tab_name: str) -> int:
        meta = service.spreadsheets().get(spreadsheetId=spreadsheet_id).execute()
        sheets = meta.get("sheets", [])
        sheet_id = None
        for s in sheets:
            if s["properties"]["title"] == tab_name:
                sheet_id = s["properties"]["sheetId"]
                break

        if sheet_id is None:
            res = (
                service.spreadsheets()
                .batchUpdate(
                    spreadsheetId=spreadsheet_id,
                    body={"requests": [{"addSheet": {"properties": {"title": tab_name}}}]},
                )
                .execute()
            )
            sheet_id = res["replies"][0]["addSheet"]["properties"]["sheetId"]

        navy = {"red": 0.059, "green": 0.145, "blue": 0.267}
        white = {"red": 1.0, "green": 1.0, "blue": 1.0}
        kpi_bg = {"red": 0.91, "green": 0.94, "blue": 0.976}

        requests = [
            {
                "updateSheetProperties": {
                    "properties": {
                        "sheetId": sheet_id,
                        "gridProperties": {"frozenRowCount": 4},
                    },
                    "fields": "gridProperties.frozenRowCount",
                }
            },
            {
                "repeatCell": {
                    "range": {
                        "sheetId": sheet_id,
                        "startRowIndex": 0,
                        "endRowIndex": 1,
                        "startColumnIndex": 0,
                        "endColumnIndex": len(SHEET_HEADERS),
                    },
                    "cell": {
                        "userEnteredFormat": {
                            "backgroundColor": navy,
                            "textFormat": {"foregroundColor": white, "bold": True, "fontSize": 12},
                        }
                    },
                    "fields": "userEnteredFormat(backgroundColor,textFormat)",
                }
            },
            {
                "repeatCell": {
                    "range": {
                        "sheetId": sheet_id,
                        "startRowIndex": 1,
                        "endRowIndex": 2,
                        "startColumnIndex": 0,
                        "endColumnIndex": len(SHEET_HEADERS),
                    },
                    "cell": {
                        "userEnteredFormat": {
                            "backgroundColor": kpi_bg,
                            "textFormat": {"bold": True, "fontSize": 10},
                        }
                    },
                    "fields": "userEnteredFormat(backgroundColor,textFormat)",
                }
            },
            {
                "repeatCell": {
                    "range": {
                        "sheetId": sheet_id,
                        "startRowIndex": 3,
                        "endRowIndex": 4,
                        "startColumnIndex": 0,
                        "endColumnIndex": len(SHEET_HEADERS),
                    },
                    "cell": {
                        "userEnteredFormat": {
                            "backgroundColor": navy,
                            "textFormat": {"foregroundColor": white, "bold": True, "fontSize": 10},
                        }
                    },
                    "fields": "userEnteredFormat(backgroundColor,textFormat)",
                }
            },
        ]
        try:
            service.spreadsheets().batchUpdate(
                spreadsheetId=spreadsheet_id, body={"requests": requests}
            ).execute()
        except Exception as exc:
            logger.warning("Could not apply sheet formatting: %s", exc)

        return sheet_id

    def sync_all_bills(self, db: Session) -> dict:
        bills = (
            db.query(Bill)
            .order_by(Bill.entry_timestamp.asc(), Bill.id.asc())
            .all()
        )
        tab = settings.google_sheet_tab_name or "Bill Log"

        # Tier 1: Apps Script Webhook URL (saved in AppSetting)
        webhook_row = db.query(AppSetting).filter(AppSetting.key == "google_sheet_webhook_url").first()
        webhook_url = (webhook_row.value or "").strip() if webhook_row else ""
        if webhook_url.startswith("http"):
            try:
                all_rows = build_sheet_rows_with_formulas(bills)
                data_rows = all_rows[4:]  # Row 5+ only (keeps Row 1-4 banner/KPIs/headers intact)
                payload = json.dumps({
                    "action": "sync_bills",
                    "tab_name": tab,
                    "rows": data_rows,
                }).encode("utf-8")
                req = urllib.request.Request(
                    webhook_url,
                    data=payload,
                    headers={"Content-Type": "application/json"},
                    method="POST",
                )
                with urllib.request.urlopen(req, timeout=15) as resp:
                    body = resp.read().decode("utf-8", errors="ignore")
                    parsed = {}
                    try:
                        parsed = json.loads(body)
                    except Exception:
                        pass
                    if resp.status < 400 and parsed.get("ok", True) is not False:
                        return {
                            "synced": True,
                            "method": "apps_script_webhook",
                            "rows_synced": len(bills),
                            "tab_name": tab,
                            "sheet_url": settings.google_sheet_url,
                            "message": f"Synced {len(bills)} bill(s) to Google Sheet ({tab})!",
                        }
                    return {
                        "synced": False,
                        "error": parsed.get("error", f"Webhook returned HTTP {resp.status}"),
                        "sheet_url": settings.google_sheet_url,
                    }
            except Exception as exc:
                logger.warning("Google Sheet webhook sync failed: %s", exc)
                return {
                    "synced": False,
                    "error": f"Google Sheet webhook failed: {exc}",
                    "sheet_url": settings.google_sheet_url,
                }

        if not settings.google_sheet_id:
            return {
                "synced": False,
                "error": "GOOGLE_SHEET_ID is not set in .env.",
                "sheet_url": None,
            }

        if not settings.is_google_drive_configured:
            return {
                "synced": False,
                "error": (
                    "Google Sheet Auto-Sync URL is not connected yet. "
                    "Open Update → Auto-Sync Setup to connect your HTSK Bills sheet in 1 minute."
                ),
                "sheet_url": settings.google_sheet_url,
            }

        try:
            service = self._get_sheets_service()
            self._ensure_tab_and_style(service, settings.google_sheet_id, tab)

            rows = build_sheet_rows_with_formulas(bills)
            service.spreadsheets().values().clear(
                spreadsheetId=settings.google_sheet_id, range=f"'{tab}'!A1:O1000"
            ).execute()

            service.spreadsheets().values().update(
                spreadsheetId=settings.google_sheet_id,
                range=f"'{tab}'!A1",
                valueInputOption="USER_ENTERED",
                body={"values": rows},
            ).execute()

            return {
                "synced": True,
                "rows_synced": len(bills),
                "tab_name": tab,
                "sheet_url": settings.google_sheet_url,
                "message": f"Synced {len(bills)} bill(s) with live formulas to '{tab}'!",
            }
        except Exception as exc:
            logger.exception("Google Sheets sync failed: %s", exc)
            return {
                "synced": False,
                "error": f"Google Sheets sync failed: {exc}",
                "sheet_url": settings.google_sheet_url,
            }


sheets_sync = GoogleSheetsSyncService()
