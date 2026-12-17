# AASHRAY Glass V2.0 — approved visual reference

Frozen 17 December 2026, application V0.5.54. Owner selected this interface as the preferred reference for future apps. The earlier Glass V1.0 archive remains unchanged.

## Exact source

- Archive branch: [design/aashray-glass-v2.0-20261217](https://github.com/darvasboys-lab/aashraypain/tree/design/aashray-glass-v2.0-20261217)
- Immutable reference commit: [84741269745ac214f70a50fd0f17bd5a06f2bf9c](https://github.com/darvasboys-lab/aashraypain/commit/84741269745ac214f70a50fd0f17bd5a06f2bf9c)
- [Stylesheet](https://github.com/darvasboys-lab/aashraypain/blob/84741269745ac214f70a50fd0f17bd5a06f2bf9c/public/aashray.css) — Git blob 868fe5fcb67220a8330c06aff2c6beace503148b
- [HTML shell](https://github.com/darvasboys-lab/aashraypain/blob/84741269745ac214f70a50fd0f17bd5a06f2bf9c/public/index.html) — Git blob 4784e4a6bb6a5d9f58eeb526b74cbc1c6ca217cb
- [UI rendering](https://github.com/darvasboys-lab/aashraypain/blob/84741269745ac214f70a50fd0f17bd5a06f2bf9c/public/app.js) — Git blob c17ca6db310c1cadcd8542036b678917ed35f70f
- Branding: public/aashray-icon.svg, PNG icons and manifest.webmanifest.
- Synthetic demo builder: preview/build.mjs and preview/runtime.js.

The archive contains the exact committed source, not a live database or a verified capture of the deployed browser. Do not move the archive branch forward; pin references by commit SHA.

## Visual language

| Element | Reference |
| --- | --- |
| Neutral background | #edf0f4, with soft radial light |
| Glass surface | rgba(255,255,255,.78), white edge, restrained shadow |
| Text | #20242b primary, #626b78 secondary |
| Typography | Native system stack, compact hierarchy |
| Cards | Rounded 22px desktop, 19px mobile; subtle border and shadow |
| Header | Frosted glass with AASHRAY silver shimmer and star |
| Interaction | Raised ward/bed buttons, tactile press, native inputs |
| Clinical colour | Green #34c759, yellow #ffcc00, orange #ff9500, red #ff3b30, pending #c4cbd5; use the existing approved clinical mappings only |
| Progress | Thin rounded bars, muted blue percentages, secondary grey counts |
| Analytics | Separate Smart Analysis entry; Today/Yesterday selector, three compact views, donut charts, expandable staff/child cards |
| Staff presence | Green online dot only; no offline dot |
| Mobile | Compact spacing, legible controls, responsive layout, reduced-motion support |

## How to reuse

1. Use the pinned CSS and matching HTML/rendered component markup as visual reference. The stylesheet is layered; preserve the cascade when extracting components.
2. Reuse glass cards, typography, segmented controls, buttons, progress bars, compact legends and chart presentation. Adapt brand and domain-specific semantics in the destination app.
3. Do not replace a newer app's entire app.js, backend, migrations, account rules or clinical scoring with the archived versions. The archived app.js is an implementation reference, not a standalone design library.
4. Test mobile widths, keyboard access, contrast, reduced motion and existing workflows before shipping. Do not reuse clinical colour thresholds for unrelated scales without validation.
5. For an isolated source preview, clone into a separate directory and check out the pinned commit. Run the existing synthetic preview builder locally (Node 22+):

```powershell
git clone https://github.com/darvasboys-lab/aashraypain.git aashray-glass-reference
cd aashray-glass-reference
git checkout --detach 84741269745ac214f70a50fd0f17bd5a06f2bf9c
node preview/build.mjs
python -m http.server 8787 --bind 127.0.0.1 --directory preview-dist
```

Open http://127.0.0.1:8787. The preview builder uses synthetic in-memory data; do not enter real identifiers. The preview itself has not been browser-tested as part of this archival operation. No remote deployment, D1 database, credentials or real clinical records are required.

## Preservation rule

Future improvements belong on normal development branches. When a newer design is approved, create a new dated archive rather than altering this one. Keep this reference available for other applications without modifying their functional or security logic.
