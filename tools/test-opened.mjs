#!/usr/bin/env node
// test-opened — the list of files no thread opened (K125), offline, from made-up clones and records.
//
//   node tools/test-opened.mjs        exit 0 = every case held

import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
import { named, chain, chosen, plan, eventPages, hits, clone, touches, localTouches, list, markdown, main, KIT } from '../.harness/tools/opened.mjs';

let n = 0;
const ok = (cond, what) => { n++; if (!cond) { console.log(`test-opened: FAIL ${n}. ${what}`); process.exit(1); } console.log(`test-opened: ok ${n}. ${what}`); };
const tmp = mkdtempSync(join(tmpdir(), 'opened-'));
const put = (p, text) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, text); };
const FROM = '2026-12-01T00:00:00Z', TO = '2026-12-31T23:59:59Z';

// ---------- what a tool call names ----------
const nm = (name, input) => named({ name, input });
ok(nm('Read', { file_path: '/home/user/infra/docs/STATE.md' })[0].path === '/home/user/infra/docs/STATE.md', 'Read names its file');
ok(nm('Edit', { file_path: 'a.md' }).length === 1 && nm('Write', { file_path: 'b.md' }).length === 1, 'Edit and Write name their file');
ok(nm('Grep', { pattern: 'x', path: 'docs/a.md' })[0].path === 'docs/a.md', 'a Grep names its path');
ok(nm('Glob', { pattern: '**/*.md' }).length === 0, 'a Glob lists, it opens nothing');
ok(nm('Skill', { skill: 'control-center:inbox' })[0].skill === 'control-center:inbox', 'a Skill names its skill');
ok(nm('mcp__GitHub__get_file_contents', { owner: 'o', repo: 'infra', path: '/docs/a.md' })[0].path === '/infra/docs/a.md', 'the GitHub connector names repository and path');
const bash = nm('Bash', { command: "cat .harness/alerts.md && sed -n 1,9p '/home/user/infra/AGENTS.md' | head; gh api repos/obidex/roadmap/contents/docs/plan.md?ref=main" }).map((x) => x.path);
ok(bash.includes('.harness/alerts.md') && bash.includes('/home/user/infra/AGENTS.md') && bash.includes('/roadmap/docs/plan.md'), `a shell command names each .md it touches, gh api contents mapped to the repository (${bash.join(' ')})`);
const cdp = nm('Bash', { command: 'cd /home/user/infra && cat README.md; cd docs && head STATE.md | grep x; cat /abs/x.md' }).map((x) => x.path);
ok(JSON.stringify(cdp) === JSON.stringify(['/home/user/infra/README.md', '/home/user/infra/docs/STATE.md', '/abs/x.md']), `a relative path in a shell command is read from the directory it moved to (${cdp.join(' ')})`);
const refs = nm('Bash', { command: 'git show HEAD:docs/STATE.md; git -C /home/user/infra show origin/main:AGENTS.md; cat "$ROOT/docs/a.md"; open https://x.io/a.md' }).map((x) => x.path);
ok(JSON.stringify(refs) === JSON.stringify(['docs/STATE.md', 'AGENTS.md', 'ROOT/docs/a.md', 'https://x.io/a.md']), `a git ref before the path is dropped, a URL kept (review block 1: ${refs.join(' ')})`);
ok(nm('Bash', { command: 'ls docs/' }).length === 0, 'a command naming no .md names nothing');
{
  const t0 = Date.now(), long = nm('Bash', { command: `echo ${'A'.repeat(200000)} && cat docs/a.md` });
  ok(long.length === 1 && long[0].path === 'docs/a.md' && Date.now() - t0 < 2000, 'a 200 KB token (an encoded file) is read once, not once per character');
}

