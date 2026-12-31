#!/usr/bin/env node
// test-precheck — the seconds-long check at the point of the edit, the trial of a release on the projects, and the
// one plain failure line (K079), offline on throwaway repositories.
//
//   node tools/test-precheck.mjs        exit 0 = every case held

import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, cpSync, existsSync, statSync, appendFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { trialLine, auditFails, staleInstructions } from '../.harness/tools/trial.mjs';

let n = 0;
const ok = (cond, what) => { n++; if (!cond) { console.log(`test-precheck: FAIL ${n}. ${what}`); process.exit(1); } console.log(`test-precheck: ok ${n}. ${what}`); };
const kit = resolve(new URL('..', import.meta.url).pathname);
const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', GITHUB_ACTIONS: '', GITHUB_STEP_SUMMARY: '' };
const work = mkdtempSync(join(tmpdir(), 'precheck-'));
const git = (cwd, ...a) => spawnSync('git', ['-C', cwd, ...a], { encoding: 'utf8', env });
const node = (cwd, args, extra = {}) => spawnSync(process.execPath, args, { cwd, encoding: 'utf8', env: { ...env, ...extra } });
const f = (id, body = 'x') => `## ${id} · 2026-11-20 · STANDING — ${body}\n`;

// --- precheck on a project with a closed log, a decisions folder and a cap -----------------------------------
const p = join(work, 'project');
const put = (rel, text) => { mkdirSync(join(p, rel, '..'), { recursive: true }); writeFileSync(join(p, rel), text); };
put('.harness/profile.json', JSON.stringify({ canon: { decisions: 'docs/DECISIONS.md', caps: { 'docs/STATE.md': 40, 'AGENTS.md': 10 } } }));
put('docs/DECISIONS.md', '# d\n\n## K001 · first\n\ntext\n');
put('docs/decisions/K002.md', f('K002'));
put('docs/STATE.md', 'short\n');
put('AGENTS.md', 'already longer than its cap\n');
put('CLAUDE.md', '# x\n');
git(p, 'init', '-q', '-b', 'main'); git(p, 'add', '-A'); git(p, 'commit', '-qm', 'base');
const base = git(p, 'rev-parse', 'HEAD').stdout.trim();
const pre = (...a) => node(p, [join(kit, '.harness/tools/precheck.mjs'), '--base', base, ...a]);
let r = pre();
ok(r.status === 0 && /precheck: OK · C17, O09/.test(r.stdout), 'a change that touches nothing of C17 passes, and an old cap breach in a file it did not touch never lands on it');
put('docs/decisions/K002.md', f('K002', 'edited'));
r = pre();
ok(r.status === 1 && /Decision K002 \(docs\/decisions\/K002\.md\) was changed after it was written/.test(r.stderr) && /decisions\.mjs new --supersedes K002/.test(r.stderr),
  'an edit of a written decision fails at once, before any commit, naming the command that writes the new decision (fails without K079)');
