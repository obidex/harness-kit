#!/usr/bin/env node
// test-metrics — the agent metrics (K034, .harness/metrics.md) against a stand-in GitHub API.
//
//   node tools/test-metrics.mjs        exit 0 = every case held

import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { reviewRounds, isAgent, hasMarker, measure, render, satGreen, doneLine, answered, passVerdict, draftSpans, judged, settled } from '../.harness/tools/metrics.mjs';

let n = 0;
const ok = (cond, what) => { n++; if (!cond) { console.log(`test-metrics: FAIL ${n}. ${what}`); process.exit(1); } console.log(`test-metrics: ok ${n}. ${what}`); };
const kit = new URL('..', import.meta.url).pathname;
const NOW = Date.parse('2026-11-07T00:00:00Z');
const ago = (h) => new Date(NOW - h * 3600000).toISOString();
const D = 24;

// --- pure parts
const r = reviewRounds(['Round 1: 3 blocks (a, b, c).\n- Round 2: **2 blocks** (x).\nRound 3: VERIFIED FIXED, no blocks', 'Round 2 had 2 blocks', 'Round 1 had three blocks']);
ok(r.get(1) === 3 && r.get(2) === 2 && r.get(3) === 0 && r.size === 3, 'review rounds: digits, words, bold and "no blocks"; a round repeated in another text counts once');
ok(reviewRounds(['no review here', 'we blocked round trips']).size === 0, 'text without a round line records no review');
ok(isAgent({ performed_via_github_app: { slug: 'claude' } }, ['claude']) && isAgent({ body: '<!-- claude-projects-attribution: {} -->' }, ['claude']) && !isAgent({ body: 'hi' }, ['claude']), 'an agent item: made through the agent app, or carrying the attribution marker');
ok(hasMarker('x <!-- inbox -->') && !hasMarker('plain'), 'a hidden marker marks a tool write');
const run = (start, done, conclusion = 'success') => ({ status: done ? 'completed' : 'in_progress', conclusion: done ? conclusion : null, started_at: start, completed_at: done });
const T = (min) => new Date(NOW + min * 60000).toISOString();
ok(satGreen([run(T(0), T(5)), run(T(0), T(12))], T(52)) === 40, 'sat green: from the last check to finish green to the merge, in minutes (K069)');
const cr = (c) => ({ status: 'completed', conclusion: c });
ok(passVerdict([cr('success'), cr('cancelled')]) === null && passVerdict([cr('failure'), cr('cancelled')]) === false && passVerdict([cr('success'), cr('skipped')]) === true && passVerdict([cr('stale')]) === null && passVerdict([]) === null, 'first pass: a cancelled or stale run judges nothing (the next commit is read), a failed one is red (K091)');
ok(satGreen([run(T(0), T(5)), run(T(0), T(12), 'failure')], T(52)) === null, 'sat green: a failed check at the merge is no green time');
{ // K122: what a cancelled run leaves behind
  const c = (suite, name, conclusion, s, e) => ({ name, conclusion, status: 'completed', started_at: T(s), completed_at: T(e), check_suite: { id: suite } });
  const old = [c(1, 'ci', 'cancelled', 0, 3), c(1, 'ci-ok', 'failure', 4, 4)];
  const v = (rs, spans = []) => passVerdict(judged(settled(rs), spans));
  ok(v([...old, c(2, 'ci', 'success', 3, 9), c(2, 'ci-ok', 'success', 10, 10)]) === true && v([...old, c(2, 'ci', 'failure', 3, 9), c(2, 'ci-ok', 'failure', 10, 10)]) === false,
    'first pass: a cancelled run and its failed ci-ok judge nothing beside the newer run on the same commit, which decides (fails without K122)');
  ok(v(old) === null && v([...old, c(2, 'guard', 'success', 0, 1)]) === null, 'first pass: with no newer run on the commit it judges nothing, so the next commit is read');
  ok(v([c(1, 'leg-a', 'failure', 0, 3), c(1, 'leg-b', 'cancelled', 0, 3), c(1, 'ci-ok', 'failure', 4, 4)]) === false && v([c(1, 'lint', 'failure', 0, 1), ...old, c(2, 'ci', 'success', 3, 9), c(2, 'ci-ok', 'success', 10, 10)]) === false,
    'first pass: a failure that came before the cancel (a matrix leg that cancels the rest) is still red');
  ok(v([...old, c(2, 'ci', 'success', 3, 9), c(2, 'ci-ok', 'success', 10, 10)], [[-Infinity, NOW + 3 * 60000]]) === true, 'first pass: a draft-time run cancelled by "ready" leaves no red behind either');
}
// draft-first PRs (K112): a run that read the PR as a draft judged nothing
const at = (min) => Date.parse(T(min)), ev = (event, min) => ({ event, created_at: T(min) });
ok(JSON.stringify(draftSpans([ev('labeled', 1), ev('ready_for_review', 3), ev('convert_to_draft', 5), ev('ready_for_review', 9)])) === JSON.stringify([[-Infinity, at(3)], [at(5), at(9)]]), 'draft spans: opened as a draft until the first ready, and each convert-to-draft until the next ready');
ok(JSON.stringify(draftSpans([ev('convert_to_draft', 4), ev('ready_for_review', 6)])) === JSON.stringify([[at(4), at(6)]]) && draftSpans([ev('labeled', 1)]).length === 0 && draftSpans(null).length === 0, 'draft spans: a PR opened ready and drafted later was not a draft before; none for a PR never a draft');
const spans = draftSpans([ev('ready_for_review', 5)]);
const dr = run(T(0), T(4), 'failure'), rr = run(T(6), T(8)), late = run(T(2), T(7), 'failure'), nostart = { status: 'completed', conclusion: 'failure', completed_at: T(4) };
ok(judged([dr, rr, late, nostart, run(T(6), null)], spans).length === 1 && judged([dr, rr, late, nostart, run(T(6), null)], spans)[0] === rr, 'judged: a run started while a draft (or finished then, with no start time) is left out, and one not finished');
const again = draftSpans([ev('ready_for_review', 5), ev('convert_to_draft', 10), ev('ready_for_review', 20)]);
ok(judged([run(T(12), T(14), 'failure'), run(T(6), T(8))], again).length === 1 && passVerdict(judged([run(T(12), T(14), 'failure')], again)) === null, 'judged: a run while converted back to draft judges nothing either');
ok(judged([dr, rr], []).length === 2 && passVerdict(judged([dr], spans)) === null && passVerdict(judged([dr, rr], spans)) === true, 'judged: with no draft time every finished run counts; a commit with only draft runs judges nothing');
ok(satGreen([run(T(0), T(5)), run(T(1), null)], T(52)) === null && satGreen([run(T(0), T(60))], T(52)) === null, 'sat green: a check still running, or finishing after the merge, is no green time');
ok(satGreen([run(T(0), T(5)), run(T(70), T(75), 'failure')], T(52)) === 47, 'sat green: a run that started after the merge is left out');
const named = (name, ...a) => ({ ...run(...a), name });
ok(satGreen([named('ci', T(0), T(3), 'cancelled'), named('ci', T(2), T(12)), named('guard', T(0), T(5))], T(52)) === 40, 'sat green: a run replaced by a newer run of the same check (cancelled) does not count');
ok(satGreen([named('ci', T(0), T(12)), named('audit', T(0), T(5), 'failure')], T(52)) === null, 'sat green: a PR merged beside a red check of another name is not measured');
ok(satGreen([], T(52)) === null && satGreen([run(T(0), T(5))], null) === null, 'sat green: no checks, or no merge time, is not measured');

