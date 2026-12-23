#!/usr/bin/env node
// test-land — batched landing (K128), offline against a stand-in GitHub: the pass opens one batch of green labelled
// pull requests, waits on it, splits a red one, closes what a merged one landed; --dry writes nothing; and the
// control workflow that runs it.
//
//   node tools/test-land.mjs        exit 0 = every case held

import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pass, status, enrolledRepos, parseBatch, markers, withNext, halves, pick, title, plain, body, headState, isBatch, main } from '../.harness/tools/land.mjs';
import { parseYaml, validateSchema } from '../.harness/tools/lib.mjs';
import { controlProblems } from '../.harness/tools/hands.mjs';
import { verdict as groupOf } from '../.harness/tools/actions.mjs';

let n = 0;
const ok = (cond, what) => { n++; if (!cond) { console.log(`test-land: FAIL ${n}. ${what}`); process.exit(1); } console.log(`test-land: ok ${n}. ${what}`); };
const NOW = Date.parse('2026-12-23T10:05:00Z');
const R = 'o/r';
const repoObj = { full_name: R };

// --- a stand-in GitHub ---------------------------------------------------------------------------------------
const sha = (k) => Buffer.from(k).toString('hex').padEnd(40, '0').slice(0, 40);
const pr = (number, extra = {}) => ({ number, title: `change ${number}`, draft: false, created_at: `2026-12-2${Math.min(number, 9) % 10}T00:00:00Z`.replace('2026-12-20', '2026-12-10'),
  base: { ref: 'main', repo: repoObj }, head: { ref: `feat-${number}`, sha: sha(`h${number}`), repo: repoObj }, labels: [{ name: 'land' }], user: { login: 'someone' }, body: '', ...extra });
const batchPr = (number, prs, extra = {}) => ({ number, title: `Land: ${prs.map((p) => `#${p}`).join(' ')}`, node_id: `PR_${number}`, created_at: '2026-12-23T09:00:00Z',
  base: { ref: 'main', repo: repoObj }, head: { ref: 'land/20261223-0900', sha: sha(`b${number}`), repo: repoObj }, labels: [], user: { login: 'hands[bot]' }, auto_merge: { merge_method: 'squash' },
  body: markers(prs.map((p) => ({ number: p, sha: sha(`h${p}`) })), extra.next || []), ...extra });
const green = (name = 'ci-ok') => [{ id: 1, name, status: 'completed', conclusion: 'success', html_url: `https://gh.test/${name}` }];
const red = (name = 'ci-ok') => [{ id: 2, name, status: 'completed', conclusion: 'failure', html_url: `https://gh.test/run/${name}` }];
const running = (name = 'ci-ok') => [{ id: 3, name, status: 'in_progress', conclusion: null }];
const profile = (landing) => ({ content: Buffer.from(JSON.stringify({ project: {}, ...(landing === undefined ? {} : { landing }) })).toString('base64') });

