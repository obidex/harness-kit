// The daily check times (K130): a stand-in GitHub, no network.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as C from '../.harness/tools/ci-stats.mjs';

const NOW = Date.parse('2027-01-10T03:00:00Z');
const ok = { until: '2027-03-31', workflow: 'ci.yml', days: 7, max_calls: 50 };
// --- settings
assert.deepEqual(C.configProblems(ok, NOW), []);
for (const [c, re] of [[[], /not a JSON object/], [{ ...ok, until: undefined }, /`until` is not a date/], [{ ...ok, until: '2028-01-01' }, /more than 190/],
  [{ ...ok, workflow: '../x' }, /workflow file name/], [{ ...ok, days: 15 }, /1 to 14/], [{ ...ok, max_calls: 5000 }, /20 to 900/], [{ ...ok, max_calls: undefined }, /20 to 900/], [{ ...ok, x: 1 }, /unknown key x/]])
  assert.ok(C.configProblems(c, NOW).some((p) => re.test(p)), String(re));

// --- a stand-in GitHub: runs, jobs, pulls, and a git store that refuses a commit not built on the branch's head
const T = (min) => new Date(Date.parse('2027-01-09T00:00:00Z') + min * 6e4).toISOString();
const job = (made, start, end, x = {}) => ({ name: 'ci', runner_id: 1, runner_name: 'box', labels: ['self-hosted'], created_at: T(made), started_at: T(start), completed_at: T(end),
  steps: [{ name: 'Set up job', conclusion: 'success', started_at: T(start), completed_at: T(end) }, { name: 'tests', conclusion: 'success', started_at: T(start), completed_at: T(end) }, { name: 'lint', conclusion: 'skipped', started_at: T(start), completed_at: T(end) }], ...x });
const pr = (id, made, x = {}) => ({ id, event: 'pull_request', status: 'completed', conclusion: 'success', run_attempt: 1, head_branch: 'a', created_at: T(made), ...x });
function github({ runs = [], jobs = {}, pulls = [], head = null, fail = () => 0 } = {}) {
  const g = { seen: [], head, blob: null, tree: null, commit: null };
  g.call = async (method, path, data) => {
    g.seen.push(`${method} ${path}`);
    const status = fail(method, path);
    if (status) throw Object.assign(new Error(`${method} ${path} answered ${status}`), { status });
    const p = path.replace('/repos/o/r/', ''), page = Number(p.match(/[?&]page=(\d+)/)?.[1] || 1), cut = (l) => l.slice((page - 1) * 100, page * 100);
    if (p.startsWith('actions/workflows/ci.yml/runs?')) return { workflow_runs: cut(runs) };
    if (p.startsWith('pulls?')) return cut(pulls);
    const j = p.match(/^actions\/runs\/(\d+)\/jobs/);
    if (j) { const l = jobs[j[1]] || []; return Array.isArray(l) ? { total_count: l.length, jobs: l } : l; }
    if (p === 'git/ref/heads/data/ci-stats') { if (!g.head) throw Object.assign(new Error('none'), { status: 404 }); return { object: { sha: g.head } }; }
    if (p === 'git/blobs') { g.blob = data.content; return { sha: 'blob' }; }
    if (p === 'git/trees') { g.tree = data; return { sha: 'tree' }; }
    if (p === 'git/commits') { g.commit = data; return { sha: 'c0ffee1234' }; }
    if (p === 'git/refs' && method === 'POST') { assert.equal(g.head, null); assert.equal(data.ref, 'refs/heads/data/ci-stats'); g.head = data.sha; return {}; }
    if (p === 'git/refs/heads/data/ci-stats' && method === 'PATCH') { assert.equal(data.force, false); assert.deepEqual(g.commit.parents, [g.head]); g.head = data.sha; return {}; }
    if (p.endsWith('/disable')) return null;
    throw new Error(`the stand-in does not know ${method} ${path}`);
  };
  return g;
}
const go = async (g, x = {}, opts = {}) => { const out = []; const code = await C.run({ ...ok, ...x }, { call: g.call, repo: 'o/r', now: NOW, post: true, workflow: 'ci-stats.yml', log: (l) => out.push(l), ...opts }); return { code, out, file: g.blob && JSON.parse(g.blob) }; };

