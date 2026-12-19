// Renders the share image and icons into src/ with headless Chrome.
// Usage: npm run assets   (needs Google Chrome; macOS path by default, override with CHROME=...)
import { spawn, execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "src");
const chrome = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const port = 8097;
const tmp = mkdtempSync(join(tmpdir(), "possu-assets-"));

const server = spawn(process.execPath, [join(root, "scripts/serve.mjs"), ".", String(port)], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 400));

function shot(url, w, h, out, { transparent = false, wait = 1500 } = {}) {
  execFileSync(chrome, [
    "--headless=new", "--hide-scrollbars", "--force-device-scale-factor=1",
    `--window-size=${w},${h}`, `--virtual-time-budget=${wait}`, `--user-data-dir=${join(tmp, "profile")}`,
    ...(transparent ? ["--default-background-color=00000000"] : []),
    `--screenshot=${out}`, `http://localhost:${port}${url}`,
  ], { stdio: "ignore" });
  console.log("  " + out.replace(root + "/", ""));
}

// ICO whose entries are PNG images (supported by every current browser and Windows Vista+).
function ico(pngs, out) {
  const head = Buffer.alloc(6 + 16 * pngs.length);
  head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(pngs.length, 4);
  let off = head.length;
  pngs.forEach(({ size, data }, i) => {
    const e = 6 + 16 * i;
    head.writeUInt8(size >= 256 ? 0 : size, e); head.writeUInt8(size >= 256 ? 0 : size, e + 1);
    head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(data.length, e + 8); head.writeUInt32LE(off, e + 12);
    off += data.length;
  });
  writeFileSync(out, Buffer.concat([head, ...pngs.map((p) => p.data)]));
  console.log("  " + out.replace(root + "/", ""));
}

try {
  console.log("Rendering:");
  shot("/scripts/assets/og.html", 1200, 630, join(src, "og-image.png"), { wait: 8000 });
  shot("/scripts/assets/icon.html?v=app&s=180", 180, 180, join(src, "apple-touch-icon.png"));
  shot("/scripts/assets/icon.html?v=app&s=192", 192, 192, join(src, "icon-192.png"));
  shot("/scripts/assets/icon.html?v=app&s=512", 512, 512, join(src, "icon-512.png"));
  shot("/scripts/assets/icon.html?v=mask&s=512", 512, 512, join(src, "icon-maskable-512.png"));
  const parts = [["glyph", 16], ["glyph", 32], ["logo", 48]].map(([v, s]) => {
    const f = join(tmp, `fav-${s}.png`);
    execFileSync(chrome, [
      "--headless=new", "--hide-scrollbars", "--force-device-scale-factor=1", `--window-size=${s},${s}`,
      "--virtual-time-budget=1500", `--user-data-dir=${join(tmp, "profile")}`, "--default-background-color=00000000",
      `--screenshot=${f}`, `http://localhost:${port}/scripts/assets/icon.html?v=${v}&s=${s}`,
    ], { stdio: "ignore" });
    return { size: s, data: readFileSync(f) };
  });
  ico(parts, join(src, "favicon.ico"));
} finally {
  server.kill();
  rmSync(tmp, { recursive: true, force: true });
}