// ---------- paging ----------
const ev = (t, content, extra = {}) => ({ created_at: t, assistant: { uuid: `a-${t}-${Math.random()}`, internal_anthropic_catchall: { message: { content }, ...extra } } });
ok(JSON.stringify(chain('session_A', [], { from: FROM }).next) === JSON.stringify({ session_id: 'session_A', limit: 100, kinds: ['assistant'] }), 'a thread never read starts at its newest page, assistant events only');
const p1 = { before: '', first_id: 'f1', has_more: true, events: [ev('2026-12-20T00:00:00Z', [])] };
ok(chain('session_A', [p1], { from: FROM }).next.before_id === 'f1', 'a page inside the window with more behind it asks for the older page');
const p2 = { before: 'f1', first_id: 'f2', has_more: true, events: [] };
ok(chain('session_A', [p1, p2], { from: FROM }).next.before_id === 'f2', 'a page the filter emptied is followed, not taken as the end');
const p3 = { before: 'f2', first_id: 'f3', has_more: true, events: [ev('2026-11-20T00:00:00Z', [])] };
ok(chain('session_A', [p1, p2, p3], { from: FROM }).state === 'complete', 'a page older than the window ends the thread');
ok(chain('session_A', [p1, { ...p2, has_more: false }], { from: FROM }).state === 'complete', 'the thread\'s own start ends it');
ok(chain('session_A', [p1, p2], { from: FROM, cap: 2 }).state === 'capped', 'the page cap stops a long thread, and says so');
const threads = new Map([
  ['session_A', { title: 'A', created_at: '2026-12-02T00:00:00Z', last_activity_at: '2026-12-20T00:00:00Z' }],
  ['session_B', { title: 'B', created_at: '2026-12-03T00:00:00Z', last_activity_at: '2026-12-25T00:00:00Z' }],
  ['session_C', { title: 'C', created_at: '2026-11-01T00:00:00Z', last_activity_at: '2026-11-02T00:00:00Z' }],
  ['session_D', { title: 'D', created_at: '2027-01-02T00:00:00Z', last_activity_at: '2027-01-03T00:00:00Z' }],
]);
const ch = chosen(threads, { from: FROM, to: TO, n: 1 });
ok(ch.active === 2 && ch.picked[0][0] === 'session_B', 'threads of the window: the most recently active first, none idle before it or started after it');
ok(plan(threads, new Map(), { from: FROM, to: TO, n: 5, max: 1 }).length === 1, '`max` caps one round of calls');

// ---------- clones ----------
const kitRoot = join(tmp, 'harness-kit'), infra = join(tmp, 'infra'), roadmap = join(tmp, 'roadmap');
put(join(kitRoot, 'tools/check-kit.mjs'), '');
put(join(kitRoot, 'CLAUDE.md'), '@.harness/core.md\n');
put(join(kitRoot, '.harness/core.md'), 'core\n');
put(join(kitRoot, '.harness/alerts.md'), 'a'.repeat(4000));
put(join(kitRoot, '.harness/wake.md'), 'w'.repeat(9000));
put(join(kitRoot, 'decisions/K001.md'), 'k1');
put(join(kitRoot, 'decisions/K002.md'), 'k2');
put(join(kitRoot, 'README.md'), 'r');
put(join(kitRoot, 'docs/project-instructions.md'), 'i');
put(join(infra, 'CLAUDE.md'), '@.harness/core.md\n@AGENTS.md\n');
put(join(infra, 'AGENTS.md'), 'rules');
put(join(infra, '.harness/core.md'), 'core\n');
put(join(infra, '.harness/alerts.md'), 'a'.repeat(4000));
put(join(infra, '.harness/kit.lock.json'), JSON.stringify({ files: { '.harness/core.md': 'x', '.harness/alerts.md': 'y', '.harness/tools/x.mjs': 'z' } }));
put(join(infra, 'docs/STATE.md'), 's'.repeat(2000));
put(join(infra, 'docs/automations.md'), 'm'.repeat(6000));
put(join(infra, 'docs/decisions/I001.md'), 'i1');
put(join(infra, '.claude/skills/verify/SKILL.md'), 'v'.repeat(300));
put(join(infra, 'node_modules/pkg/README.md'), 'not ours');
put(join(roadmap, 'README.md'), 'board');
put(join(roadmap, 'docs/STATE.md'), 's');
spawnSync('git', ['-C', roadmap, 'init', '-q']);
spawnSync('git', ['-C', roadmap, 'add', 'README.md']);   // docs/STATE.md stays untracked: not a file of the clone
const clones = [clone(kitRoot), clone(infra), clone(roadmap)];
ok(clones[0].isKit && clones[0].kit.has('.harness/wake.md') && !clones[0].kit.has('README.md'), 'the kit\'s own .harness/ text is kit text; its README is its own');
ok(clones[1].kit.has('.harness/alerts.md') && !clones[1].kit.has('docs/STATE.md'), 'a project\'s kit-managed files come from its kit.lock.json');
ok(clones[1].always.has('AGENTS.md') && clones[1].always.has('.harness/core.md'), 'the always-loaded set comes from load.mjs');
ok(!clones[1].files.has('node_modules/pkg/README.md'), 'without git, node_modules is skipped');
ok(clones[2].files.has('README.md') && !clones[2].files.has('docs/STATE.md'), 'with git, only tracked files count');

