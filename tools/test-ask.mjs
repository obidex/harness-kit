#!/usr/bin/env node
// test-ask — questions for the owner on a card, answered from the control panel (K026), offline
// against a stand-in GitHub API.
//
//   node tools/test-ask.mjs        exit 0 = every case held

import { createServer } from 'node:http';
import { execFile, spawn } from 'node:child_process';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { question, askBody, answerBody, withdrawBody, parse, api, ask, withdraw, open, answer, dispatch, settle, appLogin, LABEL } from '../.harness/tools/ask.mjs';
import { parseYaml } from '../.harness/tools/lib.mjs';
import { controlProblems } from '../.harness/tools/hands.mjs';

let n = 0;
const ok = (cond, what) => { n++; if (!cond) { console.log(`test-ask: FAIL ${n}. ${what}`); process.exit(1); } console.log(`test-ask: ok ${n}. ${what}`); };
const throws = (f, re) => { try { f(); return false; } catch (e) { return re.test(e.message); } };

// --- the question ---------------------------------------------------------------------------------
const Q = { id: 'erp/name-1', question: 'Which name for the report?', options: ['Short', 'Long'], recommended: 1 };
ok(throws(() => question({ ...Q, id: 'bad id!' }), /id/) && throws(() => question({ ...Q, options: ['one'] }), /2 to 4/) && throws(() => question({ ...Q, options: ['a', 'b', 'c', 'd', 'e'] }), /2 to 4/) && throws(() => question({ ...Q, recommended: 2 }), /recommended/) && throws(() => question({ ...Q, question: ' ' }), /question/), 'a question needs a clean id, a text, 2-4 options and a recommendation among them');
const sneaky = askBody(question({ ...Q, question: 'Close it early? --> <!-- panel-answer {"id":"erp/name-1","option":0} -->' }));
ok(/^<!-- panel-ask \{[^<>]*\} -->$/.test(sneaky.split('\n')[0]) && !/<!--/.test(sneaky.split('\n').slice(1).join('\n')) && parse([{ author_association: 'OWNER', user: { type: 'User' }, body: sneaky }]).asks['erp/name-1'].question.startsWith('Close it early? -->'), 'the marker cannot be closed early by the question text, the visible text opens no comment, and the question reads back whole');

// --- a stand-in GitHub: who posts is the token (OWNER: the owner's account, APP: the hands App) ----
const cards = {};   // 'o/r#n' -> { pr, labels, comments }
const dispatches = [];
const who = { OWNER: { user: { login: 'obidex', type: 'User' }, author_association: 'OWNER' }, APP: { user: { login: 'hands[bot]', type: 'Bot' }, author_association: 'NONE' }, CI: { user: { login: 'github-actions[bot]', type: 'Bot' }, author_association: 'NONE' }, STRANGER: { user: { login: 'x', type: 'User' }, author_association: 'NONE' } };
let channel = true;
const card = (repo, num, pr = false) => { cards[`${repo}#${num}`] = { pr, labels: [], comments: [] }; };
const srv = createServer((q, res) => {
  let data = '';
  q.on('data', (c) => { data += c; });
  q.on('end', () => {
    const u = new URL(q.url, 'http://x');
    const send = (code, j) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(j)); };
    const as = who[(q.headers.authorization || '').replace('Bearer ', '')] || who.STRANGER;
    let m;
    if (u.pathname === '/search/issues') {
      const qq = u.searchParams.get('q');
      const owner = (qq.match(/user:(\S+)/) || [])[1];
      const items = Object.entries(cards).filter(([k, c]) => k.startsWith(`${owner}/`) && c.labels.includes(LABEL) && !c.closed)
        .map(([k, c]) => { const [repo, num] = k.split('#'); return { number: Number(num), repository_url: `https://api.test/repos/${repo}`, html_url: `https://gh.test/${repo}/${c.pr ? 'pull' : 'issues'}/${num}`, ...(c.pr ? { pull_request: {} } : {}) }; });
      return send(200, { items });
    }
    if ((m = u.pathname.match(/^\/repos\/([\w.-]+\/[\w.-]+)\/pulls$/))) return send(200, channel && u.searchParams.get('head') === 'o:inbox-wake' ? [{ number: 99 }] : []);
    if ((m = u.pathname.match(/^\/repos\/([\w.-]+\/[\w.-]+)\/issues\/(\d+)(\/\w+)?(\/[\w-]+)?$/))) {
      const [, repo, num, sub, rest] = m;
      if (repo === 'o/r' && num === '99' && sub === '/comments' && q.method === 'POST') { card('o/r', 99, true); }
      const c = cards[`${repo}#${num}`];
      if (!c) return send(404, { message: 'Not Found' });
      if (!sub) return send(200, { number: Number(num), html_url: `https://gh.test/${repo}/${c.pr ? 'pull' : 'issues'}/${num}`, ...(c.pr ? { pull_request: {} } : {}) });
      if (sub === '/comments' && q.method === 'GET') { const p = Number(u.searchParams.get('page') || 1); return send(200, c.comments.slice((p - 1) * 100, p * 100)); }
      if (sub === '/comments' && q.method === 'POST') { const x = { id: c.comments.length + 1, body: JSON.parse(data).body, html_url: `https://gh.test/${repo}/issues/${num}#c${c.comments.length + 1}`, ...as }; c.comments.push(x); return send(201, x); }
      if (sub === '/labels' && q.method === 'POST') { for (const l of JSON.parse(data).labels) if (!c.labels.includes(l)) c.labels.push(l); return send(200, []); }
      if (sub === '/labels' && q.method === 'DELETE') { if (!c.labels.includes(rest.slice(1))) return send(404, {}); c.labels = c.labels.filter((l) => l !== rest.slice(1)); return send(200, []); }
    }
    if (u.pathname === '/repos/o/harness-hands/actions/workflows/hands-answer.yml/dispatches' && q.method === 'POST') { dispatches.push(JSON.parse(data)); res.writeHead(204); return res.end(); }
    send(404, { message: 'Not Found' });
  });
});
await new Promise((ok2) => srv.listen(0, '127.0.0.1', ok2));
process.env.GITHUB_API_URL = `http://127.0.0.1:${srv.address().port}`;
process.env.ASK_APP_LOGIN = 'hands[bot]';
const APPL = 'hands[bot]';
const as = (token) => { process.env.GH_TOKEN = token; };
const run = (args, token = 'OWNER') => new Promise((done) => execFile('node', [join(new URL('..', import.meta.url).pathname, '.harness/tools/ask.mjs'), ...args], { env: { ...process.env, GH_TOKEN: token } }, (e, out, err) => done({ code: e ? e.code : 0, out: String(out), err: String(err) })));

