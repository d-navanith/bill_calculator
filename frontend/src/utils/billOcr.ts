import type { ExtractedBill, LineItem } from "../types/bill";

const CATEGORY_KEYWORDS: [string, string[]][] = [
  ["Water Bill", ["water", "nwsdb", "water board", "water supply"]],
  ["Electricity Bill", ["electricity", "ceb", "leco", "kwh", "power bill", "lanka electricity"]],
  ["Internet & Telecom", ["slt", "mobitel", "dialog", "hutch", "airtel", "fiber", "broadband", "telecom", "internet"]],
  ["Mobile Phone Purchase", ["iphone", "samsung galaxy", "redmi", "xiaomi", "oppo", "vivo", "mobile phone", "smartphone", "imei"]],
  ["PC & Laptop Purchase", ["laptop", "macbook", "thinkpad", "dell", "hp ", "lenovo", "asus", "desktop", "pc ", "monitor", "nanotek", "barclays"]],
  ["IT Accessories & Hardware", ["keyboard", "mouse", "router", "ssd", "ram", "usb", "cable", "printer", "toner", "cartridge"]],
  ["Software & Cloud", ["aws", "google cloud", "azure", "microsoft 365", "adobe", "domain", "hosting", "subscription", "saas"]],
  ["Office Rent & Maintenance", ["rent", "lease", "hardware", "pipe", "putty", "paint", "plumbing", "repair", "maintenance", "construction", "cleaning"]],
  ["Fuel & Transport", ["fuel", "petrol", "diesel", "ceypetco", "ioc", "uber", "pickme", "courier", "transport", "parking"]],
  ["Stationery & Office Supplies", ["stationery", "paper", "pen", "notebook", "atlas", "promate", "office supply"]],
];

function toNum(raw: string): number {
  const n = Number(raw.replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
}

function parseMoneyValues(text: string): number[] {
  const regex = /(?:Rs\.?|LKR|INR|USD|\$)?\s*(\d{1,3}(?:,\d{3})+\.\d{2}|\d+\.\d{2})/gi;
  const vals: number[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const n = toNum(match[1]);
    if (Number.isFinite(n)) vals.push(n);
  }
  return vals;
}

function parseDateFromText(text: string): string | null {
  const m = text.match(/\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2})\b/);
  if (m) {
    let d = Number(m[1]);
    let mo = Number(m[2]);
    const y = Number(m[3]);
    if (mo > 12 && d <= 12) {
      [d, mo] = [mo, d];
    }
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
  }
  const m2 = text.match(/\b(20\d{2})[/-](\d{1,2})[/-](\d{1,2})\b/);
  if (m2) {
    const y = Number(m2[1]);
    const mo = Number(m2[2]);
    const d = Number(m2[3]);
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
  }
  return null;
}

function guessCategory(text: string, allowedCategories?: string[]): string {
  const lower = text.toLowerCase();
  const allowedSet = allowedCategories && allowedCategories.length ? new Set(allowedCategories) : null;
  for (const [cat, kws] of CATEGORY_KEYWORDS) {
    if (kws.some((k) => lower.includes(k))) {
      if (!allowedSet || allowedSet.has(cat)) return cat;
    }
  }
  return "Other";
}

function findLabeledAmount(text: string, patterns: RegExp[]): number | null {
  for (const pat of patterns) {
    const m = text.match(pat);
    if (m && m[1]) {
      const n = toNum(m[1]);
      if (Number.isFinite(n) && n >= 0) return n;
    }
  }
  return null;
}

/**
 * Extracts structured multi-item rows (description, quantity, unit_price, line_total)
 * from horizontal OCR tables (e.g. "PVC pipe 1 inch  20.00  180.00  4248.00").
 */
