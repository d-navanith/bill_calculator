/**
 * HTSK Bill Calculator — Automatic Google Sheet Sync Webhook
 *
 * Setup (takes 60 seconds, one-time):
 * 1. Open your "HTSK Bills" Google Sheet.
 * 2. Click Extensions -> Apps Script.
 * 3. Delete any existing code in Code.gs and paste this entire script.
 * 4. Click Deploy -> New deployment -> Select type: Web app.
 * 5. Set "Execute as": Me, and "Who has access": Anyone.
 * 6. Click Deploy, authorize once, and copy the Web app URL (https://script.google.com/macros/s/.../exec).
 * 7. Paste that URL into Bill Calculator -> Update -> Auto-Sync Setup -> Save & Sync Now.
 */

function doGet() {
  return ContentService.createTextOutput(
    JSON.stringify({ ok: true, service: "HTSK Bill Calculator Auto-Sync" })
  ).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    var payload = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    var tabName = payload.tab_name || "Bill Log";
    var rows = Array.isArray(payload.rows) ? payload.rows : [];

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(tabName) || ss.getSheets()[0];

    // Clear existing bill rows from Row 5 down (preserves Row 1-4 banner, KPI formulas, headers, dropdowns & styles)
    var maxRows = Math.max(sheet.getLastRow(), 5);
    if (maxRows >= 5) {
      sheet.getRange(5, 1, maxRows - 4, 15).clearContent();
    }

    if (rows.length > 0) {
      // Ensure every row has exactly 15 columns (A..O)
      var normalized = rows.map(function (r) {
        var copy = r.slice(0, 15);
        while (copy.length < 15) copy.push("");
        return copy;
      });
      var target = sheet.getRange(5, 1, normalized.length, 15);
      target.setValues(normalized);
      sheet.setRowHeights(5, normalized.length, 42);

      // Apply LKR currency format to Subtotal (I), Tax (J), Total Cost (K)
      sheet.getRange(5, 9, normalized.length, 3).setNumberFormat('"Rs. "#,##0.00');
      sheet.getRange(5, 1, normalized.length, 15).setVerticalAlignment("middle");
      sheet.getRange(5, 7, normalized.length, 1).setWrap(true);
    }

    SpreadsheetApp.flush();

    return ContentService.createTextOutput(
      JSON.stringify({
        ok: true,
        rows_synced: rows.length,
        tab_name: sheet.getName(),
      })
    ).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(
      JSON.stringify({ ok: false, error: String(err) })
    ).setMimeType(ContentService.MimeType.JSON);
  }
}
