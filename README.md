# Konnector Tech

**Technology delivered. End2End.**

[Visit the Site Walk](https://www.konnectortech.com/) · [Explore services](https://www.konnectortech.com/#promise) · [How we deliver](https://www.konnectortech.com/#discover) · [Start a project](https://www.konnectortech.com/#contact)

[![The Site Walk opens at a construction site with the illuminated Konnector mark above a cyan path.](rebuild/walk/assets/walk/media/01-top-m.jpg)](https://www.konnectortech.com/)

Konnector LLC helps public and private sector organizations connect systems and deliver technology projects. A client can ask us to integrate two applications or manage an entire program, from the first plan through handover.

## Six services

| Service | What we do |
| --- | --- |
| Technology Integration Specialist | Connect applications through APIs, map data between systems and automate workflows. |
| Technology sales and sourcing | Select hardware and software, check compatibility and arrange licensing. |
| Project and program management | Coordinate teams and vendors, manage schedules and budgets, and help recover delayed projects. |
| Product management and strategy | Research user needs, prioritize features and plan releases. |
| Technology implementation and adoption | Configure systems, migrate data, train users and support go-live. |
| Specialist staffing and teaming | Fill specialist roles on a client team or join a prime contractor on a bid. |

## The Site Walk

Visitors follow a cyan line through five stages of an illustrative project. At **Discover**, the client defines success. At **Plan**, the team agrees on scope, timing and cost. **Build & integrate** connects the systems. **Test & accept** shows the evidence against each agreed criterion. At **Hand over**, the client takes over with trained users and a support plan.

The tour uses scroll-controlled film clips, with stills for reduced motion and data saver. Visitors can request an integration assessment or describe a project. Konnector promises a reply within 48 hours.

## Working on the website

The production source is [`rebuild/walk/`](rebuild/walk/) on **`main`**. Cloudflare Pages runs `npm run build:production` from `rebuild/` and serves `out/`. The top-level `index.html` and the Next.js app under `rebuild/src/` are earlier designs.

| To change | Start here |
| --- | --- |
| Page copy, sections and navigation | [Site Walk HTML](rebuild/walk/index.html) |
| Layout, interactions and film playback | [Styles, scripts and media](rebuild/walk/assets/walk/) |
| Service selection and description validation | [Shared form rules](rebuild/walk/assets/walk/enquiry.js) |
| Enquiry handling and notifications | [Cloudflare Pages Function](rebuild/functions/api/contact.js) |
| Asset versions and response headers | [Production build script](rebuild/scripts/build-production.mjs) |

See the [developer guide](rebuild/README.md) for local previews, tests and delivery troubleshooting. The [Site Walk notes](rebuild/walk/README.md) describe the film formats and 3D fallback.
