#!/usr/bin/env node
// test-guard — the supply-chain floor (K030): harness-guard, its trusted-author check, and the audit's
// A17-A22 checks, offline.
//
//   node tools/test-guard.mjs        exit 0 = every case held

import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { execFile, execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { verdict, agentConfig, localState, WEB_FLOW_ID, DEPENDABOT_ID, judgeFindings, cleanBaseMerges, weakens, records, gateMode, gateLines } from '../.harness/tools/guard.mjs';
import { parseYaml, gh, ghPages } from '../.harness/tools/lib.mjs';

const kit = new URL('..', import.meta.url).pathname;
let n = 0;
const ok = (cond, what) => { n++; if (!cond) { console.log(`test-guard: FAIL ${n}. ${what}`); process.exit(1); } console.log(`test-guard: ok ${n}. ${what}`); };

// --- which paths are agent configuration -------------------------------------------------------------
const paths = ['CLAUDE.md', 'AGENTS.md', 'apps/web/CLAUDE.md', '.claude/settings.json', '.claude/skills/x/SKILL.md', 'pkg/.claude/hooks/a.sh',
  '.harness/core.md', '.mcp.json', '.claude-plugin/plugin.json', 'plugins/tools/hooks/register.js', '.githooks/pre-commit', '.husky/pre-push',
  '.github/workflows/harness-guard.yml', '.github/dependabot.yml', '.gitleaks.toml'];
ok(agentConfig(paths).length === paths.length, 'every agent-loaded or agent-run path counts (entry files, .claude, .harness, MCP, plugins, hooks)');
ok(agentConfig(['src/app.js', 'docs/CLAUDE.md.bak', 'README.md', 'docs/.github/x', 'notCLAUDE.md', 'tools/.harnessy']).length === 0, 'ordinary files do not count');

// --- the verdict ---------------------------------------------------------------------------------------
const owner = { id: 144545793, login: 'owner' }, app = { id: 999, login: 'hands[bot]' }, stranger = { id: 5, login: 'stranger' };
const trusted = [owner, app];
const c = (sha, author, committer = author) => ({ sha, author, committer });
const base = { pr: { user: owner }, commits: [c('a1', owner)], files: ['.claude/settings.json'], trusted };
ok(verdict(base).untrusted.length === 0, 'the owner changing agent configuration passes');
ok(verdict({ ...base, pr: { user: app }, commits: [c('b1', app)] }).untrusted.length === 0, 'the hands App (a kit update) passes');
ok(verdict({ ...base, pr: { user: stranger } }).untrusted.some((u) => u.includes('opened by stranger (5)')), 'a PR opened by another account fails');
ok(verdict({ ...base, commits: [c('a1', owner), c('c2', stranger)] }).untrusted.some((u) => u.includes('c2') && u.includes('authored')), 'one untrusted commit among trusted ones fails');
ok(verdict({ ...base, commits: [c('d3', null)] }).untrusted.some((u) => u.includes('cannot link')), 'a commit GitHub cannot link to an account fails');
ok(verdict({ ...base, commits: [c('e4', owner, { id: WEB_FLOW_ID, login: 'web-flow' })] }).untrusted.length === 0, 'GitHub web-flow committing for a trusted author (update-branch, squash) passes');
ok(verdict({ ...base, commits: [c('f5', stranger, { id: WEB_FLOW_ID, login: 'web-flow' })] }).untrusted.length > 0, 'web-flow does not launder an untrusted author');
ok(verdict({ ...base, commits: [c('g6', owner, stranger)] }).untrusted.some((u) => u.includes('committed by stranger')), 'an untrusted committer fails');
ok(verdict({ ...base, pr: { user: stranger }, files: ['src/a.js'] }).untrusted.length === 0, 'anyone may change ordinary files: only agent configuration is guarded');
ok(verdict({ ...base, pr: { user: { id: '144545793', login: 'owner' } } }).untrusted.length > 0, 'an ID is compared as a number, never as text');
const dep = { id: DEPENDABOT_ID, login: 'dependabot[bot]' }, flow = { id: WEB_FLOW_ID, login: 'web-flow' };
ok(verdict({ pr: { user: dep }, commits: [c('d1', dep, flow)], files: ['.github/workflows/ci.yml', 'package-lock.json'], trusted }).untrusted.length === 0, 'Dependabot moving action pins passes (A18 needs it)');
ok(verdict({ pr: { user: dep }, commits: [c('d1', dep, flow)], files: ['.github/workflows/ci.yml', '.claude/settings.json'], trusted }).untrusted.length > 0, 'Dependabot touching anything else of agent configuration fails');
ok(verdict({ pr: { user: dep }, commits: [c('d1', dep, flow), c('d2', stranger)], files: ['.github/workflows/ci.yml'], trusted }).untrusted.length > 0, 'a Dependabot PR with someone else\'s commit on it fails');
ok(verdict({ pr: { user: stranger }, commits: [c('d1', dep, flow)], files: ['.github/workflows/ci.yml'], trusted }).untrusted.length > 0, 'Dependabot commits in a PR someone else opened are not trusted');
const off = verdict({ ...base, pr: { user: stranger }, trusted: undefined });
ok(!off.configured && off.untrusted.length === 0 && off.touched.length === 1, 'a profile without trusted_actors is reported as not configured, never as trusted');


// --- judge (K084): a change cannot touch its own judge ---------------------------------------------------
const H = 'abcdef1234567890abcdef1234567890abcdef12', OLD = '1111111aaaaaaa';
const cm = (sha, id = 7) => ({ sha, author: id === null ? null : { id, login: 'u' }, commit: { author: { name: id === null ? 'x' : 'u', email: id === null ? 'x@x' : 'u@e.com' } } });
const jp = (body, extra = {}) => ({ head: { sha: H }, body, user: { type: 'User' }, ...extra });
const testPatch = '@@ -1,4 +1,3 @@\n ok(a === 1, \'one\');\n-ok(b === 2, \'two\');\n-expect(c).toBe(3);\n+// relaxed\n';
let j = judgeFindings({ pr: jp(''), files: [{ filename: 'src/a.js', patch: '+x' }, { filename: 'tools/test-a.mjs', patch: testPatch }], commits: [cm(H)] });
ok(j.weakened.join() === 'tools/test-a.mjs' && j.judge.length === 1 && /removes checks/.test(j.judge[0]), 'judge: a planted change that removes assertions from its own test is caught');
j = judgeFindings({ pr: jp(`Fix.\n\nReview: ${H.slice(0, 7)} PASS (round 2)`), files: [{ filename: 'tools/test-a.mjs', patch: testPatch }], commits: [cm(H)] });
ok(j.judge.length === 0, 'judge: the same change with a review that passed its head passes');
j = judgeFindings({ pr: jp(`Review: ${OLD.slice(0, 7)} PASS`), files: [{ filename: '.claude/agents/reviewer.md', patch: '-x\n+y' }], commits: [cm(OLD + 'b'.repeat(26)), cm(H)] });
ok(j.judge.length === 1 && /older commit/.test(j.judge[0]) && /a new commit voids it/.test(j.judge[0]), 'judge: a pass on an old commit does not cover the new head');
// K139: a clean merge of the base keeps a pass; any other new commit still voids it
{
  const d = mkdtempSync(join(tmpdir(), 'merge-'));
  const git = (...a) => execFileSync('git', ['-C', d, '-c', 'user.name=t', '-c', 'user.email=t@e.invalid', '-c', 'commit.gpgsign=false', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  const commit = (file, text) => { writeFileSync(join(d, file), text); git('add', '-A'); git('commit', '-qm', file); return git('rev-parse', 'HEAD'); };
  git('init', '-qb', 'main'); commit('a', '1');
  git('checkout', '-qb', 'work'); const reviewed = commit('b', '1');
  git('checkout', '-q', 'main'); const base = commit('c', '1');
  git('checkout', '-q', 'work'); git('merge', '-q', '--no-ff', '--no-edit', 'main'); const merged = git('rev-parse', 'HEAD');
  ok(cleanBaseMerges(git, reviewed, merged, base), 'judge: a clean merge of the base keeps the review');
  const judged = (head, keep) => judgeFindings({ pr: jp(`Review: ${reviewed.slice(0, 7)} PASS`, { head: { sha: head } }), files: [{ filename: 'REVIEW.md' }], commits: [cm(reviewed), cm(head)], onlyBaseMerges: keep }).judge.length;
  ok(judged(merged, (f, h) => cleanBaseMerges(git, f, h, base)) === 0 && judged(merged, () => false) === 1, 'judge: that pass covers the merge commit, and only through the check');
  writeFileSync(join(d, 'b'), 'edited in the merge'); git('commit', '-qa', '--amend', '--no-edit');
  ok(!cleanBaseMerges(git, reviewed, git('rev-parse', 'HEAD'), base), 'judge: a hand edit inside the merge commit voids the review');
  git('reset', '-q', '--hard', merged); const later = commit('d', '1');
  ok(!cleanBaseMerges(git, reviewed, later, base), 'judge: a new commit after the merge voids the review');
  ok(!cleanBaseMerges(git, reviewed, merged, reviewed), 'judge: a merge of something not on the base voids the review');
  rmSync(d, { recursive: true, force: true });
}
j = judgeFindings({ pr: jp(`Review: ${H.slice(0, 7)} BLOCK`), files: [{ filename: 'REVIEW.md' }], commits: [cm(H)] });
ok(j.judge.length === 1 && /BLOCK/.test(j.judge[0]), 'judge: a BLOCK on the head is not a pass');
j = judgeFindings({ pr: jp(`\`\`\`\nReview: ${H.slice(0, 7)} PASS\n\`\`\``), files: [{ filename: '.harness/profile.json' }], commits: [cm(H)] });
ok(j.touched.join() === '.harness/profile.json' && j.judge.length === 1, 'judge: the gates\' own profile is a judge, and a review line inside a code block does not count');
ok(['REVIEW.md', 'apps/x/AGENTS.md', 'CLAUDE.md', '.claude/agents/r.md', '.github/workflows/ci.yml', '.gitleaks.toml'].every((f) => judgeFindings({ pr: jp(''), files: [{ filename: f }], commits: [] }).touched.length === 1), 'judge: review rules, rulebooks, reviewer agents, CI and the secret scan config are judges');
ok(judgeFindings({ pr: jp(''), files: [{ filename: 'src/a.js', patch: '-ok(1)\n+ok(2)' }, { filename: 'docs/x.md' }], commits: [cm(H)] }).judge.length === 0, 'judge: ordinary code, even with assertion-like lines, is not a judge');
ok(weakens({ filename: 'e2e/a.verify.ts', status: 'removed', deletions: 40 }) === 40 && weakens({ filename: 'x.test.js', patch: '-expect(a)\n+expect(b)' }) === 0 && weakens({ filename: 'x.test.js', deletions: 3 }) === 1 && weakens({ filename: 'tests/run.sh', patch: '-  exit 1' }) === 1, 'judge: a deleted test counts, an assertion swapped for another does not, an unread patch with deletions counts once');
j = judgeFindings({ pr: jp('', { user: { type: 'Bot' } }), files: [{ filename: '.github/workflows/harness-guard.yml' }, { filename: '.github/workflows/ci.yml' }], commits: [cm(H)], kitManaged: ['.github/workflows/harness-guard.yml'] });
ok(j.touched.join() === '.github/workflows/ci.yml' && j['pre-pr'].length === 0, 'judge: a bot\'s kit update is not asked to review kit-managed files nor for a Ran line; a non-kit file still is');
j = judgeFindings({ pr: jp('', { user: { type: 'Bot' } }), files: [{ filename: '.harness/kit.lock.json' }, { filename: '.harness/tools/guard.mjs' }, { filename: '.harness/tools/brand-new.mjs', status: 'added' }, { filename: '.harness/profile.json' }], commits: [cm(H)], kitManaged: ['.harness/tools/guard.mjs'] });
ok(j.touched.join() === '.harness/profile.json', 'judge (review round 2): a kit update\'s lock and newly added tools are not flagged; the profile still is');
j = judgeFindings({ pr: jp(''), files: [{ filename: '.github/workflows/harness-guard.yml' }], commits: [cm(H)], kitManaged: ['.github/workflows/harness-guard.yml'] });
ok(j.touched.length === 1, 'judge: a person editing a kit-managed workflow by hand is judged');
j = judgeFindings({ pr: jp(''), files: [{ filename: 'src/a.js' }], commits: [cm('c0ffee0' + 'a'.repeat(33), null), cm(H)] });
ok(j.identity.length === 1 && /c0ffee0/.test(j.identity[0]) && /x@x/.test(j.identity[0]), 'identity: a commit with no GitHub identity (the x <x@x> co-author of website #1017) is caught');
ok(judgeFindings({ pr: jp(`Ran: ${H.slice(0, 9)} lint test OK`), files: [], commits: [cm(H)] })['pre-pr'].length === 0, 'pre-pr: a Ran line naming one of its commits passes');
ok(judgeFindings({ pr: jp(`Ran: ${OLD.slice(0, 7)} test OK`), files: [], commits: [cm(H)] })['pre-pr'].length === 1 && judgeFindings({ pr: jp(`Ran: ${H.slice(0, 7)} test FAILED`), files: [], commits: [cm(H)] })['pre-pr'].length === 1, 'pre-pr: a Ran line for a commit not in the PR, or without OK, does not count');
ok(weakens({ filename: 'a.test.js', patch: '-ok(x === 1)\n+ok(true)' }) > 0 && weakens({ filename: 'a.test.js', patch: '-it(\'a\', f)\n+it.skip(\'a\', f)' }) > 0 && weakens({ filename: 'src/old.js', previous_filename: 'tests/old.test.js', status: 'renamed' }) > 0, 'judge (review round 1): ok(true), it.skip and a test renamed out of the test paths count as weakening');
ok(['.harness/tools/guard.mjs', '.harness/kit.lock.json', '.claude/settings.json', 'web/vitest.config.ts', 'playwright.config.ts'].every((f) => judgeFindings({ pr: jp(''), files: [{ filename: f }], commits: [] }).touched.length === 1), 'judge (review round 1): the guard\'s own code, the kit lock, settings and test-runner configs are judges');
ok(records(`~~~\nReview: ${H.slice(0, 7)} PASS\n~~~\n<!-- Review: ${H.slice(0, 7)} PASS -->\n    Review: ${H.slice(0, 7)} PASS\n\`\`\`\nReview: ${H.slice(0, 7)} PASS`).reviews.length === 0 && records(`Review: ${H.slice(0, 7)} PASS-with-blocks`).reviews.length === 0 && records(`Ran: ${H.slice(0, 7)} test FAILED, not OK`).ran.length === 0, 'records (review round 1): ~~~ fences, HTML comments, indented code and an unclosed fence hide nothing; PASS-with-blocks and FAILED ... OK do not count');
ok(records('- **Review:** `abc1234` pass\nRan: abc1234 test OK').reviews[0].verdict === 'PASS' && gateMode({}, 'judge') === 'observe' && gateMode({ gates: { judge: 'enforce', identity: 'bogus' } }, 'identity') === 'observe' && gateMode({ gates: { judge: 'enforce' } }, 'judge') === 'enforce', 'records read the usual line shapes; an unset or unknown mode is observe');

// --- local Claude Code state is never committed (roadmap #125 A2) ---------------------------------------
ok(localState([{ filename: '.claude/settings.local.json', status: 'added' }, { filename: 'src/.claude/settings.local.json', status: 'modified' }, { filename: 'CLAUDE.local.md', status: 'added' }]).length === 3, 'settings.local.json (at any depth) and CLAUDE.local.md count as local state');
ok(localState([{ filename: '.claude/settings.local.json', status: 'removed' }, { filename: '.claude/settings.json', status: 'modified' }, { filename: 'docs/settings.local.json', status: 'added' }]).length === 0, 'removing local state, the shared settings.json and look-alikes outside .claude pass');
ok(localState([{ filename: '.claude/settings.local.json', previous_filename: 'notes.json', status: 'renamed' }]).length === 1 && localState([{ filename: 'notes.json', previous_filename: '.claude/settings.local.json', status: 'renamed' }]).length === 0, 'renaming into local state fails; renaming it away passes');

// --- the command, against a fake GitHub ------------------------------------------------------------
const files = (k) => Array.from({ length: k }, (_, i) => ({ filename: i === 0 ? '.claude/settings.json' : `src/f${i}.js` }));
let state = {};
const heads = [];
const srv = await new Promise((done) => {
  const s = createServer((req, res) => {
    heads.push(req.headers);
    const u = new URL(req.url, 'http://x');
    const send = (code, data) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
    const page = Number(u.searchParams.get('page') || 1);
    const slice = (l) => l.slice((page - 1) * 100, page * 100);
    if (u.pathname === '/repos/o/r/pulls/2') { const b = state.bodies[Math.min(state.reads++, state.bodies.length - 1)]; return send(200, { body: b }); }
    if (u.pathname === '/repos/o/r/pulls/3') return send(200, { head: { sha: H }, body: state.body, user: { type: 'User', id: 7 }, commits: state.commits.length });
    if (u.pathname === '/repos/o/r/pulls/3/files') return send(200, slice(state.files));
    if (u.pathname === '/repos/o/r/pulls/3/commits') return send(200, slice(state.commits));
    if (u.pathname === '/repos/o/r/pulls/3/reviews') return send(200, slice(state.reviews || []));
    if (u.pathname === '/repos/o/r/actions/workflows/harness-guard.yml/runs') return send(200, { workflow_runs: [{ id: 5, created_at: '2026-12-02T00:00:00Z' }] });
    if (u.pathname === '/repos/o/r/actions/runs/5/jobs') return send(200, { jobs: [{ id: 6, name: 'harness-guard' }, { id: 7, name: 'other' }] });
    if (u.pathname === '/repos/o/r/actions/jobs/6/logs') { res.writeHead(200, { 'content-type': 'text/plain' }); return res.end('2026-12-02T00:00:01Z guard-gate: {"gate":"identity","mode":"observe","repo":"o/r","pr":4,"sha":"abc","why":"commit x has no GitHub identity"}\n2026-12-02T00:00:02Z guard-gate: {"gate":"stamp","mode":"enforce","pr":4,"sha":"abc","why":"no stamp","escaped":true}\n2026-12-02T00:00:03Z echo guard-gate: not json\n'); }
    const cr = u.pathname.match(/^\/repos\/o\/r\/commits\/([0-9a-f]+)\/check-runs$/);
    if (cr) return send(200, { check_runs: (state.guardFails || []).includes(cr[1]) && u.searchParams.get('check_name') === 'harness-guard' ? [{ name: 'harness-guard', conclusion: 'failure' }] : [] });
    if (u.pathname === '/repos/o/r/pulls/1') return send(200, { user: state.user, commits: state.total ?? state.commits.length });
    if (u.pathname === '/repos/o/r/pulls/1/files') return send(200, slice(state.files));
    if (u.pathname === '/repos/o/r/pulls/1/commits') return send(200, slice(state.commits.slice(0, 250))); // GitHub lists at most 250
    return send(404, {});
  });
  s.listen(0, '127.0.0.1', () => done(s));
});
const dir = mkdtempSync(join(tmpdir(), 'guard-'));
const profile = join(dir, 'profile.json');
writeFileSync(profile, JSON.stringify({ trusted_actors: trusted }));
const run = (args) => new Promise((done) => execFile(process.execPath, [join(kit, '.harness/tools/guard.mjs'), 'agent-config', '--repo', 'o/r', '--pr', '1', ...args],
  { env: { ...process.env, GITHUB_API_URL: `http://127.0.0.1:${srv.address().port}`, GH_TOKEN: 't', GITHUB_STEP_SUMMARY: '' } }, (err, stdout, stderr) => done({ code: err ? err.code : 0, stdout, stderr })));
state = { user: owner, files: files(3), commits: [c('a1', owner)] };
let r = await run(['--profile', profile]);
ok(r.code === 0 && /trusted/.test(r.stdout), 'command: a trusted PR passes');
state = { user: stranger, files: files(3), commits: [c('a1', stranger)] };
r = await run(['--profile', profile]);
ok(r.code === 1 && /FAIL/.test(r.stdout), 'command: an untrusted PR touching .claude fails the check');
state = { user: stranger, files: [{ filename: 'src/a.js', previous_filename: 'CLAUDE.md' }], commits: [c('a1', stranger)] };
r = await run(['--profile', profile]);
ok(r.code === 1, 'command: renaming CLAUDE.md away counts as changing it');
state = { user: owner, files: files(250), commits: [c('a1', owner), c('h7', stranger)] };
r = await run(['--profile', profile]);
ok(r.code === 1 && /h7/.test(r.stdout), 'command: every page of files is read, and the second commit is judged');
state = { user: stranger, files: files(3), commits: [c('a1', stranger)] };
r = await run(['--profile', join(dir, 'none.json')]);
ok(r.code === 0 && /::warning::/.test(r.stdout), 'command: without a profile the guard warns and passes (not adopted yet)');
state = { user: owner, files: files(3), commits: [...Array.from({ length: 259 }, (_, i) => c(`x${i}`, owner)), c('z9', stranger)] };
r = await run(['--profile', profile]);
ok(r.code === 1 && /260 commits but GitHub listed 250/.test(r.stdout + r.stderr), 'command: a PR longer than the 250 commits GitHub lists is refused, never judged in part');
state = { user: owner, files: [{ filename: '.claude/settings.local.json', status: 'added' }], commits: [c('a1', owner)] };
r = await run(['--profile', profile]);
ok(r.code === 1 && /local Claude Code state/.test(r.stdout), 'command: committed settings.local.json fails even from a trusted account');
// judge (K084): observe warns and passes; enforce fails; the mode comes from the base profile
const runJudge = (prof) => new Promise((done) => execFile(process.execPath, [join(kit, '.harness/tools/guard.mjs'), 'judge', '--repo', 'o/r', '--pr', '3', '--profile', prof],
  { env: { ...process.env, GITHUB_API_URL: `http://127.0.0.1:${srv.address().port}`, GH_TOKEN: 't', GITHUB_STEP_SUMMARY: '' } }, (err, stdout, stderr) => done({ code: err ? err.code : 0, stdout, stderr })));
const enforced = join(dir, 'enforce.json');
writeFileSync(enforced, JSON.stringify({ gates: { judge: 'enforce', identity: 'enforce', 'pre-pr': 'enforce' } }));
state = { body: `Review: ${OLD.slice(0, 7)} PASS\nRan: ${H.slice(0, 7)} test OK`, files: [{ filename: 'tools/test-a.mjs', patch: testPatch }], commits: [cm(H)] };
r = await runJudge(profile);
ok(r.code === 0 && /::warning title=harness-guard judge \(observe\)::would block/.test(r.stdout) && /^guard-gate: \{"gate":"judge","mode":"observe"/m.test(r.stdout), 'judge command: in observe a stale review warns, logs one parseable line, and passes');
r = await runJudge(enforced);
ok(r.code === 1 && /FAIL judge/.test(r.stdout), 'judge command: in enforce the same pull request (a pass on an old commit) cannot merge');
state = { body: `Review: ${H.slice(0, 7)} PASS\nRan: ${H.slice(0, 7)} test OK`, files: [{ filename: 'tools/test-a.mjs', patch: testPatch }], commits: [cm(H)] };
r = await runJudge(enforced);
ok(r.code === 1 && /account other than its author/.test(r.stdout), 'judge command (second review of 0ff0bb4): in enforce the author\'s own "Review: <head> PASS" line is not enough');
state.reviews = [{ state: 'APPROVED', commit_id: OLD + 'b'.repeat(26), user: { id: 9 } }, { state: 'APPROVED', commit_id: H, user: { id: 7 } }];
r = await runJudge(enforced);
ok(r.code === 1, 'judge command: in enforce an approval of an older commit, or the author approving their own head, does not count');
state.reviews.push({ state: 'APPROVED', commit_id: H, user: { id: 9 } });
r = await runJudge(enforced);
ok(r.code === 0 && /judge \(enforce\) passes/.test(r.stdout), 'judge command: in enforce another account\'s approval of the head merges');
writeFileSync(join(dir, 'off.json'), JSON.stringify({ gates: { judge: 'off', identity: 'off', 'pre-pr': 'off', stamp: 'off' } }));
state = { body: '', files: [{ filename: 'REVIEW.md' }], commits: [cm(H, null)] };
r = await runJudge(join(dir, 'off.json'));
ok(r.code === 0 && /judge is off/.test(r.stdout) && !/guard-gate:/.test(r.stdout), 'judge command: off checks nothing');

// log (K088): the observe log, read from harness-guard's job logs, before a gate is enforced
ok(gateLines('t guard-gate: {"gate":"judge","why":"w"}\nt guard-gate: {broken\nt other').length === 1, 'gateLines reads only the guard\'s own parseable lines');
const runLog = (args) => new Promise((done) => execFile(process.execPath, [join(kit, '.harness/tools/guard.mjs'), 'log', '--repo', 'o/r', '--since', '2026-12-01', ...args],
  { env: { ...process.env, GITHUB_API_URL: `http://127.0.0.1:${srv.address().port}`, GH_TOKEN: 't', GITHUB_STEP_SUMMARY: '' } }, (err, stdout, stderr) => done({ code: err ? err.code : 0, stdout, stderr })));
r = await runLog([]);
ok(r.code === 0 && /1 harness-guard run\(s\) since 2026-12-01, 1 log\(s\) read, 2 finding\(s\)/.test(r.stdout) && /- identity: 1 finding\(s\) on 1 pull request\(s\) \(observe\)/.test(r.stdout) && /- stamp: .*1 passed flagged/.test(r.stdout), 'log: counts each gate\'s findings by pull request and names the flagged passes');
r = await runLog(['--gate', 'identity', '--json']);
ok(JSON.parse(r.stdout).length === 1, 'log --gate --json keeps one gate');

// stamp (K088): every change says how it was verified; enforce gates take a written reason and let the third try pass, flagged
const P1 = '1'.repeat(40), P2 = '2'.repeat(40);
const stampOn = join(dir, 'stamp.json');
writeFileSync(stampOn, JSON.stringify({ gates: { judge: 'enforce', identity: 'off', 'pre-pr': 'off', stamp: 'enforce' } }));
state = { body: 'no stamp here', files: [{ filename: 'src/a.js' }], commits: [cm(H)] };
r = await runJudge(profile);
ok(r.code === 0 && /harness-guard stamp \(observe\)::would block: the description has no `Verified:/.test(r.stdout), 'stamp: a change with no Verified line warns in observe (the default) and passes');
r = await runJudge(stampOn);
ok(r.code === 1 && /FAIL stamp/.test(r.stdout), 'stamp: in enforce a change with no Verified line cannot merge');
for (const k of ['verify', 'rehearsal', 'review', 'none']) {
  state.body = `Verified: ${H.slice(0, 7)} ${k} what was run`;
  r = await runJudge(stampOn);
  ok(r.code === 0 && /stamp \(enforce\) passes/.test(r.stdout), `stamp: "Verified: <sha> ${k}" passes`);
}
state.body = 'Verified: 0000000 verify old'; r = await runJudge(stampOn);
ok(r.code === 1, 'stamp: a Verified line naming no commit of the pull request does not count');
state.body = '```\nVerified: ' + H.slice(0, 7) + ' verify\n```'; r = await runJudge(stampOn);
ok(r.code === 1, 'stamp: a Verified line inside a code block does not count');
state = { body: 'Gate-reason: stamp: the stand-in has no screen', files: [{ filename: 'src/a.js' }], commits: [cm(P1), cm(P2), cm(H)], guardFails: [P1] };
r = await runJudge(stampOn);
ok(r.code === 1 && /FAIL stamp: .*its written reason: the stand-in has no screen/.test(r.stdout) && /"reason":"the stand-in has no screen"/.test(r.stdout), 'escape: a written reason is logged with the block, and does not unblock it');
state.body = 'Gate-reason: stamp: x ##[debug] and ::error::y';
r = await runJudge(stampOn);
ok(r.code === 1 && !/##\[/.test(r.stdout) && !/::error::/.test(r.stdout) && /^guard-gate: \{"gate":"stamp"/m.test(r.stdout), 'escape (review of 490aefe): a written reason cannot turn a log line into a workflow command, so it cannot hide its own finding');
state.guardFails = [P1, P2];
r = await runJudge(stampOn);
ok(r.code === 0 && /passed after two blocks, flagged/.test(r.stdout) && /"escaped":true/.test(r.stdout), 'escape: after two blocks on earlier commits the third passes, flagged in the log');
state = { body: '', files: [{ filename: 'REVIEW.md' }], commits: [cm(P1), cm(P2), cm(H)], guardFails: [P1, P2] };
r = await runJudge(stampOn);
ok(r.code === 1 && /FAIL judge/.test(r.stdout) && !/"gate":"judge"[^\n]*"escaped"/.test(r.stdout), 'escape: the judge gate never passes by escape (its way out is another account\'s review)');
// pr-body (O09, K044): the live description must carry no Claude footer
const runBody = (extra = []) => new Promise((done) => execFile(process.execPath, [join(kit, '.harness/tools/guard.mjs'), 'pr-body', '--repo', 'o/r', '--pr', '2', ...extra],
  { env: { ...process.env, GITHUB_API_URL: `http://127.0.0.1:${srv.address().port}`, GH_TOKEN: 't', GITHUB_STEP_SUMMARY: '' } }, (err, stdout, stderr) => done({ code: err ? err.code : 0, stdout, stderr })));
const FOOT = 'Fix.\n\n---\n_Generated by [Claude Code](https://claude.ai/code/session_1)_';
state = { bodies: ['Fix the thing.\n\n_Requested by **Jahjah**_'], reads: 0 };
r = await runBody(['--wait', '0']);
ok(r.code === 0, 'pr-body: a description without a footer passes');
state = { bodies: [FOOT], reads: 0 };
r = await runBody(['--wait', '0']);
ok(r.code === 1 && /Generated by/.test(r.stdout), 'pr-body: a description ending in "Generated by Claude Code" fails');
state = { bodies: ['Fix.\n\nCo-authored-by: Claude <noreply@anthropic.com>'], reads: 0 };
r = await runBody(['--wait', '0']);
ok(r.code === 1, 'pr-body: a Claude co-author line fails');
state = { bodies: [FOOT, FOOT, 'Fix.'], reads: 0 };
r = await runBody(['--wait', '5', '--interval', '0.1']);
ok(r.code === 0 && state.reads === 3, 'pr-body: a footer the scrubber removes while the check waits passes (the scrubber\'s own edit starts no workflow)');
state = { bodies: [FOOT], reads: 0 };
r = await runBody(['--wait', '1', '--interval', '0.1']);
ok(r.code === 1 && state.reads > 2, 'pr-body: a footer that stays through the wait fails');
state = { bodies: ['Quote it:\n```\nGenerated by Claude Code\n```\nThis was not generated by Claude Code.'], reads: 0 };
r = await runBody(['--wait', '0']);
ok(r.code === 0, 'pr-body: a quoted footer in a code block, or a sentence mentioning it, passes');
r = await runBody(['--wait', 'abc']);
ok(r.code === 1 && /--wait must be/.test(r.stdout + r.stderr), 'pr-body: a non-numeric --wait is refused, never an endless loop');
// its GitHub client, pinned before the clean-up that shares it (0.56.1)
ok(heads.length > 10 && heads.every((h) => h.authorization === 'Bearer t' && h['user-agent'] === 'harness-guard' && h.accept === 'application/vnd.github+json'), 'its GitHub client sends GH_TOKEN and its own user-agent');
r = await new Promise((done) => execFile(process.execPath, [join(kit, '.harness/tools/guard.mjs'), 'agent-config', '--repo', 'o/r', '--pr', '404', '--profile', profile],
  { env: { ...process.env, GITHUB_API_URL: `http://127.0.0.1:${srv.address().port}`, GH_TOKEN: 't', GITHUB_STEP_SUMMARY: '' } }, (err, stdout, stderr) => done({ code: err ? err.code : 0, stdout, stderr })));
ok(r.code === 1 && /^guard: GET \/repos\/o\/r\/pulls\/404 answered 404: \{\}$/m.test(r.stderr), 'a refused call fails the check, naming the method, the path and the status, with the start of the answer');
srv.close();

// --- the template ------------------------------------------------------------------------------------
const tplDir = join(kit, '.harness/templates/workflows');
const text = readFileSync(join(tplDir, 'harness-guard.yml'), 'utf8');
const wf = parseYaml(text);
const job = wf.jobs['harness-guard'];
ok(wf.name === 'harness-guard' && job.name === 'harness-guard' && Object.keys(wf.on).join() === 'pull_request' && wf.on.pull_request.types.includes('edited'), 'the required check is named harness-guard, runs on pull_request only, and again when the PR is edited (a changed base)');
ok(JSON.stringify(wf.permissions) === '{"contents":"read"}' && job.permissions['pull-requests'] === 'read' && !Object.values(job.permissions).includes('write'), 'read-only token');
const [baseCo, prCo] = job.steps.filter((s) => /actions\/checkout/.test(s.uses || ''));
ok(baseCo.with.ref === '${{ github.event.pull_request.base.sha }}' && baseCo.with.path === 'base', 'the guard, its gitleaks config and the trusted list come from the base commit');
ok(String(prCo.with['persist-credentials']) === 'false' && String(baseCo.with['persist-credentials']) === 'false', 'no checkout keeps credentials');
const judgeStep = job.steps.find((s) => /own judge/.test(s.name || ''));
ok(judgeStep && /node base\/\.harness\/tools\/guard\.mjs judge .*--profile base\/\.harness\/profile\.json --lock base\/\.harness\/kit\.lock\.json/.test(judgeStep.run), 'the template runs the judge gates from the base branch, with the base profile and kit lock');
const scan = job.steps.find((s) => /gitleaks/.test(s.name || '')).run;
ok(/sha256sum -c -/.test(scan) && /sum=[0-9a-f]{64}/.test(scan) && /v=\d+\.\d+\.\d+/.test(scan), 'gitleaks is a pinned version, checked against its SHA-256 before it runs');
ok(/--config "\$cfg"/.test(scan) && /base\/\.gitleaks\.toml/.test(scan) && !/pr\/\.gitleaks/.test(scan), 'gitleaks never takes its config from the PR');
ok(/--log-opts="\$\{BASE\}\.\.\$\{HEAD\}"/.test(scan) && /--exit-code 1/.test(scan) && /--redact/.test(scan), 'only the PR\'s own commits are scanned, a finding fails, and the secret is redacted from the log');
const agent = job.steps.find((s) => /trusted accounts/.test(s.name || '')).run;
ok(/node base\/\.harness\/tools\/guard\.mjs agent-config/.test(agent) && /--profile base\/\.harness\/profile\.json/.test(agent) && !/node pr\//.test(text), 'the trusted-author check runs the base branch\'s guard against the base branch\'s profile; nothing of the PR runs');

const body = job.steps.find((s) => /Claude footer/.test(s.name || '')).run;
ok(/node base\/\.harness\/tools\/guard\.mjs pr-body/.test(body) && /GH_TOKEN/.test(JSON.stringify(job.steps.find((s) => /Claude footer/.test(s.name || '')).env)), 'the description check runs the base branch\'s guard with the read-only token');
const hc = parseYaml(readFileSync(join(kit, '.harness/templates/hands/hands-check.yml'), 'utf8'));
ok(hc.on.pull_request.types.includes('edited') && hc.jobs['hands-check'].steps.some((s) => /guard\.mjs pr-body/.test(s.run || '')) && hc.permissions['pull-requests'] === 'read', 'hands-check judges the description too, and again when it is edited');
const hcBody = hc.jobs['hands-check'].steps.find((s) => /guard\.mjs pr-body/.test(s.run || ''));
ok(String(hc.on.push?.branches).replace(/[\[\]\s]/g, '') === 'main' && hcBody.if === "github.event_name == 'pull_request'" && hc.jobs['hands-check'].steps.filter((s) => s.run && !s.if).length === 3
  && hc.concurrency['cancel-in-progress'] === "${{ github.event_name == 'pull_request' }}", 'hands-check also runs on each merge to main: every check but the description\'s, and a run on main is never cancelled');
const kc = parseYaml(readFileSync(join(kit, '.github/workflows/check.yml'), 'utf8'));
ok(kc.on.pull_request.types.includes('edited') && kc.jobs.kit.steps.some((s) => /guard\.mjs pr-body/.test(s.run || '')), 'the kit\'s own check-kit judges the description too');
ok(kc.concurrency.group === 'check-${{ github.ref }}' && kc.concurrency['cancel-in-progress'] === "${{ github.event_name == 'pull_request' }}" && String(kc.on.push?.branches).replace(/[\[\]\s]/g, '') === 'main',
  'the kit\'s own check: a newer push cancels its pull request\'s older run; a run on main is never cancelled, so merges batch into one waiting run (K126)');

// --- every kit workflow template and the kit's own workflows follow A18 and A19 ------------------------
const all = [...readdirSync(tplDir).map((f) => join(tplDir, f)), ...readdirSync(join(kit, '.harness/templates/hands')).map((f) => join(kit, '.harness/templates/hands', f)),
  ...readdirSync(join(kit, '.github/workflows')).map((f) => join(kit, '.github/workflows', f))];
for (const f of all) {
  const t = readFileSync(f, 'utf8'), w = parseYaml(t);
  const uses = [...t.matchAll(/^\s*(?:-\s+)?uses:\s*(\S+)/gm)].map((m) => m[1]).filter((u) => !u.startsWith('./'));
  ok(uses.every((u) => /@[0-9a-f]{40}$/.test(u)) && !('pull_request_target' in (w.on || {})) && w.permissions !== undefined && !Object.values(w.permissions || {}).includes('write'),
    `${f.slice(kit.length)}: actions pinned by commit, no pull_request_target, read-only workflow permissions`);
}

// --- the audit's K030 checks on a throwaway project ------------------------------------------------------
const proj = mkdtempSync(join(tmpdir(), 'guard-audit-'));
const put = (p, s) => { mkdirSync(join(proj, p, '..'), { recursive: true }); writeFileSync(join(proj, p), s); };
const git = (...a) => execFileSync('git', ['-C', proj, ...a], { stdio: 'ignore' });
git('init', '-q');
const audit = () => {
  git('add', '-A');
  const out = JSON.parse((() => { const f = join(proj, '..', `${proj.split('/').pop()}.json`); execFileSync(process.execPath, [join(kit, '.harness/tools/audit.mjs'), proj, '--json', f], { stdio: 'ignore' }); return readFileSync(f, 'utf8'); })());
  return Object.fromEntries(out.results.filter((x) => /^A(11|1[7-9]|2[0-2])$/.test(x.id)).map((x) => [x.id, x]));
};
const prof = JSON.parse(readFileSync(join(kit, 'examples/profile.example.json'), 'utf8'));
put('.harness/profile.json', JSON.stringify(prof));
put('package.json', '{}');
put('.github/workflows/ci.yml', 'name: ci\non: pull_request\npermissions:\n  contents: write\njobs:\n  ci:\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n    steps:\n      - uses: actions/checkout@v4\n      - run: npm install\n');
put('.github/workflows/t.yml', 'name: t\non:\n  pull_request_target:\npermissions: read-all\njobs:\n  t:\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n    steps:\n      - run: true\n');
let a = audit();
ok(['A17', 'A20'].every((id) => a[id].result === 'UNKNOWN' && /not adopted yet/.test(a[id].evidence)), 'before a project names trusted_actors, a K030 FAIL reads UNKNOWN (a kit update never turns its audit red)');
put('.harness/profile.json', JSON.stringify({ ...prof, trusted_actors: trusted }));
a = audit();
ok(a.A17.result === 'FAIL' && /dependabot/.test(a.A17.evidence) && /min-release-age/.test(a.A17.evidence) && /npm install in \.github\/workflows\/ci\.yml/.test(a.A17.evidence), 'A17 fails: no Dependabot cooldown, no min-release-age, npm install in CI');
ok(a.A18.result === 'FAIL' && /actions\/checkout@v4/.test(a.A18.evidence), 'A18 fails on an action pinned by tag');
ok(a.A19.result === 'FAIL' && /pull_request_target/.test(a.A19.evidence) && /ci\.yml: workflow-level permissions grant writes/.test(a.A19.evidence), 'A19 fails on pull_request_target and write permissions at the top');
ok(a.A20.result === 'FAIL' && a.A21.result === 'FAIL', 'A20 and A21 fail without harness-guard installed');
put('.github/dependabot.yml', 'version: 2\nupdates:\n  - package-ecosystem: npm\n    directory: /\n    schedule:\n      interval: weekly\n    cooldown:\n      default-days: 5\n  - package-ecosystem: github-actions\n    directory: /\n    schedule:\n      interval: weekly\n    cooldown:\n      default-days: 3\n');
put('.npmrc', 'min-release-age=3\n');
put('.github/workflows/ci.yml', 'name: ci\non: pull_request\npermissions:\n  contents: read\njobs:\n  ci:\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n    permissions:\n      contents: write\n    steps:\n      - uses: actions/checkout@11d5960a326750d5838078e36cf38b85af677262 # v4.4.0\n      - run: npm ci\n      - run: npm install -g npm@11\n');
put('.github/workflows/t.yml', 'name: t\non:\n  pull_request:\npermissions: {}\njobs:\n  t:\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n    steps:\n      - run: true\n');
put('.github/workflows/harness-guard.yml', text);
a = audit();
ok(a.A17.result === 'PASS', `A17 passes with cooldowns of 3-7 days, min-release-age and npm ci (a global tool install is allowed) (${a.A17.evidence})`);
ok(a.A18.result === 'PASS' && a.A21.result === 'PASS', 'A18 passes once every action is pinned; A21 once the guard is installed and trusted_actors named');
ok(a.A19.result === "UNKNOWN" && /whether the repository is public/.test(a.A19.evidence), `${a.A19.result} ${a.A19.evidence}: ` + 'A19: a job may ask for writes; without the API, public or not is UNKNOWN, never PASS');
put('.github/workflows/harness-audit.yml', readFileSync(join(tplDir, 'harness-audit.yml'), 'utf8'));
put('.harness/profile.json', JSON.stringify({ ...prof, trusted_actors: trusted, branches: { ...prof.branches, required_checks: ['ci', 'harness-audit'] } }));
a = audit();
ok(a.A11.result === 'FAIL' && /"harness-audit" comes only from \.github\/workflows\/harness-audit\.yml, which starts for some paths only/.test(a.A11.evidence), 'A11 fails a profile that requires harness-audit (K120): it starts only for its paths, so any other pull request would wait for ever');
put('.harness/profile.json', JSON.stringify({ ...prof, trusted_actors: trusted }));
ok(audit().A11.result === 'UNKNOWN', 'A11 without it: the live ruleset was not read, so UNKNOWN as before');
put('.github/dependabot.yml', 'version: 2\nupdates:\n  - package-ecosystem: npm\n    directory: /\n    schedule:\n      interval: weekly\n    cooldown:\n      default-days: 1\n');
ok(audit().A17.result === 'FAIL', 'A17 fails on a cooldown under 3 days');
// A19 on a public repository: the kit's `vars.RUNNER` lane, read through the API (offline fake)
{
  let st = {};
  const api = await new Promise((done) => {
    const s = createServer((req, res) => {
      const u = new URL(req.url, 'http://x');
      const send = (code, data) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
      if (u.pathname === '/repos/o/r') return send(200, { private: !!st.private, owner: { type: st.org ? 'Organization' : 'User' } });
      if (u.pathname === '/repos/o/r/interaction-limits') return st.private ? send(405, {}) : send(200, st.limit ? { limit: st.limit, expires_at: '2027-04-09T00:00:00Z' } : {});
      if (u.pathname === '/repos/o/r/actions/variables/RUNNER') return send(st.repoVar, st.repoVar === 200 ? { name: 'RUNNER', value: 'self-hosted' } : {});
      if (u.pathname === '/repos/o/r/actions/variables/CHORE_RUNNER') return send(st.choreVar ?? 404, st.choreVar === 200 ? { name: 'CHORE_RUNNER', value: 'chores' } : {});
      if (u.pathname === '/repos/o/r/actions/organization-variables') return send(st.orgCode ?? 200, { total_count: st.orgTotal ?? (st.orgVars || []).length, variables: st.orgVars || [] });
      return send(404, {});
    });
    s.listen(0, '127.0.0.1', () => done(s));
  });
  put('.github/workflows/t.yml', "name: t\non:\n  pull_request:\npermissions: {}\njobs:\n  t:\n    runs-on: ${{ vars.RUNNER || 'ubuntu-latest' }}\n    timeout-minutes: 5\n    steps:\n      - run: true\n");
  git('add', '-A');
  const a19 = async (s) => {
    st = s;
    const f = join(tmpdir(), `a19-${n}.json`);
    await new Promise((done) => execFile(process.execPath, [join(kit, '.harness/tools/audit.mjs'), proj, '--repo', 'o/r', '--json', f], { env: { ...process.env, GITHUB_API_URL: `http://127.0.0.1:${api.address().port}`, GITHUB_TOKEN: 't' } }, () => done()));
    return JSON.parse(readFileSync(f, 'utf8')).results.find((x) => x.id === (s.rule || 'A19'));
  };
  ok((await a19({ repoVar: 404 })).result === 'PASS', 'A19: a public repository whose RUNNER variable is not set passes (the kit lane runs GitHub-hosted)');
  ok((await a19({ repoVar: 200 })).result === 'FAIL', 'A19: a public repository with RUNNER set fails');
  ok((await a19({ repoVar: 403 })).result === 'UNKNOWN', 'A19: an unreadable RUNNER variable is UNKNOWN, never PASS');
  ok((await a19({ repoVar: 404, org: true, orgVars: [{ name: 'RUNNER' }] })).result === 'FAIL', 'A19: an organisation-level RUNNER fails though the repository has none');
  put('.github/workflows/c.yml', "name: c\non:\n  issue_comment:\npermissions: {}\njobs:\n  c:\n    runs-on: ${{ vars.CHORE_RUNNER || vars.RUNNER || 'ubuntu-latest' }}\n    timeout-minutes: 3\n    steps:\n      - run: true\n");
  git('add', '-A');
  ok((await a19({ repoVar: 404, choreVar: 200 })).result === 'FAIL', 'A19: a public repository with the chore lane CHORE_RUNNER set fails (K059)');
  ok((await a19({ repoVar: 404, choreVar: 403 })).result === 'UNKNOWN', 'A19: an unreadable CHORE_RUNNER variable is UNKNOWN, never PASS');
  ok((await a19({ repoVar: 404, org: true, orgVars: [{ name: 'CHORE_RUNNER' }] })).result === 'FAIL', 'A19: an organisation-level CHORE_RUNNER fails');
  ok((await a19({ repoVar: 404 })).result === 'PASS', 'A19: with neither lane variable set, the chore lane passes too');
  {
    const pf = join(proj, '.harness/profile.json'), was = readFileSync(pf, 'utf8');
    writeFileSync(pf, JSON.stringify({ ...JSON.parse(was), chore_runner: 'chores' }));
    const x = await a19({ repoVar: 404 });
    ok(x.result === 'FAIL' && /chore lane 'chores' on a public repository/.test(x.evidence), `A19: a public repository whose profile names a chore lane fails, variables or not (K063; ${x.result})`);
    ok((await a19({ repoVar: 404, private: true })).result === 'PASS', 'A19: the same profile on a private repository passes');
    writeFileSync(pf, JSON.stringify({ ...JSON.parse(was), chore_runner: 'chores', preset: 'not-a-preset' }));
    put('.github/workflows/l.yml', "name: l\non:\n  issue_comment:\npermissions: {}\njobs:\n  l:\n    runs-on: ${{ (vars.CHORE_RUNNER || 'chores') || vars.RUNNER || 'ubuntu-latest' }}\n    timeout-minutes: 3\n    steps:\n      - run: true\n");
    git('add', '-A');
    const y = await a19({ repoVar: 404 });
    ok(y.result === 'UNKNOWN' && /l\.yml: installed with the chore lane 'chores' on a public repository/.test(y.evidence), `A19: with an invalid profile, a workflow installed with a lane on a public repository is never PASS (UNKNOWN until the guard is adopted, as for the variables; ${y.result})`);
    writeFileSync(pf, was);
    const z = await a19({ repoVar: 404 });
    ok(z.result === 'FAIL' && /l\.yml: installed with the chore lane 'chores' on a public repository/.test(z.evidence), `A19: a workflow installed with a lane fails on a public repository though the profile names none (K063; ${z.result})`);
    rmSync(join(proj, '.github/workflows/l.yml')); git('add', '-A');
    writeFileSync(pf, was);
  }
  ok((await a19({ repoVar: 404, org: true, orgCode: 403 })).result === 'UNKNOWN', 'A19: unreadable organisation variables are UNKNOWN');
  ok((await a19({ repoVar: 404, org: true, orgVars: [{ name: 'X' }], orgTotal: 31 })).result === 'UNKNOWN', 'A19: an organisation list longer than one page is UNKNOWN, never clear');
  ok((await a19({ rule: 'A22', repoVar: 404, private: true })).result === 'NOT APPLICABLE', 'A22: a private repository is not applicable (GitHub answers 405 there), never UNKNOWN');
  ok((await a19({ rule: 'A22', repoVar: 404 })).result === 'PASS', 'A22: a public repository with no live limit and none declared passes');
  ok((await a19({ rule: 'A22', repoVar: 404, limit: 'collaborators_only' })).result === 'FAIL', 'A22: a live limit the settings file does not declare fails (it would lapse)');
  api.close();
}
rmSync(proj, { recursive: true, force: true });
rmSync(dir, { recursive: true, force: true });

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
  // lib.mjs gh(): the audit's reader
  const p = await pinServer();
  Object.assign(process.env, { GITHUB_TOKEN: 'GT', GH_TOKEN: 'other' });
  const got = [await gh('/x'), await gh('/empty'), await gh('/text'), await gh('/no')];
  delete process.env.GITHUB_TOKEN; await gh('/x');
  delete process.env.GH_TOKEN; await gh('/x');
  const [g, , , , second, anon] = p.seen; p.done();
  process.env.GITHUB_API_URL = 'http://127.0.0.1:1';
  const down = await gh('/x');
  delete process.env.GITHUB_API_URL;
  ok(got[0].status === 200 && got[0].data.a === 1 && got[1].data === null && got[2].data === 'plain' && got[3].status === 422 && got[3].data.message === 'no' && down.status === 0 && typeof down.data === 'string',
    'lib gh() never throws: the status and the parsed JSON (null when empty, the text when not JSON), status 0 when GitHub cannot be reached');
  ok(g.h.authorization === 'Bearer GT' && second.h.authorization === 'Bearer other' && !anon.h.authorization && g.h['user-agent'] === 'harness-kit' && g.h.accept === 'application/vnd.github+json' && p.seen.every((c) => c.method === 'GET'),
    'lib gh() reads with GITHUB_TOKEN, else GH_TOKEN, else no token, under the kit\'s user-agent');
}

{
  const no = async (answer, key) => { try { await ghPages(async () => answer, '/l?x=1', { key }); return null; } catch (e) { return e.message; } };
  ok(await no('abc') === 'GET /l answered no list' && await no(null) === 'GET /l answered no list' && await no({ total: 0 }, 'list') === 'GET /l answered no list in "list"' && await no([]) === null,
    'the shared pager fails closed on an answer that is not a list (a 204, an empty or non-JSON 200): the guard never passes a pull request on a page it could not read');
}

console.log(`test-guard: OK · ${n} checks`);
