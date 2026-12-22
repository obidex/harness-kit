#!/usr/bin/env node
// test-decisions — one file per decision (K052): the register's rules, the next number, the command
// line and the audit's C17, offline on fixtures.
//
//   node tools/test-decisions.mjs        exit 0 = every case held

import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, cpSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { problems, nextId, claimed, openWork, repoOf, logIds, fileId, folderFor, load, verifiedMove, recordedEdit } from '../.harness/tools/decisions.mjs';

let n = 0;
const ok = (cond, what) => { n++; if (!cond) { console.log(`test-decisions: FAIL ${n}. ${what}`); process.exit(1); } console.log(`test-decisions: ok ${n}. ${what}`); };
const kit = new URL('..', import.meta.url).pathname;
const tool = join(kit, '.harness/tools/decisions.mjs');

// the three shapes projects write an entry in
const log = '# DECISIONS\n\n## K001 · 2026-10-04 · LOCKED — first\n\ntext naming K002 and I007 in passing\n\n## K002 · later\n\n**K003** · STANDING — bold form\n\n### K004 deeper heading\n';
ok(logIds(log).join() === 'K001,K002,K003,K004' && fileId('\n\n## K005 · title\nK001 again') === 'K005' && fileId('**I091** · STANDING — x') === 'I091' && fileId('prose first\n## K005') === null,
  'an entry is read from its opening line in each shape the projects use (## K001, ### K004, **K003**); an ID inside the text is not an entry');
ok(folderFor('DECISIONS.md') === 'decisions' && folderFor('docs/DECISIONS.md') === 'docs/decisions', 'the folder is decisions/ beside the log');

const f = (id, body = 'x') => `## ${id} · 2026-11-20 · STANDING — ${body}\n`;
ok(problems({ log, files: { 'K005.md': f('K005'), 'K006.md': f('K006') } }).length === 0, 'new decisions as one file each, numbered after the log, pass');
ok(problems({ log: '', files: { 'A001.md': f('A001') } }).length === 0 && problems({ log, files: {} }).length === 0, 'a project with no log yet, or one that has not written a file yet, passes');
ok(problems({ log, files: { 'K005-bulk.md': f('K005'), 'notes.md': 'x', 'K5.md': f('K5'), 'K006.txt': f('K006') } }).filter((p) => /named <ID>\.md/.test(p)).length === 4,
  'a file not named <ID>.md is refused: the path is the number, so two threads taking one number clash on the pull request');
ok(problems({ log, files: { 'K005.md': f('K006') } }).some((p) => /first line names K006, not K005/.test(p)) && problems({ log, files: { 'K005.md': 'no heading\n' } }).some((p) => /names no decision/.test(p)),
  'a file whose first line names another decision, or none, is refused');
