# Grocery Management Application

Lightweight Grocery Management Web App with JSON-based in-memory storage, import/export, and price analytics dashboard.

## Features
- Category management with drag & drop ordering
- Item management with measurement types and default units
- Order creation with bulk add and manual add
- Order export to PDF (two-column, minimal pages)
- Unit conversion for dashboard metrics
- Price hike dashboard using Chart.js
- JSON import/export and CSV price report export
- Local storage persistence (web)

## Project Structure
- `src/types.ts`: core data model
- `src/storage.ts`: JSON validation + localStorage persistence
- `src/utils.ts`: unit conversion + formatting helpers
- `src/App.tsx`: UI and feature logic

## Getting Started
```powershell
npm install
npm run dev
```

## Build
```powershell
npm run build
npm run preview
```

## JSON Format
All data is stored in a single JSON object:
```json
{
  "meta": { "version": "1.0", "currency": "INR" },
  "unitConfig": {
    "weight": { "baseUnit": "kg", "units": { "kg": 1, "gram": 0.001 } },
    "liquid": { "baseUnit": "litre", "units": { "litre": 1, "ml": 0.001 } },
    "count": { "baseUnit": "piece", "units": { "piece": 1 } }
  },
  "categories": [],
  "orders": []
}
```

## Manual Editing
Edit `data/seed.json` to maintain your own categories/items; this file is also used as the default dataset on first load. Keep item `id` values unique within a category to avoid drag-and-drop issues, then use the Import button in the app to replace the in-memory data.

## Mobile (APK) Path
This app is ready for Capacitor integration:
```powershell
npm install @capacitor/core @capacitor/cli
npx cap init "Grocery Manager" "com.yourcompany.grocery"
npm run build
npx cap add android
npx cap copy
npx cap open android
```

### Share PDF (WhatsApp)
The **Share PDF** button uses Capacitor Share + Filesystem plugins. On Android, it opens the system share sheet where you can select WhatsApp.
```powershell
npm install @capacitor/share @capacitor/filesystem
npx cap sync android
```

## Notes
- Prices can be left blank at order time; update after delivery.
- Dashboard uses normalized base units ($kg$, $litre$, $piece$).
- Import replaces the current in-memory dataset after validation.
- Delivery address is managed in settings and can be overridden per order; PDF/share uses the per-order address when set.

## Tamil PDF Font Fix
PDF export is rendered from HTML using your browser fonts, which preserves Tamil glyphs. Ensure the Tamil font file exists:
- `public/fonts/Noto_Sans_Tamil/static/NotoSansTamil-Regular.ttf`
- Reload the app and export/share the PDF again.
