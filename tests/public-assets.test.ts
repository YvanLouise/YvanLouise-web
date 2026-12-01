import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { samplePages, sampleSettings, sampleWorks } from "../shared/src/data/sampleData";

const root = fileURLToPath(new URL("../", import.meta.url));
const uploads = path.resolve(root, "content/public/uploads");

function collectLocalMedia(value: unknown, references = new Set<string>()): Set<string> {
  if (typeof value === "string") {
    const local = value.trim().replace(/^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//i, "").replace(/^\//, "");
    if (local.startsWith("uploads/")) references.add(decodeURIComponent(local.slice("uploads/".length).split(/[?#]/)[0]));
  } else if (Array.isArray(value)) {
    for (const item of value) collectLocalMedia(item, references);
  } else if (value && typeof value === "object") {
    for (const item of Object.values(value)) collectLocalMedia(item, references);
  }
  return references;
}

function assertMediaExist(value: unknown): void {
  const references = collectLocalMedia(value);
  assert(references.size > 0, "Expected local media references");
  for (const reference of references) {
    const target = path.resolve(uploads, reference);
    assert(target.startsWith(uploads + path.sep), "Media path escapes uploads: " + reference);
    assert(fs.existsSync(target) && fs.statSync(target).isFile(), "Missing public media: " + reference);
  }
}

test("editable and runtime snapshots keep all referenced local media", () => {
  for (const relative of ["content/site-content.json", "content/public/site-content.json"]) {
    const data: unknown = JSON.parse(fs.readFileSync(path.join(root, relative), "utf8").replace(/^\uFEFF/, ""));
    assertMediaExist(data);
  }
});

test("fallback content keeps all referenced local media", () => {
  assertMediaExist({ works: sampleWorks, pages: samplePages, settings: sampleSettings });
});
