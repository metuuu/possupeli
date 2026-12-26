// Builds the site into dist/ and packs it as build/possupeli-amplify.zip for AWS Amplify Hosting
// ("Deploy without Git": upload the zip; index.html is at the zip root as Amplify requires).
// Usage: npm run build      (no npm install needed: only Node built-ins are used)
import { rmSync, mkdirSync, cpSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { listFiles, writeZip } from "./zip.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "src"), dist = join(root, "dist"), out = join(root, "build");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));

rmSync(dist, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(src, dist, { recursive: true });

// Public address from SITE_URL (environment or .env, which is not committed): canonical links,
// share tags, robots.txt and sitemap.xml. Without it the addresses stay relative.
let site = process.env.SITE_URL;
try {
  if (!site) site = (readFileSync(join(root, ".env"), "utf8").match(/^SITE_URL=(.*)$/m) || [])[1];
} catch { /* no .env */ }
site = (site || "").trim().replace(/\/+$/, "");
if (!site) console.warn("SITE_URL is not set: share tags and sitemap use relative addresses (see .env.example).");
for (const f of listFiles(dist, (p) => /\.(html|txt|xml)$/.test(p)))
  writeFileSync(f, readFileSync(f, "utf8").replaceAll("%SITE_URL%", site));

// Cache busting: add ?v=<version+time> to the local CSS/JS references in every HTML page
const stamp = `${pkg.version}-${Date.now().toString(36)}`;
for (const page of listFiles(dist, (p) => p.endsWith(".html")))
  writeFileSync(page, readFileSync(page, "utf8").replace(/(href|src)="((?:css|js|possusota)\/[^"?]+)"/g, `$1="$2?v=${stamp}"`));
// ...and to the relative ES module imports, so a redeploy never mixes old and new modules
for (const f of ["js", "possusota"].flatMap((d) => listFiles(join(dist, d), (p) => p.endsWith(".js"))))
  writeFileSync(f, readFileSync(f, "utf8").replace(/(from\s+["'])(\.{1,2}\/[^"'?]+\.js)(["'])/g, `$1$2?v=${stamp}$3`));

const files = listFiles(dist, (p) => !/(^|[\\/])\.DS_Store$/.test(p));
const zipPath = join(out, "possupeli-amplify.zip");
writeZip(zipPath, dist, files);

const kb = (n) => (n / 1024).toFixed(0) + " kB";
console.log(`Built ${files.length} files into dist/ (version ${stamp})`);
console.log(`Amplify zip: ${zipPath} (${kb(statSync(zipPath).size)})`);
console.log("Deploy: Amplify console → Create new app → Deploy without Git → upload this zip.");
