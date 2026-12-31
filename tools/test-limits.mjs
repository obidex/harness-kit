// The 70% warning (K137): real processes for the measuring, a stand-in GitHub for the cards; no network.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as L from '../.harness/tools/limits.mjs';

const TOOL = fileURLToPath(new URL('../.harness/tools/limits.mjs', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'test-limits-'));
const cli = (args, env = {}) => spawnSync(process.execPath, [TOOL, ...args], { encoding: 'utf8', env: { ...process.env, ...env } });
const line = (r) => JSON.parse(/^LIMIT: (.*)$/m.exec(r.stdout)[1]);

// --- measuring: a planted low limit reads high, a roomy one reads low, and the command's own end stands
// a synchronous program that ends holding its memory, as a type check does
const eat = 'globalThis.a=[];for(let i=0;i<30;i++)a.push(new Array(1e5).fill(i))';
const tight = line(cli(['run', '--name', 'build-memory', '--', process.execPath, '-e', eat], { NODE_OPTIONS: '--max-old-space-size=40' }));
assert.ok(tight.used / tight.limit >= 0.3 && tight.limit === 40, JSON.stringify(tight));
const roomy = line(cli(['run', '--name', 'build-memory', '--', process.execPath, '-e', eat], { NODE_OPTIONS: '--max-old-space-size=4096' }));
assert.ok(roomy.used / roomy.limit < 0.1 && roomy.limit === 4096, JSON.stringify(roomy));
assert.ok(tight.used >= 20, JSON.stringify(tight)); // ~24 MB held
// memory held while the program waits and dropped before its end is caught by the clock
const waits = 'let a=[];for(let i=0;i<30;i++)a.push(new Array(1e5).fill(i));setTimeout(()=>{a=null;for(let i=0;i<200;i++)new Array(1e5).fill(i)},1500)';
const gone = line(cli(['run', '--name', 'build-memory', '--', process.execPath, '-e', waits], { NODE_OPTIONS: '--max-old-space-size=64' }));
assert.ok(gone.used >= 20, JSON.stringify(gone));
// a child process, a worker thread and a command that fails are all seen
const deep = `require('child_process').execFileSync(process.execPath,['-e',${JSON.stringify(eat)}]);process.exit(3)`;
const failed = cli(['run', '--name', 'build-memory', '--', process.execPath, '-e', deep], { NODE_OPTIONS: '--max-old-space-size=64' });
assert.equal(failed.status, 3);
assert.ok(line(failed).used >= 20, failed.stdout);
const worker = cli(['run', '--name', 'build-memory', '--', process.execPath, '-e', `new (require('worker_threads').Worker)(${JSON.stringify(eat)},{eval:true})`]);
assert.ok(line(worker).used >= 20, worker.stdout);
// a long, allocation-heavy command keeps its own exit code and reads near what it holds: the probe adds nothing that
// grows with run time (a record of every collection crashed such a process at its end)
const churn = 'const t=Date.now()+6000;let n=0;while(Date.now()<t){for(let i=0;i<1e4;i++)n+={a:[i,i,i]}.a.length}';
const long = cli(['run', '--name', 'build-memory', '--', process.execPath, '-e', churn], { NODE_OPTIONS: '--max-old-space-size=48' });
assert.equal(long.status, 0, long.stderr.slice(-600));
assert.ok(line(long).used < 30, long.stdout);
const none = line(cli(['run', '--name', 'build-memory', '--', 'true']));
assert.equal(none.used, null);
assert.equal(cli(['run', '--name', 'Bad Name', '--', 'true']).status, 2);

// --- sizes and a project's own number
mkdirSync(join(dir, 'out/deep'), { recursive: true });
writeFileSync(join(dir, 'out/deep/a'), Buffer.alloc(3 * 1024 * 1024));
assert.deepEqual(line(cli(['size', '--name', 'app-size', '--limit-mb', '4', '--path', join(dir, 'out')])), { name: 'app-size', used: 3, limit: 4, unit: 'MB' });
assert.equal(line(cli(['size', '--name', 'app-size', '--limit-mb', '4', '--path', join(dir, 'gone')])).used, null);
assert.deepEqual(line(cli(['note', '--name', 'db-size', '--used', '41', '--limit', '50', '--unit', 'MB'])), { name: 'db-size', used: 41, limit: 50, unit: 'MB' });
assert.equal(line(cli(['note', '--name', 'db-size', '--used', '', '--limit', '50'])).used, null);

