# Bill Calculator & Bill Store System (Sri Lanka — LKR)

An all-in-one **AI-powered Bill Calculator, Digital Bill Store, Web Sheet, and Playwright Automation** system built for Sri Lankan company billing (`LKR`, `Asia/Colombo` UTC+05:30).

## Features Included (Phase 1 & 2)
- **Web Sheet (Google Sheets-style UI)**: Top navy header banner, live KPI summary bar (`Total Bills`, `Total Spend`, `Pending Review`, `Verified`, `Paid`, `Top Vendor`), sticky filterable table, inline status & approval dropdowns, editable `Checker`, clickable **Bill File Link**, monthly tabs (`All`, `Jan`–`Dec`), and CSV export.
- **Automatic Entry Date & Time**: Every bill automatically stamps `entry_timestamp` and `updated_at` in Sri Lanka Standard Time (`Asia/Colombo`).
- **AI Bill Recognition**: Uses **Google Gemini (`gemini-4-hydrogen`)** via `google-genai` to extract vendor, category, invoice number, bill date, line items, subtotal, tax, and grand total in LKR, with duplicate bill detection and a split-screen verification dialog.
- **PostgreSQL + Google Drive**:
  - **PostgreSQL** (`DATABASE_URL`) for structured bills, line items, vendors, and automation runs *(auto-falls back to local SQLite `backend/bill_store.db` if `DATABASE_URL` is not yet set)*.
  - **Google Drive API v3** for storing uploaded bills in `YYYY/MM-Month/` folders with clickable links *(auto-falls back to local `backend/uploads/` if Drive credentials are not yet set)*.
- **Bill Calculator & Analytics**: Real-time total cost, tax totals, spend by bill category, company/vendor leaderboard, and monthly cost summary.
- **Python Playwright Automation**: Extensible Playwright bill fetcher (`backend/app/automation/`) with a ready-to-run **Demo Sri Lanka CEB Electricity Bill** automation plus templates for CEB Care, NWSDB Water, and SLT-Mobitel / Dialog portals.

---

## Quick Start (Windows PowerShell)

### 1. Configure Environment Variables
Copy `.env.example` to `.env` in `d:\bill_calculator\.env` and fill in your credentials when ready:
```powershell
Copy-Item d:\bill_calculator\.env.example d:\bill_calculator\.env
```
- `DATABASE_URL`: Your PostgreSQL connection string (local Postgres, Supabase, or Neon). Leave blank to test immediately with SQLite.
- `GEMINI_API_KEY`: Your Google AI Studio key for automatic AI bill scanning.
- `GOOGLE_DRIVE_CREDENTIALS_FILE` & `GOOGLE_DRIVE_ROOT_FOLDER_ID`: Path to your Google Cloud Service Account JSON and shared Drive folder ID.

### 2. Start the Python Backend (FastAPI + Playwright)
```powershell
cd d:\bill_calculator\backend
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```
API docs will be available at `http://127.0.0.1:8000/docs`.

### 3. Start the Web Sheet Frontend (React + Vite)
In a second terminal:
```powershell
cd d:\bill_calculator\frontend
npm run dev
```
Open `http://localhost:5173` in your browser!
