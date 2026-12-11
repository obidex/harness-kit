#!/usr/bin/env node
// test-landed — merged is not landed (C13, K106), offline: the merge commit's own push runs decide, and a note
// that reports a merge carries its landing.
//
//   node tools/test-landed.mjs        exit 0 = every case held

import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unproven, claimProblem, verdict, refOf, landing } from '../.harness/tools/landed.mjs';

let n = 0;
const ok = (cond, what) => { n++; if (!cond) { console.log(`test-landed: FAIL ${n}. ${what}`); process.exit(1); } console.log(`test-landed: ok ${n}. ${what}`); };

// --- the note check ---------------------------------------------------------------------------------
const claims = ['PR #12 merged.', 'app#411 merged a341688', 'kit 0.91.3 MERGED ae9b7a6, tag v0.91.3', 'merged as abc123', 'Both PRs were merged this morning', 'PR #5 was merged', 'PR #12 merged, CI green', 'checks passed, merged #12', '#4 not merged; #5 merged', '#4 not merged yet, #5 merged abc', 'PR #9 merged after CI passed', '#5 merged abc; #6 merged def, main CI green', '#5 merged abc, not landed yet', '#5 merged abc, will run landed.mjs later', 'kit 0.92.0 merged'];
for (const c of claims) ok(unproven(c).length === 1, `a merge reported with no landing is caught: "${c}"`);
const proven = ['PR #12 merged, main CI green (run 48455407285)', 'app#411 merged a341688; ci-ok success on main', 'PR #5 merged; merge commit ci-ok passed', 'merged ae9b7a6, LANDED: GREEN o/x#1',
  'merged 37d9a7f (main CI not checked)', 'merged; landed RED, fix card #5 open', 'merged 89ef82b, checks on main still running', 'merged abc, green on main'];
for (const c of proven) ok(unproven(c).length === 0, `a merge reported with its landing (or "not checked") passes: "${c}"`);
const notClaims = ['not merged yet', 'unmerged branch left', 'auto-merge is on; it will be merged when checks pass', 'close #5 once merged', 'nothing merged today', 'the update PR, after it is merged, lands the tools', 'Is it merged?', 'blocked until #7 is merged', 'hasn\'t merged', 'Merged: none', 'no PR merged', '0 merged', 'the merged-PR list', 'will be auto-merged once checks pass', 'once the review passes it is merged by the gate'];
for (const c of notClaims) ok(unproven(c).length === 0, `a line that reports no merge passes: "${c}"`);
const many = unproven('# State\n- #5 merged abc\n- #6 merged def, main CI green\n- #7 not merged\n- #8 merged ghi');
ok(many.length === 2 && many[0].line === 2 && many[1].line === 5, 'each line is judged alone, with its line number');
ok(claimProblem('merged as abc') .includes('landed.mjs') && claimProblem('merged as abc').includes('main CI not checked') && claimProblem('merged, main CI green') === '',
  'the refusal names the fix: the tool that prints the landing, or "main CI not checked" said on purpose');