// --- log lines are records, never instructions
assert.deepEqual(L.parseLog(['2027-01-01T00:00:00.0Z LIMIT: {"name":"build-memory","used":10,"limit":20,"unit":"MB"}',
  '2027-01-01T00:00:00.0Z echo LIMIT: {"name":"build-memory","used":19,"limit":20}',
  'LIMIT: {"name":"other","used":19,"limit":20}', 'LIMIT: {"name":"build-memory","used":null,"limit":20}',
  'LIMIT: {"name":"build-memory","used":1,"limit":0}', 'LIMIT: {broken}', 'LIMIT: {"name":"build-memory","used":1,"limit":2,"unit":"<b>x"}\r'].join('\n'), ['build-memory']),
[{ name: 'build-memory', used: 10, limit: 20, unit: 'MB' }, { name: 'build-memory', used: 1, limit: 2, unit: '' }]);

// --- settings and jobs
const cfg = { app: 'erp', workflow: 'ci.yml', logs: ['checks'], measure: ['build-memory'], labels: ['wake'] };
assert.deepEqual(L.problems(cfg), []);
for (const [c, re] of [[[], /not a JSON/], [{ ...cfg, app: '' }, /`app`/], [{ ...cfg, workflow: '../x' }, /`workflow`/], [{ ...cfg, measure: ['x-minutes'] }, /-minutes/], [{ ...cfg, logs: [] }, /`logs`/], [{ ...cfg, timeouts: { a: 'x' } }, /timeouts/], [{ ...cfg, runs: 99 }, /`runs`/]])
  assert.ok(L.problems(c).some((p) => re.test(p)), String(re));
const wf = `name: ci
on: [push]
jobs:
  checks:
    timeout-minutes: 20
  ci:
    name: ci (\${{ matrix.pass }})
    timeout-minutes: \${{ matrix.pass == 'node' && 30 || 40 }}
  plain:
    runs-on: x
`;
const jobs = L.jobsOf(wf);
assert.deepEqual(jobs.map((j) => [j.id, j.limit]), [['checks', 20], ['ci', null], ['plain', 360]]);
assert.ok(jobs[1].re.test('ci (node)') && !jobs[0].re.test('checks-two'));
assert.equal(L.jobsOf(wf, { ci: 40 })[1].limit, 40);

// --- a stand-in GitHub
const T = (min) => new Date(Date.parse('2027-01-09T00:00:00Z') + min * 6e4).toISOString();
function github({ mins = [5], mem = [500], fork = false } = {}) {
  const g = { issues: [], writes: [] };
  const runs = mins.map((_, i) => ({ id: i, created_at: T(-i * 60), html_url: `u${i}`, head_repository: { full_name: fork ? 'x/r' : 'o/r' } }));
  g.call = async (method, path, data) => {
    const p = path.replace('/repos/o/r/', '');
    if (p.startsWith('actions/workflows/ci.yml/runs?')) return { workflow_runs: runs };
    let m = /^actions\/runs\/(\d+)\/jobs/.exec(p);
    if (m) return { jobs: [{ id: +m[1], name: 'checks', conclusion: 'success', started_at: T(0), completed_at: T(mins[+m[1]]) }] };
    m = /^actions\/jobs\/(\d+)\/logs/.exec(p);
    if (m) return mem[+m[1]] == null ? 'no line here' : `${T(0)} LIMIT: {"name":"build-memory","used":${mem[+m[1]]},"limit":1000,"unit":"MB"}`;
    if (method === 'GET' && p.startsWith('issues?')) return g.issues;
    g.writes.push(`${method} ${p}`);
    if (method === 'POST' && p === 'issues') { g.issues.push({ ...data, number: g.issues.length + 1, state: 'open', user: { login: 'github-actions[bot]' } }); return {}; }
    m = /^issues\/(\d+)$/.exec(p);
    if (m) Object.assign(g.issues.find((i) => i.number === +m[1]), data);
    return {};
  };
  return g;
}
const run = async (g, config = cfg, keepWith = {}) => {
  const got = await L.collect({ gh: g.call, repo: 'o/r', config, wfText: wf });
  const acts = await L.keep({ gh: g.call, repo: 'o/r', app: config.app, ...got, labels: config.labels, post: true, ...keepWith });
  return { got, acts, level: L.report(got).level };
};

