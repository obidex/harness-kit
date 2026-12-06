#!/usr/bin/env node
// check-kit — structural checks on the kit itself. No dependencies.
//
//   usage: node tools/check-kit.mjs [<root>]     exit 0 = clean, 1 = a rule broke
//
// 1. Every rule worded in a layer file (`- **<ID> Title.**`) has exactly one catalogue record, and
//    every record has wording. IDs are unique and carry their layer's prefix.
// 2. Every record row has all five columns non-empty, and Verify says `script:` or `judgment:`.
// 3. Always-loaded files stay under their byte caps (C17), and a fresh install (the example
//    CLAUDE.md with the kit's imports) loads at most half the default token budget (K034).
// 4. examples/profile.example.json validates against .harness/profile.schema.json.
// 5. Preset capability lists use only capabilities the schema knows.
// 6. Nothing that looks like a secret is committed in the kit's text.
// 10. Templates pin each action as the kit's own workflows do; setup-node never caches there.
// 11. The kit's own decisions are one file each, numbers used once, the old register closed (K052).

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { validateSchema, parseYaml, plainValueProblems } from '../.harness/tools/lib.mjs';
import { controlProblems } from '../.harness/tools/hands.mjs';
import { tokens, DEFAULT_BUDGET } from '../.harness/tools/load.mjs';
import { setProblems, resultProblems } from './replay.mjs';
import { problems as decisionProblems, load as loadDecisions } from '../.harness/tools/decisions.mjs';

const root = process.argv[2] || new URL('..', import.meta.url).pathname;
const read = (p) => readFileSync(join(root, p), 'utf8');
const list = (d) => (existsSync(join(root, d)) ? readdirSync(join(root, d)).filter((f) => f.endsWith('.md')).map((f) => `${d}/${f}`) : []);

let failures = 0;
const fail = (msg) => { console.log(`check-kit: FAIL ${msg}`); failures++; };

// --- layers: which file words which prefixes ----------------------------------------------------
const CAPS = ['DB', 'AU', 'PI', 'DP', 'RJ', 'SD', 'BL', 'HI'];
const layers = [
  { file: '.harness/core.md', prefixes: ['C'] },
  { file: '.harness/owner-defaults.md', prefixes: ['O'] },
  { file: '.harness/capabilities.md', prefixes: CAPS },
  ...list('.harness/presets').map((file) => ({ file, prefixes: ['WA', 'PW'] })),
  ...list('.harness/adapters').map((file) => ({ file, prefixes: ['A'] })),
];
const recordFiles = [...list('.harness/catalogue'), '.harness/capabilities.md', ...list('.harness/presets'), ...list('.harness/adapters')];

const ID = /^[A-Z]{1,2}[0-9]{2}$/;
const prefixOf = (id) => id.replace(/[0-9]+$/, '');

// --- 1. wording -----------------------------------------------------------------------------------
const worded = new Map();
for (const { file, prefixes } of layers) {
  for (const m of read(file).matchAll(/^- \*\*([A-Z]{1,2}[0-9]{2}) [^*]+\*\*/gm)) {
    const id = m[1];
    if (worded.has(id)) fail(`${id} is worded twice (${worded.get(id)} and ${file})`);
    else worded.set(id, file);
    if (!prefixes.includes(prefixOf(id))) fail(`${id} in ${file} does not carry this layer's prefix (${prefixes.join(', ')})`);
  }
}

// --- 2. records -----------------------------------------------------------------------------------
const recorded = new Map();
for (const file of recordFiles) {
  for (const line of read(file).split('\n')) {
    if (!line.startsWith('| ')) continue;
    const cells = line.split('|').slice(1, -1).map((c) => c.trim());
    if (!ID.test(cells[0])) continue;              // header, separator or a non-rule table
    if (!/^(C|O|A|WA|PW|DB|AU|PI|DP|RJ|SD|BL|HI)$/.test(prefixOf(cells[0]))) continue; // L/X tables
    const id = cells[0];
    if (cells.length !== 5) { fail(`${id} in ${file} has ${cells.length} columns, expected 5`); continue; }
    cells.forEach((c, i) => { if (!c) fail(`${id} in ${file} has an empty column ${i + 1}`); });
    if (!/(^|\. )(script|judgment):/.test(cells[4])) fail(`${id} in ${file}: Verify must say script: or judgment:`);
    if (recorded.has(id)) fail(`${id} has two records (${recorded.get(id)} and ${file})`);
    else recorded.set(id, file);
  }
}
for (const id of worded.keys()) if (!recorded.has(id)) fail(`${id} is worded in ${worded.get(id)} but has no record`);
for (const id of recorded.keys()) if (!worded.has(id)) fail(`${id} has a record in ${recorded.get(id)} but no wording`);

