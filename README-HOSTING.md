# Glitch Values (AMGV) — Complete Self-Hosted & Offline Package

Everything needed to run Glitch Values (AMGV) offline on your computer or on any Node.js host (Render, Railway, Fly.io, VPS, Pterodactyl, Replit, etc.) with all **1,790 Adopt Me items** bundled right inside `data/pets.json`.

## One-Click Local / Offline Start
1. Install **Node.js 20+**.
2. Extract this ZIP folder anywhere on your computer.
3. **Windows**: Double-click `start-offline.bat`.
   **Mac / Linux**: Run `./start-offline.sh` in Terminal.
4. Open **`http://localhost:3000`** in your browser!

*(Manual option: run `npm install` once, then `npm start`.)*

## Hosting on Another Platform (Render / Railway / VPS)
- **Install Command**: `npm install`
- **Start Command**: `npm start`
- **Port**: Automatically reads `process.env.PORT` (defaults to `3000`).
- **Environment Variables** (copy `.env.example` to `.env`):
  - `GEMINI_API_KEY` *(optional)*: Enables the built-in Admin AI Assistant (code editor, screenshot vision, Undo/Redo, cleanup audit). Everything else (values, calculator, themes, music, Admin folders, backups, sync) works 100% without it.

## Auto-Updating Without Re-Downloading ZIPs
- Inside AI Studio, **every edit you make here automatically stays inside the live Admin Panel `.zip` download** — the download endpoint now builds a brand-new archive on the fly every time you click **Download Full .zip**.
- To make an **external host** (like Render or Railway) auto-update whenever code changes here, connect your AI Studio app to **GitHub** and link that GitHub repo to your hosting provider so it redeploys automatically on every push.

## What's Included in This Package
- **All 1,790 items (`data/pets.json`)**: 1,790 AMVGG valued, 1,731 Elvebredd valued (plus `data/elve_backup.json` offline backup and cached images in `data/img_cache/`).
- **Clean Item Image Routes**: `/pet/goose/pfp`, `/pet/bat-dragon/pfp`, `/car/cloud-car/pfp`, etc. (served from local cache first, then live upstream fallback).
- **Organized Admin Panel (`/admin`)**: Collapsible folders (**Home**, **Site**, **Catalog**, **Logs & Backups**) with Credits & Discord, Theme Manager, Feature Controls, Value Alerts, searchable Logs, Updates, Backups Center, Cleanup Scanner, and AI Assistant with live code editing & Undo/Redo.
- **Lo-Fi Audio (`public/audio/`)**, custom themes (`Haetae Typhoon`, `Rainbow Prism`), WFL calculator, smart acronym search (`ssbd`, `ccbd`, `shdw`), and live hourly auto-sync when online.
