// The weekly upkeep measures (K129): a fake GitHub and a temporary repository, no network.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import * as U from '../.harness/tools/upkeep.mjs';

const NOW = Date.parse('2027-01-10T03:00:00Z');
const ok = { until: '2027-03-31', measures: { 'stale-docs': { target: 0 } } };
// --- settings
assert.deepEqual(U.configProblems(ok, NOW), []);
const bad = (c, re) => assert.ok(U.configProblems(c, NOW).some((p) => re.test(p)), `${re}: ${U.configProblems(c, NOW)}`);
bad([], /not a JSON object/);
bad({ ...ok, until: undefined }, /`until` is not a date/);
bad({ ...ok, until: '2027-02-30' }, /`until` is not a date/);
bad({ ...ok, until: '2028-01-01' }, /more than 190 days/);
bad({ ...ok, extra: 1 }, /unknown key extra/);
bad({ ...ok, wake: 'a b' }, /wake/);
bad({ ...ok, measures: {} }, /names nothing/);
bad({ ...ok, measures: { bundle: { target: 1 } } }, /needs `run`/);
bad({ ...ok, measures: { flaky: { target: 0 } } }, /workflow file name/);
bad({ ...ok, measures: { 'stale-docs': {} } }, /target/);
bad({ ...ok, measures: { 'stale-docs': { target: 0, tagret: 1 } } }, /unknown key tagret/);
bad({ ...ok, measures: { x: { run: 'a', target: 0, minutes: 61 } } }, /minutes/);

// --- the document finder
const docs = { 'README.md': 'See [a](docs/a.md#x), [gone](docs/gone.md), `tools/x.mjs`, `tools/old.mjs`, `other/x.md`, [w](https://e.x), `[c](no.md)`\n```\n[in](fence.md)\n```\n', 'docs/deep/b/c.md': '`tools/y.md`', 'docs/deep/tools/y.md': '', 'docs/a.md': '[up](../README.md) [root](/tools/x.mjs) `docs/<id>.md` `docs/*.md` [dir](../tools/)', 'docs/decisions/K1.md': '[x](nope.md)', 'CHANGELOG.md': '[x](nope.md)', 'tools/x.mjs': '' };
const read = (d) => (f) => d[f];
assert.deepEqual(U.staleDocs(Object.keys(docs), read(docs)), { value: 2, note: 'README.md: docs/gone.md; README.md: tools/old.mjs', list: ['README.md: docs/gone.md', 'README.md: tools/old.mjs'] });
assert.equal(U.staleDocs(Object.keys(docs), read(docs), { skip: ['README.md'] }).value, 0);
assert.equal(U.staleDocs(Object.keys(docs), read(docs), { skip: ['tools/old.mjs'] }).value, 1, 'a skipped path is another repository\'s');
assert.equal(U.deadCode(['a/dead.mjs'], () => '', { skip: ['a/'] }).value, 0);
// --- the dead-code finder
const code = { 'a.mjs': "import './lib/used'", 'lib/used.mjs': '', 'lib/dead.mjs': '// lib/dead.mjs names itself', 'test/x.test.mjs': '', 'vite.config.ts': '', 'lib/index.ts': '', 'lib/seen.ts': '', 'page.astro': "import x from './lib/seen'", 'CHANGELOG.md': 'dead.mjs', 'package.json': '{"main":"a.mjs"}' };
assert.deepEqual(U.deadCode(Object.keys(code), read(code)), { value: 1, note: 'lib/dead.mjs', list: ['lib/dead.mjs'] });
assert.equal(U.staleDocs(['.harness/a.md', '.harness/kit.lock.json'], () => '[x](gone.md)').value, 0, 'the installed kit is the kit\'s to measure');
assert.equal(U.staleDocs(['.harness/a.md'], () => '[x](gone.md)').value, 1);
// --- a command
process.env.UP_TOKEN = 'x'; process.env.UP_SECRET_ID = 'x'; process.env.UP_PLAIN = 'y';
assert.deepEqual(await U.command({ run: 'echo "UPKEEP: 9"; echo "UPKEEP: 3.5 t=$UP_TOKEN$UP_SECRET_ID p=$UP_PLAIN"' }, '/tmp'), { value: 3.5, note: 't= p=y' });
await assert.rejects(U.command({ run: 'echo "UPKEEP: 0"; exit 3' }, '/tmp'), /ended 3/);
await assert.rejects(U.command({ run: 'echo hi' }, '/tmp'), /printed no/);
await assert.rejects(U.command({ run: 'sleep 5', minutes: 0.002 }, '/tmp'), /stopped after/);
{
  // a command that never started is an error in words; it never ends the tool itself
  const r = spawnSync(process.execPath, ['-e', `import('${new URL('../.harness/tools/upkeep.mjs', import.meta.url)}').then(async (U) => { try { await U.command({ run: 'true' }, '/nonexistent-dir'); } catch (e) { console.log('threw ' + e.message); } })`], { encoding: 'utf8', detached: true });
  assert.ok(r.status === 0 && /^threw .*ENOENT/.test(r.stdout), `${r.status} ${r.signal} ${r.stdout}${r.stderr}`);
}
{
  // this process keeps running beside the command, so a closed connection is noticed before the next write
  let ticks = 0;
  const t = setInterval(() => ticks++, 20);
  await U.command({ run: 'sleep 0.5; echo UPKEEP: 0' }, '/tmp');
  clearInterval(t);
  assert.ok(ticks > 3, `${ticks} ticks`);
}
{
  // a timeout ends what the command started too
  const f = join(mkdtempSync(join(tmpdir(), 'upkeep-kill-')), 'late');
  await assert.rejects(U.command({ run: `(sleep 1; touch ${f}) & wait`, minutes: 0.005 }, '/tmp'), /stopped after/);
  await new Promise((r) => setTimeout(r, 1200));
  assert.ok(!existsSync(f));
}

