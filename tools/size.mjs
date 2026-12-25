import fs from "node:fs";
import { gzipSync } from "node:zlib";
const files = {};
for (const file of fs.readdirSync("dist", { recursive: true })) {
  const path = "dist/" + file;
  if (fs.statSync(path).isFile()) {
    const bytes = fs.readFileSync(path);
    files[file] = {
      bytes: bytes.length,
      gzip: gzipSync(bytes, { level: 6 }).length,
    };
  }
}
fs.writeFileSync("evidence/release-assets.json", JSON.stringify(files, null, 2));
console.log(files);