// answered, not closed (roadmap#204): a DONE line, or State done, on an open inbox request
ok(doneLine('RESULT x\nDONE — shipped') && doneLine('notes\n\nDONE') && doneLine('**DONE** — y') && doneLine('> DONE: z'), 'a DONE line: `DONE —`, a last line `DONE`, bold or quoted');
ok(doneLine('- DONE — x') && doneLine('## DONE — x') && doneLine('DONE. shipped') && doneLine('DONE, merged') && doneLine('DONE (merged)') && doneLine('DONE - x'), 'a DONE line: a bullet, a heading, a full stop, a comma, a bracket, a spaced hyphen');
ok(!doneLine('DONE-when: the check is green'), 'not a DONE line: a card\'s DONE-when field');
ok(!doneLine('Not DONE yet') && !doneLine('WAITING ON the ERP — DONE soon') && !doneLine('DONEs counted') && !doneLine('done — lower case is prose'), 'not a DONE line: DONE inside a line, a longer word, lower case');
const bot = { login: 'github-actions[bot]', type: 'Bot' };
ok(answered({ body: 'x' }, [{ user: { login: 'own' }, body: 'DONE — x' }, { user: bot, body: 'Queued for the coordinator' }]), 'answered: the newest comment no bot wrote says DONE; a bot line after it does not hide it');
ok(answered({ body: '- **State:** done\n- **Evidence:** x' }, []), 'answered: the body\'s State line says done');
ok(!answered({ body: '- **State:** working' }, [{ user: { login: 'own' }, body: 'DONE — part 1' }, { user: { login: 'own' }, body: 'Part 2 started' }]), 'not answered: a DONE followed by newer work from a person');
ok(!answered({ body: 'x' }, []), 'not answered: no comment and no done State');

