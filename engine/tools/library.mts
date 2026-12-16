// The library manifest (engine/library.kotoba) and model files read on the test side: the same S-form subset as
// engine/src/kusanagi/cli/sform.kotoba (lists, strings with \" \\ \n \t, atoms, ; comments). Used by
// gen-library.mts, library-check.mts, the CLI contract test and the positioning-gap OaC test; not on the engine
// path (the CLI reads the manifest with its own Kotoba reader).
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export type Form = string | { atom: string } | Form[];

export function readForms(text: string): Form[] {
  let i = 0;
  const n = text.length;
  const fail = (m: string): never => { throw new Error(`${m} at offset ${i}`); };
  function form(): Form {
    const c = text[i];
    if (c === "(") {
      i++;
      const out: Form[] = [];
      for (;;) {
        skip();
        if (i >= n) fail("unterminated list");
        if (text[i] === ")") { i++; return out; }
        out.push(form());
      }
    }
    if (c === ")") fail("unexpected )");
    if (c === '"') {
      i++;
      let s = "";
      for (;;) {
        if (i >= n) fail("unterminated string");
        const d = text[i++];
        if (d === '"') return s;
        if (d === "\\") {
          const e = text[i++];
          if (e === "n") s += "\n";
          else if (e === "t") s += "\t";
          else if (e === '"' || e === "\\") s += e;
          else fail(`unknown escape \\${e}`);
        } else s += d;
      }
    }
    if ("[]{}#'`~@".includes(c)) fail(`unsupported ${c}`);
    const a = i;
    while (i < n && !/[\s,();"]/.test(text[i]) && !"[]{}#'`~@".includes(text[i])) i++;
    return { atom: text.slice(a, i) };
  }
  function skip() {
    while (i < n) {
      if (/[\s,]/.test(text[i])) i++;
      else if (text[i] === ";") while (i < n && text[i] !== "\n") i++;
      else break;
    }
  }
  const forms: Form[] = [];
  for (;;) {
    skip();
    if (i >= n) return forms;
    forms.push(form());
  }
}

export interface LibraryEntry {
  name: string;
  url: string;
  sha256: string;
  size: number;
  format: string;
  quantization: string;
  license: string;
  licenseUrl: string;
  licenseSha256: string;
  runs: boolean;
}

const isAtom = (f: Form, a?: string): f is { atom: string } => typeof f === "object" && !Array.isArray(f) && (a === undefined || f.atom === a);

/** The (model ...) entries of a library manifest, in order; throws on anything the CLI would not use. */
export function parseLibrary(text: string): { schema: string; entries: LibraryEntry[] } {
  const forms = readForms(text);
  if (forms.length !== 1 || !Array.isArray(forms[0]) || !isAtom(forms[0][0], "library")) throw new Error("one (library ...) form");
  const [, schema, ...models] = forms[0];
  if (typeof schema !== "string") throw new Error("(library \"schema\" ...)");
  const entries = models.map((m) => {
    if (!Array.isArray(m) || !isAtom(m[0], "model") || typeof m[1] !== "string") throw new Error("(model \"name:tag\" ...)");
    const kv: Record<string, Form> = {};
    for (let j = 2; j < m.length; j += 2) {
      const k = m[j];
      if (!isAtom(k) || !k.atom.startsWith(":") || j + 1 >= m.length) throw new Error(`${m[1]}: :key value pairs`);
      kv[k.atom.slice(1)] = m[j + 1];
    }
    const str = (k: string) => { const v = kv[k]; if (typeof v !== "string") throw new Error(`${m[1]}: :${k} string`); return v; };
    const atom = (k: string) => { const v = kv[k]; if (!isAtom(v)) throw new Error(`${m[1]}: :${k} atom`); return v.atom; };
    const e: LibraryEntry = {
      name: m[1], url: str("url"), sha256: str("sha256"), size: Number(atom("size")), format: str("format"), quantization: str("quantization"),
      license: str("license"), licenseUrl: str("license-url"), licenseSha256: str("license-sha256"), runs: atom("runs") === "true",
    };
    if (!/^[a-z0-9._-]+:[a-z0-9._-]+$/.test(e.name)) throw new Error(`${e.name}: name:tag`);
    if (!/^https:\/\/huggingface\.co\/[^/]+\/[^/]+\/resolve\/[0-9a-f]{40}\/[^ ]+$/.test(e.url)) throw new Error(`${e.name}: url pinned to a commit`);
    if (!/^https:\/\/huggingface\.co\/[^/]+\/[^/]+\/resolve\/[0-9a-f]{40}\/LICENSE$/.test(e.licenseUrl)) throw new Error(`${e.name}: license-url pinned to a commit`);
    if (!/^[0-9a-f]{64}$/.test(e.sha256) || !/^[0-9a-f]{64}$/.test(e.licenseSha256)) throw new Error(`${e.name}: sha256`);
    if (!Number.isSafeInteger(e.size) || e.size <= 0) throw new Error(`${e.name}: size`);
    if (!["true", "false"].includes(atom("runs"))) throw new Error(`${e.name}: runs`);
    return e;
  });
  const names = entries.map((e) => e.name);
  if (new Set(names).size !== names.length) throw new Error("duplicate name:tag");
  return { schema, entries };
}

export const repoRoot = fileURLToPath(new URL("../../", import.meta.url));
export const LIBRARY_PATH = "engine/library.kotoba";
export const GENERATED_PATH = "engine/src/kusanagi/cli/library.kotoba";
export const sha256 = (b: string | Buffer) => createHash("sha256").update(b).digest("hex");
export const libraryText = () => readFileSync(repoRoot + LIBRARY_PATH, "utf8");

/** Kotoba string literal of s (the escapes sform.kotoba reads). */
export const kotobaString = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n").replace(/\t/g, "\\t")}"`;

/** The generated namespace that embeds the manifest in the CLI. */
export function generatedLibrary(text: string): string {
  parseLibrary(text);
  return [
    "(ns kusanagi.cli.library)",
    "",
    `;; Generated by engine/tools/gen-library.mts from ${LIBRARY_PATH}; do not edit. The CLI reads the manifest`,
    ";; text with kusanagi.cli.sform; manifest-sha256 is the SHA-256 of that file, as the OaC records it.",
    "",
    `(defn manifest-sha256 [] :string "${sha256(text)}")`,
    "",
    `(defn manifest-text [] :string\n  ${kotobaString(text)})`,
    "",
  ].join("\n");
}
