import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { createHash } from "node:crypto";
const root = resolve(import.meta.dirname, "../..");
const pkg = JSON.parse(
  await readFile(join(root, "desktop/package.json"), "utf8"),
);
const dir = join(root, "out", `Academy-PC-${pkg.version}-win32-x64`);
const exe = await readFile(join(dir, "Academy.exe"));
assert.equal(exe.subarray(0, 2).toString(), "MZ");
const pe = exe.readUInt32LE(0x3c);
assert.equal(exe.readUInt16LE(pe + 4), 0x8664);
for (const file of [
  "resources/app/package.json",
  "resources/app/desktop/main.mjs",
  "resources/app/desktop/preload.cjs",
  "resources/app/desktop/bridge.mjs",
  "resources/app/desktop/transport.mjs",
  "resources/app/desktop/transfer.mjs",
  "resources/app/desktop/ui/reader.js",
  "resources/app/desktop/ui/schedule.js",
  "resources/app/desktop/ui/presenter.js",
  "resources/app/desktop/ui/editor.js",
  "resources/app/desktop/vendor/pdfjs/pdf.mjs",
  "resources/app/desktop/vendor/pdfjs/pdf.worker.mjs",
  "resources/app/desktop/vendor/pdfjs/LICENSE",
  "resources/app/desktop/template.mjs",
  "resources/app/desktop/assets/subject-template.json",
  "resources/app/desktop/assets/icon.svg",
  "resources/app/desktop/assets/icon.png",
  "resources/app/desktop/assets/icon.ico",
  "resources/app/desktop/materials.mjs",
  "resources/app/desktop/ui/index.html",
  "resources/app/desktop/ui/app.js",
  "resources/app/desktop/ui/style.css",
  "resources/app/server/src/server.mjs",
  "resources/app/server/src/richtext.mjs",
  "resources/app/server/src/quizzes.mjs",
  "resources/app/server/src/schema.sql",
  "resources/app/server/src/store.mjs",
  "READ-ME.md",
  "VERIFICATION.md",
  "RELEASE-NOTES.md",
  "source-commit.txt",
])
  assert.ok((await readFile(join(dir, file))).length, file);
const walk = async (folder) => {
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    assert.ok(
      !/\.sqlite|^\.env$|\.pem$|\.key$|\.jks$|\.keystore$/i.test(entry.name),
      path,
    );
    if (entry.isDirectory()) await walk(path);
  }
};
await walk(dir);
const manifest = JSON.parse(await readFile(join(dir, "package-manifest.json"), "utf8"));
assert.equal(manifest.version, pkg.version);
assert.equal(manifest.electron, pkg.devDependencies.electron);
assert.equal(manifest.source, (await readFile(join(dir, "source-commit.txt"), "utf8")).trim());
for (const [name, hash] of Object.entries(manifest.sha256)) {
  assert.ok(!name.includes("..") && !name.startsWith("/"), name);
  assert.equal(createHash("sha256").update(await readFile(join(dir, name))).digest("hex"), hash, name);
}
console.log(
  "PASS: Windows x64 PE, packaged renderer/preload/backend/schema and user guide, no data or key files.",
);