git(p, 'commit', '-qam', 'committed edit');
ok(pre().status === 1, 'committed on the branch, it still fails: the change is judged against where it left the default branch');
git(p, 'reset', '-q', '--hard', base);
put('docs/decisions/K003.md', f('K003'));
ok(pre().status === 0, 'a new decision file passes');
put('docs/decisions/K003.md', 'no heading\n');
ok(/K003\.md: its first line names no decision/.test(pre().stderr), 'the register\'s own rules run when the change touches the folder');
rmSync(join(p, 'docs/decisions/K003.md'));
// the closed log: a word-for-word move passes, anything else fails
put('docs/DECISIONS.md', '# d\n\n## K001 · first\n\ntext\n\n## K003 · appended\n\nentry\n'); git(p, 'commit', '-qam', 'appended on an older kit');
const base2 = git(p, 'rev-parse', 'HEAD').stdout.trim();
const pre2 = () => node(p, [join(kit, '.harness/tools/precheck.mjs'), '--base', base2]);
put('docs/DECISIONS.md', '# d\n\n## K001 · first\n\ntext\n'); put('docs/decisions/K003.md', '## K003 · appended\n\nentry\n');
ok(pre2().status === 0, 'moving the entry word for word into its own file (not yet committed, the file untracked) passes');
put('docs/decisions/K003.md', '## K003 · appended\n\nentry, reworded\n');
r = pre2();
ok(r.status === 1 && /lost lines that are not a word-for-word move/.test(r.stderr), 'a move that changed a word fails');
rmSync(join(p, 'docs/decisions/K003.md')); put('docs/DECISIONS.md', '# d\n\n## K001 · first, edited\n\ntext\n\n## K003 · appended\n\nentry\n');
ok(/lost lines/.test(pre2().stderr), 'an edit of the closed log fails');
// a removed Markdown bullet is a removed line (review of K079: `-- point` in the diff was skipped as a header)
git(p, 'checkout', '-q', '--', '.');
put('docs/DECISIONS.md', '# d\n\n## K001 · first\n\ntext\n\n## K003 · appended\n\nentry\n\n- one\n- two\n'); git(p, 'commit', '-qam', 'bullets');
{
  const base3 = git(p, 'rev-parse', 'HEAD').stdout.trim();
  const pre3 = (b = base3) => node(p, [join(kit, '.harness/tools/precheck.mjs'), '--base', b]);
  put('docs/DECISIONS.md', '# d\n\n## K001 · first\n\ntext\n\n## K003 · appended\n\nentry\n');
  r = pre3();
  ok(r.status === 1 && /lost lines/.test(r.stderr), 'taking two bullet lines out of the closed log fails (passed before the review fix)');
  put('docs/DECISIONS.md', '# d\n\n## K001 · first\n\ntext\n'); put('docs/decisions/K003.md', '## K003 · appended\n\nentry\n\n- one\n- two\n');
  ok(pre3().status === 0, 'moving an entry with bullets word for word passes, as the audit\'s verified move does (failed before the review fix)');
  r = pre3('1111111111111111111111111111111111111111');
  ok(r.status === 1 && /is not a commit in this clone/.test(r.stderr), 'a starting point git cannot resolve fails with one plain line, never an OK on "nothing changed"');
  rmSync(join(p, 'docs/decisions/K003.md'));
  git(p, 'checkout', '-q', '--', '.'); git(p, 'reset', '-q', '--hard', base2);
}
git(p, 'checkout', '-q', '--', '.');
put('docs/STATE.md', 'x'.repeat(60));
r = pre2();
ok(r.status === 1 && /docs\/STATE\.md is 60 bytes, over its cap of 40/.test(r.stderr), 'a capped file this change made too long fails');
git(p, 'checkout', '-q', '--', '.');
// O09: a body before it is posted, and a commit message
writeFileSync(join(work, 'body.md'), 'A change.\n\nGenerated with [Claude Code](https://claude.ai/code)\n');
writeFileSync(join(work, 'clean.md'), 'A change.\n\n```\nGenerated with Claude Code (quoted in a code block)\n```\n');
r = pre2.call(null); ok(r.status === 0, 'the project is back to clean');
r = node(p, [join(kit, '.harness/tools/precheck.mjs'), '--base', base2, '--text', join(work, 'body.md')]);
ok(r.status === 1 && /body\.md carries Claude attribution/.test(r.stderr), 'a pull request body with a Claude footer fails before it is posted (O09)');
ok(node(p, [join(kit, '.harness/tools/precheck.mjs'), '--base', base2, '--text', join(work, 'clean.md')]).status === 0, 'a quoted line in a code block is no footer');
// the hooks: installed in the clone, they stop the commit that makes the mistake (on the register as it was)
git(p, 'reset', '-q', '--hard', base);
r = node(p, [join(kit, '.harness/tools/precheck.mjs'), '--install']);
const hook = join(p, '.git/hooks/pre-commit');
ok(r.status === 0 && existsSync(hook) && (statSync(hook).mode & 0o111) !== 0 && existsSync(join(p, '.git/hooks/commit-msg')), '--install writes the clone\'s own executable pre-commit and commit-msg hooks');
// the hooks call the project's own copy of the tool
mkdirSync(join(p, '.harness/tools'), { recursive: true });
for (const t of ['precheck.mjs', 'decisions.mjs', 'load.mjs', 'scrub.mjs', 'lib.mjs']) cpSync(join(kit, '.harness/tools', t), join(p, '.harness/tools', t));
git(p, 'add', '.harness/tools'); git(p, 'commit', '-qm', 'the kit tools');
put('docs/decisions/K002.md', f('K002', 'edited by a thread'));
r = git(p, 'commit', '-qam', 'edit a decision');
ok(r.status !== 0 && /was changed after it was written/.test(r.stderr), 'the pre-commit hook refuses a commit that edits a written decision');
git(p, 'checkout', '-q', '--', '.');
put('docs/decisions/K003.md', f('K003')); git(p, 'add', '-A');
r = git(p, 'commit', '-qm', 'a new decision\n\nCo-Authored-By: Claude <noreply@anthropic.com>');
ok(r.status !== 0 && /commit message carries Claude attribution/.test(r.stderr), 'the commit-msg hook refuses a Claude co-author line (O09, A10)');
ok(git(p, 'commit', '-qm', 'a new decision').status === 0, 'and the same commit with a clean message goes through');

