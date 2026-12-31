#!/usr/bin/env node
// test-land — batched landing (K128), offline against a stand-in GitHub: the pass opens one batch of green labelled
// pull requests, waits on it, splits a red one, closes what a merged one landed; --dry writes nothing; and the
// control workflow that runs it.
//
//   node tools/test-land.mjs        exit 0 = every case held

import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pass, status, enrolledRepos, parseBatch, markers, withNext, halves, pick, title, plain, body, isMigration, headState, isBatch, adoptable, settledAt, main, stuckLimit, CLOSES } from '../.harness/tools/land.mjs';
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
  const st = { open: [], closed: [], files: {}, checks: {}, details: {}, refs: [], conflicts: new Set(), already: new Set(), down: false, required: [], landing: { batches: true }, gqlFails: false, failWrite: null, comments: {}, events: {}, ...s };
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
    if ((m = p.match(/^\/repos\/o\/r\/pulls\/(\d+)\/files$/))) {
      const page = Number(u.searchParams.get('page') || 1);
      return (st.files[m[1]] || []).slice((page - 1) * 100, page * 100).map((f) => (typeof f === 'string' ? { filename: f } : f));
    }
    if ((m = p.match(/^\/repos\/o\/r\/commits\/(\w+)\/check-runs$/))) return { check_runs: st.checks[m[1]] || [] };
    if ((m = p.match(/^\/repos\/o\/r\/commits\/(\w+)\/statuses$/))) return [];
    if ((m = p.match(/^\/repos\/o\/r\/issues\/(\d+)\/comments$/))) return st.comments[m[1]] || [];
    if ((m = p.match(/^\/repos\/o\/r\/issues\/(\d+)\/events$/))) return st.events[m[1]] || [];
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
  const closing = ['Fixes https://github.com/o/r/issues/5', 'closes GH-5', 'Resolves o/r#5', 'fixed: #5', 'CLOSED #5', 'resolve\thttps://example.test/o/r/issues/5',
    'close github.com/o/r/issues/5', 'fix #5, fixes o/r#6 and resolves GH-7', 'Closes:#5', 'see x; Fixes  www.github.com/o/r/issues/5'];
  const refs = closing.map(plain);
  ok(closing.every((t) => CLOSES.test(t)) && refs.every((t) => !CLOSES.test(t)) && refs[0] === 'Fixes (ref) https://github.com/o/r/issues/5' && plain('Fix the header') === 'Fix the header' && plain('prefixes o/r#5').startsWith('prefixes o/r# 5'),
    `a closing keyword before any reference (#5, GH-5, owner/repo#5, a URL), any case, is neutralised; other words are left alone (${refs[7]})`);
  ok(/^Tier-3: authorized by card #3$/m.test(body([pr(1)], 'main', [], ['Tier-3: authorized by card #3'])) && !/\b(close[sd]?|fix(e[sd])?|resolve[sd]?)\s+#\d/i.test(body([pr(1, { title: 'closes #5' })], 'main', [])), 'the batch body carries the profile\'s standing lines, each at column 1');
  ok(headState([], [], []) === 'pending' && headState(green(), [], []) === 'green' && headState(red(), [], []) === 'red' && headState(green('other'), [], ['ci-ok']) === 'pending', 'a head with no check waits; a required check not yet reported waits');
  ok(isBatch(batchPr(50, [1])) && !isBatch({ ...batchPr(50, [1]), head: { ...batchPr(50, [1]).head, ref: 'feat' } }) && !isBatch(batchPr(50, [1]), 'other[bot]'), 'a batch is a land/* head with the marker, opened by the App when its login is known');
  ok(!isBatch({ ...batchPr(50, [1]), head: { ...batchPr(50, [1]).head, repo: { full_name: 'fork/r' } } }) && !isBatch({ ...batchPr(50, [1]), head: { ...batchPr(50, [1]).head, repo: null } }), 'a land/* head from another repository is no batch, even when the App\'s login is not known');
  ok(!isBatch({ ...batchPr(50, [1]), head: { ...batchPr(50, [1]).head, ref: 'land/redesign' } }) && isBatch({ ...batchPr(50, [1]), head: { ...batchPr(50, [1]).head, ref: 'land/20261223-090012' } }), 'a batch\'s head is a branch name this tool makes (land/<yyyymmdd-hhmm>[ss]), never a person\'s land/redesign');
  ok(stuckLimit(undefined) === 6 && stuckLimit('') === 6 && stuckLimit('abc') === 6 && stuckLimit('0') === 6 && stuckLimit('-2') === 6 && stuckLimit('2.5') === 2.5 && stuckLimit('12') === 12, 'LAND_STUCK_HOURS that is unset, empty, not a number or not above 0 means 6');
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
  const rec = w(f, 'POST', /\/issues\/2\/comments$/)[0]?.data.body || '';
  ok(rec.includes(`<!-- land-conflict: ${sha('h2')} on ${sha('main')} -->`), 'the conflict comment records the head and the default branch\'s head it conflicted at');
  const conflicted = (comments, extra = {}) => fake({ open: [pr(2, { labels: [{ name: 'land' }, { name: 'land-conflict' }] })], checks: { [sha('h2')]: green() }, conflicts: new Set([sha('h2')]), comments: { 2: comments }, ...extra });
  const mark = (head, base, login = 'hands[bot]') => [{ id: 77, user: { login }, body: `Left out.\n\n<!-- land-conflict: ${head} on ${base} -->` }];
  const still = conflicted(mark(sha('h2'), sha('main')));
  const r2 = await go(still);
  ok(r2.word === 'NOTHING' && still.writes.length === 0 && /#2 waits: it conflicted at/.test(r2.out), 'a conflict whose head and default branch have not moved since its comment: skipped, no branch made or deleted, nothing written');
  const moved = conflicted(mark(sha('h2'), sha('older')));
  const r3 = await go(moved);
  ok(r3.word === 'NOTHING' && w(moved, 'POST', /\/comments$/).length === 0 && w(moved, 'PATCH', /\/issues\/comments\/77$/)[0]?.data.body.includes(`<!-- land-conflict: ${sha('h2')} on ${sha('main')} -->`)
    && w(moved, 'DELETE', /\/git\/refs\/heads\/land\//).length === 1 && w(moved, 'POST', /\/pulls$/).length === 0, 'once the default branch moved it tries again; still conflicting, its comment is edited (not repeated), the empty branch deleted, no batch opened');
  const forged = conflicted(mark(sha('h2'), sha('main'), 'someone'));
  await go(forged);
  ok(w(forged, 'POST', /\/merges$/).length === 1, 'a conflict record written by anyone but the App does not hold a pull request back');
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
  const f = fake({ open: [pr(1), pr(2)], checks: { [sha('h1')]: green(), [sha('h2')]: green() }, refs: ['land/20261222-0800'] });
  const r = await go(f, { dry: true });
  ok(r.code === 0 && f.writes.length === 0 && f.gql.length === 0 && /would create branch/.test(r.out) && /would merge #1/.test(r.out) && /would batch Land: #1 #2/.test(r.out) && /would delete branch land\/20261222-0800/.test(r.out), '--dry prints the plan and writes nothing');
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

// --- the review's points (F1-F5) -------------------------------------------------------------------------------
{
  // a pull request reopened after its batch landed it, at the same commit: left alone, not closed again, in no batch
  const landed = batchPr(90, [1], { state: 'closed', merged_at: '2026-12-23T09:30:00Z', merge_commit_sha: sha('m90') });
  const f = fake({ open: [pr(1)], closed: [landed], checks: { [sha('h1')]: green() }, events: { 1: [{ event: 'closed', created_at: '2026-12-23T09:35:00Z' }, { event: 'reopened', created_at: '2026-12-23T09:40:00Z' }] } });
  const r = await go(f);
  ok(f.writes.length === 0 && r.word === 'NOTHING' && /#1 was reopened after batch #90 landed it/.test(r.out), 'a pull request reopened after its batch merged, at the commit it took: not commented on or closed again, and put in no batch');
  const early = fake({ open: [pr(1)], closed: [landed], checks: { [sha('h1')]: green() }, events: { 1: [{ event: 'reopened', created_at: '2026-12-22T09:40:00Z' }] } });
  await go(early);
  ok(w(early, 'PATCH', /\/pulls\/1$/)[0]?.data.state === 'closed', 'one reopened before the batch merged (or never) is still closed as landed');
}
{
  // 204: a head already on the default branch adds nothing
  const f = fake({ open: [pr(1), pr(2)], checks: { [sha('h1')]: green(), [sha('h2')]: green() }, already: new Set([sha('h1')]) });
  const r = await go(f);
  ok(r.word === 'OPENED' && /#1 is already on main \(nothing to merge\)/.test(r.out) && w(f, 'POST', /\/pulls$/)[0]?.data.title === 'Land: #1 #2', 'a head merge that answers 204 (nothing to merge) is said, and the batch still opens with the others');
  const all = fake({ open: [pr(1)], checks: { [sha('h1')]: green() }, already: new Set([sha('h1')]) });
  const r2 = await go(all);
  ok(r2.word === 'NOTHING' && w(all, 'POST', /\/pulls$/).length === 0 && w(all, 'DELETE', /\/git\/refs\/heads\/land\/20261223-1005$/).length === 1 && all.gql.length === 0, 'when no head adds a commit, no batch opens and the empty branch is deleted');
}
{
  // a land/* pull request with the marker, not opened by the App: neither an open batch nor a merged one
  const forgedOpen = { ...batchPr(90, [1]), user: { login: 'someone' }, head: { ...batchPr(90, [1]).head, ref: 'land/20261223-0900' } };
  const f = fake({ open: [pr(1), forgedOpen], checks: { [sha('h1')]: green(), [sha('b90')]: running() } });
  const r = await go(f);
  ok(r.word === 'OPENED' && w(f, 'POST', /\/pulls$/).length === 1 && w(f, 'DELETE', /\/git\/refs\//).length === 0, 'an open land/* pull request a person opened is not waited on as a batch (and its branch, an open head, is kept)');
  const forgedMerged = { ...batchPr(91, [1]), user: { login: 'someone' }, state: 'closed', merged_at: '2026-12-23T09:30:00Z', merge_commit_sha: sha('m91') };
  const g = fake({ open: [pr(1)], closed: [forgedMerged], checks: { [sha('h1')]: running() } });
  await go(g);
  ok(g.writes.length === 0, 'a merged land/* pull request a person opened closes nothing');
}
{
  // a closed batch that did not merge closes nothing
  const f = fake({ open: [pr(1), pr(2)], closed: [batchPr(90, [1, 2], { state: 'closed', merged_at: null })], checks: { [sha('h1')]: running(), [sha('h2')]: running() } });
  const r = await go(f);
  ok(f.writes.length === 0 && r.word === 'NOTHING', 'a batch closed without merging closes, comments on and unlabels none of its pull requests');
}
{
  // the profile's body lines: a bad one is dropped
  const f = fake({ open: [pr(1)], checks: { [sha('h1')]: green() }, landing: { batches: true, pr_body_lines: ['Tier-3: authorized by card #3', 'closes #9', 'Fixes https://github.com/o/r/issues/9', '<script>', 'x'.repeat(201), ' leading space', 42] } });
  await go(f);
  const b = w(f, 'POST', /\/pulls$/)[0]?.data.body || '';
  ok(/^Tier-3: authorized by card #3$/m.test(b) && !/closes #9|issues\/9|script|xxxx|leading space|^42$/m.test(b), 'of the profile\'s body lines only the safe ones reach the batch body (no closing keyword, marker, long line or non-text)');
}
{
  // required contexts decide, in a new batch and in an open one
  const f = fake({ required: ['ci-ok'], open: [pr(1), pr(2)], checks: { [sha('h1')]: green('other'), [sha('h2')]: [...green('ci-ok'), ...red('lint')] } });
  const r = await go(f);
  ok(r.word === 'OPENED' && w(f, 'POST', /\/merges$/).map((x) => x.data.head).join() === sha('h2') && /#1 waits: its checks have not all finished/.test(r.out), 'with a required check: a head without it waits, a head red only in another check goes in');
  const g = fake({ required: ['ci-ok'], open: [batchPr(90, [1])], checks: { [sha('b90')]: [...green('ci-ok'), ...red('lint')] }, refs: ['land/20261223-0900'] });
  ok((await go(g)).word === 'GREEN' && g.writes.length === 0, 'an open batch red only in a check that is not required is green');
}
{
  // only the tool's own branches are deleted, never a person's land/* or an open pull request's head
  const f = fake({ open: [pr(1), pr(2, { head: { ref: 'land/20261222-0700', sha: sha('h2'), repo: repoObj } })], checks: { [sha('h1')]: running(), [sha('h2')]: running() }, refs: ['land/redesign', 'land/20261222-0800', 'land/20261222-080001', 'land/20261222-0700', 'land/2026-x'] });
  await go(f);
  const gone = w(f, 'DELETE', /\/git\/refs\//).map((x) => x.path.replace(/^.*\/heads\//, ''));
  ok(gone.join() === 'land/20261222-0800,land/20261222-080001', `only land/<stamp> branches that head no open pull request are deleted (${gone.join(' ')})`);
}
{
  // LAND_STUCK_HOURS not a number: 6 hours, not never
  const was = process.env.LAND_STUCK_HOURS;
  process.env.LAND_STUCK_HOURS = 'six';
  const f = fake({ open: [batchPr(90, [1])], checks: { [sha('b90')]: running() }, refs: ['land/20261223-0900'] });
  const r = await pass(f.gh, R, { now: Date.parse('2026-12-23T16:00:01Z'), log: () => {}, bot: 'hands[bot]' });
  if (was === undefined) delete process.env.LAND_STUCK_HOURS; else process.env.LAND_STUCK_HOURS = was;
  ok(r.word === 'STUCK' && r.code === 1, 'a LAND_STUCK_HOURS that is not a number falls back to 6 hours');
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
  ok(wf.concurrency.group === 'hands-land' && String(wf.concurrency['cancel-in-progress']) === 'false', 'one group for every dispatch (one repository or all), so two passes never overlap, never cancelled part-way');
  const job = wf.jobs.land, step = job.steps.find((x) => x.id === 'land'), tok = job.steps.find((x) => x.id === 'token');
  ok(job.environment === 'hands' && step.env.ONLY === '${{ inputs.repo }}' && !/\$\{\{ inputs/.test(step.run) && /land\.mjs enrolled/.test(step.run) && /land\.mjs run --repo "\$r"/.test(step.run) && /kit\/\.harness\/tools\/land\.mjs/.test(step.run), 'it runs the pinned kit\'s land.mjs for the dispatched repository (through the environment only) or every enrolled one');
  ok(['contents', 'pull-requests', 'issues', 'workflows'].every((k) => tok.with[`permission-${k}`] === 'write') && tok.with['permission-checks'] === 'read' && tok.with['permission-statuses'] === 'read', 'its App token writes contents, pull requests, issues and workflows, and reads checks');
  const called = parseYaml(readFileSync(new URL('../.harness/templates/hands/hands-report.yml', import.meta.url), 'utf8'));
  const rank = { none: 0, read: 1, write: 2 };
  const need = [called.permissions || {}, ...Object.values(called.jobs).map((j) => j.permissions || {})].flatMap((p) => Object.entries(p));
  ok(need.every(([k, v]) => (rank[wf.jobs.report.permissions?.[k]] ?? 0) >= rank[v]) && wf.jobs.report.with.job === 'hands-land', 'its report job grants all hands-report declares');
  ok(/minute/.test(text) && /Cost \(O13\)/.test(text), 'its header names its cost in hosted minutes (O13)');
}
// --- finished work nobody labelled (K129) ----------------------------------------------------------------------
{
  const fin = (number, extra = {}) => pr(number, { labels: [], user: { login: 'me', id: 7 }, updated_at: '2026-12-23T07:00:00Z', body: `x\nReview: ${sha(`h${number}`).slice(0, 7)} PASS\n`, ...extra });
  const c = { base: 'main', repo: R, trusted: [7], now: NOW };
  ok(adoptable(fin(1), c), 'green work reviewed at its commit, by a trusted account, idle 2 hours: taken');
  const no = { 'a draft': { draft: true }, 'auto-merge on': { auto_merge: {} }, 'a hold label': { labels: [{ name: 'hold' }] }, 'a land-blocked label': { labels: [{ name: 'land-blocked' }] },
    'an account the profile does not name': { user: { login: 'me', id: 8 } }, 'a review of an older commit': { body: `Review: ${sha('old').slice(0, 7)} PASS` }, 'a review that did not pass': { body: `Review: ${sha('h1').slice(0, 7)} BLOCK` },
    'no review line': { body: 'Reviewed, PASS' }, 'touched 30 minutes ago': { updated_at: '2026-12-23T09:35:00Z' }, 'no activity time': { updated_at: undefined }, 'a fork': { head: { ref: 'x', sha: sha('h1'), repo: { full_name: 'fork/r' } } },
    'a later BLOCK-round line naming another commit': { body: `Review: ${sha('h1').slice(0, 7)} PASS\nReview: ${sha('h9').slice(0, 7)} PASS` } };
  for (const [what, x] of Object.entries(no)) ok(!adoptable(fin(1, x), c), `never taken: ${what}`);
  const s = (landing) => ({ open: [fin(3), fin(2), pr(1), fin(4)], checks: { [sha('h1')]: green(), [sha('h2')]: green(), [sha('h3')]: green(), [sha('h4')]: red() }, landing });
  const off = fake(s({ batches: true }));
  await go(off);
  ok(w(off, 'POST', /\/merges$/).length === 1 && w(off, 'POST', /\/labels$/).length === 0, 'a project that does not opt in: only the labelled one lands');
  const prof = { project: {}, trusted_actors: [{ id: 7, login: 'me' }], landing: { batches: true, adopt_reviewed: true } };
  const withProfile = (x) => { const call = x.gh.call; x.gh.call = async (m, p, d) => (m === 'GET' && p.startsWith(`/repos/${R}/contents/`) ? { content: Buffer.from(JSON.stringify(prof)).toString('base64') } : call(m, p, d)); return x; };
  const on = withProfile(fake(s({ batches: true })));
  const r = await go(on);
  ok(r.word === 'OPENED' && w(on, 'POST', /\/labels$/).map((x) => x.path.match(/issues\/(\d+)/)[1]).sort().join() === '2,3' && w(on, 'POST', /\/merges$/).map((x) => x.data.head).join() === [1, 2, 3].map((k) => sha(`h${k}`)).join(), 'opted in: the two green ones are labelled and land with the labelled one, oldest first; the red one is not touched');
  const again = withProfile(fake({ open: [fin(2)], checks: { [sha('h2')]: green() }, closed: [batchPr(90, [2], { state: 'closed', merged_at: '2026-12-22T09:30:00Z', merge_commit_sha: sha('m90') })] }));
  ok((await go(again)).word === 'NOTHING' && w(again, 'POST', /\/labels$/).length === 0, 'one a batch already landed at this commit, reopened by a person, is not taken again');
  const dry = withProfile(fake(s({ batches: true })));
  ok(/would label land on #2/.test((await go(dry, { dry: true })).out) && dry.writes.length === 0, '--dry says what it would label and writes nothing');
}
// --- a green batch that never merges (K129) ----------------------------------------------------------------------
{
  const done = (t) => [{ ...green()[0], completed_at: t }];
  const s = (t, extra) => fake({ open: [batchPr(90, [1], extra)], checks: { [sha('b90')]: done(t) }, refs: ['land/20261223-0900'] });
  const late = Date.parse('2026-12-23T16:30:01Z');
  const a = await go(s('2026-12-23T10:30:00Z'), { now: late });
  ok(a.word === 'STUCK' && a.code === 1 && /green 6 h/.test(a.out) && /a rule holds it/.test(a.out), 'green longer than LAND_STUCK_HOURS and not merged: STUCK, exit 1, naming what holds it');
  const b = await go(s('2026-12-23T12:00:00Z'), { now: late });
  ok(b.word === 'GREEN' && b.code === 0, 'a batch opened long ago whose checks went green 4 hours ago is not stuck: the clock starts at green');
  ok(settledAt([], []) === null && settledAt([{ completed_at: null }], [{ updated_at: '2026-12-23T10:00:00Z' }]) === Date.parse('2026-12-23T10:00:00Z'), 'when the checks settled is their latest finish; none known falls back to the batch\'s opening');
}
// --- database migrations land on their own (K132) ----------------------------------------------------------------
{
  const yes = ['supabase/migrations/20260101_a.sql', 'prisma/migrations/x/migration.sql', 'db/migrate/1_a.rb', 'src/main/resources/db/migration/V1__a.sql', 'app/Migrations/0001.py', 'alembic/versions/ab_c.py', 'drizzle/0001_a.sql', 'migrations/0002.js'];
  const no = ['src/migrationHelper.ts', 'docs/migrations.md', 'supabase/functions/a.ts', 'db/seed.sql', 'drizzle.config.ts', 'src/drizzle/schema.ts', undefined];
  ok(yes.every(isMigration) && no.every((f) => !isMigration(f)), 'the common migration folders are recognised, look-alike paths are not');
  const two = (extra = {}) => fake({ open: [pr(1), pr(2)], checks: { [sha('h1')]: green(), [sha('h2')]: green() }, files: { 1: ['src/a.ts'], 2: ['src/b.ts', 'supabase/migrations/1.sql'] }, ...extra });
  const f = two();
  const r = await go(f);
  ok(r.word === 'OPENED' && w(f, 'POST', /\/merges$/).map((x) => x.data.head).join() === sha('h1') && w(f, 'POST', /\/pulls$/)[0]?.data.title === 'Land: #1', 'a pull request with a migration stays out of the batch; the rest land');
  ok(w(f, 'POST', /\/issues\/2\/labels$/)[0]?.data.labels[0] === 'land-migration' && w(f, 'DELETE', /\/issues\/2\/labels\/land$/).length === 1 && w(f, 'POST', /\/issues\/2\/comments$/)[0]?.data.body.includes('`supabase/migrations/1.sql`'), 'it is labelled land-migration, loses land, and one comment names the file');
  const mute = two({ failWrite: (m, p) => p.endsWith('/issues/2/comments') });
  const q = await go(mute);
  ok(q.code === 1 && w(mute, 'DELETE', /\/issues\/2\/labels\/land$/).length === 0 && !w(mute, 'POST', /\/merges$/).some((x) => x.data.head === sha('h2')), 'a failed comment leaves land on, so the next pass says it, and still does not batch it');
  for (const [what, file] of [['renamed out of migrations/', { filename: 'old/1.sql', previous_filename: 'db/migrations/1.sql' }], ['on the second page of files', 'db/migrations/9.sql']]) {
    const files = typeof file === 'string' ? [...Array.from({ length: 100 }, (_, i) => `src/${i}.ts`), file] : [file];
    const g = fake({ open: [pr(2)], checks: { [sha('h2')]: green() }, files: { 2: files } });
    ok((await go(g)).word === 'NOTHING' && w(g, 'POST', /\/(merges|git\/refs)$/).length === 0, `a migration ${what} is found`);
  }
  const big = fake({ open: [pr(2)], checks: { [sha('h2')]: green() }, files: { 2: Array.from({ length: 3000 }, (_, i) => `src/${i}.ts`) } });
  const b = await go(big);
  ok(b.word === 'NOTHING' && big.writes.length === 0 && /could not all be read/.test(b.out), 'more files than GitHub lists: it waits, nothing written');
  const pushed = fake({ open: [pr(2)], checks: { [sha('h2')]: green() }, details: { 2: pr(2, { head: { ref: 'feat-2', sha: sha('newer'), repo: repoObj } }) } });
  ok((await go(pushed)).word === 'NOTHING' && pushed.writes.length === 0, 'a head that moved while its files were read waits');
  const own = fake({ open: [pr(2, { labels: [], user: { login: 'me', id: 7 }, updated_at: '2026-12-23T07:00:00Z', body: `Review: ${sha('h2').slice(0, 7)} PASS` })], checks: { [sha('h2')]: green() }, files: { 2: ['db/migrate/1.rb'] } });
  const call = own.gh.call;
  own.gh.call = async (m, p, d) => (m === 'GET' && p.startsWith(`/repos/${R}/contents/`) ? { content: Buffer.from(JSON.stringify({ trusted_actors: [{ id: 7 }], landing: { batches: true, adopt_reviewed: true } })).toString('base64') } : call(m, p, d));
  const a = await go(own);
  ok(a.word === 'NOTHING' && own.writes.length === 0 && /#2 not taken in: it carries a database migration/.test(a.out), 'adopt_reviewed never labels one land');
}
console.log(`test-land: ${n} cases held`);
