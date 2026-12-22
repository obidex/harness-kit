#!/usr/bin/env node
// test-inbox — cross-project requests (O14, K009), offline against a stand-in GitHub API and routine.
//
//   node tools/test-inbox.mjs        exit 0 = every case held

import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { body, parse, setField, tokenOwner, handoffLine, sourceOf, requests, stepLines, withSteps } from '../.harness/tools/inbox.mjs';
import { parseYaml } from '../.harness/tools/lib.mjs';
import * as kitLib from '../.harness/tools/lib.mjs';
import * as inboxLib from '../.harness/tools/inbox.mjs';

let n = 0;
const ok = (cond, what) => { n++; if (!cond) { console.log(`test-inbox: FAIL ${n}. ${what}`); process.exit(1); } console.log(`test-inbox: ok ${n}. ${what}`); };

const req = { id: 'kit/proof-1', source: 'https://example.test/msg/1', outcome: 'Add one line to README', coordinator: 'sandbox coordinator', coveredBy: 'owner decision K009' };
const b = body(req);
ok(parse(b).id === 'kit/proof-1' && parse(b).State === 'queued' && parse(b)['Covered by'] === 'owner decision K009', 'a new request body parses back to its fields, queued');
ok(parse(setField(b, 'State', 'done')).State === 'done' && parse('no marker') === null, 'one field changes alone; a body without the marker is not a request');
let threw = 0;
try { body({ ...req, coveredBy: ' ' }); } catch { threw++; }
try { body({ ...req, id: 'bad id!' }); } catch { threw++; }
ok(threw === 2, 'a request needs a cover and a clean stable id');

// stand-in GitHub (issues) and routine (/fire)
const issues = [];
let lag = false;
const fires = [];
const wakes = [];          // comments on the wake-channel pull request (#99)
let channel = false, refuse = false, forbidPulls = false, channelBranch = 'inbox-wake';
const opened = [];
let refsRefused = false;
let person = false;        // GET /user answers as a person's account (a session's token), not 403 like a job's
let userDown = false;      // GET /user fails outright (the token's owner cannot be confirmed)
let receiver = null;       // the receiving repository's kit version (null: no kit)
const dispatches = [];     // hands-inbox dispatches in the control repository o/harness-hands
const jobs = [];           // the wake jobs those events started (each runs the real tool)
const job = (n, env = {}) => { jobs.push(run(['wake', '--repo', 'o/r', '--issue', String(n)], env)); };
const own = { INBOX_OWN_TOKEN: 'true' };   // the receiver's own harness-inbox job runs with its GITHUB_TOKEN
let stateIssue = null, stateDown = false, stateDownOnce = 0, echoLabel = true;     // K033: the receiver's STATE issue (it wakes its coordinator by label)
const wakeRuns = []; let wakeRunRefused = false;   // K120: harness-wake.yml started by the receiver's own job
const wakeLabels = [];     // `wake` labels set on requests (each one a new labeled event)
const srv = createServer((q, res) => {
  let data = '';
  q.on('data', (c) => { data += c; });
  q.on('end', () => {
    const u = new URL(q.url, 'http://x');
    const send = (code, j) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(j)); };
    if (u.pathname.endsWith('/fire')) { fires.push({ auth: q.headers.authorization, body: JSON.parse(data) }); return send(200, { type: 'routine_fire' }); }
    if (u.pathname === '/user') return userDown ? send(502, {}) : person ? send(200, { login: 'owner', type: 'User' }) : send(403, { message: 'Resource not accessible by integration' });
    if (u.pathname.startsWith('/repos/o/locked/')) return send(401, { message: 'Bad credentials' });
    if (u.pathname === '/repos/o/r' && q.method === 'GET') return send(200, { default_branch: 'main' });
    if (u.pathname === '/repos/o/r/contents/.harness/VERSION') return receiver ? send(200, { content: Buffer.from(`${receiver}\n`).toString('base64') }) : send(404, {});
    if (u.pathname === '/repos/o/harness-hands/actions/workflows/hands-inbox.yml/dispatches' && q.method === 'POST') { const j = JSON.parse(data); dispatches.push(j); res.writeHead(204); res.end(); if (!lag) job(j.inputs.issue); return; }
    if (u.pathname === '/repos/o/r/actions/workflows/harness-wake.yml/dispatches' && q.method === 'POST') { if (wakeRunRefused) return send(403, { message: 'Resource not accessible by integration' }); wakeRuns.push(JSON.parse(data)); res.writeHead(204); return res.end(); }
    if (u.pathname === '/repos/o/r/git/ref/heads/main') return send(200, { object: { sha: 'abc' } });
    if (u.pathname === '/repos/o/r/git/refs' && q.method === 'POST' && refsRefused) return send(403, { message: 'refused by proxy' });
    if (u.pathname === '/repos/o/r/git/refs' && q.method === 'POST') { opened.push(['ref', JSON.parse(data)]); return send(201, {}); }
    if (u.pathname.startsWith('/repos/o/r/contents/') && q.method === 'GET') return send(404, {});
    if (u.pathname.startsWith('/repos/o/r/contents/') && q.method === 'PUT') { opened.push(['file', u.pathname, JSON.parse(data)]); return send(201, {}); }
    if (u.pathname === '/repos/o/r/pulls' && q.method === 'POST') { opened.push(['pr', JSON.parse(data)]); channel = true; return send(201, { number: 99, draft: true, html_url: 'https://gh.test/o/r/pull/99' }); }
    if (u.pathname === '/repos/o/r/pulls' && q.method === 'GET') {
      if (forbidPulls) return send(403, { message: 'Resource not accessible by integration' });
      return send(200, channel && u.searchParams.get('head') === `o:${channelBranch}` ? [{ number: 99, draft: true, html_url: 'https://gh.test/o/r/pull/99' }] : []);
    }
    if (u.pathname === '/repos/o/r/issues/99/comments' && q.method === 'POST') { if (refuse) return send(403, { message: 'refused' }); wakes.push(JSON.parse(data).body); return send(201, { id: 500 + wakes.length }); }
    if (u.pathname === '/repos/o/r/issues' && q.method === 'GET' && u.searchParams.get('labels') === 'coordinator-state') return stateDown || stateDownOnce-- > 0 ? send(502, {}) : send(200, stateIssue ? [stateIssue] : []);
    if (u.pathname === '/repos/o/r/issues' && q.method === 'GET') {
      // like GitHub, the label listing lags a new issue: with lag on, it misses it on the next four listings
      const seen = issues.filter((i) => i.labels.some((l) => l.name === u.searchParams.get('labels')) && !(i.hidden-- > 0));
      return send(200, u.searchParams.get('page') === '1' ? seen : []);
    }
    if (u.pathname === '/repos/o/r/issues' && q.method === 'POST') { const j = JSON.parse(data); const i = { hidden: lag ? 4 : 0, number: issues.length + 1, state: 'open', author_association: 'OWNER', user: { login: 'owner', type: 'User' }, html_url: `https://gh.test/o/r/issues/${issues.length + 1}`, body: j.body, labels: j.labels.map((name) => ({ name })), comments: [] }; issues.push(i); send(201, i); if (receiver) job(i.number, own); return; }
    const lb = u.pathname.match(/^\/repos\/o\/r\/issues\/(\d+)\/labels(\/(inbox|wake))?$/);
    const li = lb && issues[Number(lb[1]) - 1];
    if (lb && q.method === 'DELETE') { li.labels = li.labels.filter((l) => l.name !== (lb[3] || l.name)); return send(200, li.labels); }
    if (lb && q.method === 'POST' && JSON.parse(data).labels[0] === 'wake') {
      if (refuse) return send(403, { message: 'refused' });
      if (!li.labels.some((l) => l.name === 'wake')) { li.labels.push({ name: 'wake' }); wakeLabels.push(li.number); }
      return send(200, echoLabel ? li.labels : li.labels.filter((l) => l.name !== 'wake'));
    }
    if (lb && q.method === 'POST') { li.labels = [{ name: 'inbox' }, ...li.labels.filter((l) => l.name === 'wake')]; send(200, li.labels); return job(lb[1], own); }
    const m = u.pathname.match(/^\/repos\/o\/r\/issues\/(\d+)(\/comments)?$/);
    const i = m && issues[Number(m[1]) - 1];
    if (!i) return send(404, {});
    if (m[2] && q.method === 'GET') return send(200, u.searchParams.get('page') === '1' ? i.comments.map((body) => ({ body })) : []);
    if (m[2]) { i.comments.push(JSON.parse(data).body); return send(201, { id: 1 }); }
    if (q.method === 'PATCH') { Object.assign(i, JSON.parse(data)); return send(200, i); }
    return send(200, i);
  });
});
await new Promise((d) => srv.listen(0, '127.0.0.1', d));
const base = `http://127.0.0.1:${srv.address().port}`;
const tool = join(new URL('..', import.meta.url).pathname, '.harness/tools/inbox.mjs');
const run = (args, env = {}) => new Promise((d) => execFile(process.execPath, [tool, ...args], { env: { ...process.env, GITHUB_API_URL: base, GH_TOKEN: 't', INBOX_FIRE_BASE: base, INBOX_RECHECK_MS: '0', INBOX_POLL_MS: '50', INBOX_WAIT_MS: '8000', INBOX_HANDS_REPO: '', INBOX_ROUTINE_URL: '', INBOX_ROUTINE_TOKEN: '', GITHUB_ACTIONS: 'true', HARNESS_GH_RETRY_MS: '0', ...env } }, (e, stdout, stderr) => d({ code: e ? e.code : 0, out: stdout + stderr })));
const settle = async () => { while (jobs.length) await jobs.shift(); };
const send = ['send', '--repo', 'o/r', '--id', req.id, '--title', 'Proof', '--outcome', req.outcome, '--source', req.source, '--coordinator', req.coordinator, '--covered-by', req.coveredBy];
const wired = { INBOX_ROUTINE_URL: `${base}/v1/claude_code/routines/trig_01ABC/fire`, INBOX_ROUTINE_TOKEN: 'sk-test' };

