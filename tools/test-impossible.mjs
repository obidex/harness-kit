#!/usr/bin/env node
// test-impossible — impossible.mjs (K091): what an agent tried and failed, re-run when a new model arrives.
//
//   node tools/test-impossible.mjs        exit 0 = every case held

import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { entriesOf, due } from '../.harness/tools/impossible.mjs';

const kit = resolve(new URL('..', import.meta.url).pathname);
let n = 0;
const ok = (cond, what) => { n++; if (!cond) { console.log(`test-impossible: FAIL ${n}. ${what}`); process.exit(1); } console.log(`test-impossible: ok ${n}. ${what}`); };

const list = [
  { id: 'B1', task: 'find the defect in change 1', check: 'a finding names the answer key', tried: [{ model: 'm-1', on: '2026-12-04', result: 'failed' }] },
  { id: 'B2', task: 'find the defect in change 2', check: 'a finding names the answer key', tried: [{ model: 'm-1', on: '2026-12-04', result: 'failed' }, { model: 'm-2', on: '2026-12-20', result: 'passed' }] },
  { id: 'B3', task: 'find the defect in change 3', check: 'a finding names the answer key', tried: [{ model: 'm-1', on: '2026-12-04', result: 'failed' }, { model: 'm-2', on: '2026-12-20', result: 'failed' }] },
];
const { entries, problems } = entriesOf(JSON.stringify(list));
ok(!problems.length && entries.length === 3 && entriesOf(JSON.stringify({ entries: list })).entries.length === 3, 'a well-formed list reads, as a list or { entries }');
const bad = entriesOf(JSON.stringify([{ id: 'x y' }, { id: 'A', task: '', check: 'c', tried: [] }, { id: 'B', task: 't', check: 'c', tried: [{ model: '', on: '4 Dec', result: 'maybe' }] }, { id: 'C', task: 't', check: 'c', tried: [{ model: 'm', on: '2026-12-04', result: 'passed' }] }])).problems;
ok(bad.some((p) => /no plain id/.test(p)) && bad.some((p) => /has no task/.test(p)) && bad.some((p) => /has no try/.test(p)) && bad.some((p) => /names no model/.test(p)) && bad.some((p) => /no day/.test(p)) && bad.some((p) => /failed or passed/.test(p)) && bad.some((p) => /never failed/.test(p)), 'a bad id, no task, no try, a try with no model, day or result, and an entry that never failed are each named');
ok(entriesOf('{').problems.length === 1 && entriesOf('{"x":1}').problems.length === 1, 'text that is not JSON, or holds no list, is a problem, never an empty pass');
ok(due(entries, 'm-2').map((e) => e.id).join() === 'B1', 'due on a model: open entries never tried on it (B2 passed, B3 already tried on it)');
ok(due(entries, 'm-3').map((e) => e.id).join() === 'B1,B3', 'a new model gets every entry whose newest try failed');

const p = mkdtempSync(join(tmpdir(), 'impossible-'));
const cli = (...a) => spawnSync(process.execPath, [join(kit, '.harness/tools/impossible.mjs'), ...a, '--root', p], { encoding: 'utf8' });
let r = cli('check');
ok(r.status === 1 && /does not exist/.test(r.stderr + r.stdout), 'check fails when the project keeps no list');
mkdirSync(join(p, '.harness'), { recursive: true }); writeFileSync(join(p, '.harness/impossible.json'), JSON.stringify(list));
r = cli('check');
ok(r.status === 0 && /3 entries/.test(r.stdout), 'check passes a well-formed list');
r = cli('due', '--model', 'm-3');
ok(r.status === 0 && /2 of 3 to try on m-3/.test(r.stdout) && /- B1: find the defect in change 1/.test(r.stdout), `due prints what to try on the new model (${r.stdout.trim().slice(0, 200)})`);
r = cli('due');
ok(r.status === 1 && /needs --model/.test(r.stderr + r.stdout), 'due without a model is refused');

console.log(`test-impossible: OK · ${n} checks`);
