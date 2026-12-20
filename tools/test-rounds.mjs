#!/usr/bin/env node
// test-rounds — rounds.mjs (K086, K115): three fix rounds, then rethink; three more, then hand over; a flake retried until green is named.
//
//   node tools/test-rounds.mjs        exit 0 = every case held

import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { parseYaml } from '../.harness/tools/lib.mjs';
import { stateOn, roundsOf, decide, handOverText, rethinkText, marker, rethinkMarker, roundsMode, retriesIn, headsOf, plain, ROUNDS, HANDOVER } from '../.harness/tools/rounds.mjs';

const kit = resolve(new URL('..', import.meta.url).pathname);
let n = 0;
const ok = (cond, what) => { n++; if (!cond) { console.log(`test-rounds: FAIL ${n}. ${what}`); process.exit(1); } console.log(`test-rounds: ok ${n}. ${what}`); };

const run = (id, name, conclusion, status = 'completed') => ({ id, name, status, conclusion });
const head = (sha, ...runs) => ({ sha, runs });

// --- one check's state on one pushed head
ok(stateOn([run(1, 'ci', 'failure'), run(2, 'ci', 'success')], 'ci') === 'passed' && stateOn([run(2, 'ci', 'failure'), run(1, 'ci', 'success')], 'ci') === 'failed', 'the newest run of a check on a head decides it (a re-run that passed clears the round)');
ok(stateOn([run(1, 'ci', 'cancelled')], 'ci') === null && stateOn([run(1, 'lint', 'failure')], 'ci') === null && stateOn([run(1, 'ci', null, 'in_progress')], 'ci') === 'running', 'a cancelled run (a newer push cancelled it) or a check that never ran there is no round; one still running is not a failure');
ok(stateOn([run(1, 'ci', 'timed_out')], 'ci') === 'failed', 'a timed-out run is a failed round');
ok(stateOn([run(1, 'ci', 'skipped')], 'ci') === null && stateOn([run(1, 'ci', 'neutral')], 'ci') === null && roundsOf([head('a', run(1, 'ci', 'failure')), head('b', run(2, 'ci', 'failure')), head('c', run(3, 'ci', 'skipped')), head('d', run(4, 'ci', 'failure'))], 'ci').streak === 3, 'review round 1: a skipped or neutral run (its needs failed) neither counts nor clears');

// --- the rounds of one check across the pushes
const planted = [head('a1', run(1, 'ci', 'failure')), head('b2', run(2, 'ci', 'failure')), head('c3', run(3, 'ci', 'failure'))];
ok(roundsOf(planted, 'ci').streak === 3, 'three pushes on which the same check failed are three rounds');
ok(roundsOf([head('a1', run(1, 'ci', 'failure')), head('b2', run(2, 'ci', 'success')), head('c3', run(3, 'ci', 'failure')), head('d4', run(4, 'ci', 'failure'))], 'ci').streak === 2, 'a pass in between starts the count again: only a failure the builder has not fixed counts');
ok(roundsOf([head('a1', run(1, 'ci', 'failure')), head('a2'), head('b2', run(2, 'ci', 'failure'))], 'ci').streak === 2, 'commits pushed together are one round (only the last ran checks)');
ok(roundsOf([head('a1', run(1, 'ci', 'failure')), head('b2', run(2, 'ci', 'cancelled')), head('c3', run(3, 'ci', 'failure'))], 'ci').streak === 2, 'a cancelled run neither counts nor clears');
ok(roundsOf(planted, 'lint').streak === 0, 'another check\'s failures are not this check\'s rounds');

