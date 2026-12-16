import base64
import logging
import re
import subprocess
import tempfile
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path

from google import genai

from ..config import settings
from ..schemas import ExtractedBillSchema, LineItemSchema

logger = logging.getLogger(__name__)

WIN_OCR_SCRIPT = Path(__file__).resolve().parent / "win_ocr.ps1"

EXTRACTION_PROMPT = """You are an expert Sri Lankan corporate accounting & bill extraction AI.
Analyze the uploaded bill, invoice, or receipt (image or PDF) and extract all billing details accurately into the requested JSON schema.

Rules:
1. Default currency is LKR (Sri Lankan Rupees) unless another currency is explicitly printed.
2. Recognize Sri Lankan utilities & vendors accurately (e.g., Ceylon Electricity Board / CEB, LECO, National Water Supply & Drainage Board / NWSDB, SLT-Mobitel, Dialog Axiata, Hutch, Singer, Abans, Nanotek, Barclays, Redline, Sense.lk, etc.).
3. Extract all visible line items (item description, quantity, unit_price, line_total).
4. Ensure total_amount is the final payable grand total as a numeric value (no commas or currency symbols).
5. Format dates as YYYY-MM-DD. If unclear, leave null.
6. Provide an honest confidence score between 0.0 and 1.0.
"""

CATEGORY_KEYWORDS: list[tuple[str, list[str]]] = [
    ("Water Bill", ["water", "nwsdb", "water board", "water supply"]),
    ("Electricity Bill", ["electricity", "ceb", "leco", "kwh", "power bill", "lanka electricity"]),
    ("Internet & Telecom", ["slt", "mobitel", "dialog", "hutch", "airtel", "fiber", "broadband", "telecom", "internet"]),
    ("Mobile Phone Purchase", ["iphone", "samsung galaxy", "redmi", "xiaomi", "oppo", "vivo", "mobile phone", "smartphone", "imei"]),
    ("PC & Laptop Purchase", ["laptop", "macbook", "thinkpad", "dell", "hp ", "lenovo", "asus", "desktop", "pc ", "monitor", "nanotek", "barclays"]),
    ("IT Accessories & Hardware", ["keyboard", "mouse", "router", "ssd", "ram", "usb", "cable", "printer", "toner", "cartridge"]),
    ("Software & Cloud", ["aws", "google cloud", "azure", "microsoft 365", "adobe", "domain", "hosting", "subscription", "saas"]),
    ("Office Rent & Maintenance", ["rent", "lease", "hardware", "pipe", "putty", "paint", "plumbing", "repair", "maintenance", "construction", "cleaning"]),
    ("Fuel & Transport", ["fuel", "petrol", "diesel", "ceypetco", "ioc", "uber", "pickme", "courier", "transport", "parking"]),
    ("Stationery & Office Supplies", ["stationery", "paper", "pen", "notebook", "atlas", "promate", "office supply"]),
]


def _run_windows_ocr(file_bytes: bytes, mime_type: str) -> str:
    if not WIN_OCR_SCRIPT.exists() or mime_type == "application/pdf":
        return ""
    ext = ".png"
    if "jpeg" in mime_type or "jpg" in mime_type:
        ext = ".jpg"
    elif "webp" in mime_type:
        ext = ".webp"

    tmp_path = None
    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix=ext) as tmp:
            tmp.write(file_bytes)
            tmp_path = Path(tmp.name)
        res = subprocess.run(
            [
                "powershell",
                "-NoProfile",
                "-ExecutionPolicy",
                "Bypass",
                "-File",
                str(WIN_OCR_SCRIPT),
                "-ImagePath",
                str(tmp_path),
            ],
            capture_output=True,
            text=True,
            timeout=15,
            check=False,
        )
        return res.stdout.strip() if res.returncode == 0 else ""
    except Exception as exc:
        logger.warning("Windows Native OCR failed: %s", exc)
        return ""
    finally:
        if tmp_path and tmp_path.exists():
            try:
                tmp_path.unlink()
            except Exception:
                pass


def _parse_money_values(text: str) -> list[float]:
    matches = re.findall(r"(?:Rs\.?|LKR|INR|USD|\$)?\s*(\d{1,3}(?:,\d{3})+\.\d{2}|\d+\.\d{2})", text)
    vals: list[float] = []
    for m in matches:
        try:
            vals.append(float(m.replace(",", "")))
        except ValueError:
            pass
    return vals


def _parse_date_from_text(text: str) -> str | None:
    # DD/MM/YYYY or DD-MM-YYYY
    m = re.search(r"\b(\d{1,2})[/\-](\d{1,2})[/\-](20\d{2})\b", text)
    if m:
        d, mo, y = int(m.group(1)), int(m.group(2)), int(m.group(3))
        if mo > 12 and d <= 12:
            d, mo = mo, d
        try:
            return date(y, mo, d).isoformat()
        except ValueError:
            pass
    # YYYY-MM-DD
    m2 = re.search(r"\b(20\d{2})[/\-](\d{1,2})[/\-](\d{1,2})\b", text)
    if m2:
        try:
            return date(int(m2.group(1)), int(m2.group(2)), int(m2.group(3))).isoformat()
        except ValueError:
            pass
    return None


