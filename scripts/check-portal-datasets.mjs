import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve, join } from "node:path";

const root = resolve(import.meta.dirname, "..");
const names = ["data-carpentry-ecology", "data-carpentry-daily-counts"];
// These describe the actual immutable upstream HTTP response, not a Git checkout.
const sourceUrl = "https://raw.githubusercontent.com/datacarpentry/R-ecology-lesson/df7932244795d6341d7a305bfa6d53f7c721181e/episodes/data/cleaned/surveys_complete_77_89.csv";
const sourceBytes = 1206176;
const sourceSha = "5f55b7670b9ee155021fa4e31bf92976fe66ffec9ef83b7b50a6c921d50e766a";
const downloads = new Map();

function checkBytes(bytes, dataset, label) {
  assert.equal(bytes.length, dataset.bytes, `${label}: byte count`);
  assert.equal(createHash("sha256").update(bytes).digest("hex"), dataset.sha256, `${label}: SHA-256`);
}

for (const name of names) {
  const directory = join(root, "lessons", "ecology", name);
  const manifest = JSON.parse(readFileSync(join(directory, "lesson.json"), "utf8"));
  const dataset = manifest.datasets.find(item => item.id === "portal-surveys-complete-77-89");
  assert.ok(dataset, `${name}: Portal dataset must remain declared`);
  assert.equal(dataset.path, "surveys_complete_77_89.csv");
  assert.equal(dataset.url, sourceUrl, `${name}: immutable upstream source`);
  assert.equal(dataset.bytes, sourceBytes, `${name}: published size, not CRLF checkout size`);
  assert.equal(dataset.sha256, sourceSha, `${name}: published SHA-256`);
  const local = readFileSync(join(directory, dataset.path));
  checkBytes(local, dataset, `${name}: local file`);
  assert.equal(local.includes(13), false, `${name}: preserve upstream LF endings on every OS`);
  assert.equal(local.toString("utf8").trimEnd().split("\n").length - 1, 16878);
  // A CRLF-converted copy must be rejected, not silently normalized by integrity checks.
  const windowsCopy = Buffer.from(local.toString("utf8").replaceAll("\n", "\r\n"));
  assert.equal(windowsCopy.length, 1223055);
  assert.throws(() => checkBytes(windowsCopy, dataset, "CRLF regression"), /byte count/);
  const corrupted = Buffer.from(local);
  corrupted[0] ^= 1;
  assert.throws(() => checkBytes(corrupted, dataset, "corruption regression"), /SHA-256/);
  if (process.argv.includes("--remote")) {
    if (!downloads.has(sourceUrl)) {
      const response = await fetch(sourceUrl, { signal: AbortSignal.timeout(30000) });
      assert.equal(response.ok, true, `Portal download: HTTP ${response.status}`);
      downloads.set(sourceUrl, Buffer.from(await response.arrayBuffer()));
    }
    const remote = downloads.get(sourceUrl);
    checkBytes(remote, dataset, `${name}: HTTP response`);
    assert.ok(remote.equals(local), `${name}: local file must equal the download byte for byte`);
  }
}
console.log(`Both Portal dataset manifests match ${sourceBytes} source bytes and SHA-256${process.argv.includes("--remote") ? "; HTTPS response verified" : ""}. CRLF/corruption rejection checks passed.`);
