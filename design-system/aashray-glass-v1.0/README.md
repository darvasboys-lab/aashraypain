# AASHRAY Glass — Design System v1.0

Approved visual reference: AASHRAY V0.5.6, 16 December 2026. Named reusable UI baseline for future applications.

## Frozen reference
- Exact stylesheet: `aashray-glass.css` (unaltered copy, including historical cascade and responsive overrides).
- `showcase.html`: standalone visual reference using that stylesheet, with synthetic UI examples only, no API or patient data.
- Original complete interface and interaction source: [frozen V0.5.6 commit](https://github.com/darvasboys-lab/aashraypain/tree/6cb8fed48ad90bf28a59c62ee4ee294a57212477); see public/index.html, public/app.js and public/aashray.css. Use this immutable commit, not the evolving main branch, when reproducing the exact original.
- This directory is documentation/design reference only; it is not part of the deployed Worker assets.

## Visual identity
Neutral, light, iOS-inspired glass with very restrained depth; no bright decorative colors or excessive blur. Use the system font stack, not a downloaded font.

| Token | Value |
|---|---|
| Page background | #edf0f4 |
| Main ink | #20242b |
| Secondary text | #626b78 |
| Border | #dce1e8 |
| Slate accent | #465568 |
| Primary action | #344357 |
| Primary hover | #29374a |
| Glass card | rgba(255,255,255,.78) |
| Solid glass fallback | #f9fafb |
| Selected | #e4eaf2 |
| Selection border | #52647a |
| Focus | #607895 |
| Occupancy track | #e1e7ee |
| Occupancy fill | #91a8bd |
| Active occupancy fill | #758fa9 |
| Progress | #16834f |
| Destructive action | #8b4e55 |

## Geometry and behavior
- System font: -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Arial, sans-serif; normal text 15px, main heading 22px (18px mobile), small labels 11–12px. Font weights 500–700; restrained tracking.
- Card radius 22px desktop / 19px mobile, padding 18px / 14px; primary controls 13px radius and 44px minimum touch height; input text 16px.
- Soft ambient shadow 0 8px 28px rgba(32,43,59,.055), 0 1px 3px rgba(32,43,59,.045).
- Frosted header with blur(20px) saturate(115%); dialog radius 24px with 4px backdrop blur; max content width 1000px.
- Raised ward/bed tiles use subtle 3px depth and short 130ms press animation (translateY(3px) scale(.97)).
- Ward tiles show only a name and a 4px rounded bottom progress bar. Animate width from previous to new value over 650ms; exact count remains accessible and in expanded details. No water fill, handles or visible percentage.
- Onboarding uses simple role selection and large glass cards; use one shared entry point when appropriate.
- Assessment headings use a prominent abbreviation and the full name in parentheses on the next line in smaller muted text.
- Use collapsible sections for dense reference material, a circled information icon, and a connected newest-first timeline for history.
- Responsive layouts: mobile at 550px, tighter header at 420/375px; desktop centered. Respect reduced motion and reduced transparency. Keep readable contrast and visible keyboard focus.
- Semantic green/amber/coral/deep red/grey clinical colors are separate from decorative slate. Reuse the appearance but do not copy pain thresholds into unrelated apps.

## How to reuse
Copy the frozen stylesheet and use the matching component classes. The CSS includes app-specific selectors and legacy overrides: preserve cascade order for exact reproduction, then scope or refactor carefully for new products. Open showcase.html locally for a static component reference. Adapt brand, icons, information architecture, domain-specific colors, authentication, accessibility, and business logic to each future app. Never copy clinical records, credentials or clinical scoring logic as design assets. Do not silently restyle this frozen v1.0; create a new version if the design evolves.

Reference phrase for future work: **Use AASHRAY Glass UI v1.0.**