function fake(s) {
  const st = { open: [], closed: [], checks: {}, details: {}, refs: [], conflicts: new Set(), already: new Set(), down: false, required: [], landing: { batches: true }, gqlFails: false, failWrite: null, ...s };
  const writes = [], gql = [];
  const fail = (status, msg = 'no') => { const e = new Error(`answered ${status}: ${msg}`); e.status = status; throw e; };
  const call = async (method, path, data) => {
    if (st.down && method === 'GET') fail(500, 'down');
    const u = new URL(path, 'http://x'), p = u.pathname;
    let m;
    if (method !== 'GET') {
      writes.push({ method, path: p, data });
      if (st.failWrite && st.failWrite(method, p)) fail(500, 'write refused');
      if (p === `/repos/${R}/merges`) {
        if (st.conflicts.has(data.head)) fail(409, 'Merge conflict');
        if (st.already.has(data.head)) return null;
        return { sha: 'merged' };
      }
      if (method === 'POST' && p === `/repos/${R}/pulls`) return { number: 100, node_id: 'PR_100', html_url: 'https://gh.test/pull/100' };
      return {};
    }
    if (p === `/repos/${R}`) return { default_branch: 'main', full_name: R };
    if (p === `/repos/${R}/contents/.harness/profile.json`) { if (st.landing === null) fail(404); return profile(st.landing); }
    if (p === `/repos/${R}/pulls`) {
      if (u.searchParams.get('state') === 'open') return Number(u.searchParams.get('page') || 1) > 1 ? [] : st.open;
      return st.closed;
    }
    if ((m = p.match(/^\/repos\/o\/r\/pulls\/(\d+)$/))) return st.details[m[1]] || [...st.open, ...st.closed].find((x) => x.number === Number(m[1])) || fail(404);
    if ((m = p.match(/^\/repos\/o\/r\/commits\/(\w+)\/check-runs$/))) return { check_runs: st.checks[m[1]] || [] };
    if ((m = p.match(/^\/repos\/o\/r\/commits\/(\w+)\/statuses$/))) return [];
    if (p === `/repos/${R}/rules/branches/main`) return st.required.length ? [{ type: 'required_status_checks', parameters: { required_status_checks: st.required.map((context) => ({ context })) } }] : [];
    if (p.endsWith('/protection/required_status_checks')) fail(404);
    if (p === `/repos/${R}/git/ref/heads/main`) return { object: { sha: sha('main') } };
    if (p === `/repos/${R}/git/matching-refs/heads/land/`) return st.refs.map((r) => ({ ref: `refs/heads/${r}` }));
    if (p === '/installation/repositories') return { repositories: [{ full_name: R }, { full_name: 'o/off' }, { full_name: 'o/old', archived: true }] };
    if (p === '/repos/o/off/contents/.harness/profile.json') return profile({ batches: false });
    fail(404, `no route ${method} ${p}`);
  };
  const graphql = async (q, v) => { gql.push({ q, v }); if (st.gqlFails) throw new Error('GraphQL answered 200: Auto merge is not allowed for this repository'); return { enablePullRequestAutoMerge: { pullRequest: { number: 100 } } }; };
  return { st, gh: { call, graphql }, writes, gql };
}
const go = async (f, opts = {}) => { const out = []; const r = await pass(f.gh, R, { now: NOW, log: (l) => out.push(l), bot: 'hands[bot]', ...opts }); return { ...r, out: out.join('\n') }; };
const w = (f, method, re) => f.writes.filter((x) => x.method === method && re.test(x.path));

