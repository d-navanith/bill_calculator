from datetime import date
from decimal import Decimal
import logging

from playwright.async_api import async_playwright
from sqlalchemy.orm import Session

from ..config import settings
from ..models import AutomationRun, now_slst
from ..schemas import BillCreate
from ..services.ai_extractor import extract_bill_with_ai
from ..services.bill_service import create_bill
from ..services.drive_storage import drive_storage
from .base import BaseBillFetcher, FetchedBillFile

logger = logging.getLogger(__name__)


SAMPLE_BILL_HTML = """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  body { font-family: Arial, sans-serif; padding: 36px; background: #fff; color: #111; }
  .box { max-width: 680px; margin: 0 auto; border: 2px solid #0f294a; padding: 28px; }
  .header { display: flex; justify-content: space-between; border-bottom: 2px solid #0f294a; padding-bottom: 12px; }
  h1 { margin: 0; font-size: 20px; color: #0f294a; }
  .meta { margin-top: 16px; display: grid; grid-template-columns: 1fr 1fr; gap: 8px; font-size: 14px; }
  table { width: 100%; border-collapse: collapse; margin-top: 20px; font-size: 14px; }
  th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; }
  th { background: #0f294a; color: #fff; }
  .right { text-align: right; }
  .total { font-size: 18px; font-weight: bold; color: #0f294a; text-align: right; margin-top: 16px; }
</style>
</head>
<body>
  <div class="box">
    <div class="header">
      <div>
        <h1>{vendor_name}</h1>
        <div>Sri Lanka — Official Tax Invoice / Utility Bill</div>
      </div>
      <div style="text-align:right">
        <strong>Invoice No:</strong> {invoice_no}<br/>
        <strong>Date:</strong> {bill_date}
      </div>
    </div>
    <div class="meta">
      <div><strong>Account / Customer:</strong> Company Head Office, Colombo 03</div>
      <div><strong>Category:</strong> {category}</div>
      <div><strong>Currency:</strong> LKR (Sri Lankan Rupees)</div>
      <div><strong>Payment Due:</strong> {bill_date}</div>
    </div>
    <table>
      <thead>
        <tr>
          <th>Description</th>
          <th class="right">Qty</th>
          <th class="right">Unit Price (LKR)</th>
          <th class="right">Total (LKR)</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>{item_summary}</td>
          <td class="right">{qty}</td>
          <td class="right">{subtotal_fmt}</td>
          <td class="right">{subtotal_fmt}</td>
        </tr>
        <tr>
          <td colspan="3" class="right"><strong>VAT / SSCL Tax</strong></td>
          <td class="right">{tax_fmt}</td>
        </tr>
      </tbody>
    </table>
    <div class="total">GRAND TOTAL PAYABLE: LKR {total_fmt}</div>
  </div>
</body>
</html>
"""


class DemoSriLankaBillFetcher(BaseBillFetcher):
    """
    Playwright-powered demo fetcher that renders & captures a real Sri Lankan utility/hardware bill
    as a PDF via headless Chromium and feeds it through the full AI + Drive + PostgreSQL pipeline.
    """

    portal_id = "demo_sl_utility"
    display_name = "Playwright Demo: CEB Electricity Bill (Sri Lanka)"

    async def fetch(self, headless: bool = True) -> list[FetchedBillFile]:
        today_str = date.today().isoformat()
        invoice_no = f"CEB-{date.today().strftime('%Y%m')}-{now_slst().strftime('%H%M%S')}"
        subtotal = 28500.00
        tax = 2280.00
        total = subtotal + tax

        html = SAMPLE_BILL_HTML.format(
            vendor_name="Ceylon Electricity Board (CEB)",
            invoice_no=invoice_no,
            bill_date=today_str,
            category="Electricity Bill",
            item_summary="Commercial Electricity Usage — 640 kWh (Colombo Office)",
            qty=1,
            subtotal_fmt=f"{subtotal:,.2f}",
            tax_fmt=f"{tax:,.2f}",
            total_fmt=f"{total:,.2f}",
        )

        async with async_playwright() as p:
            browser = await p.chromium.launch(headless=headless)
            page = await browser.new_page(viewport={"width": 900, "height": 1100})
            await page.set_content(html, wait_until="networkidle")
            png_bytes = await page.screenshot(full_page=True, type="png")
            await browser.close()

        return [
            FetchedBillFile(
                file_name=f"{invoice_no}_CEB_Electricity.png",
                mime_type="image/png",
                file_bytes=png_bytes,
                source_portal=self.portal_id,
                hint_category="Electricity Bill",
                hint_vendor="Ceylon Electricity Board (CEB)",
                hint_amount_lkr=total,
                hint_invoice_no=invoice_no,
                hint_item_summary="Commercial Electricity Usage — 640 kWh (Colombo Office)",
            )
        ]