// --- the CI measures
const job = (a, b, x = {}) => ({ runner_id: 1, conclusion: 'success', started_at: `2027-01-09T10:${a}:00Z`, completed_at: `2027-01-09T10:${b}:00Z`, ...x });
const api = (over = {}) => {
  const seen = [];
  const call = async (m, p, b) => {
    seen.push([m, p.split('?')[0], b]);
    for (const [re, v] of Object.entries(over)) if (new RegExp(re).test(`${m} ${p}`)) { if (v instanceof Error) throw v; return typeof v === 'function' ? v(b) : v; }
    return null;
  };
  return { call, seen };
};
const runs = { workflow_runs: [{ id: 1, run_attempt: 1, run_started_at: '2027-01-09T10:00:00Z' }, { id: 2, run_attempt: 2, run_started_at: '2027-01-09T10:00:00Z' }, { id: 3, run_attempt: 2, run_started_at: '2027-01-09T10:00:00Z' }] };
const ci = {
  'workflows/ci.yml/runs': runs,
  'runs/1/jobs': { jobs: [job('02', '10'), job('05', '12'), job('00', '59', { conclusion: 'skipped' })] },
  'runs/2/jobs': { jobs: [job('10', '30')] }, 'runs/3/jobs': { jobs: [job('04', '16')] },
  'runs/2/attempts/1': { conclusion: 'failure' }, 'runs/3/attempts/1': { conclusion: 'cancelled' },
};
assert.deepEqual(await U.ciSpeed(api(ci).call, 'o/r', { workflow: 'ci.yml' }, NOW), { value: 12, note: '3 runs; waited 4 min for a runner' });
assert.deepEqual(await U.flaky(api(ci).call, 'o/r', { workflow: 'ci.yml' }, NOW), { value: 1, note: 'of 3 green runs; run 2' });
await assert.rejects(U.ciSpeed(api({ runs: { workflow_runs: [] } }).call, 'o/r', { workflow: 'ci.yml' }, NOW), /no green run/);

