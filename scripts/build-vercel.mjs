// Vercel build step for this prebuilt static site (no dependencies).
//
// Copies the site into ./dist. On any non-production deployment it also:
//   - replaces robots.txt with "User-agent: *" / "Disallow: /" (no Sitemap line)
//   - sets <meta name="robots" content="noindex, nofollow"> on every HTML page
//     (and in the embedded Next.js RSC payloads, so hydration does not revert it)
// Production builds are copied byte-for-byte unchanged.
//
// Environment: SITE_ENV overrides VERCEL_ENV. Only "production" is production.
// The X-Robots-Tag header is handled by host in vercel.json.

import { cpSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const OUT = join(ROOT, "dist");
const EXCLUDE = new Set([".git", ".vercel", "dist", "node_modules", "scripts", "vercel.json", ".htaccess", ".gitignore", ".gitattributes"]);

const env = process.env.SITE_ENV || process.env.VERCEL_ENV || "development";
const isProduction = env === "production" && (!process.env.VERCEL_GIT_COMMIT_REF || process.env.VERCEL_GIT_COMMIT_REF === "main");

rmSync(OUT, { recursive: true, force: true });
for (const entry of readdirSync(ROOT)) {
  if (!EXCLUDE.has(entry)) cpSync(join(ROOT, entry), join(OUT, entry), { recursive: true });
}

if (isProduction) {
  console.log(`[build] env=${env}: production, files copied unchanged`);
  process.exit(0);
}

writeFileSync(join(OUT, "robots.txt"), "User-agent: *\nDisallow: /\n");

const NOINDEX = "noindex, nofollow";
const META = `<meta name="robots" content="${NOINDEX}"/>`;
const HTML_META_RE = /<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/g;
// Matches both raw ("name":"robots","content":"...") and escaped (\"name\":\"robots\",...) RSC forms.
const RSC_META_RE = /(\\?"name\\?":\\?"robots\\?",\\?"content\\?":\\?")[^"\\]*/g;

let html = 0;
let rsc = 0;
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { walk(p); continue; }
    if (name.endsWith(".html")) {
      let s = readFileSync(p, "utf8");
      s = /<meta\s+name="robots"/.test(s) ? s.replace(HTML_META_RE, META) : s.replace(/<head>/, `<head>${META}`);
      writeFileSync(p, s.replace(RSC_META_RE, `$1${NOINDEX}`));
      html++;
    } else if (name.endsWith(".txt") && name !== "robots.txt") {
      const s = readFileSync(p, "utf8");
      const t = s.replace(RSC_META_RE, `$1${NOINDEX}`);
      if (t !== s) { writeFileSync(p, t); rsc++; }
    }
  }
}
walk(OUT);
console.log(`[build] env=${env}: noindex applied to ${html} HTML pages, ${rsc} RSC payloads; robots.txt disallows all`);
