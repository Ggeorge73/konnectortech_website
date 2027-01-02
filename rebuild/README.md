# Konnector Tech website development

## Site Walk

Cloudflare Pages builds the [Site Walk](walk/README.md) from [walk/](walk/). Run the commands below from `rebuild/` with Node.js 22. The [production script](scripts/build-production.mjs) copies the static files to `out/`, adds asset fingerprints, writes security and caching headers, and checks file sizes. Each build replaces `out/`.

| Pages setting | Value |
| --- | --- |
| Production branch | `main` |
| Root directory | `rebuild` |
| Build command | `npm run build:production` |
| Output directory | `out` |
| Form endpoint | [`POST /api/contact`](functions/api/contact.js) |

### Preview locally

Use a fresh terminal with `KT_SITE` unset. Set `CF_PAGES_BRANCH` to `qa` for a preview build with indexing disabled. The build treats an unset branch as production. A local preview needs no production credentials.

**PowerShell**

```powershell
npm ci
$env:CF_PAGES_BRANCH = "qa"
npm run build:production
npm run serve
```

**Bash**

```bash
npm ci
CF_PAGES_BRANCH=qa npm run build:production
npm run serve
```

Open [localhost on port 4173](http://localhost:4173). The [local server](scripts/serve.mjs) runs the form handler with an in-memory store and no email or CRM credentials. Use synthetic data. Stopping the server clears the store.

### Verify a change

After building the preview, run these commands in `rebuild/`. Install the Playwright browsers once per environment.

```sh
npm run test:unit
npx playwright install chromium firefox webkit
npx playwright test -c playwright.walk.config.ts
```

The [Site Walk suite](tests/walk/production.spec.ts) starts its own server on port 4186. It exercises navigation, responsive layouts and the enquiry flow. The [unit tests](tests/unit/) cover the handler and signed CRM requests using test doubles. [Rebuild CI](../.github/workflows/rebuild-ci.yml) also tests the earlier Next.js site. If you run `npm run build` or `npm run verify`, rebuild the Site Walk preview before running the Walk suite again.

## Enquiries

The [page](walk/index.html) and [handler](functions/api/contact.js) share [service names and description rules](walk/assets/walk/enquiry.js). Keep the service labels aligned across the page, form and tests. A visitor's own description must contain at least ten characters after removing whitespace, formatting characters and any recognized legacy prompt.

| Setting | Use |
| --- | --- |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Public site key injected during the production build. The standard production build fails if it is missing. |
| `TURNSTILE_SECRET_KEY` | Server-side verification of Turnstile responses. Pair it with the site key for the same environment. |
| `ENQUIRIES` | Cloudflare KV binding for rate limits and enquiry records. |
| `RESEND_API_KEY`, `NOTIFY_FROM` | Resend credentials and sender address for notifications and visitor confirmations. |
| `NOTIFY_TO`, `CONFIRM_REPLY_TO` | Preview recipient and reply address. On the apex and www domains the handler uses the company contact address. |
| `LEAD_WEBHOOK_URL`, `LEAD_WEBHOOK_SECRET` | Optional signed delivery to the CRM website-enquiry endpoint. Configure both together only when the receiving environment is ready. |

Keep server secrets in the hosting environment. Use separate preview and production settings. A configured preview can send real email. Use the local server for routine form checks.

### Troubleshooting delivery

- **HTTP 503** with `rate_limit_unavailable` means the rate-limit check failed before delivery. Check the KV binding and availability. The response asks the visitor to retry after 60 seconds.
- **Owner notification failed.** For `owner_notification_failed` or `owner_notification_not_configured` with `saved=true`, use the logged UTC timestamp to locate the `enquiry:` record and check Resend. If both storage and owner notification fail for a valid enquiry, the handler returns HTTP 502.
- **CRM delivery failed.** If forwarding is enabled, compare `crm_delivery_failed` with the original stored enquiry and CRM receipt. The handler can retry temporary failures twice without repeating email delivery. Resubmitting the form creates a new enquiry.

A successful form response does not confirm delivery of the visitor email or the optional webhook. The visitor-facing reply promise is **48 hours**.

## Earlier designs

The repository root contains the original static homepage. The [Next.js app](src/) is a separate seven-scene story with a brief mode. Its content, proof records and feature flags apply to that version only. Keep `KT_SITE` unset for the Site Walk.

| Command or setting | Effect |
| --- | --- |
| `npm run dev` | Starts the Next.js development server. |
| `npm run build` | Exports the story to `out/`. Preview builds mark drafts and disable indexing. |
| `npm run verify` | Runs type checks, unit tests, the story build, performance budgets and story browser tests. |
| `KT_SITE=story` | Selects the story when running `npm run build:production`. Production checks come from [prebuild.mjs](scripts/prebuild.mjs). |

### Optional story sections

Delivery records, the credentials strip and procurement facts, the capability statement buttons and the people
profiles are hidden until the content exists. While a section is off, its nav and footer links, buttons, launch checks
and pages go with it (the frontier section stands in as scene 6, and `/proof/` answers 404). To bring one back, set its
variable to `1` for the story build and supply the corresponding content.

| Variable | Brings back |
| --- | --- |
| `NEXT_PUBLIC_SHOW_PROOF` | Delivery records: home scene 6, `/proof/` pages, nav and footer links |
| `NEXT_PUBLIC_SHOW_CREDENTIALS` | Credentials strip and the public-sector procurement facts table |
| `NEXT_PUBLIC_SHOW_CAPABILITY_STATEMENT` | "Download / Request capability statement" buttons (needs `NEXT_PUBLIC_CAPABILITY_STATEMENT_URL` to download) |
| `NEXT_PUBLIC_SHOW_PEOPLE` | "The people" on the About page |

Story content lives in [content/](content/), with copy and links in [site.ts](src/lib/site.ts). The optional settings are `NEXT_PUBLIC_BOOKING_URL`, `NEXT_PUBLIC_CAPABILITY_STATEMENT_URL`, `NEXT_PUBLIC_PLAUSIBLE_DOMAIN` and `NEXT_PUBLIC_HERO`. See [art production notes](art/README.md) and the [phase 5 review](docs/phase-5-gate.md) for the earlier visuals and test history.

For historical context, see the [original brand and site plan](https://github.com/Ggeorge73/konnectortech_website/blob/cb4173c45f3f1b3b01d82e5ea34c877353658f57/README.md) and [earlier design decisions](https://github.com/Ggeorge73/konnectortech_website/blob/cb4173c45f3f1b3b01d82e5ea34c877353658f57/rebuild/README.md). Their deployment instructions are obsolete.
