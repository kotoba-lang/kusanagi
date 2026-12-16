// engine/tools/bundle.mts: one Kotoba source from an entry and its required namespaces, for Amu's x86_64-linux
// route-B2 build of the CPU backend (s-cpu, docs/engine-cpu.md).
//
// Why: Amu's x86_64-linux compiler takes several modules only in its closed-project format (kx64-v1), which is
// integer-only; route B2 (--format b2) and f32/f64 arithmetic take a single source (amu seed/98-x86_64-project,
// X86_64-LINUX-ABI). This tool is a build step on the build host. It is not on the engine's path: the program that
// runs is the Amu-built image alone.
//
// What it does, and why it cannot change meaning: every module's top-level names (def, defn, defn-) get a prefix
// unique to the module, and every token of that module equal to one of them is renamed the same way (a consistent
// renaming inside one module, locals included); a qualified `alias/name` becomes the target module's prefixed name.
// Strings, comments and keywords are never touched. Names that clash after renaming, an alias that is not required,
// or a qualified name the target does not define fail the build. The entry module keeps `main`.
//
//   node engine/tools/bundle.mts --entry engine/cpu-gate.kotoba --root engine/src --root engine/plat/linux --out OUT.kotoba
//   node engine/tools/bundle.mts --check ...   (bundle twice and compare: the output is deterministic)

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

type Tok = { kind: "ws" | "comment" | "string" | "open" | "close" | "atom"; text: string };

export function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === ";") {
      let j = i;
      while (j < src.length && src[j] !== "\n") j++;
      out.push({ kind: "comment", text: src.slice(i, j) });
      i = j;
    } else if (/\s|,/.test(c)) {
      let j = i;
      while (j < src.length && /\s|,/.test(src[j])) j++;
      out.push({ kind: "ws", text: src.slice(i, j) });
      i = j;
    } else if (c === '"') {
      let j = i + 1;
      while (j < src.length && src[j] !== '"') j += src[j] === "\\" ? 2 : 1;
      if (j >= src.length) throw new Error("unterminated string");
      out.push({ kind: "string", text: src.slice(i, j + 1) });
      i = j + 1;
    } else if ("([{".includes(c)) {
      out.push({ kind: "open", text: c });
      i++;
    } else if (")]}".includes(c)) {
      out.push({ kind: "close", text: c });
      i++;
    } else {
      let j = i;
      while (j < src.length && !/[\s,;"()\[\]{}]/.test(src[j])) j++;
      out.push({ kind: "atom", text: src.slice(i, j) });
      i = j;
    }
  }
  return out;
}

// the index just past the form that opens at token k
function formEnd(t: Tok[], k: number): number {
  let d = 0;
  for (let i = k; i < t.length; i++) {
    if (t[i].kind === "open") d++;
    else if (t[i].kind === "close") { d--; if (d === 0) return i + 1; }
  }
  throw new Error("unbalanced form");
}
const sig = (t: Tok[], a: number, b: number) => t.slice(a, b).filter((x) => x.kind !== "ws" && x.kind !== "comment");

type Mod = { ns: string; path: string; toks: Tok[]; nsEnd: number; requires: Map<string, string>; names: Set<string> };

function parseModule(path: string): Mod {
  const toks = tokenize(readFileSync(path, "utf8"));
  const k = toks.findIndex((x) => x.kind !== "ws" && x.kind !== "comment");
  if (k < 0 || toks[k].text !== "(") throw new Error(`${path}: no ns form`);
  const nsEnd = formEnd(toks, k);
  const s = sig(toks, k, nsEnd);
  if (s[1]?.text !== "ns") throw new Error(`${path}: the first form is not ns`);
  const ns = s[2].text;
  const requires = new Map<string, string>();
  for (let i = 0; i < s.length; i++) {
    if (s[i].text === ":require") {
      for (let j = i + 1; j < s.length && s[j].kind !== "close"; j++) {
        if (s[j].text === "[") {
          const target = s[j + 1].text;
          if (s[j + 2]?.text !== ":as") throw new Error(`${path}: require ${target} without :as`);
          requires.set(s[j + 3].text, target);
          j += 4;
        }
      }
    }
  }
  const names = new Set<string>();
  let i = nsEnd;
  while (i < toks.length) {
    if (toks[i].kind === "open") {
      const e = formEnd(toks, i);
      const f = sig(toks, i, e);
      if (["defn", "defn-", "def"].includes(f[1]?.text)) {
        if (names.has(f[2].text)) throw new Error(`${path}: ${f[2].text} defined twice`);
        names.add(f[2].text);
      }
      i = e;
    } else i++;
  }
  return { ns, path, toks, nsEnd, requires, names };
}