function parseLineItems(lines: string[]): LineItem[] {
  const items: LineItem[] = [];
  let inItems = false;

  const stopRegex = /(sub\s*total|subtotal|tax\s*total|vat\s*total|grand\s*total|net\s*payable|total\s*payable|thank\s*you|balance\s*due)/i;
  const skipLineRegex = /^(tax\s+[\d.,]+%?|vat\s+[\d.,]+%?|gst\s+[\d.,]+%?|cgst|sgst|discount|[-=_.*•]+|qty|rate|amount|price|unit|description)$/i;

  for (const rawLine of lines) {
    const ln = rawLine.replace(/[|]/g, " ").replace(/\s+/g, " ").trim();
    const low = ln.toLowerCase();

    // Detect table header row: e.g. "ITEM QTY RATE AMOUNT" or "Description Qty Price Total"
    if (
      !inItems &&
      (/\b(item|description|particulars|product)\b/i.test(low) &&
        /\b(qty|quantity|rate|price|amount|total)\b/i.test(low))
    ) {
      inItems = true;
      continue;
    }

    if (inItems) {
      if (stopRegex.test(low)) {
        break;
      }
      if (skipLineRegex.test(low) || /^tax\b/i.test(low) || /^[\d.,%\s-]+$/.test(ln)) {
        continue;
      }

      // Pattern 1: <Description> <Qty> <Rate> <Amount>
      const m3 = ln.match(
        /^(.+?)\s+(\d+(?:\.\d{1,2})?)\s+(?:Rs\.?|LKR)?\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)\s+(?:Rs\.?|LKR)?\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)$/i
      );
      if (m3) {
        const desc = m3[1].trim();
        const qty = toNum(m3[2]);
        const rate = toNum(m3[3]);
        const amount = toNum(m3[4]);
        if (desc.length >= 2 && qty > 0 && amount > 0) {
          items.push({
            description: desc,
            quantity: Math.round(qty * 100) / 100,
            unit_price: Math.round(rate * 100) / 100,
            line_total: Math.round(amount * 100) / 100,
          });
          continue;
        }
      }

      // Pattern 2: <Description> <Qty> <Amount>
      const m2 = ln.match(
        /^(.+?)\s+(\d+(?:\.\d{1,2})?)\s+(?:Rs\.?|LKR)?\s*((?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2})$/i
      );
      if (m2) {
        const desc = m2[1].trim();
        const qty = toNum(m2[2]);
        const amount = toNum(m2[3]);
        if (desc.length >= 2 && qty > 0 && amount > 0) {
          items.push({
            description: desc,
            quantity: Math.round(qty * 100) / 100,
            unit_price: Math.round((amount / qty) * 100) / 100,
            line_total: Math.round(amount * 100) / 100,
          });
          continue;
        }
      }

      // Pattern 3: <Description> <Amount>
      const m1 = ln.match(/^(.+?)\s+(?:Rs\.?|LKR)?\s*((?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2})$/i);
      if (m1) {
        const desc = m1[1].trim();
        const amount = toNum(m1[2]);
        if (desc.length >= 3 && amount > 0) {
          items.push({
            description: desc,
            quantity: 1,
            unit_price: Math.round(amount * 100) / 100,
            line_total: Math.round(amount * 100) / 100,
          });
        }
      }
    }
  }

  return items;
}

export function formatLineItemsSummary(items: LineItem[], fallback: string): string {
  if (!items.length) return fallback;
  return items
    .map((it) => {
      const q = Number.isInteger(it.quantity) ? it.quantity : Number(it.quantity.toFixed(2));
      return `${it.description} (×${q})`;
    })
    .join(", ")
    .slice(0, 480);
}