// L and X tables: unique IDs
const ps = read('.harness/project-specific.md');
const lx = [...ps.matchAll(/^\| ([LX][0-9]{2}) \|/gm)].map((m) => m[1]);
new Set(lx).size === lx.length || fail('project-specific.md repeats an L or X ID');

// --- 3. caps on always-loaded text ----------------------------------------------------------------
const caps = { '.harness/core.md': 8704, '.harness/owner-defaults.md': 4544 }; // raised by the owner, K049; owner-defaults for the owner-step rules and their limits, by his decision, K058
for (const [f, max] of Object.entries(caps)) {
  const n = Buffer.byteLength(read(f));
  if (n > max) fail(`${f} is ${n} bytes, over its cap of ${max}`);
}
// a fresh install: the example CLAUDE.md and what it imports from the kit (its AGENTS.md is the
// project's). The kit's share: half the default budget (K034) plus 64 tokens for the owner-step
// limits, by the owner's decision (K058); the project's own rulebook keeps the rest.
{
  const KIT_SHARE = DEFAULT_BUDGET / 2 + 64;
  const fresh = ['examples/CLAUDE.md', '.harness/core.md', '.harness/owner-defaults.md', '.harness/VERSION'].reduce((s, f) => s + Buffer.byteLength(read(f)), 0);
  if (tokens(fresh) > KIT_SHARE) fail(`a fresh install loads about ${tokens(fresh)} tokens, over the kit's share of the default budget (${KIT_SHARE} of ${DEFAULT_BUDGET})`);
}

// --- 4. profile example against the schema ------------------------------------------------------
const schema = JSON.parse(read('.harness/profile.schema.json'));
for (const e of validateSchema(schema, JSON.parse(read('examples/profile.example.json')))) fail(`profile ${e}`);

// --- 5. preset capabilities -----------------------------------------------------------------------
const known = schema.properties.capabilities.items.enum;
for (const f of list('.harness/presets')) {
  const line = read(f).match(/^\*\*Capabilities:\*\* (.+)$/m);
  if (!line) { fail(`${f} has no **Capabilities:** line`); continue; }
  for (const c of line[1].split(' · ')) {
    const name = c.trim().replace(/[ /]/g, '-');
    if (!known.includes(name)) fail(`${f} names unknown capability "${name}"`);
  }
}

// --- 6. nothing secret-shaped ---------------------------------------------------------------------
const secretish = /(ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9]{20,}|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}|[0-9]{8,10}:AA[A-Za-z0-9_-]{30,})/;
for (const f of ['DECISIONS.md', ...list('decisions'), 'README.md', ...layers.map((l) => l.file), ...recordFiles, '.harness/project-specific.md', 'examples/profile.example.json']) {
  if (existsSync(join(root, f)) && secretish.test(read(f))) fail(`${f} contains a secret-shaped string`);
}

// --- 7. the kit's own and its installed workflows are bounded (RJ01) and named harness-* -----------
const wfFiles = [...readdirSync(join(root, '.github/workflows')).map((f) => `.github/workflows/${f}`),
  ...readdirSync(join(root, '.harness/templates/workflows')).map((f) => `.harness/templates/workflows/${f}`),
  ...readdirSync(join(root, '.harness/templates/hands')).map((f) => `.harness/templates/hands/${f}`)];