// --- the pieces ----------------------------------------------------------------------------------------------
{
  const m = parseBatch(`text\n${markers([{ number: 12, sha: sha('a') }, { number: 15, sha: sha('b') }], [[18, 20], [21]])}`);
  ok(m.prs.length === 2 && m.prs[1].number === 15 && m.prs[1].sha === sha('b') && JSON.stringify(m.next) === '[[18,20],[21]]', 'the batch markers carry each pull request with the commit taken, and the queued split groups');
  ok(parseBatch('no marker here') === null && parseBatch('<!-- land-batch:  -->') === null, 'a body without the marker is no batch');
  ok(JSON.stringify(parseBatch(withNext(markers([{ number: 1, sha: sha('a') }], [[9]]), [[2, 3], [4]])).next) === '[[2,3],[4]]', 'withNext replaces the queued groups');
  ok(JSON.stringify(halves([1, 2, 3])) === '[[1,2],[3]]' && JSON.stringify(halves([7])) === '[[7]]', 'a batch splits in two halves, the first the larger');
  const fit = [pr(1), pr(2), pr(3), pr(4)];
  ok(pick(fit, [[3, 4], [1]]).take.map((p) => p.number).join() === '3,4' && JSON.stringify(pick(fit, [[3, 4], [1]]).rest) === '[[1]]', 'a queued split group goes first, alone, and the rest stay queued');
  ok(pick(fit, [[9], [2]]).take.map((p) => p.number).join() === '2' && pick(fit, []).take.length === 4 && pick(fit, [], 3).take.length === 3, 'a queued group with no fit member is passed over; no queue takes every fit one, up to the cap');
  const many = title(Array.from({ length: 40 }, (_, i) => 1000 + i));
  ok(title([12, 15]) === 'Land: #12 #15' && many.length <= 100 && /\+\d+ more$/.test(many), `the title lists the numbers and stays short (${many.length} characters)`);
  ok(!/#\d/.test(plain('Fix: closes #5 <!-- x -->')) && !/<|>/.test(plain('a <b>')), 'a listed title can neither close an issue nor forge a marker');
  ok(/^Tier-3: authorized by card #3$/m.test(body([pr(1)], 'main', [], ['Tier-3: authorized by card #3'])) && !/\b(close[sd]?|fix(e[sd])?|resolve[sd]?)\s+#\d/i.test(body([pr(1, { title: 'closes #5' })], 'main', [])), 'the batch body carries the profile\'s standing lines, each at column 1');
  ok(headState([], [], []) === 'pending' && headState(green(), [], []) === 'green' && headState(red(), [], []) === 'red' && headState(green('other'), [], ['ci-ok']) === 'pending', 'a head with no check waits; a required check not yet reported waits');
  ok(isBatch(batchPr(50, [1])) && !isBatch({ ...batchPr(50, [1]), head: { ...batchPr(50, [1]).head, ref: 'feat' } }) && !isBatch(batchPr(50, [1]), 'other[bot]'), 'a batch is a land/* head with the marker, opened by the App when its login is known');
}

// --- the pass ------------------------------------------------------------------------------------------------
{
  const f = fake({ landing: { batches: false } , open: [pr(1)], checks: { [sha('h1')]: green() } });
  const r = await go(f);
  ok(r.code === 0 && r.word === 'OFF' && f.writes.length === 0, 'a project whose profile does not enroll: OFF, nothing written');
}
{
  const f = fake({ open: [pr(1, { labels: [] })] });
  const r = await go(f);
  ok(r.code === 0 && r.word === 'NOTHING' && f.writes.length === 0 && f.gql.length === 0, 'nothing labelled land: NOTHING, no write');
}
{
  const f = fake({ open: [pr(2), pr(1)], checks: { [sha('h1')]: green(), [sha('h2')]: green() } });
  const r = await go(f);
  const refs = w(f, 'POST', /\/git\/refs$/), merges = w(f, 'POST', /\/merges$/), opened = w(f, 'POST', /\/pulls$/);
  ok(r.code === 0 && r.word === 'OPENED' && refs.length === 1 && refs[0].data.ref === 'refs/heads/land/20261223-1005' && refs[0].data.sha === sha('main'), 'two green labelled pull requests: one land/<UTC stamp> branch at the default branch\'s head');
  ok(merges.length === 2 && merges[0].data.head === sha('h1') && merges[1].data.head === sha('h2') && merges.every((x) => x.data.base === 'land/20261223-1005'), 'each head merged into it, oldest first, by commit');
  const b = opened[0]?.data;
  ok(opened.length === 1 && b.title === 'Land: #1 #2' && b.base === 'main' && b.head === 'land/20261223-1005' && parseBatch(b.body).prs.map((p) => `${p.number}@${p.sha}`).join() === `1@${sha('h1')},2@${sha('h2')}`, 'one batch pull request whose body lists both, with the commits taken');
  ok(f.gql.length === 1 && /enablePullRequestAutoMerge/.test(f.gql[0].q) && /SQUASH/.test(f.gql[0].q) && f.gql[0].v.id === 'PR_100', 'auto-merge (squash) is turned on for the batch');
  ok(/land: o\/r: applied create branch/.test(r.out) && /land: o\/r: opened batch Land: #1 #2/.test(r.out) && /^LAND: OPENED o\/r: #100 with #1 #2/m.test(r.out), 'every write prints one line hands-report logs (applied/opened), and the last line says OPENED');
  ok(w(f, 'PATCH', /./).length === 0 && w(f, 'DELETE', /./).length === 0, 'opening a batch closes and deletes nothing');
}
{
  const f = fake({ open: [pr(1), pr(2), pr(3), pr(4, { draft: true }), pr(5, { head: { ref: 'x', sha: sha('h5'), repo: { full_name: 'fork/r' } } }), pr(6, { base: { ref: 'dev', repo: repoObj } })],
    checks: { [sha('h1')]: green(), [sha('h2')]: red(), [sha('h3')]: running(), [sha('h4')]: green(), [sha('h5')]: green(), [sha('h6')]: green() } });
  const r = await go(f);
  const merged = w(f, 'POST', /\/merges$/).map((x) => x.data.head);
  ok(merged.length === 1 && merged[0] === sha('h1'), 'only the green, ready one goes in: a red, a pending, a draft, a fork\'s and another base\'s are left out');
  ok(/#2 waits: its checks failed/.test(r.out) && /#3 waits: its checks have not all finished/.test(r.out) && /#4 waits: a draft/.test(r.out) && /#5 waits: from a fork/.test(r.out) && /#6 waits: based on dev/.test(r.out), 'each one left out says why');
}
{
  const f = fake({ open: [pr(1), pr(2), pr(3, { labels: [{ name: 'land' }, { name: 'land-conflict' }] })], checks: { [sha('h1')]: green(), [sha('h2')]: green(), [sha('h3')]: green() }, conflicts: new Set([sha('h2')]) });
  const r = await go(f);
  const b = w(f, 'POST', /\/pulls$/)[0]?.data;
  ok(r.word === 'OPENED' && b.title === 'Land: #1 #3' && !parseBatch(b.body).prs.some((p) => p.number === 2), 'a conflict is left out of the batch');
  ok(w(f, 'POST', /\/issues\/2\/labels$/)[0]?.data.labels[0] === 'land-conflict' && w(f, 'POST', /\/issues\/2\/comments$/).length === 1, 'and labelled land-conflict with one comment');
  ok(w(f, 'DELETE', /\/issues\/3\/labels\/land-conflict$/).length === 1, 'an earlier conflict that now merges loses its land-conflict label');
  const again = fake({ open: [pr(2, { labels: [{ name: 'land' }, { name: 'land-conflict' }] })], checks: { [sha('h2')]: green() }, conflicts: new Set([sha('h2')]) });
  const r2 = await go(again);
  ok(r2.word === 'NOTHING' && w(again, 'POST', /\/comments$/).length === 0 && w(again, 'DELETE', /\/git\/refs\/heads\/land\//).length === 1 && w(again, 'POST', /\/pulls$/).length === 0, 'a conflict already labelled is not commented again; a branch with nothing merged is deleted, no batch opened');
}
{
  const f = fake({ open: [pr(1), pr(2), batchPr(90, [1, 2])], checks: { [sha('b90')]: running() }, refs: ['land/20261223-0900'] });
  const r = await go(f);
  ok(r.code === 0 && r.word === 'WAITING' && f.writes.length === 0 && f.gql.length === 0, 'an open batch whose checks run: WAITING, no write');
  const stuck = fake({ open: [batchPr(90, [1])], checks: { [sha('b90')]: running() }, refs: ['land/20261223-0900'] });
  const s = await go(stuck, { now: Date.parse('2026-12-23T16:00:01Z') });
  ok(s.code === 1 && s.word === 'STUCK' && stuck.writes.length === 0, 'a batch whose checks ran past LAND_STUCK_HOURS: STUCK, exit 1, nothing written');
  const off = fake({ open: [batchPr(90, [1], { auto_merge: null })], checks: { [sha('b90')]: green() }, refs: ['land/20261223-0900'], gqlFails: true });
  const g = await go(off);
  ok(g.code === 0 && g.word === 'GREEN' && off.gql.length === 1 && off.writes.length === 0 && /auto-merge not turned on for #90/.test(g.out), 'a green batch not merged with auto-merge off: tried once more, refused, printed, left open');
}
{
  const f = fake({ open: [pr(1), pr(2), pr(3, { head: { ref: 'feat-3', sha: sha('new3'), repo: repoObj } }), pr(7)], closed: [batchPr(90, [1, 2, 3], { state: 'closed', merged_at: '2026-12-23T09:30:00Z', merge_commit_sha: sha('m90') })],
    refs: ['land/20261223-0900'], checks: { [sha('h7')]: running() } });
  const r = await go(f);
  for (const k of [1, 2]) {
    ok(w(f, 'POST', new RegExp(`/issues/${k}/comments$`))[0]?.data.body.startsWith(`Landed in #90 (${sha('m90').slice(0, 7)})`) && w(f, 'DELETE', new RegExp(`/issues/${k}/labels/land$`)).length === 1
      && w(f, 'PATCH', new RegExp(`/pulls/${k}$`))[0]?.data.state === 'closed', `merged batch: #${k} gets "Landed in", loses land, and is closed`);
  }
  ok(w(f, 'PATCH', /\/pulls\/3$/).length === 0 && /#3 changed after batch #90/.test(r.out), 'one pushed after the batch took it stays open and labelled');
  ok(w(f, 'DELETE', /\/git\/refs\/heads\/land\/20261223-0900$/).length === 1, 'the merged batch\'s branch is deleted');
  ok(w(f, 'PATCH', /\/pulls\/7$/).length === 0, 'a labelled pull request the batch never took is left alone');
  const twice = fake({ open: [pr(7)], closed: f.st.closed, checks: { [sha('h7')]: running() } });
  await go(twice);
  ok(twice.writes.length === 0, 'the next pass writes nothing more for that batch (its pull requests are closed and unlabelled)');
}
{
  const f = fake({ open: [pr(1), pr(2), pr(3), batchPr(90, [1, 2, 3], { next: [[8]] })], checks: { [sha('b90')]: red() }, refs: ['land/20261223-0900'] });
  const r = await go(f);
  const close = w(f, 'PATCH', /\/pulls\/90$/)[0]?.data;
  ok(r.word === 'RED' && close?.state === 'closed' && JSON.stringify(parseBatch(close.body).next) === '[[1,2],[3],[8]]', 'a red batch is closed and split: its halves are queued before what was queued');
  ok(/ci-ok failure \(https:\/\/gh\.test\/run\/ci-ok\)/.test(w(f, 'POST', /\/issues\/90\/comments$/)[0]?.data.body || '') && w(f, 'DELETE', /\/git\/refs\/heads\/land\/20261223-0900$/).length === 1, 'its comment names the failed check, and its branch is deleted');
  ok(w(f, 'POST', /\/issues\/[123]\/labels$/).length === 0 && w(f, 'PATCH', /\/pulls\/[123]$/).length === 0, 'no pull request of a split batch is blocked or closed');
  // the next pass takes the first half alone
  const n2 = fake({ open: [pr(1), pr(2), pr(3), pr(9)], closed: [{ ...batchPr(90, [1, 2, 3]), state: 'closed', body: close.body }], checks: { [sha('h1')]: green(), [sha('h2')]: green(), [sha('h3')]: green(), [sha('h9')]: green() } });
  const r2 = await go(n2);
  const b = w(n2, 'POST', /\/pulls$/)[0]?.data;
  ok(r2.word === 'OPENED' && b.title === 'Land: #1 #2' && JSON.stringify(parseBatch(b.body).next) === '[[3],[8]]', 'the next batch takes the first half alone and carries the rest of the queue');
}
{
  const f = fake({ open: [pr(3), batchPr(91, [3])], checks: { [sha('b91')]: red() }, refs: ['land/20261223-0900'] });
  const r = await go(f);
  ok(r.word === 'RED' && w(f, 'POST', /\/issues\/3\/labels$/)[0]?.data.labels[0] === 'land-blocked' && w(f, 'DELETE', /\/issues\/3\/labels\/land$/).length === 1, 'a pull request red alone is labelled land-blocked and loses land');
  ok(/batch #91.*ci-ok failure \(https:\/\/gh\.test\/run\/ci-ok\)/.test(w(f, 'POST', /\/issues\/3\/comments$/)[0]?.data.body || '') && w(f, 'PATCH', /\/pulls\/91$/)[0]?.data.state === 'closed', 'its comment names the failed run; the batch is closed');
}
{
  const f = fake({ open: [pr(1), pr(2), { ...batchPr(90, [1, 2]) }], details: { 90: { ...batchPr(90, [1, 2]), mergeable_state: 'dirty' } }, checks: { [sha('b90')]: green() }, refs: ['land/20261223-0900'] });
  const r = await go(f);
  ok(r.word === 'CONFLICT' && JSON.stringify(parseBatch(w(f, 'PATCH', /\/pulls\/90$/)[0].data.body).next) === '[[1,2]]', 'a batch that conflicts with the default branch is closed and the same group goes again');
}
{
  const f = fake({ open: [pr(1), pr(2)], checks: { [sha('h1')]: green(), [sha('h2')]: green() }, refs: ['land/old'] });
  const r = await go(f, { dry: true });
  ok(r.code === 0 && f.writes.length === 0 && f.gql.length === 0 && /would create branch/.test(r.out) && /would merge #1/.test(r.out) && /would batch Land: #1 #2/.test(r.out) && /would delete branch land\/old/.test(r.out), '--dry prints the plan and writes nothing');
  const red2 = fake({ open: [pr(3), batchPr(91, [3])], checks: { [sha('b91')]: red() }, refs: ['land/20261223-0900'] });
  await go(red2, { dry: true });
  ok(red2.writes.length === 0, '--dry on a red batch writes nothing either');
}
{
  const f = fake({ open: [pr(1), pr(2)], checks: { [sha('h1')]: green(), [sha('h2')]: green() }, failWrite: (m, p) => p.endsWith('/merges') });
  const r = await go(f);
  ok(r.code === 1 && r.word === 'FAILED' && w(f, 'POST', /\/pulls$/).length === 0, 'a failed write: exit 1, and no batch opened on a half-built branch');
  const d = fake({ down: true });
  ok((await main(['run', '--repo', R], d.gh)) === 3, 'GitHub unreadable: exit 3');
}
{
  const f = fake({ open: [pr(1), pr(2, { labels: [{ name: 'land-blocked' }] }), batchPr(90, [1])] });
  const out = [];
  await status(f.gh, R, { bot: 'hands[bot]', log: (l) => out.push(l) });
  ok(f.writes.length === 0 && /labelled land: #1/.test(out.join('\n')) && /open batch: #90/.test(out.join('\n')) && /blocked \(land-blocked\): #2/.test(out.join('\n')), 'status reads only and names the queue, the open batch and the blocked');
  ok((await enrolledRepos(f.gh)).join() === R, 'enrolled lists the App\'s repositories whose profile enrolls (not one that says false, not an archived one)');
}

// --- through the command line, against a stand-in server -----------------------------------------------------
{
  const f = fake({ open: [pr(1)], checks: { [sha('h1')]: green() } });
  const srv = createServer(async (q, s) => {
    let raw = '';
    for await (const c of q) raw += c;
    const data = raw ? JSON.parse(raw) : undefined;
    const send = (code, b) => { s.writeHead(code, { 'content-type': 'application/json' }); s.end(b === undefined ? '' : JSON.stringify(b)); };
    if (q.url === '/graphql') { try { send(200, { data: await f.gh.graphql(data.query, data.variables) }); } catch (e) { send(200, { errors: [{ message: e.message }] }); } return; }
    try { const d = await f.gh.call(q.method, q.url, data); send(d === null ? 204 : 200, d === null ? undefined : d); } catch (e) { send(e.status || 500, { message: e.message }); }
  });
  await new Promise((d) => srv.listen(0, '127.0.0.1', d));
  const url = `http://127.0.0.1:${srv.address().port}`;
  const env = { ...process.env, GITHUB_API_URL: url, GITHUB_GRAPHQL_URL: `${url}/graphql`, GH_TOKEN: 'T', HARNESS_GH_RETRY_MS: '0', HARNESS_GH_CACHE: 'off', SLUG: '' };
  const cli = (args) => new Promise((d) => execFile(process.execPath, [new URL('../.harness/tools/land.mjs', import.meta.url).pathname, ...args], { env }, (e, out, err) => d({ code: e ? e.code : 0, out: out + err })));
  const dry = await cli(['run', '--repo', R, '--dry']);
  ok(dry.code === 0 && f.writes.length === 0 && /would merge #1/.test(dry.out), `the command line's --dry writes nothing (${dry.out.split('\n').pop() || dry.out.trim().split('\n').pop()})`);
  const real = await cli(['run', '--repo', R]);
  ok(real.code === 0 && /^LAND: OPENED o\/r: #100 with #1/m.test(real.out) && w(f, 'POST', /\/merges$/).length === 1 && f.gql.length === 1, 'the command line opens the batch over REST and turns on auto-merge over GraphQL');
  ok((await cli(['run'])).code === 2 && (await cli(['run', '--repo', 'not a repo'])).code === 2 && (await cli(['land'])).code === 2, 'a bad command or repository is a usage error, exit 2');
  f.st.down = true;
  const down = await cli(['status', '--repo', R]);
  ok(down.code === 3 && /LAND: UNKNOWN/.test(down.out), 'GitHub down through the command line: UNKNOWN, exit 3');
  srv.close();
}

// --- enrolling, by the profile ---------------------------------------------------------------------------------
{
  const schema = JSON.parse(readFileSync(new URL('../.harness/profile.schema.json', import.meta.url), 'utf8'));
  const example = JSON.parse(readFileSync(new URL('../examples/profile.example.json', import.meta.url), 'utf8'));
  ok(validateSchema(schema, { ...example, landing: { batches: true, pr_body_lines: ['Tier-3: authorized by card #3'] } }).length === 0
    && validateSchema(schema, { ...example, landing: { batches: 'yes' } }).length === 1 && validateSchema(schema, { ...example, landing: { auto: true } }).length === 1
    && validateSchema(schema, { ...example, landing: { pr_body_lines: ['<b>'] } }).length === 1, 'the profile schema takes landing.batches (a boolean) and its body lines, and refuses anything else');
}

// --- the control workflow ------------------------------------------------------------------------------------
{
  const text = readFileSync(new URL('../.harness/templates/hands/hands-land.yml', import.meta.url), 'utf8');
  const wf = parseYaml(text);
  ok(controlProblems({ 'hands-land.yml': text }).length === 0 && groupOf(text).problem === null, 'hands-land keeps the App key on main and names its action group');
  ok(Object.keys(wf.on).join() === 'workflow_dispatch' && wf.on.workflow_dispatch.inputs.repo && !/^\s*schedule:/m.test(text) && /K109/.test(text), 'hands-land has no schedule: a host\'s clock dispatches it, for one repository or all');
  ok(/inputs\.repo/.test(wf.concurrency.group) && String(wf.concurrency['cancel-in-progress']) === 'false', 'one pass at a time per repository, never cancelled part-way');
  const job = wf.jobs.land, step = job.steps.find((x) => x.id === 'land'), tok = job.steps.find((x) => x.id === 'token');
  ok(job.environment === 'hands' && step.env.ONLY === '${{ inputs.repo }}' && !/\$\{\{ inputs/.test(step.run) && /land\.mjs enrolled/.test(step.run) && /land\.mjs run --repo "\$r"/.test(step.run) && /kit\/\.harness\/tools\/land\.mjs/.test(step.run), 'it runs the pinned kit\'s land.mjs for the dispatched repository (through the environment only) or every enrolled one');
  ok(['contents', 'pull-requests', 'issues', 'workflows'].every((k) => tok.with[`permission-${k}`] === 'write') && tok.with['permission-checks'] === 'read' && tok.with['permission-statuses'] === 'read', 'its App token writes contents, pull requests, issues and workflows, and reads checks');
  const called = parseYaml(readFileSync(new URL('../.harness/templates/hands/hands-report.yml', import.meta.url), 'utf8'));
  const rank = { none: 0, read: 1, write: 2 };
  const need = [called.permissions || {}, ...Object.values(called.jobs).map((j) => j.permissions || {})].flatMap((p) => Object.entries(p));
  ok(need.every(([k, v]) => (rank[wf.jobs.report.permissions?.[k]] ?? 0) >= rank[v]) && wf.jobs.report.with.job === 'hands-land', 'its report job grants all hands-report declares');
  ok(/minute/.test(text) && /Cost \(O13\)/.test(text), 'its header names its cost in hosted minutes (O13)');
}
console.log(`test-land: ${n} cases held`);