export function parseOcrTextToBill(
  ocrText: string,
  fileName: string,
  allowedCategories?: string[]
): ExtractedBill {
  const lines = ocrText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // Invoice / Bill Number
  let invoiceNo: string | null = null;
  const invMatch = ocrText.match(
    /(?:Invoice|Bill|Receipt)\s*(?:No|Number|#)?\s*[:.\-#]?\s*([A-Za-z0-9-/]{3,30})/i
  );
  if (invMatch && invMatch[1]) {
    invoiceNo = invMatch[1].trim();
  }

  // Bill Date
  const billDate = parseDateFromText(ocrText) || new Date().toISOString().slice(0, 10);

  // Vendor Name
  let vendorName = "";
  const skipPrefixes = [
    "invoice",
    "order",
    "date",
    "mode",
    "bill to",
    "location",
    "item",
    "qty",
    "rate",
    "amount",
    "tax",
    "sub total",
    "subtotal",
    "grand total",
    "total",
    "thank",
    "sample",
    "receipt",
  ];
  for (const ln of lines.slice(0, 12)) {
    const cleaned = ln.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, "").trim();
    const low = cleaned.toLowerCase();
    if (cleaned.length < 5) continue;
    if (/^[\d.,\s/-]+$/.test(cleaned)) continue;
    if (skipPrefixes.some((p) => low.startsWith(p))) continue;
    vendorName = cleaned;
    break;
  }

  // Multi-item breakdown
  const lineItems = parseLineItems(lines);
  const totalQuantity =
    lineItems.length > 0
      ? Math.max(1, Math.round(lineItems.reduce((sum, it) => sum + (Number(it.quantity) || 0), 0)))
      : 1;

  // Subtotal, Tax, Grand Total
  const allMoney = parseMoneyValues(ocrText);
  let subtotal = 0;
  let taxAmount = 0;
  let totalAmount = 0;

  const labeledTotal = findLabeledAmount(ocrText, [
    /grand\s*total[^\d\n]{0,25}(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/i,
    /net\s*payable[^\d\n]{0,25}(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/i,
    /total\s*payable[^\d\n]{0,25}(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/i,
    /amount\s*due[^\d\n]{0,25}(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/i,
  ]);
  const labeledSub = findLabeledAmount(ocrText, [
    /sub\s*total[^\d\n]{0,25}(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/i,
    /subtotal[^\d\n]{0,25}(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/i,
  ]);
  const labeledTax = findLabeledAmount(ocrText, [
    /tax\s*total[^\d\n]{0,25}(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/i,
    /vat\s*total[^\d\n]{0,25}(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/i,
    /total\s*tax[^\d\n]{0,25}(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/i,
    /\bvat\b[^\d\n]{0,25}(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/i,
  ]);

  if (labeledTotal !== null) totalAmount = labeledTotal;
  if (labeledSub !== null) subtotal = labeledSub;
  if (labeledTax !== null) taxAmount = labeledTax;

  // Fallback for column-separated OCR layouts
  if (totalAmount === 0 && allMoney.length >= 3) {
    const tail3 = allMoney.slice(-3);
    if (Math.abs(tail3[0] + tail3[1] - tail3[2]) < 1.0) {
      [subtotal, taxAmount, totalAmount] = tail3;
    } else {
      totalAmount = Math.max(...allMoney);
      subtotal = totalAmount;
    }
  } else if (totalAmount === 0 && lineItems.length > 0) {
    totalAmount = lineItems.reduce((s, it) => s + it.line_total, 0);
    subtotal = lineItems.reduce((s, it) => s + it.quantity * it.unit_price, 0);
    taxAmount = Math.max(0, totalAmount - subtotal);
  } else if (totalAmount === 0 && allMoney.length > 0) {
    totalAmount = Math.max(...allMoney);
    subtotal = totalAmount;
  }

  if (subtotal === 0 && totalAmount > 0) {
    subtotal = Math.round(Math.max(0, totalAmount - taxAmount) * 100) / 100;
  }

  const itemSummary = formatLineItemsSummary(
    lineItems,
    vendorName ? `${vendorName} Bill (${fileName})` : fileName
  );

  const pmMatch = ocrText.match(
    /(?:Mode|Payment)\s*[:-]?\s*(Cash|Card|Credit|Debit|Bank Transfer|Cheque|Online)/i
  );

  const category = guessCategory(ocrText, allowedCategories);

  return {
    vendor_name: vendorName,
    category,
    invoice_number: invoiceNo,
    account_number: null,
    bill_date: billDate,
    due_date: null,
    item_summary: itemSummary,
    quantity: totalQuantity,
    currency: "LKR",
    subtotal: Math.round(subtotal * 100) / 100,
    tax_amount: Math.round(taxAmount * 100) / 100,
    discount_amount: 0,
    total_amount: Math.round(totalAmount * 100) / 100,
    payment_method: pmMatch ? pmMatch[1] : null,
    confidence: totalAmount > 0 && vendorName ? (lineItems.length > 0 ? 0.92 : 0.85) : totalAmount > 0 ? 0.72 : 0.45,
    line_items: lineItems,
  };
}

export async function extractBillWithBrowserOcr(
  file: File,
  allowedCategories?: string[],
  onProgress?: (pct: number) => void
): Promise<{ extracted: ExtractedBill; rawText: string } | null> {
  if (!file.type.startsWith("image/")) return null;

  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng", 1, {
    logger: (m) => {
      if (m.status === "recognizing text" && typeof m.progress === "number") {
        onProgress?.(Math.round(m.progress * 100));
      }
    },
  });

  try {
    const { data } = await worker.recognize(file);
    const rawText = (data.text || "").trim();
    if (!rawText || rawText.length < 6) return null;
    const extracted = parseOcrTextToBill(rawText, file.name, allowedCategories);
    return { extracted, rawText };
  } finally {
    await worker.terminate();
  }
}
