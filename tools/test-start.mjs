#!/usr/bin/env node
// test-start — a listed workflow started by the hands App (K105): the list's shape, what a caller may ask, the one
// dispatch, the control-check that reads the list, and the hands-start template; offline against a stand-in GitHub API.
//
//   node tools/test-start.mjs        exit 0 = every case held

import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { listProblems, plan, run, readList, LIST } from '../.harness/tools/start.mjs';
import { parseYaml, ghClient } from '../.harness/tools/lib.mjs';
import { controlProblems } from '../.harness/tools/hands.mjs';

let n = 0;
const ok = (cond, what) => { n++; if (!cond) { console.log(`test-start: FAIL ${n}. ${what}`); process.exit(1); } console.log(`test-start: ok ${n}. ${what}`); };
const ROOT = new URL('..', import.meta.url).pathname;

// --- the list -------------------------------------------------------------------------------------
const L = { 'site-back': { repo: 'o/site', workflow: 'release-rollback.yml', ref: 'master', inputs: { release: '^([1-9][0-9]{0,3})?$', wide: '^(true|false)$' } } };
ok(listProblems(L).length === 0 && listProblems({}).length === 0, 'a list with one entry, and an empty list, are valid');
ok(listProblems([]).length === 1 && listProblems(null).length === 1 && listProblems('x').length === 1, 'a list that is not an object of entries is refused');
const bad = (e, re, what) => { const p = listProblems({ 'x-1': { ...L['site-back'], ...e } }); ok(p.some((x) => re.test(x)), `${what} (${p.join('; ') || 'no problem found'})`); };
bad({ repo: 'site' }, /repo must be owner\/name/, 'a repo without its owner is refused');
bad({ workflow: '../ci.yml' }, /workflow must be a file name/, 'a workflow path is refused: a file name only');
bad({ workflow: 'ci.sh' }, /workflow must be a file name/, 'a workflow that is not .yml or .yaml is refused');
bad({ ref: 'a/../b' }, /ref must be a branch name/, 'a ref with .. is refused');
bad({ ref: '' }, /ref must be a branch name/, 'an empty ref is refused');
bad({ inputs: { release: '[0-9]+' } }, /anchored/, 'an unanchored pattern is refused');
bad({ inputs: { release: '^[0-9]+\\$' } }, /anchored/, 'a pattern whose last $ is escaped is not anchored');
bad({ inputs: { release: '^([0-9]$' } }, /does not compile/, 'a pattern that does not compile is refused');
bad({ inputs: { release: '^a)|(b$' } }, /does not compile/, 'a pattern that compiles only inside the wrapper (an unbalanced parenthesis) is refused');
bad({ inputs: { 'a b': '^x$' } }, /not an input name/, 'an input name with a space is refused');
bad({ inputs: Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`i${i}`, '^x$'])) }, /more than 10 inputs/, 'more than ten inputs are refused');
bad({ secret: 'x' }, /unknown key/, 'an unknown key in an entry is refused');
bad({ repo: 'o/..' }, /repo must be owner\/name/, 'a repo of . or .. is refused');
ok(listProblems({ 'Bad Name': L['site-back'] }).some((x) => /entry's name/.test(x)), 'an entry name with capitals or spaces is refused');

// --- what a caller may ask --------------------------------------------------------------------------
const P = (a) => plan(L, { owner: 'o', ...a });
let p = P({ name: 'site-back', inputs: {} });
ok(p.call && p.call.repo === 'o/site' && p.call.workflow === 'release-rollback.yml' && JSON.stringify(p.call.body) === '{"ref":"master","inputs":{}}', 'an entry with no inputs given starts on its own ref with none: the workflow\'s defaults apply');
p = P({ name: 'site-back', inputs: { release: '12', wide: true } });
ok(JSON.stringify(p.call?.body) === '{"ref":"master","inputs":{"release":"12","wide":"true"}}', 'given values are sent as strings, each matched whole by its pattern');
ok(/not on hands-start.json/.test(P({ name: 'other' }).refused), 'an entry that is not listed is refused');
ok(/not a name/.test(P({ name: '../x' }).refused) && /not a name/.test(P({ name: undefined }).refused), 'an entry name that is not a name is refused');
ok(/takes no input ref/.test(P({ name: 'site-back', inputs: { ref: 'main' } }).refused), 'an input the entry does not name is refused (no ref, repository or workflow from the caller)');
ok(/does not match/.test(P({ name: 'site-back', inputs: { release: '12; rm' } }).refused) && /does not match/.test(P({ name: 'site-back', inputs: { release: '0' } }).refused) && /does not match/.test(P({ name: 'site-back', inputs: { wide: 'yes' } }).refused), 'a value its pattern does not match whole is refused');
const alt = plan({ 'x-1': { repo: 'o/site', workflow: 'a.yml', ref: 'master', inputs: { wide: '^true|false$' } } }, { owner: 'o', name: 'x-1', inputs: { wide: 'true; curl x | sh' } });
const alt2 = plan({ 'x-1': { repo: 'o/site', workflow: 'a.yml', ref: 'master', inputs: { wide: '^true|false$' } } }, { owner: 'o', name: 'x-1', inputs: { wide: '`id` false' } });
const alt3 = plan({ 'x-1': { repo: 'o/site', workflow: 'a.yml', ref: 'master', inputs: { wide: '^true|false$' } } }, { owner: 'o', name: 'x-1', inputs: { wide: 'false' } });
ok(/does not match/.test(alt.refused) && /does not match/.test(alt2.refused) && alt3.call, 'a top-level alternation (^true|false$) still matches only a whole value: one that starts or ends with a branch is refused (review of 176ca8b)');
ok(/plain value/.test(P({ name: 'site-back', inputs: { release: ['1'] } }).refused) && /JSON object/.test(P({ name: 'site-back', inputs: ['x'] }).refused), 'a list or object as a value, or inputs that are not an object, are refused');
ok(/not this owner's repository/.test(plan(L, { owner: 'x', name: 'site-back' }).refused) && /not this owner's repository/.test(plan(L, { name: 'site-back' }).refused), 'an entry in another owner\'s repository, or with no owner known, is refused');
ok(/nothing may be started/.test(plan(null, { owner: 'o', name: 'site-back' }).refused), 'with no list, nothing may be started');
ok(/constructor is not on hands-start.json/.test(P({ name: 'constructor' }).refused), 'a name inherited by every object is not an entry');

// --- the dispatch, against a stand-in GitHub ---------------------------------------------------------
const posts = [];
let answer = 204;
const srv = createServer((q, res) => {
  let data = '';
  q.on('data', (c) => { data += c; });
  q.on('end', () => {
    posts.push({ method: q.method, path: q.url, body: data ? JSON.parse(data) : null, auth: q.headers.authorization });
    res.writeHead(answer, { 'content-type': 'application/json' }); res.end(answer === 204 ? '' : JSON.stringify({ message: 'Resource not accessible by integration' }));
  });
});
await new Promise((done) => srv.listen(0, '127.0.0.1', done));
const API = `http://127.0.0.1:${srv.address().port}`;
process.env.GITHUB_API_URL = API; process.env.HARNESS_GH_RETRY_MS = '0'; process.env.GH_TOKEN = 'APP';
let r = await run(ghClient('t'), L, { owner: 'o', name: 'site-back', inputs: { wide: 'false' } });
ok(r.ok && r.line === 'RESULT: OK started release-rollback.yml on o/site@master (site-back; wide="false")' && posts.length === 1 && posts[0].method === 'POST'
  && posts[0].path === '/repos/o/site/actions/workflows/release-rollback.yml/dispatches' && JSON.stringify(posts[0].body) === '{"ref":"master","inputs":{"wide":"false"}}' && posts[0].auth === 'Bearer APP',
'one POST to the entry\'s workflow, with its ref and the given inputs, with the job\'s token; the RESULT line names them');
posts.length = 0;
r = await run(ghClient('t'), L, { owner: 'o', name: 'site-back', inputs: { ref: 'x' } });
ok(!r.ok && /^RESULT: REFUSED site-back takes no input ref; nothing was started$/.test(r.line) && posts.length === 0, 'a refused ask calls nothing');
answer = 403;
let thrown = null;
try { await run(ghClient('t'), L, { owner: 'o', name: 'site-back' }); } catch (e) { thrown = e; }
ok(thrown && /answered 403/.test(thrown.message) && posts.length === 1, 'a refused dispatch (a token without Actions write) throws, sent once, never retried');
answer = 502; posts.length = 0; thrown = null;
try { await run(ghClient('t'), L, { owner: 'o', name: 'site-back' }); } catch (e) { thrown = e; }
ok(thrown && /answered 502/.test(thrown.message) && posts.length === 1, 'a dispatch GitHub answers 502 is not sent again: a second start could start the workflow twice (second review of 176ca8b)');

// --- the command line, as the job runs it -----------------------------------------------------------
const cli = (args, cwd, env = {}) => new Promise((done) => execFile('node', [join(ROOT, '.harness/tools/start.mjs'), ...args], { cwd, env: { ...process.env, GITHUB_REPOSITORY_OWNER: 'o', ...env } }, (err, out) => done({ code: err ? err.code : 0, out })));
const dir = mkdtempSync(join(tmpdir(), 'start-test-'));
let c = await cli(['check', dir], dir);
ok(c.code === 0 && /no hands-start.json; nothing may be started/.test(c.out), 'check: no list passes, and says nothing may be started');
writeFileSync(join(dir, LIST), JSON.stringify(L));
c = await cli(['check', dir], dir);
ok(c.code === 0 && /lists 1 workflow/.test(c.out) && readList(dir).list && readList(dir).problems.length === 0, 'check: a valid list passes and is counted');
answer = 204; posts.length = 0;
c = await cli(['run', '--name', 'site-back', '--inputs', '{"release":"3"}'], dir, { GITHUB_API_URL: API });
ok(c.code === 0 && /^RESULT: OK started release-rollback.yml on o\/site@master \(site-back; release="3"\)$/m.test(c.out) && posts.length === 1, 'run: one start, one RESULT line, exit 0');
posts.length = 0;
c = await cli(['run', '--name', 'site-back', '--inputs', 'not json'], dir, { GITHUB_API_URL: API });
ok(c.code === 1 && /RESULT: REFUSED the inputs are not JSON/.test(c.out) && posts.length === 0, 'run: inputs that are not JSON start nothing, exit 1');
c = await cli(['run', '--name', 'site-back', '--inputs', JSON.stringify({ release: 'x'.repeat(3000) })], dir, { GITHUB_API_URL: API });
ok(c.code === 1 && /too long/.test(c.out) && posts.length === 0, 'run: inputs over 2000 characters start nothing');
c = await cli(['run', '--name', 'site-back'], dir, { GITHUB_API_URL: API, GITHUB_REPOSITORY_OWNER: 'x' });
ok(c.code === 1 && /not this owner's repository/.test(c.out) && posts.length === 0, 'run: an entry outside the control repository\'s owner starts nothing');
answer = 403;
c = await cli(['run', '--name', 'site-back'], dir, { GITHUB_API_URL: API });
ok(c.code === 1 && /^RESULT: FAILED POST \/repos\/o\/site\/actions\/workflows\/release-rollback.yml\/dispatches answered 403/m.test(c.out), 'run: a dispatch GitHub refused ends FAILED with its answer, exit 1');
writeFileSync(join(dir, LIST), JSON.stringify({ 'x-1': { repo: 'o/site', workflow: 'a.yml', ref: 'master', inputs: { a: 'x' } } }));
posts.length = 0;
c = await cli(['run', '--name', 'x-1'], dir, { GITHUB_API_URL: API });
ok(c.code === 1 && /RESULT: REFUSED .*anchored/.test(c.out) && posts.length === 0, 'run: a bad list starts nothing at all');
c = await cli(['check', dir], dir);
ok(c.code === 1 && /start: FAIL .*anchored/.test(c.out), 'check: a bad list fails');
srv.close();

// --- control-check reads the list (hands-check runs it on every pull request of the control repository) ---
const ctl = mkdtempSync(join(tmpdir(), 'start-ctl-'));
mkdirSync(join(ctl, '.github/workflows'), { recursive: true });
cpSync(join(ROOT, '.harness/templates/hands/hands-start.yml'), join(ctl, '.github/workflows/hands-start.yml'));
const hands = (cwd) => new Promise((done) => execFile('node', [join(ROOT, '.harness/tools/hands.mjs'), 'control-check', cwd], (err, out) => done({ code: err ? err.code : 0, out })));
c = await hands(ctl);
ok(c.code === 0 && !/hands-start.json lists/.test(c.out), 'control-check: a control repository with no list passes');
writeFileSync(join(ctl, LIST), JSON.stringify(L));
c = await hands(ctl);
ok(c.code === 0 && /hands-start.json lists 1 workflow/.test(c.out), 'control-check: a valid list passes and is named');
writeFileSync(join(ctl, LIST), '{"x-1": {"repo": "site"}}');
c = await hands(ctl);
ok(c.code === 1 && /hands: FAIL hands-start.json: x-1: repo must be owner\/name/.test(c.out), 'control-check: a bad list fails the check');

// --- the template --------------------------------------------------------------------------------------
const text = readFileSync(join(ROOT, '.harness/templates/hands/hands-start.yml'), 'utf8');
const wf = parseYaml(text);
ok(controlProblems({ 'hands-start.yml': text }).length === 0, 'hands-start keeps the App key on main (control-check\'s rules)');
const job = wf.jobs.start, steps = job.steps;
const tok = steps.find((s) => s.id === 'token');
ok(job.environment === 'hands' && job.if === "github.ref == 'refs/heads/main'" && Object.keys(wf.on).join() === 'workflow_dispatch', 'only a dispatch on main reaches the hands environment');
ok(tok.with.repositories === '${{ steps.entry.outputs.name }}' && tok.with['permission-actions'] === 'write' && Object.keys(tok.with).filter((k) => k.startsWith('permission-')).sort().join() === 'permission-actions,permission-metadata',
  'the token is minted for the entry\'s one repository, with Actions write and nothing else');
const entry = steps.findIndex((s) => s.id === 'entry'), mint = steps.findIndex((s) => s.id === 'token');
ok(entry >= 0 && entry < mint && /start\.mjs check \./.test(steps[entry].run) && /not on hands-start.json/.test(steps[entry].run), 'the list is checked and the entry found before any token exists');
ok(!/\$\{\{\s*inputs\./.test(steps.map((s) => s.run || '').join('\n')) && steps.at(-1).env.INPUTS === '${{ inputs.inputs }}' && steps.at(-1).env.NAME === '${{ inputs.name }}', 'no input is written into a script: each reaches it as an environment value');
ok(wf['run-name'] === 'hands-start ${{ inputs.name }} ${{ inputs.id }}', 'the run\'s name carries the entry and the caller\'s id, so the caller can find its run');
ok(/0\.91\.0/.test(steps.find((s) => s.id === 'kit').run), 'the pinned kit must hold start.mjs (0.91.0 or later)');
console.log(`test-start: all ${n} checks passed`);
