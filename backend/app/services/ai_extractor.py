import base64
import logging
from datetime import date

from google import genai

from ..config import settings
from ..schemas import ExtractedBillSchema

logger = logging.getLogger(__name__)


EXTRACTION_PROMPT = """You are an expert Sri Lankan corporate accounting & bill extraction AI.
Analyze the uploaded bill, invoice, or receipt (image or PDF) and extract all billing details accurately into the requested JSON schema.

Rules:
1. Default currency is LKR (Sri Lankan Rupees) unless another currency is explicitly printed.
2. Recognize Sri Lankan utilities & vendors accurately (e.g., Ceylon Electricity Board / CEB, LECO, National Water Supply & Drainage Board / NWSDB, SLT-Mobitel, Dialog Axiata, Hutch, Singer, Abans, Nanotek, Barclays, Redline, Sense.lk, etc.).
3. Classify into one of:
   - Water Bill
   - Electricity Bill
   - Internet & Telecom
   - Mobile Phone Purchase
   - PC & Laptop Purchase
   - IT Accessories & Hardware
   - Software & Cloud
   - Office Rent & Maintenance
   - Fuel & Transport
   - Stationery & Office Supplies
   - Other
4. Extract all visible line items (item description, quantity, unit_price, line_total).
5. Ensure total_amount is the final payable grand total as a numeric value (no commas or currency symbols).
6. Format dates as YYYY-MM-DD. If unclear, leave null.
7. Provide an honest confidence score between 0.0 and 1.0.
"""


def extract_bill_with_ai(
    file_bytes: bytes,
    mime_type: str,
    file_name: str,
    allowed_categories: list[str] | None = None,
) -> tuple[ExtractedBillSchema, bool, str | None]:
    """
    Use Google Gemini 4 Hydrogen (Interactions API) to extract structured bill data.
    Returns: (extracted_data, ai_used, warning_message)
    """
    if not settings.gemini_api_key:
        fallback = ExtractedBillSchema(
            vendor_name="Unknown Vendor (Enter Manually)",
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
        return (
            fallback,
            False,
            "GEMINI_API_KEY is not configured in .env. Please enter bill details manually or add your Gemini API key for automatic AI recognition.",
        )

    if settings.gemini_api_key.startswith("AQ."):
        fallback = ExtractedBillSchema(
            vendor_name="Enter Vendor Manually",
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
        return (
            fallback,
            False,
            "Your GEMINI_API_KEY starts with 'AQ.' (Google Cloud Vertex key). Please replace it in .env with a Google AI Studio API key (starts with 'AIza...') from https://aistudio.google.com/apikey for automatic AI extraction.",
        )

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
        logger.exception("Gemini AI extraction failed: %s", exc)
        fallback = ExtractedBillSchema(
            vendor_name="Extraction Failed (Verify Manually)",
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
        return fallback, False, f"AI extraction error: {exc}"
