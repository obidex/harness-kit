#!/usr/bin/env node
// test-checklist — checklist.mjs (K087): items fire from the diff, and only those reach review and the builder.
//
//   node tools/test-checklist.mjs        exit 0 = every case held

import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, unlinkSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { itemsOf, parseDiff, fire, firedText, lineOf, replay } from '../.harness/tools/checklist.mjs';
import { question } from '../.harness/tools/review.mjs';
import { JUDGE } from '../.harness/tools/guard.mjs';

const kit = resolve(new URL('..', import.meta.url).pathname);
let n = 0;
const ok = (cond, what) => { n++; if (!cond) { console.log(`test-checklist: FAIL ${n}. ${what}`); process.exit(1); } console.log(`test-checklist: ok ${n}. ${what}`); };

const list = [
  { id: 'RUN1', paths: ['.github/workflows/*.yml'], added: 'runs-on:\\s*(ubuntu|windows|macos)', check: 'a job on GitHub-hosted minutes needs the owner\'s OK and an estimate first', why: 'rulebook §3, I030' },
  { id: 'ALR1', paths: ['**/*.sh', '**/*.mjs'], added: 'api\\.telegram\\.org', check: 'only the alerts job sends to Telegram, through notify.mjs', why: 'rulebook §4' },
  { id: 'MIG1', paths: ['db/migrations/**'], check: 'a migration is tier 3: independent review of the file, a verified backup first', why: 'C09, O19', second_look: 'data can be lost' },
  { id: 'DEL1', paths: ['**/*.test.js'], removed: '\\bexpect\\(', check: 'a removed assertion needs its reason (C08)', why: 'C08' },
];
const { items, problems } = itemsOf(JSON.stringify(list));
ok(!problems.length && items.length === 4, 'a well-formed list reads with no problem');
ok(itemsOf(JSON.stringify({ items: list })).items.length === 4, 'the list may also be { items: [...] }');
const bad = itemsOf(JSON.stringify([{ id: 'x y', paths: ['a'] }, { id: 'A', check: 'c', why: 'w' }, { id: 'B', paths: ['a'], check: '', why: '' }, { id: 'C', paths: ['a'], added: '(', check: 'c', why: 'w' }, { id: 'C', paths: ['a'], check: 'c', why: 'w' }])).problems;
ok(bad.length >= 6 && bad.some((p) => /no plain id/.test(p)) && bad.some((p) => /names no paths/.test(p)) && bad.some((p) => /no check/.test(p)) && bad.some((p) => /names no why/.test(p)) && bad.some((p) => /not a regular expression/.test(p)) && bad.some((p) => /named twice/.test(p)), 'a bad id, no trigger paths, no check, no why, a broken expression and a duplicate are each named');
ok(itemsOf('{').problems.length === 1 && itemsOf('{"x":1}').problems.length === 1, 'text that is not JSON, or holds no list, is a problem, never an empty pass');