// ---------- hits ----------
const h = (item) => hits(item, clones).map(([c, rel]) => `${c.name}:${rel}`).sort().join(' ');
ok(h({ path: '/home/user/infra/docs/STATE.md' }) === 'infra:docs/STATE.md', 'a path under a clone named like a repository opens that repository\'s file only');
ok(h({ path: '/home/user/infra/README.md' }) === 'harness-kit:README.md roadmap:README.md', 'a path no clone holds in its place falls back to every clone file it ends with (the safe side)');
ok(h({ path: 'README.md' }) === 'harness-kit:README.md roadmap:README.md', 'a relative path opens it in every clone that holds it');
ok(h({ path: '.claude/skills/verify/SKILL.md' }) === 'infra:.claude/skills/verify/SKILL.md' && h({ path: '/elsewhere/nothing.md' }) === '', 'a relative path is the clone path; a path matching no clone file opens nothing');
ok(h({ path: '/home/user/infra/.claude/worktrees/w/docs/STATE.md' }) === 'infra:docs/STATE.md' && h({ path: 'ROOT/docs/STATE.md' }) === 'infra:docs/STATE.md', 'a worktree path or a $VAR prefix still opens the file (review block 1, 3)');
ok(h({ path: '/home/user/infra/docs/*.md' }) === 'infra:docs/STATE.md infra:docs/automations.md' && h({ path: 'docs/auto*.md' }) === 'infra:docs/automations.md', 'a glob opens every file it matches (review block 2)');
ok(h({ path: '/home/user/infra/docs/**/*.md' }) === 'infra:docs/STATE.md infra:docs/automations.md infra:docs/decisions/I001.md', '** matches any depth, none included');
const nest = [clone(infra), { ...clone(roadmap), name: 'site', files: new Map([['docs/infra/x.md', 1]]) }];
ok(hits({ path: '/home/user/site/docs/infra/x.md' }, nest).map(([c, r]) => `${c.name}:${r}`).join() === 'site:docs/infra/x.md', 'a clone named inside another clone\'s path does not take its file, whatever the order (review block 3)');
ok(h({ path: 'https://github.com/o/infra/blob/main/docs/STATE.md' }) === 'infra:docs/STATE.md', 'a GitHub file link opens that repository\'s file');
ok(h({ skill: 'verify' }) === 'infra:.claude/skills/verify/SKILL.md', 'a Skill opens its SKILL.md');
ok(h({ skill: 'roadmap:verify' }) === '', 'a scoped Skill opens only its scope\'s SKILL.md');

