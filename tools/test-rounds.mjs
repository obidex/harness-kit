#!/usr/bin/env node
// test-rounds — rounds.mjs (K086): three fix rounds, then stop and hand over; a flake retried until green is named.
//
//   node tools/test-rounds.mjs        exit 0 = every case held

import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { stateOn, roundsOf, decide, handOverText, marker, roundsMode, retriesIn, ROUNDS } from '../.harness/tools/rounds.mjs';

const kit = resolve(new URL('..', import.meta.url).pathname);
let n = 0;
const ok = (cond, what) => { n++; if (!cond) { console.log(`test-rounds: FAIL ${n}. ${what}`); process.exit(1); } console.log(`test-rounds: ok ${n}. ${what}`); };

const run = (id, name, conclusion, status = 'completed') => ({ id, name, status, conclusion });
const head = (sha, ...runs) => ({ sha, runs });

// --- one check's state on one pushed head
ok(stateOn([run(1, 'ci', 'failure'), run(2, 'ci', 'success')], 'ci') === 'passed' && stateOn([run(2, 'ci', 'failure'), run(1, 'ci', 'success')], 'ci') === 'failed', 'the newest run of a check on a head decides it (a re-run that passed clears the round)');
ok(stateOn([run(1, 'ci', 'cancelled')], 'ci') === null && stateOn([run(1, 'lint', 'failure')], 'ci') === null && stateOn([run(1, 'ci', null, 'in_progress')], 'ci') === 'running', 'a cancelled run (a newer push cancelled it) or a check that never ran there is no round; one still running is not a failure');
ok(stateOn([run(1, 'ci', 'timed_out')], 'ci') === 'failed', 'a timed-out run is a failed round');

// --- the rounds of one check across the pushes
const planted = [head('a1', run(1, 'ci', 'failure')), head('b2', run(2, 'ci', 'failure')), head('c3', run(3, 'ci', 'failure'))];
ok(roundsOf(planted, 'ci').streak === 3, 'three pushes on which the same check failed are three rounds');
ok(roundsOf([head('a1', run(1, 'ci', 'failure')), head('b2', run(2, 'ci', 'success')), head('c3', run(3, 'ci', 'failure')), head('d4', run(4, 'ci', 'failure'))], 'ci').streak === 2, 'a pass in between starts the count again: only a failure the builder has not fixed counts');
ok(roundsOf([head('a1', run(1, 'ci', 'failure')), head('a2'), head('b2', run(2, 'ci', 'failure'))], 'ci').streak === 2, 'commits pushed together are one round (only the last ran checks)');
ok(roundsOf([head('a1', run(1, 'ci', 'failure')), head('b2', run(2, 'ci', 'cancelled')), head('c3', run(3, 'ci', 'failure'))], 'ci').streak === 2, 'a cancelled run neither counts nor clears');
ok(roundsOf(planted, 'lint').streak === 0, 'another check\'s failures are not this check\'s rounds');

// --- the decision and the hand-over
let d = decide({ name: 'ci', heads: planted.slice(0, 2), mode: 'enforce', pr: 7 });
ok(!d.handOver && /2 failed round\(s\) in a row on #7 \(a1, b2\)/.test(d.line), 'two failed rounds: keep fixing, and the line says where the count stands');
d = decide({ name: 'ci', heads: planted, mode: 'observe', pr: 7 });
ok(d.handOver && /failed on 3 pushes in a row on #7 \(a1, b2, c3\)/.test(d.line) && /observe: would hand over/.test(d.line), 'a planted permanent failure: at round three it hands over (observe says it would)');
d = decide({ name: 'ci', heads: planted, mode: 'enforce', pr: 7 });
const text = handOverText({ name: 'ci', line: d.line, pr: 7 });
ok(d.handOver && !/observe/.test(d.line) && text.startsWith(marker('ci')) && /STOPPED/.test(text) && /coordinator/.test(text) && /Platform as an inbox card/.test(text) && /root cause/.test(text), 'enforce: one hand-over comment with its marker, naming the ladder (builder stops, coordinator, then Platform) and the flake rule');
ok(ROUNDS === 3 && decide({ name: 'ci', heads: [...planted, head('d4', run(4, 'ci', 'failure'))], mode: 'enforce', pr: 7 }).handOver, 'a fourth failed push still hands over (the comment is written once, by its marker)');
ok(marker('ci / test (node 22)') === '<!-- harness-rounds:ci / test _node 22_ -->' && !marker('x-->y').includes('-->y'), 'the marker keeps a check name plain and cannot close the comment early');

// --- the gate's mode, from the base profile
ok(roundsMode({}) === 'observe' && roundsMode({ gates: { rounds: 'enforce' } }) === 'enforce' && roundsMode({ gates: { rounds: 'off' } }) === 'off' && roundsMode({ gates: { rounds: 'loud' } }) === 'observe', 'the gate ships in observe; enforce and off only by the profile; anything else is observe');

// --- a flake retried until green (audit C08)
ok(retriesIn('playwright.config.ts', 'export default {\n  retries: process.env.CI ? 2 : 0,\n};').length === 1 && retriesIn('e2e/playwright.config.ts', '  retries: 2,').join() === 'e2e/playwright.config.ts:1', 'a test runner told to retry a failed test is named, with its line');
ok(retriesIn('playwright.config.ts', '  retries: 0,\n  // retries: 3,\n').length === 0, 'retries 0, or a commented line, is no retry');
ok(retriesIn('package.json', '"test": "vitest --retry=2"').length === 1 && retriesIn('package.json', '"test": "vitest --retry 0"').length === 0, 'a package script\'s --retry counts; --retry 0 does not');
ok(retriesIn('compose.yml', '      retries: 30').length === 0 && retriesIn('src/client.ts', 'const retries: number = 3').length === 0, 'a health check\'s or an HTTP client\'s retries is not a test runner\'s');

// --- the audit names it (C08 FAIL) on a real clone
const p = mkdtempSync(join(tmpdir(), 'rounds-'));
const put = (rel, t) => { mkdirSync(join(p, rel, '..'), { recursive: true }); writeFileSync(join(p, rel), t); };
const env = { ...process.env, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@e.com', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@e.com' };
const git = (...a) => spawnSync('git', ['-C', p, ...a], { encoding: 'utf8', env });
put('tests/a.test.js', "test('a', () => {});\n");
put('playwright.config.ts', 'export default { retries: 2 };\n');
git('init', '-q', '-b', 'main'); git('add', '-A'); git('commit', '-qm', 'x');
const audit = () => { spawnSync(process.execPath, [join(kit, '.harness/tools/audit.mjs'), p, '--json', join(p, 'out.json')], { encoding: 'utf8', env }); return JSON.parse(readFileSync(join(p, 'out.json'), 'utf8')).results.find((r) => r.id === 'C08'); };
let c = audit();
ok(c?.result === 'FAIL' && /retried until green in playwright\.config\.ts:1/.test(c.evidence || c.detail || JSON.stringify(c)), 'audit C08 fails a project whose test runner retries failed tests, naming the file and line');
put('playwright.config.ts', 'export default { retries: 0 };\n'); git('add', '-A'); git('commit', '-qm', 'y');
c = audit();
ok(c?.result === 'PASS', 'with retries 0 the same project passes C08');

console.log(`test-rounds: OK · ${n} checks`);
