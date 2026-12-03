#!/usr/bin/env node
// test-verify — verify.mjs (K085): the checks a change needs, run for real, flakes never green, the feature map.
//
//   node tools/test-verify.mjs        exit 0 = every case held

import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { globRe, checksOf, select, verdictOf, mapRows, mapProblems } from '../.harness/tools/verify.mjs';

const kit = resolve(new URL('..', import.meta.url).pathname);
let n = 0;
const ok = (cond, what) => { n++; if (!cond) { console.log(`test-verify: FAIL ${n}. ${what}`); process.exit(1); } console.log(`test-verify: ok ${n}. ${what}`); };

// --- the pure parts ------------------------------------------------------------------------------------------
ok(globRe('screen/**').test('screen/src/a.js') && globRe('screen/**').test('screen/x') && !globRe('screen/**').test('screenx/a'), 'a folder glob matches inside it, not a look-alike');
ok(globRe('**/*.sql').test('a/b/c.sql') && globRe('**/*.sql').test('c.sql') && !globRe('*.sql').test('a/c.sql') && globRe('src/').test('src/a/b.ts') && globRe('a?.js').test('ab.js'), '** crosses folders, * stays in one, a trailing / is the folder, ? is one character');
const { checks, problems } = checksOf({ verify: { checks: [{ id: 'web', paths: ['web/**'], run: 'true' }, { id: 'db', paths: ['db/**', '**/*.sql'], run: 'true' }] } });
ok(problems.length === 0 && select(checks, ['web/a.ts']).map((c) => c.id).join() === 'web' && select(checks, ['x/y.sql', 'web/a']).map((c) => c.id).join() === 'web,db' && select(checks, ['README.md']).length === 0, 'select names the checks whose paths a change touched, in profile order, and none for an untouched area');
ok(checksOf({}).problems.length === 1 && checksOf({ verify: { checks: [{ id: 'Bad Id', run: 'x', paths: ['a'] }, { id: 'a', paths: [] }, { id: 'a', run: 'x', paths: ['b'] }] } }).problems.length === 4, 'a profile with no checks, a bad id, a missing command or paths, and a duplicate id are each named');
ok(verdictOf([true, true]) === 'PASS' && verdictOf([true, false, true]) === 'FLAKY' && verdictOf([false]) === 'FAIL', 'a check that passes and fails across repeats is FLAKY, never green');
const rows = mapRows('# Features\n\n| Path | What the user sees | Check |\n|---|---|---|\n| Open /systems | every machine with its state | `web` |\n| Place an order | the order in the list | web, db |\n');
ok(rows.length === 2 && rows[1].check === 'web, db', 'the map reads its table rows, header and rule left out');
ok(mapProblems(rows, checks).length === 0 && mapProblems(rows.slice(0, 1), checks).some((p) => /check db is in no feature map row/.test(p)) && mapProblems([{ path: 'x', expected: 'y', check: 'nope' }], checks).some((p) => /does not have/.test(p)) && mapProblems([], checks).some((p) => /no rows/.test(p)), 'map: every check in a row, every row naming a known check, and not empty');

// --- the command, on a real clone ------------------------------------------------------------------------------
const env = { ...process.env, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@e.com', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@e.com', GITHUB_ACTIONS: '', GITHUB_STEP_SUMMARY: '' };
const p = mkdtempSync(join(tmpdir(), 'verify-'));
const put = (rel, text) => { mkdirSync(join(p, rel, '..'), { recursive: true }); writeFileSync(join(p, rel), text); };
const git = (...a) => spawnSync('git', ['-C', p, ...a], { encoding: 'utf8', env });
const verify = (...a) => spawnSync(process.execPath, [join(kit, '.harness/tools/verify.mjs'), ...a, '--root', p], { encoding: 'utf8', env });
// the "real thing": a page that must say Hello, driven by a script reading its output
put('site/page.sh', 'echo "Hello"\n');
put('tools/drive.sh', 'out="$(bash site/page.sh)"; [ "$out" = "Hello" ] || { echo "page says: $out"; exit 1; }\n');
put('tools/flaky.sh', 'f=.flake; if [ -f $f ]; then rm $f; exit 1; else touch $f; fi\n');
put('docs/features.md', '| Path | Sees | Check |\n|---|---|---|\n| Open the page | Hello | page |\n| Ask twice | the same answer | coin |\n');
put('.harness/profile.json', JSON.stringify({ commands: { test: 'true' }, verify: { features: 'docs/features.md', checks: [
  { id: 'page', paths: ['site/**'], run: 'bash tools/drive.sh', shows: 'the page says Hello' },
  { id: 'coin', paths: ['coin/**'], run: 'bash tools/flaky.sh' }] } }));