ok(problems({ log, files: { 'K003.md': f('K003') } }).some((p) => /K003 is already an entry in the log/.test(p)), 'a number the log already holds is never used again');
ok(problems({ log: `${log}\n## K006 · appended after the switch\n`, files: { 'K005.md': f('K005') } }).some((p) => /not above the log's last number \(6\)/.test(p)),
  'an entry appended to the log after the switch fails the check: the log is closed (fails without K052)');
ok(problems({ log, files: { 'I005.md': f('I005') } }).some((p) => /the log's decisions are K…, not I…/.test(p)), 'one prefix per register');
ok(problems({ log, files: { 'K005.md': f('K005'), 'K0005.md': f('K0005') } }).some((p) => /K005 is also decisions\/K0005\.md/.test(p)), 'one number is one decision, however it is padded');
ok(problems({ log: `${log}## K002 · again\n`, files: {} }).some((p) => /holds K002 twice/.test(p)), 'a number repeated inside the log is reported');
ok(nextId({ log, files: {} }) === 'K005' && nextId({ log, files: { 'K005.md': '', 'K009.md': '' } }) === 'K010' && nextId({ log: '**I099** · x', files: {} }) === 'I100' && nextId({ log: '', files: {} }) === null,
  'the next ID is one above the highest in the log and the folder, in the same shape');

// K122: what open work claims
{
  const reg = { log, files: { 'K005.md': f('K005') }, folder: 'docs/decisions' };
  ok(claimed(reg, { added: ['docs/decisions/K006.md', 'src/K009.md', 'docs/decisions/K004.md'], texts: ['K008 · proxy', null, 'see K002 and I007, XK007, K0009, K999'] }).join() === 'K006,K008',
    'claimed: a file an open PR adds and a number open work names; not a taken one, another series, another width, a file elsewhere, or a number far above');
  ok(claimed({ log: '', files: {} }, { texts: ['K001'] }).length === 0, 'claimed: nothing for a register with no decision yet');
  const asked = [];
  const own = { author_association: 'OWNER' };
  const call = async (m, p) => { asked.push(p); return /\/files/.test(p) ? [{ filename: 'docs/decisions/K006.md', status: 'added' }, { filename: 'docs/decisions/K007.md', status: 'removed' }] : [{ number: 1, title: 'a', body: 'K010', pull_request: {}, ...own }, { number: 2, title: 'K011', body: null, author_association: 'NONE' }, { number: 3, title: 'b', body: '', pull_request: {}, author_association: 'NONE' }]; };
  const got = await openWork(call, 'o/r');
  ok(claimed(reg, got).join() === 'K006,K010' && asked.length === 2, 'openWork: one listing and each open PR\'s files; a removed file and a stranger\'s text claim nothing');
  ok(repoOf(kit, 'o/r') === 'o/r' && repoOf(kit, 'nope') === null, 'repoOf: the repository given, or none when it is malformed');
}

// the command line, on disk, with the log where the profile says
const d = mkdtempSync(join(tmpdir(), 'decisions-'));
mkdirSync(join(d, '.harness')); mkdirSync(join(d, 'docs/decisions'), { recursive: true });
writeFileSync(join(d, '.harness/profile.json'), JSON.stringify({ canon: { decisions: 'docs/DECISIONS.md' } }));
writeFileSync(join(d, 'docs/DECISIONS.md'), log);
writeFileSync(join(d, 'docs/decisions/K005.md'), f('K005'));
const run = (...a) => spawnSync(process.execPath, [tool, ...a, '--root', d], { encoding: 'utf8' });
let r = run('check');
ok(r.status === 0 && /OK · 4 in docs\/DECISIONS\.md \(closed\), 1 in docs\/decisions\//.test(r.stdout) && run('next').stdout.trim() === 'K006', 'check and next read the log the profile names and the folder beside it');
{ // next, against a stand-in GitHub
  const srv = createServer((q, res) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(/\/files/.test(q.url) ? [{ filename: 'docs/decisions/K006.md', status: 'added' }] : [{ number: 1, title: 'x', body: 'takes K007', pull_request: {}, author_association: 'OWNER' }])); });
  await new Promise((go) => srv.listen(0, '127.0.0.1', go));
  const live = (env, ...a) => new Promise((go) => { const c = spawn(process.execPath, [tool, ...a, '--root', d], { env: { PATH: process.env.PATH, GITHUB_API_URL: `http://127.0.0.1:${srv.address().port}`, HARNESS_GH_CACHE: 'off', ...env } }); let out = '', err = ''; c.stdout.on('data', (x) => { out += x; }); c.stderr.on('data', (x) => { err += x; }); c.on('close', () => go({ out: out.trim(), err })); });
  const a = await live({ GH_TOKEN: 't' }, 'next', '--repo', 'o/r'), b = await live({}, 'next', '--repo', 'o/r'), c = await live({ GH_TOKEN: 't' }, 'next'), e = await live({ GH_TOKEN: 't' }, 'next', '--repo', 'o/r', '--offline');
  srv.close();
  ok(a.out === 'K008' && /already names K006, K007/.test(a.err), 'next skips the numbers open pull requests hold (fails without K122)');
  ok(b.out === 'K006' && /were not looked at \(no GH_TOKEN\)/.test(b.err) && c.out === 'K006' && /no GitHub repository known/.test(c.err) && e.out === 'K006' && e.err === '', 'without a token or a repository it says so and gives this copy\'s number; --offline asks nothing');
}
writeFileSync(join(d, 'docs/decisions/K004.md'), f('K004'));
mkdirSync(join(d, 'docs/decisions/sub'));
r = run('check');
ok(r.status === 1 && /FAIL docs\/decisions\/K004\.md: K004 is already an entry in the log/.test(r.stdout) && /FAIL docs\/decisions\/sub: a decision file is named/.test(r.stdout), 'check fails naming each problem; a folder inside is no decision');
ok(load(d).logFile === 'docs/DECISIONS.md' && load(d, 'other.md').folder === 'decisions', 'a log named on the command line wins over the profile');
rmSync(d, { recursive: true, force: true });

// the kit keeps its own rule: its register passes, and the old file gained nothing
{
  const reg = load(kit, 'DECISIONS.md');
  ok(problems(reg).length === 0 && Object.keys(reg.files).length >= 1 && logIds(reg.log).at(-1) === 'K050', 'the kit\'s own register: K001-K050 in the closed file, each later decision its own file');
  const copy = mkdtempSync(join(tmpdir(), 'decisions-kit-'));
  cpSync(join(kit, 'tools'), join(copy, 'tools'), { recursive: true });
  cpSync(join(kit, '.harness'), join(copy, '.harness'), { recursive: true });
  for (const x of ['examples', 'replay', '.github', 'decisions']) cpSync(join(kit, x), join(copy, x), { recursive: true });
  for (const x of ['README.md', 'CHANGELOG.md']) cpSync(join(kit, x), join(copy, x));
  writeFileSync(join(copy, 'DECISIONS.md'), `${readFileSync(join(kit, 'DECISIONS.md'), 'utf8')}\n## K999 · appended to the closed file\n`);
  const ck = spawnSync(process.execPath, [join(copy, 'tools/check-kit.mjs'), copy], { encoding: 'utf8' });
  ok(ck.status === 1 && /FAIL decisions: .*not above the log's last number \(999\)/.test(ck.stdout), 'check-kit fails a kit whose closed register gained an entry');
  rmSync(copy, { recursive: true, force: true });
}

// audit C17: "a written decision is never edited" is judged against the default branch, not a pull request's own commits
{
  const prof = JSON.parse(readFileSync(join(kit, 'examples/profile.example.json'), 'utf8'));
  const main = prof.branches?.default || 'main';
  const a = mkdtempSync(join(tmpdir(), 'decisions-audit-'));
  const put = (p, text) => { mkdirSync(join(a, p, '..'), { recursive: true }); writeFileSync(join(a, p), text); };
  const g = (...x) => spawnSync('git', ['-C', a, ...x], { encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } });
  const folder = folderFor(prof.canon.decisions);
  put('CLAUDE.md', '# x\n');
  put(prof.canon.decisions, '# d\n\n## K001 · first\n');
  put('.harness/profile.json', JSON.stringify({ ...prof, canon: { ...prof.canon, caps: {}, generated: [] } }));
  put(`${folder}/K002.md`, f('K002'));
  g('init', '-q', '-b', main); g('add', '-A'); g('commit', '-qm', 'fixture');
  const c17 = () => {
    spawnSync(process.execPath, [join(kit, '.harness/tools/audit.mjs'), a, '--json', join(a, '..', 'decisions-audit-out.json')], { encoding: 'utf8' });
    const out = JSON.parse(readFileSync(join(a, '..', 'decisions-audit-out.json'), 'utf8'));
    return (out.results || out).find((x) => x.id === 'C17');
  };
  ok(c17().result === 'PASS', 'audit C17 passes a project whose decision files were only ever added');
  g('checkout', '-qb', 'card');
  put(`${folder}/K003.md`, f('K003', 'draft')); g('add', '-A'); g('commit', '-qm', 'a new decision');
  put(`${folder}/K003.md`, f('K003', 'after the review')); g('add', '-A'); g('commit', '-qm', 'review fix');
  let r = c17();
  ok(r.result === 'PASS', `a decision added on a branch and corrected by a later commit there is not an edit: it reaches the default branch as one addition (${r.evidence})`);
  g('mv', `${folder}/K003.md`, `${folder}/K004.md`); put(`${folder}/K004.md`, f('K004', 'after the review')); g('add', '-A'); g('commit', '-qm', 'the number was taken');
  ok(c17().result === 'PASS', 'nor is renaming it there when its number was taken');
  put(`${folder}/K002.md`, f('K002', 'rewritten')); g('add', '-A'); g('commit', '-qm', 'edit a written decision');
  r = c17();
  ok(r.result === 'FAIL' && r.evidence.includes(`Decision K002 (${folder}/K002.md`) && /was changed after it was written/.test(r.evidence) && !r.evidence.includes('K004'), 'a branch that edits a decision already on the default branch still fails, naming that file only');
  g('checkout', '-q', main); g('merge', '-q', '--squash', 'card'); g('commit', '-qm', 'squash');
  r = c17();
  ok(r.result === 'FAIL' && r.evidence.includes(`Decision K002 (${folder}/K002.md`), 'and once such an edit is on the default branch, its history fails the check');
  // K073: an edit the baseline lists for C17 by its SHA (a redaction on the owner's rule) is skipped; no other is
  const squash = g('rev-parse', 'HEAD').stdout.trim();
  const base = (id, commits) => writeFileSync(join(a, '.harness/audit-baseline.json'), JSON.stringify({ results: [{ id, commits, why: 'a name the owner keeps out of files, redacted' }] }));
  base('A10', [squash.slice(0, 7)]);
  ok(c17().result === 'FAIL', 'a commit listed for another rule does not excuse the edit');
  base('C17', [squash.slice(0, 7)]);
  r = c17();
  ok(r.result === 'PASS' && /1 known edit\(s\) of a decision file in the baseline skipped/.test(r.evidence), `listed for C17 by its short SHA, that edit is skipped and C17 passes, saying so (fails without K073: ${r.evidence})`);
  put(`${folder}/K004.md`, f('K004', 'edited later')); g('add', '-A'); g('commit', '-qm', 'another edit, on the default branch');
  r = c17();
  ok(r.result === 'FAIL' && r.evidence.includes(`Decision K004 (${folder}/K004.md`) && !r.evidence.includes('K002.md'), 'a later edit still fails, naming only its file: the exception never accepts the rule');
  g('checkout', '-qb', 'card2'); g('reset', '-q', '--hard', squash);
  put(`${folder}/K002.md`, f('K002', 'edited again on a branch')); g('add', '-A'); g('commit', '-qm', 'branch edit');
  r = c17();
  ok(r.result === 'FAIL' && r.evidence.includes(`Decision K002 (${folder}/K002.md`), 'and a branch that edits the same file again fails: only the listed commit is skipped');
  rmSync(a, { recursive: true, force: true }); rmSync(join(a, '..', 'decisions-audit-out.json'), { force: true });
}

// audit C17: the closed log's entry moved into its own file, as decisions.md prescribes, removes lines from the
// log; the baseline's `commits` exception skips exactly that commit for the lost-lines test, and nothing else (K067)
{
  const prof = JSON.parse(readFileSync(join(kit, 'examples/profile.example.json'), 'utf8'));
  const main = prof.branches?.default || 'main';
  const a = mkdtempSync(join(tmpdir(), 'decisions-move-'));
  const out = join(a, '..', `${a.split('/').pop()}.json`);
  const put = (p, text) => { mkdirSync(join(a, p, '..'), { recursive: true }); writeFileSync(join(a, p), text); };
  const g = (...x) => spawnSync('git', ['-C', a, ...x], { encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } });
  const commit = (m) => { g('add', '-A'); g('commit', '-qm', m); return g('rev-parse', 'HEAD').stdout.trim(); };
  const folder = folderFor(prof.canon.decisions);
  const closed = '# d\n\n## K001 · first\n\ntext\n';
  put('CLAUDE.md', '# x\n');
  put(prof.canon.decisions, closed);
  put('.harness/profile.json', JSON.stringify({ ...prof, canon: { ...prof.canon, caps: {}, generated: [] } }));
  put(`${folder}/K002.md`, f('K002'));
  g('init', '-q', '-b', main); commit('fixture');
  const audit = (...x) => {
    const r = spawnSync(process.execPath, [join(kit, '.harness/tools/audit.mjs'), a, '--json', out, ...x], { encoding: 'utf8' });
    const c = (JSON.parse(readFileSync(out, 'utf8')).results).find((y) => y.id === 'C17');
    return { ...c, strictFail: r.status !== 0 && /FAIL C17 /.test(r.stdout) };
  };
  put(prof.canon.decisions, `${closed}\n## K003 · appended to the closed log\n\nthe entry\n`); commit('a thread on the older kit appends');
  // a move that is not word for word (one word changed on the way): only the baseline can excuse it (K067)
  put(prof.canon.decisions, closed); put(`${folder}/K003.md`, '## K003 · appended to the closed log\n\nthe entry, reworded\n');
  const moved = commit('the entry moved into its own file');
  let r = audit('--strict');
  ok(r.result === 'FAIL' && r.evidence.includes(`lost lines in 1 recent commit(s) (${moved.slice(0, 7)})`) && r.strictFail, 'a move out of the closed log that changed a word is no verified move, and C17 fails on it under --strict');
  const base = (commits, why = 'K003 moved word for word from the closed log to its own file') => writeFileSync(join(a, '.harness/audit-baseline.json'), JSON.stringify({ results: [{ id: 'C17', commits, why }] }));
  base([moved.slice(0, 7)]);
  r = audit('--strict');
  ok(r.result === 'PASS' && /only gained lines in its last 50 commits; 1 known exception/.test(r.evidence) && !r.strictFail,
    `listed in the baseline for C17 by its short SHA, the move is skipped and C17 passes, saying so (fails without K067: ${r.evidence})`);
  base([moved]);
  ok(audit('--strict').result === 'PASS', 'a full SHA in the baseline skips it too');
  writeFileSync(join(a, '.harness/audit-baseline.json'), JSON.stringify({ results: [{ id: 'A10', commits: [moved.slice(0, 7)], why: 'another rule' }] }));
  ok(audit().result === 'FAIL', 'a commit listed for another rule is not skipped by C17');
  base([moved.slice(0, 7)]);
  put(prof.canon.decisions, '# d\n\n## K001 · first, rewritten\n\ntext\n');
  const edit = commit('an edit of the closed log');
  r = audit('--strict');
  ok(r.result === 'FAIL' && r.evidence.includes(`lost lines in 1 recent commit(s) (${edit.slice(0, 7)})`) && !r.evidence.includes(moved.slice(0, 7)) && r.strictFail,
    'a later commit that loses a line still fails C17, naming only that commit: the exception never accepts the rule');
  ok(r.evidence.includes(`lost lines in 1 recent commit(s) (${edit.slice(0, 7)})`), 'and says so in plain words');
  put(prof.canon.decisions, closed); const undo = commit('the edit undone');
  base([moved.slice(0, 7), edit.slice(0, 7), undo.slice(0, 7)]);
  put('.harness/profile.json', JSON.stringify({ ...prof, canon: { ...prof.canon, caps: { 'CLAUDE.md': 1 }, generated: [] } })); commit('a cap');
  r = audit('--strict');
  ok(r.result === 'FAIL' && /CLAUDE\.md \d+ B > cap 1/.test(r.evidence) && !/lost lines/.test(r.evidence) && r.strictFail, 'a C17 commits entry never hides the rule\'s other checks: a cap over still fails under --strict');
  rmSync(a, { recursive: true, force: true }); rmSync(out, { force: true });
}

// #105: a known commit is skipped by its record only: U+001E and a listed SHA planted in a commit's diff or message never
// open a record of their own, so the lines after them are still judged (each case passed before the fix)
{
  const prof = JSON.parse(readFileSync(join(kit, 'examples/profile.example.json'), 'utf8'));
  const main = prof.branches?.default || 'main';
  const a = mkdtempSync(join(tmpdir(), 'decisions-plant-'));
  const out = join(a, '..', `${a.split('/').pop()}.json`);
  const put = (p, text) => { mkdirSync(join(a, p, '..'), { recursive: true }); writeFileSync(join(a, p), text); };
  const g = (...x) => spawnSync('git', ['-C', a, ...x], { encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } });
  const commit = (m) => { g('add', '-A'); g('commit', '-qm', m); return g('rev-parse', 'HEAD').stdout.trim(); };
  const closed = '# d\n\n## K001 · first\n\ntext\n';
  put('CLAUDE.md', '# x\n'); put(prof.canon.decisions, closed);
  put('.harness/profile.json', JSON.stringify({ ...prof, canon: { ...prof.canon, caps: {}, generated: [] } }));
  g('init', '-q', '-b', main);
  const known = commit('fixture');
  const result = (id) => {
    spawnSync(process.execPath, [join(kit, '.harness/tools/audit.mjs'), a, '--json', out], { encoding: 'utf8' });
    return JSON.parse(readFileSync(out, 'utf8')).results.find((y) => y.id === id);
  };
  writeFileSync(join(a, '.harness/audit-baseline.json'), JSON.stringify({ results: [{ id: 'C17', commits: [known.slice(0, 7)], why: 'a known move' }, { id: 'A10', commits: [known.slice(0, 7)], why: 'a known trailer' }, { id: 'O09', commits: [known.slice(0, 7)], why: 'a known trailer' }] }));
  commit('baseline');
  // one commit adds U+001E and the known SHA near the top of the closed log, and removes a line further down
  put(prof.canon.decisions, `# d\n\x1e${known}\n\n## K001 · first\n\ntext, rewritten\n`);
  const plant = commit('a planted record mark');
  ok(g('show', '--format=', plant).stdout.includes(`+\x1e${known}`), 'the fixture plants U+001E and the known SHA in the diff, ahead of the removed line');
  let r = result('C17');
  ok(r.result === 'FAIL' && r.evidence.includes(`lost lines in 1 recent commit(s) (${plant.slice(0, 7)})`), `a planted U+001E and known SHA in the diff do not skip the lines the commit removes below them (fails without #105: ${r.evidence})`);
  // a commit message that plants the same mark ahead of a Claude trailer
  g('commit', '-q', '--allow-empty', '-m', `a planted mark\n\n\x1e${known}\nCo-authored-by: Claude <noreply@anthropic.com>`);
  const msg = g('rev-parse', 'HEAD').stdout.trim();
  ok(g('log', '-1', '--format=%b', msg).stdout.includes(`\x1e${known}`), 'the fixture plants U+001E and the known SHA in the message body, ahead of the trailer');
  r = result('A10');
  ok(r.result === 'FAIL' && r.evidence.includes(msg.slice(0, 10)), `a planted U+001E and known SHA in a message do not skip the trailer after them (fails without #105: ${r.evidence})`);
  r = result('O09');
  ok(/1 of the last 200 commits carry Claude attribution/.test(r.evidence), `O09 counts that commit too (fails without #105: ${r.evidence})`);
  rmSync(a, { recursive: true, force: true }); rmSync(out, { force: true });
}

