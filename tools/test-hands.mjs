#!/usr/bin/env node
// test-hands — settings as code and the control repository's guards (K007), offline.
//
//   node tools/test-hands.mjs        exit 0 = every case held

import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, readdirSync, existsSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { tmpdir } from 'node:os';
import { plan, envProtections, covers, validate, strictProblems, controlProblems, controlUpdate, controlCopyProblems, unsafe, paused, keepAction, keepHours, watched, api, mergeWaits, mergeRequest, mergeRequestId, autoCandidate, autoPick, checksState, keepsAutoMerge, kitHold, staleRed } from '../.harness/tools/hands.mjs';
import { body as inboxBody, parse as inboxParse } from '../.harness/tools/inbox.mjs';
import { parseYaml, validateSchema } from '../.harness/tools/lib.mjs';
import { glob, renderWindow } from '../.harness/tools/review.mjs';
import { spawnSync } from 'node:child_process';

let n = 0;
const ok = (cond, what) => { n++; if (!cond) { console.log(`test-hands: FAIL ${n}. ${what}`); process.exit(1); } console.log(`test-hands: ok ${n}. ${what}`); };

const ruleset = (strict) => ({
  name: 'main-protection', target: 'branch', enforcement: 'active',
  conditions: { ref_name: { include: ['~DEFAULT_BRANCH'], exclude: [] } }, bypass_actors: [],
  rules: [{ type: 'pull_request', parameters: { required_approving_review_count: 0 } },
    { type: 'required_status_checks', parameters: { strict_required_status_checks_policy: strict, required_status_checks: [{ context: 'ci' }] } }],
});
const desired = {
  repository: { allow_auto_merge: true, delete_branch_on_merge: true, squash_merge_commit_title: 'PR_TITLE', squash_merge_commit_message: 'BLANK' },
  rulesets: [ruleset(false)],
  labels: [{ name: 'blocker', color: 'B60205', description: 'Blocks the merge' }],
};
// what GitHub returns: more fields than the file names, rules in another order
const liveRuleset = (strict) => ({ id: 7, source_type: 'Repository', ...ruleset(strict), rules: [...ruleset(strict).rules].reverse().map((r) => ({ ...r, parameters: { ...r.parameters, extra_default: false } })) });
const matching = { repository: { allow_auto_merge: true, delete_branch_on_merge: true, squash_merge_commit_title: 'PR_TITLE', squash_merge_commit_message: 'BLANK', has_wiki: true }, rulesets: [liveRuleset(false)], labels: [{ name: 'blocker', color: 'b60205', description: 'Blocks the merge' }, { name: 'other', color: '000000' }] };

// plan: no writes when live already matches, extra live fields and order aside
ok(plan('o/r', desired, matching).length === 0, 'a live repository that matches its file needs no write');
ok(covers({ a: 1, b: { c: 2, d: 3 } }, { b: { c: 2 } }) && !covers({ b: { c: 2 } }, { b: { c: 3 } }), 'covers: live may carry more, never differ');

// plan: each difference is one write of the right shape
const drifted = { ...matching, repository: { allow_auto_merge: false, delete_branch_on_merge: true, squash_merge_commit_title: 'PR_TITLE', squash_merge_commit_message: 'BLANK' }, rulesets: [liveRuleset(true)], labels: [] };
const steps = plan('o/r', desired, drifted);
ok(steps.length === 3, `three writes for three differences (${steps.map((s) => s.what).join(' | ')})`);
ok(steps[0].call.method === 'PATCH' && steps[0].call.path === '/repos/o/r' && JSON.stringify(steps[0].call.body) === '{"allow_auto_merge":true}', 'repository: only the differing key is sent');
ok(steps[1].call.method === 'PUT' && steps[1].call.path === '/repos/o/r/rulesets/7' && steps[1].call.body.rules.length === 2, 'ruleset: replaced whole by id when strict checks differ');
ok(steps[2].call.method === 'POST' && steps[2].call.body.color === 'b60205', 'label: created with a normalized color');
ok(plan('o/r', { ...desired, rulesets: [] }, { ...matching, rulesets: [] }).length === 0, 'an empty ruleset list on both sides needs nothing');
ok(plan('o/r', desired, { ...matching, rulesets: [] })[0].call.method === 'POST', 'a missing ruleset is created');

// prune: off by default, explicit when on
ok(!plan('o/r', desired, matching).some((s) => s.call.method === 'DELETE'), 'unnamed live labels and rulesets are left alone by default');
const pruned = plan('o/r', { ...desired, prune: { labels: true } }, matching);
ok(pruned.length === 1 && pruned[0].call.method === 'DELETE' && pruned[0].call.path.endsWith('/labels/other'), 'prune.labels deletes only the unnamed label');

// environments (K108): exists, selected branches only, exactly the listed branch policies
{
  const envFile = { ...desired, environments: [{ name: 'main-secrets', branches: ['main'] }] };
  const sel = { protected_branches: false, custom_branch_policies: true };
  const fresh = plan('o/r', envFile, { ...matching, environments: {} });
  ok(fresh.length === 2 && fresh[0].call.method === 'PUT' && fresh[0].call.path === '/repos/o/r/environments/main-secrets'
    && JSON.stringify(fresh[0].call.body) === JSON.stringify({ deployment_branch_policy: sel }), 'environment: a missing one is created with selected branches only');
  ok(fresh[1].call.method === 'POST' && fresh[1].call.path === '/repos/o/r/environments/main-secrets/deployment-branch-policies'
    && fresh[1].call.body.name === 'main' && fresh[1].call.body.type === 'branch', 'environment: then its one branch is allowed, after the create');
  const good = { ...matching, environments: { 'main-secrets': { deployment_branch_policy: { ...sel }, branch_policies: [{ id: 3, name: 'main', type: 'branch' }] } } };
  ok(plan('o/r', envFile, good).length === 0, 'environment: a live one that matches needs no write');
  ok(plan('o/r', desired, { ...matching, environments: {} }).length === 0, 'environment: a file that names none touches none');
  const open = { ...matching, environments: { 'main-secrets': { deployment_branch_policy: null, branch_policies: [] } } };
  const opened = plan('o/r', envFile, open);
  ok(opened[0].call.method === 'PUT' && opened.some((s) => s.call.method === 'POST'), 'environment: one open to every branch is narrowed to selected branches, then main allowed');
  const guardedEnv = { ...matching, environments: { 'main-secrets': { deployment_branch_policy: null, branch_policies: [], can_admins_bypass: false, protection_rules: [
    { id: 1, type: 'wait_timer', wait_timer: 5 }, { id: 2, type: 'required_reviewers', prevent_self_review: true, reviewers: [{ type: 'User', reviewer: { id: 42, login: 'x' } }] }, { id: 3, type: 'branch_policy' }] } } };
  const kept = plan('o/r', envFile, guardedEnv)[0].call.body;
  ok(kept.can_admins_bypass === false, 'environment: a narrowing PUT keeps admin bypass off (GitHub turns it on when the body leaves it out)');
  ok(kept.wait_timer === 5 && kept.prevent_self_review === true && JSON.stringify(kept.reviewers) === '[{"type":"User","id":42}]' && kept.deployment_branch_policy.custom_branch_policies === true,
    'environment: narrowing an existing one sends its reviewers and wait timer again, so the replacing PUT keeps them');
  ok(JSON.stringify(envProtections([])) === '{}' && JSON.stringify(envProtections(undefined)) === '{}', 'environment: one with no protections sends none');
  const tplSettings = readFileSync(new URL('../.harness/templates/hands/hands-settings.yml', import.meta.url), 'utf8');
  ok((tplSettings.match(/permission-actions: read/g) || []).length === 2, 'both hands-settings tokens can read environments on a private repository (Actions: read)');
  const prot = { ...matching, environments: { 'main-secrets': { deployment_branch_policy: { protected_branches: true, custom_branch_policies: false }, branch_policies: [] } } };
  ok(plan('o/r', envFile, prot)[0].call.method === 'PUT', 'environment: "protected branches" mode is replaced too (a protected non-main branch could deploy)');
  const extra = { ...matching, environments: { 'main-secrets': { deployment_branch_policy: { ...sel }, branch_policies: [{ id: 3, name: 'main', type: 'branch' }, { id: 4, name: 'claude/*', type: 'branch' }, { id: 5, name: 'v1', type: 'tag' }] } } };
  const trimmed = plan('o/r', envFile, extra);
  ok(trimmed.length === 2 && trimmed.every((s) => s.call.method === 'DELETE') && trimmed.map((s) => s.call.path.split('/').pop()).join() === '4,5', 'environment: an unlisted branch or tag policy is deleted');
  ok(!plan('o/r', envFile, good).concat(plan('o/r', envFile, extra)).some((s) => /secrets/.test(s.call.path.replace('/environments/main-secrets', ''))), 'environment: no step ever touches a secret');
  const s = JSON.parse(readFileSync(new URL('../.harness/settings.schema.json', import.meta.url), 'utf8'));
  ok(validateSchema(s, envFile).length === 0, 'schema: an environments entry is valid');
  ok(validateSchema(s, { ...desired, environments: [{ name: 'x', branches: ['*'] }] }).length > 0, 'schema: a wildcard branch is refused (it would widen the environment)');
  ok(validateSchema(s, { ...desired, environments: [{ name: 'x', branches: [] }] }).length > 0, 'schema: an environment with no branch is refused');
  ok(validateSchema(s, { ...desired, environments: [{ name: 'x', branches: ['main'], secrets: {} }] }).length > 0, 'schema: an environment entry cannot name secrets');
}

// validate: against the repository the file sits in
const root =mkdtempSync(join(tmpdir(), 'hands-test-'));
mkdirSync(join(root, '.github/workflows'), { recursive: true });
writeFileSync(join(root, '.github/workflows/ci.yml'), 'name: ci\non:\n  pull_request:\njobs:\n  ci:\n    name: ci\n    runs-on: ubuntu-latest\n    steps:\n      - run: true\n');
const { squash_merge_commit_message: _b, ...noBody } = desired.repository;
const defaultBody = { ...desired, repository: noBody };
ok(validate(desired, root).length === 0, 'a file whose required checks run on pull requests is valid');
ok(validate(defaultBody, root).some((e) => e.includes('squash default body other than "BLANK"')), 'auto-merge with the default squash body is refused: it could carry a trailer (K069)');
ok(validate({ ...desired, repository: { ...desired.repository, squash_merge_commit_message: 'COMMIT_MESSAGES' } }, root).some((e) => e.includes('"BLANK"')), 'auto-merge with commit messages as the squash body is refused');
ok(validate({ ...desired, repository: { ...noBody, allow_squash_merge: false } }, root).length === 0, 'auto-merge with no squash merges allowed needs no squash body (built without one, so it fails if the exemption goes)');
ok(validate({ ...desired, repository: { allow_auto_merge: false } }, root).length === 0, 'no auto-merge, no squash body needed');
ok(validate({ ...desired, keep: { auto_merge: true } }, root).length === 0 && validate({ ...desired, keep: { auto_merge: 'yes' } }, root).length > 0 && validate({ ...desired, keep: { other: true } }, root).length > 0
  && validate({ ...desired, repository: { allow_auto_merge: false }, keep: { auto_merge: true } }, root).some((e) => /keep\.auto_merge with allow_auto_merge false/.test(e)),
  'keep.auto_merge is a boolean the schema knows (K098), refused where the file turns auto-merge off');