// a clone's very first commit, with the hooks installed, is checked against the empty tree, never refused for it
{
  const e = join(work, 'empty');
  mkdirSync(join(e, '.harness'), { recursive: true }); cpSync(join(kit, '.harness/tools'), join(e, '.harness/tools'), { recursive: true });
  git(e, 'init', '-q', '-b', 'main');
  node(e, ['.harness/tools/precheck.mjs', '--install']);
  writeFileSync(join(e, 'x.md'), 'x\n'); git(e, 'add', '-A');
  r = git(e, 'commit', '-qm', 'first');
  ok(r.status === 0 && git(e, 'rev-parse', '--verify', '--quiet', 'HEAD').status === 0, `with the hooks installed, a new clone's first commit goes through (${r.stderr.trim().slice(0, 120)})`);
}

// --- the one plain line ----------------------------------------------------------------------------------
const sum = join(work, 'summary.md');
r = node(p, [join(kit, '.harness/tools/precheck.mjs'), '--text', join(work, 'body.md')], { GITHUB_ACTIONS: 'true', GITHUB_STEP_SUMMARY: sum });
ok(/^::error title=precheck O09::.*carries Claude attribution/m.test(r.stdout) && /\*\*precheck O09 failed:\*\* .*carries Claude attribution/.test(readFileSync(sum, 'utf8')),
  'on GitHub Actions a failed check writes one plain line as an error annotation (which the status feed reads) and in the job summary');

// --- the audit's A17 ignores the kit's own pinned package -----------------------------------------------------
{
  const a = join(work, 'a17');
  mkdirSync(join(a, '.harness/tools/agent-sdk'), { recursive: true });
  writeFileSync(join(a, '.harness/tools/agent-sdk/package.json'), '{}\n');
  mkdirSync(join(a, '.github')); writeFileSync(join(a, '.github/dependabot.yml'), 'version: 2\nupdates: []\n');
  git(a, 'init', '-q', '-b', 'main'); git(a, 'add', '-A'); git(a, 'commit', '-qm', 'x');
  const out = join(work, 'a17.json');
  node(a, [join(kit, '.harness/tools/audit.mjs'), a, '--json', out]);
  const res = JSON.parse(readFileSync(out, 'utf8')).results.find((x) => x.id === 'A17');
  ok(res.result === 'PASS' && !/npmrc/.test(res.evidence), `the kit's own package under .harness/ is no npm use of the project's: no red A17 on every kit update (found by the trial; ${res.result}: ${res.evidence})`);
}

