# JS TOPRECON

JS TOPRECON is a premium automotive dealership website project for imported and recon cars.

## Technology stack

- HTML5
- CSS3
- Vanilla JavaScript (ES6+)

The project uses no frontend framework or build tooling and is structured for static hosting on GitHub Pages.

## Folder structure

```text
JS-TOPRECON/
├── index.html
├── inventory.html
├── car-details.html
├── about.html
├── contact.html
├── admin/
│   ├── login.html
│   ├── dashboard.html
│   ├── vehicles.html
│   ├── add-vehicle.html
│   ├── edit-vehicle.html
│   └── settings.html
├── css/
│   ├── style.css
│   ├── navbar.css
│   ├── homepage.css
│   ├── inventory.css
│   ├── details.css
│   ├── contact.css
│   └── admin.css
├── js/
│   ├── main.js
│   ├── language.js
│   ├── vehicles.js
│   ├── inventory.js
│   ├── vehicle-details.js
│   ├── filters.js
│   ├── contact.js
│   ├── whatsapp.js
│   ├── admin.js
│   ├── admin-vehicles.js
│   ├── admin-add-vehicle.js
│   ├── admin-edit-vehicle.js
│   ├── supabase-config.js
│   ├── supabase-client.js
│   └── site-analytics.js
├── supabase/
│   ├── config.toml
│   ├── functions/
│   │   └── record-analytics/
│   │       └── index.ts
│   ├── migrations/
│   │   └── 20261230152056_dashboard_analytics_v2.sql (applied)
│   ├── legacy/
│   │   └── 20261230000000_dashboard_analytics.sql (archived; not applied)
│   └── tests/
│       └── dashboard-analytics.test.mjs (client timer mocks)
└── assets/
    ├── images/
    │   ├── logo.png
    │   ├── hero.jpg
    │   └── vehicles/
    └── icons/
```

## Run locally

Open `index.html` directly in a browser, or serve the `JS-TOPRECON` directory using any static HTTP server. No installation or build step is required.

## Supabase client setup

The Supabase JavaScript Client v2 is loaded from jsDelivr before the local configuration and client initialization scripts on each page. Add your Supabase Project URL and Publishable Key to `js/supabase-config.js`. Do not put a Secret Key or Service Role Key in frontend files.

With placeholder values still present, the browser console reports that the client was not initialized. After valid configuration and a successful CDN load, the client is available as `window.JSToprecon.supabaseClient`. Public vehicle pages use it for vehicle reads and public image URLs; Admin pages use Supabase Authentication and the existing authorization checks. Never put a Secret or Service Role key in frontend files.

## Dashboard Analytics backend

The local `record-analytics` Edge Function accepts the qualified page and vehicle-view events sent by `js/site-analytics.js`. It validates page/type combinations, normalizes `/` and `/index.html` to `index.html`, and inserts using the server-only `SUPABASE_SERVICE_ROLE_KEY`; that key must never be added to frontend code. Its Supabase function config disables gateway JWT verification so the public site can invoke it with the configured Publishable Key. The function is deployed (version 1, ACTIVE) and the v2 migration was applied on 2026-12-30 to the existing js-toprecon Supabase project.

`supabase/tests/dashboard-analytics.test.mjs` contains local mocks for the client-side qualified-view timers. The legacy migration was verified as unapplied and moved without changing its contents to `supabase/legacy/` so it cannot be accidentally applied by the CLI. The v2 migration filename matches the remote deployment version: `20261230152056_dashboard_analytics_v2.sql`. The SQL contents remain unchanged. The deployed project validates inserts and Admin RPCs; test events were removed. Frontend deployment remains separate.

## Analytics completion and deployment

The dashboard now reads the three Admin RPCs directly after the existing admin authorization check, without loading the full vehicle inventory. It supports refresh, 7/30/90-day presets, custom ranges up to 366 days, a daily counts table, and most-viewed-vehicle filtering. A view is a qualified event, not a unique visitor.

Reproduce the offline tests with Node.js 24+:

```sh
node --test supabase/tests/*.test.mjs
```

20 mock tests passed. TypeScript was parsed and the actual Edge handler executed with a mocked SDK, not in Deno. The optional Python/Playwright browser smoke test is at `supabase/tests/dashboard-browser-smoke.py`; the build environment did not have working Chromium, Deno, or PostgreSQL. Production database and direct HTTP endpoint verification have passed. Real browser rendering and frontend end-to-end verification remain pending.

**Read [ANALYTICS-DEPLOYMENT.zh-CN.md](ANALYTICS-DEPLOYMENT.zh-CN.md) before deployment.** The two scripts in `supabase/checks/` are read-only catalog checks. Do not blindly run both legacy and v2 migrations. The v2 migration is already applied on js-toprecon. Do not run it again. The public endpoint does not authenticate visitors or prevent fabricated view events.

## Development roadmap

1. Establish the responsive site layout, shared design system, navigation, and footer (complete).
2. Build the homepage and vehicle inventory presentation.
3. Add inventory filtering and vehicle detail pages.
4. Add contact and WhatsApp inquiry experiences.
5. Develop the admin page interfaces.
6. Connect a production data source and complete accessibility, SEO, and cross-device checks.