ok(validate({ ...desired, repository: { ...desired.repository, squash_merge_commit_title: 'COMMIT_OR_PR_TITLE' } }, root).some((e) => e.includes('"PR_TITLE"')), 'a blank squash body with the commit-or-title title is refused: GitHub answers 422 to that pair (K069)');
ok(validate({ ...desired, repository: { allow_auto_merge: true, squash_merge_commit_message: 'BLANK' } }, root).some((e) => e.includes('"PR_TITLE"')), 'a blank squash body with no title in the file is refused: the live title may be the one GitHub refuses with it');
ok(validate(desired, root).every((e) => !e.includes('"PR_TITLE"')), 'the pull-request title with a blank body is accepted');
ok(unsafe(defaultBody).length === 0, 'apply still accepts a live file it accepted before (the body rule is checked on the pull request only)');
const ghost = { ...desired, rulesets: [{ ...ruleset(false), rules: [{ type: 'required_status_checks', parameters: { required_status_checks: [{ context: 'ci-ok' }] } }] }] };
ok(validate(ghost, root).some((e) => e.includes('"ci-ok" is not a job')), 'a required check no job produces is refused (it would block every merge)');
ok(validate({ repository: { allow_auto_merge: true } }, root).some((e) => e.includes('auto-merge would merge at once')), 'auto-merge without a required check is refused');
ok(validate({ repository: { allow_auto_merge: 'yes' } }, root).length > 0 && validate({ repository: {}, extra: 1 }, root).length > 0, 'the schema refuses wrong types and unknown keys');
ok(validate({ ...desired, rulesets: [], prune: { rulesets: true } }, root).some((e) => e.includes('delete all branch protection')), 'pruning rulesets with no active branch ruleset named is refused');
{
  // K126: the "must be up to date" rule on the default branch re-runs every other ready pull request after each merge
  const strictOn = (over = {}) => ({ ...desired, rulesets: [{ ...ruleset(true), ...over }] });
  const said = (f) => validate(f, root).filter((e) => /strict_required_status_checks_policy true on the default branch/.test(e));
  ok(said(strictOn()).length === 1 && /ruleset "main-protection".*set it false; the required checks stay required/.test(said(strictOn())[0]) && said(desired).length === 0
    && strictProblems(strictOn({ conditions: { ref_name: { include: ['refs/heads/main'], exclude: [] } } })).length === 1 && strictProblems(strictOn({ conditions: { ref_name: { include: ['~ALL'], exclude: [] } } })).length === 1,
    'a settings file that turns the up-to-date rule on for the default branch is refused, by name, with the fix; off, the same file passes');
  ok(strictProblems(strictOn({ enforcement: 'disabled' })).length === 0 && strictProblems(strictOn({ conditions: { ref_name: { include: ['refs/heads/release/*'], exclude: [] } } })).length === 0
    && strictProblems(strictOn({ conditions: { ref_name: { include: ['~ALL'], exclude: ['~DEFAULT_BRANCH'] } } })).length === 0,
    'only an active ruleset that reaches the default branch counts: a disabled one, another branch, or the default branch excluded is left alone');
  const reach = (include, exclude = []) => strictProblems(strictOn({ conditions: { ref_name: { include, exclude } } })).length;
  ok(reach(['refs/heads/*']) === 1 && reach(['refs/heads/ma*']) === 1 && reach(['refs/heads/**/*']) === 1 && reach(['refs/heads/release/**']) === 0
    && reach(['~ALL'], ['refs/heads/main']) === 0 && reach(['~DEFAULT_BRANCH'], ['refs/heads/release/*']) === 1 && reach(['refs/heads/main'], ['refs/heads/ma*']) === 0,
    'a pattern that reaches the default branch counts, and an exclusion of it by name or pattern is honoured');
}
{
  // K120: a required check whose only workflow starts for some paths would hold every other pull request for ever
  const wfAt = (f, t) => writeFileSync(join(root, '.github/workflows', f), t);
  const needs = (context) => ({ ...desired, rulesets: [{ ...ruleset(false), rules: [{ type: 'required_status_checks', parameters: { required_status_checks: [{ context }] } }] }] });
  const auditText = readFileSync(join(new URL('..', import.meta.url).pathname, '.harness/templates/workflows/harness-audit.yml'), 'utf8');
  wfAt('harness-audit.yml', auditText);
  ok(validate(needs('harness-audit'), root).some((e) => /"harness-audit" comes only from harness-audit\.yml, which starts for some paths only/.test(e)) && validate(needs('ci'), root).length === 0,
    'a settings file that requires harness-audit, which starts only for its paths, is refused: any other pull request would wait for ever; a check from a workflow with no path filter is fine');
  const job = (filter) => `name: x\non:\n  pull_request:\n    ${filter}: ['docs/**']\njobs:\n  docs:\n    runs-on: ubuntu-latest\n    steps:\n      - run: true\n`;
  wfAt('a.yml', job('paths'));
  const one = validate(needs('docs'), root).length;
  wfAt('b.yml', job('paths-ignore'));
  ok(one === 1 && validate(needs('docs'), root).length === 0, 'the same for a project\'s own workflow; a pair that covers every path between them (paths and paths-ignore) is accepted');
  const wf = parseYaml(auditText), on = wf.on.pull_request, step = wf.jobs['harness-audit'].steps.find((s) => s.id === 'scope').run;
  const listed = step.match(/grep -Eq '\^\(([^']*)\)'/)[1].split('|').map((x) => x.replace(/\\/g, '').replace(/\$$/, '').replace(/\/$/, '/**'));
  ok(listed.length === 5 && listed.every((x) => on.paths.includes(x)) && !/edited/.test(String(on.types)), `harness-audit starts for every path its own step audits (${listed.join(' ')}), and not for an edited description`);
  ok(['docs/decisions/X001.md', 'decisions/K001.md', 'docs/DECISIONS.md', 'DECISIONS.md', 'docs/STATE.md', '.harness/profile.json', 'CLAUDE.md', '.github/harness-review.json'].every((f) => on.paths.some((g) => glob(g).test(f))) && !on.paths.some((g) => glob(g).test('src/app/page.tsx')),
    'and for what precheck holds there (K079): a decision, the closed log, the state file; a change to product code starts nothing');
}
rmSync(root, { recursive: true, force: true });

// the writes keep what the file does not manage
const noBypass = { ...desired, rulesets: [(({ bypass_actors, ...r }) => r)(ruleset(false))] };
const admin = { actor_id: 5, actor_type: 'RepositoryRole', bypass_mode: 'always' };
const keep = plan('o/r', noBypass, { ...matching, rulesets: [{ ...liveRuleset(true), bypass_actors: [admin] }] });
ok(keep.length === 1 && keep[0].call.method === 'PUT' && JSON.stringify(keep[0].call.body.bypass_actors) === JSON.stringify([admin]), 'a bypass list the file leaves out is kept on a replace');
ok(!covers([{ actor_id: 1, actor_type: 'Team' }], [{ actor_id: 1, actor_type: 'Integration' }]), 'bypass actors are matched by type and id, not id alone');
const tagRs = { id: 9, name: 'tags', target: 'tag', enforcement: 'active', conditions: {}, rules: [{ type: 'deletion' }] };
ok(!plan('o/r', { ...desired, prune: { rulesets: true } }, { ...matching, rulesets: [liveRuleset(false), tagRs] }).some((s) => s.call.method === 'DELETE'), 'pruning branch rulesets never deletes a tag ruleset');
ok(unsafe({ repository: { allow_auto_merge: true } }).length === 1, 'plan and apply refuse the same unsafe files as validate');

// the control repository: the App key only on main, never on a repository event
const tpl = join(new URL('..', import.meta.url).pathname, '.harness/templates/hands');
const files = Object.fromEntries(readdirSync(tpl).map((f) => [f, readFileSync(join(tpl, f), 'utf8')]));
ok(controlProblems(files).length === 0, `the shipped control workflows pass (${Object.keys(files).join(', ')})`);
const onPr = files['hands-settings.yml'].replace('on:\n  schedule:', 'on:\n  pull_request:\n  schedule:');
ok(controlProblems({ 'x.yml': onPr }).some((p) => p.includes('repository event')), 'a keyed workflow on pull_request is refused');
ok(controlProblems({ 'y.yml': 'on: workflow_dispatch\njobs:\n  a:\n    steps:\n      - run: echo "green again: done"\n      - run: |\n          echo "fine: here"\n      - name: \'quoted: ok\'\n' }).filter((p) => p.includes('plain value')).length === 1, 'control-check refuses a plain YAML value holding ": " (GitHub would reject the file); block and quoted values pass');
const unguarded = files['hands-settings.yml'].replaceAll("github.ref == 'refs/heads/main'", 'true');
ok(controlProblems({ 'x.yml': unguarded }).some((p) => p.includes('main-branch guard')), 'a keyed workflow without the main guard is refused');

const named = files['hands-settings.yml'].replace(/environment: hands/g, "environment:\n      name: 'hands'").replace('on:\n  schedule:', 'on:\n  push:\n  schedule:');
ok(controlProblems({ 'x.yml': named }).some((p) => p.includes('repository event')), 'the key is found under any environment spelling');
const commentOnly = files['hands-settings.yml'].replace(/(\n {4}if: )[^\n]*/g, '$1true') + "\n# github.ref == 'refs/heads/main'\n";
ok(controlProblems({ 'x.yml': commentOnly }).some((p) => p.includes('main-branch guard')), 'a guard in a comment is not a guard');
const caller = "name: x\non:\n  pull_request:\njobs:\n  r:\n    uses: ./.github/workflows/hands-report.yml\n    secrets: inherit\n";
ok(controlProblems({ 'x.yml': caller }).some((p) => p.includes('repository event')), 'a PR workflow handing its secrets to a keyed workflow is refused');
// a called workflow only gets the permissions its caller job grants
for (const f of ['hands-settings.yml', 'hands-update.yml', 'hands-keep.yml']) {
  // GitHub refuses to start the run (startup_failure) when a caller grants less than the called
  // workflow declares, at its top level or in a job; seen on the first real run of 0.5.0
  const caller = parseYaml(files[f]).jobs.report;
  const called = parseYaml(files['hands-report.yml']);
  const need = [called.permissions || {}, ...Object.values(called.jobs).map((j) => j.permissions || {})];
  const rank = { none: 0, read: 1, write: 2 };
  const short = need.flatMap((p) => Object.entries(p)).filter(([k, v]) => (rank[caller.permissions?.[k]] ?? 0) < rank[v]).map(([k, v]) => `${k}: ${v}`);
  ok(!short.length, `${f}: the report job grants all hands-report declares${short.length ? ` (missing ${short.join(', ')})` : ''}`);
}
// no project code runs where the key is: the update job runs only the pinned kit's tool
ok(!/node \.harness\/tools\//.test(files['hands-update.yml']) && files['hands-update.yml'].includes('node "$tool" update --root .'), 'hands-update runs the pinned kit, never the project\'s own copy');

// cost (O13, K008): the settings workflow runs at most daily on its own, and only drifted repos get a job
const hs = parseYaml(files['hands-settings.yml']);
// K062: each apply records its repository's result (anything but success is a failure, a paused one none), the report
// gets the drift check's own result, and a check that finds a repository matching closes its apply alert
{
  const rec = hs.jobs.apply.steps.find((x) => x.name === "Record this repository's result");
  ok(rec && rec.if === 'always()' && /STATUS=failure/.test(rec.run) && /paused \(HANDS_PAUSED\)/.test(rec.run) && /result\.txt/.test(hs.jobs.apply.steps.find((x) => /upload-artifact/.test(x.uses || ''))?.with?.path || ''),
    'hands-settings: every apply records its result for the report (K062)');
  ok(hs.jobs.report.with?.whole === '${{ needs.discover.result }}', 'hands-settings: the report gets the drift check\'s own result as whole (K062)');
  const res = hs.jobs.discover.steps.find((x) => /hands\/hands-settings\/\$repo/.test(x.run || ''));
  ok(res && hs.jobs.discover.steps.find((x) => x.id === 'find').env.HANDS_MATCHED_FILE && /<\/dev\/null/.test(res.run), 'hands-settings: a repository found matching its file has its apply alert closed (K062)');
}
ok(hs.on.schedule.every((c) => /^\d+ \d+ \* \* [*\d]+$/.test(c.cron)), `hands-settings runs at most once a day on its schedule (${hs.on.schedule.map((c) => c.cron).join(', ')})`);
ok(/hands\.mjs drift/.test(files['hands-settings.yml']) && /needs\.discover\.outputs\.repos != '\[\]'/.test(hs.jobs.apply.if) && /needs\.apply\.result == 'success'/.test(hs.jobs.report.if), 'apply runs only for drifted repositories, and the report only when something was applied or failed');

// the find step's own shell, as GitHub runs it (bash -e): a failed check still hands on the list
{
  const step = hs.jobs.discover.steps.find((x) => x.id === 'find');
  const dir = mkdtempSync(join(tmpdir(), 'hands-find-'));
  mkdirSync(join(dir, 'kit/.harness/tools'), { recursive: true });
  writeFileSync(join(dir, 'kit/.harness/tools/hands.mjs'), 'console.log(JSON.stringify(["o/drift"])); process.exit(1);\n');
  writeFileSync(join(dir, 'step.sh'), step.run);
  const out = join(dir, 'out');
  writeFileSync(out, '');
  const r = await new Promise((done) => execFile('bash', ['-e', join(dir, 'step.sh')], { cwd: dir, env: { ...process.env, GITHUB_OUTPUT: out, GITHUB_STEP_SUMMARY: join(dir, 'sum'), ONLY: '' } }, (err) => done(err ? err.code : 0)));
  ok(r === 1 && readFileSync(out, 'utf8').includes('repos=["o/drift"]'), 'under bash -e a failed drift check still outputs the drifted repositories, then fails the job');
  rmSync(dir, { recursive: true, force: true });
}
ok(/!cancelled\(\)/.test(hs.jobs.apply.if) && !/always\(\)/.test(hs.jobs.apply.if), 'a cancelled run starts no apply');
ok(hs.jobs.discover.steps.find((x) => x.id === 'find').env.HANDS_READ_ONLY, 'the drift check runs read-only');

// the alert standard (O10, K010): every hands alert goes through notify.mjs, and hands-alerts has no schedule (K124)
ok(!Object.values(files).some((t) => /api\.telegram\.org/.test(t)), 'no control workflow calls the Telegram API itself');
ok(/notify\.mjs ops --key "hands\/\$JOB"/.test(files['hands-report.yml']) && !/notify\.mjs problem/.test(files['hands-report.yml']) && /notify\.mjs resolve --key "hands\/\$JOB"/.test(files['hands-report.yml']), 'hands-report records an ops row on failure (never the owner\'s Telegram, K039) and resolves it on success');
{
  const ha = parseYaml(files['hands-alerts.yml']);
  ok(!ha.on.schedule && Object.keys(ha.on).join() === 'workflow_dispatch' && ha.jobs.alerts.if === "github.ref == 'refs/heads/main'" && !/schedule/.test(files['hands-alerts.yml'].replace(/^#.*$/gm, '')), 'hands-alerts runs only when dispatched: no schedule that fires only to be skipped (K124)');
  const hs2 = parseYaml(files['hands-settings.yml']).jobs.discover;
  ok(hs2.steps.filter((x) => /notify\.mjs (tick|digest)/.test(x.run || '')).every((x) => x.if === "always() && github.event_name == 'schedule'" && String(x['continue-on-error']) === 'true'), 'the daily tick and digest ride the drift check, scheduled runs only, and never fail it');
}
// hands-report's write log, as GitHub runs it (bash -e): download-artifact unpacks one artifact straight
// into logs/ and several into a folder each (v5 and later), and the step reads both
{
  ok(parseYaml("a:\n  run: |\n    grep -oE '[0-9]+$' x\n    echo \"$&\"\n").a.run === "grep -oE '[0-9]+$' x\necho \"$&\"\n", 'the YAML reader keeps a block\'s dollar signs as written');
  const step = parseYaml(files['hands-report.yml']).jobs.report.steps.find((x) => x.name === 'Log every write');
  const run = step.run.replace(/\$\{\{ github\.server_url \}\}/g, 'https://github.invalid').replace(/\$\{\{ github\.repository \}\}/g, 'o/hands').replace(/\$\{\{ github\.run_id \}\}/g, '99');
  const logged = async (layout) => {
    const dir = mkdtempSync(join(tmpdir(), 'hands-log-'));
    mkdirSync(join(dir, 'bin'));
    // a stand-in gh: the month's log issue exists as #7; a comment's body is kept
    writeFileSync(join(dir, 'bin/gh'), '#!/usr/bin/env bash\nif [ "$1 $2" = "issue list" ]; then echo 7; elif [ "$1 $2" = "issue comment" ]; then cat > "$OUT"; fi\n', { mode: 0o755 });
    for (const [f, text] of Object.entries(layout)) { mkdirSync(join(dir, f, '..'), { recursive: true }); writeFileSync(join(dir, f), text); }
    writeFileSync(join(dir, 'step.sh'), run);
    const out = join(dir, 'comment');
    const code = await new Promise((done) => execFile('bash', ['-e', join(dir, 'step.sh')], { cwd: dir, env: { ...process.env, PATH: `${join(dir, 'bin')}:${process.env.PATH}`, OUT: out, JOB: 'hands-update', GITHUB_STEP_SUMMARY: join(dir, 'sum') } }, (err) => done(err ? err.code : 0)));
    const body = existsSync(out) ? readFileSync(out, 'utf8') : '';
    rmSync(dir, { recursive: true, force: true });
    return { code, body };
  };
  const one = await logged({ 'logs/log.txt': 'o/a: opened PR #1\no/a: nothing to do\n' });
  ok(one.code === 0 && /o\/a: opened PR #1/.test(one.body) && !/nothing to do/.test(one.body), 'hands-report logs the writes of a run with one log artifact (unpacked straight into logs/)');
  const two = await logged({ 'logs/log-a/log.txt': 'o/a: applied ruleset\n', 'logs/log-b/log.txt': 'o/b: opened PR #2\n' });
  ok(two.code === 0 && /o\/a: applied ruleset/.test(two.body) && /o\/b: opened PR #2/.test(two.body), 'hands-report logs the writes of a run with several log artifacts (a folder each)');
  const none = await logged({});
  ok(none.code === 0 && none.body === '', 'hands-report with no log artifact comments nothing and passes');
}
// every action in the control workflows is pinned by full commit, one commit per action across the files
{
  const uses = Object.values(files).flatMap((t) => [...t.matchAll(/uses: ([\w.-]+\/[\w./-]+)@(\S+)/g)].map((m) => [m[1], m[2]]));
  const pins = new Map();
  for (const [a, sha] of uses) pins.set(a, (pins.get(a) || new Set()).add(sha));
  ok(uses.length > 0 && uses.every(([, sha]) => /^[0-9a-f]{40}$/.test(sha)) && [...pins.values()].every((s) => s.size === 1), 'every control workflow action is pinned by full commit, the same commit in every file');
  // v2 of the token action removed the underscore inputs; v3 still takes app-id
  ok(!Object.values(files).some((t) => /^\s+(app_id|private_key|skip_token_revoke):/m.test(t)), 'no control workflow passes an input the App token action removed');
}
// the emergency stop
ok(paused('o/r', 'x/y, o/r') && paused('O/R', '*') && !paused('o/r', 'o/rr x/y') && !paused('o/r', ''), 'HANDS_PAUSED names repositories (or *) exactly');

// drift and apply end to end, against a stand-in GitHub API (K008: unchanged repos cost no job)
const world = () => ({
  'o/same': { file: desired, repository: { ...matching.repository }, rulesets: [liveRuleset(false)], labels: [...matching.labels] },
  'o/drift': { file: desired, repository: { ...matching.repository }, rulesets: [liveRuleset(false)], labels: [] },
  'o/none': { file: null, repository: {}, rulesets: [], labels: [] },
});
const serve = (state, { sticky = true } = {}) => new Promise((done) => {
  const srv = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const u = new URL(req.url, 'http://x');
      const send = (code, data) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
      if (u.pathname === '/installation/repositories') return send(200, { repositories: Object.keys(state).map((full_name) => ({ full_name, archived: false })) });
      const m = u.pathname.match(/^\/repos\/([^/]+\/[^/]+)(.*)$/);
      const r = m && state[m[1]];
      if (!r) return send(404, {});
      const rest = m[2];
      if (rest === '') return send(200, r.repository);
      if (rest === '/contents/.github/harness-settings.json') return r.file ? send(200, { content: Buffer.from(JSON.stringify(r.file)).toString('base64') }) : send(404, {});
      if (rest.startsWith('/contents/')) return send(404, {});
      if (rest === '/rulesets') return send(200, r.rulesets.map(({ id, name, target, source_type }) => ({ id, name, target, source_type })));
      if (rest.startsWith('/rulesets/')) return send(200, r.rulesets.find((x) => String(x.id) === rest.split('/')[2]));
      if (rest === '/interaction-limits' && req.method === 'GET') return r.private ? send(405, { message: 'Interaction limits cannot be set on private repositories' }) : send(200, r.interaction || {});
      if (rest === '/labels' && req.method === 'GET') return send(200, u.searchParams.get('page') === '1' ? r.labels : []);
      if (rest === '/labels' && req.method === 'POST') { const l = JSON.parse(body); if (sticky) r.labels.push(l); return send(201, l); }
      const env = rest.match(/^\/environments\/([^/]+)(\/deployment-branch-policies)?(?:\/(\d+))?$/);
      if (env) {
        r.envs ??= {};
        const name = decodeURIComponent(env[1]);
        const e = r.envs[name];
        if (!env[2] && req.method === 'GET') return e ? send(200, { name, can_admins_bypass: e.bypass ?? true, deployment_branch_policy: e.policy, protection_rules: e.rules ?? [] }) : send(404, {});
        if (!env[2] && req.method === 'PUT') {
          // GitHub's PUT replaces: what the body leaves out is gone
          const b = JSON.parse(body);
          const rules = [];
          if (b.wait_timer) rules.push({ type: 'wait_timer', wait_timer: b.wait_timer });
          if (b.reviewers?.length) rules.push({ type: 'required_reviewers', prevent_self_review: !!b.prevent_self_review, reviewers: b.reviewers.map((x) => ({ type: x.type, reviewer: { id: x.id } })) });
          r.envs[name] = { policy: b.deployment_branch_policy ?? null, rules, bypass: b.can_admins_bypass ?? true, branches: e?.branches ?? [] };
          return send(200, {});
        }
        if (!e) return send(404, {});
        if (req.method === 'GET') return send(200, { total_count: e.branches.length, branch_policies: u.searchParams.get('page') === '1' ? e.branches : [] });
        if (req.method === 'POST') { const b = JSON.parse(body); e.branches.push({ id: e.branches.length + 10, ...b }); return send(200, {}); }
        if (req.method === 'DELETE') { e.branches = e.branches.filter((b) => String(b.id) !== env[3]); res.writeHead(204); return res.end(); }
      }
      return send(404, {});
    });
  });
  srv.listen(0, '127.0.0.1', () => done(srv));
});
const run = (srv, args, env = {}) => new Promise((done) => {
  execFile(process.execPath, [join(new URL('..', import.meta.url).pathname, '.harness/tools/hands.mjs'), ...args], { env: { ...process.env, GITHUB_API_URL: `http://127.0.0.1:${srv.address().port}`, GH_TOKEN: 't', GITHUB_STEP_SUMMARY: '', GITHUB_REPOSITORY: '', HANDS_PAUSED: '', ...env } }, (err, stdout, stderr) => done({ code: err ? err.code : 0, stdout, stderr }));
});
{
  // export: a private repository answers 405 for interaction limits (it has none): the field is left out, not a failure
  const state = { ...world(), 'o/private': { private: true, file: null, repository: { ...matching.repository }, rulesets: [liveRuleset(false)], labels: [...matching.labels] },
    'o/limited': { file: null, repository: { ...matching.repository }, rulesets: [], labels: [], interaction: { limit: 'existing_users', origin: 'repository', expires_at: '2027-01-01T00:00:00Z' } } };
  const srv = await serve(state);
  const ex = await run(srv, ['export', '--repo', 'o/private']);
  let exported = null; try { exported = JSON.parse(ex.stdout); } catch { /* fails below */ }
  ok(ex.code === 0 && exported && !('interaction_limits' in exported) && exported.rulesets.length === 1 && exported.labels.length === matching.labels.length && /o\/private: interaction limits cannot be read here \(405/.test(ex.stderr),
    `export of a private repository leaves interaction limits out and says so, and exports the rest (exit ${ex.code})`);
  const lim = await run(srv, ['export', '--repo', 'o/limited']);
  ok(lim.code === 0 && JSON.parse(lim.stdout).interaction_limits?.limit === 'existing_users', 'export still writes an interaction limit a repository has');
  state['o/private'].file = { ...desired, interaction_limits: { limit: 'existing_users', expiry: 'six_months' } };
  const pl = await run(srv, ['plan', '--repo', 'o/private']);
  ok(pl.code !== 0 && /interaction-limits answered 405/.test(pl.stderr), 'a plan whose file names interaction limits on such a repository still fails: it could not apply them');
  srv.close();
}
{
  const state = world();
  const srv = await serve(state);
  const d = await run(srv, ['drift']);
  ok(d.code === 0 && JSON.stringify(JSON.parse(d.stdout)) === '["o/drift"]', `drift lists only the repository that differs (${d.stdout.trim()})`);
  ok(/o\/same: matches/.test(d.stderr) && /o\/drift: drift: label "blocker": create/.test(d.stderr), 'drift says why, per repository');
  ok(JSON.parse((await run(srv, ['drift', '--only', 'o/same'])).stdout).length === 0, 'drift --only checks one repository (the dispatch after a merge)');
  const odd = await run(srv, ['drift', '--only', 'O/Drift']);
  ok(JSON.stringify(JSON.parse(odd.stdout)) === '["o/drift"]', 'drift --only matches the repository name without regard to case');
  const missing = await run(srv, ['drift', '--only', 'o/none']);
  ok(missing.code === 1 && /not enrolled/.test(missing.stderr), 'a dispatch for a repository that is not enrolled fails, never passes silently');
  const ro = await run(srv, ['apply', '--repo', 'o/drift'], { HANDS_READ_ONLY: '1' });
  ok(ro.code === 1 && /refused POST/.test(ro.stderr) && state['o/drift'].labels.length === 0, 'with HANDS_READ_ONLY the tool refuses every write');
  const mf = join(mkdtempSync(join(tmpdir(), 'matched-')), 'matched.txt');
  const dm = await run(srv, ['drift'], { HANDS_MATCHED_FILE: mf });
  ok(dm.code === 0 && readFileSync(mf, 'utf8') === 'o/same\n', `drift with HANDS_MATCHED_FILE lists the repositories that match their file, not one that differs (K062; ${JSON.stringify(readFileSync(mf, 'utf8'))})`);
  await run(srv, ['drift'], { HANDS_MATCHED_FILE: mf, HANDS_PAUSED: 'o/same' });
  ok(readFileSync(mf, 'utf8') === '', 'a paused repository is not listed as matching: its alert stays open (K062)');
  const p = await run(srv, ['drift'], { HANDS_PAUSED: 'o/drift' });
  ok(JSON.parse(p.stdout).length === 0 && /o\/drift: paused/.test(p.stderr), 'a paused repository is left alone by drift');
  const pa = await run(srv, ['apply', '--repo', 'o/drift'], { HANDS_PAUSED: '*' });
  ok(pa.code === 0 && /paused/.test(pa.stdout) && state['o/drift'].labels.length === 0, 'apply refuses a paused repository and writes nothing');
  const a = await run(srv, ['apply', '--repo', 'o/drift']);
  ok(a.code === 0 && /applied label "blocker": create/.test(a.stdout) && /read back, live settings match the file/.test(a.stdout), 'apply writes, then reads back and confirms the match');
  ok(JSON.parse((await run(srv, ['drift'])).stdout).length === 0, 'after the apply nothing drifts');
  state['o/same'].file = { repository: { allow_auto_merge: true } };
  const bad = await run(srv, ['drift']);
  ok(bad.code === 1 && /o\/same: FAIL .*invalid/.test(bad.stderr), 'an invalid file fails the drift check loudly, and the others are still checked');
  srv.close();
}
{
  // environments end to end (K108): a missing one is created with main only; one open to other branches is narrowed
  const state = world();
  const envFile = { ...desired, environments: [{ name: 'main-secrets', branches: ['main'] }] };
  state['o/same'].file = envFile;
  const srv = await serve(state);
  const pl = await run(srv, ['plan', '--repo', 'o/same']);
  ok(pl.code === 0 && /would apply environment "main-secrets": create/.test(pl.stdout) && !state['o/same'].envs?.['main-secrets'], 'plan names the missing environment and writes nothing');
  const a = await run(srv, ['apply', '--repo', 'o/same']);
  const e = state['o/same'].envs['main-secrets'];
  ok(a.code === 0 && /read back, live settings match the file/.test(a.stdout) && e.policy.custom_branch_policies === true && e.policy.protected_branches === false
    && e.branches.map((b) => `${b.type}:${b.name}`).join() === 'branch:main', `apply creates it with branch main only and reads it back (exit ${a.code} ${a.stderr.trim()})`);
  e.branches.push({ id: 99, name: 'claude/*', type: 'branch' });
  const d = await run(srv, ['drift', '--only', 'o/same']);
  ok(JSON.parse(d.stdout).length === 1 && /remove branch policy claude\/\* \(not in the file\)/.test(d.stderr), 'a branch policy added by hand is drift');
  const a2 = await run(srv, ['apply', '--repo', 'o/same']);
  ok(a2.code === 0 && e.branches.map((b) => b.name).join() === 'main', 'apply removes it again');
  const ee = state['o/same'].envs['main-secrets'];
  ee.policy = null; ee.bypass = false; ee.rules = [{ type: 'wait_timer', wait_timer: 7 }, { type: 'required_reviewers', prevent_self_review: false, reviewers: [{ type: 'Team', reviewer: { id: 8 } }] }];
  const a3 = await run(srv, ['apply', '--repo', 'o/same']);
  const after = state['o/same'].envs['main-secrets'];
  ok(a3.code === 0 && after.policy.custom_branch_policies === true && after.rules.find((x) => x.type === 'wait_timer')?.wait_timer === 7
    && after.rules.find((x) => x.type === 'required_reviewers')?.reviewers[0].reviewer.id === 8 && after.bypass === false, 'apply narrows an environment opened by hand and keeps its reviewers, wait timer and admin bypass off');
  srv.close();
}
{
  const state = world();
  const srv = await serve(state, { sticky: false });
  const a = await run(srv, ['apply', '--repo', 'o/drift']);
  ok(a.code === 1 && /read back after apply still differs/.test(a.stderr), 'a write GitHub did not keep fails the apply (read-back compare)');
  srv.close();
}

// kit update PR body lines (profile kit_updates.pr_body_lines): read by hands-update itself, never by
// the pinned kit's tool; verbatim at column 1, or dropped; an open PR without them gets its body edited
{
  const kitRoot = new URL('..', import.meta.url).pathname;
  const schema = JSON.parse(readFileSync(join(kitRoot, '.harness/profile.schema.json'), 'utf8'));
  const item = schema.properties.kit_updates.properties.pr_body_lines.items;
  const wfText = readFileSync(join(kitRoot, '.harness/templates/hands/hands-update.yml'), 'utf8');
  const lines = wfText.split('\n');
  const marked = (name, end) => {
    const from = lines.findIndex((l) => l.includes(`# --- ${name} (test-hands runs this block) ---`));
    const to = lines.findIndex((l) => l.includes(`# --- end ${end} ---`));
    if (from < 0 || to < from) throw new Error(`hands-update.yml has no ${name} block`);
    const indent = lines[from].match(/^ */)[0].length;
    return lines.slice(from, to + 1).map((l) => l.slice(indent)).join('\n');
  };
  const block = marked('PR body', 'PR body'), helpers = marked('helpers', 'helpers');
  const line = block.match(/const LINE = \/(.+)\/;/)[1];
  ok(line === item.pattern && item.maxLength === 200 && !/hands\.mjs|\$tool/.test(block), 'the workflow reads the lines itself (no pinned-kit tool), with the schema\'s pattern and 200-character cap');
  const example = JSON.parse(readFileSync(join(kitRoot, 'examples/profile.example.json'), 'utf8'));
  const good = 'Tier-3: authorized by card #12 (standing, kit updates)';
  const evil = ['<img src=x onerror=alert(1)>', 'x\nInjected: yes', '**bold**', ' leading space', 'a'.repeat(201), 'Approve [here](http://x)',
    'Closes #4', 'fixes: #5', 'Resolved o/r#6', 'fix #7 (standing)', 'Closes https://github.com/o/r/issues/8'];
  ok(validateSchema(schema, { ...example, kit_updates: { pr_body_lines: [good] } }).length === 0 && validateSchema(schema, { ...example, kit_updates: { pr_body_lines: [evil[0]] } }).length === 1
    && validateSchema(schema, { ...example, kit_updates: { pr_body_lines: [evil[4]] } }).length === 1, 'the profile schema accepts the valid line and refuses a bad or over-long one');
  // run the block with a stand-in gh that records what it is asked
  const proj = mkdtempSync(join(tmpdir(), 'hands-lines-'));
  mkdirSync(join(proj, '.harness')); mkdirSync(join(proj, 'bin'));
  writeFileSync(join(proj, 'bin/gh'), '#!/bin/sh\necho "$*" >> "$GH_LOG"\ncase "$1 $2" in\n  "pr list") printf "%s" "$FAKE_OPEN" ;;\n  "pr view") printf "%s" "$FAKE_BODY" ;;\nesac\n', { mode: 0o755 });
  const runBlock = (profile, env = {}) => {
    writeFileSync(join(proj, '.harness/profile.json'), JSON.stringify(profile));
    writeFileSync(join(proj, 'gh.log'), '');
    const script = ['set -euo pipefail', 'log() { echo "hands: $*"; }', 'current=0.7.0 target=0.8.0 verb=update branch=harness/kit-0.8.0', helpers, block, 'printf "BODY<<%s>>" "$body"'].join('\n');
    const out = spawnSync('bash', ['-c', script], { cwd: proj, encoding: 'utf8', env: { ...process.env, PATH: `${join(proj, 'bin')}:${process.env.PATH}`, GH_LOG: join(proj, 'gh.log'), REPO: 'o/r', SLUG: 'hands-app', FAKE_OPEN: '', FAKE_BODY: '', GITHUB_STEP_SUMMARY: '', ...env } });
    return { ...out, gh: readFileSync(join(proj, 'gh.log'), 'utf8') };
  };
  const withLines = { ...example, kit_updates: { pr_body_lines: [good, ...evil.slice(0, 6), 'Kit-update: standing (K011)'] } };
  let out = runBlock(withLines);
  const body = (out.stdout.match(/BODY<<([\s\S]*)>>/) || [])[1] || '';
  const bodyLines = body.split('\n');
  ok(out.status === 0 && bodyLines.includes(good) && bodyLines.includes('Kit-update: standing (K011)') && bodyLines[0].startsWith('Kit 0.7.0 → 0.8.0'), 'a new PR body carries each valid line verbatim at column 1, after the kit text');
  const out2 = runBlock({ ...example, kit_updates: { pr_body_lines: [good, ...evil.slice(6)] } });
  const dropped = (out.stderr + out2.stderr).match(/warning: dropped/g) || [];
  ok(!/<img|Injected|bold|here\]/.test(body) && !/Closes|fixes|Resolved|fix #7|issues\/8/.test(out2.stdout) && out2.stdout.includes(good) && dropped.length === evil.length, `markdown, HTML, newlines, a leading space, an over-long line and closing keywords are dropped, each with a warning (${dropped.length})`);
  out = runBlock(withLines, { FAKE_OPEN: '41', FAKE_BODY: 'Kit 0.7.0 → 0.8.0 (update), opened by hands-update.' });
  ok(out.status === 0 && /^pr edit 41 --repo o\/r --body Kit 0\.7\.0[\s\S]*\nTier-3: authorized by card #12/m.test(out.gh) && /already open \(#41\); its body now carries/.test(out.stdout) && !out.stdout.includes('BODY<<'),
    'a PR opened earlier without the lines gets its body edited (the guard re-runs on edited), and the run stops there');
  const current = body;
  out = runBlock(withLines, { FAKE_OPEN: '41', FAKE_BODY: current });
  ok(out.status === 0 && !/pr edit/.test(out.gh) && /already open \(#41\)$/m.test(out.stdout), 'an open PR whose body already matches is left alone');
  out = runBlock(example, { FAKE_OPEN: '41', FAKE_BODY: 'anything' });
  ok(out.status === 0 && !/pr edit/.test(out.gh) && out.stderr === '', 'no kit_updates: no lines, no warnings, and an open PR is not edited');
  out = runBlock({ kit_updates: { pr_body_lines: 'Closes #1' } });
  const many = runBlock({ ...example, kit_updates: { pr_body_lines: Array.from({ length: 12 }, (_, i) => `Line ${i}`) } });
  ok(many.status === 0 && /only the first 10/.test(many.stderr) && many.stdout.includes('Line 9') && !many.stdout.includes('Line 10'), 'at most 10 lines are read, with a warning');
  ok(out.status === 0 && /not a list/.test(out.stderr) && !/Closes/.test(out.stdout), 'a malformed field is a warning, never a failed update');
  rmSync(proj, { recursive: true, force: true });
}

// an older kit PR left open never merges and hides the new one (website, kit 0.10.0, Oct 2026): opening a
// new kit PR closes every other open kit PR of the App's in that repository, and only those
{
  const kitRoot = new URL('..', import.meta.url).pathname;
  const lines = readFileSync(join(kitRoot, '.harness/templates/hands/hands-update.yml'), 'utf8').split('\n');
  const from = lines.findIndex((l) => l.includes('# --- helpers (test-hands runs this block) ---'));
  const to = lines.findIndex((l) => l.includes('# --- end helpers ---'));
  if (from < 0 || to < from) throw new Error('hands-update.yml has no helpers block');
  const indent = lines[from].match(/^ */)[0].length;
  const block = lines.slice(from, to + 1).map((l) => l.slice(indent)).join('\n');
  const proj = mkdtempSync(join(tmpdir(), 'hands-superseded-'));
  mkdirSync(join(proj, 'bin'));
  // the stand-in gh answers the list as gh would after --jq: one "number branch" line per open PR
  writeFileSync(join(proj, 'bin/gh'), '#!/bin/sh\necho "$*" >> "$GH_LOG"\ncase "$1 $2" in\n  "pr list") printf "%b" "$FAKE_LIST" ;;\n  "pr close") [ -z "$FAKE_CLOSE_FAIL" ] || exit 1 ;;\n  "pr merge") [ -z "$FAKE_MERGE_FAIL" ] || { echo "GraphQL: Auto merge is not allowed for this repository" >&2; exit 1; } ;;\nesac\n', { mode: 0o755 });
  const run = (list, env = {}, call = 'supersede 380') => {
    writeFileSync(join(proj, 'gh.log'), '');
    const script = ['set -euo pipefail', 'log() { echo "hands: $*"; }', 'target=0.14.1 branch=harness/kit-0.14.1', block, call].join('\n');
    const out = spawnSync('bash', ['-c', script], { cwd: proj, encoding: 'utf8', env: { ...process.env, PATH: `${join(proj, 'bin')}:${process.env.PATH}`, GH_LOG: join(proj, 'gh.log'), REPO: 'o/r', SLUG: 'hands-app', FAKE_LIST: list, ...env } });
    return { ...out, gh: readFileSync(join(proj, 'gh.log'), 'utf8') };
  };
  let r = run('374 harness/kit-0.10.0\n380 harness/kit-0.14.1\n381 harness/settings-mirror\n382 harness/kit-0.9.x\n');
  const closed = r.gh.split('\n').filter((l) => l.startsWith('pr close'));
  ok(r.status === 0 && /^pr list --repo o\/r --state open --author app\/hands-app /m.test(r.gh) && closed.length === 1
    && closed[0] === 'pr close 374 --repo o/r --delete-branch --comment Superseded by #380 (kit 0.14.1); closed by hands-update.' && /closed #374 \(0\.10\.0\): superseded by #380/.test(r.stdout),
    'opening the 0.14.1 PR closes the App\'s open 0.10.0 kit PR with a comment naming the new one and deletes its branch; the new PR, other harness/ branches and malformed names are left open');
  r = run('');
  ok(r.status === 0 && !/pr close/.test(r.gh), 'no other kit PR open: nothing is closed');
  r = run('374 harness/kit-0.10.0\n', { FAKE_CLOSE_FAIL: '1' });
  ok(r.status !== 0, 'a close GitHub refused fails the step (one problem under the alert standard), never a silent pass');
  // a repository with auto-merge off (the website, 5-8 Oct 2026): the PR stays open, old ones still close,
  // and the failure names the setting instead of a bare GraphQL error
  r = run('374 harness/kit-0.10.0\n', { FAKE_MERGE_FAIL: '1' }, 'supersede 380; automerge 380');
  ok(r.status !== 0 && /pr close 374/.test(r.gh) && /^pr merge 380 --repo o\/r --auto --squash$/m.test(r.gh) && /FAIL: GitHub refused auto-merge on #380: turn on allow_auto_merge in o\/r's \.github\/harness-settings\.json/.test(r.stdout),
    'auto-merge refused: the superseded PR is still closed first, and the step fails naming allow_auto_merge');
  r = run('', {}, 'automerge 380');
  ok(r.status === 0 && /^pr merge 380 --repo o\/r --auto --squash$/m.test(r.gh) && /auto-merge is on for #380/.test(r.stdout), 'auto-merge allowed: it is turned on and the step goes on');
  // the project chose auto-merge off in its own settings file (the website, 8 Oct 2026, K023): a pass that
  // says its thread merges the PR, never a weekly failure waiting on the owner; any other refusal still fails
  mkdirSync(join(proj, '.github'));
  writeFileSync(join(proj, '.github/harness-settings.json'), JSON.stringify({ repository: { allow_auto_merge: false } }));
  r = run('374 harness/kit-0.10.0\n', { FAKE_MERGE_FAIL: '1' }, 'supersede 380; automerge 380');
  ok(r.status === 0 && /pr close 374/.test(r.gh) && /auto-merge is off by o\/r's own settings \(allow_auto_merge false\): #380 waits for its thread/.test(r.stdout) && !/FAIL/.test(r.stdout),
    'auto-merge off by the project\'s own settings: the step passes and says the thread merges the PR');
  writeFileSync(join(proj, '.github/harness-settings.json'), JSON.stringify({ repository: { allow_auto_merge: true } }));
  r = run('', { FAKE_MERGE_FAIL: '1' }, 'automerge 380');
  ok(r.status !== 0 && /FAIL: GitHub refused auto-merge on #380/.test(r.stdout), 'auto-merge declared on but refused: still one failure naming the setting');
  writeFileSync(join(proj, '.github/harness-settings.json'), '{ not json');
  r = run('', { FAKE_MERGE_FAIL: '1' }, 'automerge 380');
  ok(r.status !== 0 && /FAIL: GitHub refused auto-merge on #380/.test(r.stdout), 'an unreadable settings file is no opt-out: the refusal fails');
  rmSync(join(proj, '.github'), { recursive: true, force: true });
  const hu = readFileSync(join(kitRoot, '.harness/templates/hands/hands-update.yml'), 'utf8');
  const openPath = hu.slice(hu.indexOf('if [ -n "$open" ]; then'), hu.indexOf('# --- end PR body ---'));
  const newPath = hu.slice(hu.indexOf('url="$(gh pr create'), hu.indexOf('- name: Keep the PR current'));
  ok(/echo "pr=\$open"[\s\S]*supersede "\$open"[\s\S]*automerge "\$open"/.test(openPath) && /echo "pr=\$\{url##\*\/\}"[\s\S]*supersede "\$\{url##\*\/\}"[\s\S]*automerge "\$\{url##\*\/\}"/.test(newPath),
    'both paths (a PR found open, or opened now) record the PR first, then close superseded ones, then turn auto-merge on');
  rmSync(proj, { recursive: true, force: true });
  const hk = parseYaml(readFileSync(join(kitRoot, '.harness/templates/hands/hands-keep.yml'), 'utf8'));
  ok(hk.concurrency.group === 'hands-keep' && String(hk.concurrency['cancel-in-progress']) === 'true',
    'hands-keep: the newest run replaces an older one, so one run stuck before it starts never holds every later run back');
}

// keeping kit update PRs current (K012): behind ones are brought up to date through the App
{
  const now = Date.parse('2026-10-05T18:00:00Z');
  const pr = (over = {}) => ({ number: 5, draft: false, created_at: '2026-10-05T12:00:00Z', user: { login: 'hands[bot]', type: 'Bot' },
    head: { ref: 'harness/kit-0.11.0', sha: 'abc', repo: { full_name: 'o/r' } }, base: { ref: 'main', repo: { full_name: 'o/r' } }, mergeable_state: 'behind', ...over });
  const o = { now, hours: 72, bot: 'hands[bot]' };
  ok(keepAction(pr(), o) === 'update' && keepAction(pr({ mergeable_state: 'blocked' }), o) === 'current' && keepAction(pr({ mergeable_state: 'clean' }), o) === 'current', 'a behind kit update PR is updated; a current one is only watched');
  ok(keepAction(pr({ mergeable_state: 'unknown' }), o) === 'wait' && keepAction(pr({ mergeable_state: null }), o) === 'wait' && keepAction(pr({ mergeable_state: 'dirty' }), o) === 'conflicted' && keepAction(pr({ draft: true }), o) === 'draft', 'an unknown state waits; a conflicted or draft PR is watched, never updated');
  ok(keepAction(pr({ head: { ref: 'feature/x', sha: 'a', repo: { full_name: 'o/r' } } }), o) === 'not a kit update' && keepAction(pr({ head: { ref: 'harness/kit-0.11.0', sha: 'a', repo: { full_name: 'fork/r' } } }), o) === 'not a kit update'
    && keepAction(pr({ head: { ref: 'harness/kit-0.11.0', sha: 'a', repo: null } }), o) === 'not a kit update', 'another branch, a fork\'s branch or a deleted fork is not a kit update');
  ok(keepAction(pr({ user: { login: 'someone', type: 'User' } }), o) === "not the App's" && keepAction(pr({ user: { login: 'other[bot]', type: 'Bot' } }), o) === "not the App's" && keepAction(pr({ user: { login: 'x[bot]', type: 'Bot' } }), { now }) === 'update', 'only the App\'s own PRs (any bot when the App\'s slug is unknown)');
  ok(keepAction(pr({ created_at: '2026-10-02T17:00:00Z' }), o) === 'old' && !watched('old') && watched('conflicted') && keepAction(pr({ created_at: '2026-10-02T19:00:00Z' }), o) === 'update', 'a PR open longer than HANDS_KEEP_HOURS is left to the stale-work check');
  let bad = '';
  try { keepHours({ HANDS_KEEP_HOURS: 'soon' }); } catch (e) { bad = e.message; }
  // K075: a ready kit PR that nothing merges asks its coordinator, once
  ok(mergeWaits(pr({ mergeable_state: 'clean' })) && mergeWaits(pr({ mergeable_state: 'unstable' })) && !mergeWaits(pr({ mergeable_state: 'clean', auto_merge: { merge_method: 'squash' } }))
    && !mergeWaits(pr({ mergeable_state: 'blocked' })) && !mergeWaits(pr({ mergeable_state: 'behind' })) && !mergeWaits(pr({ mergeable_state: 'clean', draft: true })),
    'a kit PR waits for a merge only when every required check passes (clean or unstable) and auto-merge is not on; blocked, behind or draft never');
  const mr = mergeRequest('o/r', pr({ number: 902, mergeable_state: 'unstable', title: 'chore(harness): update kit 0.60.0 to 0.62.1', html_url: 'https://github.com/o/r/pull/902' }));
  const mf = inboxParse(inboxBody(mr));
  ok(mf.id === 'kit-update/merge-pr-902' && mergeRequestId({ number: 902 }) === mf.id && mf.Source === 'https://github.com/o/r/pull/902' && /not required failed; it does not block the merge/.test(mf.Outcome) && /K075/.test(mf['Covered by']) && mf.State === 'queued',
    'the merge request is a valid inbox request: one stable ID per PR, the PR as its source, the failed optional check named as harmless, K075 as its cover');
  // K098: an opted-in repository's auto-merge PRs, one at a time
  const am = (over = {}) => pr({ number: 20, auto_merge: { merge_method: 'squash' }, user: { login: 'obidex', type: 'User' }, head: { ref: 'claude/x', sha: 'h', repo: { full_name: 'o/r' } }, ...over });
  ok(autoCandidate(am()) && !autoCandidate(am({ auto_merge: null })) && !autoCandidate(am({ draft: true })) && !autoCandidate(am({ head: { ref: 'claude/x', sha: 'h', repo: { full_name: 'fork/r' } } }))
    && !autoCandidate(am({ head: { ref: 'claude/x', sha: 'h', repo: null } })) && !autoCandidate(am({ head: { ref: 'harness/kit-0.11.0', sha: 'h', repo: { full_name: 'o/r' } } })),
    'an auto-merge candidate is an open same-repository PR with auto-merge on: never without it, a draft, a fork\'s, or a kit update PR (kept by K012)');
  ok(!autoCandidate(am({ head: { ref: 'dependabot/npm_and_yarn/x', sha: 'h', repo: { full_name: 'o/r' } } })) && !autoCandidate(am({ user: { login: 'dependabot[bot]', type: 'Bot' } })),
    'a Dependabot PR is never a candidate: its branch is never updated by anyone else');
  ok(keepsAutoMerge('{"keep":{"auto_merge":true}}') && !keepsAutoMerge('{"keep":{"auto_merge":false}}') && !keepsAutoMerge('{}') && !keepsAutoMerge('not json') && !keepsAutoMerge('{"keep":{"auto_merge":"yes"}}'),
    'only keep.auto_merge true opts a repository in; an unreadable file opts nothing in');
  const cr = (name, status, conclusion, id = 1) => ({ name, status, conclusion, id });
  ok(checksState([cr('ci-ok', 'completed', 'success')], [], ['ci-ok']) === 'green' && checksState([cr('ci-ok', 'in_progress', null)], [], ['ci-ok']) === 'pending'
    && checksState([], [], ['ci-ok']) === 'pending' && checksState([cr('ci-ok', 'completed', 'failure')], [], ['ci-ok']) === 'red'
    && checksState([cr('ci-ok', 'completed', 'failure', 1), cr('ci-ok', 'completed', 'success', 2)], [], ['ci-ok']) === 'green'
    && checksState([cr('ci-ok', 'completed', 'success'), cr('lint', 'completed', 'failure')], [], ['ci-ok']) === 'green'
    && checksState([], [{ context: 'ext', state: 'failure' }], ['ext']) === 'red' && checksState([], [{ context: 'ext', state: 'pending' }], []) === 'pending'
    && checksState([cr('a', 'completed', 'skipped'), cr('b', 'completed', 'success')], [], []) === 'green',
    'checks: a required check not yet reported is pending; the newest run of a name counts; a failed check that is not required does not; with none required every check counts');
  const it = (n, state, behind, checks) => ({ pr: am({ number: n, mergeable_state: state }), behind, checks });
  ok(autoPick([it(1, 'behind', 3, 'green'), it(2, 'behind', 1, 'green')]).pr.number === 1 && autoPick([it(1, 'behind', 3, 'green')]).action === 'update',
    'the oldest behind PR is updated first, and only one');
  ok(autoPick([it(1, 'behind', 3, 'green'), it(2, 'blocked', 0, 'pending')]).action === 'wait' && autoPick([it(1, 'behind', 3, 'green'), it(2, 'clean', 0, 'green')]).action === 'wait',
    'while one is up to date with its checks running, or about to merge, the others wait');
  ok(autoPick([it(1, 'blocked', 0, 'green'), it(2, 'behind', 2, 'green')]).pr.number === 2, 'an up-to-date PR that something else holds (a review) does not block the queue');
  ok(autoPick([it(1, 'dirty', 3, 'green'), it(2, 'behind', 2, 'red'), it(3, 'blocked', 0, 'red'), it(4, 'behind', 1, 'pending')]).pr.number === 4 && autoPick([it(1, 'dirty', 3, 'green'), it(2, 'behind', 2, 'red')]).action === 'none',
    'a conflicted PR or one whose required checks failed is skipped, never updated, and never blocks the others');
  ok(autoPick([it(1, 'unstable', 3, 'green'), it(2, 'blocked', 1, 'pending'), it(3, 'clean', 2, 'green')]).action === 'none' && autoPick([{ ...it(1, 'blocked', 2, 'red'), stale: true }]).action === 'update',
    'with no up-to-date rule (GitHub does not say behind) nothing is updated just for lagging, so no check runs again; a stale red one still is (K133)');
  // K109: a red head that was already behind when it failed is stale, not failed (the website's W485 fails ci-ok on a behind branch)
  const fr = (started, id = 1) => ({ ...cr('ci-ok', 'completed', 'failure', id), started_at: started });
  ok(staleRed([fr('2026-12-11T10:05:00Z')], [], ['ci-ok'], ['2026-12-11T10:00:00Z', '2026-12-11T10:30:00Z'])
    && !staleRed([fr('2026-12-11T09:55:00Z')], [], ['ci-ok'], ['2026-12-11T10:00:00Z'])
    && !staleRed([fr('2026-12-11T10:05:00Z')], [], ['ci-ok'], [])
    && !staleRed([{ ...cr('ci-ok', 'completed', 'failure') }], [], ['ci-ok'], ['2026-12-11T10:00:00Z'])
    && !staleRed([{ ...cr('ci-ok', 'completed', 'success'), started_at: '2026-12-11T10:05:00Z' }], [], ['ci-ok'], ['2026-12-11T10:00:00Z'])
    && staleRed([], [{ context: 'ext', state: 'failure', created_at: '2026-12-11T10:05:00Z' }], ['ext'], ['2026-12-11T10:00:00Z'])
    && !staleRed([fr('2026-12-11T10:05:00Z'), { ...cr('lint', 'completed', 'failure', 2), started_at: '2026-12-11T09:00:00Z' }], [], ['ci-ok', 'lint'], ['2026-12-11T10:00:00Z']),
    'stale: every failed required check began after the base gained a commit the head lacks; one that failed on a current head, or with no time to compare, is a real failure');
  ok(autoPick([it(1, 'behind', 3, 'green'), { ...it(2, 'behind', 2, 'red'), stale: true }].reverse()).pr.number === 2 && autoPick([{ ...it(2, 'behind', 2, 'red'), stale: true }]).action === 'update'
    && autoPick([{ ...it(2, 'blocked', 0, 'red'), stale: true }]).action === 'none' && autoPick([{ ...it(2, 'dirty', 2, 'red'), stale: true }]).action === 'none',
    'a stale red PR that is behind is kept like a green one (oldest first); up to date, or conflicted, it is not');
  // kit first (K106): a kit PR updated this run, or one up to date and not red, holds the auto-merge queue
  const kh = (state, checks, updated = false) => kitHold([{ pr: { number: 9, mergeable_state: state }, updated, checks }])?.number === 9;
  ok(kh('behind', undefined, true) && kh('blocked', 'pending') && kh('unknown', 'green') && kh(null, 'green') && kh('clean', 'green') && kh('unstable', 'green') && kh('has_hooks', 'green')
    && !kh('blocked', 'green') && !kh('clean', 'red') && !kh('unknown', 'red') && kitHold([]) === null,
    'kit first: an updated kit PR, one whose checks run or whose state GitHub still works out, or one green and about to merge holds the others; a red one, a green one something else holds (a review), or none holds nothing');
  ok(keepHours({}) === 72 && keepHours({ HANDS_KEEP_HOURS: '' }) === 72 && keepHours({ HANDS_KEEP_HOURS: '24' }) === 24 && /number of hours/.test(bad), 'HANDS_KEEP_HOURS defaults to 72 and must be a number');

  // end to end against a stand-in API: listing, a state GitHub works out on the second read, the update call
  const created = new Date(Date.now() - 3600000).toISOString();
  const repos = {
    'o/proj': { lock: true, pulls: [pr({ number: 7, created_at: created, mergeable_state: 'unknown' }), pr({ number: 8, created_at: created, head: { ref: 'feature/y', sha: 'f', repo: { full_name: 'o/proj' } } })], reads: {} },
    'o/quiet': { lock: true, pulls: [pr({ number: 3, created_at: created, mergeable_state: 'clean', auto_merge: { merge_method: 'squash' }, head: { ref: 'harness/kit-0.11.0', sha: 'q', repo: { full_name: 'o/quiet' } }, base: { ref: 'main', repo: { full_name: 'o/quiet' } } })], reads: {} },
    'o/manual': { lock: true, pulls: [pr({ number: 902, created_at: created, mergeable_state: 'unstable', html_url: 'https://github.com/o/manual/pull/902' })], reads: {}, issues: [], labels: [], notes: [] },
    'o/none': { lock: false, pulls: [], reads: {} },
    'o/control': { lock: false, pulls: [], reads: {} },
  };
  for (const [name, r] of Object.entries(repos)) for (const p of r.pulls) { p.base = { ref: 'main', repo: { full_name: name } }; p.head = { ...p.head, repo: { full_name: name } }; }
  const updates = [];
  const srv = await new Promise((done) => {
    const s = createServer((req, res) => {
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        const u = new URL(req.url, 'http://x');
        const send = (code, data) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
        if (u.pathname === '/installation/repositories') return send(200, { repositories: Object.keys(repos).map((full_name) => ({ full_name, archived: false })) });
        if (u.pathname === '/user') return send(403, { message: 'Resource not accessible by integration' });
        const m = u.pathname.match(/^\/repos\/([^/]+\/[^/]+)(.*)$/);
        const r = m && repos[m[1]];
        if (!r) return send(404, {});
        const rest = m[2];
        if (rest === '/contents/.harness/kit.lock.json') return r.lock ? send(200, { content: '' }) : send(404, {});
        if (rest.startsWith('/contents/')) return send(404, {});
        if (rest === '/pulls') return send(200, u.searchParams.get('page') === '1' ? r.pulls.map(({ mergeable_state, ...x }) => x) : []);
        const one = rest.match(/^\/pulls\/(\d+)$/);
        if (one) {
          const p = r.pulls.find((x) => String(x.number) === one[1]);
          r.reads[one[1]] = (r.reads[one[1]] || 0) + 1;
          // GitHub answers unknown until it has worked the state out
          return send(200, { ...p, mergeable_state: p.mergeable_state === 'unknown' && r.reads[one[1]] > 1 ? 'behind' : p.mergeable_state });
        }
        // the inbox side (K075): its requests, a new one, its STATE issue (wakes by label), the label, the notes
        if (rest === '/issues' && req.method === 'GET' && u.searchParams.get('labels') === 'inbox') return send(200, u.searchParams.get('page') === '1' ? (r.issues || []) : []);
        if (rest === '/issues' && req.method === 'GET' && u.searchParams.get('labels') === 'coordinator-state') return send(200, [{ number: 1, user: { login: 'github-actions[bot]', type: 'Bot' }, body: '<!-- coordinator-state -->', labels: [] }]);
        if (rest === '/issues' && req.method === 'POST') { const b = JSON.parse(body); const i = { number: 60 + r.issues.length, html_url: `https://github.com/${m[1]}/issues/${60 + r.issues.length}`, user: { login: 'hands[bot]', type: 'Bot' }, ...b, labels: b.labels.map((name) => ({ name })) }; r.issues.push(i); return send(201, i); }
        if (/^\/issues\/\d+\/comments$/.test(rest)) { if (req.method === 'POST') r.notes.push(JSON.parse(body).body); return send(req.method === 'POST' ? 201 : 200, req.method === 'POST' ? { id: 1 } : []); }
        if (/^\/issues\/\d+\/labels$/.test(rest) && req.method === 'POST') { r.labels.push(...JSON.parse(body).labels); return send(200, JSON.parse(body).labels.map((name) => ({ name }))); }
        if (/^\/issues\/\d+$/.test(rest)) return send(200, { labels: [] });
        const up = rest.match(/^\/pulls\/(\d+)\/update-branch$/);
        if (up && req.method === 'PUT') { updates.push({ repo: m[1], n: up[1], body: JSON.parse(body) }); return send(202, { message: 'Updating pull request branch.' }); }
        return send(404, {});
      });
    });
    s.listen(0, '127.0.0.1', () => done(s));
  });
  const k = await run(srv, ['keep'], { SLUG: 'hands', HANDS_KEEP_RETRY_MS: '10', GITHUB_REPOSITORY: 'o/control' });
  const res = JSON.parse(k.stdout || '{}');
  ok(k.code === 0 && updates.length === 1 && updates[0].repo === 'o/proj' && updates[0].n === '7' && updates[0].body.expected_head_sha === 'abc', `keep updates the one behind kit PR, pinned to the head it saw (${JSON.stringify(updates)})`);
  ok(res.watched === 3 && res.updated === 1 && /o\/proj: applied update-branch to #7 \(harness\/kit-0\.11\.0\): it was behind main/.test(k.stderr) && /o\/quiet: #3 .* is current; nothing to do/.test(k.stderr) && !/#8/.test(k.stderr),
    'the update is logged as a write (the hands log records it); a current PR with auto-merge on is watched; other PRs are not touched');
  const man = repos['o/manual'];
  ok(res.asked === 1 && man.issues.length === 1 && man.issues[0].labels[0].name === 'inbox' && inboxParse(man.issues[0].body).id === 'kit-update/merge-pr-902' && JSON.stringify(man.labels) === '["wake"]'
    && man.notes.some((b) => b.startsWith('<!-- inbox-woke -->')) && /o\/manual: #902 .* passes its required checks and auto-merge is not on: asked its coordinator to merge it \(https:\/\/github\.com\/o\/manual\/issues\/60; woke it/.test(k.stderr),
    `a ready kit PR that auto-merge does not merge files one inbox request and wakes its coordinator by label, as a write for the log (K075) (${k.stderr.split('\n').filter((l) => /manual/.test(l)).join(' | ')})`);
  const again = await run(srv, ['keep'], { SLUG: 'hands', HANDS_KEEP_RETRY_MS: '10' });
  ok(again.code === 0 && JSON.parse(again.stdout).asked === 0 && man.issues.length === 1 && /o\/manual: #902 .* waits for its coordinator to merge it \(asked on an earlier run\)/.test(again.stderr),
    'the next run asks again never: one request per PR');
  repos['o/proj'].pulls = []; repos['o/quiet'].pulls = []; repos['o/manual'].pulls = [];
  const idle = await run(srv, ['keep'], { SLUG: 'hands' });
  ok(idle.code === 0 && JSON.parse(idle.stdout).watched === 0 && /0 open PR\(s\) watched/.test(idle.stderr), 'with no kit PR open keep watches none (the workflow then turns itself off)');
  repos['o/proj'].pulls = [pr({ number: 9, created_at: created })]; repos['o/proj'].pulls[0].base.repo.full_name = 'o/proj'; repos['o/proj'].pulls[0].head.repo.full_name = 'o/proj';
  srv.removeAllListeners('request');
  srv.on('request', (req, res) => { res.writeHead(req.url.includes('update-branch') ? 422 : 200, { 'content-type': 'application/json' });
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/installation/repositories') return res.end(JSON.stringify({ repositories: [{ full_name: 'o/proj', archived: false }] }));
    if (u.pathname.endsWith('/kit.lock.json')) return res.end('{}');
    if (u.pathname.endsWith('/pulls')) return res.end(JSON.stringify(u.searchParams.get('page') === '1' ? repos['o/proj'].pulls : []));
    if (u.pathname.endsWith('/pulls/9')) return res.end(JSON.stringify(repos['o/proj'].pulls[0]));
    res.end(JSON.stringify({ message: 'expected head sha didn\'t match current head ref' })); });
  const fail = await run(srv, ['keep'], { SLUG: 'hands' });
  ok(fail.code === 1 && JSON.parse(fail.stdout).watched >= 1 && /o\/proj: FAIL o\/proj: #9 is behind main, but update-branch answered 422/.test(fail.stderr), 'a refused update fails the run (an alert) and keeps the workflow on');
  srv.close();
}

// K098 end to end: an opted-in repository has its oldest behind auto-merge PR updated, one a run
{
  const created = (h) => new Date(Date.now() - h * 3600000).toISOString();
  const mk = (n, h, state, sha, extra = {}) => ({ number: n, state: 'open', draft: false, created_at: created(h), user: { login: 'obidex', type: 'User' }, auto_merge: { merge_method: 'squash' },
    head: { ref: `claude/b${n}`, sha, repo: { full_name: 'o/auto' } }, base: { ref: 'main', repo: { full_name: 'o/auto' } }, mergeable_state: state, ...extra });
  const W = {
    settings: { 'o/auto': '{"repository":{},"keep":{"auto_merge":true}}', 'o/off': '{"repository":{}}' },
    pulls: { 'o/auto': [
      mk(30, 1, 'behind', 's30'),                                            // newest behind
      mk(31, 5, 'behind', 's31'),                                            // oldest behind, green: the one
      mk(32, 9, 'dirty', 's32'),                                             // conflicted: skipped
      mk(33, 8, 'behind', 's33'),                                            // red: skipped
      mk(34, 7, 'behind', 's34', { user: { login: 'dependabot[bot]', type: 'Bot' }, head: { ref: 'dependabot/npm/x', sha: 's34', repo: { full_name: 'o/auto' } } }),
      mk(35, 6, 'behind', 's35', { auto_merge: null }),                      // no auto-merge: never touched
    ], 'o/off': [mk(40, 3, 'behind', 's40')] },
    behind: { s30: 1, s31: 4, s32: 2, s33: 3, s34: 5, s35: 5, s40: 1 },
    runs: { s33: [{ id: 1, name: 'ci-ok', status: 'completed', conclusion: 'failure', started_at: '2026-12-11T10:05:00Z' }] },
    moved: { s33: ['2026-12-11T10:30:00Z'] },
  };
  for (const p of W.pulls['o/off']) { p.head.repo.full_name = 'o/off'; p.base.repo.full_name = 'o/off'; }
  const updates = [];
  const srv = await new Promise((done) => {
    const s = createServer((req, res) => {
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        const u = new URL(req.url, 'http://x');
        const send = (code, data) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
        if (u.pathname === '/installation/repositories') return send(200, { repositories: ['o/auto', 'o/off'].map((full_name) => ({ full_name, archived: false })) });
        const m = u.pathname.match(/^\/repos\/([^/]+\/[^/]+)(.*)$/);
        if (!m || !W.pulls[m[1]]) return send(404, {});
        const [, repo, rest] = m;
        if (rest === '/contents/.github/harness-settings.json') return send(200, { content: Buffer.from(W.settings[repo]).toString('base64') });
        if (rest.startsWith('/contents/')) return send(404, {});
        if (rest === '/pulls') return send(200, u.searchParams.get('page') === '1' ? W.pulls[repo].map(({ mergeable_state, ...x }) => x) : []);
        const one = rest.match(/^\/pulls\/(\d+)$/);
        if (one) return send(200, W.pulls[repo].find((x) => String(x.number) === one[1]));
        if (rest === '/rules/branches/main') return send(200, [{ type: 'required_status_checks', parameters: { required_status_checks: [{ context: 'ci-ok' }] } }]);
        const cmp = rest.match(/^\/compare\/main\.\.\.(\w+)$/);
        if (cmp) return send(200, { behind_by: W.behind[cmp[1]] ?? 0 });
        const back = rest.match(/^\/compare\/(\w+)\.\.\.main$/);
        if (back) return send(200, { commits: (W.moved[back[1]] || []).map((date) => ({ commit: { committer: { date } } })) });
        // the App's main token cannot read check results; only the checks token can (live 10 Dec 2026: 403)
        if (/^\/commits\/\w+\/(check-runs|status)$/.test(rest) && req.headers.authorization !== 'Bearer chk') return send(403, { message: 'Resource not accessible by integration' });
        const cr = rest.match(/^\/commits\/(\w+)\/check-runs$/);
        if (cr) return send(200, { check_runs: W.runs[cr[1]] || [{ id: 1, name: 'ci-ok', status: 'completed', conclusion: 'success' }] });
        if (/^\/commits\/\w+\/status$/.test(rest)) return send(200, { statuses: [] });
        const up = rest.match(/^\/pulls\/(\d+)\/update-branch$/);
        if (up && req.method === 'PUT') { updates.push({ repo, n: up[1], body: JSON.parse(body) }); return send(202, {}); }
        return send(404, {});
      });
    });
    s.listen(0, '127.0.0.1', () => done(s));
  });
  const k = await run(srv, ['keep'], { SLUG: 'hands', HANDS_KEEP_RETRY_MS: '10', GH_CHECKS_TOKEN: 'chk' });
  const out = JSON.parse(k.stdout || '{}');
  ok(k.code === 0 && updates.length === 1 && updates[0].repo === 'o/auto' && updates[0].n === '31' && updates[0].body.expected_head_sha === 's31' && out.kept === 1 && out.opted === 1 && out.updated === 0,
    `keep updates only the oldest behind green auto-merge PR of the opted-in repository, pinned to its head; none in a repository that did not opt in (${JSON.stringify(updates)} ${k.stdout.trim()})`);
  ok(/o\/auto: auto-merge #32 .* is conflicted/.test(k.stderr) && /o\/auto: auto-merge #33 .* failed required check/.test(k.stderr) && !/#34|#35/.test(k.stderr) && /applied update-branch to auto-merge #31/.test(k.stderr),
    'the conflicted and the red PR are named and left alone; the Dependabot PR and the one without auto-merge are not touched');
  // #31 now up to date with its checks running: the queue waits for it
  W.behind.s31 = 0; W.pulls['o/auto'][1].mergeable_state = 'blocked'; W.runs.s31 = [{ id: 2, name: 'ci-ok', status: 'in_progress', conclusion: null }];
  updates.length = 0;
  const k2 = await run(srv, ['keep'], { SLUG: 'hands', HANDS_KEEP_RETRY_MS: '10', GH_CHECKS_TOKEN: 'chk' });
  ok(k2.code === 0 && updates.length === 0 && /o\/auto: auto-merge #31 .* is up to date and its checks run or it merges; the others wait/.test(k2.stderr), 'while the updated PR runs its checks, no other is updated');
  // HANDS_PAUSED leaves the repository's auto-merge PRs alone
  W.behind.s31 = 4; W.pulls['o/auto'][1].mergeable_state = 'behind'; delete W.runs.s31;
  const k3 = await run(srv, ['keep'], { SLUG: 'hands', HANDS_KEEP_RETRY_MS: '10', HANDS_PAUSED: 'o/auto', GH_CHECKS_TOKEN: 'chk' });
  ok(k3.code === 0 && updates.length === 0 && JSON.parse(k3.stdout).opted === 0, 'a paused repository\'s auto-merge PRs are left alone');
  // K109: #33 failed ci-ok after main had already moved past it (a W485 "behind" failure): stale, so the oldest, #33, goes
  W.moved.s33 = ['2026-12-11T10:00:00Z'];
  const ks = await run(srv, ['keep', '--only', 'o/auto'], { SLUG: 'hands', HANDS_KEEP_RETRY_MS: '10', GH_CHECKS_TOKEN: 'chk' });
  ok(ks.code === 0 && updates.length === 1 && updates[0].n === '33' && /#33 .* failed a required check while already behind main; read as stale, not failed \(K109\)/.test(ks.stderr),
    `a PR whose required check failed only while it was behind is updated, oldest first (${JSON.stringify(updates)} ${ks.stderr.trim().slice(-300)})`);
  W.moved.s33 = ['2026-12-11T10:30:00Z']; updates.length = 0;
  // no checks token (the App lacks Checks or Commit statuses read): the run fails and names the permissions
  const k5 = await run(srv, ['keep', '--only', 'o/auto'], { SLUG: 'hands', HANDS_KEEP_RETRY_MS: '10', GH_CHECKS_TOKEN: '' });
  ok(k5.code === 1 && updates.length === 0 && /(check-runs|status) answered 403.*no GH_CHECKS_TOKEN.*"Checks: read" and "Commit statuses: read"/.test(k5.stderr), `without a token that reads check results the run fails, names the missing App permissions and updates nothing (${k5.stderr.trim().slice(-300)})`);
  const k6 = await run(srv, ['keep', '--only', 'o/auto'], { SLUG: 'hands', HANDS_KEEP_RETRY_MS: '10', GH_CHECKS_TOKEN: 'other' });
  ok(k6.code === 1 && updates.length === 0 && /answered 403.*installation needs "Checks: read"/.test(k6.stderr), 'a checks token the App could not give read access fails the run with the installation hint');
  // kit first (K106): a kit update PR with auto-merge on goes before every other auto-merge PR (11 Dec 2026: a
  // product PR updated beside the kit PR merged first, six times, and the kit PR sat behind for 9 hours)
  const kit = mk(50, 2, 'behind', 's50', { user: { login: 'hands[bot]', type: 'Bot' }, head: { ref: 'harness/kit-0.92.0', sha: 's50', repo: { full_name: 'o/auto' } } });
  W.pulls['o/auto'].push(kit); W.behind.s50 = 2;
  updates.length = 0;
  const f1 = await run(srv, ['keep', '--only', 'o/auto'], { SLUG: 'hands', HANDS_KEEP_RETRY_MS: '10', GH_CHECKS_TOKEN: 'chk' });
  ok(f1.code === 0 && updates.length === 1 && updates[0].n === '50' && /kit update #50 .* goes first \(K106\)/.test(f1.stderr),
    `kit first: a behind kit PR is updated and no other auto-merge PR is, in the same run (${JSON.stringify(updates)})`);
  kit.mergeable_state = 'blocked'; W.behind.s50 = 0; W.runs.s50 = [{ id: 3, name: 'ci-ok', status: 'in_progress', conclusion: null }];
  updates.length = 0;
  const f2 = await run(srv, ['keep', '--only', 'o/auto'], { SLUG: 'hands', HANDS_KEEP_RETRY_MS: '10', GH_CHECKS_TOKEN: 'chk' });
  ok(f2.code === 0 && updates.length === 0 && /kit update #50 .* goes first/.test(f2.stderr), 'kit first: while the kit PR is up to date with its checks running, no other auto-merge PR is updated');
  W.runs.s50 = [{ id: 4, name: 'ci-ok', status: 'completed', conclusion: 'failure' }];
  const f3 = await run(srv, ['keep', '--only', 'o/auto'], { SLUG: 'hands', HANDS_KEEP_RETRY_MS: '10', GH_CHECKS_TOKEN: 'chk' });
  ok(f3.code === 0 && updates.length === 1 && updates[0].n === '31' && /kit update #50 .* failed required check; the auto-merge PRs are not held/.test(f3.stderr),
    'kit first: a red kit PR holds nothing; the oldest behind auto-merge PR goes on');
  // green but held by something else (a required review): it does not stop the queue (K098's rule)
  kit.mergeable_state = 'blocked'; W.runs.s50 = [{ id: 5, name: 'ci-ok', status: 'completed', conclusion: 'success' }];
  updates.length = 0;
  const f4 = await run(srv, ['keep', '--only', 'o/auto'], { SLUG: 'hands', HANDS_KEEP_RETRY_MS: '10', GH_CHECKS_TOKEN: 'chk' });
  ok(f4.code === 0 && updates.length === 1 && updates[0].n === '31' && !/goes first/.test(f4.stderr),
    `kit first: a green kit PR that something else holds (a review) does not stop the others (${JSON.stringify(updates)})`);
  // auto-merge off: it waits for its coordinator's merge (K075) and holds nothing, whether green or with checks running
  kit.auto_merge = null; kit.mergeable_state = 'has_hooks'; // green and about to merge, were auto-merge on (clean would file the K075 request)
  updates.length = 0;
  const f5 = await run(srv, ['keep', '--only', 'o/auto'], { SLUG: 'hands', HANDS_KEEP_RETRY_MS: '10', GH_CHECKS_TOKEN: 'chk' });
  ok(f5.code === 0 && updates.some((x) => x.n === '31') && !/goes first/.test(f5.stderr), 'kit first: a green kit PR without auto-merge (its coordinator merges it) holds nothing');
  kit.mergeable_state = 'blocked'; W.runs.s50 = [{ id: 6, name: 'ci-ok', status: 'in_progress', conclusion: null }];
  updates.length = 0;
  const f6 = await run(srv, ['keep', '--only', 'o/auto'], { SLUG: 'hands', HANDS_KEEP_RETRY_MS: '10', GH_CHECKS_TOKEN: 'chk' });
  ok(f6.code === 0 && updates.length === 1 && updates[0].n === '31' && !/goes first/.test(f6.stderr), 'kit first: a kit PR without auto-merge whose checks run holds nothing either');
  updates.length = 0;
  W.pulls['o/auto'].pop();
  const k4 = await run(srv, ['keep', '--only', 'o/nowhere'], { SLUG: 'hands' });
  ok(k4.code === 1 && /not a repository the App keeps/.test(k4.stderr) && updates.length === 0, 'a dispatch for a repository the App does not keep fails, never passes as kept');
  srv.close();
}

// the keep workflow: on only while a kit PR is open, off by itself, and the update run turns it on
{
  const hk = parseYaml(files['hands-keep.yml']);
  ok(hk.on.schedule.length === 1 && /^\d+ \*\/6 \* \* \*$/.test(hk.on.schedule[0].cron) && hk.on.workflow_dispatch !== undefined && /75/.test(files['hands-keep.yml']), 'hands-keep is scheduled every 6 hours (the host clock dispatches it), runs on dispatch, and names its estimate');
  ok(hk.jobs.keep.permissions.actions === 'write' && /needs\.keep\.outputs\.wrote == '1'/.test(hk.jobs.report.if) && /needs\.keep\.outputs\.idle == '1'/.test(hk.jobs.report.if) && /needs\.keep\.result == 'failure'/.test(hk.jobs.report.if),
    'a quiet run starts no report job; a write, a failure or turning off does');
  ok(hk.jobs.keep.steps.find((x) => x.id === 'token').with['permission-issues'] === 'write', 'hands-keep\'s App token may write issues: the merge request and its wake label (K075)');
  const chk = hk.jobs.keep.steps.find((x) => x.id === 'checks');
  ok(chk && String(chk['continue-on-error']) === 'true' && chk.with['permission-checks'] === 'read' && chk.with['permission-statuses'] === 'read' && !Object.keys(chk.with).some((x) => x.startsWith('permission-') && chk.with[x] !== 'read')
    && hk.jobs.keep.steps.find((x) => x.id === 'keep').env.GH_CHECKS_TOKEN === '${{ steps.checks.outputs.token }}' && !hk.jobs.keep.steps.find((x) => x.id === 'token').with['permission-checks'],
    'hands-keep reads check results with a read-only token of its own that may fail alone; the main token asks for no checks access (K098)');
  // a quiet green run after a failure closes the alert the failure opened (hands-keep failed, then stayed green with its alert open)
  {
    const al = hk.jobs.keep.steps.find((x) => x.id === 'alert');
    ok(al && hk.jobs.keep.permissions.issues === 'read' && al.env.GH_TOKEN === '${{ github.token }}' && hk.jobs.keep.outputs.alert === '${{ steps.alert.outputs.alert }}'
      && /needs\.keep\.outputs\.alert == '1' && needs\.keep\.result == 'success'/.test(hk.jobs.report.if) && hk.jobs.keep.steps.indexOf(al) < hk.jobs.keep.steps.findIndex((x) => x.id === 'keep'),
      'hands-keep: a run that finds its own alert open starts the report job, so its green result closes the alert');
    const ad = mkdtempSync(join(tmpdir(), 'hands-keep-alert-'));
    mkdirSync(join(ad, 'bin'));
    writeFileSync(join(ad, 'step.sh'), al.run);
    const body = (key) => `Alert\n<!-- harness-alert: ${JSON.stringify({ key, kind: 'ops', open: true })} -->`;
    const alertRun = (issues, fail = false) => {
      writeFileSync(join(ad, 'issues.json'), JSON.stringify(issues));
      writeFileSync(join(ad, 'bin/gh'), fail ? '#!/bin/sh\necho "HTTP 500" >&2; exit 1\n'
        : `#!/bin/sh\n[ "$1 $2" = "api repos/o/control/issues?state=open&per_page=100" ] || exit 9\njq "$4" "${join(ad, 'issues.json')}"\n`, { mode: 0o755 });
      writeFileSync(join(ad, 'out'), '');
      const r = spawnSync('bash', ['-e', join(ad, 'step.sh')], { cwd: ad, encoding: 'utf8', env: { ...process.env, PATH: `${join(ad, 'bin')}:${process.env.PATH}`, GITHUB_OUTPUT: join(ad, 'out'), GITHUB_REPOSITORY: 'o/control', GH_TOKEN: 'own' } });
      return { code: r.status, out: readFileSync(join(ad, 'out'), 'utf8') };
    };
    let a = alertRun([{ number: 92, body: body('hands/hands-keep') }]);
    ok(a.code === 0 && /^alert=1$/m.test(a.out), 'its own open alert: the run reports, and a green result resolves it');
    a = alertRun([{ number: 7, body: body('hands/hands-keep/o/proj') }, { number: 8, body: body('hands/hands-settings') }, { number: 9, body: null }]);
    ok(a.code === 0 && a.out === '', 'another job\'s alert, a per-repository key or an empty body starts no report');
    a = alertRun([], true);
    ok(a.code === 0 && a.out === '', 'an unreadable issue list is no alert and never fails the run');
    rmSync(ad, { recursive: true, force: true });
  }
  const step = hk.jobs.keep.steps.find((x) => x.id === 'keep');
  const dir = mkdtempSync(join(tmpdir(), 'hands-keep-'));
  mkdirSync(join(dir, 'kit/.harness/tools'), { recursive: true }); mkdirSync(join(dir, 'bin'));
  writeFileSync(join(dir, 'bin/gh'), '#!/bin/sh\necho "$GH_TOKEN $*" >> "$GH_LOG"\n', { mode: 0o755 });
  writeFileSync(join(dir, 'step.sh'), step.run);
  const keepRun = (stdout, code, extra = {}) => {
    writeFileSync(join(dir, 'kit/.harness/tools/hands.mjs'), `console.log(${JSON.stringify(stdout)}); console.error('hands: o/r: applied update-branch to #1'); process.exit(${code});\n`);
    for (const f of ['out', 'gh.log', 'sum']) writeFileSync(join(dir, f), '');
    const r = spawnSync('bash', ['-e', join(dir, 'step.sh')], { cwd: dir, encoding: 'utf8', env: { ...process.env, PATH: `${join(dir, 'bin')}:${process.env.PATH}`, GH_LOG: join(dir, 'gh.log'), GITHUB_OUTPUT: join(dir, 'out'), GITHUB_STEP_SUMMARY: join(dir, 'sum'), RUNNER_TEMP: dir, GITHUB_REPOSITORY: 'o/control', GH_TOKEN: 'app', ACTIONS_TOKEN: 'own', ONLY: '', ...extra } });
    return { code: r.status, out: readFileSync(join(dir, 'out'), 'utf8'), gh: readFileSync(join(dir, 'gh.log'), 'utf8'), log: readFileSync(join(dir, 'log.txt'), 'utf8') };
  };
  let r = keepRun('{"watched":0,"updated":0}', 0);
  ok(r.code === 0 && /idle=1/.test(r.out) && /^own api -X PUT repos\/o\/control\/actions\/workflows\/hands-keep\.yml\/disable$/m.test(r.gh), 'no kit PR open: the workflow turns itself off with this repository\'s own token');
  r = keepRun('{"watched":1,"updated":1}', 0);
  ok(r.code === 0 && /wrote=1/.test(r.out) && !/idle/.test(r.out) && r.gh === '' && /applied update-branch/.test(r.log), 'a PR still open keeps it on; an update is a write for the log');
  r = keepRun('{"watched":1,"updated":1}', 1);
  ok(r.code === 1 && /wrote=1/.test(r.out) && !/idle/.test(r.out) && r.gh === '' && /applied update-branch/.test(r.log), 'a failed run still hands on its writes and log, fails the job, and never turns the workflow off');
  r = keepRun('{"watched":1,"updated":0,"asked":1}', 0);
  ok(r.code === 0 && /wrote=1/.test(r.out) && !/idle/.test(r.out), 'a merge asked of a coordinator is a write for the log too (K075)');
  r = keepRun('not json', 1);
  ok(r.code === 1 && r.gh === '', 'unreadable output is a failure that keeps the workflow on');
  r = keepRun('{"watched":0,"updated":0,"opted":1}', 0);
  ok(r.code === 0 && !/idle/.test(r.out) && r.gh === '', 'no PR open but a repository keeps auto-merge PRs: the workflow stays on (K098)');
  r = keepRun('{"watched":2,"updated":0,"kept":1,"opted":1}', 0);
  ok(r.code === 0 && !/wrote/.test(r.out) && !/idle/.test(r.out), 'a routine auto-merge update starts no report job of its own (K098)');
  r = keepRun('{"watched":0,"updated":0,"opted":0}', 0, { ONLY: 'o/proj' });
  ok(r.code === 0 && !/idle/.test(r.out) && r.gh === '', 'a run for one repository never turns the workflow off');
  r = keepRun('{"watched":0}', 0, { ONLY: 'o/proj; rm -rf' });
  ok(r.code === 1 && r.gh === '' && !/idle/.test(r.out), 'a dispatch input that is not owner/name stops the run before anything runs');
  ok(hk.on.workflow_dispatch?.inputs?.repo && step.env.ONLY === '${{ inputs.repo }}' && !/\$\{\{ inputs/.test(step.run), 'hands-keep takes one repository on dispatch, through the environment only');
  rmSync(dir, { recursive: true, force: true });
  const hu = parseYaml(files['hands-update.yml']).jobs.update;
  const on = hu.steps.find((x) => /hands-keep/.test(x.name || ''));
  ok(on && on.if === "always() && steps.open.outputs.pr != ''" && /hands-keep\.yml\/enable/.test(on.run) && /hands-keep\.yml\/dispatches/.test(on.run) && on.env.GH_TOKEN === '${{ github.token }}' && hu.permissions.actions === 'write',
    'hands-update turns hands-keep on whenever a kit PR is open, with this repository\'s own token');
  {
    // K121: run the step itself with a stand-in gh: a PR just opened starts no hosted run, one found open does
    const d = mkdtempSync(join(tmpdir(), 'hands-on-'));
    writeFileSync(join(d, 'gh'), '#!/bin/sh\necho "$*" >> "$GH_LOG"\n', { mode: 0o755 });
    const go = (fresh) => {
      const log = join(d, `log-${fresh || 'found'}`); writeFileSync(log, '');
      const x = spawnSync('bash', ['-c', on.run], { encoding: 'utf8', env: { ...process.env, PATH: `${d}:${process.env.PATH}`, GH_LOG: log, GITHUB_REPOSITORY: 'o/control', GITHUB_STEP_SUMMARY: join(d, 'sum'), FRESH: fresh } });
      return { code: x.status, gh: readFileSync(log, 'utf8') };
    };
    const f1 = go('1'), f0 = go('');
    ok(on.env.FRESH === '${{ steps.open.outputs.fresh }}' && f1.code === 0 && /hands-keep\.yml\/enable/.test(f1.gh) && !/dispatches/.test(f1.gh), 'a kit PR hands-update has just opened turns hands-keep on and starts no run of it (K121)');
    ok(f0.code === 0 && /enable/.test(f0.gh) && /hands-keep\.yml\/dispatches -f ref=main/.test(f0.gh), 'a kit PR found already open may be behind, so hands-keep runs once for it (K121)');
    ok((files['hands-update.yml'].match(/echo "fresh=1"/g) || []).length === 1 && files['hands-update.yml'].indexOf('echo "fresh=1"') > files['hands-update.yml'].indexOf('url="$(gh pr create'), 'only the path that creates the PR marks it fresh (K121)');
    rmSync(d, { recursive: true, force: true });
  }
  ok((files['hands-update.yml'].match(/echo "pr=/g) || []).length === 2, 'both paths that leave a PR open (opened now, or found open) say so');
}

// --- K030: secret protections and interaction limits ---------------------------------------------
{
  const root = mkdtempSync(join(tmpdir(), 'hands-k030-'));
  mkdirSync(join(root, '.github/workflows'), { recursive: true });
  writeFileSync(join(root, '.github/workflows/ci.yml'), 'on: pull_request\njobs:\n  ci:\n    runs-on: ubuntu-latest\n    steps:\n      - run: true\n');
  const sa = { secret_scanning: { status: 'enabled' }, secret_scanning_push_protection: { status: 'enabled' } };
  const want = { ...desired, repository: { ...desired.repository, security_and_analysis: sa } };
  const liveSa = { ...matching, repository: { ...matching.repository, security_and_analysis: { ...sa, dependabot_security_updates: { status: 'disabled' } } } };
  ok(plan('o/r', want, liveSa).length === 0, 'security_and_analysis: a live object that names more keys still matches');
  const off = { ...matching, repository: { ...matching.repository, security_and_analysis: { secret_scanning: { status: 'enabled' }, secret_scanning_push_protection: { status: 'disabled' } } } };
  const st = plan('o/r', want, off);
  ok(st.length === 1 && st[0].call.method === 'PATCH' && st[0].call.body.security_and_analysis.secret_scanning_push_protection.status === 'enabled', 'security_and_analysis: push protection off is turned on with one PATCH');
  ok(validate(want, root).length === 0, 'a file with security_and_analysis is valid');
  ok(validate({ ...desired, repository: { security_and_analysis: { secret_scanning: { status: 'on' } } } }, root).length > 0, 'a wrong status is refused');

  const now = Date.parse('2026-11-06T00:00:00Z');
  const il = { limit: 'existing_users', expiry: 'six_months' };
  const withIl = { ...desired, interaction_limits: il };
  const live = (x) => ({ ...matching, interaction_limits: x });
  const day = 86400000;
  ok(plan('o/r', withIl, live({ limit: 'existing_users', expires_at: new Date(now + 90 * day).toISOString() }), now).length === 0, 'interaction limits: 90 days left, nothing to do');
  const near = plan('o/r', withIl, live({ limit: 'existing_users', expires_at: new Date(now + 10 * day).toISOString() }), now);
  ok(near.length === 1 && near[0].call.method === 'PUT' && near[0].call.path === '/repos/o/r/interaction-limits' && JSON.stringify(near[0].call.body) === '{"limit":"existing_users","expiry":"six_months"}', 'interaction limits: 10 days left, applied again before GitHub lifts it');
  ok(plan('o/r', withIl, live({}), now).length === 1, 'interaction limits: an expired (absent) limit is applied again');
  ok(plan('o/r', withIl, live({ limit: 'collaborators_only', expires_at: new Date(now + 90 * day).toISOString() }), now).length === 1, 'interaction limits: a different live limit is replaced');
  ok(plan('o/r', { ...withIl, interaction_limits: { ...il, renew_days: 5 } }, live({ limit: 'existing_users', expires_at: new Date(now + 10 * day).toISOString() }), now).length === 0, 'interaction limits: renew_days sets the window');
  ok(plan('o/r', desired, live({}), now).length === 0, 'a file without interaction_limits leaves them alone');
  ok(validate({ ...desired, interaction_limits: { limit: 'existing_users', expiry: 'one_month' } }, root).some((e) => e.includes('renew_days')), 'a renewal window as long as the expiry is refused (it would re-apply every run)');
  ok(validate({ ...desired, interaction_limits: { ...il, renew_days: 61 } }, root).some((e) => e.includes('above 60')), 'the schema enforces maximum');
  ok(validate(withIl, root).length === 0, 'a six-month limit with the default window is valid');
  rmSync(root, { recursive: true, force: true });
}

// the control repository's workflows travel with its pin (K053): until 0.47.0 hands-update moved only
// HANDS_KIT_VERSION, and the copies stayed at whatever release a session last copied by hand
{
  const kitRoot = new URL('..', import.meta.url).pathname;
  const d = mkdtempSync(join(tmpdir(), 'hands-control-'));
  const mk = (name, version, wfs) => {
    const k = join(d, name);
    mkdirSync(join(k, '.harness/templates/hands'), { recursive: true });
    writeFileSync(join(k, '.harness/VERSION'), `${version}\n`);
    for (const [f, t] of Object.entries(wfs)) writeFileSync(join(k, '.harness/templates/hands', f), t);
    return k;
  };
  const was = mk('was', '1.0.0', { 'hands-a.yml': 'a1\n', 'hands-b.yml': 'b1\n', 'hands-gone.yml': 'gone\n' });
  const next = mk('next', '1.1.0', { 'hands-a.yml': 'a1\n', 'hands-b.yml': 'b2\r\n', 'hands-new.yml': 'new\n', 'README.md': 'not a workflow\n', 'other.yml': 'not a control workflow\n' });
  const ctl = join(d, 'control'), wf = join(ctl, '.github/workflows');
  mkdirSync(wf, { recursive: true });
  writeFileSync(join(ctl, 'HANDS_KIT_VERSION'), '1.0.0\n');
  for (const [f, t] of Object.entries({ 'hands-a.yml': 'a1\n', 'hands-b.yml': 'b1\n', 'hands-gone.yml': 'gone\n', 'hands-own.yml': 'own\n', 'ci.yml': 'ci\n' })) writeFileSync(join(wf, f), t);
  const r = controlUpdate(ctl, next, was);
  const at = (f) => readFileSync(join(wf, f), 'utf8');
  ok(r.version === '1.1.0' && readFileSync(join(ctl, 'HANDS_KIT_VERSION'), 'utf8') === '1.1.0\n' && at('hands-b.yml') === 'b2\r\n' && at('hands-new.yml') === 'new\n' && r.written.join() === 'hands-b.yml,hands-new.yml',
    'a control repository\'s update moves the pin AND copies each changed or new control workflow byte for byte from the target kit');
  ok(!existsSync(join(wf, 'hands-gone.yml')) && r.removed.join() === 'hands-gone.yml' && at('hands-own.yml') === 'own\n' && at('ci.yml') === 'ci\n' && !existsSync(join(wf, 'other.yml')) && !existsSync(join(wf, 'README.md')),
    'a workflow the new kit dropped is removed; the repository\'s own workflows are never touched, and nothing but hands-*.yml is copied');
  ok(r.paths.join() === 'HANDS_KIT_VERSION,.github/workflows/hands-a.yml,.github/workflows/hands-b.yml,.github/workflows/hands-gone.yml,.github/workflows/hands-new.yml',
    'it lists what the update PR stages: the pin, every kit workflow and each removed one, and nothing else');
  ok(controlUpdate(ctl, next, was).written.length === 0 && controlUpdate(ctl, next, null).removed.length === 0, 'run again it changes nothing; with no earlier kit named it removes nothing');
  const files = () => Object.fromEntries(readdirSync(wf).map((f) => [f, readFileSync(join(wf, f))]));
  ok(controlCopyProblems(files(), next).length === 0, 'after the update every kit workflow is the pinned kit\'s template');
  writeFileSync(join(wf, 'hands-a.yml'), 'a1 \n');
  rmSync(join(wf, 'hands-new.yml'));
  const cp = controlCopyProblems(files(), next);
  ok(cp.length === 2 && cp.some((p) => /^hands-a\.yml: differs/.test(p)) && cp.some((p) => /^hands-new\.yml: missing/.test(p)) && !cp.some((p) => /hands-own|ci\.yml/.test(p)),
    'a copy edited in the control repository, or one the pinned kit ships that is missing, is a problem; its own workflows are not judged');
  rmSync(join(wf, 'hands-b.yml')); symlinkSync(join(d, 'elsewhere'), join(wf, 'hands-b.yml'));
  let threw = false; try { controlUpdate(ctl, next, was); } catch (e) { threw = /symlink/.test(e.message); }
  ok(threw && !existsSync(join(d, 'elsewhere')), 'a copy that is a symlink is refused, never written through');
  let none = false; try { controlUpdate(ctl, mk('empty', '1.2.0', {}), was); } catch (e) { none = /ships no control workflows/.test(e.message); }
  ok(none, 'a kit that ships no control workflows (a wrong checkout) changes nothing and fails');

  // the command line, as hands-check and hands-update call it, against the real kit
  const tool = join(kitRoot, '.harness/tools/hands.mjs');
  const real = join(d, 'real');
  mkdirSync(join(real, '.github/workflows'), { recursive: true });
  const version = readFileSync(join(kitRoot, '.harness/VERSION'), 'utf8').trim();
  writeFileSync(join(real, 'HANDS_KIT_VERSION'), '0.0.1\n');
  const up = spawnSync(process.execPath, [tool, 'control-update', '--root', real, '--kit', kitRoot], { encoding: 'utf8' });
  const shipped = readdirSync(join(kitRoot, '.harness/templates/hands'));
  ok(up.status === 0 && up.stdout.trim().split('\n').length === shipped.length + 1 && up.stdout.startsWith('HANDS_KIT_VERSION\n') && readFileSync(join(real, 'HANDS_KIT_VERSION'), 'utf8').trim() === version
    && shipped.every((f) => readFileSync(join(real, '.github/workflows', f)).equals(readFileSync(join(kitRoot, '.harness/templates/hands', f)))),
    'control-update prints only the paths to stage on stdout and leaves the control repository at this kit, every template copied');
  let chk = spawnSync(process.execPath, [tool, 'control-check', real], { encoding: 'utf8' });
  ok(chk.status === 0 && /each kit workflow is the pinned kit's template/.test(chk.stdout), 'control-check passes a control repository whose copies are the pinned kit\'s templates');
  writeFileSync(join(real, '.github/workflows/hands-keep.yml'), `${readFileSync(join(real, '.github/workflows/hands-keep.yml'), 'utf8')}# edited here\n`);
  chk = spawnSync(process.execPath, [tool, 'control-check', real], { encoding: 'utf8' });
  ok(chk.status === 1 && /FAIL hands-keep\.yml: differs from the pinned kit's template/.test(chk.stdout), 'control-check fails a copy that drifted from the pinned kit\'s template (fails without K053)');
  writeFileSync(join(real, 'HANDS_KIT_VERSION'), '0.0.1\n');
  chk = spawnSync(process.execPath, [tool, 'control-check', real], { encoding: 'utf8' });
  ok(chk.status === 0 && !/pinned kit's template/.test(chk.stdout), 'run from a kit other than the pinned one, control-check does not judge the copies (it cannot)');

  {
    // K120: the control repository's own copy of the reviewer, switched on in its settings file but not in its condition
    const tplText = readFileSync(join(kitRoot, '.harness/templates/workflows/harness-review.yml'), 'utf8'), rv = join(real, '.github/workflows/harness-review.yml');
    writeFileSync(join(real, '.github/harness-review.json'), JSON.stringify({ until: '2026-12-22T23:59Z', command: 'owner, in a test' }));
    writeFileSync(rv, tplText);
    const shut = spawnSync(process.execPath, [tool, 'control-check', real], { encoding: 'utf8' });
    writeFileSync(rv, renderWindow(tplText, '2026-12-22T23:59:00Z'));
    const open = spawnSync(process.execPath, [tool, 'control-check', real], { encoding: 'utf8' });
    ok(shut.status === 1 && /window is out of step/.test(shut.stdout) && /review\.mjs window --write/.test(shut.stdout) && open.status === 0, 'control-check fails a reviewer switched on in the settings file whose own copy would never start it, and passes once the window is written in');
  }

  // the workflow: the control repository's own PR stages what control-update lists, from the target tag
  const hu = readFileSync(join(kitRoot, '.harness/templates/hands/hands-update.yml'), 'utf8');
  const own = hu.slice(hu.indexOf('node "$tool" paths --root . > "$RUNNER_TEMP/paths"'), hu.indexOf('id="$(gh api "/users/'));
  ok(/git clone --quiet --depth 1 --branch "v\$target" [^\n]+ "\$RUNNER_TEMP\/kit-target"/.test(own) && /hands\.mjs" control-update --root \. --kit "\$RUNNER_TEMP\/kit-target" --was "\$GITHUB_WORKSPACE\/kit" > "\$RUNNER_TEMP\/paths"/.test(own)
    && !/echo HANDS_KIT_VERSION > /.test(hu) && /git add -A --pathspec-from-file="\$RUNNER_TEMP\/paths"/.test(hu) && /permission-workflows: write/.test(hu),
    'hands-update: this repository\'s own PR takes the target release\'s templates through the pinned kit\'s control-update and stages exactly its list');
  rmSync(d, { recursive: true, force: true });
}

// --- its GitHub client, pinned before the clean-up that shares it (0.56.1): what it sends, how it answers
const pinServer = async () => {
  const seen = [];
  const s = createServer((q, res) => { let b = ''; q.on('data', (c) => { b += c; }); q.on('end', () => {
    seen.push({ method: q.method, url: q.url, h: q.headers, body: b });
    const p = q.url.split('?')[0];
    const [code, text] = p.includes('/no') ? [422, '{"message":"no"}'] : p === '/empty' ? [200, ''] : p === '/text' ? [200, 'plain'] : p.startsWith('/repos/') ? [200, '[]'] : [200, '{"a":1}'];
    res.writeHead(code); res.end(text);
  }); });
  await new Promise((d) => s.listen(0, '127.0.0.1', d));
  const was = { GITHUB_API_URL: process.env.GITHUB_API_URL, GH_TOKEN: process.env.GH_TOKEN, GITHUB_TOKEN: process.env.GITHUB_TOKEN };
  process.env.GITHUB_API_URL = `http://127.0.0.1:${s.address().port}`;
  return { seen, done: () => { s.close(); for (const [k, v] of Object.entries(was)) if (v === undefined) delete process.env[k]; else process.env[k] = v; } };
};
const failure = async (f) => { try { await f(); return null; } catch (e) { return e; } };
{
  const p = await pinServer();
  process.env.GH_TOKEN = 'PIN';
  const got = [await api('GET', '/x'), await api('GET', '/empty'), await api('GET', '/text'), await api('GET', '/no?page=2'), await api('PATCH', '/x', { a: 1 })];
  process.env.HANDS_READ_ONLY = '1';
  const e = await failure(() => api('PUT', '/x', { a: 1 }));
  const reads = await api('GET', '/x');
  delete process.env.HANDS_READ_ONLY;
  const [g, , , , patch] = p.seen, calls = p.seen.length; p.done();
  ok(got[0].status === 200 && got[0].data.a === 1 && got[1].data === null && got[2].data === 'plain' && got[3].status === 422 && got[3].data.message === 'no' && got[4].status === 200,
    'its GitHub client never throws on an HTTP answer: the status and the parsed JSON (null when empty, the text when not JSON)');
  ok(g.h.authorization === 'Bearer PIN' && g.h['user-agent'] === 'harness-hands' && !g.h['content-type'] && patch.h['content-type'] === 'application/json' && JSON.parse(patch.body).a === 1,
    'it sends GH_TOKEN, its own user-agent, and a JSON body only with data');
  ok(e?.message === 'refused PUT /x: HANDS_READ_ONLY is set' && reads.status === 200 && calls === 6, 'with HANDS_READ_ONLY set it refuses every write before any call, and still reads');
}

console.log(`test-hands: OK · ${n} checks`);
