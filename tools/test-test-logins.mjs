#!/usr/bin/env node
// test-test-logins — one test login per staff role (K114), offline: a stand-in auth server and REST API on this
// machine, a project folder in a temporary git repository.
//
//   node tools/test-test-logins.mjs        exit 0 = every case held

import { createServer } from 'node:http';
import { execFileSync, spawnSync, spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, statSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { problems, target, make, environment, code } from '../.harness/tools/test-logins.mjs';

let n = 0;
const ok = (cond, what) => { n++; if (!cond) { console.log(`test-test-logins: FAIL ${n}. ${what}`); process.exit(1); } console.log(`test-test-logins: ok ${n}. ${what}`); };
const TOOL = fileURLToPath(new URL('../.harness/tools/test-logins.mjs', import.meta.url));
const throws = async (fn, re) => { try { await fn(); return false; } catch (e) { return re.test(e.message); } };

// --- the list --------------------------------------------------------------------------------------------
const good = {
  file: '.playground/logins.json',
  logins: [
    { key: '', email: 'viewer@playground.test' },
    { key: 'CASHIER', email: 'cashier@playground.test', steps: [{ method: 'POST', path: '/rest/v1/user_roles?on_conflict=user_id,role_id', prefer: 'resolution=merge-duplicates', body: { user_id: '$USER_ID', role_id: 'r-cash' } }] },
    { key: 'CUSTOMER', email: 'customer@shop.example', signIn: 'code', userMetadata: { name: 'Test Customer' } },
  ],
};
ok(problems(good).length === 0, 'a sound list passes');
ok(problems({ ...good, logins: [{ key: 'A', email: 'someone@gmail.com' }] }).some((p) => /reserved test domain/.test(p)), 'an email outside the reserved test domains is refused: no real person\'s account is touched');
ok(problems({ ...good, logins: [{ key: 'A', email: 'a@x.test', password: 'hunter2' }] }).some((p) => /never written/.test(p)), 'a password written in the list is refused');
ok(problems({ ...good, logins: [{ key: 'A', email: 'a@x.test' }, { key: 'A', email: 'b@x.test' }] }).some((p) => /twice/.test(p)), 'one key twice is refused');
ok(problems({ ...good, logins: [{ key: 'A', email: 'a@x.test', steps: [{ method: 'POST', path: '/auth/v1/admin/users' }] }] }).some((p) => /REST API/.test(p)), 'a step goes only to the REST API, never the auth admin');
ok(['/rest/v1/../../auth/v1/admin/users', '/rest/v1/%2e%2e/%2e%2e/auth/v1/admin/users', '/rest/v1/..%2f..%2fauth/v1/admin/users', '/rest/v1\\..\\auth'].every((path) => problems({ ...good, logins: [{ key: 'A', email: 'a@x.test', steps: [{ method: 'POST', path }] }] }).some((p) => /REST API/.test(p))), 'a step that climbs out of the REST API by dot segments or escapes is refused');
ok(['real@gmail.com@x.test', 'a@gmail.com,b@x.test', 'a@gmail.com\n@x.test', 'a b@x.test'].every((email) => problems({ ...good, logins: [{ key: 'A', email }] }).some((p) => /reserved test domain/.test(p))), 'an email that hides a second address is refused');
ok(problems({ ...good, logins: [null] }).some((p) => /is an object/.test(p)) && problems({ ...good, logins: [{ key: 'A', email: 'a@x.test', steps: 'x' }] }).some((p) => /is a list/.test(p)), 'a malformed login or steps is named, not a crash');
ok(problems({ ...good, logins: [{ key: 'a', email: 'a@x.test' }] }).some((p) => /upper-case/.test(p)), 'keys are environment-variable shaped');
ok(problems(JSON.parse(readFileSync(fileURLToPath(new URL('../examples/test-logins.example.json', import.meta.url)), 'utf8'))).length === 0, 'the kit\'s example list is sound');
ok(problems({ logins: [] }).length === 2, 'no file and no logins: two problems');

// --- the guard ---------------------------------------------------------------------------------------------
const K = { SUPABASE_SERVICE_ROLE_KEY: 'local-key' };
ok(target(good, { ...K, SUPABASE_URL: 'http://127.0.0.1:54321' }).base === 'http://127.0.0.1:54321', 'this machine is a playground');
ok(target(good, { ...K, NEXT_PUBLIC_SUPABASE_URL: 'http://localhost:54321' }).base === 'http://localhost:54321', 'the app\'s own URL variable is read too');
ok(target(good, { ...K, SUPABASE_URL: 'http://db.playground.test' }).base === 'http://db.playground.test', 'a .test name is a playground');
ok(await throws(() => target(good, { ...K, SUPABASE_URL: 'https://abcd.supabase.co' }), /hosted Supabase project/), 'a hosted Supabase project is refused');
ok(await throws(() => target({ ...good, allowHosts: ['abcd.supabase.co'] }, { ...K, SUPABASE_URL: 'https://abcd.supabase.co' }), /hosted/), 'a hosted project is refused even when allowed by name');
for (const h of ['abcd.supabase.co.', 'abcd.supabase.co..', 'ABCD.SUPABASE.CO', 'abcd.supabase.in', 'abcd.supabase.net']) ok(await throws(() => target({ ...good, allowHosts: [h] }, { ...K, SUPABASE_URL: `https://${h}`, TEST_LOGINS_ALLOW_HOSTS: h }), /hosted/), `a hosted project in another spelling is refused even when allowed: ${h}`);
ok(await throws(() => target(good, { ...K, SUPABASE_URL: 'ftp://localhost' }), /http/), 'a URL that is not http(s) is refused');
ok(await throws(() => target(good, { ...K, SUPABASE_URL: 'https://staging.shop.example' }), /not this machine/), 'another machine is refused');
ok(target(good, { ...K, SUPABASE_URL: 'https://staging.shop.example', TEST_LOGINS_ALLOW_HOSTS: 'staging.shop.example' }).base === 'https://staging.shop.example', 'unless allowed by name (TEST_LOGINS_ALLOW_HOSTS, kept out of the repository)');
ok(await throws(() => target(good, { SUPABASE_URL: 'http://127.0.0.1:1' }), /SUPABASE_SERVICE_ROLE_KEY/), 'no service key: refused, naming the variable');
ok(await throws(() => target(good, K), /URL/), 'no URL: refused, naming the variables');

// --- a stand-in auth server and REST API ---------------------------------------------------------------------
const db = { users: [], rest: [], calls: [], auth: [] };
let nextId = 1;
const srv = createServer((req, res) => {
  let body = '';
  req.on('data', (d) => { body += d; });
  req.on('end', () => {
    const json = body ? JSON.parse(body) : null;
    db.calls.push({ method: req.method, url: req.url, body: json, prefer: req.headers.prefer });
    db.auth.push(req.headers.authorization);
    const send = (status, obj) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
    const u = new URL(req.url, 'http://x');
    if (req.method === 'GET' && u.pathname === '/auth/v1/admin/users') {
      const page = Number(u.searchParams.get('page'));
      const per = Number(u.searchParams.get('per_page'));
      return send(200, { users: db.users.slice((page - 1) * per, page * per) });
    }
    if (req.method === 'POST' && u.pathname === '/auth/v1/admin/users') {
      const user = { id: `u-${nextId++}`, ...json };
      db.users.push(user);
      return send(200, user);
    }
    const m = u.pathname.match(/^\/auth\/v1\/admin\/users\/(.+)$/);
    if (req.method === 'PUT' && m) {
      const user = db.users.find((x) => x.id === m[1]);
      Object.assign(user, json);
      return send(200, user);
    }
    if (req.method === 'POST' && u.pathname === '/auth/v1/admin/generate_link') return send(200, { email_otp: '12345678', action_link: 'x' });
    if (u.pathname.startsWith('/rest/v1/')) { db.rest.push({ method: req.method, url: req.url, body: json }); return send(201, {}); }
    send(404, { msg: 'no' });
  });
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const URL_ = `http://127.0.0.1:${srv.address().port}`;
const ENV = { ...process.env, SUPABASE_URL: URL_, SUPABASE_SERVICE_ROLE_KEY: 'local-key' };

// many users already there: the finder pages through them
for (let i = 0; i < 250; i++) db.users.push({ id: `old-${i}`, email: `old${i}@playground.test` });

const dir = mkdtempSync(join(tmpdir(), 'test-logins-'));
execFileSync('git', ['init', '-q'], { cwd: dir });
writeFileSync(join(dir, '.gitignore'), 'node_modules\n');
execFileSync('mkdir', ['-p', join(dir, '.harness')]);
writeFileSync(join(dir, '.harness/test-logins.json'), JSON.stringify(good));

const quiet = () => {};
ok(await throws(() => make({ root: dir, env: ENV, log: quiet }), /git does not ignore/), 'a logins file git would commit is refused before any write');
ok(db.calls.length === 0, 'and nothing reached the database');
writeFileSync(join(dir, '.gitignore'), 'node_modules\n.playground/\n');

const lines = [];
const made = await make({ root: dir, env: ENV, log: (l) => lines.push(l) });
ok(db.users.filter((u) => /@playground\.test$|@shop\.example$/.test(u.email) && !u.id.startsWith('old')).length === 3, 'each login is made once');
const cashier = db.users.find((u) => u.email === 'cashier@playground.test');
ok(cashier.email_confirm === true && typeof cashier.password === 'string' && cashier.password.length >= 20, 'a password login gets its email confirmed and a long fresh password');
const customer = db.users.find((u) => u.email === 'customer@shop.example');
ok(!('password' in customer) && customer.user_metadata.name === 'Test Customer', 'a code login gets no password; its metadata is set');
ok(db.rest.length === 1 && db.rest[0].body.user_id === cashier.id && db.rest[0].body.role_id === 'r-cash' && db.rest[0].method === 'POST', 'its steps run with $USER_ID filled in: the role is given');
ok(db.calls.find((c) => c.url.startsWith('/rest/v1/')).prefer === 'resolution=merge-duplicates', 'a step\'s Prefer header is sent');
ok(db.auth.every((a) => a === 'Bearer local-key'), 'every call carries the service key');
ok(lines.every((l) => !l.includes(cashier.password)) && lines.length === 3 && /CASHIER cashier@playground\.test made \(password, 1 step\(s\)\)/.test(lines.join('\n')), 'one plain line per login, never a password');
const file = join(dir, '.playground/logins.json');
ok((statSync(file).mode & 0o777) === 0o600, 'the logins file is readable by its owner only');
const kept = JSON.parse(readFileSync(file, 'utf8'));
ok(kept.base === URL_ && kept.logins.CASHIER.password === cashier.password && kept.logins.CASHIER.id === cashier.id, 'it holds what run needs, for that database');
ok(spawnSync('git', ['status', '--porcelain'], { cwd: dir, encoding: 'utf8' }).stdout.split('\n').every((l) => !l.includes('.playground')), 'git does not see it');

// again: repaired, not doubled, with a new password
const before = db.users.length;
const firstPassword = cashier.password;
const again = [];
await make({ root: dir, env: ENV, only: 'CASHIER', log: (l) => again.push(l) });
ok(db.users.length === before && /repaired/.test(again[0]), 'run again: the user is repaired, never doubled');
ok(cashier.password !== firstPassword, 'and gets a fresh password');
const keptAgain = JSON.parse(readFileSync(file, 'utf8'));
ok(keptAgain.logins.CASHIER.password === cashier.password && keptAgain.logins[''] && keptAgain.logins.CUSTOMER, '--only changes its own logins and keeps the others');
ok(await throws(() => make({ root: dir, env: ENV, only: 'NOPE', log: quiet }), /no login NOPE/), '--only with an unknown key is refused');

// an id that would carry a step out of the REST API is refused before any write
{
  const d2 = mkdtempSync(join(tmpdir(), 'test-logins-'));
  execFileSync('git', ['init', '-q'], { cwd: d2 });
  writeFileSync(join(d2, '.gitignore'), '.playground/\n');
  execFileSync('mkdir', ['-p', join(d2, '.harness')]);
  writeFileSync(join(d2, '.harness/test-logins.json'), JSON.stringify({ file: '.playground/logins.json', logins: [{ key: 'X', email: 'dots@playground.test', steps: [{ method: 'POST', path: '/rest/v1/$USER_ID/auth/v1/admin/users', body: {} }] }] }));
  db.users.push({ id: '..', email: 'dots@playground.test' });
  const restBefore = db.rest.length;
  const callsBefore = db.calls.filter((c) => c.url === '/auth/v1/admin/users' && c.method === 'POST').length;
  ok(await throws(() => make({ root: d2, env: ENV, log: quiet }), /not an id/) && db.rest.length === restBefore
    && db.calls.filter((c) => c.url === '/auth/v1/admin/users' && c.method === 'POST').length === callsBefore, 'an id from the auth server that is not an id (it would carry a step out of the REST API) is refused before any write');
  // the logins file reached through a link is not taken as ignored
  execFileSync('mkdir', ['-p', join(d2, 'real')]);
  execFileSync('ln', ['-s', 'real', join(d2, 'pg2')]);
  writeFileSync(join(d2, '.harness/test-logins.json'), JSON.stringify({ file: 'pg2/logins.json', logins: [{ key: 'Y', email: 'y@playground.test' }] }));
  const before2 = db.calls.length;
  ok(await throws(() => make({ root: d2, env: ENV, log: quiet }), /git does not ignore/) && db.calls.length === before2, 'a logins file reached through a link is not taken as ignored');
  // a damaged logins file is named, without echoing it
  writeFileSync(join(d2, '.harness/test-logins.json'), JSON.stringify({ file: '.playground/logins.json', logins: [{ key: 'Y', email: 'y@playground.test' }] }));
  execFileSync('mkdir', ['-p', join(d2, '.playground')]);
  writeFileSync(join(d2, '.playground/logins.json'), '{"logins": {"Y": {"password": "s3cr3t-half');
  const dmg = await (async () => { try { await make({ root: d2, env: ENV, log: quiet }); return ''; } catch (e) { return e.message; } })();
  ok(/is damaged/.test(dmg) && !dmg.includes('s3cr3t'), 'a damaged logins file is named without echoing what it holds');
}

// the environment for run
const vars = environment(good, keptAgain);
ok(vars.E2E_TEST_EMAIL === 'viewer@playground.test' && vars.E2E_TEST_PASSWORD_CASHIER === cashier.password && vars.E2E_TEST_EMAIL_CUSTOMER === 'customer@shop.example' && !('E2E_TEST_PASSWORD_CUSTOMER' in vars),
  'run\'s variables: <prefix>EMAIL_<KEY> and <prefix>PASSWORD_<KEY>, the base login without a key, no password for a code login');
ok(Object.keys(environment({ ...good, envPrefix: 'PW_' }, keptAgain, 'CASHIER')).join() === 'PW_EMAIL_CASHIER,PW_PASSWORD_CASHIER', 'a project names its own prefix; --only narrows');
ok(await throws(async () => environment(good, { logins: {} }), /not made yet/), 'a login not made yet is named');

// the command line
// asynchronous: the stand-in server answers in this same process
const cli = (args, env = ENV) => new Promise((resolve) => {
  const ch = spawn(process.execPath, [TOOL, ...args], { cwd: dir, env });
  let stdout = '';
  let stderr = '';
  ch.stdout.on('data', (d) => { stdout += d; });
  ch.stderr.on('data', (d) => { stderr += d; });
  ch.on('close', (status) => resolve({ status, stdout, stderr }));
});
const r = await cli(['run', '--only', 'CASHIER', '--', process.execPath, '-e', 'process.exit(process.env.E2E_TEST_PASSWORD_CASHIER && process.env.E2E_TEST_EMAIL_CASHIER === "cashier@playground.test" ? 7 : 1)']);
ok(r.status === 7, 'run hands the logins to the command in its environment and exits with its code');
ok(!r.stdout.includes(cashier.password) && !r.stderr.includes(cashier.password), 'run prints no password');
const c = await cli(['code', 'CUSTOMER']);
ok(c.status === 0 && c.stdout.trim() === '12345678', 'code prints a fresh one-time sign-in code for a code login');
ok(db.calls.some((x) => x.url === '/auth/v1/admin/generate_link' && x.body.email === 'customer@shop.example' && x.body.type === 'magiclink'), 'read from the auth server\'s admin API, never a mailbox');
ok(await throws(() => code({ root: dir, env: ENV, key: 'CASHIER' }), /password/), 'code for a password login is refused');
ok((await cli(['check'])).stdout.includes('3 login(s)'), 'check reads the list without a database');
const hosted = await cli(['make'], { ...ENV, SUPABASE_URL: 'https://abcd.supabase.co' });
ok(hosted.status === 1 && /hosted Supabase project/.test(hosted.stderr), 'make refuses a hosted project, exit 1');
ok((await cli([])).status === 2, 'no command: usage, exit 2');
ok(!existsSync(join(dir, '.harness/logins.json')), 'nothing written beside the list');

srv.close();
console.log(`test-test-logins: ${n} cases held`);
