#!/usr/bin/env node
// test-screen-look — the look at finished screens (K134): the reviewer's brief and answers, the Look line, which
// files are screens, the style count that may not rise, the tally, and the command as a person runs it.
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { QUESTIONS, prompt, answers, lookLine, isScreen, styleValues, countAt, rises, tallyOf, holdAfterPress } from '../.harness/tools/screen-look.mjs';
import { judgeFindings, records } from '../.harness/tools/guard.mjs';

const TOOL = fileURLToPath(new URL('../.harness/tools/screen-look.mjs', import.meta.url));
let failed = 0, passed = 0;
const ok = (c, m) => { if (c) passed++; else { failed++; console.log(`test-screen-look: FAIL ${m}`); } };

const p = prompt('A shop for spare parts.', ['/tmp/a.png']);
ok(QUESTIONS.length === 11 && p.includes('A shop for spare parts.') && p.includes('- /tmp/a.png') && p.includes(`Q11. ${QUESTIONS[10]}`) && /have not seen the code/.test(p), 'the brief holds the sentence, the pictures and eleven questions');

const all = (over = {}) => QUESTIONS.map((_, i) => over[i + 1] || `Q${i + 1}: yes`).join('\n');
ok(answers(all()).noes.length === 0 && answers(all()).problems.length === 0, 'all yes passes');
let a = answers(all({ 3: 'Q3: no — a.png: the price card, inside the panel', 11: 'Q11: n/a — no pressed picture' }));
ok(a.problems.length === 0 && a.noes.length === 1 && a.noes[0].q === 3 && /price card/.test(a.noes[0].where), 'a no keeps where');
ok(answers(all({ 2: 'Q2: no' })).problems.join() === 'Q2 says no without saying where', 'a no without where is asked again');
ok(answers(all({ 4: 'Q4: n/a — unsure' })).problems.length === 1 && answers('Q1: yes').problems.length === 10, 'only the press question may be n/a, and every question is answered');
ok(answers(`${all({ 1: 'Q1: no — a.png: two buttons' })}\nQ1: yes`).noes.length === 1, 'a later yes does not erase a no');

for (const q of ['Q3: yes and no — a.png: box in box', 'Q3: yes, but the price card is cut off']) ok(answers(all({ 3: q })).problems.length === 1, `a qualified yes is asked again, not passed: ${q}`);
ok(answers(all({ 3: 'Q3: yes.' })).problems.length === 0, 'a full stop after yes is a yes');

// a press reaches nothing: requests are never answered and socket messages are dropped
{
  let onRoute, onSocket, continued = 0, sent = [], opened = 0;
  const press = await holdAfterPress({ route: async (_, f) => { onRoute = f; }, routeWebSocket: async (_, f) => { onSocket = f; } });
  let say;
  const ws = { connectToServer: () => { opened++; return { send: (m) => sent.push(m) }; }, onMessage: (f) => { say = f; } };
  onSocket(ws); say('before'); onRoute({ continue: () => continued++ });
  press(); say('after'); onRoute({ continue: () => continued++ }); onSocket(ws);
  ok(continued === 1 && sent.join() === 'before' && opened === 1, 'after the press no request continues, no socket message goes and no socket opens');
}

const H = 'abc1234def';
ok(lookLine({ sha: H, noes: 2 }) === 'Look: abc1234 HOLD (round 1, 2 no, 0 fixed)' && lookLine({ sha: H, noes: 0, round: 2, fixed: 2 }) === 'Look: abc1234 PASS (round 2, 0 no, 2 fixed)', 'the line');
ok(records(`${lookLine({ sha: H, noes: 0 })}\n\`\`\`\nLook: 9999999 PASS\n\`\`\``).looks.length === 1, 'a line in a code block does not count');

const PATHS = ['src/pages/**', 'src/styles/**/*.css'];
ok(isScreen('src/pages/ar/a.astro', PATHS) && isScreen('src/styles/a.css', PATHS) && !isScreen('src/lib/x.js', PATHS) && !isScreen('src/pages/a.test.ts', PATHS), 'screens are the profile paths, never tests');