const diff = (path, added = [], removed = []) => `diff --git a/${path} b/${path}\n--- a/${path}\n+++ b/${path}\n@@ -1 +1 @@\n${removed.map((l) => `-${l}`).join('\n')}\n${added.map((l) => `+${l}`).join('\n')}\n`;
let ch = parseDiff(diff('.github/workflows/ci.yml', ['    runs-on: ubuntu-latest']) + diff('README.md', ['hello']));
ok(Object.keys(ch).join() === '.github/workflows/ci.yml,README.md' && ch['.github/workflows/ci.yml'].added[0] === '    runs-on: ubuntu-latest', 'a unified diff reads as files with their added and removed lines');
ok(fire(items, ch).map((i) => i.id).join() === 'RUN1', 'an item fires when its path matches and an added line matches its expression');
ch = parseDiff(diff('.github/workflows/ci.yml', ['    runs-on: [self-hosted, linux]']));
ok(fire(items, ch).length === 0, 'the same path with no matching line fires nothing: a trigger is the path and the line together');
ch = parseDiff(diff('db/migrations/0042_add.sql', ['alter table x add y int;']));
ok(fire(items, ch).map((i) => i.id).join() === 'MIG1' && /\(second look: data can be lost\)/.test(lineOf(items[2])), 'an item with paths only fires on any change to them, and a second look says why');
ch = parseDiff(diff('src/a.test.js', [], ['  expect(x).toBe(1);']));
ok(fire(items, ch).map((i) => i.id).join() === 'DEL1', 'a removed line can fire an item (a deleted assertion)');
ch = parseDiff('diff --git a/db/migrations/9.sql b/db/migrations/9.sql\n--- a/db/migrations/9.sql\n+++ /dev/null\n@@ -1 +0,0 @@\n-drop table x;\n');
ok(fire(items, ch).map((i) => i.id).join() === 'MIG1', 'a deleted file keeps its path and fires its items');
ch = parseDiff('diff --git a/old/x.sh b/vps/x.sh\n--- a/old/x.sh\n+++ b/vps/x.sh\n@@ -1 +1 @@\n+curl https://api.telegram.org/bot\n');
ok(fire(items, ch).map((i) => i.id).join() === 'ALR1' && 'old/x.sh' in ch, 'a moved file counts on both sides');
const t = firedText(items, parseDiff(diff('.github/workflows/ci.yml', ['runs-on: ubuntu-latest']) + diff('db/migrations/1.sql', ['x'])));
ok(/2 of 4/.test(t) && /- RUN1: a job on GitHub-hosted minutes/.test(t) && /- MIG1:/.test(t) && firedText(items, parseDiff(diff('README.md', ['x']))) === '', 'the text a reviewer reads names only the fired items, and is empty when none fire');