def _guess_category(text: str, allowed_categories: list[str] | None = None) -> str:
    lower = text.lower()
    allowed_set = set(allowed_categories) if allowed_categories else None
    for cat, kws in CATEGORY_KEYWORDS:
        if any(k in lower for k in kws):
            if not allowed_set or cat in allowed_set:
                return cat
    return "Other"


def _extract_from_ocr_text(
    ocr_text: str,
    file_name: str,
    allowed_categories: list[str] | None = None,
) -> ExtractedBillSchema:
    lines = [ln.strip() for ln in ocr_text.splitlines() if ln.strip()]

    # Invoice / Bill Number
    invoice_no = None
    inv_match = re.search(
        r"(?:Invoice|Bill|Receipt)\s*(?:No|Number|#)?\s*[:.\-#]?\s*([A-Za-z0-9\-/]{3,30})",
        ocr_text,
        re.IGNORECASE,
    )
    if inv_match:
        invoice_no = inv_match.group(1).strip()

    # Bill Date
    bill_date = _parse_date_from_text(ocr_text) or date.today().isoformat()

    # Vendor Name: pick the first meaningful business-like line (not metadata/logo initials)
    vendor_name = "Unknown Vendor"
    skip_prefixes = (
        "invoice", "order", "date", "mode", "bill to", "location", "item", "qty",
        "rate", "amount", "tax", "sub total", "subtotal", "grand total", "total", "thank", "sample",
    )
    for ln in lines[:10]:
        low = ln.lower()
        if len(ln) < 4 or ln.replace(".", "").replace(",", "").isdigit():
            continue
        if any(low.startswith(p) for p in skip_prefixes):
            continue
        vendor_name = ln
        break

    # Subtotal, Tax, Grand Total
    all_money = _parse_money_values(ocr_text)
    subtotal = 0.0
    tax_amount = 0.0
    total_amount = 0.0

    # Try inline label-value first
    def find_labeled(patterns: list[str]) -> float | None:
        for pat in patterns:
            m = re.search(pat + r"[^\d\n]{0,20}(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)", ocr_text, re.IGNORECASE)
            if m:
                try:
                    return float(m.group(1).replace(",", ""))
                except ValueError:
                    pass
        return None

    labeled_total = find_labeled([r"grand\s*total", r"net\s*payable", r"total\s*payable", r"amount\s*due"])
    labeled_sub = find_labeled([r"sub\s*total", r"subtotal"])
    labeled_tax = find_labeled([r"tax\s*total", r"vat\s*total", r"total\s*tax", r"vat\b"])

    if labeled_total is not None:
        total_amount = labeled_total
    if labeled_sub is not None:
        subtotal = labeled_sub
    if labeled_tax is not None:
        tax_amount = labeled_tax

    # Column-separated OCR layout (e.g. Sub Total / Tax Total / Grand Total labels followed by last 3 amounts)
    if total_amount == 0.0 and len(all_money) >= 3:
        tail3 = all_money[-3:]
        # Check if tail3[0] + tail3[1] ~= tail3[2]
        if abs((tail3[0] + tail3[1]) - tail3[2]) < 1.0:
            subtotal, tax_amount, total_amount = tail3[0], tail3[1], tail3[2]
        else:
            total_amount = max(all_money)
            subtotal = total_amount
    elif total_amount == 0.0 and all_money:
        total_amount = max(all_money)
        subtotal = total_amount

    if subtotal == 0.0 and total_amount > 0:
        subtotal = round(max(0.0, total_amount - tax_amount), 2)

    # Extract structured line items (supports both horizontal rows and column-separated Windows OCR)
    line_items: list[LineItemSchema] = []
    item_names: list[str] = []
    item_qtys: list[float] = []
    item_rates: list[float] = []
    item_amounts: list[float] = []
    standalone_pre_nums: list[float] = []

    section: str | None = None
    seen_item_header = False
    for ln in lines:
        low = ln.lower().strip()
        if low in ("item", "items", "description", "particulars"):
            section = "item"
            seen_item_header = True
            continue
        if low in ("qty", "quantity"):
            # In Windows OCR, "QTY" can appear inside the ITEM column block; only switch if not followed by text
            continue
        if low in ("rate", "unit price", "price"):
            section = "rate"
            continue
        if low in ("amount", "total"):
            section = "amount"
            continue
        if any(k in low for k in ("sub total", "subtotal", "tax total", "grand total", "thank you")):
            section = None
            continue

        if not seen_item_header and re.match(r"^\d+(?:\.\d{1,2})?$", ln):
            standalone_pre_nums.append(float(ln))
            continue

        if section == "item":
            if not re.match(r"^(tax\b|vat\b|[\d.,%]+|kg|inch|pcs)$", low) and not low.startswith("tax ") and len(ln) > 3:
                item_names.append(ln)
        elif section in ("rate", "amount"):
            m_num = re.match(r"^(?:Rs\.?|LKR)?\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)$", ln, re.IGNORECASE)
            if m_num:
                val = float(m_num.group(1).replace(",", ""))
                if section == "rate":
                    item_rates.append(val)
                elif section == "amount":
                    item_amounts.append(val)

    # Use standalone pre-item quantity column if count matches
    if item_names and len(standalone_pre_nums) >= len(item_names):
        item_qtys = standalone_pre_nums[-len(item_names):]

    # Pair column-separated blocks into LineItemSchema rows
    if item_names:
        for idx, desc in enumerate(item_names):
            qty = item_qtys[idx] if idx < len(item_qtys) else 1.0
            rate = item_rates[idx] if idx < len(item_rates) else 0.0
            amt = item_amounts[idx] if idx < len(item_amounts) else round(qty * rate, 2)
            if rate == 0.0 and qty > 0 and amt > 0:
                rate = round(amt / qty, 2)
            line_items.append(
                LineItemSchema(
                    description=desc,
                    quantity=max(1, int(round(qty))),
                    unit_price=Decimal(f"{rate:.2f}"),
                    line_total=Decimal(f"{amt:.2f}"),
                )
            )

    total_qty = max(1, int(round(sum(it.quantity for it in line_items)))) if line_items else 1
    if line_items:
        item_summary = ", ".join(
            f"{it.description} (×{int(it.quantity) if it.quantity == int(it.quantity) else it.quantity})"
            for it in line_items
        )
    else:
        item_summary = f"{vendor_name} Bill ({file_name})"

    # Payment method
    pay_method = None
    pm = re.search(r"(?:Mode|Payment)\s*[:\-]?\s*(Cash|Card|Credit|Debit|Bank Transfer|Cheque|Online)", ocr_text, re.IGNORECASE)
    if pm:
        pay_method = pm.group(1).title()

    category = _guess_category(ocr_text, allowed_categories)

    return ExtractedBillSchema(
        vendor_name=vendor_name,
        category=category,
        invoice_number=invoice_no,
        bill_date=bill_date,
        item_summary=item_summary[:480],
        quantity=total_qty,
        currency=settings.default_currency,
        subtotal=round(subtotal, 2),
        tax_amount=round(tax_amount, 2),
        discount_amount=0.0,
        total_amount=round(total_amount, 2),
        payment_method=pay_method,
        confidence=0.92 if (total_amount > 0 and line_items) else (0.85 if total_amount > 0 else 0.55),
        line_items=line_items,
    )


