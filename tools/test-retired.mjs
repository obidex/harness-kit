#!/usr/bin/env node
// test-retired — nothing that checks or runs still aims at a retired target (K134), on a throwaway repository.
//
//   node tools/test-retired.mjs        exit 0 = every case held

import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync, readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { parseYaml } from '../.harness/tools/lib.mjs';
import { JUDGE } from '../.harness/tools/guard.mjs';
import { entriesOf } from '../.harness/tools/retired.mjs';

let n = 0;
const ok = (cond, what) => { n++; if (!cond) { console.log(`test-retired: FAIL ${n}. ${what}`); process.exit(1); } console.log(`test-retired: ok ${n}. ${what}`); };
const kit = resolve(new URL('..', import.meta.url).pathname);
const d = mkdtempSync(join(tmpdir(), 'retired-'));
const put = (rel, text) => { mkdirSync(dirname(join(d, rel)), { recursive: true }); writeFileSync(join(d, rel), text); };
const env = { ...process.env, GITHUB_ACTIONS: '', GITHUB_STEP_SUMMARY: '' };
const run = () => { spawnSync('git', ['-C', d, 'add', '-A']); return spawnSync(process.execPath, [join(kit, '.harness/tools/retired.mjs'), 'check', '--root', d], { encoding: 'utf8', env }); };
spawnSync('git', ['init', '-q', d]);

put('.github/workflows/watch.yml', 'on: schedule\njobs:\n  a:\n    steps:\n      - run: curl https://old.example.org/health\n');
let r = run();
ok(r.status === 0 && /nothing is listed as retired/.test(r.stdout), 'no list, no failure');
const entry = { pattern: 'old\\.example\\.org', what: 'the old site', since: '2026-12-01', decision: 'D012' };
put('.harness/retired.json', '[]');
ok(run().status === 0, 'an empty list, no failure');
put('.harness/retired.json', JSON.stringify([entry]));
r = run();
ok(r.status === 1 && /\.github\/workflows\/watch\.yml:5 still names the old site, retired 2026-12-01 \(D012\)/.test(r.stderr), 'a workflow that still names it fails, with the file, the line and the decision');
rmSync(join(d, '.github'), { recursive: true });
for (const [f, text] of [['README.md', 'old.example.org'], ['docs/history.txt', 'old.example.org'], ['decisions/D012.md', 'old.example.org'], ['CHANGELOG.md', 'old.example.org'], ['src/app.js', '// old.example.org']]) put(f, `${text}\n`);
put('.harness/kit.lock.json', JSON.stringify({ files: { 'tools/test-kit.mjs': 'x' } }));
put('tools/test-kit.mjs', 'old.example.org\n');
ok(run().status === 0, 'documents, docs, decisions, the changelog, the list itself, app code and kit-managed files are not read');
const fails = (file, text, extra = {}) => { put(file, text); for (const [f, t] of Object.entries(extra)) put(f, t); const x = run(); const hit = x.status === 1 && x.stderr.includes('still names'); for (const f of [file, ...Object.keys(extra)]) rmSync(join(d, f)); return hit; };
ok(fails('.harness/profile.json', '{"commands":{"test":"curl old.example.org"}}'), 'a profile command');
ok(fails('.github/ci-list.json', '["https://old.example.org"]'), 'a CI list');
ok(fails('package.json', '{"scripts":{"e2e":"playwright test --base old.example.org"}}'), 'a package.json script');
ok(fails('tests/smoke.mjs', 'fetch("https://old.example.org")\n') && fails('scripts/check-site.sh', 'curl old.example.org\n'), 'test and check scripts');
ok(fails('ops/targets.txt', 'old.example.org\n', { 'scripts/test-all.sh': 'while read h; do curl "$h"; done < ops/targets.txt\n' }), 'a list a test script names');
put('tests/redirect.test.mjs', 'fetch("https://old.example.org")\n');
put('.harness/retired.json', JSON.stringify([{ ...entry, except: ['tests/redirect.test.mjs'] }]));
ok(run().status === 0, '`except` keeps the one file that must name it');
symlinkSync('/etc/hostname', join(d, 'tests/link.mjs'));
ok(run().status === 0, 'a link is not followed');
put('.harness/retired.json', '{"pattern":"x"}');
r = run();
ok(r.status === 1 && /must be a list/.test(r.stderr), 'a broken list fails, never passes as empty');
ok(entriesOf(JSON.stringify([{ pattern: 'x' }])).problems[0].includes('missing what, since, decision') && entriesOf(JSON.stringify([{ ...entry, pattern: '(' }])).problems.length === 1 && entriesOf(JSON.stringify([{ ...entry, pattern: 'a*' }])).problems[0].includes('matches everything'), 'an entry says what, since when and on whose decision, with a pattern that can fail');
const wf = parseYaml(readFileSync(join(kit, '.harness/templates/workflows/harness-guard.yml'), 'utf8'));
ok(Object.keys(wf.jobs).join() === 'harness-guard' && wf.jobs['harness-guard'].steps.some((s) => /node base\/\.harness\/tools\/retired\.mjs check --root pr/.test(s.run || '')), 'harness-guard runs it, from the base branch, in its one job');
ok(JUDGE.test('.harness/retired.json'), 'a change to the list is a change to what judges a pull request');
rmSync(d, { recursive: true, force: true });
console.log(`test-retired: OK · ${n} checks`);