// --- asking ---------------------------------------------------------------------------------------
card('o/r', 5); card('o/r', 7, true); card('o/r', 8);
as('OWNER');
const r1 = await ask(api, { repo: 'o/r', issue: 5, ...Q });
const r2 = await ask(api, { repo: 'o/r', issue: 5, ...Q });
ok(r1.status === 'asked' && r2.status === 'already asked' && cards['o/r#5'].comments.length === 1 && cards['o/r#5'].labels.includes(LABEL), 'a question goes on the card once, as one marked comment, and the card is labelled');
const cli = await run(['ask', '--repo', 'o/r', '--issue', '7', '--id', 'kit/pick', '--question', 'Ship it this way?', '--option', 'Yes', '--option', 'No', '--option', 'Later']);
ok(cli.code === 0 && /"asked"/.test(cli.out) && /\*\*B\.\*\* No/.test(cards['o/r#7'].comments[0].body) && /\(recommended\)/.test(cards['o/r#7'].comments[0].body.split('\n').find((l) => /\*\*A\.\*\*/.test(l))), 'the command line asks too, the first option recommended unless told');
as('STRANGER'); await api('POST', '/repos/o/r/issues/8/comments', { body: askBody(question({ ...Q, id: 'x/stranger' })) }); cards['o/r#8'].labels.push(LABEL);
as('OWNER');

// --- the host's view --------------------------------------------------------------------------------
let asks = await open(api, { owner: 'o', app: APPL });
ok(asks.length === 2 && asks.find((a) => a.id === 'erp/name-1')?.issue === 5 && asks.find((a) => a.id === 'kit/pick')?.pr === true && asks.every((a) => a.answer === null), 'the host sees every open question with its card; a pull request is marked as one');
ok(!asks.some((a) => a.id === 'x/stranger'), 'a question a stranger put on a card is never shown');

