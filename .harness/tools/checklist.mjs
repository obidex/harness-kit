#!/usr/bin/env node
// checklist — the items that fire from the diff (K087, roadmap#244 stage 4). No dependencies, no network.
//
//   node .harness/tools/checklist.mjs fire [--root <dir>] [--base <ref>] [--diff <file>] [--json]
//   node .harness/tools/checklist.mjs check [--root <dir>]          the items are well formed
//
// A lesson or decision that a diff can show becomes an item instead of a sentence every session loads:
//   { "id": "W261", "paths": ["src/lib/**"], "added": "fetch\\(", "check": "what to look at",
//     "why": "the incident or decision behind it", "second_look": "why a second reviewer must look (optional)" }
// in the project's `.harness/checklist.json` (project-owned; a list, or { "items": [...] }). An item fires when
// this change touched a file its `paths` match and, when it names `added` (a regular expression), a line the
// change adds to such a file matches it; `removed` does the same for removed lines. `fire` names the items that
// fire (usually a handful); review (review.mjs), `precheck --run` and the builder read only those.
// `--diff` reads a unified diff instead of git (a past pull request's, to replay it); without it the change is
// the commits since the default branch, the index, the working tree and untracked files, as verify.mjs reads it.

import { readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { plainFail } from './lib.mjs';
import { globRe } from './verify.mjs';

export const FILE = '.harness/checklist.json';

/** The items of a checklist file's text, and the problems that stop one being used. */
export function itemsOf(text) {
  let raw;
  try { raw = JSON.parse(text); } catch (e) { return { items: [], problems: [`${FILE} is not JSON: ${e.message}`] }; }
  const list = Array.isArray(raw) ? raw : raw?.items;
  if (!Array.isArray(list)) return { items: [], problems: [`${FILE} holds no list of items`] };
  const items = [], problems = [], seen = new Set();
  for (const it of list) {
    const id = it?.id;
    if (typeof id !== 'string' || !/^[A-Za-z][\w.-]*$/.test(id)) { problems.push(`an item has no plain id (${JSON.stringify(id)})`); continue; }
    if (seen.has(id)) problems.push(`item ${id} is named twice`);
    seen.add(id);
    if (!Array.isArray(it.paths) || !it.paths.length || it.paths.some((p) => typeof p !== 'string' || !p.trim())) { problems.push(`item ${id} names no paths: a trigger must be readable from the diff`); continue; }
    if (typeof it.check !== 'string' || !it.check.trim()) problems.push(`item ${id} has no check (what to look at)`);
    if (typeof it.why !== 'string' || !it.why.trim()) problems.push(`item ${id} names no why (the incident or decision behind it)`);
    const re = {};
    for (const k of ['added', 'removed']) {
      if (it[k] === undefined) continue;
      try { re[k] = new RegExp(String(it[k])); } catch (e) { problems.push(`item ${id}: ${k} is not a regular expression (${e.message})`); }
    }
    items.push({ ...it, res: it.paths.map(globRe), re });
  }
  return { items, problems };
}

/** A unified diff as { path: { added: [lines], removed: [lines] } }; a deleted file keeps its old path. */
export function parseDiff(text) {
  const out = {};
  let cur = null, oldPath = null;
  for (const l of String(text || '').split('\n')) {
    if (l.startsWith('diff --git ')) { cur = null; oldPath = null; continue; }
    if (l.startsWith('--- ')) { oldPath = l.slice(4).replace(/^a\//, '').replace(/\t.*$/, ''); continue; }
    if (l.startsWith('+++ ')) {
      const p = l.slice(4).replace(/^b\//, '').replace(/\t.*$/, '');
      const path = p === '/dev/null' ? oldPath : p;
      cur = out[path] ??= { added: [], removed: [] };
      if (oldPath && oldPath !== '/dev/null' && oldPath !== path) out[oldPath] ??= { added: [], removed: [] };
      continue;
    }
    if (!cur) continue;
    if (l.startsWith('+')) cur.added.push(l.slice(1));
    else if (l.startsWith('-')) cur.removed.push(l.slice(1));
  }
  return out;
}

/** The items a change fires, in file order: `change` is parseDiff's shape. */
export function fire(items, change) {
  const paths = Object.keys(change || {});
  return items.filter((it) => {
    const hit = paths.filter((p) => it.res.some((r) => r.test(p)));
    if (!hit.length) return false;
    if (!it.re.added && !it.re.removed) return true;
    return hit.some((p) => (it.re.added && change[p].added.some((l) => it.re.added.test(l))) || (it.re.removed && change[p].removed.some((l) => it.re.removed.test(l))));
  });
}

/** One plain line per fired item. */
export const lineOf = (it) => `- ${it.id}: ${it.check}${it.second_look ? ` (second look: ${it.second_look})` : ''} (why: ${it.why})`;

/** The checklist items a change fires, as the text a reviewer or builder reads ('' when none fire). */
export function firedText(items, change) {
  const f = fire(items, change);
  return f.length ? `The checklist items this change fires (${f.length} of ${items.length}; each names what to look at and why):\n${f.map(lineOf).join('\n')}` : '';
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const opt = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
  const root = resolve(opt('--root') || '.');
  const fail = (line) => { plainFail('checklist', line); process.exit(1); };
  const git = (args) => { try { return execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return null; } };
  const cmd = argv[0];
  if (cmd !== 'fire' && cmd !== 'check') fail('usage: checklist.mjs fire|check [--root <dir>] [--base <ref>] [--diff <file>] [--json]');
  if (!existsSync(join(root, FILE))) {
    if (cmd === 'check') fail(`${FILE} does not exist: write the project's items (id, paths, check, why)`);
    console.log(`checklist: no ${FILE} here: no item fires`);
    process.exit(0);
  }
  const { items, problems } = itemsOf(readFileSync(join(root, FILE), 'utf8'));
  if (problems.length) fail(problems.join('; '));
  if (cmd === 'check') { console.log(`checklist: ${items.length} item(s), each with a trigger from the diff, a check and a why`); process.exit(0); }
  let diff;
  if (opt('--diff')) diff = readFileSync(resolve(opt('--diff')), 'utf8');
  else {
    let base = opt('--base');
    if (!base) for (const r of [(git(['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']) || '').trim(), 'origin/main', 'origin/master'].filter(Boolean)) { const mb = (git(['merge-base', 'HEAD', r]) || '').trim(); if (mb) { base = mb; break; } }
    if (!base || !(git(['rev-parse', '--verify', '--quiet', `${base}^{commit}`]) || '').trim()) fail(`the starting point ${base || '(no merge-base with the default branch)'} cannot be read in this clone: fetch it, or name one with --base, or pass --diff`);
    diff = git(['-c', 'core.quotepath=off', 'diff', '--no-renames', '--no-color', '-U0', base]) || '';
    // untracked files count as added in full
    for (const f of (git(['-c', 'core.quotepath=off', 'ls-files', '--others', '--exclude-standard', '-z']) || '').split('\0').filter(Boolean)) {
      let t = ''; try { t = readFileSync(join(root, f), 'utf8'); } catch { /* unreadable: the path alone counts */ }
      diff += `\ndiff --git a/${f} b/${f}\n--- /dev/null\n+++ b/${f}\n${t.split('\n').map((l) => `+${l}`).join('\n')}\n`;
    }
  }
  const fired = fire(items, parseDiff(diff));
  if (argv.includes('--json')) { console.log(JSON.stringify(fired.map(({ res, re, ...it }) => it))); process.exit(0); }
  if (!fired.length) console.log(`checklist: none of ${items.length} item(s) fires for this change`);
  else console.log(firedText(items, parseDiff(diff)));
}