put('.gitignore', '.flake\n');
git('init', '-q', '-b', 'main'); git('add', '-A'); git('commit', '-qm', 'base');
const base = git('rev-parse', 'HEAD').stdout.trim();
let r = verify('select', '--base', base);
ok(r.status === 0 && /no check matches/.test(r.stdout), 'select: an untouched tree needs no check');
// a real defect planted in the page, before any commit
put('site/page.sh', 'echo "Helo"\n');
r = verify('select', '--base', base);
ok(r.status === 0 && /^page\t/m.test(r.stdout) && !/^coin/m.test(r.stdout), 'select: a change to the page calls for the page check only');
r = verify('run', '--base', base);
ok(r.status === 1 && /page FAIL/.test(r.stdout) && /page says: Helo/.test(r.stdout) && !/^Verified:/m.test(r.stdout), 'run: a planted defect is caught before the commit, with what the real page said');
put('site/page.sh', 'printf "Hello\\n"\n');
r = verify('run', '--base', base);
ok(r.status === 0 && /^Verified: [0-9a-f]{7}\+dirty page OK$/m.test(r.stdout), 'run: the repaired page passes, and the line says the tree is not committed yet');
r = verify('run', '--id', 'coin', '--repeat', '4');
ok(r.status === 1 && /coin FLAKY \(2 of 4 passed\)/.test(r.stdout), 'run --repeat: a check that alternates is FLAKY and fails the run');
r = verify('run', '--id', 'page', '--repeat', '20');
ok(r.status === 0 && /page PASS \(20 of 20 passed\)/.test(r.stdout) && / page x20 OK$/m.test(r.stdout), 'run --repeat 20: the steadiness proof');
r = verify('run', '--id', 'nope');
ok(r.status === 1 && /no verify check named nope/.test(r.stdout + r.stderr), 'run: an unknown id is refused, never a silent pass');
r = verify('map');
ok(r.status === 0, 'map: the feature map names every check');
put('docs/features.md', '| Path | Sees | Check |\n|---|---|---|\n| Open the page | Hello | page |\n');
r = verify('map');
ok(r.status === 1 && /check coin is in no feature map row/.test(r.stdout), 'map: a check no user path explains fails');
// precheck --run runs verify for what the change touched, and names it in the Ran line
put('docs/features.md', '| Path | Sees | Check |\n|---|---|---|\n| Open the page | Hello | page |\n| Ask twice | same | coin |\n');
put('site/page.sh', 'echo "Hi"\n'); git('add', '-A'); git('commit', '-qm', 'break the page');
r = spawnSync(process.execPath, [join(kit, '.harness/tools/precheck.mjs'), '--run', '--root', p, '--base', base], { encoding: 'utf8', env, cwd: p });
ok(r.status === 1 && /verify failed/.test(r.stdout + r.stderr) && !/^Ran:/m.test(r.stdout), 'precheck --run: a broken page fails verify, and no Ran line is printed');
put('site/page.sh', 'echo "Hello"\n'); git('add', '-A'); git('commit', '-qm', 'fix the page');
r = spawnSync(process.execPath, [join(kit, '.harness/tools/precheck.mjs'), '--run', '--root', p, '--base', base], { encoding: 'utf8', env, cwd: p });
ok(r.status === 0 && /^Ran: [0-9a-f]{7} test verify OK$/m.test(r.stdout), 'precheck --run: with verify passing, the Ran line names it');

console.log(`test-verify: OK · ${n} checks`);
