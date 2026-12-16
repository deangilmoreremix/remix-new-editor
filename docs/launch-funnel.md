# SmartVideo AI launch funnel pages

Static pages under `public/launch/`, plus the partners page at `public/partners/`. All copy, prices, links and dates are **placeholders**. Every page, including the partners page, is `noindex` until you remove the robots meta tag.

| URL | Page | Role |
|---|---|---|
| `/partners/` | Partner / JV page | Recruits affiliates (3-day pre-launch, 5-day cart) |
| `/launch/` | Front-end sales page | Main offer |
| `/launch/pro/` | Pro Unlimited | Upgrade 1 |
| `/launch/max/` | Max Integrations | Upgrade 2 |
| `/launch/agency/` | Agency | Upgrade 3 |
| `/launch/teams/` | Teams | Upgrade 4 |
| `/launch/bundle/` | Bundle | Every upgrade in one deal, with coupon and countdown |
| `/launch/checkout/` | Bundle, split payment | "3 easy payments" checkout |

## Where to edit

- `public/launch/config.js`: prices, checkout links, the cart-close time (drives every countdown), coupon code, guarantee days, the "No thanks" flow between pages. **Change a price here once and every page updates.**
- `public/launch/content.js`: headlines, bullets, FAQs, testimonials, bonuses for each page. Put `*asterisks*` around words for the gradient italic emphasis. Tokens such as `{pro}`, `{bundle}`, `{days}`, `{code}`, `{total}` and `{save}` are filled from `config.js`.
- `public/partners/partners.js`: the `CONFIG` block (dates, contests, pricing table, terms, swipes) for the partners page. Keep its funnel prices in step with `config.js`.
- `public/launch/launch.css`: extra components and the four accent themes (`.t-pro`, `.t-max`, `.t-agency`, `.t-teams`). Base styles come from `public/partners/partners.css`.

Each page is a small HTML shell (`<body data-page="...">`) that the renderer in `public/launch/launch.js` fills from the two content files.

## Before going live

1. Replace every `#` in `config.js` `links` with real checkout and legal URLs.
2. Replace placeholder testimonials, bonuses, comparison rows and FAQ answers. Do not publish income or results claims you cannot back up.
3. Set `draft: false` in `config.js` to remove the draft note from the footer.
4. Remove `<meta name="robots" content="noindex, nofollow">` from the pages you want indexed (at least `/launch/` and `/partners/`; the partners page has the tag in `public/partners/index.html`).
5. Confirm the cart-close time in `config.js` matches the partners page schedule.
