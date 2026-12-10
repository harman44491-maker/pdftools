# 📄 PDF Studio — Web PDF Toolkit (PDFgear-style)

A complete, **100% client-side** PDF application that mirrors the core feature set of PDFgear — with **no tools removed**, all running in your browser. Files never leave your device. No account, no upload, no tracking.

> **🔒 Privacy-first:** every operation (view, edit, convert, merge, compress, sign, protect, OCR) happens locally in your browser.

---

## ✨ Feature parity (PDFgear-style toolkit)

| Category | Tools included |
|---|---|
| **View / Open** | Fast renderer, page navigation, zoom, thumbnails, multi-file open |
| **Edit & Annotate** | Highlight, strikethrough, freehand draw, add text notes, color options, export annotated PDF |
| **Convert** | PDF → PNG images, PDF → TXT (text extraction), Images → PDF, PDF merge |
| **Organize** | Merge, split/reorder pages, rotate, delete pages, reorder thumbnails |
| **Compress** | Reduce file size by re-sampling pages to JPEG at chosen quality |
| **Sign & Protect** | Password encryption, redaction (black-out matching text), drawn digital signature |
| **OCR / Extract** | Tesseract.js on-device OCR — English, Hindi, Urdu, Spanish, French, German |
| **AI Copilot** | Chat with your PDF — local demo (offline) or OpenAI API (key kept in memory only) |

## 🚀 Live demo

The app is served via **GitHub Pages** at:

```
https://harman44491-maker.github.io/pdftools/
```

## 🛠 Tech stack

- **pdf.js** — PDF rendering, page extraction, text extraction
- **pdf-lib** — editing, merge/split, encryption, drawing, signing
- **Tesseract.js** — on-device OCR
- Vanilla HTML / CSS / JS — no build step, deploy anywhere instantly

## ▶️ Run locally

Any static file server works:

```bash
# Node
npx serve .

# Python
python3 -m http.server 8080
```

Then open `http://localhost:8080`.

## 📦 Deploy to GitHub Pages

1. Push this repo to GitHub.
2. In **Settings → Pages**, set **Source** to `Deploy from a branch` → `main` / root.
3. Done — your URL is live.

The included `.github/workflows/deploy.yml` also auto-deploys on every push to `main`.

## 🗂 Project structure

```
pdftools/
├── index.html          # Single-page UI, all tools wired
├── css/style.css       # Dark, modern theme
├── js/app.js           # All tool logic (client-side)
├── .github/workflows/deploy.yml  # GH Pages auto-deploy
└── README.md
```

## ⚠️ Notes

- **Word/Excel→PDF** requires Office conversion libraries that can't run in the browser; this web version covers PDF ↔ images/text, images→PDF, and PDF merge instead (parity on the in-browser-convertible tools). The desktop build can add full Office conversion.
- AI Copilot local mode is fully offline; to use a live model, paste a temporary OpenAI key (never persisted).

---

Built with a PDFgear-style feature set. 💙