// --- the decision and the hand-over
const six = [...planted, head('d4', run(4, 'ci', 'failure')), head('e5', run(5, 'ci', 'failure')), head('f6', run(6, 'ci', 'failure'))];
let d = decide({ name: 'ci', heads: planted.slice(0, 2), mode: 'enforce', pr: 7 });
ok(!d.step && !d.handOver && /2 failed round\(s\) in a row on #7 \(a1, b2\)/.test(d.line), 'two failed rounds: keep fixing, and the line says where the count stands');
d = decide({ name: 'ci', heads: planted, mode: 'observe', pr: 7 });
ok(d.step === 'rethink' && !d.handOver && /failed on 3 pushes in a row on #7 \(a1, b2, c3\)/.test(d.line) && /rethink the approach and carry on/.test(d.line) && /observe: would write it/.test(d.line), 'K115: a planted permanent failure: at round three the builder rethinks and carries on, no hand-over (observe says it would write it)');
d = decide({ name: 'ci', heads: planted, mode: 'enforce', pr: 7 });
const rt = rethinkText({ name: 'ci', line: d.line });
ok(!/observe/.test(d.line) && rt.startsWith(rethinkMarker('ci')) && rethinkMarker('ci') !== marker('ci') && /No fourth fix of the same kind/.test(rt) && /different approach/.test(rt) && /carries on/.test(rt) && /cuts none of the work/.test(rt) && /no check skipped or weakened/.test(rt) && /tells the project's coordinator/.test(rt) && /builder stops/.test(rt) && !/STOPPED/.test(rt), 'K115 enforce: one rethink comment with its own marker: no fourth fix of the same kind, the cause and the new approach written, carry on, no work cut, coordinator only if the new approach fails three rounds');
ok(ROUNDS === 3 && HANDOVER === 6 && decide({ name: 'ci', heads: six.slice(0, 5), mode: 'enforce', pr: 7 }).step === 'rethink', 'K115: rounds four and five are the rethought approach\'s: still no hand-over');
d = decide({ name: 'ci', heads: six, mode: 'enforce', pr: 7 });
const text = handOverText({ name: 'ci', line: d.line, pr: 7 });
ok(d.step === 'handOver' && d.handOver && /failed on 6 pushes in a row on #7/.test(d.line) && text.startsWith(marker('ci')) && /STOPPED/.test(text) && /rethought/.test(text) && /coordinator/.test(text) && /Platform as an inbox card/.test(text) && /root cause/.test(text), 'K115: at round six (three after the rethink) one hand-over comment with its marker, naming the ladder (builder stops, coordinator, then Platform) and the flake rule');
ok(decide({ name: 'ci', heads: [...six, head('g7', run(7, 'ci', 'failure'))], mode: 'enforce', pr: 7 }).handOver, 'a seventh failed push still hands over (the comment is written once, by its marker)');
ok(decide({ name: 'ci', heads: [...planted, head('d4', run(4, 'ci', 'success')), ...six.slice(3)], mode: 'enforce', pr: 7 }).step === 'rethink', 'K115: a pass after the rethink starts the count again: three new failures are a new rethink, not a hand-over');
ok(!decide({ name: 'ci', heads: [...planted, head('d4', run(4, 'ci', null, 'in_progress'))], mode: 'enforce', pr: 7 }).step && !decide({ name: 'ci', heads: [...six, head('g7', run(7, 'ci', null, 'in_progress'))], mode: 'enforce', pr: 7 }).step, 'review round 1: nothing written while the newest push\'s check is still running (a fix in flight)');
ok(headsOf([{ event: 'pull_request', head_sha: 'b', created_at: '2026-12-03T10:05:00Z' }, { event: 'pull_request', head_sha: 'a', created_at: '2026-12-03T10:00:00Z' }, { event: 'pull_request', head_sha: 'a', created_at: '2026-12-03T10:06:00Z' }, { event: 'push', head_sha: 'p', created_at: '2026-12-03T10:07:00Z' }, { event: 'pull_request', head_sha: 'old', created_at: '2026-12-01T00:00:00Z' }], Date.parse('2026-12-02T00:00:00Z')).map((h) => h.sha).join() === 'a,b', 'review round 1: the heads come from the branch\'s pull-request runs since the pull request opened, oldest first, so a force-pushed head still counts');
ok(plain('ci\n::error::x') === 'ci : :error: :x' && !/[\n\r]/.test(decide({ name: 'a\nb', heads: planted, mode: 'observe', pr: 1 }).line), 'review round 1: a check name from the pull request\'s workflow cannot start a new log line or a workflow command');
ok(marker('ci / test (node 22)') === '<!-- harness-rounds:ci / test _node 22_ -->' && !marker('x-->y').includes('-->y'), 'the marker keeps a check name plain and cannot close the comment early');

// --- the gate's mode, from the base profile
ok(roundsMode({}) === 'observe' && roundsMode({ gates: { rounds: 'enforce' } }) === 'enforce' && roundsMode({ gates: { rounds: 'off' } }) === 'off' && roundsMode({ gates: { rounds: 'loud' } }) === 'observe', 'the gate ships in observe; enforce and off only by the profile; anything else is observe');

// --- a flake retried until green (audit C08)
ok(retriesIn('playwright.config.ts', 'export default {\n  retries: process.env.CI ? 2 : 0,\n};').length === 1 && retriesIn('e2e/playwright.config.ts', '  retries: 2,').join() === 'e2e/playwright.config.ts:1', 'a test runner told to retry a failed test is named, with its line');
ok(retriesIn('playwright.config.ts', '  retries: 0,\n  // retries: 3,\n').length === 0, 'retries 0, or a commented line, is no retry');
ok(retriesIn('package.json', '"test": "vitest --retry=2"').length === 1 && retriesIn('package.json', '"test": "vitest --retry 0"').length === 0, 'a package script\'s --retry counts; --retry 0 does not');
ok(retriesIn('compose.yml', '      retries: 30').length === 0 && retriesIn('src/client.ts', 'const retries: number = 3').length === 0, 'a health check\'s or an HTTP client\'s retries is not a test runner\'s');
const fp = [
  ['package.json', '"fetch": "curl --retry 3 -fsSL https://x"'], ['package.json', '"t": "jest && npx wait-on --retry 5"'],
  ['playwright.config.ts', '  retries: 0 // none'], ['cypress.config.js', '  retries: {\n    runMode: 0,\n    openMode: 0\n  },'],
  ['vitest.config.ts', '/* retry: 2, */'], ['vitest.config.ts', '/**\n * retry: 2 was removed\n */'], ['vitest.config.ts', '  server: { hmr: { retry: 3 } },'],
  ['playwright.config.ts', '  webServer: { command: "x" }, // retries: see docs'],
];
const fpHit = fp.filter(([f, t]) => retriesIn(f, t).length);
ok(!fpHit.length, `review round 1: another tool's retry, a zero object form and comments are not test retries${fpHit.length ? ` (flagged: ${fpHit.map(([, t]) => t).join(' | ')})` : ''}`);
ok(retriesIn('cypress.config.js', '  retries: {\n    runMode: 2,\n    openMode: 0\n  },').join() === 'cypress.config.js:1' && retriesIn('package.json', '"e2e": "build && playwright test --retries=2"').length === 1, 'Cypress\'s object form with a mode above 0, and a runner\'s own flag after another command, are retries');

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
ok(c?.result === 'UNKNOWN' && /retried until green in playwright\.config\.ts:1.*observe/.test(JSON.stringify(c)), 'audit C08 names a project whose test runner retries failed tests, file and line, in observe (UNKNOWN, never red on a kit update)');
put('playwright.config.ts', 'export default { retries: 0 };\n'); git('add', '-A'); git('commit', '-qm', 'y');
c = audit();
ok(c?.result === 'PASS', 'with retries 0 the same project passes C08');


// --- the run itself, as Actions starts it, against a stand-in API (review round 1) --------------------------
{
  let posts = [];
  const pass = { id: 9, name: 'ci', status: 'completed', conclusion: 'success' };
  let st = { profile: {}, heads: { a1: [run(1, 'ci', 'failure')], b2: [run(2, 'ci', 'failure')], c3: [run(3, 'ci', 'failure')] }, comments: [] };
  const runsList = () => Object.keys(st.heads).map((sha, i) => ({ id: 100 + i, event: 'pull_request', head_sha: sha, created_at: `2026-12-03T10:0${i}:00Z` }));
  const s = createServer((q, res) => {
    const p = q.url.split('?')[0], json = (code, j) => { res.writeHead(code); res.end(JSON.stringify(j)); };
    if (q.method === 'POST') { posts.push(p); return json(201, {}); }
    if (p === '/repos/o/r/contents/.harness/profile.json') return json(200, { content: Buffer.from(JSON.stringify(st.profile)).toString('base64') });
    if (p === '/repos/o/r/pulls/7') return json(200, { number: 7, created_at: '2026-12-03T09:00:00Z' });
    if (p === '/repos/o/r/actions/runs/77/jobs') return json(200, { jobs: [{ name: 'ci', conclusion: 'failure' }] });
    if (p === '/repos/o/r/actions/runs') return json(200, { workflow_runs: runsList() });
    const m = p.match(/^\/repos\/o\/r\/commits\/(\w+)\/check-runs$/);
    if (m) return json(200, { check_runs: st.heads[m[1]] || [] });
    if (p === '/repos/o/r/issues/7/comments') return json(200, st.comments);
    return json(404, { message: 'Not Found' });
  });
  await new Promise((done) => s.listen(0, '127.0.0.1', done));
  const dir = mkdtempSync(join(tmpdir(), 'rounds-run-'));
  const wr = { id: 77, name: 'ci', conclusion: 'failure', run_attempt: 1, event: 'pull_request', head_sha: 'c3', head_branch: 'claude/x', head_repository: { full_name: 'o/r' }, pull_requests: [{ number: 7 }] };
  const go = (w) => new Promise((done) => {
    const ev = join(dir, 'event.json');
    writeFileSync(ev, JSON.stringify({ workflow_run: w, repository: { default_branch: 'main' } }));
    const c = spawn(process.execPath, [join(kit, '.harness/tools/rounds.mjs')], { env: { ...process.env, GITHUB_API_URL: `http://127.0.0.1:${s.address().port}`, GITHUB_TOKEN: 'GT', GITHUB_REPOSITORY: 'o/r', GITHUB_EVENT_PATH: ev, GITHUB_STEP_SUMMARY: '', HARNESS_GH_RETRY_MS: '0' } });
    let out = '', err = '';
    c.stdout.on('data', (b) => { out += b; }); c.stderr.on('data', (b) => { err += b; });
    c.on('close', (code) => done({ code, out: out + err }));
  });
  let x = await go(wr);
  ok(x.code === 0 && !posts.length && /::warning title=harness-rounds \(observe\)::would rethink: ci failed on 3 pushes/.test(x.out), `a planted permanent failure, run as Actions runs it: at round three observe warns it would ask for a rethink and writes nothing (${x.out.trim().slice(0, 300)})`);
  st.profile = { gates: { rounds: 'enforce' } };
  x = await go(wr);
  ok(x.code === 0 && JSON.stringify(posts) === '["/repos/o/r/issues/7/comments"]' && /rethink: ci failed on 3/.test(x.out) && !/handed over/.test(x.out), 'K115 enforce, round three: exactly one rethink comment and no label: the builder carries on');
  posts = [];
  st.comments = [{ user: { login: 'github-actions[bot]' }, body: rethinkMarker('ci') }];
  x = await go(wr);
  ok(!posts.length && /rethink comment for ci is already on #7/.test(x.out), 'K115: the workflow\'s own rethink comment is written once');
  st.heads = { ...st.heads, d4: [run(4, 'ci', 'failure')], e5: [run(5, 'ci', 'failure')], f6: [run(6, 'ci', 'failure')] };
  posts = [];
  x = await go(wr);
  ok(x.code === 0 && JSON.stringify(posts) === '["/repos/o/r/issues/7/comments","/repos/o/r/issues/7/labels"]' && /handed over: ci failed on 6/.test(x.out), 'K115 enforce, round six: exactly one hand-over comment and one label');
  posts = [];
  st.comments = [{ user: { login: 'someone' }, body: marker('ci') }];
  x = await go(wr);
  ok(posts.length === 2, 'a marker pasted by anyone else does not silence the hand-over');
  posts = [];
  st.heads = { a1: [run(1, 'ci', 'failure')], b2: [run(2, 'ci', 'failure')], c3: [run(3, 'ci', 'failure')] };
  st.comments = [{ user: { login: 'someone' }, body: rethinkMarker('ci') }];
  x = await go(wr);
  ok(posts.length === 1, 'K115: a rethink marker pasted by anyone else does not silence the rethink');
  st.heads = { ...st.heads, d4: [run(4, 'ci', 'failure')], e5: [run(5, 'ci', 'failure')], f6: [run(6, 'ci', 'failure')] };
  posts = [];
  st.comments = [{ user: { login: 'github-actions[bot]' }, body: marker('ci') }];
  x = await go(wr);
  ok(!posts.length && /already on #7/.test(x.out), 'the workflow\'s own hand-over is written once');
  st.comments = [];
  for (const [w, why] of [[{ ...wr, head_repository: { full_name: 'fork/r' } }, 'a fork'], [{ ...wr, event: 'push' }, 'a push'], [{ ...wr, conclusion: 'success' }, 'a passing run']]) {
    posts = [];
    x = await go(w);
    ok(x.code === 0 && !posts.length, `${why} writes nothing`);
  }
  posts = [];
  st.profile = { gates: { rounds: 'off' } };
  x = await go(wr);
  ok(!posts.length && /off/.test(x.out), 'off writes nothing and says so');
  st.profile = { gates: { rounds: 'enforce' } };
  st.heads = { a1: [run(1, 'ci', 'failure')], b2: [pass], c3: [run(3, 'ci', 'failure')] };
  posts = [];
  x = await go(wr);
  ok(!posts.length && /1 failed round\(s\) in a row/.test(x.out), 'a pass in between: no hand-over, even in enforce');
  s.close();
  rmSync(dir, { recursive: true, force: true });
}

// --- the workflow job (review round 1) -------------------------------------------------------------------
{
  const text = readFileSync(join(kit, '.harness/templates/workflows/harness-rerun.yml'), 'utf8');
  const wf = parseYaml(text);
  const job = wf.jobs.rounds;
  ok(/conclusion == 'failure'/.test(job.if) && !/run_attempt/.test(job.if) && /startsWith\(github\.event\.workflow_run\.event, 'pull_request'\)/.test(job.if) && /head_repository\.full_name == github\.repository/.test(job.if),
    'harness-rounds starts on every failed attempt of this repository\'s pull request, never for a fork or another event');
  const w = Object.entries(job.permissions).filter(([, v]) => v === 'write').map(([k]) => k).sort().join();
  ok(w === 'issues,pull-requests' && job.permissions.actions === 'read' && job.permissions.contents === 'read' && job.permissions.checks === 'read', 'its token writes only the comment and the label; it reads Actions, checks and contents');
  const co = job.steps.find((x) => /actions\/checkout/.test(x.uses || ''));
  ok(co.with.ref === '${{ github.event.repository.default_branch }}' && co.with['sparse-checkout'] === '.harness/tools' && String(co.with['persist-credentials']) === 'false', 'it checks out only the default branch\'s tools, never the pull request');
  ok(/vars\.CHORE_RUNNER \|\| vars\.RUNNER/.test(job['runs-on']) && Number(job['timeout-minutes']) <= 5 && job.steps.some((x) => /node \.harness\/tools\/rounds\.mjs/.test(x.run || '')), 'it runs rounds.mjs on the chore lane, a few minutes at most');
  ok(readFileSync(join(kit, '.github/workflows/harness-rerun.yml'), 'utf8') === text, 'the kit\'s own copy is the template, byte for byte');
}

console.log(`test-rounds: OK · ${n} checks`);
