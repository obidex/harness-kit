#!/usr/bin/env node
// rounds — three fix rounds, then stop and hand over (K086, core C24; roadmap#244 stage 3). No dependencies.
//
//   node .harness/tools/rounds.mjs     in Actions (harness-rerun.yml, job harness-rounds), on the workflow_run
//                                      event of a finished pull-request workflow that failed (any attempt)
//
// A round is one head of the pull request: a push. For each job that failed in this run, it counts the
// pull request's commits on which that same check's newest run failed. At three, the builder stops: the
// pull request is handed to the project's coordinator, and, if its coordinator cannot clear it in its own
// three rounds, to Platform by an inbox card. A fourth try by the same hands is the loop this stops.
//
// The gate is `rounds` in the base branch's profile `gates` (K084): off, observe (the default: a warning and
// a job-summary line saying it would hand over) or enforce (one hand-over comment on the pull request, once
// per check, and the label `wake`, which starts the project's coordinator run, harness-wake). It never
// re-runs anything: harness-rerun's one re-run of a non-required check is unchanged, and a check that passes
// on that re-run with no change is a flake: root cause it, or delete the test with the reason written (C08).
//
// Safe on untrusted input: the event and the pull request are data; nothing of the pull request is checked
// out or run. Reads: the base profile (contents API, default branch), the pull request's commits and their
// check runs, its comments. Writes, in enforce only: one comment and one label.

import { readFileSync, appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ghClient, ghPages } from './lib.mjs';
import { FAILED } from './rerun.mjs';

export const ROUNDS = 3;
const MODES = ['off', 'observe', 'enforce'];
export const roundsMode = (profile) => (MODES.includes(profile?.gates?.rounds) ? profile.gates.rounds : 'observe');
export const marker = (check) => `<!-- harness-rounds:${String(check).replace(/[^\w .:/-]/g, '_').slice(0, 100)} -->`;

/** The newest run of one check on a commit: 'failed' | 'passed' | 'running' | null (never ran there). */
export function stateOn(checkRuns, name) {
  let newest = null;
  for (const c of checkRuns || []) if (c?.name === name && (!newest || Number(c.id) > Number(newest.id))) newest = c;
  if (!newest || newest.conclusion === 'cancelled') return null;
  if (newest.status !== 'completed') return 'running';
  return FAILED.has(newest.conclusion) ? 'failed' : 'passed';
}

/**
 * The failed rounds of one check: `heads` is the pull request's commits oldest first, each { sha, runs }.
 * A cancelled run is no round (a newer push cancelled it). → { failed: [sha…], streak } where `streak` is the
 * failed rounds since the check last passed: only a failure that the builder has not yet fixed counts.
 */
export function roundsOf(heads, name) {
  const failed = [];
  let streak = 0;
  for (const h of heads || []) {
    const s = stateOn(h.runs, name);
    if (s === 'failed') { failed.push(h.sha); streak++; }
    else if (s === 'passed') streak = 0;
  }
  return { failed, streak };
}

/** What to do for one check: { handOver, line }. */
export function decide({ name, heads, mode, pr }) {
  const { failed, streak } = roundsOf(heads, name);
  const shas = (streak ? failed.slice(-streak) : []).map((s) => s.slice(0, 7)).join(', ');
  if (streak < ROUNDS) return { handOver: false, line: `${name}: ${streak} failed round(s) in a row on #${pr} (${shas || 'none'}); the hand-over comes at ${ROUNDS}` };
  return { handOver: true, line: `${name} failed on ${streak} pushes in a row on #${pr} (${shas}): stop fixing it here and hand it over (C24)${mode === 'enforce' ? '' : ' — observe: would hand over'}` };
}

/** The hand-over comment (enforce). */
export function handOverText({ name, line, pr }) {
  return `${marker(name)}
**Stopped after ${ROUNDS} fix rounds (core C24, K086):** ${line}.

What happens now:
1. The builder stops pushing fixes for \`${name}\`. Its note opens \`STOPPED —\` with what it tried in each round and what it learned.
2. The project's coordinator takes it (this comment sets \`wake\`): a fresh look, another approach, or the card back to planning.
3. If the coordinator's own three rounds do not clear it, it goes to Platform as an inbox card naming this pull request (#${pr}).

A check that passed on a re-run with no change is a flake: find its root cause, or delete the test with the reason written (C08). It is never retried until green.`;
}

/** Where a test runner is told to try a failed test again: `file:line` for each (audit C08, K086). Only a
 *  test runner's config (`retries`/`retry` other than 0) and a package script's `--retries`/`--retry` count. */
