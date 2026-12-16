<p align="center">
  <img src="./frontend/public/logo.png" alt="Bill Calculator Logo" width="280" />
</p>

<h1 align="center">HTSK Bill Calculator &amp; Bill Store System (LKR)</h1>

<p align="center">
  <strong>All-in-One Corporate Bill OCR Scanner, Multi-Item Expense Analyzer, Calendar WebSheet &amp; Real-Time Google Sheets Sync for Sri Lanka (LKR · Asia/Colombo)</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Currency-LKR%20(Rs.)-2BB673?style=for-the-badge" alt="Currency LKR" />
  <img src="https://img.shields.io/badge/Timezone-Asia%2FColombo-3EB8F0?style=for-the-badge" alt="Timezone SLST" />
  <img src="https://img.shields.io/badge/Frontend-React%2019%20%2B%20TypeScript%20%2B%20Tailwind%20v4-1F2937?style=for-the-badge" alt="Frontend Stack" />
  <img src="https://img.shields.io/badge/Backend-FastAPI%20%2B%20Node.js%20(MonsterASP)-84F936?style=for-the-badge&labelColor=1F2937" alt="Backend Stack" />
</p>

---

## Key Features

- **Automatic Multi-Item Bill Scanning (Zero-Config OCR + Optional Gemini AI)**
  - Automatically reads uploaded receipts (`PNG`, `JPG`, `WebP`, `PDF`) and extracts **Vendor**, **Invoice No**, **Bill Date**, **Category**, **Individual Line Items** (`Description`, `Qty`, `Unit Rate`, `Amount`), **Total Qty**, **Subtotal**, **Tax/VAT**, and **Grand Total (LKR)**.
  - Built-in browser OCR (`tesseract.js`, lazy-loaded on demand) works out-of-the-box without requiring an API key, with optional Google Gemini AI (`AIza...`) support.
- **Mobile & Desktop Camera Capture**
  - Dedicated **`Take Photo`** button beside **`Upload Bill`**: opens a live camera viewfinder on HTTPS/localhost or the native rear camera (`capture="environment"`) on Android/iOS phones.
- **Itemized Breakdown & Live Bill Math Analysis**
  - Editable line-item table inside the upload form with automatic **Total Qty** calculation, **Base vs. Line Sum** math verification, **`+ Add Item`**, and **1-click `Sync Totals`**.
  - Expandable itemized view directly inside the **Calendar WebSheet** table.
- **Real-Time Automatic Google Sheets Sync**
  - Every **Add**, **Edit**, and **Delete** automatically updates your **`HTSK Bills`** Google Sheet (`Bill Log`, live KPI formulas, **Summary Dashboard**, and **11 Category Tabs** with clickable `View Bill` hyperlinks).
  - Includes a 1-minute **Google Apps Script Webhook** setup UI ([google_sheet_autosync_script.gs](./google_sheet_autosync_script.gs)) plus optional Google Service Account support.
- **Role-Based Access Control (`S. Admin` & `Admin`)**
  - **`S. Admin` (Super Admin)**: Full access to *Dashboard*, *Update*, *Calendar*, *User Manage*, *Security Alerts*, *History*, and *Settings*.
  - **`Admin`**: Scoped to *Dashboard*, *Update*, *Calendar*, and personal *Settings* (name, email, profile photo, password).
- **Enterprise Security & Silent Super Admin Monitoring**
  - **Silent Security Alerts**: Automatically alerts `S. Admin` (invisible to Admins) on Admin **password changes**, **failed logins**, **bill deletions**, **bill edits (exact before → after diff)**, **profile changes**, and **Google Sheet URL changes**—complete with IP address and browser/OS device info.
  - **15-Minute Inactivity Auto-Logout**: Automatically signs out idle users after 15 minutes (with a 60-second countdown warning modal and `Stay Logged In` option) and records `AUTO_LOGOUT` in the audit trail.
  - **Forensic Audit History**: Searchable, filterable by user/action, with **1-click CSV Export**.
- **Responsive Modern UI & Performance**
  - Full System / Light / Dark theme (`light-dark()` tokens), `Plus Jakarta Sans` + `JetBrains Mono` typography, responsive mobile navigation drawer, global Toast notifications, code-split lazy views, debounced search, and in-memory DB caching.

---

## Project Structure

```text
bill_calculator/
├── frontend/                     # React 19 + Vite + TypeScript + Tailwind CSS v4
│   ├── public/                   # Brand logo (logo.png) & transparent favicon (favicon.png)
│   └── src/
│       ├── api/                  # Typed REST client
│       ├── components/           # Dashboard, Update, Calendar, WebSheet, SecurityAlerts, History, Users, Settings
│       └── utils/                # Lazy-loaded Tesseract.js multi-item bill OCR parser
├── backend/                      # Python FastAPI + SQLAlchemy + PostgreSQL + Playwright automation
│   └── app/
│       ├── routers/              # auth_users, bills, categories, analytics, sheets, automation
│       └── services/             # ai_extractor, bill_service, sheets_sync, drive_storage, auth_service
├── monsterasp-deploy/            # All-in-One Node.js (Express + iisnode) production bundle for MonsterASP.NET
│   ├── server.js                 # Full API + PostgreSQL / JSON fallback + Google Sheets Auto-Sync + SPA server
│   ├── web.config                # IIS / iisnode configuration
│   └── .env.example              # Environment template
├── google_sheet_autosync_script.gs  # 1-minute Google Apps Script Web App bridge for live Google Sheets sync
└── build-monsterasp.ps1          # One-click MonsterASP.NET build & packager script
```

---

## Quick Start (Local Development)

### 1. Backend (FastAPI + PostgreSQL)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

### 2. Frontend (React + Vite)
```powershell
cd frontend
npm install
npm run dev
```
Open **`http://localhost:5173`** in your browser.

---

## Production Deployment (MonsterASP.NET All-in-One)

1. Build the production frontend and package the deployment ZIP:
   ```powershell
   .\build-monsterasp.ps1
   ```
2. Upload and extract `monsterasp-deploy.zip` into your MonsterASP.NET site's `wwwroot` folder (the packager automatically excludes `data/` and `uploads/` so live bills and settings are preserved on updates).
3. Configure PostgreSQL in `.env` (or use the built-in persistent JSON store out of the box).
4. Connect live Google Sheets sync in **Update → Auto-Sync Off · Connect Sheet (1 min)** using [google_sheet_autosync_script.gs](./google_sheet_autosync_script.gs).
