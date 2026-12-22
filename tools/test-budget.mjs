#!/usr/bin/env node
// test-budget — the usage guard and GitHub's hourly limit (K118), offline: the guard's decision, its alert, and
// lib.mjs's ghCall against a local server (an ETag answered 304, the secondary limit waited out, a used-up hour
// not tried again), and wake.mjs's day-long comment window.
//
//   node tools/test-budget.mjs        exit 0 = every case held

import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, writeFileSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { guard, exitOf, line, alertAct, alertHead } from '../.harness/tools/budget.mjs';
import { ghCall } from '../.harness/tools/lib.mjs';
import { sinceDay, inWindow } from '../.harness/tools/wake.mjs';

let n = 0;
const ok = (cond, what) => { n++; if (!cond) { console.log(`test-budget: FAIL ${n}. ${what}`); process.exit(1); } console.log(`test-budget: ok ${n}. ${what}`); };
const NOW = Date.parse('2026-12-22T18:40:00Z');
const core = (remaining, limit = 15000) => ({ remaining, limit, reset: NOW / 1000 + 1200 });
const feed = (over = {}) => ({ written_at: '2026-12-22T18:00:00Z', allowances: [{ id: 'vercel-builds', level: 'ok', used: 7, limit: 100 }], details: { runners: [{ name: 'a', online: true }, { name: 'b', online: true }] }, ...over });

// --- the guard's decision --------------------------------------------------------------------------------
ok(guard({ core: core(9000), feed: feed(), now: NOW }).level === 'OK', 'a budget with room and a quiet feed: OK');
ok(guard({ core: core(3000), now: NOW }).level === 'LOW', 'under 25% of the hour left: LOW');
ok(guard({ core: core(5000), need: 2000, now: NOW }).level === 'LOW', 'what the work needs is taken off first: 5,000 less 2,000 is under 25%: LOW');
ok(guard({ core: core(600), now: NOW }).level === 'OUT', 'under 5% left: OUT');
ok(guard({ core: core(900), need: 1000, now: NOW }).level === 'OUT', 'less left than the work needs: OUT');
ok(/until \d\d:\d\d UTC/.test(guard({ core: core(600), now: NOW }).reasons[0]), 'OUT names when the budget comes back');
ok(guard({ core: null, now: NOW }).level === 'LOW', 'an unread budget is no OK: it counts as LOW');
ok(guard({ core: core(9000), feed: feed({ allowances: [{ id: 'github-minutes', level: 'serious', used: 17, limit: 18 }] }), now: NOW }).level === 'LOW', 'an allowance at its serious line: LOW');
ok(guard({ core: core(9000), feed: feed({ allowances: [{ id: 'github-minutes', level: 'watch', used: 15, limit: 18 }] }), now: NOW }).level === 'OK', 'an allowance at its watch line alone holds nothing back (the feed already raises it)');
ok(guard({ core: core(9000), feed: feed({ allowances: [{ id: 'claude-weekly', level: 'serious', used: 95, limit: 100 }] }), now: NOW }).level === 'OUT', 'the weekly AI allowance at its serious line: OUT');
ok(guard({ core: core(9000), feed: feed({ details: { runners: [{ name: 'a', online: false }, { name: 'b', online: false }, { name: 'c', online: true }] } }), now: NOW }).level === 'LOW', 'most runners offline: LOW');
{
  const d = guard({ core: core(9000), feed: feed({ written_at: '2026-12-22T10:00:00Z', allowances: [{ id: 'claude-weekly', level: 'serious' }] }), now: NOW });
  ok(d.level === 'OK' && /feed is 9 h old/.test(d.reasons[0]), 'an old feed counts for nothing and says so');
}
ok(exitOf('OK') === 0 && exitOf('LOW') === 3 && exitOf('LOW', true) === 0 && exitOf('OUT', true) === 4, 'exit 0 OK, 3 LOW (0 for top work), 4 OUT even for top work');
ok(/^USAGE-GUARD: LOW — only the top items start.*this is top work/.test(line(guard({ core: core(3000), now: NOW }), true)), 'the last line names the level and what it holds back');