// --- a stand-in GitHub
const issues = [
  { number: 1, title: 'Feature', user: { login: 'own' }, performed_via_github_app: { slug: 'claude' }, created_at: ago(60), updated_at: ago(40), pull_request: { merged_at: ago(48) }, body: 'x' },
  { number: 2, title: 'Fix', user: { login: 'own' }, created_at: ago(30), updated_at: ago(20), pull_request: { merged_at: ago(24) }, body: '<!-- claude-projects-attribution: {"github_login":"own"} -->\nbody' },
  { number: 3, title: 'Bump x', user: { login: 'dependabot[bot]' }, created_at: ago(50), updated_at: ago(30), pull_request: { merged_at: ago(30) }, body: 'bump' },
  { number: 4, title: 'Revert "Feature"', user: { login: 'own' }, created_at: ago(70), updated_at: ago(60), pull_request: { merged_at: ago(65) }, body: 'Reverts #1' },
  { number: 5, title: 'Old', user: { login: 'own' }, performed_via_github_app: { slug: 'claude' }, created_at: ago(300), updated_at: ago(10), pull_request: { merged_at: ago(10 * D) }, body: 'x' },
  { number: 6, title: 'Please fix', user: { login: 'own' }, created_at: ago(24), updated_at: ago(24), body: 'please fix' },
  { number: 7, title: 'Card', user: { login: 'own' }, performed_via_github_app: { slug: 'claude' }, created_at: ago(24), updated_at: ago(24), body: 'card' },
];
const open = [
  { number: 10, updated_at: ago(48), pull_request: {}, draft: false, labels: [] },
  { number: 11, updated_at: ago(48), pull_request: {}, draft: true, labels: [] },
  { number: 12, updated_at: ago(72), labels: [{ name: 'card' }] },
  { number: 13, updated_at: ago(72), labels: [{ name: 'bug' }] },
  { number: 14, updated_at: ago(1), labels: [{ name: 'risk:3' }] },
  { number: 15, updated_at: ago(30), labels: [{ name: 'inbox' }] },
  { number: 16, updated_at: ago(1), labels: [{ name: 'inbox' }], comments: 2, body: '- **State:** working' },
  { number: 17, updated_at: ago(1), labels: ['inbox'], comments: 0, body: '- **State:** done' },
  { number: 18, updated_at: ago(1), labels: [{ name: 'inbox' }], comments: 1, body: 'x' },
  { number: 19, updated_at: ago(1), labels: [{ name: 'card' }], comments: 1, body: 'x' },
];
const issueComments = {
  16: [{ user: { login: 'own' }, body: 'RESULT · …\nDONE' }, { user: { login: 'github-actions[bot]', type: 'Bot' }, body: 'Queued' }],
  18: [{ user: { login: 'own' }, body: '**blocked**: waits on the ERP' }],
  19: [{ user: { login: 'own' }, body: 'DONE — a card, not a request' }],
};
const comments = [
  { user: { login: 'own' }, created_at: ago(24), body: 'ok, go' },
  { user: { login: 'own' }, performed_via_github_app: { slug: 'claude' }, created_at: ago(24), body: 'agent' },
  { user: { login: 'own' }, created_at: ago(24), body: '<!-- inbox state=queued -->\nwake' },
  { user: { login: 'someone' }, created_at: ago(24), body: 'hi' },
  { user: { login: 'own' }, created_at: ago(8 * D), body: 'old but edited' },
];
const events = [
  { event: 'reopened', created_at: ago(48), issue: { number: 6 } },
  { event: 'closed', created_at: ago(49), issue: { number: 6 } },
  { event: 'reopened', created_at: ago(9 * D), issue: { number: 9 } },
];
const pulls = {
  1: { body: 'Round 1: 2 blocks\nRound 2: no blocks', merge_commit_sha: 'm1', head: { sha: 'a2' }, commits: ['a1', 'a2'], comments: [{ body: 'Round 2 had 1 block' }], reviews: [{ state: 'CHANGES_REQUESTED', body: 'see round 1' }] },
  2: { body: 'no review', merge_commit_sha: 'm2', head: { sha: 'b2' }, commits: ['b1', 'b2'], comments: [], reviews: [{ state: 'CHANGES_REQUESTED', body: '' }, { state: 'APPROVED', body: '' }] },
};
const checks = { a1: [{ status: 'completed', conclusion: 'failure' }], a2: [{ status: 'completed', conclusion: 'success', started_at: ago(49), completed_at: ago(49) }], b1: [], b2: [{ status: 'completed', conclusion: 'success' }, { status: 'completed', conclusion: 'skipped' }, { status: 'in_progress', conclusion: null }] };
const runs = { m1: [{ status: 'completed', conclusion: 'failure' }], m2: [{ status: 'completed', conclusion: 'success' }] };
// o/d: the ERP's draft-first PRs (K112): ci-ok fails a draft on purpose; the PR is judged from its first run after ready
const dIssues = [11, 12, 13, 14].map((number) => ({ number, user: { login: 'own' }, performed_via_github_app: { slug: 'claude' }, created_at: ago(40), updated_at: ago(10), pull_request: { merged_at: ago(12) }, body: 'x' }));
const dPulls = {
  11: { commits: ['d1', 'd2'], events: [{ event: 'ready_for_review', created_at: ago(29) }] },
  12: { commits: ['d3'], events: [{ event: 'ready_for_review', created_at: ago(29) }] },
  13: { commits: ['d4'], events: [] },
  14: { commits: ['e1', 'e2', 'e3', 'e4', 'e5', 'e6', 'e7'], events: [{ event: 'ready_for_review', created_at: ago(29) }] },
};
const dChecks = {
  d1: [{ name: 'ci-ok', status: 'completed', conclusion: 'failure', started_at: ago(31), completed_at: ago(30) }],
  d2: [{ name: 'ci-ok', status: 'completed', conclusion: 'success', started_at: ago(21), completed_at: ago(20) }],
  d3: [{ name: 'lint', status: 'completed', conclusion: 'failure', started_at: ago(32), completed_at: ago(31) }, { name: 'ci-ok', status: 'completed', conclusion: 'failure', started_at: ago(28), completed_at: ago(27) }],
  d4: [{ name: 'ci-ok', status: 'completed', conclusion: 'failure', started_at: ago(31), completed_at: ago(30) }],
  ...Object.fromEntries(['e1', 'e2', 'e3', 'e4', 'e5', 'e6'].map((c) => [c, [{ name: 'ci-ok', status: 'completed', conclusion: 'failure', started_at: ago(35), completed_at: ago(34) }]])),
  e7: [{ name: 'ci-ok', status: 'completed', conclusion: 'success', started_at: ago(21), completed_at: ago(20) }],
};
function draftRepo(p, u, send) {
  let m;
  if (p === '/repos/o/d/issues') return send(200, u.searchParams.get('state') === 'open' ? [] : dIssues);
  if (p === '/repos/o/d/issues/comments' || p === '/repos/o/d/issues/events') return send(200, []);
  if ((m = p.match(/^\/repos\/o\/d\/pulls\/(\d+)$/))) return send(200, { body: '', merge_commit_sha: null, head: { sha: dPulls[m[1]].commits.at(-1) } });
  if ((m = p.match(/^\/repos\/o\/d\/pulls\/(\d+)\/commits$/))) return send(200, dPulls[m[1]].commits.map((sha) => ({ sha })));
  if ((m = p.match(/^\/repos\/o\/d\/issues\/(\d+)\/events$/))) return send(200, dPulls[m[1]].events);
  if (/^\/repos\/o\/d\/(issues\/\d+\/comments|pulls\/\d+\/reviews)$/.test(p)) return send(200, []);
  if ((m = p.match(/^\/repos\/o\/d\/commits\/(\w+)\/check-runs$/))) return send(200, { check_runs: dChecks[m[1]] });
  return send(404, { message: 'no route' });
}
const seen = [];
const server = createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  seen.push({ path: u.pathname, auth: req.headers.authorization });
  const send = (code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
  const p = u.pathname;
  if (p.startsWith('/repos/o/bad/')) return send(500, { message: 'down' });
  if (u.searchParams.get('page') && u.searchParams.get('page') !== '1') return send(200, p.endsWith('/check-runs') ? { check_runs: [] } : []);
  if (p === '/repos/o/r/issues') return send(200, u.searchParams.get('state') === 'open' ? open : issues.filter((i) => Date.parse(i.updated_at) >= Date.parse(u.searchParams.get('since'))));
  if (p === '/repos/o/r/issues/comments') return send(200, comments);
  if (p === '/repos/o/r/issues/events') return send(200, events);
  let m;
  if ((m = p.match(/^\/repos\/o\/r\/pulls\/(\d+)$/))) return send(200, pulls[m[1]]);
  if ((m = p.match(/^\/repos\/o\/r\/pulls\/(\d+)\/commits$/))) return send(200, pulls[m[1]].commits.map((sha) => ({ sha })));
  if ((m = p.match(/^\/repos\/o\/r\/issues\/(\d+)\/comments$/))) return send(200, pulls[m[1]] ? pulls[m[1]].comments : issueComments[m[1]] || []);
  if ((m = p.match(/^\/repos\/o\/r\/issues\/(\d+)\/events$/))) return send(200, []);
  if (p.startsWith('/repos/o/d/')) return draftRepo(p, u, send);
  if ((m = p.match(/^\/repos\/o\/r\/pulls\/(\d+)\/reviews$/))) return send(200, pulls[m[1]].reviews);
  if ((m = p.match(/^\/repos\/o\/r\/commits\/(\w+)\/check-runs$/))) return send(200, { check_runs: checks[m[1]] });
  if (p === '/repos/o/r/actions/runs') return send(200, { workflow_runs: runs[u.searchParams.get('head_sha')] || [] });
  send(404, { message: 'no route' });
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
process.env.GITHUB_API_URL = `http://127.0.0.1:${server.address().port}`;
process.env.GH_TOKEN = 'T';

const m = await measure('o/r', { now: NOW, days: 7, owner: 'own' });
ok(m.errors.length === 0 && m.partial.length === 0, 'a readable repository has no errors and no partial listings');
ok(m.agentPrsMerged === 2, 'agent PRs merged: the app-made and the marked PR; not the bot, the person\'s revert, or a merge before the window');
ok(m.firstPass.measured === 2 && m.firstPass.green === 1 && m.firstPass.rate === 0.5, 'first pass: #1 red on its first commit (green later does not count); #2 judged on its first commit with finished checks');
const d = await measure('o/d', { now: NOW, days: 7, owner: 'own' });
ok(d.errors.length === 0 && d.firstPass.measured === 4 && d.firstPass.green === 2, 'first pass, draft-first (K112): a draft\'s red run before ready judges nothing (green after ready); a red run after ready is red even beside a draft-time run; a PR never a draft keeps its first run; a draft PR is read past five draft-only commits');
ok(m.reviewBlocks.reviewedPrs === 2 && m.reviewBlocks.blocks === 4 && m.reviewBlocks.perReviewedPr === 2, 'review blocks: round lines from body and comments (2 + 1), a changes-requested review not counted again; a PR with no round line counts its changes-requested review (1)');
ok(m.satGreen.measured === 1 && m.satGreen.medianMinutes === 60 && m.satGreen.over === 1 && m.satGreen.overPrs.join() === '1', 'sat green: #1 sat an hour green before it merged; #2 had a check still running and is not measured');
ok(m.falseDone.total === 3 && m.falseDone.mainRed.join() === '1' && m.falseDone.reverted.join() === '4' && m.falseDone.reopened.join() === '6', 'false DONEs: main red at the merge commit, a merged revert, an issue reopened in the window (not one reopened before it)');
ok(m.stalls.count === 3 && m.stalls.items.join() === '10,12,15', 'stalls: idle non-draft PRs and card/inbox/risk issues over 24 h; not drafts, other labels or fresh items');
ok(m.answeredOpen.count === 2 && m.answeredOpen.items.join() === '16,17', 'answered, not closed: an open inbox request whose newest person-written comment says DONE, or whose State is done; not a blocked one, one with no comments, or a card');
ok(m.ownerTouches.count === 3 && m.ownerTouches.perWeek === 3, 'owner touches: the revert PR, the issue and the plain comment; not app-made, marked, other people\'s or older writes');
ok(seen.every((s) => s.auth === 'Bearer T'), 'every read carries the token');

// K122: --now in the past ends the window there; a bot's reopen of a card the counted red PR names is the same false DONE
const past = await measure('o/r', { now: NOW - 36 * 3600000, days: 7, owner: 'own' });
ok(past.agentPrsMerged === 1 && past.falseDone.reopened.join() === '6' && past.ownerTouches.count === 2, 'an earlier --now leaves out what merged, reopened or was written after it (fails without K122)');
events.unshift({ event: 'reopened', created_at: ago(40), issue: { number: 8 }, actor: { login: 'github-actions[bot]', type: 'Bot' } }, { event: 'reopened', created_at: ago(40), issue: { number: 7 }, actor: { login: 'github-actions[bot]', type: 'Bot' } });
pulls[1].body += '\nCloses #8';
const twice = await measure('o/r', { now: NOW, days: 7, owner: 'own' });
ok(twice.falseDone.total === 4 && twice.falseDone.reopened.join() === '7,6' && twice.falseDone.mainRed.join() === '1', 'a red main and the bot\'s reopen of the card its PR names count once; any other reopen still counts');

const noOwner = await measure('o/r', { now: NOW, days: 7 });
ok(noOwner.ownerTouches === null && noOwner.errors.some((e) => /no --owner/.test(e)), 'without --owner, owner touches are "?" with the reason, never a zero');
const bad = await measure('o/bad', { now: NOW, days: 7 });
ok(bad.satGreen === null && bad.agentPrsMerged === null && bad.firstPass === null && bad.falseDone === null && bad.stalls === null && bad.answeredOpen === null && bad.ownerTouches === null && bad.errors.length >= 3, 'an unreadable repository gives null metrics with errors, never zeros');
const md = render([m, bad]);
ok(/\| o\/r \| 2 \| 50% \(1\/2\) \| 2 \(4 in 2\) \| 60 min, 1 of 1 over 30 \| 3 \| 3 \| 2 \| 3 \|/.test(md) && /\| Answered, not closed \|/.test(md), 'Markdown: one row of counts per repository');
ok(/\| o\/bad \| \? \| \? \| \? \| \? \| \? \| \? \| \? \| \? \|/.test(md) && /o\/bad: issues: GET \/repos\/o\/bad\/issues: HTTP 500/.test(md), 'Markdown: "?" for what could not be read, and why');
ok(!/Feature|Please fix|someone|ok, go/.test(md), 'Markdown for a public page carries no titles, bodies or other people\'s names');

// the CLI: exit 0 with something read, 1 with nothing
const cli = (...a) => new Promise((ok) => { const c = spawn(process.execPath, [join(kit, '.harness/tools/metrics.mjs'), ...a], { env: process.env }); let out = ''; c.stdout.on('data', (d) => { out += d; }); c.on('close', (code) => ok({ code, out })); });
let res = await cli('--repo', 'o/r', '--repo', 'o/bad', '--owner', 'own', '--now', '2026-11-07T00:00:00Z');
ok(res.code === 0 && /\| o\/r \| 2 \|/.test(res.out), 'CLI: a page with one readable repository exits 0');
res = await cli('--repo', 'o/bad', '--now', '2026-11-07T00:00:00Z');
ok(res.code === 1, 'CLI: nothing readable exits 1');
res = await cli('--repo', 'o/r', '--json', '--owner', 'own', '--now', '2026-11-07T00:00:00Z');
ok(res.code === 0 && JSON.parse(res.out)[0].firstPass.green === 1, 'CLI: --json gives the full detail');
res = await cli('--repo', 'not a repo');
ok(res.code === 2, 'CLI: a malformed repository name is refused');
ok((await cli('--repo', 'o/r', '--now', 'soon')).code === 2, 'CLI: --now that is no time is refused');

server.close();
console.log(`test-metrics: OK · ${n} cases`);
