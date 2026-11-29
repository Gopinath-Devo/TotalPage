<p align="center">
  <img src="icons/icon-128.png" width="96" height="96" alt="TotalPage icon">
</p>

<h1 align="center">TotalPage - Full Page Screen Capture</h1>

<p align="center">
  Full-page screenshot capture, annotation, and smart PDF export for Chrome and Edge.<br>
  100% free. No accounts. No telemetry.
</p>

<p align="center">
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-044B2E.svg"></a>
  <img alt="Manifest V3" src="https://img.shields.io/badge/manifest-v3-044B2E.svg">
  <img alt="Chrome & Edge" src="https://img.shields.io/badge/browser-Chrome%20%7C%20Edge-044B2E.svg">
  <img alt="Version" src="https://img.shields.io/badge/version-1.0.1-044B2E.svg">
</p>

---

## Overview

TotalPage captures an entire webpage — not just the visible viewport — in a single click, including long scrolling pages, single-page apps, and nested scroll containers. It then opens a full annotation studio where you can mark up the capture and export it as a PNG, JPG, or a paginated, text-aware PDF.

Everything runs locally in the browser. There are no accounts to create, no servers involved in the capture pipeline, and no usage tracking.

## Features

- **Full-page capture** — scrolls and stitches the entire page, including standard sites, SPAs (Notion, Slack, Gmail-style layouts), and nested scrollable containers
- **Smart element handling** — sticky/fixed headers and floating widgets (including inside open Shadow DOMs) are detected and hidden after the first frame so they don't repeat down the page; CSS animations and transitions are frozen during capture so nothing shifts mid-scroll
- **HiDPI-accurate stitching** — frames are cropped and aligned using `devicePixelRatio`-scaled, rounded boundaries so seams never gap or overlap, with exact remainder math on the final frame to avoid duplicated footers
- **Annotation studio** — select/move, crop, arrow, rectangle, ellipse, freehand highlighter, text, and blur/pixelate redaction, with full undo/redo history
- **URL & timestamp stamp banner** — optional browser-style header rendered above the capture showing the page title, source URL, and capture date
- **Smart multi-page PDF export** — scans for genuine whitespace bands (paragraph gaps, section margins) near each page boundary and slices through their center, so page breaks never cut through a line of text or an image; supports A4, Letter, and fit-to-single-page
- **One-click export** — copy to clipboard, download PNG (lossless), download JPG (adjustable quality), or PDF
- **Live permissions manager** — see the real GRANTED / NOT GRANTED status of file:// access, all-sites access, downloads, and clipboard, with one-click request/revoke
- **Zero paywalls** — every feature above is unlocked by default

## Installation

TotalPage is not yet published on the Chrome Web Store or Edge Add-ons store. Install it from source:

1. Download or clone this repository
   ```bash
   git clone https://github.com/Gopinath-Devo/TotalPage.git
   ```
2. Open `chrome://extensions` (or `edge://extensions`)
3. Enable **Developer mode** (top-right toggle)
4. Click **Load unpacked** and select the `TotalPage` folder
5. Pin the extension to your toolbar for quick access

## Usage

| Action | How |
|---|---|
| Capture the current tab | Click the toolbar icon, or press `Alt+Shift+P` |
| Cancel a capture in progress | Click **Cancel** in the popup (useful on infinite-scroll feeds) |
| Annotate a capture | The editor opens automatically once stitching finishes |
| Export | Use the toolbar's export button for clipboard / PNG / JPG / PDF |
| Change settings | Click the gear icon in the popup, or open the extension's options page |

## Permissions

TotalPage requests the minimum permissions needed to function, and everything beyond the baseline is optional and requested on demand from Settings → Permissions:

| Permission | Why it's needed |
|---|---|
| `activeTab` | Capture the page you're currently viewing |
| `scripting` | Inject the capture/scroll logic into the active tab |
| `storage` | Save your preferences locally |
| `downloads` *(optional)* | Custom download directories / "Save as" |
| `<all_urls>` *(optional)* | Capture without a per-site permission prompt |
| File URL access *(optional, toggled via `chrome://extensions`)* | Capture pages opened from disk |

## Project structure

```
TotalPage/
├── manifest.json
├── background.js          # MV3 service worker — orchestrates the capture pipeline
├── content/
│   └── scroller.js        # Injected into the page — scrolling, DOM measurement, frame prep
├── popup/                 # Toolbar popup — zero-click capture + live progress
├── editor/                # Annotation studio, Files view, and Settings
├── utils/
│   ├── smart-pdf.js       # Whitespace-aware multi-page PDF generator
│   └── storage.js         # IndexedDB transfer layer for large captures
└── icons/
```

## Reporting issues

Found a bug, or have an idea for something TotalPage should do? Please open an issue using one of the templates below — they ask for the details (browser/version, repro steps, console errors, etc.) that make it much faster to track down and fix:

- 🐞 [Report a bug](https://github.com/Gopinath-Devo/TotalPage/issues/new?template=bug_report.yml)
- 💡 [Request a feature](https://github.com/Gopinath-Devo/TotalPage/issues/new?template=feature_request.yml)
- 📋 [Browse all issues](https://github.com/Gopinath-Devo/TotalPage/issues)

Have a question instead? Use [Discussions](https://github.com/Gopinath-Devo/TotalPage/discussions) rather than opening an issue.

## Contributing

Pull requests are welcome. For anything beyond a small fix, please open an issue first (using a template above) to discuss what you'd like to change.

## Support

If TotalPage is useful to you, consider [buying me a coffee](https://www.buymeacoffee.com/DeluluTechCraft) — it's also linked from the extension's Settings → Support page.

## License

MIT © 2026 [Delelu Tech Craft](LICENSE)
