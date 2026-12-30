#!/usr/bin/env node
// test-owner-pulls — every owner pull-in logged with its cause and fix (C19, K113), offline against a stand-in GitHub API.
//
//   node tools/test-owner-pulls.mjs        exit 0 = every case held

import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { problems, comment, fixedComment, parse, counts, issueBody, parseFix, parseTarget, clean, OWN, AVOIDABLE, CAUSES, MAX, BODY_MARK, TARGET_PER_WEEK } from '../.harness/tools/owner-pulls.mjs';

let n = 0;
const ok = (cond, what) => { n++; if (!cond) { console.log(`test-owner-pulls: FAIL ${n}. ${what}`); process.exit(1); } console.log(`test-owner-pulls: ok ${n}. ${what}`); };

// --- the text, offline -------------------------------------------------------------------------------
const e = { cause: 'decision', why: 'asked which runner label to use', fix: 'rule https://example.test/pr/1', by: 'Some thread' };
ok(problems(e).length === 0, 'a full entry has no problems');
ok(problems({ ...e, cause: 'whim' }).some((p) => /--cause is one of/.test(p)) && problems({ ...e, why: ' ' }).some((p) => /--why/.test(p)), 'the cause is one of the list and the why is required');
ok(problems({ ...e, fix: '' }).some((p) => /--fix is/.test(p)) && problems({ ...e, fix: 'rule' }).length && problems({ ...e, fix: 'rule not-a-link' }).length && problems({ ...e, fix: 'wish https://x.test/1' }).length, 'a fix is a known kind and an https link');
ok(problems({ ...e, fix: 'none' }).some((p) => /only for his own causes/.test(p)), 'no fix is refused for a cause agents could have kept from him');
for (const c of AVOIDABLE) ok(problems({ ...e, cause: c, fix: 'none' }).length === 1, `"${c}" needs a fix or the card that owes it`);
for (const c of OWN) ok(problems({ ...e, cause: c, fix: 'none' }).length === 0, `"${c}" is his own: none is allowed`);
ok(problems({ ...e, fix: 'owed https://example.test/issues/9' }).length === 0, 'a fix owed by a named card is allowed for any cause');
ok(problems({ ...e, at: '2999-01-01' }).length === 1, 'a future date is refused: it would sit in no window');
ok(problems({ ...e, at: '2026-13-40' }).length === 1 && problems({ ...e, at: '20 Dec' }).length === 1 && problems({ ...e, at: '2026-12-19' }).length === 0, '--at is a real date');
ok(problems({ ...e, why: `paste ghp_${'a'.repeat(36)}` }).some((p) => /secret/.test(p)), 'a secret-shaped value is refused');
ok(CAUSES.length === OWN.length + AVOIDABLE.length && OWN.includes('money') && AVOIDABLE.includes('design') && !OWN.includes('design'), 'money is his own cause; a design pick put to him is avoidable (K117)');
const c1 = comment(e, { version: '0.99.0', today: '2026-12-20' });
ok(c1.startsWith('<!-- owner-pull -->') && c1.includes('· 2026-12-20 · cause `decision` · from Some thread · kit 0.99.0') && c1.includes('- **Fix:** rule https://example.test/pr/1'), 'the comment carries the marker, the date, the cause, the thread, the version and the fix');
ok(comment({ ...e, at: '2026-12-18' }, { today: '2026-12-20' }).includes('· 2026-12-18 ·'), '--at dates an entry logged late');
ok(clean('x'.repeat(MAX + 50)).length === MAX && clean('a\n\n b') === 'a b', 'a field is one line, at most MAX characters');
ok(!comment({ ...e, why: 'see https://claude.ai/code/session_1' }).includes('claude.ai'), 'a claude.ai link is scrubbed (O09)');
ok(parseFix('Owed https://x.test/1').kind === 'owed' && parseFix('NONE').kind === 'none' && parseFix('test http://x.test') === null, 'fix parsing: case aside, https only');