def extract_bill_with_ai(
    file_bytes: bytes,
    mime_type: str,
    file_name: str,
    allowed_categories: list[str] | None = None,
) -> tuple[ExtractedBillSchema, bool, str | None]:
    """
    2-Tier Bill Extraction:
    1. Google Gemini 4 Hydrogen (when a valid Google AI Studio AIza... key is set).
    2. Built-in Windows Native OCR + Smart Bill Parser (automatic, zero-error fallback).
    """
    has_valid_aistudio_key = bool(
        settings.gemini_api_key and settings.gemini_api_key.startswith("AIza")
    )

    if has_valid_aistudio_key:
        try:
            client = genai.Client(
                api_key=settings.gemini_api_key,
                http_options={"timeout": 20000},
            )
            b64_data = base64.b64encode(file_bytes).decode("utf-8")
            content_type = "document" if mime_type == "application/pdf" else "image"

            prompt = EXTRACTION_PROMPT
            if allowed_categories:
                cat_bullets = "\n".join(f"   - {c}" for c in allowed_categories)
                prompt = f"{EXTRACTION_PROMPT}\nAvailable company categories (choose the closest match):\n{cat_bullets}\n"

            interaction = client.interactions.create(
                model=settings.gemini_model,
                input=[
                    {"type": "text", "text": prompt},
                    {
                        "type": content_type,
                        "data": b64_data,
                        "mime_type": mime_type,
                    },
                ],
                response_format={
                    "type": "text",
                    "mime_type": "application/json",
                    "schema": ExtractedBillSchema.model_json_schema(),
                },
            )

            output_text = interaction.output_text
            if not output_text:
                raise ValueError("Gemini returned empty output_text.")

            extracted = ExtractedBillSchema.model_validate_json(output_text)
            return extracted, True, None
        except Exception as exc:
            logger.warning("Gemini AI extraction failed, switching to built-in OCR: %s", exc)

    # Tier 2: Built-in Windows Native OCR + Smart Invoice Parser
    ocr_text = _run_windows_ocr(file_bytes, mime_type)
    if ocr_text:
        extracted = _extract_from_ocr_text(ocr_text, file_name, allowed_categories)
        return extracted, True, None

    # Final fallback (e.g. non-image PDF without AI key)
    fallback = ExtractedBillSchema(
        vendor_name="",
        category="Other",
        bill_date=date.today().isoformat(),
        item_summary=file_name,
        quantity=1,
        currency=settings.default_currency,
        subtotal=0.0,
        tax_amount=0.0,
        discount_amount=0.0,
        total_amount=0.0,
        confidence=0.0,
    )
    return fallback, False, "Please verify bill details on the right before saving."
