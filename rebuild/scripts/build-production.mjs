// `npm run build:production`, the command Cloudflare Pages runs for every deployment (root directory `rebuild`,
// output directory `out`). Cloudflare runs that same command for branch previews too. Only the main branch is the live
// site, so any other branch builds as a preview: marked noindex.
//
// What it builds: the Site Walk (walk/, a finished static site: the scroll-driven construction-site tour with its film
// clips). Set KT_SITE=story in the Pages build variables to build the previous story site (the Next.js app in src/)
// instead; that path is unchanged: preview helpers kept on branches, launch gate on main.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const branch = process.env.CF_PAGES_BRANCH;
const live = !branch || branch === 'main';

if (process.env.KT_SITE === 'story') {
  const env = { ...process.env };
  if (live) env.SITE_ENV = 'production';
  else delete env.SITE_ENV;
  console.log(live ? 'Production build (story site).' : `Branch "${branch}" is not main: building a preview of the story site instead.`);
  const r = spawnSync('npm', ['run', 'build'], { stdio: 'inherit', env, shell: process.platform === 'win32' });
  process.exit(r.status ?? 1);
}

const root = process.cwd(), src = path.join(root, 'walk'), out = path.join(root, 'out');
// The form handler (functions/api/contact.js) checks a Cloudflare Turnstile token whenever TURNSTILE_SECRET_KEY is set,
// which is a Production-only setting. The page needs the matching site key, or every live enquiry would be refused.
const siteKey = (process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || '').trim();
if (live && !siteKey && process.env.KT_ALLOW_NO_BOTCHECK !== '1') {
  console.error('Launch gate: NEXT_PUBLIC_TURNSTILE_SITE_KEY is not set for the production build, so the contact form could not pass the bot check.');
  process.exit(1);
}
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(src, out, { recursive: true, filter: (f) => path.basename(f) !== 'README.md' });

const index = path.join(out, 'index.html');
let html = fs.readFileSync(index, 'utf8');
// Refresh the cached interaction code and styles along with the page markup.
const assetVersion = file => createHash('sha256').update(fs.readFileSync(path.join(out, file))).digest('hex').slice(0, 10);
const appPath = 'assets/walk/app.js';
const app = fs.readFileSync(path.join(out, appPath), 'utf8');
fs.writeFileSync(path.join(out, appPath), app.replace("'./enquiry.js'", `'./enquiry.js?v=${assetVersion('assets/walk/enquiry.js')}'`));
html = html.replace(/\/(assets\/walk\/[\w.-]+\.(?:js|css))(?:\?v=\w+)?/g, (_, file) => `/${file}?v=${assetVersion(file)}`);
if (siteKey) {
  if (!/^[\w-]+$/.test(siteKey)) { console.error('NEXT_PUBLIC_TURNSTILE_SITE_KEY has unexpected characters.'); process.exit(1); }
  html = html.replace('<meta charset="utf-8">', `<meta charset="utf-8">\n<meta name="kt-turnstile" content="${siteKey}">`);
  if (!html.includes('name="kt-turnstile"')) { console.error('Could not place the bot-check key in walk/index.html.'); process.exit(1); }
}
if (!live) html = html.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="robots" content="noindex, nofollow">');
// Version tags for the film clips and posters: film.js adds ?v=<fingerprint> to each media address, so a replaced
// clip gets a new address and reaches every browser and Cloudflare edge at once (media is cached for a week).
const mediaDir = path.join(out, 'assets/walk/media');
const mediaV = Object.fromEntries(fs.readdirSync(mediaDir).filter((f) => /\.(mp4|jpg)$/.test(f)).sort()
  .map((f) => [f, createHash('md5').update(fs.readFileSync(path.join(mediaDir, f))).digest('hex').slice(0, 10)]));
const filmTag = '<div id="film" aria-hidden="true" data-src="/assets/walk/media/">';
if (!html.includes(filmTag)) { console.error('Could not place the media version tags in walk/index.html.'); process.exit(1); }
html = html.replace(filmTag, filmTag.replace('>', ` data-v='${JSON.stringify(mediaV)}'>`));
fs.writeFileSync(index, html);

const csp = [
  "default-src 'self'",
  "media-src 'self' blob:", // the Site Walk plays clips from in-memory copies (film.js)
  "script-src 'self' https://challenges.cloudflare.com https://static.cloudflareinsights.com",
  "style-src 'self' https://fonts.googleapis.com",
  'font-src https://fonts.gstatic.com',
  "img-src 'self' data:",
  "connect-src 'self' https://cloudflareinsights.com",
  'frame-src https://challenges.cloudflare.com',
  "form-action 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
  'upgrade-insecure-requests',
].join('; ');
fs.writeFileSync(path.join(out, '_headers'), `/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin-when-cross-origin
  Strict-Transport-Security: max-age=31536000
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()
  Content-Security-Policy: ${csp}
${live ? '' : '  X-Robots-Tag: noindex, nofollow\n'}
/assets/walk/media/*
  Cache-Control: public, max-age=604800
`);
const files = fs.readdirSync(out, { recursive: true }).filter((f) => fs.statSync(path.join(out, f)).isFile());
const big = files.filter((f) => fs.statSync(path.join(out, f)).size > 25 * 1024 * 1024);
if (big.length) { console.error('Cloudflare Pages serves files up to 25 MiB; too big:', big.join(', ')); process.exit(1); }
console.log(`${live ? 'Production' : `Preview ("${branch}")`} build of the Site Walk: ${files.length} files in out/${siteKey ? ', bot check on' : ', bot check off'}.`);