const mk = (on, cause, fix, id) => ({ id, body: comment({ ...e, cause, fix, at: on }), created_at: `${on}T10:00:00Z`, html_url: `https://example.test/o/r/issues/1#issuecomment-${id}` });
const cs = [
  mk('2026-12-01', 'decision', 'rule https://x.test/1', 1),              // two windows back
  mk('2026-12-10', 'money', 'none', 2),                                  // the week before
  mk('2026-12-14', 'confirm', 'owed https://x.test/card/5', 3),          // first day of this week
  mk('2026-12-18', 'decision', 'owed https://x.test/card/6', 4),
  mk('2026-12-20', 'decision', 'test https://x.test/pr/7', 5),
  mk('2026-12-20', 'sign-in', 'none', 6),
  { id: 7, body: 'an ordinary comment', created_at: '2026-12-20T11:00:00Z' },
  { id: 8, body: '<!-- owner-pull -->\n**Owner pull-in** · 2026-12-20 · cause `whim`\n- **Fix:** none', created_at: '2026-12-20T11:00:00Z' },
  { id: 9, body: fixedComment('https://example.test/o/r/issues/1#issuecomment-4', 'skill https://x.test/pr/8'), created_at: '2026-12-20T12:00:00Z' },
];
const items = parse(cs);
ok(items.length === 6, 'only well-formed entries are read: an ordinary comment and an unknown cause are not');
ok(items.find((i) => i.id === '4').fix.kind === 'skill' && items.find((i) => i.id === '4').fix.was === 'https://x.test/card/6', 'a later fixed record replaces the owed fix of the entry it names');
const now = Date.parse('2026-12-20T15:00:00Z');
const c = counts(items, { now });
ok(c.week === 4 && c.prev === 1, 'the week is the last 7 whole days, today included; the week before is counted apart');
ok(c.avoidable === 3 && c.causes.decision === 2 && c.top[0].cause === 'decision' && c.top[0].n === 2, 'avoidable pull-ins and the top cause');
ok(c.fixes.made === 2 && c.fixes.owed === 1 && c.fixes.none === 1 && c.owed_open === 1, 'fixes made, owed and none; owed counted over all time');
const body = issueBody(items, now);
ok(body.includes('<!-- owner-pulls-count: week=4 prev=1 owed=1 -->') && body.includes(`target about ${TARGET_PER_WEEK}`) && body.includes('Top causes: decision 2'), 'the body carries the count line, the target and the top causes');
ok(body.indexOf('2026-12-20') < body.indexOf('2026-12-01'), 'the newest entries come first');
ok(parseTarget('o/r#12').issue === 12 && parseTarget('o/r').issue === null && parseTarget('nope') === null, 'a target is owner/name with an optional issue');

