# All-in-One Deployment Guide for MonsterASP.NET (`.runasp.net`)

Your entire **Bill Calculator** (React Web Sheet + Node.js Express API + PostgreSQL) is packaged in `d:\bill_calculator\monsterasp-deploy\` so it runs **100% All-in-One on MonsterASP.NET** via `iisnode` + `web.config`.

## Step 1 — Create Your PostgreSQL Database in MonsterASP.NET
1. Log in to **MonsterASP.NET Control Panel** → **Databases** → **Create PostgreSQL Database**.
2. Copy your **Host**, **Port** (`5432`), **Database Name**, **Username**, and **Password**.

## Step 2 — Build the Deployment Zip (1 Command in PowerShell)
Run this in your Windows PowerShell terminal:
```powershell
cd d:\bill_calculator
.\build-monsterasp.ps1
```
This builds `frontend/dist/`, copies it into `monsterasp-deploy/public/`, installs production Node.js packages (`express`, `pg`, `multer`, `dotenv`), and outputs **`d:\bill_calculator\monsterasp-deploy.zip`**.

## Step 3 — Configure `.env` for Production
Inside `d:\bill_calculator\monsterasp-deploy\`, copy `.env.example` to `.env` and fill in your MonsterASP PostgreSQL credentials:
```env
DATABASE_URL=postgresql://YOUR_DB_USER:YOUR_DB_PASSWORD@YOUR_MONSTERASP_PG_HOST:5432/YOUR_DB_NAME
PG_SSL=false
AUTH_SECRET=change-this-to-a-long-random-secret
GEMINI_API_KEY=AIza...
GEMINI_MODEL=gemini-4-hydrogen
GOOGLE_SHEET_ID=1ql_1ZHIw_EUZ_FA-EgHUU1OqtRabiFLxm0Z1tKLW-y4
```

## Step 4 — Upload to MonsterASP.NET (`wwwroot`)
1. Open **MonsterASP.NET Control Panel** → **Websites** → select your site (e.g. `htsk-bills.runasp.net`) → ensure **Node.js** is enabled.
2. Open **File Manager** (or connect via FTP/SFTP) → upload `monsterasp-deploy.zip` into `wwwroot` and extract it (so `server.js`, `web.config`, `package.json`, `.env`, `public/`, and `node_modules/` sit directly inside `wwwroot/`).
3. Visit your `.runasp.net` URL — on first startup, `server.js` automatically creates all PostgreSQL tables and seeds your `S. Admin` (`superadmin@htsk.lk` / `SuperAdmin@123`) and `Terance` (`terance@htsk.lk` / `Admin@123`) accounts!