// --- the alert for the Control Center ---------------------------------------------------------------------
ok(alertHead('platform', 'watch') === '<!-- feed-alert {"id":"platform/github-api","app":"platform","kind":"github-api","level":"watch"} -->', 'the alert\'s first line is the feed-alert mark infra I235 reads');
ok(alertAct({ level: 'LOW', open: [], app: 'platform' }).act === 'raise', 'LOW with no alert open raises one');
ok(alertAct({ level: 'OUT', open: [{ number: 4, body: `${alertHead('platform', 'watch')}\nx` }], app: 'platform' }).act === 'update', 'OUT over an open watch alert makes it serious');
ok(alertAct({ level: 'LOW', open: [{ number: 4, body: `${alertHead('platform', 'watch')}\nx` }], app: 'platform' }).act === 'none', 'the same level again writes nothing');
ok(alertAct({ level: 'OK', open: [{ number: 4, body: `${alertHead('platform', 'serious')}\nx` }, { number: 5, body: '<!-- feed-alert {"id":"platform/other"} -->' }], app: 'platform' }).numbers.join() === '4', 'OK closes only its own alert');

{
  // the alert is GitHub's budget's own: a serious feed line with a full GitHub budget raises none (review of K118)
  const core9 = core(14000), d = guard({ core: core9, feed: feed({ allowances: [{ id: 'claude-weekly', level: 'serious' }] }), now: NOW });
  const g = guard({ core: core9, need: 0 });
  ok(d.level === 'OUT' && g.level === 'OK' && alertAct({ level: g.level, open: [], app: 'platform' }).act === 'none', 'the GitHub budget alert takes its level from that budget alone, never from the feed\'s lines');
}

// --- wake.mjs: one comment address all day ---------------------------------------------------------------
ok(sinceDay(Date.parse('2026-11-22T18:40:12.345Z')) === '2026-11-22T00:00:00Z' && sinceDay(Date.parse('2026-11-22T23:59:59Z')) === '2026-11-22T00:00:00Z', 'the listing asks from the start of the day, so its address holds all day');
ok(inWindow([{ updated_at: '2026-11-22T10:00:00Z' }, { updated_at: '2026-11-22T18:40:12Z' }, { updated_at: '2026-11-23T01:00:00Z' }], Date.parse('2026-11-22T18:40:12Z')).length === 2, 'and the exact window is cut after reading');