// kit#166 findings: C17's lost-lines test reads removed lines inside a hunk, so a removed Markdown bullet (`-- point` in
// the diff) is a lost line; and a known-commit entry skips a record only on the full SHA it resolves to, so a commit
// made to share a listed short prefix is never skipped with it (each case passed before the fix)
{
  const prof = JSON.parse(readFileSync(join(kit, 'examples/profile.example.json'), 'utf8'));
  const main = prof.branches?.default || 'main';
  const a = mkdtempSync(join(tmpdir(), 'decisions-166-'));
  const out = join(a, '..', `${a.split('/').pop()}.json`);
  const put = (p, text) => { mkdirSync(join(a, p, '..'), { recursive: true }); writeFileSync(join(a, p), text); };
  const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', GIT_AUTHOR_DATE: '1700000000 +0000', GIT_COMMITTER_DATE: '1700000000 +0000' };
  const g = (...x) => spawnSync('git', ['-C', a, ...x], { encoding: 'utf8', env });
  const commit = (m) => { g('add', '-A'); g('commit', '-qm', m); return g('rev-parse', 'HEAD').stdout.trim(); };
  put('CLAUDE.md', '# x\n'); put(prof.canon.decisions, '# d\n\n## K001 · first\n\n- a point\n- another point\n');
  put('.harness/profile.json', JSON.stringify({ ...prof, canon: { ...prof.canon, caps: {}, generated: [] } }));
  g('init', '-q', '-b', main);
  commit('fixture');
  const result = (id) => {
    spawnSync(process.execPath, [join(kit, '.harness/tools/audit.mjs'), a, '--json', out], { encoding: 'utf8' });
    return JSON.parse(readFileSync(out, 'utf8')).results.find((y) => y.id === id);
  };
  put(prof.canon.decisions, '# d\n\n## K001 · first\n\n- a point\n');
  const bullet = commit('drop a bullet');
  ok(g('show', '--format=', bullet).stdout.includes('\n-- another point'), 'the fixture removes a Markdown bullet, which the diff shows as `-- another point`');
  let r = result('C17');
  ok(r.result === 'FAIL' && r.evidence.includes(`lost lines in 1 recent commit(s) (${bullet.slice(0, 7)})`), `a removed line that starts with "-" is a lost line (fails without kit#166 finding 1: ${r.evidence})`);
  // two sibling commits whose SHAs share their first 7 characters (found by hashing candidate messages), merged
  const tree = g('rev-parse', 'HEAD^{tree}').stdout.trim(), parent = g('rev-parse', 'HEAD').stdout.trim();
  const msg = (i) => `fixture ${i}\n\nCo-authored-by: Claude <noreply@anthropic.com>\n`;
  const sha = (i) => { const body = `tree ${tree}\nparent ${parent}\nauthor t <t@t> 1700000000 +0000\ncommitter t <t@t> 1700000000 +0000\n\n${msg(i)}`; return createHash('sha1').update(`commit ${Buffer.byteLength(body)}\0${body}`).digest('hex'); };
  const byPrefix = new Map();
  let pair = null;
  for (let i = 0; !pair && i < 2e6; i++) { const h = sha(i), p = h.slice(0, 7); if (byPrefix.has(p)) pair = [byPrefix.get(p), i]; else byPrefix.set(p, i); }
  const make = (i) => spawnSync('git', ['-C', a, 'commit-tree', tree, '-p', parent, '-F', '-'], { input: msg(i), encoding: 'utf8', env }).stdout.trim();
  const [known, twin] = pair.map(make);
  ok(known === sha(pair[0]) && twin === sha(pair[1]) && known !== twin && known.slice(0, 7) === twin.slice(0, 7), `the fixture makes two commits that share a 7-character prefix (${known.slice(0, 7)})`);
  g('merge', '-q', '--no-ff', '-m', 'merge', known); g('merge', '-q', '--no-ff', '-m', 'merge 2', twin);
  writeFileSync(join(a, '.harness/audit-baseline.json'), JSON.stringify({ results: [{ id: 'A10', commits: [known.slice(0, 7)], why: 'a known trailer' }] }));
  r = result('A10');
  ok(r.result === 'FAIL' && r.evidence.includes(twin.slice(0, 10)), `a commit that shares a listed short prefix is not skipped with the listed one (fails without kit#166 finding 2: ${r.evidence})`);
  writeFileSync(join(a, '.harness/audit-baseline.json'), JSON.stringify({ results: [{ id: 'A10', commits: [known], why: 'a known trailer' }] }));
  r = result('A10');
  ok(r.result === 'FAIL' && r.evidence.includes(twin.slice(0, 10)) && !r.evidence.includes(known.slice(0, 10)) && /1 known exception/.test(r.evidence), `listed by its full SHA, only the known commit is skipped (${r.evidence})`);
  rmSync(a, { recursive: true, force: true }); rmSync(out, { force: true });
}

