// Packs the source project (without dist/, build/, node_modules/) as build/possupeli-source.zip
import { mkdirSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { listFiles, writeZip } from "./zip.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
mkdirSync(join(root, "build"), { recursive: true });
const skip = /^(dist|build|node_modules|\.git)([\\/]|$)|(^|[\\/])\.DS_Store$/;
const files = listFiles(root, (p) => !skip.test(relative(root, p)));
const out = join(root, "build", "possupeli-source.zip");
writeZip(out, root, files, "possupeli/");
console.log(`Source zip: ${out} (${files.length} files)`);