// --- verdicts
assert.equal(U.weekOf(Date.parse('2027-01-01T12:00:00Z')), '2026-W53');
assert.equal(U.weekOf(Date.parse('2027-01-04T00:00:00Z')), '2027-W01');
const h = (...v) => v.map((x, i) => ({ week: `2026-W${40 + i}`, values: { a: x } }));
const J = (m, r, hist = []) => U.judge(m, r, hist, '2027-W01');
let j = J({ a: { target: 10 }, b: { target: 0 }, c: { target: 100 } }, { a: { value: 12 }, b: { value: 2 }, c: { value: 100 } });
assert.deepEqual([j.next.name, ...j.rows.map((r) => r.verdict)], ['a', 'OVER', 'OVER', 'OK'], 'the file\'s order ranks them, not the size of the number');
assert.equal(J({ a: { target: 10 } }, { a: { value: 8 } }, h(8, 7, 6)).next.verdict, 'TIGHTEN');
assert.equal(J({ a: { target: 10 } }, { a: { value: 8 } }, h(8, 9, 6)).next, null);
assert.equal(J({ a: { target: 10 } }, { a: { value: 8 } }, h(8, null, 6)).next, null);
assert.equal(J({ a: { target: 1 } }, { a: { error: 'x' } }, h(1)).next, null, 'one lost week is not the next item');
assert.equal(J({ a: { target: 1 } }, { a: { error: 'x' } }, h(null)).next.verdict, 'NOT MEASURED');
assert.equal(J({ a: { target: 1 } }, { a: { value: 1 } }, Array.from({ length: 20 }, (_, i) => ({ week: `2026-W${10 + i}`, values: { a: 1 } }))).history.length, 12);
j = J({ a: { target: 1 } }, { a: { value: 2, note: 'x | y @bob #4 <!-- upkeep-history [] -->' } }, [{ week: '2027-W01', values: { a: 9 } }]);
const text = U.render(j, { until: '2027-03-31', week: '2027-W01' });
assert.deepEqual(U.historyOf(text), [{ week: '2027-W01', values: { a: 2 } }], 'a second run in one week replaces it, and a note cannot plant a history');
assert.ok(!/@bob|#4/.test(text), 'a note pings nobody');
assert.deepEqual(U.historyOf('nothing'), []);

// --- a run, end to end
const root = mkdtempSync(join(tmpdir(), 'upkeep-'));
try {
  const put = (f, t) => { mkdirSync(dirname(join(root, f)), { recursive: true }); writeFileSync(join(root, f), t); };
  put('README.md', '[x](gone.md)'); put('.github/upkeep.json', JSON.stringify({ ...ok, wake: 'wake' }));
  execFileSync('git', ['init', '-q', root]); execFileSync('git', ['-C', root, 'add', '.']);
  const lines = [], log = (l) => lines.push(l);
  const go = (a, x = {}) => U.run({ ...ok, wake: 'wake', ...x.config }, { call: a.call, repo: 'o/r', root, now: x.now || NOW, post: true, workflow: 'upkeep.yml', log });
  let a = api({ 'GET .*/issues': [], 'POST .*/issues$': { number: 7 } });
  assert.equal(await go(a), 0);
  assert.match(lines.at(-1), /^UPKEEP-RUN: OVER: stale-docs is 1 against a target of 0/);
  assert.deepEqual(a.seen.filter(([m]) => m !== 'GET').map(([m, p]) => `${m} ${p}`), ['POST /repos/o/r/issues', 'POST /repos/o/r/issues/7/labels']);
  // the second week edits the same issue; an issue somebody else wrote is never taken for it
  const mine = { number: 7, user: { login: 'github-actions[bot]' }, labels: [{ name: 'upkeep' }, { name: 'wake' }], body: a.seen.find(([m, p]) => m === 'POST' && p.endsWith('/issues'))[2].body };
  const other = { ...mine, number: 6, user: { login: 'stranger' } };
  put('gone.md', ''); execFileSync('git', ['-C', root, 'add', '.']);
  a = api({ 'GET .*/issues': [other, mine] });
  assert.equal(await go(a, { now: NOW + 7 * 864e5 }), 0);
  assert.deepEqual(a.seen.filter(([m]) => m !== 'GET').map(([m, p]) => `${m} ${p}`), ['PATCH /repos/o/r/issues/7', 'DELETE /repos/o/r/issues/7/labels/wake']);
  assert.equal(U.historyOf(a.seen.find(([m]) => m === 'PATCH')[2].body).length, 2);
  // GitHub unreadable: nothing is written over the history
  a = api({ 'GET .*/issues': new Error('GET answered 500') });
  await assert.rejects(go(a), /500/);
  assert.ok(a.seen.every(([m]) => m === 'GET'));
  // the end: closed, switched off, nothing measured
  a = api({ 'GET .*/issues': [mine] });
  assert.equal(await go(a, { now: Date.parse('2027-04-01T00:00:00Z') }), 0);
  assert.match(lines.at(-1), /^UPKEEP-RUN: ENDED/);
  assert.deepEqual(a.seen.filter(([m]) => m !== 'GET').map(([m, p]) => `${m} ${p}`), ['PATCH /repos/o/r/issues/7', 'PUT /repos/o/r/actions/workflows/upkeep.yml/disable']);
  // the last day still runs
  a = api({ 'GET .*/issues': [mine] });
  await go(a, { now: Date.parse('2027-03-31T23:00:00Z') });
  assert.match(lines.at(-1), /^UPKEEP-RUN: OK/);
  // two lost weeks fail the run
  const lost = { config: { measures: { m: { run: 'exit 1', target: 0 } } } };
  a = api({ 'GET .*/issues': [{ ...mine, body: `${U.MARK}\n<!-- upkeep-history [{"week":"2027-W00","values":{"m":null}}] -->` }] });
  assert.equal(await go(a, lost), 1);
  // the command line: check holds, a bad file is exit 2
  const cli = (...x) => spawnSync(process.execPath, [new URL('../.harness/tools/upkeep.mjs', import.meta.url).pathname, ...x], { encoding: 'utf8' });
  put('.github/upkeep.json', JSON.stringify({ until: new Date(Date.now() + 864e5).toISOString().slice(0, 10), measures: ok.measures }));
  assert.equal(cli('check', '--root', root).status, 0);
  put('.github/upkeep.json', '{'); assert.equal(cli('check', '--root', root).status, 2);
  assert.equal(cli('run').status, 2);
} finally { rmSync(root, { recursive: true, force: true }); }

// --- the template: its own end needs actions: write, the pin is a placeholder, and no secret but the run's token
const yml = readFileSync(new URL('../.harness/templates/upkeep.yml', import.meta.url), 'utf8');
for (const re of [/^# Action group: auto /, /ref: KIT_COMMIT/, /actions: write/, /timeout-minutes: 60/, /runs-on: self-hosted/, /persist-credentials: false/]) assert.match(yml, re);
assert.ok(!/secrets\./.test(yml));
// --- a failed run opens one issue, says so again on it, and closes it when it passes: the step's own script, a fake gh
{
  const script = yml.slice(yml.indexOf('set -euo pipefail')).replace(/^ {10}/gm, '');
  assert.match(yml, /if: always\(\) && !cancelled\(\)/);
  assert.ok(readFileSync(new URL('../.github/workflows/upkeep.yml', import.meta.url), 'utf8').replace(/^ {10}/gm, '').endsWith(script), 'the kit runs the same step');
  const bin = mkdtempSync(join(tmpdir(), 'upkeep-gh-'));
  try {
    writeFileSync(join(bin, 'gh'), '#!/bin/bash\nif [ "$2" = list ]; then while [ "$1" != --jq ]; do shift; done; printf %s "$ISSUES" | jq -r "$2"; else echo "$2 $3" >> "$SEEN"; fi\n', { mode: 0o755 });
    const go = (RESULT, issues) => {
      const SEEN = join(bin, 'seen'); writeFileSync(SEEN, '');
      execFileSync('bash', ['-c', script], { env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, RESULT, RUN: 'https://x/1', ISSUES: JSON.stringify(issues), SEEN } });
      return readFileSync(SEEN, 'utf8').trim();
    };
    const mine = [{ number: 4, title: 'Weekly upkeep' }, { number: 9, title: 'upkeep: the weekly run is failing' }];
    assert.equal(go('failure', mine.slice(0, 1)), 'create --title');
    assert.equal(go('failure', mine), 'comment 9');
    assert.equal(go('success', mine), 'close 9');
    assert.equal(go('success', mine.slice(0, 1)), '');
  } finally { rmSync(bin, { recursive: true, force: true }); }
}
// --- the kit's own random search finds a reader that breaks and one that is slow, and names the seed that repeats it
{
  const { search, READERS } = await import('./fuzz.mjs');
  const planted = { breaks: (t) => { if (t.includes('\0')) null.x; }, refuses: () => { throw new Error('no'); }, slow: () => { const e = performance.now() + 120; while (performance.now() < e); } };
  const { found } = search(planted, { seconds: 2, seed: 1, slow: 100 });
  assert.deepEqual([...found.keys()].map((k) => k.split(':')[0]).sort(), ['breaks', 'slow']);
  const seed = [...found].find(([k]) => k.startsWith('breaks'))[1];
  assert.equal(search({ breaks: planted.breaks }, { seconds: 0.001, seed }).found.size, 1);
  assert.ok(Object.keys(READERS).length >= 11);
}
console.log('upkeep: OK');