// --- the audit excuses a recorded past edit only against the default branch (review of K079) ----------------
{
  const d = join(work, 'rec');
  mkdirSync(join(d, 'decisions'), { recursive: true });
  const prof = JSON.parse(readFileSync(join(kit, 'examples/profile.example.json'), 'utf8'));
  writeFileSync(join(d, 'CLAUDE.md'), '# x\n'); mkdirSync(join(d, '.harness')); writeFileSync(join(d, '.harness/profile.json'), JSON.stringify({ ...prof, branches: { ...prof.branches, default: 'main' }, canon: { ...prof.canon, decisions: 'DECISIONS.md', caps: {}, generated: [] } }));
  writeFileSync(join(d, 'DECISIONS.md'), '# d\n'); writeFileSync(join(d, 'decisions/P001.md'), '## P001 · 2026-11-20 · STANDING — x\n');
  git(d, 'init', '-q', '-b', 'main'); git(d, 'add', '-A'); git(d, 'commit', '-qm', 'x');
  writeFileSync(join(d, 'decisions/P001.md'), '## P001 · 2026-11-20 · STANDING — x, edited\n'); git(d, 'commit', '-qam', 'edit');
  const sha = git(d, 'rev-parse', 'HEAD').stdout.trim();
  writeFileSync(join(d, 'decisions/P002.md'), `## P002 · 2026-11-27 · STANDING — y\n\n**Supersedes** P001, and records the changes already made to it after it was written: ${sha.slice(0, 7)}.\n`);
  git(d, 'add', '-A'); git(d, 'commit', '-qm', 'record');
  const c17 = () => { node(d, [join(kit, '.harness/tools/audit.mjs'), d, '--json', join(work, 'rec.json')]); return JSON.parse(readFileSync(join(work, 'rec.json'), 'utf8')).results.find((x) => x.id === 'C17'); };
  let res = c17();
  ok(res.result === 'PASS' && /recorded by a newer decision/.test(res.evidence), `on the default branch, a past edit a newer decision records passes (${res.result}: ${res.evidence.slice(0, 120)})`);
  git(d, 'checkout', '-q', '--detach'); git(d, 'branch', '-q', '-D', 'main');
  res = c17();
  ok(res.result === 'FAIL' && /Decision P001/.test(res.evidence), 'with no default branch to judge against, the checkout\'s own edit is never excused by its record');
}

