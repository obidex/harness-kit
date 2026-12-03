#!/usr/bin/env node
// test-stamp — how each merged change was verified (K088): the stamp read from a description, and the list.
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { join, resolve } from 'node:path';
import { stampOf, stamped } from '../.harness/tools/stamp.mjs';

const kit = resolve(import.meta.dirname, '..');
let n = 0;
const ok = (cond, what) => { n++; if (!cond) { console.log(`test-stamp: FAIL ${n}. ${what}`); process.exit(1); } console.log(`test-stamp: ok ${n}. ${what}`); };

const H = 'abcdef1234567890abcdef1234567890abcdef12';
const pr = (body, extra = {}) => ({ head: { sha: H }, body, user: { type: 'User' }, ...extra });
ok(stampOf(pr(`Verified: ${H.slice(0, 7)} verify infra sql-live`)).kind === 'verify', 'a Verified line on the head gives its kind');
ok(stampOf(pr('nothing')).kind === 'missing', 'no Verified line is missing');
ok(stampOf(pr(`Verified: ${H.slice(0, 7)} none no check exists for docs`)).kind === 'none', 'an honest none is none');
const older = stampOf(pr('Verified: 1234567 review round 2'));
ok(older.kind === 'review' && older.older === true, 'a stamp of an older commit keeps its kind and says so');
ok(stampOf(pr(`Verified: 1234567 none\nVerified: ${H.slice(0, 7)} rehearsal store`)).kind === 'rehearsal', 'the head\'s stamp wins over an older one');
ok(stampOf(pr('', { user: { type: 'Bot' } })).kind === 'bot', 'a bot\'s pull request is bot');
ok(stampOf(pr('```\nVerified: abcdef1 verify\n```')).kind === 'missing', 'a stamp in a code block does not count');
const rows = stamped([{ number: 1, merged_at: '2026-12-01T00:00:00Z', ...pr('x') }, { number: 2, merged_at: null, ...pr('x') }, { number: 3, merged_at: '2026-11-01T00:00:00Z', ...pr('x') }], '2026-11-15');
ok(rows.length === 1 && rows[0].number === 1, 'only pull requests merged since the date count; closed unmerged ones never');

// the command, against a stand-in GitHub
const list = [
  { number: 10, title: 'a', merged_at: '2026-12-02T10:00:00Z', updated_at: '2026-12-02T10:00:00Z', ...pr(`Verified: ${H.slice(0, 7)} verify x`) },
  { number: 11, title: 'b', merged_at: '2026-12-02T11:00:00Z', updated_at: '2026-12-02T11:00:00Z', ...pr('no stamp') },
  { number: 12, title: 'c', merged_at: '2026-12-02T12:00:00Z', updated_at: '2026-12-02T12:00:00Z', ...pr(`Verified: ${H.slice(0, 7)} none docs only`) },
];
const srv = await new Promise((done) => {
  const s = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(u.pathname === '/repos/o/r/pulls' && u.searchParams.get('page') === '1' ? list : []));
  });
  s.listen(0, '127.0.0.1', () => done(s));
});
const run = (args) => new Promise((done) => execFile(process.execPath, [join(kit, '.harness/tools/stamp.mjs'), ...args],
  { env: { ...process.env, GITHUB_API_URL: `http://127.0.0.1:${srv.address().port}`, GH_TOKEN: 't' } }, (err, stdout, stderr) => done({ code: err ? err.code : 0, stdout, stderr })));
let r = await run(['list', '--repo', 'o/r', '--since', '2026-12-01']);
ok(r.code === 0 && /3 merged since 2026-12-01: verify 1, rehearsal 0, review 0, none 1, missing 1, bot 0/.test(r.stdout), 'list counts each kind');
ok(/- #11 .*missing/.test(r.stdout) && /- #12 .*none: c — docs only/.test(r.stdout) && !/- #10/.test(r.stdout), 'list names the changes stamped none or missing, and only those');
r = await run(['list', '--repo', 'o/r', '--since', '2026-12-01', '--all']);
ok(/- #10 .*verify/.test(r.stdout), '--all names every change');
r = await run(['list', '--repo', 'o/r', '--since', '2026-12-01', '--json']);
ok(JSON.parse(r.stdout).length === 3, '--json gives the rows');
r = await run(['list', '--repo', 'bad']);
ok(r.code === 1, 'a bad repository name is refused');
srv.close();
console.log(`test-stamp: OK · ${n} checks`);
