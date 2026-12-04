#!/usr/bin/env node
// Build check: every page of the built site has its own <title>, meta description and og:title / og:description.
// Runs after the build (npm run build -> postbuild) and fails the build when a page is missing one of them, so a new
// page or template cannot go out nameless again (Zeki, 4 Dec 2026: the visit list showed bare paths because pages had
// no title or description of their own).
// Usage: node scripts/sayfa-ust-denetle.mjs [dist]   (default: dist)
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
/** Files in the build output that are not pages of the site. */
const SKIP = [/^google[0-9a-f]+\.html$/];
const MIN_DESCRIPTION = 30;

/** The site-wide fallback description (src/lib/seo.ts): only the home page may carry it. */
export function fallbackDescription(source = readFileSync(join(ROOT, "src/lib/seo.ts"), "utf8")) {
  const m = /VARSAYILAN_ACIKLAMA =\s*"([^"]+)"/.exec(source);
  return m ? m[1] : "";
}

const decode = (s) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();

/** Reads the tags the check looks at from the head of a page. */
export function readHead(html) {
  const end = html.search(/<\/head>/i);
  const head = html.slice(0, end > 0 ? end : 30000);
  const meta = (attribute, value) => {
    const m = new RegExp(`<meta[^>]+${attribute}=["']${value}["'][^>]*>`, "i").exec(head);
    if (!m) return null;
    const c = /content=("([^"]*)"|'([^']*)')/i.exec(m[0]);
    return c ? decode(c[2] ?? c[3] ?? "") : "";
  };
  const t = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(head);
  return {
    title: t ? decode(t[1]) : null,
    description: meta("name", "description"),
    ogTitle: meta("property", "og:title"),
    ogDescription: meta("property", "og:description"),
  };
}

/** The stub Astro emits for Astro.redirect(): "Redirecting to: /target". Our own redirect pages carry full tags. */
export const isGeneratedRedirect = (info) => /^Redirecting to:/i.test(info.title ?? "");

/** Problems of one page (an empty list means the page is fine). */
export function findProblems(pagePath, info, fallback) {
  const problems = [];
  if (!info.title) problems.push("başlık (<title>) yok ya da boş");
  if (!info.description) problems.push("meta description yok ya da boş");
  else {
    if (info.description.length < MIN_DESCRIPTION) problems.push(`meta description çok kısa (${info.description.length} karakter)`);
    if (fallback && pagePath !== "/" && info.description.startsWith(fallback.slice(0, 60))) {
      problems.push("sayfanın kendi açıklaması yok: site geneli açıklama kullanılıyor");
    }
  }
  if (!info.ogTitle) problems.push("og:title yok");
  if (!info.ogDescription) problems.push("og:description yok");
  return problems;
}

function* htmlFiles(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) yield* htmlFiles(full);
    else if (name.endsWith(".html")) yield full;
  }
}

const pagePathOf = (dist, file) => ("/" + relative(dist, file).split("\\").join("/")).replace(/index\.html$/, "");

export function auditDir(dist) {
  const fallback = fallbackDescription();
  const findings = [];
  let count = 0;
  for (const file of htmlFiles(dist)) {
    if (SKIP.some((re) => re.test(file.split("/").pop() ?? ""))) continue;
    count++;
    const pagePath = pagePathOf(dist, file);
    const info = readHead(readFileSync(file, "utf8"));
    // Astro writes a bare stub for Astro.redirect() (shared courses under a non-canonical department): not a page
    if (isGeneratedRedirect(info)) {
      count--;
      continue;
    }
    for (const problem of findProblems(pagePath, info, fallback)) findings.push({ path: pagePath, problem });
  }
  return { count, findings };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dist = resolve(process.argv[2] ?? "dist");
  const { count, findings } = auditDir(dist);
  if (findings.length === 0) {
    console.log(`sayfa üst bilgisi: ${count} sayfa denetlendi, 0 eksik`);
  } else {
    console.error(`sayfa üst bilgisi: ${count} sayfa denetlendi, ${findings.length} eksik:`);
    for (const f of findings.slice(0, 60)) console.error(`  ${f.path}  ${f.problem}`);
    if (findings.length > 60) console.error(`  ... ve ${findings.length - 60} eksik daha`);
    process.exit(1);
  }
}