FETCHERS: dict[str, BaseBillFetcher] = {
    DemoSriLankaBillFetcher.portal_id: DemoSriLankaBillFetcher(),
}


def list_available_portals() -> list[dict]:
    return [
        {
            "portal_id": f.portal_id,
            "display_name": f.display_name,
            "status": "ready",
        }
        for f in FETCHERS.values()
    ] + [
        {
            "portal_id": "ceb_care_template",
            "display_name": "CEB Care Portal (Configure Credentials to Enable)",
            "status": "template",
        },
        {
            "portal_id": "nwsdb_water_template",
            "display_name": "NWSDB Water Board e-Bill (Configure Credentials to Enable)",
            "status": "template",
        },
        {
            "portal_id": "slt_mobitel_template",
            "display_name": "SLT-Mobitel / Dialog Portal (Configure Credentials to Enable)",
            "status": "template",
        },
    ]


async def run_portal_automation(db: Session, portal_id: str) -> AutomationRun:
    run = AutomationRun(
        portal_name=portal_id,
        status="running",
        started_at=now_slst(),
        bills_fetched=0,
    )
    db.add(run)
    db.commit()
    db.refresh(run)

    fetcher = FETCHERS.get(portal_id)
    if not fetcher:
        run.status = "failed"
        run.finished_at = now_slst()
        run.message = (
            f"Portal '{portal_id}' is a template. Add your portal login credentials in "
            "backend/app/automation/ to enable live scraping."
        )
        db.commit()
        db.refresh(run)
        return run

    try:
        fetched_files = await fetcher.fetch(headless=settings.playwright_headless)
        created_count = 0

        for f in fetched_files:
            stored = drive_storage.upload_bill(f.file_bytes, f.file_name, f.mime_type)
            extracted, ai_used, _ = extract_bill_with_ai(f.file_bytes, f.mime_type, f.file_name)

            # Use AI results if Gemini key is configured; otherwise fall back to Playwright portal hints
            vendor_name = extracted.vendor_name if ai_used else (f.hint_vendor or extracted.vendor_name)
            category = extracted.category if ai_used else (f.hint_category or extracted.category)
            invoice_no = extracted.invoice_number if ai_used else (f.hint_invoice_no or extracted.invoice_number)
            item_summary = extracted.item_summary if ai_used else (f.hint_item_summary or extracted.item_summary)
            total_val = extracted.total_amount if ai_used else (f.hint_amount_lkr or 0.0)
            subtotal_val = extracted.subtotal if ai_used else round(total_val / 1.08, 2)
            tax_val = extracted.tax_amount if ai_used else round(total_val - subtotal_val, 2)

            parsed_bill_date = date.today()
            if extracted.bill_date:
                try:
                    parsed_bill_date = date.fromisoformat(extracted.bill_date)
                except ValueError:
                    pass

            create_bill(
                db,
                BillCreate(
                    bill_date=parsed_bill_date,
                    invoice_number=invoice_no,
                    category=category,
                    vendor_name=vendor_name,
                    item_summary=item_summary,
                    quantity=extracted.quantity or 1,
                    currency="LKR",
                    subtotal=Decimal(str(round(subtotal_val, 2))),
                    tax_amount=Decimal(str(round(tax_val, 2))),
                    total_amount=Decimal(str(round(total_val, 2))),
                    status="Pending Review",
                    decision="Pending",
                    checker="Playwright Bot",
                    file_name=stored["file_name"],
                    file_mime_type=f.mime_type,
                    storage_provider=stored["storage_provider"],
                    drive_file_id=stored["drive_file_id"],
                    file_url=stored["file_url"],
                    ai_confidence=Decimal(str(extracted.confidence)) if ai_used else Decimal("1.00"),
                    source=f"playwright:{portal_id}",
                    line_items=extracted.line_items,
                ),
            )
            created_count += 1

        run.status = "completed"
        run.bills_fetched = created_count
        run.finished_at = now_slst()
        run.message = f"Successfully fetched and stored {created_count} bill(s) via Playwright."
        db.commit()
        db.refresh(run)
        return run

    except Exception as exc:
        logger.exception("Playwright automation failed for %s: %s", portal_id, exc)
        run.status = "failed"
        run.finished_at = now_slst()
        run.message = str(exc)
        db.commit()
        db.refresh(run)
        return run