// a normal run opens nothing
let g = github();
assert.deepEqual([(await run(g)).level, g.writes], ['OK', []]);
// the planted low limit: one card, with the number, the limit, the trend, and the line the status feed reads
g = github({ mins: [5, 5], mem: [800, 500] });
assert.equal((await run(g)).level, 'OVER');
assert.equal(g.issues.length, 1);
const [c] = g.issues;
assert.equal(c.body.split('\n')[0], '<!-- feed-alert {"id":"erp/limit-build-memory","app":"erp","kind":"limit-build-memory","level":"watch"} -->');
assert.match(c.body, /800 of 1000 MB \(80%\)/);
assert.match(c.body, /\| 2027-01-08 \| 500 MB \| 50% \| u1 \|/);
assert.deepEqual(c.labels, ['feed-alert', 'wake']);
// the same readings again write nothing; over 90% the same card turns serious: never a second one
g.writes = [];
await run(g);
assert.deepEqual(g.writes, []);
const hot = github({ mins: [5], mem: [950] });
hot.issues = g.issues;
await run(hot);
assert.equal(g.issues.length, 1);
assert.match(g.issues[0].body, /"level":"serious"/);
// one low run is not "back under" while a high one is among the newest three; three low ones close it
const mixed = github({ mins: [5, 5, 5], mem: [500, 500, 800] });
mixed.issues = g.issues;
await run(mixed);
assert.equal(g.issues[0].state, 'open');
// no reading never closes it, and is said: a second card names what is not measured
const blind = github({ mins: [5], mem: [null] });
blind.issues = g.issues;
assert.equal((await run(blind)).level, 'NOT-MEASURED');
assert.equal(g.issues[0].state, 'open');
assert.match(g.issues[1].body, /limit-unmeasured/);
assert.match(g.issues[1].body, /`build-memory`: no reading/);
const calm = github({ mins: [5, 5, 5], mem: [500, 500, 500] });
calm.issues = g.issues;
await run(calm);
assert.deepEqual(g.issues.map((i) => i.state), ['closed', 'closed']);
// over again: the same card is reopened
const again = github({ mins: [5], mem: [700] });
again.issues = g.issues;
await run(again);
assert.deepEqual([g.issues.length, g.issues[0].state], [2, 'open']);
assert.ok(again.writes.includes('POST issues/1/labels'));
// job minutes need no record at all: 16 of 20 minutes is a card
g = github({ mins: [16], mem: [100] });
await run(g);
assert.equal(g.issues[0].title, 'Checks minutes at 80% of its limit');
// a fork's run is not read; a stranger's look-alike issue is not our card
g = github({ mins: [19], mem: [990], fork: true });
assert.deepEqual((await run(g, { ...cfg, measure: [], logs: [] })).got.readings.size, 0);
g = github({ mins: [5], mem: [800] });
g.issues = [{ number: 7, state: 'closed', user: { login: 'stranger' }, body: '<!-- feed-alert {"id":"erp/limit-build-memory"} -->' }];
await run(g);
assert.deepEqual(g.writes, ['POST issues']);
// without --post nothing is written
g = github({ mins: [5], mem: [800] });
assert.deepEqual([(await run(g, cfg, { post: false })).acts.map((a) => a.act), g.writes], [['open'], []]);

// a job that checks out only the tools reads the two files through the API; a missing one is "not switched on"
const bare = L.reader({ repo: 'o/r', root: join(dir, 'none'), gh: async (m, p) => { if (p.endsWith('limits.json')) return { content: Buffer.from('{"a":1}').toString('base64') }; throw Object.assign(new Error('404'), { status: 404 }); } });
assert.deepEqual([await bare('.github/limits.json'), await bare('.github/workflows/ci.yml')], ['{"a":1}', null]);
// past its time it reads no more runs
assert.equal((await L.collect({ gh: github({ mins: [19] }).call, repo: 'o/r', config: { ...cfg, measure: [] }, wfText: wf, until: 0 })).readings.size, 0);

// --- the command line: usage and a settings file that does not hold are 2
assert.equal(cli(['check']).status, 2);
mkdirSync(join(dir, '.github/workflows'), { recursive: true });
assert.match(cli(['check', '--repo', 'o/r', '--root', dir]).stdout, /not switched on/);
writeFileSync(join(dir, '.github/limits.json'), '{"app":""}');
assert.equal(cli(['check', '--repo', 'o/r', '--root', dir]).status, 2);

rmSync(dir, { recursive: true, force: true });
console.log('test-limits: OK');