// --- the answer (as the hands job, with the App's token) -------------------------------------------
await dispatch(api, 'o/harness-hands', { repo: 'o/r', issue: 5, id: 'erp/name-1', option: 1, by: 'telegram:111', at: '2026-10-09T23:40:00Z' });
const d = dispatches.at(-1);
ok(d.ref === 'main' && d.inputs.repo === 'o/r' && d.inputs.issue === '5' && d.inputs.option === '1' && d.inputs.by === 'telegram:111' && Object.values(d.inputs).every((v) => typeof v === 'string'), 'the host starts hands-answer on main with what was pressed, every input a string');
const viaOwner = await run(['answer', '--repo', 'o/r', '--issue', '5', '--id', 'erp/name-1', '--option', '0', '--by', 'telegram:111', '--at', '2026-10-09T23:39:00Z'], 'OWNER');
ok(parse(cards['o/r#5'].comments, APPL).answers['erp/name-1'] === undefined, 'an answer posted by the owner\'s own account is not an answer (only an App\'s is)');
// only the hands App's own comment, with the marker as its first line, is an answer
as('CI'); await api('POST', '/repos/o/r/issues/5/comments', { body: answerBody(question(Q), { option: 0, by: 'telegram:1', at: '2026-10-09T23:39:30Z' }) });
as('APP'); await api('POST', '/repos/o/r/issues/5/comments', { body: `lint output:\n${answerBody(question(Q), { option: 0, by: 'telegram:1', at: '2026-10-09T23:39:40Z' })}` });
as('OWNER');
ok(parse(cards['o/r#5'].comments, APPL).answers['erp/name-1'] === undefined && parse(cards['o/r#5'].comments, 'github-actions[bot]').answers['erp/name-1'] && parse(cards['o/r#5'].comments).answers['erp/name-1'] === undefined, 'another bot\'s comment is never an answer, nor the App\'s with the marker below its first line, nor any without the App\'s login');
const noApp = await run(['open', '--owner', 'o'], 'OWNER');
ok(await new Promise((done) => execFile('node', [join(new URL('..', import.meta.url).pathname, '.harness/tools/ask.mjs'), 'open', '--owner', 'o'], { env: { ...process.env, GH_TOKEN: 'OWNER', ASK_APP_LOGIN: '' } }, (e, out, err) => done(e?.code === 1 && /ASK_APP_LOGIN/.test(String(err))))) && noApp.code === 0, 'open and answer refuse to run without the App\'s login');
const before = cards['o/r#5'].comments.length;
const a1 = await run(['answer', '--repo', 'o/r', '--issue', '5', '--id', 'erp/name-1', '--option', '1', '--by', 'telegram:111', '--at', '2026-10-09T23:40:00Z'], 'APP');
const posted = cards['o/r#5'].comments.at(-1);
ok(a1.code === 0 && viaOwner.code === 0 && cards['o/r#5'].comments.length === before + 1 && posted.user.type === 'Bot' && /\*\*B\.\*\* Long/.test(posted.body) && /telegram account 111 at 2026-10-09 23:40 UTC/.test(posted.body), 'the answer goes on the card as the App, with the option, the channel account and the time');
ok(/#99/.test(a1.out) && /The owner answered "Which name for the report\?" on https:\/\/gh\.test\/o\/r\/issues\/5: B\. Long/.test(cards['o/r#99'].comments.at(-1).body), 'an answer on an issue wakes the repository\'s coordinator on its wake channel');
const a2 = await run(['answer', '--repo', 'o/r', '--issue', '5', '--id', 'erp/name-1', '--option', '0', '--by', 'telegram:111', '--at', '2026-10-09T23:41:00Z'], 'APP');
ok(/already answered/.test(a2.out) && cards['o/r#5'].comments.length === before + 1 && parse(cards['o/r#5'].comments, APPL).answers['erp/name-1'].option === 1, 'the first answer counts; a later one writes nothing');
const wakes = cards['o/r#99'].comments.length;
const a3 = await run(['answer', '--repo', 'o/r', '--issue', '7', '--id', 'kit/pick', '--option', '2', '--by', 'telegram:111', '--at', '2026-10-09T23:42:00Z'], 'APP');
ok(/the pull request itself/.test(a3.out) && cards['o/r#99'].comments.length === wakes && /\*\*C\.\*\* Later/.test(cards['o/r#7'].comments.at(-1).body), 'an answer on a pull request wakes the session watching it directly: no wake-channel comment');
const bad = await Promise.all([
  run(['answer', '--repo', 'o/r', '--issue', '8', '--id', 'x/stranger', '--option', '0', '--by', 'telegram:111', '--at', '2026-10-09T23:43:00Z'], 'APP'),
  run(['answer', '--repo', 'o/r', '--issue', '5', '--id', 'erp/none', '--option', '0', '--by', 'telegram:111', '--at', '2026-10-09T23:43:00Z'], 'APP'),
  run(['answer', '--repo', 'o/r', '--issue', '7', '--id', 'kit/pick', '--option', '3', '--by', 'telegram:111', '--at', '2026-10-09T23:43:00Z'], 'APP'),
  run(['answer', '--repo', 'o/r', '--issue', '7', '--id', 'kit/pick', '--option', '0', '--by', 'rm -rf', '--at', '2026-10-09T23:43:00Z'], 'APP'),
]);
ok(bad.every((b) => b.code === 1) && /no question "x\/stranger"/.test(bad[0].err) && /no question/.test(bad[1].err) && /option 3/.test(bad[2].err) && /--by/.test(bad[3].err), 'an answer to a stranger\'s or a missing question, an option out of range or a bad presser is refused and writes nothing');
channel = false; card('o/r', 9); await ask(api, { repo: 'o/r', issue: 9, ...Q, id: 'erp/lonely' });
const a4 = await run(['answer', '--repo', 'o/r', '--issue', '9', '--id', 'erp/lonely', '--option', '0', '--by', 'telegram:111', '--at', '2026-10-09T23:44:00Z'], 'APP');
ok(a4.code === 0 && /"woke":null/.test(a4.out), 'with no wake channel the answer is still written, and the result says nobody was woken');

// --- settling the card --------------------------------------------------------------------------------
await ask(api, { repo: 'o/r', issue: 5, ...Q, id: 'erp/second' });
ok(!(await settle(api, { repo: 'o/r', issue: 5, app: APPL })) && cards['o/r#5'].labels.includes(LABEL), 'a card with a question still unanswered keeps its label');
await run(['answer', '--repo', 'o/r', '--issue', '5', '--id', 'erp/second', '--option', '0', '--by', 'telegram:111', '--at', '2026-10-09T23:45:00Z'], 'APP');
ok(await settle(api, { repo: 'o/r', issue: 5, app: APPL }) && !cards['o/r#5'].labels.includes(LABEL) && (await settle(api, { repo: 'o/r', issue: 5, app: APPL })), 'once every question is answered the label comes off (twice is harmless)');
asks = await open(api, { owner: 'o', app: APPL });
ok(!asks.some((a) => a.issue === 5) && asks.find((a) => a.id === 'kit/pick')?.answer?.option === 2, 'a settled card drops out of the host\'s view; an answered one still labelled shows its answer');

// --- withdrawing a question ------------------------------------------------------------------------------
card('o/r', 10);
await ask(api, { repo: 'o/r', issue: 10, ...Q, id: 'erp/old' });
await ask(api, { repo: 'o/r', issue: 10, ...Q, id: 'erp/keep' });
as('STRANGER'); await api('POST', '/repos/o/r/issues/10/comments', { body: withdrawBody({ id: 'erp/keep', question: 'x' }) }); as('OWNER');
ok(!parse(cards['o/r#10'].comments).withdrawn['erp/keep'], 'a withdrawal written by a stranger is not one');
const w1 = await withdraw(api, { repo: 'o/r', issue: 10, id: 'erp/old' });
const wc = cards['o/r#10'].comments.length;
const w2 = await withdraw(api, { repo: 'o/r', issue: 10, id: 'erp/old' });
ok(w1.status === 'withdrawn' && w2.status === 'already withdrawn' && cards['o/r#10'].comments.length === wc && /^<!-- panel-withdraw \{[^<>]*\} -->$/.test(cards['o/r#10'].comments.at(-1).body.split('\n')[0]) && parse(cards['o/r#10'].comments).withdrawn['erp/old'] && cards['o/r#10'].labels.includes(LABEL), 'withdraw writes one marked comment (twice is harmless); the card keeps its label while another question waits');
asks = await open(api, { owner: 'o', app: APPL });
ok(!asks.some((a) => a.id === 'erp/old') && asks.some((a) => a.id === 'erp/keep'), 'the host no longer shows a withdrawn question, and still shows the others');
channel = true; const wakesBefore = (cards['o/r#99']?.comments.length) ?? 0;
const late = await run(['answer', '--repo', 'o/r', '--issue', '10', '--id', 'erp/old', '--option', '0', '--by', 'telegram:111', '--at', '2026-10-10T18:30:00Z'], 'APP');
ok(late.code === 0 && /"withdrawn"/.test(late.out) && cards['o/r#10'].comments.length === wc && (cards['o/r#99']?.comments.length ?? 0) === wakesBefore && !parse(cards['o/r#10'].comments, APPL).answers['erp/old'], 'a late press on a withdrawn question writes no answer and wakes nobody');
const cliW = await run(['withdraw', '--repo', 'o/r', '--issue', '10', '--id', 'erp/keep']);
ok(cliW.code === 0 && /"withdrawn"/.test(cliW.out) && !cards['o/r#10'].labels.includes(LABEL), 'the command line withdraws too, and a card with nothing left to answer loses its label');
ok((await run(['withdraw', '--repo', 'o/r', '--issue', '10', '--id', 'erp/none'])).code === 1, 'withdrawing a question that is not on the card is refused');
srv.close();

// --- the control workflow --------------------------------------------------------------------------
const text = readFileSync(join(new URL('..', import.meta.url).pathname, '.harness/templates/hands/hands-answer.yml'), 'utf8');
const wf = parseYaml(text), job = wf.jobs.answer, tok = job.steps.find((x) => x.id === 'token').with;
ok(/inputs\.id/.test(wf.concurrency.group) && String(wf.concurrency['cancel-in-progress']) === 'false' && /app-slug/.test(job.steps.at(-1).env.ASK_APP_LOGIN), 'one run per question (a run per card would cancel a waiting answer), and the job names its App as the only answerer');
ok(Object.keys(wf.on).join() === 'workflow_dispatch' && /github\.ref == 'refs\/heads\/main'/.test(job.if) && job['timeout-minutes'] <= 3 && job.environment === 'hands' && !controlProblems({ 'hands-answer.yml': text }).length, 'hands-answer runs only when dispatched, only from main, and is short');
ok(/steps\.input\.outputs\.name/.test(tok.repositories) && tok['permission-issues'] === 'write' && tok['permission-pull-requests'] === 'write' && !Object.keys(tok).some((k) => /permission-(contents|administration|workflows|actions)/.test(k)) && /only this owner/.test(job.steps[0].run), 'its App token is for the one named repository of this owner and writes only comments; the inputs are checked first');
ok(!/\$\{\{\s*inputs\./.test(job.steps.at(-1).run) && /--by "\$BY"/.test(job.steps.at(-1).run), 'the pressed values reach the tool only through the environment, never pasted into the script');

// --- behind a session's proxy (K122): the command starts itself again with Node's own switch on
{
  const seen = [];
  const proxy = createServer((q, res) => { seen.push(q.url); res.writeHead(200); res.end('[]'); }).on('connect', (q, s) => { seen.push(`CONNECT ${q.url}`); s.end('HTTP/1.1 403 Forbidden\r\n\r\n'); });
  await new Promise((d) => proxy.listen(0, '127.0.0.1', d));
  const at = `http://127.0.0.1:${proxy.address().port}`;
  const file = new URL('../.harness/tools/ask.mjs', import.meta.url).pathname;
  const go = (env) => new Promise((d) => { const c = spawn(process.execPath, [file, 'withdraw', '--repo', 'o/r', '--issue', '1', '--id', 'x'], { env: { PATH: process.env.PATH, GH_TOKEN: 't', HARNESS_GH_RETRY_MS: '0', HARNESS_GH_CACHE: 'off', GITHUB_API_URL: 'https://api.invalid', HTTPS_PROXY: at, ...env } }); let out = ''; c.stdout.on('data', (x) => { out += x; }); c.stderr.on('data', (x) => { out += x; }); c.on('close', (code) => d({ code, out })); });
  const through = await go({}); const n1 = seen.length;
  const off = await go({ GITHUB_ACTIONS: 'true' });
  proxy.close();
  ok(through.code === 1 && n1 > 0 && seen.every((u) => /api\.invalid/.test(u)), 'with HTTPS_PROXY set its calls go through the proxy, and the exit code comes back (fails without K122)');
  ok(off.code === 1 && seen.length === n1, 'in Actions it starts nothing again');
}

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
  const got = [await api('GET', '/x'), await api('POST', '/x', { a: 1 }), await api('GET', '/empty'), await api('GET', '/text')];
  const e = await failure(() => api('GET', '/no?page=2'));
  delete process.env.GH_TOKEN; await api('GET', '/x');
  const [g, post, , , , anon] = p.seen; p.done();
  ok(got[0].a === 1 && got[1].a === 1 && got[2] === null && got[3] === 'plain', 'its GitHub client answers the parsed JSON, null for an empty answer and the text when it is not JSON');
  ok(g.h.authorization === 'Bearer PIN' && !anon.h.authorization && g.h['user-agent'] === 'harness-ask' && g.h.accept === 'application/vnd.github+json' && g.h['x-github-api-version'] === '2022-11-28' && !g.h['content-type'] && post.h['content-type'] === 'application/json' && JSON.parse(post.body).a === 1, 'it sends GH_TOKEN (nothing when unset), its own user-agent, and a JSON body only with data');
  ok(e?.message === 'GET /no answered 422: {"message":"no"}' && e.status === 422, 'a refused call throws with its status, naming the method, the path without its query and the status, with the start of the answer');
}

console.log(`test-ask: OK · ${n} checks`);
