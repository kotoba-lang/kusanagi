// Check every entry of the library manifest (engine/library.kotoba) against its public source, without
// downloading the weights: the pinned URL answers over HTTPS with a redirect to HTTPS whose X-Linked-Etag is the
// entry's SHA-256 and whose X-Linked-Size is its size; the license file at the pinned commit has the recorded
// SHA-256 and is the named license; the model card at the same commit declares that license.
// A test client, not on the engine path. Prints JSON; exit 1 when an entry fails.
//   node engine/tools/library-check.mts [--out FILE]
import { writeFileSync } from "node:fs";
import { type LibraryEntry, libraryText, parseLibrary, sha256 } from "./library.mts";

const LICENSE_HEAD: Record<string, RegExp> = { "apache-2.0": /^\s*Apache License\s+Version 2\.0, January 2004/ };

export interface EntryCheck {
  name: string;
  checks: Record<string, boolean>;
  observed: { linkedEtag: string | null; linkedSize: number | null; redirect: string | null; licenseSha256: string; cardLicense: string | null };
}

async function checkEntry(e: LibraryEntry): Promise<EntryCheck> {
  const head = await fetch(e.url, { method: "HEAD", redirect: "manual" });
  const etag = (head.headers.get("x-linked-etag") ?? "").replace(/^W\//, "").replace(/"/g, "") || null;
  const size = head.headers.get("x-linked-size") ? Number(head.headers.get("x-linked-size")) : null;
  const loc = head.headers.get("location");
  const lic = Buffer.from(await (await fetch(e.licenseUrl)).arrayBuffer());
  const m = e.url.match(/^https:\/\/huggingface\.co\/([^/]+\/[^/]+)\/resolve\/([0-9a-f]{40})\//)!;
  const card = (await (await fetch(`https://huggingface.co/api/models/${m[1]}/revision/${m[2]}`)).json()) as { cardData?: { license?: string } };
  const cardLicense = card.cardData?.license ?? null;
  return {
    name: e.name,
    checks: {
      redirectToHttps: head.status >= 300 && head.status < 400 && !!loc && loc.startsWith("https://"),
      digestMatches: etag === e.sha256,
      sizeMatches: size === e.size,
      licenseFileMatches: sha256(lic) === e.licenseSha256,
      licenseIsNamed: (LICENSE_HEAD[e.license] ?? /$^/).test(lic.toString("utf8")),
      cardDeclaresLicense: cardLicense === e.license,
    },
    observed: { linkedEtag: etag, linkedSize: size, redirect: loc ? new URL(loc).host : null, licenseSha256: sha256(lic), cardLicense },
  };
}

export async function checkLibrary() {
  const text = libraryText();
  const { schema, entries } = parseLibrary(text);
  const results = [];
  for (const e of entries) results.push(await checkEntry(e));
  return { schema, manifestSha256: sha256(text), observedAt: new Date().toISOString(), passed: results.every((r) => Object.values(r.checks).every(Boolean)), entries: results };
}

if (import.meta.main) {
  const r = await checkLibrary();
  const json = JSON.stringify(r, null, 2) + "\n";
  const i = process.argv.indexOf("--out");
  if (i >= 0) writeFileSync(process.argv[i + 1], json);
  process.stdout.write(json);
  process.exit(r.passed ? 0 : 1);
}
