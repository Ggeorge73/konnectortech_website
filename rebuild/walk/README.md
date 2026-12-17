# Site Walk

The konnectortech.com homepage as a walk through a construction site: one cyan line from the site entrance, past the
five stage gates (Discover, Plan, Build & integrate, Test & accept, Hand over), to the head office and a night view of
the logo. Each section plays a film clip that follows the scroll, with a live 3D scene underneath as the fallback.

This folder is the finished static site. `npm run build:production` copies it to `out/`, writes `_headers` and adds
the bot-check key (see `../README.md`, "Site Walk"). It is not built from `src/`.

| Part | Where |
| --- | --- |
| Page, styles, scripts | `index.html`, `assets/walk/*.css`, `assets/walk/*.js` (three.js r128 is self-hosted) |
| Film clips and stills | `assets/walk/media/`: 11 sections × 4 cuts (`NN-name.mp4` 1080p desktop, `-m` 720p for landscape phones and tablets, `-p` 1080×1920 tall shot for portrait screens, `-pc` the older portrait crop, used with `?tall=0`) plus a still per cut |
| Contact form | posts to `/api/contact` (`../functions/api/contact.js`): reply within 48 hours, visitor confirmation email |

All scripts and styles are files on the site itself, so the Content-Security-Policy allows no inline code. Media is
served from the site (no file is over 25 MiB, the Cloudflare Pages limit) and cached for a week. The production build
tags each clip and poster address with a fingerprint of the file (`?v=`), so a replaced clip reaches everyone at once.

Reduced motion or data saver show stills only. `?tall=0` uses the older portrait crops; `?walk3d` shows the five
stages on the live 3D scene instead of film; `?nofilm` turns the film layer off.
