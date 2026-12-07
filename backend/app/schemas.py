from datetime import date, datetime
from decimal import Decimal
from pydantic import BaseModel, ConfigDict, Field


BILL_CATEGORIES = [
    "Water Bill",
    "Electricity Bill",
    "Internet & Telecom",
    "Mobile Phone Purchase",
    "PC & Laptop Purchase",
    "IT Accessories & Hardware",
    "Software & Cloud",
    "Office Rent & Maintenance",
    "Fuel & Transport",
    "Stationery & Office Supplies",
    "Other",
]

BILL_STATUSES = ["Pending Review", "Verified", "Paid", "Rejected"]
DECISION_OPTIONS = ["Pending", "Approve", "Hold", "Reject"]


class LineItemSchema(BaseModel):
    description: str = Field(..., description="Item or service description")
    quantity: int = Field(default=1, ge=1)
    unit_price: Decimal = Field(default=Decimal("0.00"))
    line_total: Decimal = Field(default=Decimal("0.00"))

    model_config = ConfigDict(from_attributes=True)


class ExtractedBillSchema(BaseModel):
    """Structured JSON schema returned by Gemini 4 Hydrogen for any uploaded bill."""

    vendor_name: str = Field(..., description="Supplier or utility company name (e.g., CEB, LECO, NWSDB, Dialog, Singer, Abans, Nanotek)")
    category: str = Field(
        ...,
        description=(
            "Best matching category from: Water Bill, Electricity Bill, Internet & Telecom, "
            "Mobile Phone Purchase, PC & Laptop Purchase, IT Accessories & Hardware, "
            "Software & Cloud, Office Rent & Maintenance, Fuel & Transport, "
            "Stationery & Office Supplies, Other"
        ),
    )
    invoice_number: str | None = Field(default=None, description="Invoice, receipt, or bill reference number")
    account_number: str | None = Field(default=None, description="Utility account or meter number if present")
    bill_date: str | None = Field(default=None, description="Bill/invoice date in YYYY-MM-DD format")
    due_date: str | None = Field(default=None, description="Payment due date in YYYY-MM-DD format if present")
    item_summary: str = Field(..., description="Short summary of items purchased or utility period (e.g., 'Electricity - Dec 2026' or 'Dell Latitude 5540 Laptop x2')")
    quantity: int = Field(default=1, description="Total item quantity (1 for utility bills)")
    currency: str = Field(default="LKR", description="3-letter ISO currency code, default LKR")
    subtotal: float = Field(default=0.0, description="Amount before tax")
    tax_amount: float = Field(default=0.0, description="Tax / VAT / SSCL amount")
    discount_amount: float = Field(default=0.0, description="Discount amount if any")
    total_amount: float = Field(default=0.0, description="Final payable total amount")
    payment_method: str | None = Field(default=None, description="Cash, Card, Bank Transfer, Cheque, etc.")
    confidence: float = Field(default=0.85, description="Extraction confidence score between 0.0 and 1.0")
    line_items: list[LineItemSchema] = Field(default_factory=list, description="Individual line items if visible")


class BillCreate(BaseModel):
    bill_date: date | None = None
    due_date: date | None = None
    invoice_number: str | None = None
    account_number: str | None = None
    category: str = "Other"
    vendor_name: str
    item_summary: str = ""
    quantity: int = 1
    currency: str = "LKR"
    subtotal: Decimal = Decimal("0.00")
    tax_amount: Decimal = Decimal("0.00")
    discount_amount: Decimal = Decimal("0.00")
    total_amount: Decimal = Decimal("0.00")
    payment_method: str | None = None
    status: str = "Pending Review"
    decision: str = "Pending"
    checker: str = "Unassigned"
    notes: str | None = None
    file_name: str | None = None
    file_mime_type: str | None = None
    storage_provider: str = "local"
    drive_file_id: str | None = None
    file_url: str | None = None
    ai_confidence: Decimal | None = None
    source: str = "manual_upload"
    line_items: list[LineItemSchema] = Field(default_factory=list)


class BillUpdate(BaseModel):
    bill_date: date | None = None
    due_date: date | None = None
    invoice_number: str | None = None
    account_number: str | None = None
    category: str | None = None
    vendor_name: str | None = None
    item_summary: str | None = None
    quantity: int | None = None
    subtotal: Decimal | None = None
    tax_amount: Decimal | None = None
    discount_amount: Decimal | None = None
    total_amount: Decimal | None = None
    payment_method: str | None = None
    status: str | None = None
    decision: str | None = None
    checker: str | None = None
    notes: str | None = None


class BillResponse(BaseModel):
    id: int
    entry_timestamp: datetime
    updated_at: datetime
    bill_date: date | None
    due_date: date | None
    invoice_number: str | None
    account_number: str | None
    category: str
    vendor_name: str
    item_summary: str
    quantity: int
    currency: str
    subtotal: Decimal
    tax_amount: Decimal
    discount_amount: Decimal
    total_amount: Decimal
    payment_method: str | None
    status: str
    decision: str
    checker: str
    notes: str | None
    file_name: str | None
    file_mime_type: str | None
    storage_provider: str
    drive_file_id: str | None
    file_url: str | None
    ai_confidence: Decimal | None
    source: str
    line_items: list[LineItemSchema] = Field(default_factory=list)

    model_config = ConfigDict(from_attributes=True)


class UploadExtractResponse(BaseModel):
    extracted: ExtractedBillSchema
    file_name: str
    file_mime_type: str
    storage_provider: str
    drive_file_id: str | None = None
    file_url: str
    ai_used: bool
    ai_warning: str | None = None
    duplicate_warning: str | None = None


class AutomationRunResponse(BaseModel):
    id: int
    portal_name: str
    status: str
    started_at: datetime
    finished_at: datetime | None
    bills_fetched: int
    message: str | None

    model_config = ConfigDict(from_attributes=True)