// ---------- the list ----------
const t = (thread, path) => ({ thread, item: { path } });
const l = list({
  clones, from: FROM, to: TO, active: 3,
  threadsRead: [{ key: 's1', title: 'one', state: 'complete' }, { key: 's2', title: 'two', state: 'capped' }],
  touchList: [t('s1', '/home/user/infra/.harness/alerts.md'), t('s1', '/home/user/infra/docs/STATE.md'), t('s2', '/x/infra/docs/STATE.md'), t('s2', '/home/user/harness-kit/decisions/K002.md'), t('s1', '/home/user/infra/AGENTS.md')],
  previous: [{ unopened: [{ group: KIT, path: '.harness/wake.md' }] }, { unopened: [{ group: KIT, path: '.harness/wake.md' }] }, { unopened: [] }, { unopened: [{ group: KIT, path: '.harness/wake.md' }] }],
});
const not = (g) => l.unopened.filter((u) => u.group === g).map((u) => u.path);
ok(!not(KIT).includes('.harness/alerts.md') && not(KIT).includes('.harness/wake.md'), 'opening infra\'s copy of a kit file opens the kit file; one never opened is listed under kit');
ok(!not('infra').includes('.harness/alerts.md') && !l.unopened.some((u) => u.path === '.harness/core.md' || u.path === 'AGENTS.md'), 'kit copies are not listed again under the project, and always-loaded files are never listed');
ok(JSON.stringify(not('infra')) === JSON.stringify(['docs/automations.md', '.claude/skills/verify/SKILL.md']), `a project's own unopened files, largest first (${not('infra').join(', ')})`);
ok(!l.unopened.some((u) => /decisions\//.test(u.path)), 'decision records are never listed');
ok(!l.unopened.some((u) => u.path === 'docs/project-instructions.md') && not('harness-kit').includes('README.md'), 'the source of a project\'s instructions, which no thread opens by design (K123), is never listed');
ok(JSON.stringify(l.records) === JSON.stringify([{ group: 'harness-kit', records: 2, opened: 1 }, { group: 'infra', records: 1, opened: 0 }]), 'decision records are counted as opened of all');
ok(l.unopened.find((u) => u.path === '.harness/wake.md').lists === 3, 'lists in a row counts back through the previous lists until the first gap');
ok(l.top[0].file === 'infra: docs/STATE.md' && l.top[0].threads === 2 && l.top[0].reads === 2, 'opened most: by threads, then reads');
ok(!l.top.some((x) => /AGENTS/.test(x.file)), 'an always-loaded file read again is not in opened most');
const md = markdown(l);
ok(/2 thread\(s\) of 3 active/.test(md) && /1 stopped at the page cap \(two\)/.test(md), 'the list says how many threads it read and which stopped at the cap');
ok(/\| infra \| 3 \| 1 \| 2 \| 6\.2 \|/.test(md) && /Lists in a row/.test(md), `the table per group, with lists in a row when previous lists were given\n${md}`);

// ---------- records end to end ----------
const dir = join(tmp, 'projects', 's');
const page = (events, first_id, has_more) => `<other-session nonce="n" untrusted="true">\n    ${JSON.stringify({ ccr: { data: events, has_more, first_id, last_id: 'z' } })}\n</other-session nonce="n">`;
const line = (content, type = 'assistant') => JSON.stringify({ type, message: { content } });
const evA = [
  ev('2026-12-10T10:00:00Z', [{ type: 'tool_use', id: 'r1', name: 'Read', input: { file_path: '/home/user/infra/docs/automations.md' } }]),
  ev('2026-12-10T10:01:00Z', [{ type: 'tool_use', id: 'r2', name: 'Read', input: { file_path: '/home/user/harness-kit/.harness/wake.md' } }], { agent_id: 'sub1', subagent_type: 'Explore' }),
  ev('2026-11-30T23:00:00Z', [{ type: 'tool_use', id: 'r3', name: 'Read', input: { file_path: '/home/user/infra/.claude/skills/verify/SKILL.md' } }]),
];
put(join(dir, 'main.jsonl'), [
  line([{ type: 'tool_use', id: 'L1', name: 'mcp__hearthbot__list_threads', input: { since: FROM } }]),
  line([{ type: 'tool_result', tool_use_id: 'L1', content: [{ type: 'text', text: JSON.stringify({ sessions: [{ session_id: 'cse_A', title: 'Thread A', created_at: '2026-11-29T00:00:00Z', last_activity_at: '2026-12-10T11:00:00Z' }] }) }] }], 'user'),
].join('\n') + '\n');
const projects = join(tmp, 'projects');
const run = (argv) => { const out = []; const log = console.log, err = console.error; console.log = (x) => out.push(String(x)); console.error = (x) => out.push(String(x)); let code; try { code = main(argv); } finally { console.log = log; console.error = err; } return { code, out: out.join('\n') }; };
let r = run(['next', '--from', FROM, '--to', TO, '--dir', projects]);
ok(r.code === 0 && /"session_id":"session_A","limit":100,"kinds":\["assistant"\]/.test(r.out) && /MORE: 1/.test(r.out), `next asks for the thread's newest page (${r.out})`);
ok(run(['list', '--from', FROM, '--dir', projects, '--repo', infra]).code === 3, 'list with no pages read yet exits 3');
put(join(dir, 'subagents', 'agent-w.jsonl'), [
  line([{ type: 'tool_use', id: 'E1', name: 'mcp__claude-code-remote__list_events', input: { session_id: 'session_A', limit: 100, kinds: ['assistant'] } }]),
  line([{ type: 'tool_result', tool_use_id: 'E1', content: [{ type: 'text', text: page(evA.slice(0, 2), 'pA1', true) }] }], 'user'),
  line([{ type: 'tool_use', id: 'E2', name: 'mcp__claude-code-remote__list_events', input: { session_id: 'cse_A', limit: 100, before_id: 'pA1', kinds: ['assistant'] } }]),
  line([{ type: 'tool_result', tool_use_id: 'E2', content: [{ type: 'text', text: page(evA.slice(2), 'pA2', true) }] }], 'user'),
].join('\n') + '\n');
// a long page kept in a file, as newer sessions write it
const saved = join(dir, 'tool-results', 'toolu_x.txt');
put(saved, page([], 'pB1', false));
put(join(dir, 'subagents', 'agent-v.jsonl'), [
  line([{ type: 'tool_use', id: 'P1', name: 'mcp__claude-code-remote__list_events', input: { session_id: 'session_B', limit: 100, kinds: ['assistant'] } }]),
  line([{ type: 'tool_result', tool_use_id: 'P1', content: `<persisted-output>\nOutput too large (56.4KB). Full output saved to: ${saved}\n\nPreview (first 2KB):\n<other-session nonce="n"` }], 'user'),
].join('\n') + '\n');
ok(eventPages([projects]).get('session_B')?.[0]?.first_id === 'pB1', 'a page saved as <persisted-output> is read from its file (it was skipped before, so paging repeated the same call)');
ok(eventPages([projects]).get('session_A').length === 2, 'pages are read from a subagent\'s transcript, cse_ and session_ ids as one thread');
r = run(['next', '--from', FROM, '--to', TO, '--dir', projects]);
ok(r.out.trim() === 'DONE', `next says DONE once a page reaches before the window (${r.out})`);
r = run(['list', '--from', FROM, '--to', TO, '--dir', projects, '--repo', kitRoot, '--repo', infra, '--json']);
const j = JSON.parse(r.out);
ok(r.code === 0 && !j.unopened.some((u) => u.path === 'docs/automations.md' || u.path === '.harness/wake.md'), 'a file read in the window, by the thread or its subagent, is not listed');
ok(j.unopened.some((u) => u.group === 'infra' && u.path === '.claude/skills/verify/SKILL.md'), 'a file read only before the window is listed');
ok(j.threads.length === 1 && j.threads[0].state === 'complete' && j.active === 1, 'the list names the threads it read');
const tch = touches('session_A', eventPages([projects]).get('session_A'), { from: FROM, to: TO });
ok(tch.length === 2, 'touches keep only tool calls inside the window');
const undated = [{ before: '', first_id: 'u', has_more: false, events: [{ assistant: { internal_anthropic_catchall: { message: { content: [{ type: 'tool_use', id: 'u1', name: 'Read', input: { file_path: '/x/infra/docs/a.md' } }] } } } }] }];
ok(touches('session_U', undated, { from: FROM, to: TO }).length === 1, 'an event with no time counts, the safe side (review block 4)');

// local transcripts (a laptop, a server)
const local = join(tmp, 'laptop');
put(join(local, 'p', 'x.jsonl'), [
  JSON.stringify({ type: 'assistant', timestamp: '2026-12-05T00:00:00Z', message: { content: [{ type: 'tool_use', id: 'z1', name: 'Bash', input: { command: 'cat /home/me/infra/docs/STATE.md' } }] } }),
  JSON.stringify({ type: 'assistant', timestamp: '2027-01-05T00:00:00Z', message: { content: [{ type: 'tool_use', id: 'z2', name: 'Read', input: { file_path: '/home/me/infra/AGENTS.md' } }] } }),
].join('\n'));
const lt = localTouches([local], { from: FROM, to: TO });
ok(lt.length === 1 && lt[0].thread === 'local:x' && lt[0].item.path === '/home/me/infra/docs/STATE.md', 'a local transcript adds its in-window tool calls as one thread');

// usage
ok(run(['list', '--from', FROM]).code === 2 && run(['next']).code === 2 && run(['next', '--from', FROM, '--threads', 'x']).code === 2, 'a missing --from, --repo or a bad number is a usage error');

console.log(`test-opened: ${n} cases held`);
