#!/usr/bin/env node
// test-slow-net — the playground's slow-internet mode (K113), offline: a real proxy in front of a local server,
// timed; the DevTools path with a recorded session.
//
//   node tools/test-slow-net.mjs        exit 0 = every case held

import net from 'node:net';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PROFILES, profile, profileFromEnv, makeLink, startProxy, slowPage, describe } from '../.harness/tools/slow-net.mjs';

let n = 0;
const ok = (cond, what) => { n++; if (!cond) { console.log(`test-slow-net: FAIL ${n}. ${what}`); process.exit(1); } console.log(`test-slow-net: ok ${n}. ${what}`); };
const TOOL = fileURLToPath(new URL('../.harness/tools/slow-net.mjs', import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- profiles ----------------------------------------------------------------------------------------
ok(['syria-good', 'syria-slow', 'syria-bad'].every((k) => PROFILES[k]), 'three named profiles: good, slow (the everyday case) and bad');
ok(PROFILES['syria-good'].downKbps > PROFILES['syria-slow'].downKbps && PROFILES['syria-slow'].downKbps > PROFILES['syria-bad'].downKbps
  && PROFILES['syria-good'].latencyMs < PROFILES['syria-bad'].latencyMs, 'each worse profile is slower and later than the one before');
ok(PROFILES['syria-bad'].dropEverySec > 0 && PROFILES['syria-bad'].dropForSec > 0, 'the bad line drops now and then');
ok((() => { try { profile('nope'); return false; } catch (e) { return /no profile "nope"/.test(e.message); } })(), 'an unknown profile is refused by name');
ok((() => { try { profile({ downKbps: 0 }); return false; } catch (e) { return /offline/.test(e.message); } })(), 'a bandwidth of 0 is refused (offline is a drop)');
ok((() => { try { profile({ dropEverySec: 5, dropForSec: 5 }); return false; } catch (e) { return /shorter/.test(e.message); } })(), 'a drop as long as its interval (never back up) is refused');
ok(profile({ latencyMs: 5 }).downKbps === PROFILES['syria-slow'].downKbps, 'an object profile fills what it leaves out from syria-slow');
ok(profileFromEnv({}) === null && profileFromEnv({ SLOW_NET: 'off' }) === null && profileFromEnv({ SLOW_NET: 'syria-bad' }).latencyMs === 1000, 'SLOW_NET turns the mode on by name; unset or off leaves it off');
ok(/1000 ms one way, 256 kbit\/s down, 64 kbit\/s up, drops 5 s every 45 s/.test(describe(PROFILES['syria-bad'])), 'the settings read plainly');

// --- the link model ------------------------------------------------------------------------------------
{
  let t = 0;
  const link = makeLink(8, 100, () => t); // 8 kbit/s = 1 byte per ms
  ok(link.arrival(1000) === 1100, 'a chunk takes its bytes over the rate, then the latency');
  ok(link.arrival(500) === 1600, 'the link is shared: the next chunk waits for it to be free');
  t = 5000;
  ok(link.arrival(10) === 5110, 'a free link sends at once');
  ok(link.arrival(1, 9000) === 9000, 'a connection\'s chunks never overtake each other');
}

// --- the proxy, for real -----------------------------------------------------------------------------
const echo = net.createServer((s) => s.pipe(s));
await new Promise((r) => echo.listen(0, '127.0.0.1', r));
const echoPort = echo.address().port;

function roundTrip(port, bytes) {
  return new Promise((resolve, reject) => {
    const t0 = performance.now();
    const c = net.connect(port, '127.0.0.1');
    const got = [];
    let n = 0;
    c.on('data', (d) => { got.push(d); n += d.length; if (n >= bytes.length) { c.end(); resolve({ ms: performance.now() - t0, data: Buffer.concat(got) }); } });
    c.on('error', reject);
    c.on('close', () => { if (n < bytes.length) resolve({ ms: performance.now() - t0, data: Buffer.concat(got), cut: true }); });
    c.write(bytes);
  });
}

{
  const p = await startProxy({ to: `127.0.0.1:${echoPort}`, listen: 0, settings: { latencyMs: 150, downKbps: 100000, upKbps: 100000, dropEverySec: 0, dropForSec: 0 } });
  const r = await roundTrip(p.port, Buffer.from('ping'));
  ok(r.data.toString() === 'ping' && r.ms >= 290, `latency is added each way: a round trip took ${Math.round(r.ms)} ms (>= 300 set)`);
  await p.close();
}
{
  const p = await startProxy({ to: `127.0.0.1:${echoPort}`, listen: 0, settings: { latencyMs: 0, downKbps: 800, upKbps: 100000, dropEverySec: 0, dropForSec: 0 } });
  const body = Buffer.alloc(50_000, 7); // 400 kbit at 800 kbit/s down = ~500 ms
  for (let i = 0; i < body.length; i += 97) body[i] = i % 251;
  const r = await roundTrip(p.port, body);
  ok(r.data.equals(body), 'every byte arrives, in order');
  ok(r.ms >= 450 && r.ms < 3000, `bandwidth is capped: 50 kB at 800 kbit/s took ${Math.round(r.ms)} ms (~500 set)`);
  await p.close();
}
{
  const p = await startProxy({ to: `127.0.0.1:${echoPort}`, listen: 0, settings: { latencyMs: 0, downKbps: 1600, upKbps: 100000, dropEverySec: 0, dropForSec: 0 } });
  const a = Buffer.alloc(20_000, 1);
  const t0 = performance.now();
  const both = await Promise.all([roundTrip(p.port, a), roundTrip(p.port, a)]);
  const ms = performance.now() - t0;
  ok(both.every((r) => r.data.length === a.length) && ms >= 180, `the line is shared: two 20 kB downloads at 1600 kbit/s took ${Math.round(ms)} ms together (~200 set)`);
  await p.close();
}
{
  const p = await startProxy({ to: `127.0.0.1:${echoPort}`, listen: 0, settings: { latencyMs: 0, downKbps: 100000, upKbps: 100000, dropEverySec: 1.5, dropForSec: 0.5 } });
  const c = net.connect(p.port, '127.0.0.1');
  const closed = new Promise((r) => c.on('close', () => r(performance.now())));
  c.on('error', () => {});
  await new Promise((r) => c.once('connect', r));
  const t0 = performance.now();
  const at = await closed;
  ok(at - t0 < 2500, 'a drop cuts an open connection');
  const refused = await new Promise((r) => { const d = net.connect(p.port, '127.0.0.1'); d.on('error', () => {}); d.on('close', () => r(true)); d.on('data', () => r(false)); d.write('x'); });
  ok(refused, 'during a drop a new connection is cut at once');
  await sleep(650);
  const back = await roundTrip(p.port, Buffer.from('back'));
  ok(back.data.toString() === 'back', 'after the drop the line works again');
  await p.close();
}
{
  // the command line: one plain line, then it serves
  const child = spawn(process.execPath, [TOOL, 'proxy', '--to', `127.0.0.1:${echoPort}`, '--listen', '0', '--profile', 'syria-good', '--latency', '20']);
  const line = await new Promise((r) => child.stdout.once('data', (d) => r(d.toString())));
  const port = Number(line.match(/listening on (\d+)/)?.[1]);
  ok(/^slow-net: listening on \d+ \(20 ms one way, 4000 kbit\/s down, 1000 kbit\/s up\) -> 127\.0\.0\.1:\d+/.test(line), 'the command line prints where it listens and its settings, an option overriding the profile');
  const r = await roundTrip(port, Buffer.from('cli'));
  ok(r.data.toString() === 'cli', 'and serves through the proxy');
  child.kill('SIGTERM');
  const code = await new Promise((r) => child.on('exit', (c) => r(c)));
  ok(code === 0, 'and stops cleanly');
  const bad = spawn(process.execPath, [TOOL, 'proxy', '--to', 'x:1', '--colour', 'red']);
  let err = '';
  bad.stderr.on('data', (d) => { err += d; });
  const badCode = await new Promise((r) => bad.on('exit', (c) => r(c)));
  ok(badCode === 1 && /unknown option --colour/.test(err), 'an unknown option is refused by name');
}
{
  // the proxy listens on this machine only
  const p = await startProxy({ to: `127.0.0.1:${echoPort}`, listen: 0, settings: PROFILES['syria-good'] });
  ok(p.address === '127.0.0.1' && p.port > 0, 'it listens on this machine only (127.0.0.1), on a free port');
  await p.close();
}
{
  // a client that half-closes after sending still gets the answer (nc, scripts)
  const p = await startProxy({ to: `127.0.0.1:${echoPort}`, listen: 0, settings: { latencyMs: 20, downKbps: 100000, upKbps: 100000, dropEverySec: 0, dropForSec: 0 } });
  const got = await new Promise((resolve) => { const c = net.connect(p.port, '127.0.0.1'); let d = ''; c.on('data', (x) => { d += x; }); c.on('close', () => resolve(d)); c.end('half'); });
  ok(got === 'half', 'a client that half-closes after sending still gets its answer');
  await p.close();
}
echo.close();

// --- the DevTools path, with a recorded session ------------------------------------------------------
{
  const sent = [];
  let detached = false;
  const page = { context: () => ({ newCDPSession: async () => ({ send: async (m, p) => { sent.push([m, p]); }, detach: async () => { detached = true; } }) }) };
  const stop = await slowPage(page, 'syria-slow');
  const set = sent.find(([m]) => m === 'Network.emulateNetworkConditions')[1];
  ok(sent[0][0] === 'Network.enable' && set.offline === false && set.latency === 800 && set.downloadThroughput === 125000 && set.uploadThroughput === 32000,
    'slowPage sets the page\'s whole network: round-trip latency, bytes per second each way');
  await stop();
  const last = sent[sent.length - 1][1];
  ok(last.latency === 0 && last.downloadThroughput === -1 && detached, 'stop() lifts the limit and lets the page go');
}
{
  const sent = [];
  const page = { context: () => ({ newCDPSession: async () => ({ send: async (m, p) => { sent.push([m, p, performance.now()]); }, detach: async () => {} }) }) };
  const stop = await slowPage(page, { latencyMs: 10, dropEverySec: 0.2, dropForSec: 0.1 });
  await sleep(450);
  await stop();
  const offline = sent.filter(([, p]) => p?.offline === true).length;
  ok(offline >= 1, `drops take the page offline for a moment (${offline} drop(s) in 450 ms)`);
}

console.log(`test-slow-net: ${n} cases held`);