export function retriesIn(path, text) {
  const cfg = /(^|\/)(playwright|vitest|jest|cypress)\.config\.[cm]?[jt]s$/.test(path);
  const out = [];
  String(text || '').split('\n').forEach((l, i) => {
    if (/^\s*\/\//.test(l)) return;
    const m = cfg && l.match(/\b(?:retries|retry)\s*:\s*([^,}\n]+)/);
    if ((m && m[1].trim().replace(/;$/, '') !== '0') || /--(retries|retry)[= ]+[1-9]/.test(l)) out.push(`${path}:${i + 1}`);
  });
  return out;
}

const api = ghClient('harness-rounds', { token: () => process.env.GITHUB_TOKEN });

async function profileOf(repo, ref) {
  try {
    const f = await api('GET', `/repos/${repo}/contents/.harness/profile.json?ref=${encodeURIComponent(ref)}`);
    return JSON.parse(Buffer.from(String(f?.content || ''), 'base64').toString('utf8'));
  } catch { return null; }
}

async function main() {
  const repo = process.env.GITHUB_REPOSITORY;
  const ev = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  const run = ev.workflow_run;
  if (!repo || !run) throw new Error('not a workflow_run event in Actions (GITHUB_REPOSITORY, GITHUB_EVENT_PATH)');
  const label = `${run.name} run ${run.id}`;
  if (run.conclusion !== 'failure' || !String(run.event || '').startsWith('pull_request') || run.head_repository?.full_name !== repo) { console.log(`rounds: ${label}: not a failed run of this repository's pull request`); return; }
  const profile = await profileOf(repo, ev.repository?.default_branch || 'main');
  const mode = roundsMode(profile);
  if (mode === 'off') { console.log('rounds: the gate is off in the profile'); return; }
  let pr = run.pull_requests?.[0]?.number;
  if (!pr) {
    const [owner] = repo.split('/');
    pr = (await api('GET', `/repos/${repo}/pulls?state=open&head=${encodeURIComponent(`${owner}:${run.head_branch}`)}&per_page=1`))[0]?.number;
  }
  if (!pr) { console.log(`rounds: ${label}: no open pull request for ${run.head_branch}`); return; }
  const { items: jobs } = await ghPages(api, `/repos/${repo}/actions/runs/${run.id}/jobs?filter=latest`, { key: 'jobs', max: 3 });
  const names = [...new Set(jobs.filter((j) => FAILED.has(j.conclusion) && j.conclusion !== 'cancelled').map((j) => j.name))];
  if (!names.length) { console.log(`rounds: ${label}: no job failed (only cancelled)`); return; }
  const { items: commits } = await ghPages(api, `/repos/${repo}/pulls/${pr}/commits`, { max: 3 });
  // a round is a head that was pushed; commits pushed together share one round, and only the last ran checks
  const heads = [];
  for (const c of commits.slice(-30)) {
    const { items: runs } = await ghPages(api, `/repos/${repo}/commits/${c.sha}/check-runs`, { key: 'check_runs', max: 3 });
    heads.push({ sha: c.sha, runs });
  }
  const summary = [];
  let comments = null;
  for (const name of names) {
    const d = decide({ name, heads, mode, pr });
    console.log(`rounds: ${d.line}`);
    if (!d.handOver) continue;
    console.log(`guard-gate: ${JSON.stringify({ gate: 'rounds', mode, repo, pr, sha: String(run.head_sha).slice(0, 12), why: d.line })}`);
    if (mode !== 'enforce') { console.log(`::warning title=harness-rounds (observe)::would hand over: ${d.line}`); summary.push(`- rounds (observe, would hand over): ${d.line}`); continue; }
    comments ??= (await ghPages(api, `/repos/${repo}/issues/${pr}/comments`, { max: 5 })).items;
    if (comments.some((c) => String(c.body || '').includes(marker(name)))) { console.log(`rounds: the hand-over for ${name} is already on #${pr}`); continue; }
    await api('POST', `/repos/${repo}/issues/${pr}/comments`, { body: handOverText({ name, line: d.line, pr }) });
    await api('POST', `/repos/${repo}/issues/${pr}/labels`, { labels: ['wake'] });
    console.log(`::warning title=harness-rounds::handed over: ${d.line}`);
    summary.push(`- rounds (enforce, handed over): ${d.line}`);
  }
  if (summary.length && process.env.GITHUB_STEP_SUMMARY) {
    try { appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Fix rounds (K086)\n${summary.join('\n')}\n`); } catch { /* the log lines above say it */ }
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e) => { console.error(`rounds: ${e.message}`); process.exit(1); });
}