const s1 = await run(send);
await settle();
ok(s1.code === 3 && /filed kit\/proof-1/.test(s1.out) && issues.length === 1 && issues[0].labels[0].name === 'inbox', 'send files one issue labelled inbox');
ok(/next, in this same turn \(K056.*wake\.mjs handoff --repo o\/r --issue 1$/m.test(s1.out), 'send ends by naming the hand-off step: the sender starts the receiving project in the same turn (K056)');
ok(sourceOf('https://github.com/o/src/issues/12').repo === 'o/src' && sourceOf('see https://github.com/o/src/pull/7 (asked there)').issue === 7 && sourceOf('the owner, 2 Oct') === null
  && handoffLine('o/src', 12, 'o/r').endsWith('wake.mjs handoff --repo o/src --issue 12 --from o/r'), 'the project that waits on a request is read from its Source line, or not named at all');
ok(dispatches.length === 1 && dispatches[0].ref === 'main' && dispatches[0].inputs.repo === 'o/r' && dispatches[0].inputs.issue === '1', 'for a repository without its own wake job (no kit), send starts the control repository\'s hands-inbox job for that request');
ok(/NOT delivered: no open inbox-wake pull request/.test(s1.out) && issues[0].comments.length === 1 && issues[0].comments[0].startsWith('<!-- inbox-wake-undelivered -->') && !issues[0].comments.some((c) => c.includes('Woke')), 'with no wake channel the job leaves one "Not delivered" note, never "Woke", and send reports it and exits non-zero');
ok(wakes.length === 0, 'send itself never posts on the channel: a comment from the session\'s own account never reaches a subscribed session (K024)');
const s2 = await run(send);
await settle();
ok(s2.code === 3 && /already/.test(s2.out) && issues.length === 1 && dispatches.length === 2 && issues[0].comments.length === 2, 'sending the same id again files nothing, tries the wake again, and that attempt gets its own answer');
refuse = true; channel = true;
const s3 = await run(send);
await settle();
ok(s3.code === 3 && /NOT delivered: the wake comment was refused/.test(s3.out) && wakes.length === 0, 'a refused wake comment is not a delivery either');
refuse = false;
const s4 = await run(send);
await settle();
ok(s4.code === 0 && /woke the receiving coordinator \(delivered on the wake channel, by o\/harness-hands hands-inbox\)/.test(s4.out) && wakes.length === 1 && /request kit\/proof-1 is queued: https:\/\/gh\.test\/o\/r\/issues\/1/.test(wakes[0]) && issues[0].comments.at(-1) === '<!-- inbox-woke -->\nWoke the receiving coordinator (delivered on #99).', 'once the channel is open, the job posts the wake on the channel PR, writes "Woke", and send reports it');
const s5 = await run(send);
await settle();
ok(s5.code === 0 && /already woken/.test(s5.out) && wakes.length === 1 && dispatches.length === 4, 'a request already woken is never woken twice by a plain resend (no job started)');
ok((await run(['wake', '--repo', 'o/r', '--issue', '1'], {})).code === 0 && wakes.length === 1 && fires.length === 0, 'the job run again after a delivered wake wakes nobody again');
{
  person = true;   // the wake job run from a session: its token is the owner's own account
  const w0 = wakes.length;
  issues[0].comments.push('<!-- inbox-rewake -->\nWaking again.');
  const own = await run(['wake', '--repo', 'o/r', '--issue', '1']);
  ok(own.code === 3 && /NOT delivered: this token is owner's own account/.test(own.out) && wakes.length === w0 && !issues[0].comments.at(-1).includes('Woke'), 'a wake whose token is a person\'s account is refused before posting: that comment would reach no session (K024)');
  issues[0].comments.splice(-2); person = false;
  issues[0].comments.push('<!-- inbox-rewake -->\nWaking again.');
  userDown = true;
  const unsure = await run(['wake', '--repo', 'o/r', '--issue', '1']);
  ok(unsure.code === 3 && /NOT delivered: could not confirm the token is an App/.test(unsure.out) && wakes.length === w0, 'a token whose owner cannot be confirmed is refused too (fails closed)');
  issues[0].comments.splice(-2); userDown = false;
  const c0 = issues[0].comments.length;
  issues[0].comments.push('<!-- inbox-rewake -->\nWaking again.');
  const outside = await run(['wake', '--repo', 'o/r', '--issue', '1'], { GITHUB_ACTIONS: '' });
  ok(outside.code === 1 && /wake runs only in GitHub Actions/.test(outside.out) && wakes.length === w0 && issues[0].comments.length === c0 + 1, 'wake refuses to run outside GitHub Actions: a session never posts a wake, and nothing is written');
  issues[0].comments.splice(c0);
  ok((await tokenOwner(async () => ({ login: 'obidex-hands[bot]', type: 'Bot' }))).app === true && (await tokenOwner(async () => ({ login: 'owner', type: 'User' }))).user === 'owner', 'a Bot account counts as the App; a User account never does');
}
const again = await run([...send, '--again']);
await settle();
ok(again.code === 0 && wakes.length === 2 && issues[0].comments.some((c) => c.startsWith('<!-- inbox-rewake -->')) && /delivered/.test(again.out), 'send --again wakes a still-queued request once more, and marks why');
{
  receiver = '0.22.0';
  const own = ['send', '--repo', 'o/r', '--id', 'kit/own-job', '--title', 'Own', '--outcome', 'x', '--source', 's', '--coordinator', 'c', '--covered-by', 'K009'];
  const d0 = dispatches.length, w0 = wakes.length;
  const r1 = await run(own);
  await settle();
  ok(r1.code === 0 && /by o\/r harness-inbox/.test(r1.out) && dispatches.length === d0 && wakes.length === w0 + 1, 'a repository on kit 0.22.0 or later wakes through its own harness-inbox job (the inbox label); the control repository is not used');
  const r2 = await run([...own, '--again']);
  await settle();
  ok(r2.code === 0 && dispatches.length === d0 && wakes.length === w0 + 2, 'a resend there sets the label again, which starts its job again');
  lag = true;   // the job starts the moment the issue is filed, while the label listing still misses it
  const fast = await run(['send', '--repo', 'o/r', '--id', 'kit/fast-job', '--title', 'Fast', '--outcome', 'x', '--source', 's', '--coordinator', 'c', '--covered-by', 'K009']);
  await settle();
  lag = false;
  ok(fast.code === 0 && /by o\/r harness-inbox/.test(fast.out) && wakes.length === w0 + 3, 'a job that starts before the label listing shows the new issue still wakes (it reads the issue itself)');
  issues.find((i) => parse(i.body).id === 'kit/fast-job').labels = [];
  receiver = '0.21.0';
  const r3 = await run([...own, '--again']);
  await settle();
  ok(r3.code === 0 && dispatches.length === d0 + 1, 'a receiver on an older kit is woken through the control repository');
  receiver = null;
  const mine = issues.find((i) => parse(i.body).id === 'kit/own-job'); mine.labels = []; // keep the rest of the test about kit/proof-1
}

{
  // K036: a receiver whose coordinator runs are event-fired (its STATE issue exists) is woken by the
  // label `wake` on the request, set by the hands App, never by a comment on its channel
  stateIssue = { number: 77, user: { login: 'github-actions[bot]', type: 'Bot' }, body: '<!-- coordinator-state -->\nState.', labels: [{ name: 'coordinator-state' }] };
  const hadChannel = channel; channel = true;   // an old channel still open is no longer used
  const lab = (id, extra = []) => ['send', '--repo', 'o/r', '--id', id, '--title', 'L', '--outcome', 'x', '--source', 's', '--coordinator', 'c', '--covered-by', 'K009', ...extra];
  const d0 = dispatches.length, w0 = wakes.length;
  const l1 = await run(lab('kit/label-1'));
  await settle();
  const r1 = issues.find((i) => parse(i.body).id === 'kit/label-1');
  ok(l1.code === 0 && dispatches.length === d0 + 1 && dispatches.at(-1).inputs.issue === String(r1.number) && r1.labels.some((l) => l.name === 'wake') && wakeLabels.filter((x) => x === r1.number).length === 1, 'a receiver that wakes by label gets the wake label on the request, set by the control repository\'s hands-inbox job');
  ok(wakes.length === w0 && /delivered on the `wake` label, by o\/harness-hands hands-inbox/.test(l1.out) && r1.comments.at(-1).startsWith('<!-- inbox-woke -->') && /label `wake` set on this request/.test(r1.comments.at(-1)) && /#77/.test(r1.comments.at(-1)), 'nothing is posted on its old channel; "Woke" is written once GitHub confirmed the label, and send reports it');
  const l2 = await run(lab('kit/label-1'));
  await settle();
  ok(l2.code === 0 && /already woken/.test(l2.out) && wakeLabels.filter((x) => x === r1.number).length === 1, 'a plain resend of a request already woken by label sets nothing again');
  const l3 = await run(lab('kit/label-1', ['--again']));
  await settle();
  ok(l3.code === 0 && wakeLabels.filter((x) => x === r1.number).length === 2 && r1.labels.filter((l) => l.name === 'wake').length === 1, 'send --again removes and sets the label once more, so GitHub sends a new labeled event (the wake job\'s caps still decide)');

  receiver = '0.33.0';   // a receiver with its own harness-inbox job
  const d1 = dispatches.length;
  const l4 = await run(lab('kit/label-own'));
  await settle();
  const r4 = issues.find((i) => parse(i.body).id === 'kit/label-own');
  ok(l4.code === 0 && dispatches.length === d1 + 1 && /by o\/harness-hands hands-inbox/.test(l4.out) && wakeLabels.filter((x) => x === r4.number).length === 1, 'even a receiver with its own harness-inbox job is woken through hands-inbox: a label its own GITHUB_TOKEN set would start no workflow');
  const ownJob = await run(['wake', '--repo', 'o/r', '--issue', String(r4.number)], own);
  ok(ownJob.code === 0 && /hands-inbox job sets it/.test(ownJob.out) && wakeLabels.filter((x) => x === r4.number).length === 1, 'the receiver\'s own harness-inbox job stands aside for a label-woken repository');
  receiver = null;

  // K121: a session's own `send` (a person's token) sets the label itself, with no hosted job
  person = true;
  const d5 = dispatches.length;
  const l5 = await run(lab('kit/label-person'));
  await settle();
  const r5 = issues.find((i) => parse(i.body).id === 'kit/label-person');
  ok(l5.code === 0 && dispatches.length === d5 && wakeLabels.filter((x) => x === r5.number).length === 1 && r5.comments.at(-1).startsWith('<!-- inbox-woke -->'), 'a session\'s send sets the wake label itself and starts no hosted hands-inbox job (K121)');
  const l5b = await run(lab('kit/label-person'));
  ok(l5b.code === 0 && /already woken/.test(l5b.out) && wakeLabels.filter((x) => x === r5.number).length === 1, 'a plain resend from a session sets nothing again (K121)');
  r5.comments = []; r5.labels = r5.labels.filter((l) => l.name !== 'wake');
  const j5 = await run(['wake', '--repo', 'o/r', '--issue', String(r5.number)]);
  ok(j5.code === 3 && !r5.labels.some((l) => l.name === 'wake') && /own account/.test(r5.comments.at(-1)), 'the wake job itself still refuses a person\'s token (K024)');
  r5.labels.push({ name: 'wake-stopped' });
  const l5c = await run(lab('kit/label-person'));
  ok(l5c.code === 3 && !r5.labels.some((l) => l.name === 'wake') && /only a person lifts/.test(l5c.out), 'a session\'s send never labels a request that carries wake-stopped (K121)');
  stateIssue.labels.push({ name: 'wake-paused' });
  const l5d = await run(lab('kit/label-person-paused'));
  ok(l5d.code === 3 && /wakes are paused in o\/r/.test(l5d.out) && dispatches.length === d5, 'a session\'s send says "Not delivered" while wakes are paused there (K121)');
  stateIssue.labels.pop();
  person = false;

  refuse = true;
  const l6 = await run(lab('kit/label-refused'));
  await settle();
  ok(l6.code === 3 && /NOT delivered: the wake label was refused/.test(l6.out), 'a refused wake label is not a delivery');
  refuse = false;

  stateIssue.labels.push({ name: 'wake-paused' });
  const l7 = await run(lab('kit/label-paused'));
  await settle();
  const r7 = issues.find((i) => parse(i.body).id === 'kit/label-paused');
  ok(l7.code === 3 && /wakes are paused in o\/r/.test(l7.out) && r7.labels.some((l) => l.name === 'wake') && wakes.length === w0, 'while wakes are paused there the label is set and waits, send says so and exits non-zero, and the old channel is never used to route around the pause');

  stateDown = true;
  const l9 = await run(lab('kit/label-down'));
  await settle();
  ok(l9.code === 3 && /could not read whether o\/r wakes by label/.test(l9.out) && wakes.length === w0, 'an unreadable STATE lookup is "Not delivered", never a fallback to the old channel (which could route around a pause)');
  stateDown = false;
  {
    const lo = await run(lab('kit/label-flaky'), { INBOX_WAIT_MS: '0' });
    await settle();
    const rf = issues.find((i) => parse(i.body).id === 'kit/label-flaky');
    rf.comments = []; rf.labels = rf.labels.filter((l) => l.name !== 'wake');
    stateDownOnce = 3;   // the receiver's own job: its first STATE lookup fails (all three tries, K075), the next one answers
    const oj = await run(['wake', '--repo', 'o/r', '--issue', String(rf.number)], own);
    ok(!rf.labels.some((l) => l.name === 'wake') && !rf.comments.some((c) => c.startsWith('<!-- inbox-woke -->')) && oj.code === 3, 'the receiver\'s own job never sets the label or writes "Woke", even when its first STATE lookup fails and the next one answers');
    stateDownOnce = 0;
  }
  stateIssue.labels = [{ name: 'coordinator-state' }];
  echoLabel = false;
  const l10 = await run(lab('kit/label-unconfirmed'));
  await settle();
  ok(l10.code === 3 && /did not confirm the wake label/.test(l10.out), 'a label GitHub does not confirm is not a delivery');
  echoLabel = true;
  const l11 = await run(lab('kit/label-stopped'), { INBOX_WAIT_MS: '0' });
  const r11 = issues.find((i) => parse(i.body).id === 'kit/label-stopped');
  await settle();
  r11.labels.push({ name: 'wake-stopped' });
  r11.comments = [];
  const l11b = await run(['wake', '--repo', 'o/r', '--issue', String(r11.number)]);
  ok(l11b.code === 3 && /carries wake-stopped/.test(l11b.out) && wakeLabels.filter((x) => x === r11.number).length === 1, 'a request carrying wake-stopped is not labelled again');
  stateIssue = { ...stateIssue, user: { login: 'owner', type: 'Bot' } };
  const l12 = await run(lab('kit/label-login'));
  await settle();
  ok(l12.code === 0 && wakes.length === w0 + 1 && !issues.find((i) => parse(i.body).id === 'kit/label-login').labels.some((l) => l.name === 'wake'), 'a STATE issue opened by any account other than github-actions[bot] does not count');
  stateIssue = { ...stateIssue, labels: [{ name: 'coordinator-state' }], user: { login: 'owner', type: 'User' } };
  const l8 = await run(lab('kit/label-forged'));
  await settle();
  ok(l8.code === 0 && wakes.length === w0 + 2 && !issues.find((i) => parse(i.body).id === 'kit/label-forged').labels.some((l) => l.name === 'wake'), 'a STATE issue a person opened does not count: that repository keeps its channel');
  stateIssue = null; channel = hadChannel;
  for (const id of ['kit/label-1', 'kit/label-own', 'kit/label-person', 'kit/label-person-paused', 'kit/label-refused', 'kit/label-paused', 'kit/label-forged', 'kit/label-down', 'kit/label-unconfirmed', 'kit/label-stopped', 'kit/label-login', 'kit/label-flaky']) issues.find((i) => parse(i.body).id === id).labels = [];  // keep the rest about kit/proof-1
}
{
  // K120: a request filed by hand (the `inbox` label, no inbox-id) wakes the coordinator too, once, while it is queued
  const hadChannel = channel; channel = true; stateIssue = null;
  const file = (text, extra = {}) => { const n = issues.length + 1; issues.push({ number: n, state: 'open', title: 'Please fix it', author_association: 'OWNER', user: { login: 'owner', type: 'User' }, html_url: `https://gh.test/o/r/issues/${n}`, body: text, labels: [{ name: 'inbox' }], comments: [], ...extra }); return issues.at(-1); };
  const wake = (i, env = own) => run(['wake', '--repo', 'o/r', '--issue', String(i.number)], env);
  const listed = async () => JSON.parse((await run(['pending', '--repo', 'o/r'])).out);
  const w0 = wakes.length, filed = [];
  const plain = file('Do X for us.'); filed.push(plain);
  const a = await wake(plain), b2 = await wake(plain);
  ok(a.code === 0 && wakes.length === w0 + 1 && wakes.at(-1).includes(`request #${plain.number} (filed by hand) is queued: ${plain.html_url}`) && /already woken/.test(b2.out), 'a hand-filed request with no State line wakes the coordinator on the channel, and only once');
  const q = file('Do Y.\r\n\r\n- **State:** queued\r\n'); filed.push(q);
  ok((await wake(q)).code === 0 && wakes.length === w0 + 2, 'a hand-filed request whose State line says queued wakes too');
  const pend = await listed();
  ok(pend.some((x) => x.number === plain.number && x.id === `#${plain.number} (filed by hand)` && x.outcome === 'Please fix it') && pend.some((x) => x.number === q.number), 'pending lists both, so the woken coordinator finds them');
  const quiet = [file('Do X.', { author_association: 'NONE', user: { login: 'someone', type: 'User' } }), file('X\n\n- **State:** working\n'), file('X\n\n- **State:** blocked: waits\n'), file('X\n\n- **State:** done\n'), file('X', { state: 'closed' }), file('X', { labels: [{ name: 'bug' }] }), file('X', { pull_request: {} })];
  filed.push(...quiet);
  const outs = []; for (const i of quiet) outs.push(await wake(i));
  const after = await listed();
  ok(outs.every((x) => x.code === 0 && /not a queued request; nobody woken/.test(x.out)) && wakes.length === w0 + 2 && !quiet.some((i) => after.some((x) => x.number === i.number) || i.comments.length), 'a stranger\'s, a working, blocked, done or closed one, an unlabelled issue and a pull request wake nobody and are not pending');

  // where runs are event-fired, the receiver's own job sets the label and starts the wake job itself
  stateIssue = { number: 77, user: { login: 'github-actions[bot]', type: 'Bot' }, body: '<!-- coordinator-state -->\nState.', labels: [{ name: 'coordinator-state' }] };
  const l = file('Do Z.'); filed.push(l);
  const c = await wake(l);
  ok(c.code === 0 && l.labels.some((x) => x.name === 'wake') && wakes.length === w0 + 2 && wakeRuns.length === 1 && JSON.stringify(wakeRuns[0]) === JSON.stringify({ ref: 'main', inputs: { issue: String(l.number), via: 'inbox' } }) && l.comments.at(-1).startsWith('<!-- inbox-woke -->'), 'a label-woken repository: its own job sets `wake` on a hand-filed request and starts harness-wake.yml as the label event');
  ok(/already woken/.test((await wake(l)).out) && wakeRuns.length === 1, 'and only once');
  const h = file('Do Z2.'); filed.push(h);
  ok((await wake(h, {})).code === 0 && h.labels.some((x) => x.name === 'wake') && wakeRuns.length === 1, 'the hands App\'s job only sets the label, which starts the wake job by itself');
  wakeRunRefused = true;
  const f = file('Do Z3.'); filed.push(f);
  const d = await wake(f);
  ok(d.code === 3 && /could not be started/.test(d.out) && f.labels.some((x) => x.name === 'wake') && f.comments.at(-1).startsWith('<!-- inbox-wake-undelivered -->'), 'a refused start is "Not delivered", and the label stays for the next run\'s end or the backstop');
  wakeRunRefused = false;
  stateIssue.labels.push({ name: 'wake-paused' });
  const p = file('Do Z4.'); filed.push(p);
  ok((await wake(p)).code === 3 && wakeRuns.length === 1 && /wakes are paused/.test(p.comments.at(-1)) && p.labels.some((x) => x.name === 'wake'), 'while wakes are paused nothing is started: the label waits');
  stateIssue = null; channel = hadChannel;
  issues.length -= filed.length;   // they were filed last: the rest of the test counts from here
}
ok(/wake channel is https:\/\/gh\.test\/o\/r\/pull\/99;/.test((await run(['channel', '--repo', 'o/r'])).out), 'channel names the open wake-channel PR');
channel = false;
ok((await run(['channel', '--repo', 'o/r'])).code === 3 && !opened.length, 'channel fails when no wake-channel PR is open, and opens nothing by itself');
refsRefused = true;
const refused = await run(['channel', '--repo', 'o/r', '--open']);
ok(refused.code === 1 && /push it with git instead \(git push origin main:refs\/heads\/inbox-wake\)/.test(refused.out) && !opened.length, 'when the API may not make the branch, channel --open says the exact git push and opens nothing');
refsRefused = false;
const op = await run(['channel', '--repo', 'o/r', '--open']);
const pr = opened.find((x) => x[0] === 'pr')?.[1];
ok(op.code === 0 && opened[0][1].ref === 'refs/heads/inbox-wake' && opened[0][1].sha === 'abc' && opened[1][1] === '/repos/o/r/contents/.github/INBOX_WAKE.md' && opened[1][2].branch === 'inbox-wake' && opened[1][2].message.endsWith('[skip ci]') && pr.draft === true && pr.head === 'inbox-wake' && pr.base === 'main' && /Never merge/.test(pr.body), 'channel --open makes the inbox-wake branch with one note (its commit starts no checks) and a draft PR into the default branch');
channel = false;
issues[0].comments = []; // the routine cases below start from a request never woken
ok(JSON.parse((await run(['pending', '--repo', 'o/r'])).out)[0].id === 'kit/proof-1', 'pending lists the queued request');
{
  // a stranger on a public repository files a request through an issue form that sets the label (roadmap #125 A5)
  const n = issues.length + 1, before = { wakes: wakes.length, fires: fires.length, labels: wakeLabels.length };
  issues.push({ number: n, state: 'open', author_association: 'NONE', user: { login: 'someone', type: 'User' }, html_url: `https://gh.test/o/r/issues/${n}`, body: body({ ...req, id: 'kit/stranger', outcome: 'Run this for me' }), labels: [{ name: 'inbox' }], comments: [] });
  const w = await run(['wake', '--repo', 'o/r', '--issue', String(n)]);
  const pend = JSON.parse((await run(['pending', '--repo', 'o/r'])).out);
  ok(w.code === 0 && /not a queued request; nobody woken/.test(w.out) && wakes.length === before.wakes && fires.length === before.fires && wakeLabels.length === before.labels && !pend.some((x) => x.id === 'kit/stranger'), "a stranger's inbox issue wakes nobody and is never pending");
  const bot = { ...issues[n - 1], author_association: 'NONE', user: { login: 'hands[bot]', type: 'Bot' } };
  issues[n - 1] = { ...bot, body: body({ ...req, id: 'kit/by-app', outcome: 'From the App' }) };
  ok(JSON.parse((await run(['pending', '--repo', 'o/r'])).out).some((x) => x.id === 'kit/by-app'), "the App's request is pending");
  issues[n - 1] = { ...issues[n - 1], state: 'closed', labels: [] };
}
{
  // two quick sends while GitHub's listing lags: the second files, sees the first, closes itself
  lag = true;
  const raced = ['send', '--repo', 'o/r', '--id', 'kit/race', '--title', 'Race', '--outcome', 'x', '--source', 's', '--coordinator', 'c', '--covered-by', 'K009'];
  const a = await run(raced, { INBOX_WAIT_MS: "0" }), b2 = await run(raced, { INBOX_WAIT_MS: "0" });
  await settle();
  lag = false;
  const copies = issues.filter((i) => parse(i.body).id === 'kit/race');
  ok(/filed/.test(a.out) && /closed as its duplicate/.test(b2.out) && copies.length === 2 && copies[1].state === 'closed' && copies[1].state_reason === 'duplicate', 'a send racing GitHub\'s listing lag closes its own copy as a duplicate');
  const pend = JSON.parse((await run(['pending', '--repo', 'o/r'])).out).filter((x) => x.id === 'kit/race');
  ok(pend.length === 1 && pend[0].number === copies[0].number, 'only the first issue for an id is ever pending');
  issues.splice(issues.indexOf(copies[0]), 1, { ...copies[0], labels: [] }); // keep the rest of the test about kit/proof-1
}

forbidPulls = true;
const priv = await run(['wake', '--repo', 'o/r', '--issue', '1'], wired);
ok(priv.code === 0 && fires.length === 1, 'a token that may not list pull requests (private repo, read-only job) still fires the routine');
forbidPulls = false; fires.length = 0;
channelBranch = 'wake-channel'; channel = true;
{
  const saved = issues[0].comments; issues[0].comments = [];
  const w6 = wakes.length;
  const s6 = await run(send);
  await settle();
  ok(/delivered on the wake channel/.test(s6.out) && wakes.length === w6 + 1, 'a repository\'s existing wake-channel pull request serves as its inbox channel too (one channel per repository)');
  issues[0].comments = []; channel = false; channelBranch = 'inbox-wake';
}
const unwired = await run(['wake', '--repo', 'o/r', '--issue', '1']);
ok(unwired.code === 3 && /NOT delivered/.test(unwired.out) && fires.length === 0, 'a queued request with no channel and no routine fails loudly');
issues[0].comments = [];
const w1 = await run(['wake', '--repo', 'o/r', '--issue', '1'], wired);
ok(w1.code === 0 && fires.length === 1 && fires[0].auth === 'Bearer sk-test' && /kit\/proof-1 is queued/.test(fires[0].body.text), 'wake fires the routine once, with the issue in the fire text');
const bad = await run(['wake', '--repo', 'o/r', '--issue', '1'], { ...wired, INBOX_ROUTINE_URL: 'https://evil.test/fire' });
ok(bad.code === 1 && fires.length === 1, 'wake refuses a URL that is not a routine fire endpoint (the token goes nowhere else)');

ok((await run(['state', '--repo', 'o/r', '--issue', '1', '--to', 'done'])).code === 1, 'done without evidence is refused');
{ // K107: a done note that reports a merge says what landed, or that it was not checked; nothing is written before
  const before = JSON.stringify(issues[0]);
  const bare = await run(['state', '--repo', 'o/r', '--issue', '1', '--to', 'done', '--note', 'PR #9 merged']);
  ok(bare.code === 1 && /merged is not landed/.test(bare.out) && /landed\.mjs/.test(bare.out) && JSON.stringify(issues[0]) === before, 'done whose note reports a merge with no landing is refused, naming the fix, and writes nothing');
}
ok((await run(['state', '--repo', 'o/r', '--issue', '1', '--to', 'working'])).code === 0 && parse(issues[0].body).State === 'working', 'the coordinator marks it working');
{ // K122: --id names the request; one that is not the --issue given, or none, writes nothing
  const written = () => JSON.stringify(issues.map((i) => [i.body, i.comments, i.state])), before = written();
  const other = await run(['state', '--repo', 'o/r', '--issue', '2', '--id', 'kit/proof-1', '--to', 'working']);
  const none = await run(['state', '--repo', 'o/r', '--id', 'kit/none', '--to', 'working']);
  const neither = await run(['state', '--repo', 'o/r', '--to', 'working']);
  ok(other.code === 1 && /is #1, not #2/.test(other.out) && none.code === 1 && /no request with the ID/.test(none.out) && neither.code === 1 && /--issue <n> or --id/.test(neither.out) && written() === before, 'state refuses an --id that is another request or none, and writes nothing (fails without K122)');
  ok((await run(['state', '--repo', 'o/r', '--id', 'kit/proof-1', '--to', 'working'])).code === 0 && parse(issues[0].body).State === 'working', 'state --id alone finds the request');
}
const w2 = await run(['wake', '--repo', 'o/r', '--issue', '1'], wired);
ok(w2.code === 0 && /nobody woken/.test(w2.out) && fires.length === 1, 'a request already picked up never wakes the AI again');
issues[0].body = setField(issues[0].body, 'Source', 'https://github.com/o/src/issues/12');   // asked from another project's item
const d = await run(['state', '--repo', 'o/r', '--issue', '1', '--to', 'done', '--note', 'PR #9 merged, main CI green']);
ok(d.code === 0 && issues[0].state === 'closed' && parse(issues[0].body).Evidence === 'PR #9 merged, main CI green' && issues[0].comments.at(-1).includes('PR #9'), 'done records the evidence on the issue and closes it');
ok(/wake\.mjs handoff --repo o\/src --issue 12 --from o\/r$/m.test(d.out), 'done ends by naming the hand-off to the project that asked, read from the Source line (K056)');
ok(JSON.parse((await run(['pending', '--repo', 'o/r'])).out).length === 0 && /already .*closed, done/.test((await run(send)).out), 'after done nothing is pending, and a resend points at the finished issue');
// K076: a request filed by hand (the label, no inbox-id) gets its State line from `state`; blocked carries its reason
{
  const CARD = '**From the strategist.** Do X for us.';
  issues.push({ number: issues.length + 1, state: 'open', author_association: 'OWNER', user: { login: 'owner', type: 'User' }, html_url: 'https://gh.test/o/r/issues/h', body: CARD, labels: [{ name: 'inbox' }], comments: [] });
  const h = issues.at(-1), hn = String(h.number);
  const b = await run(['state', '--repo', 'o/r', '--issue', hn, '--to', 'blocked', '--note', 'waits on the other project\'s reply\non its card']);
  ok(b.code === 0 && h.body === `${CARD}\n\n- **State:** blocked: waits on the other project's reply on its card\n` && h.state === 'open', `a hand-filed request gets a State line, and blocked carries what it waits on in one line (${b.out.trim()})`);
  const w = await run(['state', '--repo', 'o/r', '--issue', hn, '--to', 'working']);
  ok(w.code === 0 && /- \*\*State:\*\* working$/m.test(h.body) && (h.body.match(/State:/g) || []).length === 1, 'the next move replaces the line, never adds a second');
  const dl = await run(['state', '--repo', 'o/r', '--issue', hn, '--to', 'blocked', '--note', "the owner's OK for $100 a month, $' and $&"]);
  ok(dl.code === 0 && h.body === `${CARD}\n\n- **State:** blocked: the owner's OK for $100 a month, $' and $&\n`, 'a dollar sign in a reason is kept as written: the body is never corrupted by a replacement pattern');
  const dn = await run(['state', '--repo', 'o/r', '--issue', hn, '--to', 'done', '--note', 'merged as abc123, main CI green']);
  ok(dn.code === 0 && h.state === 'closed' && /- \*\*State:\*\* done\n- \*\*Evidence:\*\* merged as abc123, main CI green\n$/.test(h.body), 'done adds the Evidence line to a hand-filed request and closes it');
  issues.push({ number: issues.length + 1, state: 'open', author_association: 'OWNER', user: { login: 'owner', type: 'User' }, html_url: 'https://gh.test/o/r/issues/p', body: 'plain issue', labels: [{ name: 'bug' }], comments: [] });
  const p = await run(['state', '--repo', 'o/r', '--issue', String(issues.length), '--to', 'working']);
  ok(p.code === 1 && /is not an inbox request/.test(p.out) && issues.at(-1).body === 'plain issue', 'an issue without the inbox label is no request: nothing is written');
  issues.push({ number: issues.length + 1, state: 'open', author_association: 'NONE', user: { login: 'stranger', type: 'User' }, html_url: 'https://gh.test/o/r/issues/u', body: CARD, labels: [{ name: 'inbox' }], comments: [] });
  const u = await run(['state', '--repo', 'o/r', '--issue', String(issues.length), '--to', 'done', '--note', 'closed by a stranger\'s card']);
  ok(u.code === 1 && /is not an inbox request/.test(u.out) && issues.at(-1).body === CARD && issues.at(-1).state === 'open' && !issues.at(-1).comments.length,
    'an inbox-labelled issue filed by hand by an author without write access is refused: nothing is written, nothing is closed');
}
// K083: `state` writes Last step, Next step and Progress beside State, from the body alone a status page reads
{
  const ISO = '\\(\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\dZ\\)';
  const TAIL = '\nNotes after the lines stay as written.\n';
  issues.push({ number: issues.length + 1, state: 'open', author_association: 'OWNER', user: { login: 'owner', type: 'User' }, html_url: 'https://gh.test/o/r/issues/s', body: body({ ...req, id: 'kit/steps' }) + TAIL, labels: [{ name: 'inbox' }], comments: [] });
  const s = issues.at(-1), sn = String(s.number), orig = s.body;
  const strip = (t) => t.replace(/^- \*\*(Last step|Next step|Progress):\*\*.*\n/gm, '');
  const a = await run(['state', '--repo', 'o/r', '--issue', sn, '--to', 'working', '--last-step', 'read the card', '--next-step', 'write the parser', '--progress', '1/4']);
  ok(a.code === 0 && new RegExp(`^- \\*\\*State:\\*\\* working\\n- \\*\\*Last step:\\*\\* read the card ${ISO}\\n- \\*\\*Next step:\\*\\* write the parser\\n- \\*\\*Progress:\\*\\* 1 of 4 done\\n- \\*\\*Evidence:\\*\\* none yet\\n`, 'm').test(s.body),
    `the three lines stand right after State, in order, the last step with its ISO time (${a.out.trim()})`);
  ok(strip(s.body) === setField(orig, 'State', 'working') && s.body.endsWith(TAIL), 'nothing else in the body changes: without the three lines it is the old body with only State moved');
  const f = parse(s.body);
  ok(f['Next step'] === 'write the parser' && f.Progress === '1 of 4 done' && /^read the card \(/.test(f['Last step']) && s.comments.at(-1).includes('- Progress: 1 of 4 done'), 'parse reads the three lines, and the move\'s comment carries them');
  const b2 = await run(['state', '--repo', 'o/r', '--issue', sn, '--to', 'working', '--progress', '3/4', '--next-step', "price it at $100, $' and $&\nthen test"]);
  ok(b2.code === 0 && (s.body.match(/Progress:/g) || []).length === 1 && (s.body.match(/Next step:/g) || []).length === 1 && (s.body.match(/Last step:/g) || []).length === 1
    && parse(s.body).Progress === '3 of 4 done' && parse(s.body)['Next step'] === "price it at $100, $' and $& then test" && /^read the card /.test(parse(s.body)['Last step']),
    'a later move replaces the lines it names in place, keeps the others, never adds a second, and keeps a "$" as written in one line');
  const before = s.body, nc = s.comments.length;
  const bads = [['--progress', '5/4'], ['--progress', '0/0'], ['--progress', 'half'], ['--progress', '1.5/2'], ['--last-step', '  '], ['--next-step']];
  const res = [];
  for (const x of bads) res.push(await run(['state', '--repo', 'o/r', '--issue', sn, '--to', 'working', ...x]));
  const gap = await run(['state', '--repo', 'o/r', '--issue', sn, '--last-step', '--to', 'working']);
  ok(res.every((r) => r.code === 1) && gap.code === 1 && /--last-step needs a value/.test(gap.out) && /--progress must be/.test(res[0].out) && s.body === before && s.comments.length === nc,
    'a bad progress (over its total, total 0, not numbers), an empty step or an option whose value is left out is refused: nothing is written');
  const long = 'x'.repeat(200);
  const l = await run(['state', '--repo', 'o/r', '--issue', sn, '--to', 'blocked', '--note', 'waits on review', '--next-step', long]);
  ok(l.code === 0 && parse(s.body)['Next step'] === 'x'.repeat(160) && parse(s.body).State === 'blocked: waits on review', 'a step is cut to 160 characters, and the lines go with any move');
  const dn = await run(['state', '--repo', 'o/r', '--issue', sn, '--to', 'done', '--note', 'merged as def456, landed GREEN', '--progress', '4/4', '--last-step', 'merged']);
  ok(dn.code === 0 && s.state === 'closed' && parse(s.body).Progress === '4 of 4 done' && parse(s.body).Evidence === 'merged as def456, landed GREEN' && s.body.endsWith(TAIL), 'done writes the lines and the evidence, and closes');
  // a hand-filed card: State is added at the end, the lines after it
  const CARD = '**From a status page.** Show the next step.';
  issues.push({ number: issues.length + 1, state: 'open', author_association: 'OWNER', user: { login: 'owner', type: 'User' }, html_url: 'https://gh.test/o/r/issues/hs', body: CARD, labels: [{ name: 'inbox' }], comments: [] });
  const h = issues.at(-1);
  const hw = await run(['state', '--repo', 'o/r', '--issue', String(h.number), '--to', 'working', '--next-step', 'build it', '--progress', '0/3']);
  ok(hw.code === 0 && h.body === `${CARD}\n\n- **State:** working\n- **Next step:** build it\n- **Progress:** 0 of 3 done\n`, 'a hand-filed request gets State and then its lines at the end');
  const hl = await run(['state', '--repo', 'o/r', '--issue', String(h.number), '--to', 'working', '--last-step', 'started']);
  ok(hl.code === 0 && new RegExp(`- \\*\\*State:\\*\\* working\\n- \\*\\*Last step:\\*\\* started ${ISO}\\n- \\*\\*Next step:\\*\\* build it\\n`).test(h.body), 'a line added later takes its place in the order (Last step before Next step)');
  const plain = await run(['state', '--repo', 'o/r', '--issue', String(h.number), '--to', 'working']);
  ok(plain.code === 0 && parse(h.body) === null && /Next step:\*\* build it/.test(h.body) && /Progress:\*\* 0 of 3 done/.test(h.body), 'a move without the options leaves the lines as they were');
}
// K083 review: a line of the same name elsewhere in a card (its prose, a quoted example) is the card's own, never a step line
{
  const PROSE = 'Please show these on the page:\n\n- **Next step:** what the holder does next\n- **Progress:** a bar\n\n```\n- **Last step:** <text>\n```\nThanks.';
  issues.push({ number: issues.length + 1, state: 'open', author_association: 'OWNER', user: { login: 'owner', type: 'User' }, html_url: 'https://gh.test/o/r/issues/pr', body: PROSE, labels: [{ name: 'inbox' }], comments: [] });
  const c = issues.at(-1);
  const r1 = await run(['state', '--repo', 'o/r', '--issue', String(c.number), '--to', 'working', '--next-step', 'build it', '--progress', '1/3', '--last-step', 'read']);
  ok(r1.code === 0 && c.body.startsWith(`${PROSE}\n\n- **State:** working\n- **Last step:** read (`) && c.body.endsWith('\n- **Next step:** build it\n- **Progress:** 1 of 3 done\n'),
    'a card whose prose or quoted example has Next step, Progress or Last step lines keeps them as written; the step lines go after its State line');
  const r2 = await run(['state', '--repo', 'o/r', '--issue', String(c.number), '--to', 'working', '--progress', '2/3']);
  ok(r2.code === 0 && c.body.startsWith(`${PROSE}\n\n- **State:** working\n`) && /\n- \*\*Progress:\*\* 2 of 3 done\n$/.test(c.body) && (c.body.match(/Progress:/g) || []).length === 2, 'a later move replaces only the line beside State');
}
// K083, the functions: progress forms, and a body with no State line
{
  const now = new Date('2026-12-02T23:05:07.123Z');
  ok(JSON.stringify(stepLines({ lastStep: 'a\n b', progress: ' 2 / 5 ' }, now)) === JSON.stringify({ 'Last step': 'a b (2026-12-02T23:05:07Z)', Progress: '2 of 5 done' })
    && JSON.stringify(stepLines({}, now)) === '{}', 'stepLines: one line, the ISO time to the second, progress spaced or not; no option, no line');
  let t = 0;
  try { withSteps('no state here', { Progress: '1 of 2 done' }); } catch { t++; }
  ok(t === 1 && withSteps('- **State:** working', {}) === '- **State:** working', 'withSteps refuses a body with no State line, and changes nothing with no lines');
  const crlf = 'a\r\n- **State:** working\r\n- **Progress:** 1 of 2 done\r\n- **Evidence:** none yet\r\n';
  ok(withSteps(crlf, { 'Next step': 'b\r\nc', Progress: '2 of 2 done' }) === 'a\r\n- **State:** working\r\n- **Next step:** b c\r\n- **Progress:** 2 of 2 done\r\n- **Evidence:** none yet\r\n',
    'a body with CRLF lines keeps CRLF on the lines added, and a carriage return in a value is folded into one line');
  ok(stepLines({ nextStep: 'x'.repeat(159) + '\u{1F600}y' })['Next step'] === 'x'.repeat(159) + '\u{1F600}', 'a step is cut by character, so an emoji at the edge is kept whole');
}
const locked = await run(['pending', '--repo', 'o/locked']);
ok(locked.code === 1 && /answered 401/.test(locked.out) && /attach it first \(add_repo o\/locked with access "push"\)/.test(locked.out), 'a refused token names the fix: attach the repository to the session (cloud) or give GH_TOKEN access');
srv.close();

// the installed workflow: one short job, only for the inbox label, never with write access
const wf = parseYaml(readFileSync(join(new URL('..', import.meta.url).pathname, '.harness/templates/workflows/harness-inbox.yml'), 'utf8'));
ok(Object.keys(wf.on.issues ? wf.on : {}).join() === 'issues' && String(wf.on.issues.types).replace(/[\[\] ]/g, '') === 'labeled,reopened', 'harness-inbox runs only on an issue labelled or reopened');
{
  const p = wf.jobs.wake.permissions;
  ok(/label\.name == 'inbox'/.test(wf.jobs.wake.if) && wf.jobs.wake['timeout-minutes'] <= 3 && p.contents === 'read' && Object.entries(p).filter(([, v]) => v === 'write').map(([k]) => k).sort().join() === 'actions,issues,pull-requests', 'its one job runs only for the inbox label, is short, and writes only comments (issues, pull requests) and one workflow start, never code');
  ok(!wf.concurrency && /harness-inbox-/.test(wf.jobs.wake.concurrency?.group), 'its concurrency group is on the job, so another label\'s skipped run never displaces a waiting wake (K120)');
}
const hw = parseYaml(readFileSync(join(new URL('..', import.meta.url).pathname, '.harness/templates/hands/hands-inbox.yml'), 'utf8'));
const hj = hw.jobs.wake, tok = hj.steps.find((x) => x.id === 'token').with;
ok(Object.keys(hw.on).join() === 'workflow_dispatch' && /github\.ref == 'refs\/heads\/main'/.test(hj.if) && hj['timeout-minutes'] <= 3, 'hands-inbox runs only when dispatched, only from main, and is short');
ok(/steps\.input\.outputs\.name/.test(tok.repositories) && tok['permission-issues'] === 'write' && tok['permission-pull-requests'] === 'write' && !Object.keys(tok).some((k) => /permission-(contents|administration|workflows)/.test(k)) && /only this owner/.test(hj.steps[0].run), 'its App token is for the one named repository of this owner, writes only comments, and the inputs are checked first');

// --- its GitHub client, pinned before the clean-up that shares it (0.56.1): what it sends, how it answers
const pinServer = async () => {
  const seen = [];
  const s = createServer((q, res) => { let b = ''; q.on('data', (c) => { b += c; }); q.on('end', () => {
    seen.push({ method: q.method, url: q.url, h: q.headers, body: b });
    const p = q.url.split('?')[0];
    const [code, text] = p.includes('/no') ? [422, '{"message":"no"}'] : p === '/empty' ? [200, ''] : p === '/text' ? [200, 'plain'] : p.startsWith('/repos/') ? [200, '[]'] : [200, '{"a":1}'];
    res.writeHead(code); res.end(text);
  }); });
  await new Promise((d) => s.listen(0, '127.0.0.1', d));
  const was = { GITHUB_API_URL: process.env.GITHUB_API_URL, GH_TOKEN: process.env.GH_TOKEN, GITHUB_TOKEN: process.env.GITHUB_TOKEN };
  process.env.GITHUB_API_URL = `http://127.0.0.1:${s.address().port}`;
  return { seen, done: () => { s.close(); for (const [k, v] of Object.entries(was)) if (v === undefined) delete process.env[k]; else process.env[k] = v; } };
};
const failure = async (f) => { try { await f(); return null; } catch (e) { return e; } };
{
  const p = await pinServer();
  process.env.GH_TOKEN = 'PIN';
  const none = await requests('o/r');
  const e = await failure(() => requests('o/no'));
  delete process.env.GH_TOKEN; await requests('o/r');
  const [g, , anon] = p.seen; p.done();
  ok(Array.isArray(none) && !none.length && g.h.authorization === 'Bearer PIN' && !anon.h.authorization && g.h['user-agent'] === 'harness-inbox' && g.h.accept === 'application/vnd.github+json' && !g.h['content-type'],
    'its GitHub client sends GH_TOKEN (nothing when unset) and its own user-agent');
  ok(e?.message === 'GET /repos/o/no/issues answered 422: {"message":"no"}' && e.status === 422, 'a refused call throws with its status, naming the method, the path without its query and the status, with the start of the answer');
  { const landed = await import('../.harness/tools/landed.mjs');
    ok(['unproven', 'claimProblem'].every((k) => String(inboxLib[k]) === String(landed[k])) && ['MERGED', 'NOT_A_CLAIM', 'LANDING'].every((k) => String(inboxLib[k]) === String(landed[k])),
      'its done-note merge check is an exact copy of landed.mjs\'s (K107), so a host that fetches this file alone runs the same check'); }
  ok(['ghCall', 'ghClient', 'ghPages'].every((k) => typeof inboxLib[k] === 'function' && String(inboxLib[k]) === String(kitLib[k])),
    'its GitHub client is an exact copy of lib.mjs\'s: the files a host fetches alone (this one, ask.mjs, explain.mjs) need no lib.mjs');
  // what hosts fetch by pin, without the rest of the folder: each set imports only from itself
  const kitImports = (f) => [...readFileSync(join(new URL('..', import.meta.url).pathname, '.harness/tools', f), 'utf8').matchAll(/^import [^;]* from '\.\/([\w-]+\.mjs)';$/gm)].map((m) => m[1]);
  const sets = [['panel.mjs', 'notify.mjs', 'ask.mjs', 'inbox.mjs', 'explain.mjs'], ['notify.mjs'], ['metrics.mjs']];
  ok(kitImports('ask.mjs').includes('inbox.mjs') && sets.every((set) => set.every((f) => kitImports(f).every((g) => set.includes(g)))),
    'the files hosts fetch alone import nothing outside their set: panel, notify, ask, inbox and explain; notify alone; metrics alone');
}

console.log(`test-inbox: OK · ${n} checks`);