// K079: a word-for-word move out of the closed log is proved by the audit itself; a past edit of a written decision is
// answered by a newer decision that names it and its commit; `new --supersedes` writes that decision
{
  const prof = JSON.parse(readFileSync(join(kit, 'examples/profile.example.json'), 'utf8'));
  const main = prof.branches?.default || 'main';
  const a = mkdtempSync(join(tmpdir(), 'decisions-k079-'));
  const out = join(a, '..', `${a.split('/').pop()}.json`);
  const put = (p, text) => { mkdirSync(join(a, p, '..'), { recursive: true }); writeFileSync(join(a, p), text); };
  const g = (...x) => spawnSync('git', ['-C', a, ...x], { encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } });
  const commit = (m) => { g('add', '-A'); g('commit', '-qm', m); return g('rev-parse', 'HEAD').stdout.trim(); };
  const folder = folderFor(prof.canon.decisions);
  const closed = '# d\n\n## K001 · first\n\ntext\n';
  put('CLAUDE.md', '# x\n'); put(prof.canon.decisions, closed);
  put('.harness/profile.json', JSON.stringify({ ...prof, canon: { ...prof.canon, caps: {}, generated: [] } }));
  put(`${folder}/K002.md`, f('K002'));
  g('init', '-q', '-b', main); commit('fixture');
  const c17 = () => {
    spawnSync(process.execPath, [join(kit, '.harness/tools/audit.mjs'), a, '--json', out], { encoding: 'utf8' });
    return JSON.parse(readFileSync(out, 'utf8')).results.find((y) => y.id === 'C17');
  };
  put(prof.canon.decisions, `${closed}\n## K003 · appended to the closed log\n\nthe entry\nsecond line\n`); commit('appended on an older kit');
  put(prof.canon.decisions, closed); put(`${folder}/K003.md`, '## K003 · appended to the closed log\n\nthe entry\nsecond line\n');
  const moved = commit('moved word for word');
  let r = c17();
  ok(r.result === 'PASS' && r.evidence.includes(`1 verified move(s) out of the closed log (${moved.slice(0, 7)})`), `a word-for-word move into its own file passes with no baseline line, and says so (fails without K079: ${r.evidence})`);
  // a past edit of a written decision on the default branch
  put(`${folder}/K002.md`, f('K002', 'a section added later')); const edit = commit('an edit of a written decision');
  r = c17();
  ok(r.result === 'FAIL' && r.evidence.includes(`Decision K002 (${folder}/K002.md, commit ${edit.slice(0, 7)})`) && r.evidence.includes(`decisions.mjs new --supersedes K002 --commits ${edit.slice(0, 7)}`),
    'the edit fails in plain words, naming the decision, its commit and the command that writes the answer');
  const tool = (...x) => spawnSync(process.execPath, [join(kit, '.harness/tools/decisions.mjs'), ...x, '--root', a], { encoding: 'utf8' });
  let w = tool('new', '--supersedes', 'K002', '--commits', 'zz12345');
  ok(w.status === 1 && /takes SHAs/.test(w.stderr), 'new refuses a commit that is no SHA');
  ok(tool('new', '--supersedes', 'K777').status === 1 && tool('new', '--commits', edit.slice(0, 7)).status === 1, 'new refuses a decision the register does not hold, and commits without the decision they changed');
  // a newer decision that names the decision but another commit does not answer this edit
  g('checkout', '-qb', 'other');
  put(`${folder}/K004.md`, '## K004 · 2026-11-27 · STANDING — x\n\nSupersedes K002, changed in 0123abc.\n'); commit('a record of another commit');
  ok(c17().result === 'FAIL', 'a newer decision naming another commit does not answer the edit');
  g('checkout', '-q', main); g('branch', '-qD', 'other');
  w = tool('new', '--supersedes', 'K002', '--commits', edit.slice(0, 7), '--title', 'the section added to K002', '--date', '2026-11-27');
  const text = readFileSync(join(a, folder, 'K004.md'), 'utf8');
  ok(w.status === 0 && w.stdout.trim() === `${folder}/K004.md` && text.startsWith('## K004 · 2026-11-27 · STANDING — the section added to K002') && text.includes(`**Supersedes** K002`) && text.includes(edit.slice(0, 7)),
    'new --supersedes writes the next free file in the register\'s shape, pointing to the decision and the commits that changed it');
  ok(tool('new', '--supersedes', 'K002').stdout.trim() === `${folder}/K005.md` && existsSync(join(a, folder, 'K005.md')), 'a second one takes the next number; nothing is overwritten');
  rmSync(join(a, folder, 'K005.md'));
  g('checkout', '-qb', 'record'); commit('the record');
  r = c17();
  ok(r.result === 'PASS' && r.evidence.includes(`1 past edit(s) of a decision recorded by a newer decision (${edit.slice(0, 7)})`), `with that decision on the pull request, the past edit is answered and C17 passes (fails without K079: ${r.evidence})`);
  put(`${folder}/K002.md`, f('K002', 'edited again here')); commit('an edit on the pull request itself');
  r = c17();
  ok(r.result === 'FAIL' && r.evidence.includes(`Decision K002 (${folder}/K002.md, this change)`) && r.evidence.includes('undo the edit here'), 'an edit on the pull request itself still fails, whatever a decision says');
  ok(recordedEdit(edit, ['K002'], { 'K002.md': f('K002'), 'K001.md': `K002 ${edit.slice(0, 7)}` }) === false && recordedEdit(edit, ['K002'], { 'K003.md': `K002 ${edit.slice(0, 6)}` }) === false,
    'only a newer decision of the series records an edit, and it names at least 7 characters of the SHA');
  rmSync(a, { recursive: true, force: true }); rmSync(out, { force: true });
}
// verifiedMove on its own: word for word, in order, nothing added
{
  const diff = (removed, added) => `diff --git a/DECISIONS.md b/DECISIONS.md\n--- a/DECISIONS.md\n+++ b/DECISIONS.md\n@@ -1 +1 @@\n${removed.map((l) => `-${l}`).join('\n')}\ndiff --git a/decisions/K009.md b/decisions/K009.md\nnew file mode 100644\n--- /dev/null\n+++ b/decisions/K009.md\n@@ -0,0 +1 @@\n${added.map((l) => `+${l}`).join('\n')}\n`;
  const e = ['## K009 · x', '', 'body line'];
  ok(verifiedMove(diff(e, e), 'DECISIONS.md', 'decisions') && verifiedMove(diff([...e, ''], e), 'DECISIONS.md', 'decisions'), 'the same lines, blank lines aside, are a verified move');
  ok(!verifiedMove(diff(e, [...e, 'one more']), 'DECISIONS.md', 'decisions') && !verifiedMove(diff(e, ['## K009 · x', 'body lines']), 'DECISIONS.md', 'decisions') && !verifiedMove(diff(['## K009 · x', 'body line', 'more'], e), 'DECISIONS.md', 'decisions'),
    'a line added, changed or left behind is no verified move');
}

console.log(`test-decisions: OK · ${n} checks`);