// --- the trial: a candidate release tried on project checkouts -------------------------------------------
{
  ok(trialLine([{ verdict: 'GREEN' }, { verdict: 'RED', prepared: 'x#1' }, { verdict: 'SKIPPED' }], 'abcdef0123456') === 'Trial: 1 of 2 projects green; 1 red with the fix prepared at abcdef012345'
    && trialLine([{ verdict: 'GREEN' }, { verdict: 'RED' }], 'abc1234') === 'Trial: 1 of 2 projects green; 1 red at abc1234', 'the trial line counts green, prepared and red projects and names none');
  ok(JSON.stringify(auditFails('audit: x\naudit: FAIL C17 One home per fact: y\naudit: FAIL A17 z: w\n')) === JSON.stringify({ C17: 'One home per fact: y', A17: 'z: w' }), 'the failed rules are read from the audit\'s own lines');
  // the released kit (v1) and the candidate (v2), each a git checkout
  const released = join(work, 'kit1'), cand = join(work, 'kit2');
  const copy = (to) => { cpSync(kit, to, { recursive: true, filter: (s) => !/\/\.git(\/|$)/.test(s) && !s.includes('node_modules') }); git(to, 'init', '-q', '-b', 'main'); git(to, 'add', '-A'); git(to, 'commit', '-qm', 'kit'); };
  copy(released); copy(cand);
  const v1 = readFileSync(join(released, '.harness/VERSION'), 'utf8').trim();
  const [x, y] = v1.split('.').map(Number);
  writeFileSync(join(cand, '.harness/VERSION'), `${x}.${y + 1}.0\n`); git(cand, 'commit', '-qam', 'next');
  // a project with the released kit installed
  const proj = join(work, 'proj');
  mkdirSync(proj); writeFileSync(join(proj, 'CLAUDE.md'), '# p\n'); writeFileSync(join(proj, 'AGENTS.md'), '# rules\n');
  git(proj, 'init', '-q', '-b', 'main'); git(proj, 'add', '-A'); git(proj, 'commit', '-qm', 'project');
  r = node(proj, [join(released, '.harness/tools/harness.mjs'), 'init', '--from', released, '--version', v1, '--preset', 'none']);
  // the project's canon, as its profile names it, and its other old findings accepted in its baseline (C17 stays judged)
  const prof = JSON.parse(readFileSync(join(proj, '.harness/profile.json'), 'utf8'));
  prof.canon = { ...prof.canon, decisions: 'docs/DECISIONS.md', caps: {}, generated: [] };
  writeFileSync(join(proj, '.harness/profile.json'), JSON.stringify(prof, null, 2));
  mkdirSync(join(proj, 'docs/decisions'), { recursive: true });
  writeFileSync(join(proj, 'docs/DECISIONS.md'), '# d\n\n## P001 · first\n'); writeFileSync(join(proj, 'docs/decisions/P002.md'), '## P002 · x\n');
  if (prof.canon.state) { mkdirSync(join(proj, prof.canon.state, '..'), { recursive: true }); writeFileSync(join(proj, prof.canon.state), '# state\n'); }
  git(proj, 'add', '-A'); git(proj, 'commit', '-qm', 'kit installed');
  node(proj, [join(proj, '.harness/tools/audit.mjs'), proj, '--json', join(work, 'b.json')]);
  const old = JSON.parse(readFileSync(join(work, 'b.json'), 'utf8')).results.filter((x) => x.result === 'FAIL' && x.id !== 'C17');
  writeFileSync(join(proj, '.harness/audit-baseline.json'), JSON.stringify({ results: old.map((x) => ({ id: x.id, result: 'FAIL', why: 'the fixture\'s old findings' })) }));
  git(proj, 'add', '-A'); git(proj, 'commit', '-qm', 'baseline');
  const trial = (...a) => node(cand, [join(cand, '.harness/tools/trial.mjs'), ...a]);
  const before = git(proj, 'rev-parse', 'HEAD').stdout.trim();
  r = trial('--project', proj, '--json', join(work, 't.json'));
  const j = JSON.parse(readFileSync(join(work, 't.json'), 'utf8'));
  const green = j.results[0].verdict === 'GREEN';
  ok(r.status === (green ? 0 : 1) && git(proj, 'rev-parse', 'HEAD').stdout.trim() === before && git(proj, 'status', '--porcelain').stdout === '' && readFileSync(join(proj, '.harness/VERSION'), 'utf8').trim() === v1,
    `the trial updates a copy only: the project's checkout is untouched (${j.results[0].verdict}: ${j.results[0].lines.join(' | ') || 'no line'})`);
  ok(green && /^Trial: 1 of 1 projects green at [0-9a-f]{12}$/m.test(r.stdout), 'a project the candidate keeps green: GREEN, and the trial line for the changelog');
  // a decision edited on the default branch: the update's own audit would go red, and says it was red before
  writeFileSync(join(proj, 'docs/decisions/P002.md'), '## P002 · x, edited\n'); git(proj, 'commit', '-qam', 'edit a decision');
  r = trial('--project', proj);
  ok(r.status === 1 && /proj: RED/.test(r.stdout) && /harness-audit C17: .*Decision P002 .*\(already failing before this release\)/.test(r.stdout) && /; 1 red at /.test(r.stdout),
    'a project whose update pull request would be red is RED, with one plain line per failed check, marked when the release did not cause it');
  r = trial('--project', proj, '--prepared', 'proj=owner/proj#9');
  ok(r.status === 0 && /proj: RED \(fix prepared: owner\/proj#9\)/.test(r.stdout) && /1 red with the fix prepared/.test(r.stdout), 'with the project\'s fix prepared and named, the release may ship');
  // a candidate whose audit cannot finish is RED, never GREEN for want of a FAIL line (review of K079)
  git(proj, 'reset', '-q', '--hard', before);
  const auditFile = join(cand, '.harness/tools/audit.mjs'), good = readFileSync(auditFile, 'utf8');
  writeFileSync(auditFile, good.replace(/^(import [^\n]*\n)/m, '$1throw new Error("broken release");\n')); git(cand, 'commit', '-qam', 'broken audit');
  r = trial('--project', proj);
  ok(r.status === 1 && /proj: RED/.test(r.stdout) && /harness-audit: the audit did not finish/.test(r.stdout), `a release whose audit throws makes the project RED (was GREEN before the review fix): ${r.stdout.split('\n').slice(0, 3).join(' | ')}`);
  writeFileSync(auditFile, good); git(cand, 'commit', '-qam', 'audit back');
  ok(/proj: GREEN/.test(trial('--project', proj).stdout), 'with the audit back, the same project is GREEN again');
  // the project's instructions (K123): a release that rewords what they repeat is RED before it ships
  {
    const was = '- **O03 Decisions.** A decision comes as A/B (at most C), a one-line trade-off each, the recommendation.\n- **C31 Test once.** Run it once.\n';
    const now = '- **O03 Decisions.** Take your recommendation and report it; never ask him or wait, design included.\n';
    const repeats = staleInstructions('He decides two things: research, A/B (at most C), a one-line\ntrade-off each, recommendation first. Tests: kit C31.', was, now);
    ok(repeats.length === 2 && /"a\/b at most c a one line trade off each"/.test(repeats[0]) && /names C31, which this release removes/.test(repeats[1]),
      `instructions that repeat a reworded rule, or name a removed one, are told so in the words they share, across a line break (${repeats.join(' | ')})`);
    ok(staleInstructions('Decisions: kit O03. A/B (at most C).', was, now).length === 0 && staleInstructions('A/B (at most C), a one-line trade-off each, first', was, was).length === 0,
      'instructions that point to the rule, share only a short phrase, or repeat a rule that stays pass');
    const od = join(cand, '.harness/owner-defaults.md'), rule = readFileSync(od, 'utf8').split('\n').find((l) => l.startsWith('- **O05 '));
    mkdirSync(join(proj, 'docs'), { recursive: true });
    writeFileSync(join(proj, 'docs/project-instructions.md'), `THE OWNER\n${rule.slice(2)}\n`); git(proj, 'add', '-A'); git(proj, 'commit', '-qm', 'instructions');
    ok(/proj: GREEN/.test(trial('--project', proj).stdout), 'instructions that repeat a rule the release leaves alone keep the project GREEN');
    writeFileSync(od, readFileSync(od, 'utf8').replace(rule, '- **O05 His approval is his own act.** Nobody else ever gives it.')); git(cand, 'commit', '-qam', 'reword O05');
    r = trial('--project', proj);
    ok(r.status === 1 && /proj: RED/.test(r.stdout) && /docs\/project-instructions\.md repeats rule text this release changes: "/.test(r.stdout), 'a release that rewords a rule the instructions repeat makes the project RED until its text is prepared (fails without K123)');
    git(cand, 'reset', '-q', '--hard', 'HEAD~1'); git(proj, 'reset', '-q', '--hard', before);
  }
  // a project that pins no kit, and one whose kit-facing settings the candidate cannot read
  const bare = join(work, 'bare'); mkdirSync(join(bare, '.github'), { recursive: true });
  git(bare, 'init', '-q', '-b', 'main'); writeFileSync(join(bare, 'x'), 'x'); git(bare, 'add', '-A'); git(bare, 'commit', '-qm', 'x');
  r = trial('--project', bare);
  ok(r.status === 0 && /bare: SKIPPED/.test(r.stdout) && /Trial: 0 of 0 projects green/.test(r.stdout), 'a project that pins no kit and keeps no kit-facing file is left out, and says so');
  // the same project with instructions: judged against the kit's default branch, or said to be unjudged
  mkdirSync(join(bare, 'docs')); writeFileSync(join(bare, 'docs/project-instructions.md'), 'Rules: kit O03.\n');
  r = trial('--project', bare);
  ok(r.status === 1 && /could not be read, so it was not judged/.test(r.stdout), 'with no old rule text to compare, the instructions are never passed unread');
  git(cand, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  r = trial('--project', bare);
  ok(r.status === 0 && /bare: GREEN/.test(r.stdout), 'a project that pins no kit has its instructions judged against the kit\'s default branch');
  rmSync(join(bare, 'docs'), { recursive: true });
  writeFileSync(join(bare, '.github/harness-review.json'), JSON.stringify({ until: '2026-12-22T23:59+03:00' }));
  r = trial('--project', bare);
  ok(r.status === 1 && /harness-review: the candidate would switch the reviewer off/.test(r.stdout), 'a kit-facing settings file the candidate would not read makes that project RED');
  appendFileSync(join(bare, '.github/harness-review.json'), '');
  writeFileSync(join(bare, '.github/harness-review.json'), JSON.stringify({ until: '2026-12-22T23:59+03:00', command: 'the owner\'s command' }));
  ok(/bare: GREEN/.test(trial('--project', bare).stdout), 'one it reads keeps it GREEN');
}

rmSync(work, { recursive: true, force: true });

// --- --run (K084): before a pull request opens ---------------------------------------------------------------
{
  const { commandsToRun, ranLine, identityProblem } = await import('../.harness/tools/precheck.mjs');
  ok(JSON.stringify(commandsToRun({ commands: { install: 'npm ci', lint: 'eslint .', build: 'none: shell only', test: 'npm test' } }).map(([k]) => k)) === '["lint","test"]', '--run: lint, build and test in that order; install and "none" are skipped');
  ok(ranLine('abcdef1234', ['lint', 'test']) === 'Ran: abcdef1 lint test OK' && identityProblem('x', 'x@x') && identityProblem('', 'a@b.co') && !identityProblem('Obada', '1+o@users.noreply.github.com'), '--run: the Ran line; a placeholder identity (x <x@x>, the #1017 trailer) or a missing name is refused');
  const q = join(work, 'run');
  mkdirSync(join(q, '.harness'), { recursive: true });
  writeFileSync(join(q, '.harness/profile.json'), JSON.stringify({ commands: { lint: 'true', test: 'test -f marker' } }));
  git(q, 'init', '-q', '-b', 'main'); git(q, 'config', 'user.name', 'T'); git(q, 'config', 'user.email', 't@e.com'); git(q, 'add', '-A'); git(q, 'commit', '-qm', 'a');
  const run = () => node(q, [join(kit, '.harness/tools/precheck.mjs'), '--run', '--base', 'HEAD']);
  r = run();
  ok(r.status === 1 && /test failed/.test(r.stdout + r.stderr) && !/^Ran:/m.test(r.stdout), '--run: a failing test prints no Ran line and fails');
  writeFileSync(join(q, 'marker'), 'x'); git(q, 'add', '-A'); git(q, 'commit', '-qm', 'b');
  r = run();
  const head = git(q, 'rev-parse', 'HEAD').stdout.trim();
  ok(r.status === 0 && r.stdout.trim().split('\n').pop() === `Ran: ${head.slice(0, 7)} lint test OK`, '--run: passing commands end with the Ran line for HEAD');
  writeFileSync(join(q, 'marker'), 'changed');
  r = run();
  ok(r.status === 1 && /uncommitted/.test(r.stdout + r.stderr), '--run: uncommitted changes are refused, so the line names what was tested');
  git(q, 'checkout', '-q', '--', 'marker'); git(q, 'config', 'user.email', 'x@x');
  r = run();
  ok(r.status === 1 && /no usable identity/.test(r.stdout + r.stderr), '--run: a placeholder git identity is refused before anything runs');
}

// --- what CI already runs is left to it (K134, C31) ---------------------------------------------------------------
{
  const { ciLines, ciRuns } = await import('../.harness/tools/precheck.mjs');
  const wf = (on, step = '- run: npm test', job = '') => [{ file: 'ci.yml', text: `on:${on}\njobs:\n  ci:\n    runs-on: x\n${job}    steps:\n      ${step.replace(/\n/g, '\n      ')}\n` }];
  const runs = (w, c = 'npm test') => ciRuns(c, ciLines(w));
  const PR = '\n  pull_request:\n  push:';
  ok(runs(wf(PR)) === 'ci.yml' && runs(wf(' [push, pull_request]')) === 'ci.yml' && runs(wf(PR, "- if: steps.same.outputs.skip != 'true'\n  run: |\n    set -euo pipefail\n    npm test")) === 'ci.yml'
    && runs(wf(PR, '- run: node a.mjs\n- run: node b.mjs'), 'node a.mjs && node b.mjs') === 'ci.yml', 'a command every pull request\'s CI runs, whole or step by step, counts');
  ok(runs(wf('\n  pull_request:\n    branches: [main]')) === 'ci.yml' && runs(wf('\n  pull_request:\n    branches:\n      - main')) === 'ci.yml' && runs(wf('\n  pull_request:\n    branches: [release]')) === null, 'a branch filter counts only when it takes the default branch');
  const not = [wf('\n  push:'), wf('\n  pull_request:\n    paths: [src/**]'), wf('\n  pull_request:\n    types: [labeled]'), wf(PR, '- run: npm test', "    if: github.event_name == 'push'\n"),
    wf(PR, "- if: github.event_name == 'push'\n  run: npm test"), wf(PR, '- run: npm test\n  continue-on-error: true'), wf(PR, '- run: npm test || true'), wf(PR, '- run: npm test -- --only one'),
    wf(PR, '- run: |\n    if [ -n "$X" ]; then\n    npm test\n    fi'), wf(PR, '- run: npm test\n  working-directory: sub'), wf(PR, '- run: >\n    npm\n    test')];
  ok(not.every((w) => runs(w) === null) && runs(wf(PR, '- run: node a.mjs'), 'node a.mjs && node b.mjs') === null, 'no proof (not every pull request, a condition, a filter, a different command, a swallowed failure, one part only) means it runs here');
  const q = join(mkdtempSync(join(tmpdir(), 'precheck-ci-')), 'run');
  mkdirSync(join(q, '.harness'), { recursive: true }); mkdirSync(join(q, '.github/workflows'), { recursive: true });
  writeFileSync(join(q, '.harness/profile.json'), JSON.stringify({ commands: { lint: 'true', test: 'echo full-suite-ran && false' } }));
  writeFileSync(join(q, '.github/workflows/ci.yml'), 'on:\n  pull_request:\njobs:\n  ci:\n    runs-on: x\n    steps:\n      - run: echo full-suite-ran && false\n');
  git(q, 'init', '-q', '-b', 'main'); git(q, 'config', 'user.name', 'T'); git(q, 'config', 'user.email', 't@e.com'); git(q, 'add', '-A'); git(q, 'commit', '-qm', 'a');
  const r = node(q, [join(kit, '.harness/tools/precheck.mjs'), '--run', '--base', 'HEAD']);
  ok(r.status === 0 && /test left to CI \(\.github\/workflows\/ci\.yml runs it/.test(r.stdout) && !/^full-suite-ran/m.test(r.stdout) && /^Ran: [0-9a-f]{7} lint OK$/m.test(r.stdout), '--run leaves that command to CI, and the Ran line names only what ran');
  rmSync(dirname(q), { recursive: true, force: true });
}

console.log(`test-precheck: OK · ${n} checks`);
