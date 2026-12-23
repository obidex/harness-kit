#!/usr/bin/env node
// fuzz — a time-boxed random search for a text the kit's readers cannot stand (K129, .harness/upkeep.md).
//   node tools/fuzz.mjs [--seconds 60] [--seed <n>]
// Every reader below takes text other people write (an issue, a comment, a diff, a settings file). The property: it
// returns, or refuses with a plain Error, within a second; a TypeError, a RangeError or a slow pattern is a finding.
// Prints each finding once with its seed, so the same command finds it again; last line `UPKEEP: <findings> <note>`.
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseYaml } from '../.harness/tools/lib.mjs';
import { parse as inbox } from '../.harness/tools/inbox.mjs';
import { read as stateNote } from '../.harness/tools/state-note.mjs';
import { parseBatch } from '../.harness/tools/land.mjs';
import { parseDiff, itemsOf } from '../.harness/tools/checklist.mjs';
import { historyOf } from '../.harness/tools/upkeep.mjs';
import { problems } from '../.harness/tools/principles.mjs';
import { mapRows } from '../.harness/tools/verify.mjs';
import { importsOf } from '../.harness/tools/load.mjs';
import { parseCron } from '../.harness/tools/stale.mjs';

export const READERS = { parseYaml, inbox, stateNote, parseBatch, parseDiff, itemsOf, historyOf, principles: (t) => problems('SECURITY.md', t), mapRows, importsOf, parseCron };
const SLOW_MS = 1000;

/** A small seeded generator (mulberry32): one seed is one text. */
const rng = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

const root = new URL('../', import.meta.url);
const corpus = ['.github/workflows', '.harness', '.harness/templates', 'decisions'].flatMap((d) => readdirSync(new URL(`${d}/`, root)).filter((f) => /\.(ya?ml|md|json)$/.test(f)).slice(-12).map((f) => readFileSync(new URL(`${d}/${f}`, root), 'utf8')));
const ODD = ['', '\0', '\r\n', '\t', ' ', '\u2028', '\ud800', '😀', '__proto__', 'constructor', '<!--', '-->', '```', '|', '||', '---', ': ', '- ', '[', ']', '{', '}', '"', "'", '\\', '#', '@@ -1 +1 @@', '+++ b/', '*/0', '1-', ',', 'null', '1e999', '-1', '&', '*a', '>', '%'];
function text(r) {
  const pick = (l) => l[Math.floor(r() * l.length)];
  let t = pick(corpus);
  const from = Math.floor(r() * t.length); t = t.slice(from, from + Math.floor(r() * 4000));
  for (let n = 1 + Math.floor(r() * 8); n; n--) {
    const at = Math.floor(r() * (t.length + 1)), len = Math.floor(r() * 40);
    const how = r();
    if (how < 0.4) t = t.slice(0, at) + pick(ODD) + t.slice(at);
    else if (how < 0.6) t = t.slice(0, at) + t.slice(at + len);
    else if (how < 0.75) t = t.slice(0, at) + t.slice(at, at + len).repeat(2 + Math.floor(r() * 30)) + t.slice(at + len);
    else if (how < 0.9) t = t.slice(0, at) + pick(ODD).repeat(1 + Math.floor(r() * 2000)) + t.slice(at);
    else t = pick(ODD) + pick(ODD) + pick(ODD);
  }
  return t.slice(0, 60000);   // GitHub's own cap on a body
}

/** Search `readers` for `seconds` from `seed`: { found: Map(finding -> seed), n }. */
export function search(readers, { seconds, seed, slow = SLOW_MS, log = () => {} }) {
  const found = new Map(), end = Date.now() + seconds * 1000;
  let n = 0;
  for (let s = seed; Date.now() < end || !n; s++, n++) {
    const t = text(rng(s));
    for (const [name, read] of Object.entries(readers)) {
      const at = performance.now();
      let why = null;
      try { read(t); } catch (e) { if (!(e instanceof Error) || e.constructor !== Error) why = `${e?.constructor?.name}: ${String(e?.message).slice(0, 80)}`; }
      if (!why && performance.now() - at > slow) why = `slower than ${slow} ms`;
      if (!why) continue;
      const key = `${name}: ${why.replace(/\d+/g, 'N')}`;
      if (!found.has(key)) { found.set(key, s); log(`fuzz: ${name}: ${why} (--seed ${s} --seconds 1)`); }
    }
  }
  return { found, n };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (n, d) => { const i = process.argv.indexOf(n); return i >= 0 ? Number(process.argv[i + 1]) : d; };
  const seconds = arg('--seconds', 60), seed = arg('--seed', Date.now() % 1e9);
  if (!(seconds > 0) || !Number.isInteger(seed)) { console.error('usage: fuzz.mjs [--seconds 60] [--seed <n>]'); process.exit(2); }
  const { found, n } = search(READERS, { seconds, seed, log: console.log });
  console.log(`UPKEEP: ${found.size} ${n} texts, ${Object.keys(READERS).length} readers, seed ${seed}`);
}