function find(ns: string, roots: string[]): string {
  const rel = ns.split(".").join("/") + ".kotoba";
  const hits = roots.map((r) => join(r, rel)).filter(existsSync);
  if (hits.length !== 1) throw new Error(`namespace ${ns}: ${hits.length} files in the roots`);
  return hits[0];
}

export function bundle(entry: string, roots: string[], name = "kusanagi.bundle"): string {
  const mods = new Map<string, Mod>();
  const order: Mod[] = [];
  const visit = (m: Mod, stack: string[]) => {
    if (stack.includes(m.ns)) throw new Error(`require cycle: ${[...stack, m.ns].join(" -> ")}`);
    for (const t of m.requires.values()) {
      if (!mods.has(t)) { mods.set(t, parseModule(find(t, roots))); visit(mods.get(t)!, [...stack, m.ns]); }
    }
    if (!order.includes(m)) order.push(m);
  };
  const em = parseModule(entry);
  mods.set(em.ns, em);
  visit(em, []);
  const prefix = new Map(order.map((m, i) => [m.ns, `m${i}--`]));
  const seen = new Set<string>();
  const parts: string[] = [`(ns ${name}\n  (:export [main]))\n`];
  for (const m of order) {
    const p = prefix.get(m.ns)!;
    const rename = (n: string) => (m === em && n === "main" ? n : p + n);
    for (const n of m.names) {
      const r = rename(n);
      if (seen.has(r)) throw new Error(`${m.path}: ${r} clashes`);
      seen.add(r);
    }
    let body = `\n;; ---- ${m.ns} (${m.path}) ----\n`;
    for (const t of m.toks.slice(m.nsEnd)) {
      if (t.kind !== "atom" || t.text.startsWith(":")) { body += t.text; continue; }
      const slash = t.text.indexOf("/");
      if (slash > 0 && slash < t.text.length - 1) {
        const alias = t.text.slice(0, slash), nm = t.text.slice(slash + 1);
        const target = m.requires.get(alias);
        if (target === undefined) { body += t.text; continue; }
        const tm = mods.get(target)!;
        if (!tm.names.has(nm)) throw new Error(`${m.path}: ${t.text}: ${target} does not define ${nm}`);
        body += prefix.get(target)! + nm;
      } else body += m.names.has(t.text) ? rename(t.text) : t.text;
    }
    parts.push(body.endsWith("\n") ? body : body + "\n");
  }
  if (!em.names.has("main")) throw new Error(`${entry}: no main`);
  return parts.join("");
}

function main(argv: string[]) {
  const roots: string[] = [];
  let entry = "", out = "", check = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--entry") entry = argv[++i];
    else if (argv[i] === "--root") roots.push(argv[++i]);
    else if (argv[i] === "--out") out = argv[++i];
    else if (argv[i] === "--check") check = true;
    else throw new Error(`unknown argument ${argv[i]}`);
  }
  if (!entry || roots.length === 0 || (!out && !check)) {
    throw new Error("usage: bundle.mts --entry FILE --root DIR [--root DIR ...] (--out FILE | --check)");
  }
  const a = bundle(entry, roots);
  if (check) {
    if (bundle(entry, roots) !== a) throw new Error("bundle output is not deterministic");
    process.stdout.write(`bundle ok: ${a.length} bytes\n`);
  }
  if (out) writeFileSync(out, a);
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv.slice(2));