for (const f of wfFiles) {
  const text = read(f);
  const wf = parseYaml(text);
  const jobs = Object.entries(wf.jobs || {});
  const called = /^on:\n\s+workflow_call:/m.test(text) && !/^\s+(schedule|workflow_dispatch|push|pull_request):/m.test(text);
  if (!jobs.length) fail(`${f} has no jobs (unparsable?)`);
  for (const [k, j] of jobs) if (!j['timeout-minutes'] && !j.uses) fail(`${f}#${k} has no timeout-minutes`);
  // K100: a group on every job counts too (a job skipped at `if` then never enters it)
  if (!wf.concurrency && !called && !(jobs.length && jobs.every(([, j]) => j.concurrency?.group))) fail(`${f} has no concurrency group`);
  if (!wf.permissions) fail(`${f} does not declare permissions`);
  if (!f.startsWith('.harness/templates/hands/')) for (const p of plainValueProblems(text)) fail(`${f}: ${p}`); // GitHub's strict YAML (control workflows: controlProblems)
  // a mutable tag hands the job's token (and a self-hosted runner) to whoever moves it: pin full SHAs
  for (const m of text.matchAll(/^\s*(?:-\s+)?uses:\s*([^\s#]+)/gm)) if (!m[1].startsWith('./') && !/@[0-9a-f]{40}$/.test(m[1])) fail(`${f}: ${m[1]} is not pinned to a full commit SHA`);
  if (f.startsWith('.harness/templates/workflows/') && !/\/harness-[a-z0-9-]+\.yml$/.test(f)) fail(`${f}: installed workflows are named harness-*.yml`);
  if (f.startsWith('.harness/templates/hands/')) {
    if (!/\/hands-[a-z0-9-]+\.yml$/.test(f)) fail(`${f}: control workflows are named hands-*.yml`);
    // A14: the App key is reachable only from main, and never from an event others can cause
    for (const p of controlProblems({ [f]: text })) fail(p); // A14
  }
}

// --- 8. the standing-approvals block: one generic text, every fill-in explained (K022) ------------
{
  const f = '.harness/standing-approvals.md';
  const text = existsSync(join(root, f)) ? read(f) : '';
  const block = (text.match(/<!-- standing-approvals:begin -->\n```\n([\s\S]*?)\n```\n<!-- standing-approvals:end -->/) || [])[1];
  if (!block) fail(`${f} has no block between the standing-approvals markers`);
  else {
    if (!/^STANDING APPROVALS \(kit text [0-9]+\.[0-9]+\.[0-9]+;/.test(block)) fail(`${f}: the block's first line names its kit text (the release that last changed it)`);    const guide = text.slice(0, text.indexOf('<!-- standing-approvals:begin -->'));
    for (const m of new Set(block.match(/\{\{[A-Z_]+\}\}/g) || [])) if (!guide.includes(`\`${m}\``)) fail(`${f}: ${m} is not explained`);
    // what a project copies: the block plus the settings line it fills in
    const settings = (text.match(/^## Settings line\n([\s\S]*?)^## /m) || [, ''])[1];
    if ((settings.match(/^- [^:]+: `[^`]+`$/gm) || []).length !== 2) fail(`${f}: "Settings line" has the one-repository and the several-repositories line`);
    for (const id of ['O09', 'C07', 'A10', 'A15', 'C10', 'C12', 'O11', 'O14', 'C14']) if (!(block + settings).includes(id)) fail(`${f}: the copied text does not cite ${id}`);
    // the kit is public: no identity, address or repository of a real project in the shared text
    if (/[\w.+-]+@[\w-]+\.[\w.]+/.test(text)) fail(`${f} contains an email address; use {{OWNER_EMAIL}}`);
    if (/github\.com\//.test(text)) fail(`${f} links a repository; use {{REPOS}}`);
  }
}

// --- 9. the frozen replay set, and every stored result re-grades (K034) ----------------------------
for (const p of setProblems()) fail(`replay: ${p}`);
for (const f of existsSync(join(root, 'replay/results')) ? readdirSync(join(root, 'replay/results')).filter((x) => x.endsWith('.json')) : []) {
  const r = JSON.parse(read(`replay/results/${f}`));
  if (f !== `${r.kit}.json`) fail(`replay/results/${f} holds kit ${r.kit}`);
  for (const p of resultProblems(r, { current: false })) fail(`replay/results/${f}: ${p}`);
}

// --- 10. templates pin each action as the kit's own workflows do (harness-kit#69) ---------------
// Dependabot moves only .github/workflows; a template left behind turns every installed project's
// Dependabot PR red (its kit-managed copies drift from the lock). setup-node never caches here.
const usesIn = (dir) => (existsSync(join(root, dir)) ? readdirSync(join(root, dir)).filter((f) => f.endsWith('.yml')).map((f) => `${dir}/${f}`) : []);
const pins = new Map();
for (const f of usesIn('.github/workflows')) for (const m of read(f).matchAll(/uses: (actions\/[\w-]+)@([0-9a-f]{40}) # (\S+)/g)) pins.set(m[1], `${m[2]} # ${m[3]}`);
for (const f of [...usesIn('.harness/templates/workflows'), ...usesIn('.harness/templates/hands')]) {
  const text = read(f);
  for (const m of text.matchAll(/uses: (actions\/[\w-]+)@(\S+)(?: # (\S+))?/g)) {
    const want = pins.get(m[1]);
    if (want && `${m[2]} # ${m[3]}` !== want) fail(`${f} pins ${m[1]}@${m[2]} # ${m[3]}; the kit's own workflows pin ${want}`);
  }
  if ((text.match(/uses: actions\/setup-node@/g) || []).length !== (text.match(/package-manager-cache: false/g) || []).length) fail(`${f}: every setup-node sets package-manager-cache: false`);
}

// --- 11. the kit's own decisions: one file each from K051, the old register closed (K052) ----------
{
  const reg = loadDecisions(root, 'DECISIONS.md');
  for (const p of decisionProblems(reg)) fail(`decisions: ${p}`);
  if (!Object.keys(reg.files).length) fail('decisions/ is empty: decisions after K050 are one file each (K052)');
}

const rules = worded.size;
if (failures) { console.log(`check-kit: ${failures} failure(s)`); process.exit(1); }
console.log(`check-kit: OK · ${rules} rules, each with one complete record · profile example valid · caps hold`);