const week = {
  runs: [
    pr(1, 0), pr(2, 100), pr(3, 200, { run_attempt: 2 }), pr(4, 300, { conclusion: 'cancelled' }),
    { ...pr(5, 400), event: 'push', head_branch: 'main' }, pr(8, 410, { status: 'queued', conclusion: null, head_branch: 'main' }), pr(6, 500, { conclusion: 'failure' }), pr(7, 600, { status: 'in_progress', conclusion: null }),
  ],
  jobs: {
    1: [job(0, 2, 12)], 2: [job(100, 104, 134), job(134, 135, 136, { name: 'gate' })],
    3: [job(200, 201, 206, { run_attempt: 1 }), job(200, 201, 206, { run_attempt: 2 })],   // listed again by a partial re-run
    4: [job(300, 301, 301, { runner_id: 0, runner_name: null, conclusion: 'cancelled' })],     // dropped while it waited
    5: [job(400, 401, 402)], 6: [job(500, 501, 502, { steps: [{ name: 'tests', conclusion: 'failure', started_at: T(501), completed_at: T(502) }] })],
  },
  pulls: [
    { merged_at: T(450), created_at: T(-5), updated_at: T(450), head: { ref: 'a' } },
    { merged_at: T(460), created_at: T(455), updated_at: T(460), head: { ref: 'no-check' } },
    { merged_at: T(470), created_at: '2027-01-01T00:00:00Z', updated_at: T(470), head: { ref: 'main' } },   // opened before the window: its first runs are not listed
    { merged_at: null, created_at: T(0), updated_at: T(460), head: { ref: 'a' } },
  ],
};
{
  const g = github(week), { code, out, file } = await go(g);
  assert.equal(code, 0);
  assert.equal(file.schema, 1); assert.equal(file.generated_at, new Date(NOW).toISOString()); assert.equal(file.partial, false);
  // green at the first try only: 12 and 36 minutes; not the re-run, the cancelled one, the push or the failure
  assert.deepEqual(file.ci.end_to_end.full, { n: 2, p50_min: 12, p90_min: 36, max_min: 36 });
  // six jobs held a machine: the repeated listing counts once, the dropped one not at all
  assert.deepEqual(file.ci.queue.ci, { n: 6, p50_min: 1, p90_min: 4, max_min: 4 });
  assert.deepEqual(file.runners, [{ runner: 'box', labels: ['self-hosted'], busy_hours: 0.8, jobs: 6 }]);
  // only passed steps, never GitHub's own
  assert.deepEqual(file.ci.steps.map((s) => [s.job, s.step, s.n, s.p50_s]), [['ci', 'tests', 4, 300], ['gate', 'tests', 1, 60]]);
  // runs 1-4 belong to the merged branch; 6 came after the merge, 5 is a push; the unchecked one is no zero in the mean
  assert.deepEqual(file.ci.per_merge, { merged_prs: 3, runs_per_merged_pr: 4, cancelled_runs_per_merged_pr: 1 });
  assert.equal(file.ci.runs, 8);
  assert.match(file.headlines[0], /12 minutes .* 36 minutes .*2 checks in 7 days/);
  assert.match(file.headlines[1], /"tests": 5 minutes/);
  assert.ok(!g.seen.some((s) => s.includes('/runs/7/')), 'an unfinished run is not read');
  assert.match(out.at(-1), /^CI-STATS: OK: 8 runs .* published as c0ffee1 on data\/ci-stats$/);
  // the first commit has no parent, and the branch holds one file
  assert.deepEqual(g.commit.parents, []); assert.deepEqual(g.tree, { tree: [{ path: 'ci-stats.json', mode: '100644', type: 'blob', sha: 'blob' }] });
  await go(g);   // the next day builds on it
  assert.deepEqual(g.commit.parents, ['c0ffee1234']);
}
{
  // no run at all is said, never a zero
  const { file, code } = await go(github());
  assert.equal(code, 0); assert.equal(file.ci.end_to_end.full, null); assert.equal(file.ci.queue.ci, null); assert.match(file.headlines[0], /^No pull request/);
}
{
  // the budget: the newest runs are read, the file says partial, and publishing still fits inside it
  const many = Array.from({ length: 60 }, (_, i) => pr(i + 1, i)), g = github({ runs: many, jobs: Object.fromEntries(many.map((r) => [r.id, [job(r.id, r.id + 1, r.id + 2)]])) });
  const { file, out } = await go(g, { max_calls: 20 });
  assert.equal(g.seen.length, 20); assert.equal(file.partial, true); assert.match(file.errors[0], /only the newest 13 of 60/); assert.equal(file.ci.end_to_end.full.n, 13);
  assert.ok(g.seen.some((s) => s.includes('/runs/60/')) && !g.seen.some((s) => s.includes('/runs/47/')), 'the oldest are the ones left out');
  assert.match(out.at(-1), /^CI-STATS: PARTIAL /);
}
{
  // two pages of runs are one list; half a listing of jobs is not read as a short run; unreadable pulls are said
  const many = Array.from({ length: 101 }, (_, i) => pr(i + 1, i));
  const a = await go(github({ runs: many, jobs: { 101: { total_count: 150, jobs: [job(0, 1, 2)] }, 1: [job(0, 1, 2)] } }), { max_calls: 200 });
  assert.equal(a.file.ci.runs, 101); assert.match(a.file.errors.join(), /jobs of 1 runs/); assert.equal(a.file.ci.end_to_end.full.n, 1);
  const b = await go(github({ ...week, fail: (m, p) => (p.includes('/pulls?') ? 502 : 0) }));
  assert.equal(b.file.ci.per_merge, null); assert.match(b.file.errors[0], /^merged pull requests not counted/);
}
{
  // nothing is published over a list of runs, or every run, that could not be read
  for (const re of [/workflows\/ci\.yml\/runs/, /\/jobs\?/]) {
    const g = github({ ...week, fail: (m, p) => (re.test(p) ? 502 : 0) });
    await assert.rejects(go(g)); assert.ok(!g.seen.some((s) => !s.startsWith('GET')), String(re));
  }
  // a branch that cannot be read is not taken for a missing one
  const g = github({ ...week, head: 'old', fail: (m, p) => (p.includes('/git/ref/') ? 500 : 0) });
  await assert.rejects(go(g)); assert.equal(g.head, 'old');
}
{
  // the last day still runs; the day after reads nothing and switches the workflow off; a dry run writes nothing
  assert.match((await go(github(week), {}, { now: Date.parse('2027-03-31T23:00:00Z') })).out.at(-1), /OK/);
  const g = github(week), end = await go(g, {}, { now: Date.parse('2027-04-01T00:00:01Z') });
  assert.deepEqual(g.seen, ['PUT /repos/o/r/actions/workflows/ci-stats.yml/disable']); assert.match(end.out.at(-1), /^CI-STATS: ENDED/);
  const d = github(week), dry = await go(d, {}, { post: false });
  assert.ok(d.seen.every((s) => s.startsWith('GET'))); assert.equal(JSON.parse(dry.out.slice(0, -1).join('\n')).schema, 1);
}
{
  // the command line
  const dir = mkdtempSync(join(tmpdir(), 'ci-stats-'));
  try {
    mkdirSync(join(dir, '.github')); const set = (c) => writeFileSync(join(dir, '.github/ci-stats.json'), JSON.stringify(c));
    const main = async (argv, g = github(week)) => { const l = []; return [await C.main([...argv, '--root', dir], { call: g.call, now: NOW, log: (x) => l.push(x) }), l.at(-1)]; };
    set(ok);
    assert.equal((await main(['check']))[0], 0); assert.equal((await main(['run', '--repo', 'o/r']))[0], 0); assert.equal((await main(['run']))[0], 2);
    assert.deepEqual((await main(['run', '--repo', 'o/r'], github({ fail: () => 500 }))).map(String).map((x) => x.slice(0, 16)), ['1', 'CI-STATS: FAILED']);
    set({ ...ok, days: 0 }); assert.equal((await main(['check']))[0], 2);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
// --- the template: a bounded job on our own machine, no secret but the run's token, and one issue while it fails
const yml = readFileSync(new URL('../.harness/templates/ci-stats.yml', import.meta.url), 'utf8');
for (const re of [/^# Action group: auto /, /ref: KIT_COMMIT/, /contents: write/, /actions: write/, /timeout-minutes: 15/, /runs-on: self-hosted/, /persist-credentials: false/, /if: github\.ref == format/]) assert.match(yml, re);
assert.ok(!/secrets\.|pull_request/.test(yml.replace(/^#.*$/gm, '')));
{
  const script = yml.slice(yml.indexOf('set -euo pipefail')).replace(/^ {10}/gm, '');
  const dir = mkdtempSync(join(tmpdir(), 'ci-stats-gh-'));
  try {
    writeFileSync(join(dir, 'gh'), '#!/bin/sh\necho "$2" >> "$DIR/did"\n[ "$2" = list ] && echo "$OPEN"\nexit 0\n'); chmodSync(join(dir, 'gh'), 0o755);
    const did = (RESULT, OPEN) => { rmSync(join(dir, 'did'), { force: true }); const r = spawnSync('bash', ['-c', script], { encoding: 'utf8', env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, DIR: dir, RESULT, OPEN, RUN: 'u' } }); assert.equal(r.status, 0, r.stderr); return existsSync(join(dir, 'did')) ? readFileSync(join(dir, 'did'), 'utf8').trim().split('\n') : []; };
    assert.deepEqual(did('failure', ''), ['list', 'create']); assert.deepEqual(did('failure', '7'), ['list']);
    assert.deepEqual(did('success', '7'), ['list', 'close']); assert.deepEqual(did('success', ''), ['list']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
console.log('test-ci-stats: OK');