// --- ghCall against a local server -------------------------------------------------------------------------
const hits = [];
let mode = 'etag';
const srv = createServer((q, res) => {
  hits.push({ url: q.url, inm: q.headers['if-none-match'] || null });
  if (mode === 'etag') {
    if (q.headers['if-none-match'] === 'W/"v1"') { res.writeHead(304, { etag: 'W/"v1"' }); return res.end(); }
    res.writeHead(200, { 'content-type': 'application/json', etag: 'W/"v1"' }); return res.end('[{"id":1}]');
  }
  if (mode === 'secondary') {
    if (hits.length === 1) { res.writeHead(403, { 'retry-after': '0', 'content-type': 'application/json' }); return res.end('{"message":"You have exceeded a secondary rate limit."}'); }
    res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"ok":true}');
  }
  if (mode === 'cli') {   // budget.mjs run as a program: a full GitHub budget, no alert open; any write is counted
    const body = q.url === '/rate_limit' ? { resources: { core: { remaining: 14000, limit: 15000, reset: Math.floor(Date.now() / 1000) + 1800 } } } : q.method === 'GET' ? [] : { number: 9 };
    if (q.method !== 'GET') hits.push({ write: `${q.method} ${q.url}` });
    res.writeHead(q.method === 'GET' ? 200 : 201, { 'content-type': 'application/json' }); return res.end(JSON.stringify(body));
  }
  if (mode === 'usedup') { res.writeHead(403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(NOW / 1000 + 600), 'content-type': 'application/json' }); return res.end('{"message":"API rate limit exceeded for user ID 1."}'); }
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
process.env.GITHUB_API_URL = `http://127.0.0.1:${srv.address().port}`;
process.env.HARNESS_GH_RETRY_MS = '0';
process.env.HARNESS_GH_WAIT_S = '0';
const cache = mkdtempSync(join(tmpdir(), 'test-budget-'));
try {
  process.env.HARNESS_GH_CACHE = cache;
  const a = await ghCall('GET', '/repos/o/r/issues', null, { token: 't1' });
  const b = await ghCall('GET', '/repos/o/r/issues', null, { token: 't1' });
  ok(a.status === 200 && b.status === 200 && b.data[0].id === 1 && hits[1].inm === 'W/"v1"', 'a second read sends the ETag; GitHub\'s 304 (free of the limit) gives back the kept answer as a 200');
  ok(readdirSync(cache).length === 1, 'one kept answer per address and token');
  await ghCall('GET', '/repos/o/r/issues', null, { token: 't2' });
  ok(hits[2].inm === null, 'another token keeps its own answers (none shared across accounts)');
  await ghCall('POST', '/repos/o/r/issues', { title: 'x' }, { token: 't1' });
  ok(hits[3].inm === null && readdirSync(cache).length === 2, 'a write is never conditional and keeps nothing');
  for (const f of readdirSync(cache)) writeFileSync(join(cache, f), JSON.stringify({ etag: 'W/"v1"' }));   // kept answers with no status (damaged)
  const dmg = await ghCall('GET', '/repos/o/r/issues', null, { token: 't1' });
  ok(dmg.status === 200 && hits.at(-1).inm === null, 'a damaged kept answer is never used: the read asks plainly (no endless 304 loop)');
  await ghCall('GET', '/rate_limit', null, { token: 't1' }); await ghCall('GET', '/rate_limit', null, { token: 't1' });
  ok(hits.at(-1).inm === null, 'the budget read itself is never answered from a kept copy');
  const open = mkdtempSync(join(tmpdir(), 'test-budget-open-')); chmodSync(open, 0o777);
  process.env.HARNESS_GH_CACHE = open;
  await ghCall('GET', '/repos/o/r/issues', null, { token: 't1' }); await ghCall('GET', '/repos/o/r/issues', null, { token: 't1' });
  ok(readdirSync(open).length === 0 && hits.at(-1).inm === null, 'a folder anyone may write is never trusted: nothing kept, nothing read');
  rmSync(open, { recursive: true, force: true });
  process.env.HARNESS_GH_CACHE = 'off';
  await ghCall('GET', '/repos/o/r/issues', null, { token: 't1' });
  ok(hits[4].inm === null, 'HARNESS_GH_CACHE=off asks plainly');
  mode = 'secondary'; hits.length = 0;
  const s = await ghCall('GET', '/x', null, { token: 't1' });
  ok(s.status === 200 && hits.length === 2, 'a read refused by the secondary limit waits as GitHub asks and is tried again');
  hits.length = 0;
  const w = await ghCall('POST', '/x', { a: 1 }, { token: 't1' });
  ok(w.status === 403 && hits.length === 1, 'a write the secondary limit refuses is not sent twice');
  mode = 'usedup'; hits.length = 0;
  const u = await ghCall('GET', '/x', null, { token: 't1' });
  ok(u.status === 403 && hits.length === 1, 'a used-up hourly limit is not tried again (it only spends the wait)');
  // the program itself (second review of K118): a serious feed line makes the guard OUT, yet the GitHub budget alert
  // takes its level from that budget alone, so with a full budget it raises nothing
  mode = 'cli'; hits.length = 0;
  const fdir = mkdtempSync(join(tmpdir(), 'budget-feed-')), ff = join(fdir, 'status.json');
  writeFileSync(ff, JSON.stringify({ written_at: new Date().toISOString(), allowances: [{ id: 'claude-weekly', level: 'serious' }] }));
  const tool = new URL('../.harness/tools/budget.mjs', import.meta.url).pathname;
  const cli = await new Promise((d) => execFile(process.execPath, [tool, 'check', '--feed', ff, '--alert', 'o/r', '--app', 'platform'],
    { env: { ...process.env, GH_TOKEN: 't1', HARNESS_GH_CACHE: 'off' } }, (e, so, se) => d({ code: e ? e.code : 0, out: so + se })));
  rmSync(fdir, { recursive: true, force: true });
  ok(cli.code === 4 && /USAGE-GUARD: OUT/.test(cli.out) && /budget: alert none/.test(cli.out) && !hits.some((h) => h.write),
    'budget.mjs check --alert: a serious feed line holds new work (OUT) but raises no GitHub budget alert while that budget is full');
} finally {
  srv.close();
  rmSync(cache, { recursive: true, force: true });
}
console.log(`test-budget: all ${n} held`);