// the guard's look gate
const head = 'a'.repeat(40), old = 'b'.repeat(40);
const cm = (sha) => ({ sha, author: { id: 1 } });
const find = (body, extra = {}) => judgeFindings({ pr: { head: { sha: head }, body, user: { type: 'User' } }, files: [{ filename: 'src/pages/x.astro' }], commits: [cm(old), cm(head)], screens: PATHS, ...extra }).look;
ok(find('').length === 1 && /no `Look: aaaaaaa PASS`/.test(find('')[0]), 'a screen change without a look is found');
ok(find(`Look: ${head.slice(0, 7)} PASS (round 1, 0 no, 0 fixed)`).length === 0, 'a look of the head passes');
ok(/HOLD/.test(find(`Look: ${head.slice(0, 7)} HOLD (round 1, 2 no, 0 fixed)`)[0] || ''), 'a HOLD is found');
ok(find(`Look: ${head.slice(0, 7)} AFTER a sign-in outage`).length === 0 && find(`Look: ${head.slice(0, 7)} AFTER`).length === 1, 'an urgent fix says why');
ok(find(`Look: ${old.slice(0, 7)} PASS`, { changedSince: () => false }).length === 0, 'a look stays good while no screen file changed');
ok(find(`Look: ${old.slice(0, 7)} PASS`, { changedSince: () => true }).length === 1 && find(`Look: ${old.slice(0, 7)} PASS`).length === 1 && find('Look: 1234567 PASS', { changedSince: () => false }).length === 1, 'a later screen change, no checkout, or a stranger sha asks for a new look');
ok(find('', { screens: [] }).length === 0 && find('', { files: [{ filename: 'src/lib/x.js' }] }).length === 0, 'no screens named, or none changed: nothing');

ok(judgeFindings({ pr: { head: { sha: head }, body: '', user: { type: 'Bot' } }, files: [{ filename: 'src/pages/x.astro' }], commits: [cm(head)], screens: PATHS }).look.length === 1, 'a batch an App opens owes a look too');
ok(find('', { batched: true }).length === 0 && judgeFindings({ pr: { head: { sha: head, ref: 'land/x' }, body: '' }, files: [{ filename: 'src/pages/x.astro' }], commits: [cm(head)], screens: PATHS, batched: true }).look.length === 1, 'where the project batches, the batch is asked and its parts are not');

// the count
const v = styleValues(`:root { --ink: #111; }
.a { font-size: 14px; border-radius: 8px; color: #abc; background: rgb(0, 0, 0) }
.b { font-size: var(--t); color: var(--ink) }
<p class="text-sm rounded-lg">see card #2235 and #1423</p>`);
ok(v.text.size === 2 && v.corner.size === 2 && v.colour.size === 2, `text, corners and colours are counted once, tokens and card numbers not (${[...v.text]} | ${[...v.corner]} | ${[...v.colour]})`);
ok(rises({ text: 2, corner: 2, colour: 2 }, { text: 1, corner: 2, colour: 3 }).join().includes('hard-coded colours went from 2 to 3') && rises(v && { text: 2, corner: 2, colour: 2 }, { text: 2, corner: 2, colour: 2 }).length === 0, 'only a rise is found');

const dir = mkdtempSync(join(tmpdir(), 'look-'));
try {
  const git = (...x) => execFileSync('git', ['-C', dir, ...x], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  git('init', '-q'); git('config', 'user.name', 't'); git('config', 'user.email', 't@example.com');
  mkdirSync(join(dir, 'src/styles'), { recursive: true }); mkdirSync(join(dir, '.harness'));
  writeFileSync(join(dir, '.harness/profile.json'), JSON.stringify({ screens: { paths: PATHS } }));
  writeFileSync(join(dir, 'src/styles/a.css'), '.a { font-size: 14px; color: #000 }');
  git('add', '.'); git('commit', '-qm', 'one');
  const run = () => spawnSync(process.execPath, [TOOL, 'count', '--root', dir, '--base', 'HEAD'], { encoding: 'utf8' });
  ok(run().status === 0 && /1 text sizes, 0 corner sizes, 1 hard-coded colours in 1 screen files/.test(run().stdout), 'count as a person runs it');
  writeFileSync(join(dir, 'src/styles/a.css'), '.a { font-size: 14px; color: #000 } .b { font-size: 15px }');
  ok(run().status === 1 && /text sizes went from 1 to 2/.test(run().stdout) && countAt(dir, 'HEAD', PATHS).text === 1, 'a new size fails the count');
  writeFileSync(join(dir, 'answers.txt'), all({ 6: 'Q6: no — a.png: square corners' }));
  const r = spawnSync(process.execPath, [TOOL, 'result', '--answers', join(dir, 'answers.txt'), '--sha', H, '--round', '2'], { encoding: 'utf8' });
  ok(r.status === 1 && r.stdout.includes('Look: abc1234 HOLD (round 2, 1 no, 0 fixed)') && /square corners/.test(r.stdout) && /file one card/.test(r.stdout), 'result prints the line, the noes and what round two does');
} finally { rmSync(dir, { recursive: true, force: true }); }

const t = tallyOf(['Look: abc1234 HOLD (round 1, 3 no, 0 fixed)\nLook: def1234 PASS (round 2, 0 no, 2 fixed)', 'no look here', 'Look: abc1234 AFTER outage']);
ok(t.releases === 2 && t.noes === 3 && t.fixed === 2 && t.held === 1 && t.after === 1, 'the tally adds the lines');

console.log(`test-screen-look: ${failed ? 'FAIL' : 'OK'} · ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
