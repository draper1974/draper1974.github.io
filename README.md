# Computer Science Revision Hub – all courses

The landing page at https://draper1974.github.io/. It links to one revision hub per Cambridge Computer Science course. Each hub is its own repository.

| Course | Repository | Hub page |
|---|---|---|
| Cambridge IGCSE 0478 | `igcse-cs-games` | https://draper1974.github.io/igcse-cs-games/ |
| Cambridge International AS Level 9618 | `as-cs-revision` | https://draper1974.github.io/as-cs-revision/ |
| Cambridge International A Level 9618 | coming soon (`alevel-cs-revision`) | – |

The page is one self-contained `index.html` (Google Fonts only). When a new course goes live, turn its dashed "footprint" on the board into a fitted chip linking to its hub, and update the resource counts on the other chips.

Other files here, used by all three sites:
- `404.html` – the "page not found" page (copies are in the other two repositories too)
- `favicon.svg`, `favicon.ico`, `apple-touch-icon.png` – the tab and home-screen icon (a chip)
- `og-image.png` – the 1200 × 630 picture shown when a link is shared

Progress: each resource writes a summary to `localStorage['cshub-progress']` (keys like `igcse/ch1-binary-loom`). All three sites share the address draper1974.github.io, so the chips here can show course progress. "Reset all my progress" clears everything saved in the browser for this address.