// --- the command, against a stand-in GitHub ------------------------------------------------------------
const issues = new Map();
const repos = { 'o/private': { private: true }, 'o/public': { private: false }, 'o/quiet': { private: true } };
// the command reads the real clock, so these dates move with it (fixed dates failed a week after they were written)
const ago = (days) => new Date(Date.now() - days * 86400000).toISOString();
const repoComments = { 'o/quiet': [{ body: 'WAITING FOR YOU — paste the block', created_at: ago(1) }, { body: 'not waiting for you here', created_at: ago(1) }, { body: '**WAITING FOR YOU** old', created_at: ago(30) }] };
let down = false;
let next = 1, cid = 100;
const server = createServer((req, res) => {
  let data = '';
  req.on('data', (d) => { data += d; });
  req.on('end', () => {
    const send = (s, j) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(j)); };
    if (down) return send(503, { message: 'down' });
    const u = new URL(req.url, 'http://x');
    const body = data ? JSON.parse(data) : null;
    const page = Number(u.searchParams.get('page') || 1);
    let m;
    if ((m = u.pathname.match(/^\/repos\/([\w.-]+\/[\w.-]+)$/))) return repos[m[1]] ? send(200, repos[m[1]]) : send(404, { message: 'Not Found' });
    if ((m = u.pathname.match(/^\/repos\/([\w.-]+\/[\w.-]+)\/issues\/comments$/))) {
      if (!repos[m[1]]) return send(404, { message: 'Not Found' });
      const since = u.searchParams.get('since') || '';
      const all = [...(repoComments[m[1]] || []), ...[...issues.entries()].filter(([k]) => k.startsWith(`${m[1]}#`)).flatMap(([, i]) => i.comments)];
      return send(200, page === 1 ? all.filter((x) => x.created_at >= since) : []);
    }
    if ((m = u.pathname.match(/^\/repos\/([\w.-]+\/[\w.-]+)\/issues$/))) {
      if (req.method === 'POST') { const i = { number: next++, body: body.body, title: body.title, labels: body.labels.map((name) => ({ name })), state: 'open', comments: [] }; issues.set(`${m[1]}#${i.number}`, i); return send(201, i); }
      const list = [...issues.entries()].filter(([k, i]) => k.startsWith(`${m[1]}#`) && i.labels.some((l) => l.name === u.searchParams.get('labels'))).map(([, i]) => i);
      return send(200, page === 1 ? list : []);
    }
    if ((m = u.pathname.match(/^\/repos\/([\w.-]+\/[\w.-]+)\/issues\/(\d+)\/comments$/))) {
      const i = issues.get(`${m[1]}#${m[2]}`);
      if (!i) return send(404, { message: 'Not Found' });
      if (req.method === 'POST') { const id = cid++; const x = { id, body: body.body, created_at: new Date().toISOString(), html_url: `https://example.test/${m[1]}/issues/${m[2]}#issuecomment-${id}` }; i.comments.push(x); return send(201, x); }
      return send(200, page === 1 ? i.comments : []);
    }
    if ((m = u.pathname.match(/^\/repos\/([\w.-]+\/[\w.-]+)\/issues\/(\d+)$/))) {
      const i = issues.get(`${m[1]}#${m[2]}`);
      if (!i) return send(404, { message: 'Not Found' });
      if (req.method === 'PATCH') Object.assign(i, body);
      return send(200, i);
    }
    send(404, { message: `no route ${req.method} ${u.pathname}` });
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const api = `http://127.0.0.1:${server.address().port}`;
const tool = new URL('../.harness/tools/owner-pulls.mjs', import.meta.url).pathname;
const cwd = mkdtempSync(join(tmpdir(), 'owner-pulls-'));
mkdirSync(join(cwd, '.harness'));
writeFileSync(join(cwd, '.harness/VERSION'), '9.9.9\n');
const run = (args, { dir = cwd } = {}) => new Promise((done) => execFile('node', [tool, ...args], { cwd: dir, env: { ...process.env, GITHUB_API_URL: api, GH_TOKEN: 't', HARNESS_GH_RETRY_MS: '0' } }, (err, out) => done({ code: err ? err.code : 0, out })));
const fields = ['--cause', 'decision', '--why', 'asked which label', '--fix', 'owed https://example.test/card/1', '--by', 'T'];

let x = await run(['log', ...fields, '--to', 'o/private']);
const first = issues.get('o/private#1');
ok(x.code === 0 && /logged https:/.test(x.out) && first && first.title === 'Owner pull-ins (log)' && first.labels[0].name === 'owner-pulls' && first.comments.length === 1, 'the first entry opens the log once, labelled owner-pulls, and logs on it');
ok(first.body.includes('<!-- owner-pulls-count: week=1 prev=0 owed=1 -->') && first.comments[0].body.includes('kit 9.9.9'), 'the body is rebuilt after logging; the entry names the kit version');
x = await run(['log', '--cause', 'money', '--why', 'buy the server', '--fix', 'none', '--to', 'o/private']);
ok(x.code === 0 && issues.size === 1 && first.comments.length === 2 && first.body.includes('week=2'), 'a second entry finds the same log: no second issue');
writeFileSync(join(cwd, '.harness/profile.json'), JSON.stringify({ owner_pulls: 'o/private#1' }));
x = await run(['log', ...fields]);
ok(x.code === 0 && first.comments.length === 3, "with no --to, the profile's owner_pulls names the log");
x = await run(['log', ...fields, '--dry']);
ok(x.code === 0 && /dry run/.test(x.out) && /<!-- owner-pull -->/.test(x.out) && first.comments.length === 3, '--dry prints the entry and posts nothing');
x = await run(['log', '--cause', 'confirm', '--why', 'is it live?', '--fix', 'none', '--to', 'o/private']);
ok(x.code === 2 && /only for his own causes/.test(x.out) && first.comments.length === 3, 'an avoidable cause with no fix is refused before anything is posted');
x = await run(['log', ...fields, '--to', 'o/public']);
ok(x.code === 1 && /NOT LOGGED: o\/public is public/.test(x.out) && /Found: line instead/.test(x.out) && ![...issues.keys()].some((k) => k.startsWith('o/public')), 'a public repository is refused, nothing posted, the entry printed for the closing note');
x = await run(['log', ...fields.slice(0, 3), `ghp_${'b'.repeat(36)}`, '--fix', 'none', '--to', 'o/private']);
ok(x.code === 1 && /secret/.test(x.out) && first.comments.length === 3, 'a secret-shaped value is refused before anything is posted');
down = true;
x = await run(['log', ...fields, '--to', 'o/private']);
down = false;
ok(x.code === 3 && /NOT LOGGED/.test(x.out) && /owner pull-in \d{4}-\d\d-\d\d · cause decision · asked which label/.test(x.out), 'GitHub down: exit 3 and the entry printed, so the session carries on with it in its note');
x = await run(['fixed', '--entry', first.comments[0].html_url, '--fix', 'rule https://example.test/pr/2', '--to', 'o/private#1']);
ok(x.code === 0 && first.body.includes('owed=1') && first.body.includes('rule https://example.test/pr/2'), 'fixed turns one owed entry into a made fix in the rebuilt body');
x = await run(['fixed', '--entry', first.comments[0].html_url, '--fix', 'owed https://example.test/c/3', '--to', 'o/private#1']);
ok(x.code === 2, 'fixed needs a made fix, not another owed one');
issues.set('o/private#8', { number: 8, body: `${BODY_MARK}\nold`, labels: [{ name: 'owner-pulls' }], state: 'closed', comments: [] });
x = await run(['log', ...fields, '--to', 'o/private#8']);
ok(x.code === 1 && issues.get('o/private#8').comments.length === 0, 'a closed log is never written: count would not find it');
issues.set('o/private#9', { number: 9, body: 'a state note', labels: [], comments: [] });
x = await run(['log', ...fields, '--to', 'o/private#9']);
ok(x.code === 1 && issues.get('o/private#9').comments.length === 0 && issues.get('o/private#9').body === 'a state note', 'a named issue that is not a log is never written');

x = await run(['count', '--repo', 'o/private', '--repo', 'o/quiet', '--repo', 'o/missing', '--json', '--now', new Date().toISOString()]);
const j = JSON.parse(x.out);
const [p, q, mi] = j.repos;
ok(x.code === 0 && j.v === 1 && j.days === 7 && j.target_per_week === TARGET_PER_WEEK, 'count --json: version, window and target');
ok(p.log === true && p.week === 3 && p.avoidable === 2 && p.causes.decision === 2 && p.causes.money === 1 && p.owed_open === 1 && p.fixes.made === 1 && p.fixes.none === 1, 'count reads the log: this week, by cause, fixes made and owed');
ok(q.log === false && q.week === undefined && q.waiting_seen === 1, 'a repository with no log says so (never zero); its WAITING FOR YOU comments in the window are counted');
ok(mi.error && mi.week === undefined, 'a repository that cannot be read carries its error, never a number');
x = await run(['count', '--repo', 'o/private', '--repo', 'o/quiet']);
ok(/\| o\/private \| 3 \| 0 \| 2 \|/.test(x.out) && /\| o\/quiet \| no log \|/.test(x.out), 'count prints one table row per repository');
x = await run(['count', '--repo', 'o/missing']);
ok(x.code === 3 && /\| o\/missing \| \? \|/.test(x.out), 'nothing readable: "?" and exit 3');
x = await run(['count']);
ok(x.code === 2, 'count without a repository is a usage error');

// --- the profile key is in the schema -----------------------------------------------------------------
const { validateSchema } = await import('../.harness/tools/lib.mjs');
const schema = JSON.parse(readFileSync(new URL('../.harness/profile.schema.json', import.meta.url), 'utf8'));
const example = JSON.parse(readFileSync(new URL('../examples/profile.example.json', import.meta.url), 'utf8'));
ok(validateSchema(schema, { ...example, owner_pulls: 'o/r#1' }).length === 0 && validateSchema(schema, { ...example, owner_pulls: 'o/r' }).length > 0, "a profile naming its log as owner_pulls (owner/name#N) is valid; another shape is not");

// --- one file: a status host pins it alone by its SHA-256 (0.99.1) ------------------------------------
const src = readFileSync(new URL('../.harness/tools/owner-pulls.mjs', import.meta.url), 'utf8');
ok([...src.matchAll(/^import .* from '([^']+)';$/gm)].every((m) => m[1].startsWith('node:')), 'owner-pulls.mjs imports nothing but Node: a host that fetches the one pinned file can run it');
ok(!comment({ ...e, why: 'done _Generated by [Claude Code](https://claude.ai/code)_' }).includes('Generated'), 'a Generated-by line is dropped from a field (O09)');

// --- the docs say it ---------------------------------------------------------------------------------
const core = readFileSync(new URL('../.harness/core.md', import.meta.url), 'utf8');
ok(/C19 Prevention\.[\s\S]*?pulls the owner in[\s\S]*?owner-pulls\.mjs/.test(core.split('C26')[0]), 'core C19 tells every session to log each pull-in with owner-pulls.mjs');
const doc = readFileSync(new URL('../.harness/owner-pulls.md', import.meta.url), 'utf8');
ok(/K113/.test(doc) && /owner-pulls-count/.test(doc) && OWN.every((c) => doc.includes(`\`${c}\``)) && AVOIDABLE.every((c) => doc.includes(`\`${c}\``)), 'owner-pulls.md names the decision, the count line and every cause');

server.close();
console.log(`test-owner-pulls: all ${n} cases held`);
