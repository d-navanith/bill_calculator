from abc import ABC, abstractmethod
from dataclasses import dataclass


@dataclass
class FetchedBillFile:
    file_name: str
    mime_type: str
    file_bytes: bytes
    source_portal: str
    hint_category: str | None = None
    hint_vendor: str | None = None
    hint_amount_lkr: float | None = None
    hint_invoice_no: str | None = None
    hint_item_summary: str | None = None


class BaseBillFetcher(ABC):
    """
    Base class for Playwright-powered Sri Lankan bill & utility portal fetchers.
    Subclass this for CEB, LECO, NWSDB, SLT-Mobitel, Dialog, or vendor portals.
    """

    portal_id: str = "base"
    display_name: str = "Base Portal"

    @abstractmethod
    async def fetch(self, headless: bool = True) -> list[FetchedBillFile]:
        """Run Playwright automation and return downloaded bill files."""
        raise NotImplementedError