// --- the verdict ------------------------------------------------------------------------------------
const run = (name, conclusion, extra = {}) => ({ name, event: 'push', head_branch: 'main', status: conclusion ? 'completed' : 'in_progress', conclusion, workflow_id: name, created_at: '2026-12-11T00:00:00Z', html_url: `https://gh.test/${name}`, ...extra });
ok(verdict([run('ci', 'success'), run('guard', 'skipped')], 'main').word === 'GREEN', 'every push run on the commit passed (skipped counts as passed): GREEN');
ok(verdict([run('ci', 'success'), run('guard', 'failure')], 'main').word === 'RED', 'one failed run: RED, naming it');
ok(verdict([run('ci', 'success'), run('guard', 'cancelled')], 'main').word === 'RED', 'a cancelled run is not a pass: RED');
ok(verdict([run('ci', 'success'), run('guard', null)], 'main').word === 'RUNNING', 'a run still going: RUNNING, never green');
ok(verdict([], 'main').word === 'NONE', 'no run yet: NONE, never green');
ok(verdict([run('ci', 'success', { event: 'pull_request' })], 'main').word === 'NONE', 'a pull request\'s own runs prove the candidate, not what landed: they do not count');
ok(verdict([run('ci', 'success', { head_branch: 'other' })], 'main').word === 'NONE', 'a push run on another branch does not count');
ok(verdict([run('ci', 'failure', { created_at: '2026-12-11T00:00:00Z' }), run('ci', 'success', { created_at: '2026-12-11T01:00:00Z' })], 'main').word === 'GREEN', 'the newest run of each workflow counts: a re-run that passed turns it GREEN');
ok(verdict([run('ci', 'failure', { id: 9 }), run('ci', 'success', { id: 3 })], 'main').word === 'RED', 'two runs of one workflow at the same time: the higher id (the newer) counts, whatever the order GitHub lists them in');
ok(refOf('o/app#411')?.pr === 411 && refOf('o/app#411')?.repo === 'o/app' && refOf('#411') === null && refOf('app 411') === null, 'a reference is owner/name#N');