// --- review round 1: GitHub's .diff, a spoofed header line, a slow expression
{
  const gh = [
    'diff --git a/drafts/ci.yml b/.github/workflows/ci.yml', 'similarity index 100%', 'rename from drafts/ci.yml', 'rename to .github/workflows/ci.yml',
    'diff --git a/db/migrations/1.sql b/db/migrations/2.sql', 'similarity index 100%', 'rename from db/migrations/1.sql', 'rename to db/migrations/2.sql',
    'diff --git a/vps/x.sh b/vps/x.sh', 'old mode 100644', 'new mode 100755',
    'diff --git a/assets/a.png b/assets/a.png', 'index 1..2 100644', 'Binary files a/assets/a.png and b/assets/a.png differ',
    'diff --git "a/docs/caf\\303\\251.md" "b/docs/caf\\303\\251.md"', 'index 1..2 100644', '--- "a/docs/caf\\303\\251.md"', '+++ "b/docs/caf\\303\\251.md"', '@@ -1 +1 @@', '-x', '+y',
    'diff --git a/docs/my notes.md b/docs/my notes.md', '--- a/docs/my notes.md', '+++ b/docs/my notes.md', '@@ -1 +1 @@', '+z', '',
  ].join('\n');
  const c = parseDiff(gh);
  ok(['drafts/ci.yml', '.github/workflows/ci.yml', 'db/migrations/1.sql', 'db/migrations/2.sql', 'vps/x.sh', 'assets/a.png', 'docs/café.md', 'docs/my notes.md'].every((f) => f in c) && c['docs/café.md'].added[0] === 'y' && c['docs/my notes.md'].added[0] === 'z',
    `review round 1: a rename, a mode change, a binary, a quoted non-ASCII name and a name with a space each come in from the diff --git line (${Object.keys(c).join(' | ')})`);
  ok(fire(items, c).map((i) => i.id).join() === 'RUN1,ALR1,MIG1', 'a moved workflow and a mode-only script, whose content the diff does not show, fire their line-triggered items (the safe side); a moved migration fires');
  const spoof = parseDiff(['diff --git a/.github/workflows/b.yml b/.github/workflows/b.yml', '--- a/.github/workflows/b.yml', '+++ b/.github/workflows/b.yml', '@@ -1,0 +1,2 @@', '+++ b/README.md', '+    runs-on: ubuntu-latest', ''].join('\n'));
  ok(!('README.md' in spoof) && fire(items, spoof).map((i) => i.id).join() === 'RUN1', 'a line inside a hunk that reads like a header is content: it cannot switch an item off');
  const sql = parseDiff(['diff --git a/src/a.test.js b/src/a.test.js', '--- a/src/a.test.js', '+++ b/src/a.test.js', '@@ -1,2 +0,0 @@', '-- a comment', '-  expect(x)', ''].join('\n'));
  ok(sql['src/a.test.js'].removed.length === 2 && fire(items, sql).map((i) => i.id).join() === 'DEL1', 'a removed line starting with "-- " stays a removed line');
  const crlf = parseDiff('diff --git a/.github/workflows/c.yml b/.github/workflows/c.yml\r\n--- a/.github/workflows/c.yml\r\n+++ b/.github/workflows/c.yml\r\n@@ -1 +1 @@\r\n+runs-on: ubuntu-latest\r\n');
  ok(crlf['.github/workflows/c.yml'] && crlf['.github/workflows/c.yml'].added[0] === 'runs-on: ubuntu-latest', 'CRLF lines lose their \\r, so an expression anchored with $ still matches');
  const slow = itemsOf(JSON.stringify([{ id: 'SLOW', paths: ['**/*.sh'], added: '(\\w+\\s?)+=$', check: 'c', why: 'w' }])).items;
  const t0 = Date.now();
  const f = fire(slow, parseDiff(['diff --git a/x.sh b/x.sh', '--- a/x.sh', '+++ b/x.sh', '@@ -0,0 +1 @@', '+echo this is a perfectly ordinary long shell comment line here ok', ''].join('\n')));
  ok(Date.now() - t0 < 5000 && f.length === 1 && f[0].slow && /ran out of time/.test(lineOf(f[0])), `a catastrophic expression is cut off within its time limit, fires its item on the path and says so (${Date.now() - t0} ms)`);
  ok(itemsOf(JSON.stringify([{ id: 'N', paths: ['a'], added: null, check: 'c', why: 'w' }])).problems.some((p) => /written as text/.test(p)), 'an expression that is not text (null) is a problem, never /null/');
}

// --- the second reviewer gets the fired items, outside the pull request's own tags
const q = question({ model: 'claude-fable-5-2', tag: 'abc', rules: 'R', cutRules: false, pr: { title: 't', body: 'b' }, files: ['x'], diff: 'd', fired: 'The checklist items this change fires (1 of 4): - RUN1' });
const rest = q.messages[0].content[1].text;
ok(rest.indexOf('The checklist items this change fires') >= 0 && rest.indexOf('The checklist items') < rest.indexOf('<pull-request-abc>'), 'review.mjs puts the fired items in its question, before (outside) the pull request and diff tags');
ok(!question({ model: 'claude-fable-5-2', tag: 'abc', rules: 'R', cutRules: false, pr: { title: 't', body: 'b' }, files: ['x'], diff: 'd' }).messages[0].content[1].text.includes('checklist'), 'with no item fired, the question is as before');
ok(JUDGE.test('.harness/checklist.json'), 'the checklist is part of the judge (K084): a change to it needs the review line');