// --- reading GitHub, through the command line -------------------------------------------------------
const state = { prs: {}, runs: {}, down: false };
const srv = createServer((q, s) => {
  const u = new URL(q.url, 'http://x');
  const send = (code, body) => { s.writeHead(code, { 'content-type': 'application/json' }); s.end(JSON.stringify(body)); };
  if (state.down) return send(500, { message: 'down' });
  let m;
  if ((m = u.pathname.match(/^\/repos\/o\/r\/pulls\/(\d+)$/))) return state.prs[m[1]] ? send(200, state.prs[m[1]]) : send(404, { message: 'Not Found' });
  if (u.pathname === '/repos/o/r/actions/runs') { const w = state.runs[u.searchParams.get('head_sha')] || []; return send(200, { total_count: state.total || w.length, workflow_runs: w }); }
  if (u.pathname === '/repos/o/r') return send(200, { default_branch: 'main' });
  if ((m = u.pathname.match(/^\/repos\/o\/r\/commits\/(\w+)$/))) return send(200, { sha: m[1] === 'eeeeeee' ? 'eeeeeee5555' : m[1] });
  send(404, { message: 'Not Found' });
});
await new Promise((d) => srv.listen(0, '127.0.0.1', d));
const env = { ...process.env, GITHUB_API_URL: `http://127.0.0.1:${srv.address().port}`, GH_TOKEN: 'T', HARNESS_GH_RETRY_MS: '0' };
const cli = (args) => new Promise((d) => execFile(process.execPath, [new URL('../.harness/tools/landed.mjs', import.meta.url).pathname, ...args], { env }, (e, out, err) => d({ code: e ? e.code : 0, out: out + err })));
state.prs['1'] = { state: 'closed', merged_at: '2026-12-11T00:00:00Z', merge_commit_sha: 'aaaaaaa1111', base: { ref: 'main' } };
state.prs['2'] = { state: 'closed', merged_at: '2026-12-11T00:00:00Z', merge_commit_sha: 'bbbbbbb2222', base: { ref: 'main' } };
state.prs['3'] = { state: 'open', merged_at: null, merge_commit_sha: 'ccc', base: { ref: 'main' } };
state.prs['4'] = { state: 'closed', merged_at: '2026-12-11T00:00:00Z', merge_commit_sha: 'ddddddd4444', base: { ref: 'main' } };
state.runs.aaaaaaa1111 = [run('ci-ok', 'success', { head_sha: 'aaaaaaa1111' }), run('ci-ok', 'success', { event: 'pull_request', head_branch: 'feature', head_sha: 'aaaaaaa1111' })];
state.runs.bbbbbbb2222 = [run('ci-ok', 'failure', { head_sha: 'bbbbbbb2222' })];
const g = await cli(['o/r#1']);
ok(g.code === 0 && /^LANDED: GREEN o\/r#1 aaaaaaa on main: ci-ok success \(https:\/\/gh\.test\/ci-ok\)$/m.test(g.out), `a merged PR whose merge commit passed on main: GREEN, exit 0 (${g.out.trim()})`);
const r = await cli(['o/r#1', 'o/r#2']);
ok(r.code === 1 && /LANDED: GREEN o\/r#1/.test(r.out) && /LANDED: RED o\/r#2 bbbbbbb on main: ci-ok failure/.test(r.out), 'one red landing among two: both lines, exit 1');
const nm = await cli(['--repo', 'o/r', '--pr', '3']);
ok(nm.code === 1 && /LANDED: NOT MERGED o\/r#3 \(open\)/.test(nm.out), 'an open PR is NOT MERGED, exit 1');
const none = await cli(['o/r#4']);
ok(none.code === 1 && /LANDED: NONE o\/r#4 ddddddd on main: no push run/.test(none.out), 'a merge with no push run yet is NONE, exit 1: never read as green');
state.runs.eeeeeee5555 = [run('ci', 'success', { head_sha: 'eeeeeee5555' })];
const sha = await cli(['--repo', 'o/r', '--sha', 'eeeeeee']);
ok(sha.code === 0 && /LANDED: GREEN o\/r eeeeeee on main/.test(sha.out), 'a commit pushed to the default branch is read the same way, a short id resolved to the full one first');
state.runs.ddddddd4444 = [run('ci-ok', 'success', { head_sha: 'ffffff' })];
ok(/LANDED: NONE o\/r#4/.test((await cli(['o/r#4'])).out), 'a run for another commit never counts, even if GitHub returned it');
state.runs.ddddddd4444 = Object.assign([run('ci-ok', 'success', { head_sha: 'ddddddd4444' })], {});
state.total = 250;
state.prs['5'] = { state: 'closed', merged_at: 'x', merge_commit_sha: 'ddddddd4444', base: {} };
const nob = await cli(['o/r#5']);
ok(nob.code === 1 && /LANDED: UNKNOWN o\/r#5: GitHub gave no base branch/.test(nob.out), 'no base branch: UNKNOWN, never a reading of every branch');
state.total = 0;
state.prs['6'] = { state: 'closed', merged_at: 'x', merge_commit_sha: 'ddddddd4444', base: { ref: 'main' } };
state.total = 250;
const cut = await cli(['o/r#6']);
ok(cut.code === 1 && /LANDED: UNKNOWN o\/r#6: 250 runs on that commit, more than one page read/.test(cut.out) && !/GREEN/.test(cut.out), 'more runs on the commit than one page: UNKNOWN, never green on a page that may hide a red run');
state.total = 0;
ok((await cli(['infra 4'])).code === 2 && (await cli([])).code === 2 && (await cli(['--repo', 'o/r', '--pr', 'x'])).code === 2, 'a bad reference is a usage error, exit 2');
state.down = true;
const down = await cli(['o/r#1']);
ok(down.code === 3 && /LANDED: UNKNOWN o\/r#1: GitHub could not be read/.test(down.out) && !/GREEN/.test(down.out), 'GitHub down: UNKNOWN, exit 3, never green');
state.down = false;
const dir = mkdtempSync(join(tmpdir(), 'landed-'));
writeFileSync(join(dir, 'note.md'), '- #5 merged abc\n- #6 merged def, main CI green\n');
const c1 = await cli(['claims', '--file', join(dir, 'note.md')]);
ok(c1.code === 1 && /LANDED: CLAIM line 1: - #5 merged abc/.test(c1.out) && !/line 2/.test(c1.out), 'claims names each line that reports a merge with no landing, exit 1');
ok((await cli(['claims', '--note', 'merged def, landed GREEN'])).code === 0, 'claims passes a note whose merges carry their landing');
// the in-process reader, with a client that fails like ghClient
ok((await landing(async () => { throw new Error('GET answered 404'); }, { repo: 'o/r', pr: 9 }).catch((e) => e.message)) === 'GET answered 404', 'a failed read throws: the caller says UNKNOWN, never a word of its own');
srv.close();
console.log(`test-landed: ${n} cases held`);