// --- the command, on a real clone
// --- observe mode and replay (K091) ------------------------------------------------------------------
const obs = itemsOf(JSON.stringify([...list, { id: 'OBS1', mode: 'observe', paths: ['**/*.mjs'], added: 'conclusion', check: 'c', why: 'w' }]));
ok(!obs.problems.length && itemsOf(JSON.stringify([{ id: 'M', mode: 'loud', paths: ['a'], check: 'c', why: 'w' }])).problems.some((x) => /mode is observe or enforce/.test(x)), 'mode is observe or enforce; any other word is a problem');
const och = parseDiff(diff('a/b.mjs', ['if (r.conclusion !== "success") return "red";']));
ok(fire(obs.items, och).map((i) => i.id).join() === 'OBS1' && firedText(obs.items, och) === '', 'an observe item fires, but no reviewer or builder reads it');
ok(/\(1 of 4;/.test(firedText(obs.items, parseDiff(diff('.github/workflows/ci.yml', ['runs-on: ubuntu-latest'])))), 'the count a reviewer reads leaves observe items out');
const rp = replay(obs.items, { 79: diff('x.mjs', ['c.conclusion === "x"']), 80: diff('README.md', ['hi']) });
ok(rp.OBS1.mode === 'observe' && rp.OBS1.fired.join() === '79' && rp.MIG1.mode === 'enforce' && rp.MIG1.fired.length === 0, 'replay names, per item, the past changes it fires on, and its mode');
const own = itemsOf(readFileSync(join(kit, '.harness/checklist.json'), 'utf8'));
const cr1 = (line) => fire(own.items, parseDiff(diff('screen/src/x.js', [line]))).some((i) => i.id === 'CR1');
ok(!own.problems.length && own.items.find((i) => i.id === 'CR1')?.mode === 'observe' && cr1('const bad = runs.find((c) => !OK.has(c.conclusion));') && cr1("if (mine.some((r) => r.status === 'completed' && !GOOD.includes(r.conclusion))) return 'red';") && !cr1('const cr = (name, status, conclusion = null) => ({ name, status, conclusion });'), "the kit's own CR1 is well formed, in observe mode, and fires on both missed lines (B03, B07), not on a mere mention");

const env = { ...process.env, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@e.com', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@e.com' };
const p = mkdtempSync(join(tmpdir(), 'checklist-'));
const put = (rel, text) => { mkdirSync(join(p, rel, '..'), { recursive: true }); writeFileSync(join(p, rel), text); };
const git = (...a) => spawnSync('git', ['-C', p, ...a], { encoding: 'utf8', env });
const cl = (...a) => spawnSync(process.execPath, [join(kit, '.harness/tools/checklist.mjs'), ...a, '--root', p], { encoding: 'utf8', env });
let r = cl('fire', '--base', 'HEAD');
ok(r.status === 0 && /no \.harness\/checklist\.json here/.test(r.stdout), 'a project with no checklist fires nothing and says so');
put('.harness/checklist.json', JSON.stringify(list));
put('.github/workflows/ci.yml', 'jobs:\n  a:\n    runs-on: [self-hosted]\n');
git('init', '-q', '-b', 'main'); git('config', 'user.name', 'T'); git('config', 'user.email', 't@e.com'); git('add', '-A'); git('commit', '-qm', 'base');
const base = git('rev-parse', 'HEAD').stdout.trim();
r = cl('check');
ok(r.status === 0 && /4 item\(s\)/.test(r.stdout), 'check: the project\'s list is well formed');
r = cl('fire', '--base', base);
ok(r.status === 0 && /none of 4 item\(s\) fires/.test(r.stdout), 'fire: an untouched tree fires nothing');
put('.github/workflows/ci.yml', 'jobs:\n  a:\n    runs-on: ubuntu-latest\n');
put('db/migrations/1.sql', 'create table t();\n');
r = cl('fire', '--base', base);
ok(r.status === 0 && /- RUN1:/.test(r.stdout) && /- MIG1:/.test(r.stdout) && !/ALR1|DEL1/.test(r.stdout), 'fire: the working tree and an untracked file fire exactly their items');
symlinkSync(join(p, 'gone'), join(p, 'x.sh'));
r = cl('fire', '--base', base);
ok(r.status === 0 && /- ALR1:/.test(r.stdout), 'an untracked file that cannot be read is unseen, so its line items fire (the safe side)');
unlinkSync(join(p, 'x.sh'));
r = cl('fire', '--base', base, '--json');
ok(JSON.parse(r.stdout).map((i) => i.id).join() === 'RUN1,MIG1', 'fire --json lists the fired items');
writeFileSync(join(p, 'past.diff'), diff('src/a.test.js', [], ['expect(1)']));
r = cl('fire', '--diff', join(p, 'past.diff'));
ok(/- DEL1:/.test(r.stdout), 'fire --diff replays a past change\'s diff');
r = cl('fire', '--base', 'nosuchref');
ok(r.status === 1 && /cannot be read/.test(r.stdout + r.stderr), 'a base the clone cannot read fails, never "nothing fires"');
put('.harness/checklist.json', '[{"id":"X"}]');
r = cl('check');
ok(r.status === 1 && /names no paths/.test(r.stdout + r.stderr), 'check fails a list with an item that has no trigger');

// --- a file named like an Object.prototype member is a file (round 2 block)
ch = parseDiff(diff('__proto__', ['x']) + diff('constructor', ['y']) + diff('toString', ['z']));
ok(Object.keys(ch).sort().join() === '__proto__,constructor,toString' && ch.constructor.added[0] === 'y' && ({}).unseen === undefined, 'files named __proto__, constructor and toString parse as files and touch no prototype');
ok(fire(itemsOf(JSON.stringify([{ id: 'ANY', paths: ['**'], check: 'c', why: 'w', added: 'z' }])).items, ch).length === 1, 'an item fires on a file named toString');
ch = parseDiff(diff('.github/workflows/ci.yml', ['x'.repeat(5000) + ' runs-on: ubuntu-latest']));
ok(ch['.github/workflows/ci.yml'].unseen === true && fire(items, ch).map((i) => i.id).includes('RUN1'), 'a line too long to test leaves its file unseen, so its items fire (the safe side)');

// --- precheck --run names the fired items before its Ran line
put('.harness/checklist.json', JSON.stringify(list));
put('.harness/profile.json', JSON.stringify({ commands: { test: 'true' } }));
put('.gitignore', 'past.diff\n');
git('add', '-A'); git('commit', '-qm', 'change');
r = spawnSync(process.execPath, [join(kit, '.harness/tools/precheck.mjs'), '--run', '--root', p, '--base', base], { encoding: 'utf8', env, cwd: p });
ok(r.status === 0 && /- RUN1:/.test(r.stdout) && r.stdout.indexOf('- RUN1:') < r.stdout.indexOf('Ran: '), `precheck --run names the fired items, then its Ran line (${(r.stdout + r.stderr).trim().slice(-300)})`);

const dd = mkdtempSync(join(tmpdir(), 'checklist-diffs-'));
r = spawnSync(process.execPath, [join(kit, '.harness/tools/checklist.mjs'), 'replay', '--diffs', dd, '--root', p], { encoding: 'utf8', env });
ok(r.status === 1 && /holds no diff/.test(r.stderr + r.stdout), 'a replay over no diff fails: an empty replay proves nothing');
mkdirSync(join(dd, 'sub')); writeFileSync(join(dd, '12.diff'), diff('.github/workflows/ci.yml', ['    runs-on: ubuntu-latest'])); writeFileSync(join(dd, '3.diff'), diff('README.md', ['x']));
r = spawnSync(process.execPath, [join(kit, '.harness/tools/checklist.mjs'), 'replay', '--diffs', dd, '--root', p], { encoding: 'utf8', env });
ok(r.status === 0 && /against 2 past change/.test(r.stdout) && /- RUN1 \(enforce\): fired on 1: 12/.test(r.stdout) && /never fired: a prune candidate/.test(r.stdout), `the replay command prints each item's firings and names one that never fired (${r.stdout.trim().slice(0, 300)})`);

console.log(`test-checklist: OK · ${n} checks`);
