#!/usr/bin/env node
// test-wake — disposable, event-fired coordinators (K033), offline against a stand-in GitHub API and
// a stand-in /fire endpoint.
//
//   node tools/test-wake.mjs        exit 0 = every case held

import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { GATE_OUTSIDE_MARK, CHAIN_WINDOW_H, gateDecide, chainDecide, receiptAsks, runMarks, endAfter, startMarkOf, GATE_LIVE_MIN, GATE_ASK_MIN, INBOX_LATE_MIN, guardNext, askFor, mayWrite, writer as writes, writersOf, capOf, keepsStart, jobBacksOff, BACKOFF_MARK, HANDOFF_RULE, HANDOFF_SETTLE_MS, HANDOFF_READ_MS, handoffPlan, runTaskOf, labelStartOf, HANDOFF_MARK, HANDOFF_FAIL_MARK, RUN_TASK_FILE, decide, ledger, capFrom, fireUrlOk, isState, payload, signature, failStreak, chainLength, MOVABLE, WAKE, CLAIM, STOPPED, PAUSED, BACKSTOP_OFF, CHAIN_STOP, STATE, STATE_MARK, FIRE_MARK, FAIL_MARK, STUCK_MARK, EMPTY_MARK, START_MARK, USED_MARK, ENDED_MARK, KEEP_MARK, SPENT_MARK, NEXT_MARK, nextBy, nextArgs, afterRun, keptBy, spentWake, runEnded, CLAIM_TTL_H, startByLabel, startOk, startUnanswered, usedSince, START_WINDOW_MIN, DAILY_CAP, ISSUE_CAP, ISSUE_TOTAL, EMPTY_STOP, STUCK_STOP } from '../.harness/tools/wake.mjs';
import { parseYaml } from '../.harness/tools/lib.mjs';

let n = 0;
const ok = (cond, what) => { n++; if (!cond) { console.log(`test-wake: FAIL ${n}. ${what}`); process.exit(1); } console.log(`test-wake: ok ${n}. ${what}`); };

// --- the decision, pure -------------------------------------------------------------------------
const H = 3600e3, now = Date.parse('2026-11-07T12:00:00Z');
const bot = { login: 'github-actions[bot]', type: 'Bot' };
const fireAt = (h, issue = null) => ({ kind: 'fire', at: now - h * H, issue });
const emptyAt = (h) => ({ kind: 'empty', at: now - h * H });
const woke = (num = 5, more = {}) => ({ number: num, open: true, labels: [WAKE], isState: false, ...more });

ok(decide({ event: 'labeled', label: WAKE, issue: woke(), now }).act === 'fire' && decide({ event: 'labeled', label: WAKE, issue: woke(), now }).target === 5, 'a wake label on an open issue starts a run for it');
ok(decide({ event: 'labeled', label: 'bug', issue: woke(), now }).act === 'none' && decide({ event: 'labeled', label: WAKE, issue: woke(5, { open: false }), now }).act === 'none'
  && decide({ event: 'labeled', label: WAKE, issue: woke(5, { labels: [] }), now }).act === 'none' && decide({ event: 'labeled', label: WAKE, issue: woke(1, { isState: true }), now }).act === 'none',
'another label, a closed issue, a label already removed again, or the STATE issue itself wakes nobody');
{
  const d = decide({ event: 'labeled', label: WAKE, issue: woke(), claim: true, ledger: [fireAt(1)], now });
  ok(d.act === 'none' && /a run is on/.test(d.why), 'while a run holds the claim, a new wake starts no second run (the label stays queued)');
  const dead = decide({ event: 'labeled', label: WAKE, issue: woke(), claim: true, ledger: [fireAt(7)], now });
  ok(dead.act === 'fire' && dead.clearClaim === true, 'a claim older than its time-to-live is a dead run: it is cleared and a new run starts');
  ok(decide({ event: 'labeled', label: WAKE, issue: woke(), claim: true, ledger: [], now }).clearClaim === true, 'a claim with no receipt at all is dead too');
}
{
  const eight = Array.from({ length: DAILY_CAP }, (_, i) => fireAt((i + 1) * 23 / DAILY_CAP, 100 + i));   // all inside 24 h, whatever the cap
  const d = decide({ event: 'labeled', label: WAKE, issue: woke(), ledger: eight, now });
  ok(d.act === 'capped' && /daily cap/.test(d.why), `the ${DAILY_CAP}th run in 24 h is the last: the next wake is capped`);
  const old = Array.from({ length: DAILY_CAP }, (_, i) => fireAt(25 + i, 100 + i));
  ok(decide({ event: 'labeled', label: WAKE, issue: woke(), ledger: old, now }).act === 'fire', 'receipts older than 24 h no longer count');
  const same = Array.from({ length: ISSUE_CAP }, (_, i) => fireAt(i + 1, 5));
  ok(decide({ event: 'labeled', label: WAKE, issue: woke(), ledger: same, now }).act === 'capped' && decide({ event: 'labeled', label: WAKE, issue: woke(6), ledger: same, now }).act === 'fire', `one issue starts at most ${ISSUE_CAP} runs a day; another issue still can`);
  ok(decide({ event: 'labeled', label: WAKE, issue: woke(), ledger: [fireAt(1), fireAt(2)], cap: 2, now }).act === 'capped', 'a lowered cap holds');
}
ok(DAILY_CAP === 48 && ISSUE_CAP === 12 && ISSUE_TOTAL === 3 * ISSUE_CAP, 'the caps stop loops, they do not throttle work: 48 runs a day per repository, 12 per issue, an issue stopped for good after three full days of its cap (K051)');
ok(capFrom('3') === 3 && capFrom('50') === DAILY_CAP && capFrom('') === DAILY_CAP && capFrom('x') === DAILY_CAP && capFrom('-1') === DAILY_CAP && capFrom(undefined) === DAILY_CAP, 'WAKE_DAILY_CAP may lower the cap, never raise it; anything else is the ceiling');
{
  const st = { number: 1, open: true, labels: [], isState: true };
  ok(decide({ event: 'unlabeled', label: CLAIM, issue: st, queue: [7, 9], ledger: [fireAt(1)], now }).target === 7, 'when a run removes its claim, the oldest queued wake starts the next run');
  ok(decide({ event: 'unlabeled', label: CLAIM, issue: st, queue: [], now }).act === 'none', 'when nothing is queued, a run ending starts nothing');
  ok(decide({ event: 'unlabeled', label: WAKE, issue: st, queue: [7], now }).act === 'none' && decide({ event: 'unlabeled', label: CLAIM, issue: st, claim: true, queue: [7], ledger: [fireAt(1)], now }).act === 'none', 'only the claim leaving, with no claim left anywhere, counts as a run ending');
  ok(decide({ event: 'unlabeled', label: CLAIM, issue: st, queue: [7, 9], ledger: Array.from({ length: ISSUE_CAP }, (_, i) => fireAt(i + 1, 7)), now }).target === 9, 'a queued wake at its cap does not block the next one in the queue');
}
{
  const e1 = decide({ event: 'schedule', now });
  ok(e1.act === 'empty' && e1.n === 1 && !e1.last, 'the backstop with nothing to see starts no run and counts one empty day');
  const e3 = decide({ event: 'schedule', ledger: [fireAt(80), emptyAt(48), emptyAt(24)], now });
  ok(e3.act === 'empty' && e3.last === true, `the ${EMPTY_STOP}rd empty day in a row is the backstop's last`);
  const off = decide({ event: 'schedule', ledger: [emptyAt(72), emptyAt(48), emptyAt(24)], queue: [3], now });
  ok(off.act === 'none' && /rests/.test(off.why), 'after that the backstop rests, even with work');
  ok(decide({ event: 'schedule', backstopOff: true, queue: [3], now }).act === 'none', `the rest is a label (${BACKSTOP_OFF}), so it holds after the empty marks age out`);
  ok(decide({ event: 'schedule', ledger: [emptyAt(96), emptyAt(72), emptyAt(48), fireAt(30)], now }).n === 1, 'any run after the empty days re-arms the backstop');
  ok(decide({ event: 'schedule', queue: [3], now }).target === 3, 'the backstop starts a run for a wake still queued');
  ok(/stale/.test(decide({ event: 'schedule', work: [{ number: 4 }], now }).why) && decide({ event: 'schedule', work: [{ number: 4 }], now }).act === 'fire', 'the backstop starts a run for stale work (C15)');
  ok(decide({ event: 'schedule', claim: true, ledger: [fireAt(7)], now }).clearClaim === true, 'the backstop clears a dead run\'s claim and starts a run');
  ok(decide({ event: 'schedule', claim: true, ledger: [fireAt(1)], queue: [3], now }).act === 'none', 'the backstop never starts a second run');
}
{
  const tot = Array.from({ length: ISSUE_TOTAL }, (_, i) => fireAt(30 + i * (28 * 24 - 30) / ISSUE_TOTAL, 5));   // spread over 28 days, never ISSUE_CAP of them in one day
  const si = decide({ event: 'labeled', label: WAKE, issue: woke(), ledger: tot, now });
  ok(si.act === 'stop-item' && si.items.join() === '5', `an issue that started ${ISSUE_TOTAL} runs in 30 days is stopped for good, however they are spread`);
  ok(decide({ event: 'labeled', label: WAKE, issue: woke(5, { labels: [WAKE, STOPPED] }), now }).act === 'none', `a stopped issue (${STOPPED}) wakes nobody, even after its receipts age out`);
  const failed = [fireAt(5), { kind: 'fail', at: now - 5 * H + 1 }, fireAt(4), { kind: 'fail', at: now - 4 * H + 1 }, fireAt(3), { kind: 'fail', at: now - 3 * H + 1 }];
  ok(failStreak(failed) === STUCK_STOP && decide({ event: 'labeled', label: WAKE, issue: woke(), ledger: failed, now }).act === 'pause' && decide({ event: 'schedule', queue: [5], ledger: failed, now }).act === 'pause', `after ${STUCK_STOP} failed fires in a row, wakes pause`);
  ok(decide({ event: 'labeled', label: WAKE, issue: woke(), paused: true, now }).act === 'none' && decide({ event: 'schedule', queue: [5], paused: true, now }).act === 'empty', `the pause is a label (${PAUSED}): it holds after the failures age out`);
  ok(decide({ event: 'workflow_dispatch', ledger: failed, paused: true, now }).act === 'fire' && failStreak([...failed, fireAt(1)]) === 0, 'only a run started by hand tries again, and one that starts ends the streak');
  const sig = signature([3], [], false);
  const same = [1, 2, 3].map((d) => ({ ...fireAt(d * 24), via: 'backstop', sig }));
  const st = decide({ event: 'schedule', queue: [3], ledger: same, now });
  ok(st.act === 'stuck' && st.items.join() === '3', `${STUCK_STOP} backstop runs in a row for the same work stop that work for good (one exception)`);
  const chain = Array.from({ length: CHAIN_STOP }, (_, i) => ({ ...fireAt(100 - i * 5, 50 + i), via: i % 4 === 3 ? 'backstop' : 'queue' }));
  ok(chainLength(chain) === CHAIN_STOP && decide({ event: 'unlabeled', label: CLAIM, issue: { number: 1, open: true, labels: [], isState: true }, queue: [99], ledger: chain, now }).act === 'pause', `${CHAIN_STOP} hand-offs in a row with no outside wake between pause wakes, even when the backstop carried some of them across a daily cap`);
  ok(chainLength([...chain, { ...fireAt(1, 7), via: 'label' }]) === 0 && chainLength([{ ...fireAt(9, 7), via: 'queue' }, { ...fireAt(5), via: 'backstop', issue: null }]) === 1, 'an outside wake ends a chain; a stale-work backstop run neither ends nor extends it');
  const dying = [1, 2, 3].map((d) => ({ ...fireAt(d * 24), via: 'backstop', sig: 'dead' }));
  const dd = decide({ event: 'schedule', claim: true, ledger: dying, now });
  ok(dd.act === 'pause' && dd.clearClaim === true, 'a run that keeps dying pauses wakes (nothing to label) and its claim is cleared');
  const pz = decide({ event: 'schedule', paused: true, queue: [3], now });
  ok(pz.act === 'empty' && decide({ event: 'schedule', paused: true, ledger: [emptyAt(72), emptyAt(48), emptyAt(24)], queue: [3], now }).act === 'none', 'while paused, the backstop counts empty days and then rests: no daily job forever');
  ok(decide({ event: 'labeled', label: WAKE, issue: woke(99), ledger: chain, now }).act === 'fire', 'a fresh wake from outside a chain still starts a run');
  ok(decide({ event: 'schedule', queue: [3, 4], ledger: same, now }).act === 'fire' && decide({ event: 'schedule', queue: [3], ledger: [...same.slice(1), { ...fireAt(2), via: 'label', issue: 8 }], now }).act === 'fire', 'new work, or any run started another way, re-arms it');
  ok(!MOVABLE({ kind: 'draft' }) && MOVABLE({ kind: 'green-unmerged' }), 'a draft PR (such as a wake channel) never starts a backstop run');
  ok(/#4 #6/.test(payload({ repo: 'o/r', why: 'w', target: null, stateIssue: 1, work: [4, 6] })), 'the run is told which stale items started it');
}
ok(decide({ event: 'workflow_dispatch', now }).act === 'fire' && decide({ event: 'workflow_dispatch', issue: woke(), now }).target === 5 && decide({ event: 'push', now }).act === 'none', 'by hand a run starts (capped like any other); other events wake nobody');

{
  // K111, pure: which wake the run that ended spent
  const L = [{ kind: 'fire', at: now - H, issue: 7, via: 'queue' }];
  ok(spentWake({ now, ledger: L, queue: [7, 9], wokenAt: now - 2 * H }) === 7, 'K111: the newest start was for #7, still labelled since before that start: its wake is spent');
  ok(spentWake({ now, ledger: L, queue: [7], wokenAt: now - H / 2 }) === null && spentWake({ now, ledger: L, queue: [7], wokenAt: now - H }) === null, 'K111: a wake set again at or after the start is a new wake');
  ok(spentWake({ now, ledger: L, queue: [7], wokenAt: null }) === null && spentWake({ now, ledger: L, queue: [9], wokenAt: now - 2 * H }) === null
    && spentWake({ now, ledger: [{ kind: 'fire', at: now - H, issue: null }], queue: [7], wokenAt: now - 2 * H }) === null
    && spentWake({ now, ledger: L, queue: [7], wokenAt: now - 2 * H, kept: [7] }) === null && spentWake({ now, queue: [7], wokenAt: 1 }) === null,
  'K111: nothing is spent when the label time is unread, the issue no longer carries `wake`, the start named no issue, the run kept it, or there is no start');
  const ds = decide({ event: 'ended', claim: true, ledger: L, queue: [7], ended: true, spent: 7, now });
  ok(ds.act === 'release' && decide({ event: 'ended', claim: true, ledger: L, queue: [7, 9], ended: true, spent: 7, now }).target === 9
    && decide({ event: 'unlabeled', label: CLAIM, issue: { number: 1, open: true, labels: [], isState: true }, ledger: L, queue: [7], spent: 7, now }).act === 'none',
  'K111: a spent wake never starts the next run, after "Run ended" or a removed claim');
  ok(decide({ event: 'schedule', ledger: L, queue: [7], spent: 7, now }).target === 7, 'K111: only the end of a run spends a wake; the backstop still sees one left queued');
  // a start no run took spends nothing (review of K111): a failed fire, a released hand-off, an unanswered label start,
  // a job receipt that backed off, a run that died with no "Run ended"
  const hf = [{ kind: 'fire', at: now - 60e3, issue: 7, via: 'handoff', id: 10, seen: 1, rule: 'K064' }, { kind: 'fail', at: now - 30e3, via: 'handoff', id: 11, released: 10 }];
  ok(spentWake({ now, ledger: hf, queue: [7], wokenAt: now - H }) === null && decide({ event: 'unlabeled', label: CLAIM, issue: { number: 1, open: true, labels: [], isState: true }, ledger: hf, queue: [7], spent: spentWake({ now, ledger: hf, queue: [7], wokenAt: now - H }), now }).act !== 'none',
    'K111: a hand-off released with --failed spends nothing: its claim leaving still starts a run for the wake');
  ok(spentWake({ now, ledger: [...L, { kind: 'fail', at: now - H / 2 }], queue: [7], wokenAt: now - 2 * H }) === null, 'K111: a start the job marked failed spends nothing');
  ok(spentWake({ now, ledger: L, queue: [7], wokenAt: now - 2 * H, unanswered: true }) === null, 'K111: a label start no run took spends nothing');
  const old = [{ kind: 'fire', at: now - (CLAIM_TTL_H + 1) * H, issue: 7, via: 'queue' }];
  ok(spentWake({ now, ledger: old, queue: [7], wokenAt: now - 9 * H }) === null && spentWake({ now, ledger: old, queue: [7], wokenAt: now - 9 * H, ended: true }) === 7, 'K111: a run that died (claim past its time-to-live) spends nothing, unless it said it ended');
  const bo = [{ kind: 'fire', at: now - 60e3, issue: 41, via: 'handoff', id: 20, seen: 5, rule: 'K064' }, { kind: 'fire', at: now - 50e3, issue: 7, via: 'queue', id: 21, seen: 5 }];
  ok(jobBacksOff(bo[0], bo[1], bo) && spentWake({ now, ledger: bo, queue: [7], wokenAt: now - H }) === null && spentWake({ now, ledger: [bo[1]], queue: [7], wokenAt: now - H }) === 7,
    'K111: a job receipt that backed off from a hand-off spends nothing');
  const ends = [{ user: { login: 'o', type: 'User' }, author_association: 'OWNER', created_at: new Date(now).toISOString(), body: `${ENDED_MARK}\nRun ended.\n${KEEP_MARK}[7,8] -->` },
    { user: { login: 'x', type: 'User' }, author_association: 'NONE', created_at: new Date(now).toISOString(), body: `${ENDED_MARK}\n${KEEP_MARK}[9] -->` },
    { user: { login: 'o', type: 'User' }, author_association: 'OWNER', created_at: new Date(now - 2 * H).toISOString(), body: `${ENDED_MARK}\n${KEEP_MARK}[10] -->` }];
  ok(keptBy({ ledger: L, comments: ends }).join() === '7,8' && keptBy({ ledger: [], comments: ends }).length === 0,
    'K111: a run keeps only what its own "Run ended" names, from an account that may write, after the newest start');
}
{
  // run end names the next item (ended --next): the finish event starts the next ranked item at once
  const L = [{ kind: 'fire', at: now - H, issue: 7, via: 'queue' }];
  const ends = [{ user: { login: 'o', type: 'User' }, author_association: 'OWNER', created_at: new Date(now).toISOString(), body: `${ENDED_MARK}\nRun ended.\n${NEXT_MARK}[12,9] -->` },
    { user: { login: 'x', type: 'User' }, author_association: 'NONE', created_at: new Date(now).toISOString(), body: `${ENDED_MARK}\n${NEXT_MARK}[3] -->` },
    { user: { login: 'o', type: 'User' }, author_association: 'OWNER', created_at: new Date(now - 2 * H).toISOString(), body: `${ENDED_MARK}\n${NEXT_MARK}[4] -->` }];
  ok(nextBy({ ledger: L, comments: ends }).join() === '12,9' && nextBy({ ledger: [], comments: ends }).length === 0,
    'run end names the next item: only the newest run\'s own "Run ended", by an account that may write, after the newest start, in the order named');
  const d = decide({ event: 'ended', claim: true, ledger: L, queue: [5, 9, 12], ended: true, next: [12, 9], now });
  ok(d.act === 'fire' && d.target === 12 && d.via === 'next' && /named its next item/.test(d.why), 'the job starts the item the ended run named next, before older queued wakes');
  const u = decide({ event: 'unlabeled', label: CLAIM, ledger: L, queue: [5, 9], next: [9], now });
  ok(u.act === 'fire' && u.target === 9 && u.via === 'next', 'and the same when the run took its own claim off');
  ok(decide({ event: 'ended', claim: true, ledger: L, queue: [5], ended: true, next: [30], now }).target === 5 && decide({ event: 'ended', claim: true, ledger: L, queue: [5], ended: true, now }).via === 'queue',
    'a named item that is not queued (closed, stopped) falls back to the oldest queued wake, as before');
  const capped = Array.from({ length: ISSUE_CAP }, (_, i) => ({ kind: 'fire', at: now - (i + 2) * 60e3, issue: 12, via: 'next' }));
  ok(decide({ event: 'ended', claim: true, ledger: [...capped, ...L], queue: [5, 12], ended: true, next: [12], now }).target === 5, 'a named item at its per-issue daily cap is passed over: the caps still bound a run that keeps naming the same item');
  const nexts = Array.from({ length: CHAIN_STOP + 4 }, (_, i) => ({ kind: 'fire', at: now - (50 - i) * 60e3, issue: 40 + i, via: 'next' }));
  ok(chainLength(nexts) === 0 && decide({ event: 'ended', claim: true, ledger: nexts, queue: [80], ended: true, next: [80], now }).act === 'fire',
    `runs started by a named next item neither extend a chain nor pause it, past ${CHAIN_STOP}`);
  const queued = Array.from({ length: CHAIN_STOP }, (_, i) => ({ kind: 'fire', at: now - (50 - i) * 60e3, issue: 40 + i, via: i % 2 ? 'next' : 'queue' }));
  ok(chainLength(queued) === CHAIN_STOP / 2 && decide({ event: 'ended', claim: true, ledger: Array.from({ length: CHAIN_STOP }, (_, i) => ({ kind: 'fire', at: now - (50 - i) * 60e3, issue: 40 + i, via: 'queue' })), queue: [80], ended: true, now }).act === 'pause',
    `a plain queue chain still pauses at ${CHAIN_STOP} (a next run between does not reset it)`);
  ok(nextArgs(null).next.length === 0 && nextArgs('12,#15', 1).next.join() === '12,15' && nextArgs('x', 1).error && nextArgs('', 1).error && nextArgs('0', 1).error && /STATE/.test(nextArgs('1', 1).error),
    '--next takes issue numbers only, never the STATE issue');
  ok(afterRun([5, 9], [9]).via === 'next' && afterRun([5, 9], []).target === 5, 'afterRun: the named item first, else the oldest');
  const p = payload({ repo: 'o/r', why: 'w', target: 1, stateIssue: 2 });
  ok(p.includes("work the owner's current plan ranks") && p.includes('--next <top planned open item>'), "the run is told to name only the plan's next item when it ends (K138)");
}

// --- the receipts the caps count -------------------------------------------------------------------
{
  const cs = [
    { user: bot, created_at: '2026-11-07T10:00:00Z', body: `${FIRE_MARK}{"issue":5,"event":"labeled"} -->\nRun started` },
    { user: { login: 'owner', type: 'User' }, created_at: '2026-11-07T10:30:00Z', body: `${FIRE_MARK}{"issue":5} -->\nforged` },
    { user: { login: 'github-actions', type: 'User' }, created_at: '2026-11-07T10:40:00Z', body: `${EMPTY_MARK}` },
    { user: bot, created_at: '2026-11-07T09:00:00Z', body: `${EMPTY_MARK}\nBackstop` },
    { user: bot, created_at: '2026-11-07T11:00:00Z', body: `${FIRE_MARK}{bad json -->\nRun started` },
    { user: bot, created_at: '2026-11-07T11:30:00Z', body: 'Run started without a marker' },
  ];
  const l = ledger(cs);
  ok(l.length === 3 && l[0].kind === 'empty' && l[1].issue === 5 && l[2].kind === 'fire' && l[2].issue === null, 'only the job\'s own marker comments count, oldest first; a person cannot post or forge a receipt, and a damaged receipt still counts');
}
ok(isState({ user: bot, body: `${STATE_MARK}\nState` }) && !isState({ user: { login: 'owner', type: 'User' }, body: STATE_MARK }) && !isState({ user: bot, body: STATE_MARK, pull_request: {} }), 'only an issue the job opened is the STATE issue: nobody can plant one');
ok(fireUrlOk('https://api.anthropic.com/v1/claude_code/routines/trig_01AbC/fire') && !fireUrlOk('https://evil.test/v1/claude_code/routines/trig_01/fire') && !fireUrlOk('https://api.anthropic.com/v1/claude_code/routines/trig_01/fire?x=1') && !fireUrlOk(''), 'the token goes only to a scheduled task\'s /fire endpoint');
ok(/#7/.test(payload({ repo: 'o/r', why: 'w', target: 7, stateIssue: 1 })) && /remove `coordinator-running` from #1 as the very last step/.test(payload({ repo: 'o/r', why: 'w', target: null, stateIssue: 1 })), 'the run is told the issue, the STATE issue and to release the claim last');

ok(guardNext({ level: 'OK', items: [{ number: 1, labels: [] }] }).next.join() === '1'
  && guardNext({ level: 'LOW', items: [{ number: 1, labels: [] }, { number: 2, labels: ['Now'] }] }).next.join() === '2'
  && guardNext({ level: 'OUT', items: [{ number: 2, labels: ['Now'] }] }).next.length === 0
  && guardNext({ level: 'LOW', items: [{ number: 3, labels: ['urgent'] }], top: ['urgent'] }).next.join() === '3', 'K118: the guard names every next item at OK, only top ones at LOW (labels the project may set), none at OUT');

// --- the job, end to end against stand-ins -------------------------------------------------------------
let commentId = 100, raceUsed = false, postAs = null, hideUsedOnce = 0, hideNewest = false, failAtUnclaim = null;   // hideNewest: the repository listing lags one comment behind
// raceUsed: another run's record lands just before this run's own
const issues = new Map();   // number -> { number, state, labels: [names], body, user, comments: [{ user, body, created_at }] }
const fires = [];
let rival = null, rivalBefore = false, rivalShift = 0;   // rival: a second start's receipt (or a function of the hand-off's comment giving it), written right after the next hand-off receipt (rivalBefore: dated just before it; rivalShift: dated this many ms after it)
let lateHandoff = null, lateFailed = false;   // K064: ms: a hand-off's claim and receipt, dated this long before the job's next receipt, land while the job decides (lateFailed: and its start is released with --failed before the job's receipt)
let listDown = 0, listAll = false;   // 1: the repository comment listing fails from the job's next receipt on; 2: failing now (listAll: every comment listing, the STATE issue's own too)
let taskFile = null;   // the receiving repository's .github/wake.json, when it has one
let listDownAtHandoff = false;   // #102: every comment listing fails from the next hand-off receipt on (listDown 2, listAll)
let repoListAsks = 0;   // #98: how often the repository-wide comment listing was read
const deleted = [];   // #102: ids of comments taken back (DELETE /issues/comments/<id>)
let fireStatus = 200;
const labelEvents = [];   // `<issue>:<label>` for each label GitHub would send a `labeled` event for
let labelsRefused = false;
let receiptAtClaim = null;   // receipts already on the issue at the moment its claim label was set
const add = (i) => { issues.set(i.number, { state: 'open', labels: [], comments: [], user: { login: 'owner', type: 'User' }, body: '', ...((i.labels || []).includes(WAKE) ? { wakeAt: new Date().toISOString() } : {}), ...i }); return issues.get(i.number); };
const view = (i) => ({ number: i.number, state: i.state, body: i.body, user: i.user, labels: i.labels.map((name) => ({ name })), html_url: `https://gh.test/o/r/issues/${i.number}` });
const ghHeads = [];
let rateCore = { remaining: 15000, limit: 15000, reset: Math.floor(Date.now() / 1000) + 1800 };   // K118: GitHub's hourly budget as the stand-in answers it
const perms = {};          // K065: login -> the permission endpoint's answer; a login not here is no collaborator (404); 'down' answers 500
const permAsks = [];       // each login whose permission was asked
const srv = createServer((q, res) => {
  let data = '';
  q.on('data', (c) => { data += c; });
  q.on('end', () => {
    const u = new URL(q.url, 'http://x');
    const send = (code, j) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(j)); };
    if (!u.pathname.endsWith('/fire')) ghHeads.push(q.headers);
    if (u.pathname === '/rate_limit') return send(200, { resources: { core: rateCore } });   // K118: the usage guard's free read
    if (u.pathname.endsWith('/fire')) { fires.push({ auth: q.headers.authorization, body: JSON.parse(data) }); return fireStatus === 200 ? send(200, { type: 'routine_fire', claude_code_session_id: `session_0${fires.length}`, claude_code_session_url: `https://claude.ai/code/session_0${fires.length}` }) : send(fireStatus, { error: 'x' }); }
    if (u.pathname === '/repos/o/r/issues' && q.method === 'GET') {
      if (u.searchParams.get('page') !== '1') return send(200, []);
      let l = [...issues.values()].sort((a, b) => a.number - b.number);
      if (u.searchParams.get('state') !== 'all') l = l.filter((i) => i.state === (u.searchParams.get('state') || 'open'));
      if (u.searchParams.get('labels')) l = l.filter((i) => i.labels.includes(u.searchParams.get('labels')));
      if (u.searchParams.get('creator')) l = l.filter((i) => i.user.login === u.searchParams.get('creator'));
      return send(200, l.map(view));
    }
    if (u.pathname === '/repos/o/r/issues' && q.method === 'POST') { const j = JSON.parse(data); const i = add({ number: Math.max(0, ...issues.keys()) + 1, body: j.body, labels: j.labels, user: bot }); return send(201, view(i)); }
    if (listDown === 2 && q.method === 'GET' && (u.pathname === '/repos/o/r/issues/comments' || (listAll && /\/comments$/.test(u.pathname)))) return send(500, { message: 'listing down' });
    if (u.pathname === '/repos/o/r/issues/comments') repoListAsks++;
    const dm = q.method === 'DELETE' && u.pathname.match(/^\/repos\/o\/r\/issues\/comments\/(\d+)$/);
    if (dm) { const id = Number(dm[1]); for (const x of issues.values()) x.comments = x.comments.filter((c) => c.id !== id); deleted.push(id); return send(204, {}); }
    if (u.pathname === '/repos/o/r/issues/comments') return send(200, u.searchParams.get('page') === '1' && u.searchParams.get('since') ? [...issues.values()].flatMap((i) => i.comments).sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)).slice(0, hideNewest ? -1 : undefined).filter((c) => { if (hideUsedOnce !== 2) return true; return !c.body.startsWith(USED_MARK); }).concat((hideUsedOnce === 2 ? (hideUsedOnce = 0, []) : [])) : []);
    const pm = u.pathname.match(/^\/repos\/o\/r\/collaborators\/([^/]+)\/permission$/);
    if (pm) { const login = decodeURIComponent(pm[1]); permAsks.push(login); return perms[login] === 'down' ? send(500, { message: 'down' }) : perms[login] ? send(200, { ...perms[login], user: { login } }) : send(404, { message: 'Not Found' }); }
    if (u.pathname === `/repos/o/r/contents/${RUN_TASK_FILE}`) return taskFile == null ? send(404, {}) : send(200, { content: Buffer.from(taskFile).toString('base64') });
    if (u.pathname === '/repos/o/r/pulls' || u.pathname.startsWith('/repos/o/r/commits')) return send(200, []);
    const m = u.pathname.match(/^\/repos\/o\/r\/issues\/(\d+)(\/comments|\/events|\/labels(?:\/([\w-]+))?)?$/);
    const i = m && issues.get(Number(m[1]));
    if (!i) return send(404, {});
    if (m[2] === '/events') return i.eventsDown ? send(500, {}) : send(200, u.searchParams.get('page') === '1' && i.wakeAt ? [{ event: 'labeled', label: { name: WAKE }, created_at: i.wakeAt }] : []);
    if (m[2] === '/comments' && q.method === 'GET') return send(200, u.searchParams.get('page') === '1' ? i.comments : []);
    if (m[2] === '/comments') { const body = JSON.parse(data).body; if (listDownAtHandoff && body.startsWith(HANDOFF_MARK)) { listDown = 2; listAll = true; listDownAtHandoff = false; } if (listDown === 1 && body.startsWith(FIRE_MARK)) listDown = 2; if (lateHandoff != null && body.startsWith(FIRE_MARK)) { const seen = Math.max(0, ...[...issues.values()].flatMap((x) => x.comments).filter((x) => x.body.startsWith(FIRE_MARK) || x.body.startsWith(HANDOFF_MARK)).map((x) => x.id)); i.labels = [...new Set([...i.labels, CLAIM])]; i.comments.push({ id: ++commentId, user: { login: 'owner', type: 'User' }, author_association: 'OWNER', body: `${HANDOFF_MARK}${JSON.stringify({ issue: 41, via: 'handoff', from: 'o/sender', seen, rule: HANDOFF_RULE })} -->\nStarting a run from inside.`, created_at: new Date(Date.now() - lateHandoff).toISOString() }); if (lateFailed) { const hid = commentId; i.comments.push({ id: ++commentId, user: { login: 'owner', type: 'User' }, author_association: 'OWNER', body: `${HANDOFF_FAIL_MARK}<!-- released ${JSON.stringify({ id: hid })} -->\nNot started from inside.`, created_at: new Date(Date.now() - 1000).toISOString() }); } lateHandoff = null; lateFailed = false; } if (raceUsed && body.startsWith(USED_MARK)) i.comments.push({ id: ++commentId, user: bot, body, created_at: new Date(Date.now() - 1).toISOString() }); const c = { id: ++commentId, user: bot, author_association: 'OWNER', ...(postAs || {}), body, created_at: new Date().toISOString() }; i.comments.push(c); if (hideUsedOnce === 1 && body.startsWith(USED_MARK)) hideUsedOnce = 2; if (rival && body.startsWith(HANDOFF_MARK)) { i.comments.push({ ...c, id: ++commentId, body: typeof rival === 'function' ? rival(c) : rival, ...(rivalBefore ? { created_at: new Date(Date.parse(c.created_at) - 1).toISOString() } : rivalShift ? { created_at: new Date(Date.parse(c.created_at) + rivalShift).toISOString() } : {}) }); rival = null; } return send(201, c); }
    if (m[2]?.startsWith('/labels') && q.method === 'DELETE') { if (!i.labels.includes(m[3])) return send(404, {}); if (m[3] === CLAIM) failAtUnclaim = i.comments.some((c) => c.body.startsWith(FAIL_MARK)); i.labels = i.labels.filter((x) => x !== m[3]); return send(200, []); }
    if (m[2]?.startsWith('/labels')) { if (labelsRefused === 'error') return send(500, {}); if (labelsRefused === 'lost') { i.labels = [...new Set([...i.labels, ...JSON.parse(data).labels])]; return send(500, {}); } if (labelsRefused) return send(200, []); const add = JSON.parse(data).labels; if (add.includes(WAKE) && !i.labels.includes(WAKE)) i.wakeAt = new Date().toISOString(); labelEvents.push(...add.filter((x) => !i.labels.includes(x)).map((x) => `${i.number}:${x}`)); if (add.includes(CLAIM)) receiptAtClaim = i.comments.filter((c) => c.body.startsWith(FIRE_MARK)).length; i.labels = [...new Set([...i.labels, ...add])]; return send(200, i.labels.map((name) => ({ name }))); }
    if (q.method === 'PATCH') { const j = JSON.parse(data); if (j.state) i.state = j.state; if (j.labels) i.labels = j.labels; return send(200, view(i)); }
    return send(200, view(i));
  });
});
await new Promise((d) => srv.listen(0, '127.0.0.1', d));
const base = `http://127.0.0.1:${srv.address().port}`;
const tool = join(new URL('..', import.meta.url).pathname, '.harness/tools/wake.mjs');
const URL_OK = `${base}/v1/claude_code/routines/trig_01ABC/fire`;
const run = (args, env = {}) => new Promise((d) => execFile(process.execPath, [tool, ...args], { env: { ...process.env, GITHUB_API_URL: base, GH_TOKEN: 't', WAKE_FIRE_BASE: base, WAKE_ROUTINE_URL: URL_OK, WAKE_ROUTINE_TOKEN: 'sk-test', WAKE_DAILY_CAP: '', GITHUB_ACTIONS: 'true', ...env } }, (e, stdout, stderr) => d({ code: e ? e.code : 0, out: stdout + stderr })));
const fire = (event, issue, label, env) => run(['fire', '--repo', 'o/r', '--event', event, ...(issue ? ['--issue', String(issue)] : []), ...(label ? ['--label', label] : [])], env);

add({ number: 1, labels: [WAKE], body: 'please look' });
ok((await fire('labeled', 1, WAKE, { GITHUB_ACTIONS: '' })).code === 1 && fires.length === 0, 'fire runs only in Actions: its receipts must be the job\'s own');
ok((await fire('labeled', 1, WAKE, { WAKE_ROUTINE_URL: 'https://evil.test/fire' })).code === 1 && fires.length === 0, 'a URL that is not a /fire endpoint is refused before any call');
const r1 = await fire('labeled', 1, WAKE);
const st = [...issues.values()].find((i) => i.user.login === 'github-actions[bot]');
ok(r1.code === 0 && fires.length === 1 && fires[0].auth === 'Bearer sk-test' && /#1/.test(fires[0].body.text) && st && st.body.includes(STATE_MARK), 'the first wake opens the STATE issue and starts one run, telling it the issue');
ok(st.labels.includes(CLAIM) && st.comments.at(-2).body.startsWith(FIRE_MARK) && /session_01/.test(st.comments.at(-1).body) && /Coordinator run started: https:\/\/claude\.ai\/code\/session_01/.test(issues.get(1).comments.at(-1).body), 'the claim is set and the session link is posted as the receipt, on the STATE issue and on the woken issue');
add({ number: 3, labels: [WAKE] });
const r2 = await fire('labeled', 3, WAKE);
ok(r2.code === 0 && fires.length === 1 && /a run is on/.test(r2.out), 'a second wake while the run is on starts nothing');
st.labels = st.labels.filter((x) => x !== CLAIM); issues.get(1).labels = [];   // the run handled #1 and ended
const r3 = await fire('unlabeled', st.number, CLAIM);
ok(r3.code === 0 && fires.length === 2 && /#3/.test(fires[1].body.text) && st.labels.includes(CLAIM), 'the run ending starts the next run for the wake still queued');
st.labels = []; issues.get(3).labels = [];
st.labels = [STATE]; st.state = 'closed';
const r4 = await fire('workflow_dispatch');
ok(r4.code === 0 && fires.length === 3 && st.state === 'open' && [...issues.values()].filter((i) => i.body.includes(STATE_MARK)).length === 1, 'a closed STATE issue is reopened, never replaced: closing it does not reset the count');
st.labels = []; fireStatus = 500;
add({ number: 9, labels: [WAKE] });
const r5 = await fire('labeled', 9, WAKE);
ok(r5.code === 1 && !st.labels.includes(CLAIM) && st.comments.at(-1).body.startsWith(FAIL_MARK) && st.comments.at(-2).body.startsWith(FIRE_MARK) && /No coordinator run started/.test(issues.get(9).comments.at(-1).body) && issues.get(9).labels.includes(WAKE), 'a failed fire was counted before it was tried, releases the claim, is marked failed, says so on the issue, keeps the wake label, and fails the job');
fireStatus = 200;
const r6 = await fire('labeled', 9, WAKE, { WAKE_DAILY_CAP: '3' });
ok(r6.code === 0 && fires.length === 4 && /capped|cap is reached/.test(r6.out + issues.get(9).comments.at(-1).body), 'with the cap lowered to 3 and 3 runs today, the wake is capped and the issue is told');
{
  // an agent rewrites the STATE body without its marker and moves the receipts' issue out of reach:
  // the count is read from the whole repository, so the cap still holds on the new STATE issue
  st.body = 'rewritten'; st.labels = [CLAIM];
  const busy = await fire('labeled', 9, WAKE);
  ok(busy.code === 0 && fires.length === 4 && /a run is on/.test(busy.out), 'a STATE issue stripped of its marker while a run holds the claim makes no room for a second run');
  st.labels = [];
  const r = await fire('labeled', 9, WAKE, { WAKE_DAILY_CAP: '3' });
  const fresh = [...issues.values()].filter((i) => i.body.includes(STATE_MARK));
  ok(r.code === 0 && fires.length === 4 && fresh.length === 1 && fresh[0].number !== st.number && /cap is reached/.test(r.out), 'a STATE issue stripped of its marker is replaced, but the receipts are counted repository-wide, so the cap still holds');
  for (const i of issues.values()) i.comments = i.comments.filter((c) => !c.body.startsWith(FIRE_MARK) && !c.body.startsWith(FAIL_MARK));
  st.body = STATE_MARK; issues.delete(fresh[0].number);
}
st.labels = []; issues.get(9).labels = [];
const r7 = await fire('schedule');
ok(r7.code === 0 && fires.length === 4 && st.comments.at(-1).body.startsWith(EMPTY_MARK), 'the backstop with no wake and no stale work writes one empty mark and starts no run');
await fire('schedule'); await fire('schedule');
const r8 = await fire('schedule');
ok(r8.code === 0 && /rests/.test(r8.out) && st.labels.includes(BACKSTOP_OFF) && st.comments.filter((c) => c.body.startsWith(EMPTY_MARK)).length === EMPTY_STOP, 'after three empty days the backstop rests (a label) and stops writing and starting');
{
  // an admin account edits a receipt so it no longer reads as one: it still counts
  const edited = ledger([{ user: bot, created_at: '2026-11-07T10:00:00Z', updated_at: '2026-11-07T11:00:00Z', body: `${FAIL_MARK}\nnothing to see` }]);
  ok(edited.length === 1 && edited[0].kind === 'fire', 'an edited job comment with a wake mark counts as a run, whatever mark it carries now: the job never edits its own');
  for (const m of [FIRE_MARK, EMPTY_MARK, STUCK_MARK, START_MARK, USED_MARK, HANDOFF_FAIL_MARK.replace('handoff-', '')]) {
    const e = ledger([{ user: bot, created_at: '2026-11-07T10:00:00Z', updated_at: '2026-11-07T11:00:00Z', body: `${m}{} -->` }]);
    ok(e.length === 1 && e[0].via === 'edited', `an edited job comment starting ${m.trim()} counts as a run`);
  }
}
{
  // K094: the second reviewer (another job under the same bot account) edits its own comment; it is no run, and a
  // run that died holding the claim still counts as dead after CLAIM_TTL_H (seen on a product repository, 5 Dec 2026)
  const t0 = Date.parse('2026-12-05T05:14:00Z');
  const review = { user: bot, created_at: '2026-12-05T08:24:00Z', updated_at: '2026-12-05T11:18:00Z', body: '<!-- harness-review {"runs":[]} -->\n**Second reviewer**' };
  const quoted = { user: bot, created_at: '2026-12-05T08:30:00Z', updated_at: '2026-12-05T11:20:00Z', body: `review of wake.mjs\n\`${FIRE_MARK}{} -->\`` };
  const receipt = { user: bot, created_at: new Date(t0).toISOString(), body: `${FIRE_MARK}{"issue":893,"via":"label"} -->` };
  const led = ledger([receipt, review, quoted]);
  ok(led.length === 1 && led[0].via === 'label', 'an edited job comment with no wake mark at its start (a review, a quoted mark) is no run');
  const d = decide({ event: 'handoff', issue: { number: 1154, open: true, labels: [WAKE], isState: false }, claim: true, ledger: led, queue: [1154], now: Date.parse('2026-12-05T12:22:00Z') });
  ok(d.act === 'fire' && d.clearClaim === true, `a claim older than ${CLAIM_TTL_H} h is dead though the reviewer edited its comment since: the hand-off starts the run (got ${d.act}: ${d.why})`);
}
{
  // a run by hand re-arms the backstop and lifts a pause, wherever those labels sit
  st.labels.push(PAUSED);
  const h = await fire('workflow_dispatch');
  ok(h.code === 0 && !st.labels.includes(PAUSED) && !st.labels.includes(BACKSTOP_OFF), 'a run started by hand lifts the pause and re-arms the backstop');
  st.labels = [];
}
{
  // K057: with WAKE_START=label nothing outside GitHub is called; the claim label is the start
  const LABEL = { WAKE_START: 'label', WAKE_ROUTINE_URL: '', WAKE_ROUTINE_TOKEN: '', WAKE_DAILY_CAP: '' };
  ok(startByLabel('label') && !startByLabel(' label ') && startByLabel('Label') && !startByLabel('') && !startByLabel(undefined) && !startByLabel('labels') && !startByLabel('true'), 'only the one word switches the start to the label, in any case, as the workflow reads it');
  for (const i of issues.values()) { if (!isState(view(i))) i.labels = i.labels.filter((x) => x !== WAKE); i.comments = []; }
  st.labels = [];
  add({ number: 40, labels: [WAKE], body: 'by label' });
  const before = fires.length, at = labelEvents.length;
  receiptAtClaim = null;
  const r = await fire('labeled', 40, WAKE, LABEL);
  const marks = st.comments.map((c) => c.body);
  ok(r.code === 0 && fires.length === before && st.labels.includes(CLAIM) && labelEvents.slice(at).join() === `${st.number}:${CLAIM}`, 'label start: no /fire call, no URL and no token needed; the claim label is set once, which is the event the task listens for');
  ok(receiptAtClaim === 1 && marks.findIndex((b) => b.startsWith(FIRE_MARK)) === 0 && marks.some((b) => b.startsWith(START_MARK)) && issues.get(40).comments.some((c) => /signalled/.test(c.body)) && ledger(st.comments).filter((e) => e.kind === 'fire').length === 1, 'label start: the receipt is already on the STATE issue when the claim label is set, so no run starts uncounted; it counts like any run and the woken issue is told');
  const started = () => run(['started', '--repo', 'o/r'], { GITHUB_ACTIONS: '', WAKE_REREAD_MS: '1' });
  const okd = await started();
  ok(okd.code === 0 && /^WAKE-START: OK/m.test(okd.out) && st.comments.filter((c) => c.body.startsWith(USED_MARK)).length === 1, 'label start: a run the job signalled is told it may work, and its start is recorded as taken on the STATE issue');
  {
    // one start, one run: the claim set again by anyone (after the run ended, or while it works) starts nothing that works
    const second = await started();
    ok(second.code === 4 && /^WAKE-START: REFUSED/m.test(second.out) && /already took/.test(second.out), 'label start: a second run on the same receipt is refused while the claim is held');
    st.labels = []; st.labels = [CLAIM];
    const readded = await started();
    ok(readded.code === 4 && /^WAKE-START: REFUSED/m.test(readded.out) && st.comments.filter((c) => c.body.startsWith(USED_MARK)).length === 1, 'label start: the claim label put back within the window by anyone but the job is refused: the receipt was spent');
    const keep = st.comments;
    st.comments = keep.filter((c) => !c.body.startsWith(USED_MARK));
    raceUsed = true;
    const raced = await started();
    raceUsed = false;
    ok(raced.code === 4 && /another run took this start first/.test(raced.out), 'label start: of two runs racing for one receipt, only the one whose record is the oldest works');
    // the job's fresh, unspent receipt without the claim on the STATE issue (taken off, or set on another issue) lets nothing work
    st.comments = keep.filter((c) => !c.body.startsWith(USED_MARK)); st.labels = []; issues.get(40).labels.push(CLAIM);
    const noClaim = await started();
    ok(noClaim.code === 4 && /does not carry/.test(noClaim.out) && !st.comments.some((c) => c.body.startsWith(USED_MARK)), 'label start: a fresh receipt without the claim on the STATE issue is refused and spends nothing');
    issues.get(40).labels = issues.get(40).labels.filter((x) => x !== CLAIM); st.labels = [CLAIM];
    // a rival's older record that the first listing does not show yet is still found: the run reads again
    st.comments = keep.filter((c) => !c.body.startsWith(USED_MARK));
    raceUsed = true; hideUsedOnce = 1;
    const lagRace = await started();
    raceUsed = false; hideUsedOnce = 0;
    ok(lagRace.code === 4 && /another run took this start first/.test(lagRace.out), 'label start: a listing that lags is read again, so an older record from a racing run still wins');
    // a run whose own record would not count (its account cannot write) may not work: it could take the start again and again
    st.comments = keep.filter((c) => !c.body.startsWith(USED_MARK));
    postAs = { user: { login: 'reader', type: 'User' }, author_association: 'NONE' };
    const reader = await started();
    postAs = null;
    ok(reader.code === 4 && /could not be recorded/.test(reader.out), 'label start: a run that cannot leave a record that counts is refused');
    // a stranger's comment on a public repository is no record: it cannot refuse the run
    st.comments = keep.filter((c) => !c.body.startsWith(USED_MARK));
    issues.get(40).comments.push({ id: 5, user: { login: 'stranger', type: 'User' }, author_association: 'NONE', body: `${USED_MARK}\nx`, created_at: new Date().toISOString() });
    const stranger = await started();
    ok(stranger.code === 0 && /^WAKE-START: OK/m.test(stranger.out), 'label start: a marked comment from an account that cannot write to the repository refuses nothing');
    issues.get(40).comments = issues.get(40).comments.filter((c) => c.id !== 5);
    // a listing that lags behind the run's own comment does not waste the start
    st.comments = keep.filter((c) => !c.body.startsWith(USED_MARK));
    hideNewest = true;
    const lag = await started();
    hideNewest = false;
    ok(lag.code === 0 && /^WAKE-START: OK/m.test(lag.out) && (await started()).code === 4, 'label start: a listing that does not show the run\'s own record yet still lets that run work, once');
    st.comments = keep;
  }
  const again = await fire('labeled', 40, WAKE, LABEL);
  ok(again.code === 0 && labelEvents.length === at + 1 && /a run is on/.test(again.out), 'label start: while the claim is held, a second wake sets no second label');
  st.labels = []; st.comments = [];
  labelsRefused = true;
  const bad = await fire('labeled', 40, WAKE, LABEL);
  labelsRefused = false;
  ok(bad.code === 1 && st.comments.some((c) => c.body.startsWith(FAIL_MARK)) && failStreak(ledger(st.comments)) === 1, 'label start: a label GitHub did not confirm is a failed start, recorded and counted');
  st.labels = []; st.comments = []; issues.get(40).comments = [];
  labelsRefused = 'error';
  const lost = await fire('labeled', 40, WAKE, LABEL);
  labelsRefused = false;
  ok(lost.code === 1 && !st.labels.includes(CLAIM) && failStreak(ledger(st.comments)) === 1 && issues.get(40).comments.some((c) => /No coordinator run started/.test(c.body)), 'label start: a label GitHub refuses with an error is a failed start too: recorded, counted, no claim left, the woken issue told');
  {
    // GitHub set the label but its answer was lost: a run may already be starting. The failure is on record
    // before the claim goes, so that run is refused and none works without a claim.
    st.labels = []; st.comments = []; issues.get(40).comments = []; failAtUnclaim = null;
    labelsRefused = 'lost';
    const gone = await fire('labeled', 40, WAKE, LABEL);
    labelsRefused = false;
    st.labels = [CLAIM];   // as the run that the lost label started would still see it for a moment
    const late = await started();
    ok(gone.code === 1 && failAtUnclaim === true && failStreak(ledger(st.comments)) === 1 && late.code === 4 && /not a start/.test(late.out), 'label start: when the label was set but its answer lost, the failure is recorded before the claim is removed, and the run it started is refused');
    st.labels = []; st.comments = []; issues.get(40).comments = [];
  }
  {
    // a claim label set by anyone but the job has no receipt: that run must not work, so the caps hold
    st.labels = [CLAIM]; st.comments = [];
    const forged = await started();
    ok(forged.code === 4 && /^WAKE-START: REFUSED/m.test(forged.out), 'label start: a claim label with no receipt from the job is refused, whoever set it');
    st.comments = [{ user: { login: 'owner', type: 'User' }, body: `${FIRE_MARK}{"issue":40,"via":"label","sig":""} -->\nStarting a run.`, created_at: new Date().toISOString() }];
    ok((await started()).code === 4, 'label start: a receipt a person posted does not count');
    const M = 60000, f = (min, kind = 'fire') => ({ kind, at: now - min * M, issue: 40 });
    ok(startOk({ ledger: [f(1)], stateClaimed: true, now }).ok && !startOk({ ledger: [f(1)], stateClaimed: false, now }).ok
      && !startOk({ ledger: [f(START_WINDOW_MIN + 1)], stateClaimed: true, now }).ok && !startOk({ ledger: [f(2), f(1, 'fail')], stateClaimed: true, now }).ok
      && !startOk({ ledger: [], stateClaimed: true, now }).ok && startOk({ ledger: [f(3, 'fail'), f(1)], stateClaimed: true, now }).ok
      && !startOk({ ledger: [f(1)], stateClaimed: true, used: 1, now }).ok
      && !startOk({ ledger: [{ ...f(1), at: now - 3000, id: 50 }, { kind: 'fire', at: now - 2000, issue: 7, via: 'handoff', id: 51 }], stateClaimed: true, now }).ok
      && startOk({ ledger: [{ ...f(1), at: now - 3000, id: 50 }, { kind: 'fire', at: now - 2000, issue: 7, via: 'handoff', id: 51, seen: 49 }], stateClaimed: true, now }).issue === 40
      && !startOk({ ledger: [{ ...f(1), at: now - 3000, id: 50 }, { kind: 'fire', at: now - 2000, issue: 7, via: 'handoff', id: 51, seen: 50 }], stateClaimed: true, now }).ok
      && !startOk({ ledger: [f(2), { kind: 'fire', at: now - 1000, issue: 7, via: 'handoff' }], stateClaimed: true, now }).ok
      && !startOk({ ledger: [{ ...f(0), at: now - START_WINDOW_MIN * 60000 - 20000 }], stateClaimed: true, now }).ok
      && usedSince([{ id: 2, user: bot, body: `${USED_MARK}\nx`, created_at: new Date(now).toISOString() }, { id: 1, author_association: 'OWNER', body: `${USED_MARK}\nx`, created_at: new Date(now).toISOString() }, { id: 3, user: bot, body: `${USED_MARK}\nold`, created_at: new Date(now - 5 * M).toISOString() }, { id: 4, user: bot, body: 'no mark', created_at: new Date(now).toISOString() }, { id: 0, author_association: 'CONTRIBUTOR', user: { type: 'User' }, body: `${USED_MARK}\nx`, created_at: new Date(now).toISOString() }], now).map((c) => c.id).join() === '1,2',
      `label start: only a claim on the STATE issue with the job's own start receipt as its newest, at most ${START_WINDOW_MIN} minutes old and not yet taken by a run, lets a run work`);
    {
      // K095: startUnanswered, pure
      const W = (START_WINDOW_MIN + 2) * M, at = now - W, iso = (t) => new Date(t).toISOString();
      const led = [{ kind: 'fire', at, issue: 40, via: 'label' }];
      const sig = { id: 1, user: bot, body: `${START_MARK}\nRun signalled.`, created_at: iso(at) };
      const used = { id: 2, author_association: 'OWNER', user: { login: 'o', type: 'User' }, body: `${USED_MARK}\nRun started.`, created_at: iso(at + M) };
      const forged = { id: 3, author_association: 'CONTRIBUTOR', user: { login: 'x', type: 'User' }, body: `${USED_MARK}\nRun started.`, created_at: iso(at + M) };
      ok(startUnanswered({ ledger: led, comments: [sig], now }) && startUnanswered({ ledger: led, comments: [sig, forged], now })
        && !startUnanswered({ ledger: led, comments: [sig, used], now }) && !startUnanswered({ ledger: led, comments: [], now })
        && !startUnanswered({ ledger: led, comments: [sig], now: at + START_WINDOW_MIN * M }) && !startUnanswered({ ledger: [{ ...led[0], via: 'handoff' }], comments: [sig], now })
        && !startUnanswered({ ledger: [], comments: [sig], now }) && !startUnanswered({ ledger: led, comments: [{ ...sig, user: { login: 'o', type: 'User' } }], now }),
      'K095: a start is unanswered only when the job signalled it by label, its window (plus a minute) is over, and no account that may write took it; a hand-off\'s start never is');
      const L = [{ kind: 'fire', at: now - H, issue: 40 }];
      const d = decide({ event: 'handoff', issue: woke(), claim: true, ledger: L, unanswered: true, now });
      ok(d.act === 'fire' && d.clearClaim === true && decide({ event: 'handoff', issue: woke(), claim: true, ledger: L, now }).act === 'none'
        && decide({ event: 'labeled', label: WAKE, issue: woke(), claim: true, ledger: L, unanswered: true, now }).act === 'none'
        && decide({ event: 'schedule', claim: true, ledger: L, unanswered: true, queue: [5], now }).act === 'none',
        'K095: for a hand-off an unanswered label start\'s claim is a dead run\'s at once; the job\'s own wake and backstop still wait CLAIM_TTL_H, so a trigger that never fires does not spend the caps on new dead starts');
    }
    {
      // K100: runEnded and the `ended` event, pure
      const at = now - H, iso = (t) => new Date(t).toISOString();
      const L = [{ kind: 'fire', at, issue: 40, via: 'label' }];
      const end = { id: 9, author_association: 'OWNER', user: { login: 'o', type: 'User' }, body: `${ENDED_MARK}\nRun ended.`, created_at: iso(at + M) };
      const stranger = { ...end, author_association: 'CONTRIBUTOR', user: { login: 'x', type: 'User' } };
      const before = { ...end, created_at: iso(at - M) };
      const reader = { ...end, author_association: 'COLLABORATOR', user: { login: 'r', type: 'User' } };
      ok(runEnded({ ledger: L, comments: [end] }) && !runEnded({ ledger: L, comments: [stranger] }) && !runEnded({ ledger: L, comments: [before] }) && !runEnded({ ledger: L, comments: [{ ...end, created_at: iso(at) }] })
        && !runEnded({ ledger: [], comments: [end] }) && !runEnded({ ledger: L, comments: [reader] }) && runEnded({ ledger: L, comments: [reader], writers: new Set(['r']) })
        && !runEnded({ ledger: L, comments: [{ ...end, body: `Run ended.\n${ENDED_MARK}` }] }),
      'K100: a run has ended only when an account that may write posted "Run ended" in a later second than the newest start; a stranger, a reader, an older or same-second comment or a quoted mark never ends it');
      ok(askFor([end, reader]).join() === 'r', 'K100: a collaborator\'s "Run ended" has its real permission read first');
      const q = decide({ event: 'ended', claim: true, ledger: L, queue: [5], ended: true, now });
      ok(q.act === 'fire' && q.clearClaim === true && q.target === 5 && q.via === 'queue', 'K100: "Run ended" with a queued wake clears the claim and starts the next run for it');
      const r = decide({ event: 'ended', claim: true, ledger: L, queue: [], ended: true, now });
      ok(r.act === 'release' && r.clearClaim === true && decide({ event: 'ended', claim: false, ledger: L, queue: [], ended: true, now }).act === 'none',
        'K100: "Run ended" with nothing queued only takes the claim off (and does nothing when it is already off)');
      ok(decide({ event: 'ended', claim: true, ledger: L, queue: [5], ended: false, now }).act === 'none'
        && decide({ event: 'labeled', label: WAKE, issue: woke(), claim: true, ledger: L, now }).act === 'none'
        && decide({ event: 'labeled', label: WAKE, issue: woke(), claim: true, ledger: L, ended: true, now }).clearClaim === true
        && decide({ event: 'schedule', claim: true, ledger: L, queue: [5], ended: true, now }).act === 'fire',
      'K100: with no "Run ended" since the newest start the claim holds; with one, any later wake or the backstop treats it as released');
    }
    st.labels = []; st.comments = [];
  }
  {
    // #102: a run whose own "started" record cannot be checked (its author's permission read fails) is refused, and the
    // record is taken back, so the start is not spent when the same read works a moment later
    st.labels = []; st.comments = []; issues.get(40).comments = []; issues.get(40).labels = [WAKE];
    const signalled = await fire('labeled', 40, WAKE, LABEL), del0 = deleted.length;
    postAs = { user: { login: 'run-member', type: 'User' }, author_association: 'MEMBER' }; perms['run-member'] = 'down';
    const unread = await started();
    perms['run-member'] = { permission: 'write', role_name: 'write' };
    const works = await started();
    postAs = null; delete perms['run-member'];
    ok(signalled.code === 0 && unread.code === 4 && /by an account that may write/.test(unread.out) && deleted.length === del0 + 1 && works.code === 0 && /^WAKE-START: OK/m.test(works.out)
      && st.comments.filter((c) => c.body.startsWith(USED_MARK)).length === 1,
    '#102: a "started" record whose author\'s permission cannot be read is taken back with the refusal, so the start stays for a run that can be checked');
    st.labels = []; st.comments = []; issues.get(40).comments = []; issues.get(40).labels = [WAKE];
  }
  {
    // K064 (harness-kit#90): the job decided with no claim on; before its receipt landed, a hand-off decided too,
    // claimed, wrote its receipt, kept its start after its settle time and started its run. The job's receipt
    // lands more than the settle time later: the job backs off, so only the hand-off's run works.
    st.labels = []; st.comments = []; issues.get(40).comments = [];
    const at = labelEvents.length;
    lateHandoff = HANDOFF_SETTLE_MS + 2000;
    const late = await fire('labeled', 40, WAKE, LABEL);
    const labelRun = await started();
    ok(late.code === 0 && /backed off/.test(late.out) && labelEvents.length === at && st.labels.includes(CLAIM) && st.comments.some((c) => c.body.startsWith(BACKOFF_MARK)) && !st.comments.some((c) => c.body.startsWith(START_MARK))
      && /run another project started is on/.test(issues.get(40).comments.at(-1).body) && issues.get(40).labels.includes(WAKE)
      && labelRun.code === 4 && /hand-off, which starts its own run/.test(labelRun.out) && !st.comments.some((c) => c.body.startsWith(USED_MARK)),
    'label start (K064): a job receipt that lands more than the settle time after a hand-off that kept its start backs off: it leaves the claim alone, sets no label, starts nothing, and the label run the hand-off\'s claim began is refused: one working run');
    // the same moment the other way round: the hand-off claimed first and then yielded to this receipt (written
    // within its settle time). The job must not back off then, or no run works and the claim waits 6 hours.
    st.labels = []; st.comments = []; issues.get(40).comments = [];
    lateHandoff = 3000;
    const same = await fire('labeled', 40, WAKE, LABEL);
    const jobRun = await started();
    ok(same.code === 0 && !/backed off/.test(same.out) && labelEvents.slice(at).join() === `${st.number}:${CLAIM}` && st.comments.some((c) => c.body.startsWith(START_MARK)) && !st.comments.some((c) => c.body.startsWith(BACKOFF_MARK))
      && jobRun.code === 0 && /^WAKE-START: OK/m.test(jobRun.out),
    'label start (K064): a hand-off that claimed first and yielded to the job\'s receipt within its settle time does not make the job back off: the job sets the claim again and its run works');
    // /fire: the same back-off, and no call to the task
    st.labels = []; st.comments = []; issues.get(40).comments = [];
    const before = fires.length;
    lateHandoff = HANDOFF_SETTLE_MS + 2000;
    const asks0 = repoListAsks;
    const lateFire = await fire('labeled', 40, WAKE);
    ok(repoListAsks - asks0 === 1, '#98: the job reads the repository-wide listing once, for its decision and caps; its back-off reads the STATE issue\'s own comments');
    ok(lateFire.code === 0 && /backed off/.test(lateFire.out) && fires.length === before && st.labels.includes(CLAIM) && st.comments.some((c) => c.body.startsWith(BACKOFF_MARK)),
      '/fire (K064): the job backs off the same way: no call to the task, and the claim stays with the hand-off\'s run');
    // the hand-off's start failed and was released before the job's receipt: the job must start (in /fire mode
    // it set the claim itself, and backing off would leave that claim with no run behind it for 6 hours)
    st.labels = []; st.comments = []; issues.get(40).comments = [];
    lateHandoff = HANDOFF_SETTLE_MS + 2000; lateFailed = true;
    const released = await fire('labeled', 40, WAKE);
    ok(released.code === 0 && !/backed off/.test(released.out) && fires.length === before + 1 && !st.comments.some((c) => c.body.startsWith(BACKOFF_MARK)),
      '/fire (K064): a hand-off start released before the job\'s receipt keeps nothing: the job starts its run');
    // the receipts cannot be read back after the job's receipt: it may hide a hand-off that kept its start, so the
    // job fails closed: no call, its receipt marked failed, the claim left as it is, the job red
    // only the repository-wide listing fails: the STATE issue's own comments show the hand-off, so the job backs off
    st.labels = []; st.comments = []; issues.get(40).comments = [];
    lateHandoff = HANDOFF_SETTLE_MS + 2000; listDown = 1;
    const half = await fire('labeled', 40, WAKE, { WAKE_REREAD_MS: '1' });
    listDown = 0;
    ok(half.code === 0 && /backed off/.test(half.out) && fires.length === before + 1 && st.comments.some((c) => c.body.startsWith(BACKOFF_MARK)),
      '/fire (K064): when only the repository-wide listing fails, the job reads the STATE issue\'s own comments, finds the hand-off and backs off');
    st.labels = []; st.comments = []; issues.get(40).comments = [];
    lateHandoff = HANDOFF_SETTLE_MS + 2000; listDown = 1; listAll = true;
    const blind = await fire('labeled', 40, WAKE, { WAKE_REREAD_MS: '1' });
    listDown = 0; listAll = false;
    const blindL = ledger(st.comments);
    ok(blind.code === 1 && fires.length === before + 1 && st.labels.includes(CLAIM) && blindL.at(-1).kind === 'fail' && failStreak(blindL) === 1 && /could not be read back/.test(issues.get(40).comments.at(-1).body) && issues.get(40).labels.includes(WAKE),
      '/fire (K064): a job that cannot read the receipts back after its own fails closed: no call to the task, its receipt marked failed, the claim left alone, the wake label kept');
    st.labels = []; st.comments = []; issues.get(40).comments = [];
    lateHandoff = HANDOFF_SETTLE_MS + 2000; listDown = 1; listAll = true;
    const at2 = labelEvents.length;
    const blindLabel = await fire('labeled', 40, WAKE, { ...LABEL, WAKE_REREAD_MS: '1' });
    listDown = 0; listAll = false;
    ok(blindLabel.code === 1 && labelEvents.length === at2 && (await started()).code === 4,
      'label start (K064): the same blind read-back sets no claim label, and the run the hand-off\'s claim began is refused');
    st.labels = []; st.comments = []; issues.get(40).comments = []; issues.get(40).labels = [WAKE];
  }
  ok((await fire('labeled', 40, WAKE, { ...LABEL, WAKE_START: 'yes' })).code === 1, 'any other value of WAKE_START still needs the /fire URL and token');
  issues.get(40).labels = []; st.labels = []; st.comments = [];
}
const s = JSON.parse((await run(['status', '--repo', 'o/r'])).out);
ok(s.state === st.number && s.emptyStreak === 0 && s.cap === DAILY_CAP && s.claim.length === 0 && s.failStreak === 0, 'status shows what the next decision reads');

// --- the hand-off between projects (K056): the same decision, started from inside a session ---------
{
  const person = { login: 'owner', type: 'User' };
  const it = woke(5, { labels: [] });
  const d = decide({ event: 'handoff', issue: it, now });
  ok(d.act === 'fire' && d.target === 5 && d.via === 'handoff' && decide({ event: 'handoff', now }).act === 'fire' && decide({ event: 'handoff', now }).target === null, 'a hand-off from another project starts a run, for its issue or for the queue as it stands');
  ok(decide({ event: 'handoff', issue: it, claim: true, ledger: [fireAt(1)], now }).act === 'none' && decide({ event: 'handoff', issue: it, paused: true, now }).act === 'none'
    && decide({ event: 'handoff', issue: woke(5, { labels: [STOPPED] }), now }).act === 'none' && decide({ event: 'handoff', issue: woke(5, { open: false }), now }).act === 'none',
  'a hand-off starts nothing while a run is on, while wakes are paused, for a stopped issue or for a closed one: one run at a time and every stop hold');
  ok(decide({ event: 'handoff', issue: it, ledger: Array.from({ length: DAILY_CAP }, (_, i) => fireAt((i + 1) * 23 / DAILY_CAP, 100 + i)), now }).act === 'capped'
    && decide({ event: 'handoff', issue: it, ledger: Array.from({ length: ISSUE_CAP }, (_, i) => fireAt(i + 1, 5)), now }).act === 'capped'
    && decide({ event: 'handoff', issue: it, ledger: [fireAt(5), { kind: 'fail', at: now - 5 * H + 1 }, fireAt(4), { kind: 'fail', at: now - 4 * H + 1 }, fireAt(3), { kind: 'fail', at: now - 3 * H + 1 }], now }).act === 'pause',
  'a hand-off is under the same caps and the same stop after failed starts as a wake label: none of them changed');
  const writer = { user: person, author_association: 'OWNER' }, stranger = { user: { login: 'passer-by', type: 'User' }, author_association: 'NONE' };
  const l = ledger([
    { ...writer, id: 11, created_at: '2026-11-07T10:00:00Z', body: `${HANDOFF_MARK}{"issue":5,"via":"handoff","from":"o/s"} -->\nStarting` },
    { ...writer, created_at: '2026-11-07T10:01:00Z', body: `${HANDOFF_FAIL_MARK}\nNot started` },
    { ...writer, author_association: 'COLLABORATOR', created_at: '2026-11-07T10:02:00Z', updated_at: '2026-11-07T11:00:00Z', body: `${HANDOFF_MARK}{"issue":6} -->\nedited later` },
    { ...writer, created_at: '2026-11-07T10:03:00Z', body: `${FIRE_MARK}{"issue":7} -->\nforged` },
    { ...writer, created_at: '2026-11-07T10:04:00Z', body: `${HANDOFF_MARK}null -->` },
  ], { writers: new Set(['owner']) });
  ok(l.length === 4 && l[0].kind === 'fire' && l[0].via === 'handoff' && l[0].issue === 5 && l[0].id === 11 && l[1].kind === 'fail' && l[2].issue === 6 && l[3].issue === null && failStreak(l.slice(0, 2)) === 1,
    'a hand-off receipt by an account that may write here counts as a run, its failed start as a failed start, a damaged one still counts, and nobody can forge the job\'s own receipt');
  const flood = ledger([...Array.from({ length: DAILY_CAP }, (_, i) => ({ ...stranger, created_at: new Date(now - (i + 1) * 60e3).toISOString(), body: `${HANDOFF_MARK}{} -->` })),
    ...[1, 2, 3].flatMap((i) => [{ ...stranger, created_at: new Date(now - i * H).toISOString(), body: `${HANDOFF_MARK}{} -->` }, { ...stranger, created_at: new Date(now - i * H + 1000).toISOString(), body: `${HANDOFF_FAIL_MARK}` }]),
    { user: person, created_at: new Date(now - 5000).toISOString(), body: `${HANDOFF_MARK}{} -->` }]);
  ok(flood.length === 0 && decide({ event: 'labeled', label: WAKE, issue: woke(), ledger: flood, now }).act === 'fire', 'a stranger\'s comments on a public repository count for nothing: they can neither use a cap up nor pause the wakes');
  {
    // K065 (#88): an association is no write check. A member of the owning organization, or an outside
    // collaborator with read or triage, counts only once GitHub's permission endpoint says write or more.
    const member = { user: { login: 'org-reader', type: 'User' }, author_association: 'MEMBER' };
    const pairs = [3, 2, 1].flatMap((i) => [{ ...member, id: 200 + 2 * i, created_at: new Date(now - i * H).toISOString(), body: `${HANDOFF_MARK}{"issue":5} -->` }, { ...member, id: 201 + 2 * i, created_at: new Date(now - i * H + 1000).toISOString(), body: HANDOFF_FAIL_MARK }]);
    const read = ledger(pairs), granted = ledger(pairs, { writers: new Set(['org-reader']) });
    ok(read.length === 0 && decide({ event: 'labeled', label: WAKE, issue: woke(), ledger: read, now }).act === 'fire'
      && granted.length === 6 && decide({ event: 'labeled', label: WAKE, issue: woke(), ledger: granted, now }).act === 'pause',
    'K065: three receipt and fail pairs from a member who may only read leave the decision at fire, not pause; the same pairs from a member with write still pause the wakes');
    const outside = pairs.map((c) => ({ ...c, author_association: 'COLLABORATOR' })), stranger2 = pairs.map((c) => ({ ...c, author_association: 'NONE' }));
    ok(ledger(outside).length === 0 && ledger(outside, { writers: new Set(['org-reader']) }).length === 6 && ledger(stranger2, { writers: new Set(['org-reader']) }).length === 0
      && ledger(pairs.map((c) => ({ ...c, author_association: 'OWNER' }))).length === 6,
    'K065: an outside collaborator counts only with write; the owner needs no permission read; an author GitHub lists as neither is never asked into the count');
    ok(mayWrite({ role_name: 'write' }) && mayWrite({ role_name: 'maintain', permission: 'write' }) && mayWrite({ role_name: 'admin' }) && mayWrite({ permission: 'write' })
      && !mayWrite({ role_name: 'triage', permission: 'read' }) && !mayWrite({ role_name: 'read', permission: 'read' }) && !mayWrite({ permission: 'none' }) && !mayWrite(null)
      && mayWrite({ role_name: 'release-manager', permission: 'write' }) && mayWrite({ role_name: 'custom', permission: 'read', user: { permissions: { push: true } } }) && !mayWrite({ role_name: 'auditor', permission: 'read', user: { permissions: { pull: true, triage: true, push: false } } }),
    'K065: write, maintain and admin may write; triage, read, none and an unread answer may not; a custom role is judged by its base role');
    ok(askFor([...pairs, ...outside, { ...member, user: { login: 'chatty', type: 'User' }, body: 'no mark' }, { ...member, user: { login: 'app[bot]', type: 'Bot' }, body: HANDOFF_MARK },
      { user: { login: 'own', type: 'User' }, author_association: 'OWNER', body: HANDOFF_MARK }, { user: { login: 'passer', type: 'User' }, author_association: 'NONE', body: HANDOFF_MARK },
      { user: { login: 'runner', type: 'User' }, author_association: 'COLLABORATOR', body: `${USED_MARK}\nx` }]).join() === 'org-reader,runner',
    'K065: only members and collaborators who wrote a mark that counts are asked, each once; the owner, an App, a stranger and an unmarked comment are not');
    const used = (login, assoc) => ({ id: 1, user: { login, type: 'User' }, author_association: assoc, body: `${USED_MARK}\nx`, created_at: new Date(now).toISOString() });
    ok(usedSince([used('org-reader', 'MEMBER')], now).length === 0 && usedSince([used('org-reader', 'MEMBER')], now, new Set(['org-reader'])).length === 1
      && writes(used('o', 'OWNER')) && writes({ user: { type: 'Bot' } }) && !writes(used('org-reader', 'COLLABORATOR')) && writes(used('org-reader', 'COLLABORATOR'), new Set(['org-reader'])),
    'K065: a run\'s "started" record by a member or collaborator who may only read spends no start; with write it does');
    const calls = [];
    const fake = async (m, path) => { calls.push(path); const login = decodeURIComponent(path.split('/')[5]); if (login === 'gone') { const e = new Error('404'); e.status = 404; throw e; } if (login === 'down') { const e = new Error('500'); e.status = 500; throw e; } return { permission: login === 'w' ? 'write' : 'read', role_name: login === 'w' ? 'write' : 'triage' }; };
    const c = (login) => ({ user: { login, type: 'User' }, author_association: 'MEMBER', body: HANDOFF_MARK });
    const got = await writersOf('o/k065', [c('w'), c('w'), c('t'), c('gone')], fake), again = await writersOf('o/k065', [c('w'), c('t')], fake), asks = calls.length;
    let threw = null;
    try { await writersOf('o/k065', [c('down')], fake); } catch (e) { threw = e.message; }
    ok([...got].join() === 'w' && [...again].join() === 'w' && asks === 3 && calls[0] === '/repos/o/k065/collaborators/w/permission' && /could not be read/.test(threw || ''),
      'K065: the permission is read once per author (no collaborator is no writer), and a refused read throws: no decision on an unread count');
  }
  const hf = (id, s, via = 'handoff') => ({ kind: 'fire', id, at: now + s * 1000, via });
  ok(keepsStart(2, [hf(2, 0)]) && keepsStart(2, [hf(2, 0), hf(3, 1)]) && !keepsStart(3, [hf(2, 0), hf(3, 1)]) && !keepsStart(3, [hf(2, 0), hf(3, 0)]) && keepsStart(2, [hf(2, 0), hf(3, 0)])
    && !keepsStart(2, [hf(2, 0), hf(3, 1, 'label')]) && !keepsStart(2, [hf(1, -1, 'queue'), hf(2, 0)]) && !keepsStart(2, []),
  'two starts written at the same moment: the earliest hand-off receipt keeps the run, a hand-off always yields to the job, and one that cannot read its own receipt back starts nothing');
  {
    // K064: one rule for the job and the hand-off. h: a hand-off receipt (id 20, read up to 10); j: a job receipt.
    const S = HANDOFF_SETTLE_MS;
    const h = { kind: 'fire', via: 'handoff', id: 20, at: now, seen: 10, rule: HANDOFF_RULE };
    const j = (id, ms, seen, via = 'label') => ({ kind: 'fire', via, id, at: now + ms, seen });
    ok(jobBacksOff(h, j(30, S + 1, 15)) && !jobBacksOff(h, j(30, S, 15)) && !jobBacksOff(h, j(30, 3000, 15)) && !jobBacksOff(h, j(15, -2000, 9))
      && jobBacksOff(h, j(9, -2000, 5)) && !jobBacksOff(h, j(30, S + 1, 20)) && !jobBacksOff(h, j(30, S + 1, null)) && !jobBacksOff({ ...h, rule: null }, j(30, S + 1, 15))
      && !jobBacksOff(h, j(30, S + 1, 15, 'handoff')) && !jobBacksOff(h, { ...j(30, S + 1, 15), kind: 'fail' }),
    'K064: the job backs off from a hand-off it had not read only when the hand-off read the job\'s receipt or wrote its own more than the settle time before; never from one it read, and receipts from before K064 never back it off');
    const kept = [h, j(30, S + 1000, 15)], same = [h, j(30, 3000, 15)];
    ok(keepsStart(20, kept) && !keepsStart(20, same) && !keepsStart(20, [h, j(30, S + 1000, null)]) && !keepsStart(20, [h, j(30, S + 1000, 25)]),
      'K064: a hand-off keeps its start against a job receipt that came after its settle time (the job backs off), and still yields to one within it, to one from before K064, and to one whose job read it');
    const M = 60000, at = now + 2 * S;
    ok(!startOk({ ledger: kept, stateClaimed: true, now: at }).ok && /hand-off/.test(startOk({ ledger: kept, stateClaimed: true, now: at }).why)
      && startOk({ ledger: same, stateClaimed: true, now: at }).ok
      && startOk({ ledger: [h, j(30, S + 1000, null)], stateClaimed: true, now: at }).ok
      && startOk({ ledger: [...kept, j(40, 5 * M, 30)], stateClaimed: true, now: now + 6 * M }).ok,
    'K064: `started` refuses the run a backed-off job receipt would start, judged from the receipts alone (before the job\'s note lands), still passes a job receipt the hand-off yielded to, and the next job receipt that read them starts again');
    // GitHub gives comment times in whole seconds. For every pair of real write times (100 ms steps): a job
    // receipt the hand-off cannot have read (written after its read) makes the job back off, and one the rule
    // says the hand-off yields to was already written when it read. So the two never disagree.
    const sec = (ms) => Math.floor(ms / 1000) * 1000;
    let agree = true;
    for (let hr = 0; hr < 1000; hr += 100) for (let jr = hr; jr < hr + HANDOFF_READ_MS + 3000; jr += 100) {
      const backs = jobBacksOff({ ...h, at: sec(now + hr) }, j(30, sec(now + jr) - now, 15));
      const read = now + hr + HANDOFF_READ_MS;   // the earliest moment the hand-off reads the receipts
      if (now + jr >= read && !backs) agree = false;   // possibly unread by the hand-off, so it kept: the job must back off
    }
    ok(agree && HANDOFF_READ_MS >= HANDOFF_SETTLE_MS + 1000, 'K064: with whole-second times the hand-off reads only after every job receipt the rule makes it yield to exists, so a receipt it missed always backs the job off');
    const fail = (id, released) => ({ kind: 'fail', via: 'handoff', id, released, at: now + 9000 });
    ok(!jobBacksOff(h, j(30, S + 1, 15), [fail(25, 20)]) && jobBacksOff(h, j(30, S + 1, 15), [fail(35, 20)]) && jobBacksOff(h, j(30, S + 1, 15), [fail(25, 19)])
      && startOk({ ledger: [h, fail(25, 20), j(30, S + 1, 15)], stateClaimed: true, now: at }).ok && !startOk({ ledger: [h, j(30, S + 1, 15), fail(35, 20)], stateClaimed: true, now: at }).ok,
    'K064: a hand-off start released (--failed) before the job\'s receipt keeps nothing, so the job starts and its run works; released after it, the job had already backed off and the released claim starts the next run');
  }
  ok(chainLength([{ ...fireAt(9, 7), via: 'queue' }, { ...fireAt(5, 8), via: 'handoff' }]) === 0, 'a hand-off is an outside wake: it ends a chain of runs that only started each other');
  ok(runTaskOf('{"runTask":"trig_01AbC"}') === 'trig_01AbC' && runTaskOf('{"runTask":"https://evil.test/fire"}') === null && runTaskOf('{}') === null && runTaskOf('not json') === null, 'the run task is a scheduled task id from the receiving repository, nothing else');
  const fireD = { act: 'fire', why: 'w' }, open = woke(5, { labels: [] });
  ok(handoffPlan(fireD, { task: 'trig_1', issue: open }).say === 'START' && handoffPlan(fireD, { task: 'trig_1', issue: open }).label === false && handoffPlan(fireD, { task: 'trig_1' }).claim === true, 'START claims and sets no wake label: the run is started here, not by the label');
  ok(handoffPlan(fireD, { task: null, issue: open }).say === 'QUEUED' && handoffPlan(fireD, { task: null }).say === 'NOTHING', 'a repository that names no run task gets the label to wait on, or nothing when no issue was named');
  ok(handoffPlan({ act: 'none', why: 'a run is on' }, { task: 'trig_1', issue: open }).label === true && handoffPlan({ act: 'capped', why: 'c' }, { task: 'trig_1', issue: open }).say === 'QUEUED'
    && handoffPlan({ act: 'pause', why: 'p' }, { task: 'trig_1', issue: open }).claim === false && handoffPlan({ act: 'stop-item', why: 's' }, { task: 'trig_1', issue: open }).label === false
    && handoffPlan({ act: 'none', why: 'stopped' }, { task: 'trig_1', issue: woke(5, { labels: [STOPPED] }) }).say === 'NOTHING',
  'refused, a hand-off leaves the wake label for the run that is on or the next start; it never sets a stop and never labels a stopped issue');
}
{
  const handoff = (args, env) => run(['handoff', '--repo', 'o/r', ...args], { GITHUB_ACTIONS: '', HANDOFF_READ_MS: '0', ...env });
  const before = fires.length, marks = (m) => st.comments.filter((c) => c.body.startsWith(m)).length;
  add({ number: 21, body: 'answered: the sender waits on this' });
  const n0 = await handoff(['--issue', '21', '--from', 'o/sender']);
  ok(n0.code === 0 && /HANDOFF: QUEUED .*names no coordinator-run task/.test(n0.out) && issues.get(21).labels.includes(WAKE) && !st.labels.includes(CLAIM) && marks(HANDOFF_MARK) === 0, 'a repository that names no run task: the wake label is set and waits; no claim, no receipt');
  issues.get(21).labels = [];
  const byHand = await handoff(['--issue', '21', '--task', 'trig_01SENDER', '--dry']), badTask = await handoff(['--issue', '21', '--task', 'https://evil.test/fire', '--dry']);
  taskFile = '{"runTask":"trig_01RECV"}';
  const own = await handoff(['--issue', '21', '--task', 'trig_01SENDER', '--dry']);
  ok(/would START trig_01SENDER/.test(byHand.out) && /HANDOFF: QUEUED/.test(badTask.out) && /would START trig_01RECV/.test(own.out), 'the sender may name the run task only while the receiver names none, and only as a task id: the receiver\'s own file wins');
  const dry = await handoff(['--issue', '21', '--dry']);
  ok(/HANDOFF: DRY would START trig_01RECV/.test(dry.out) && !/HANDOFF: START/.test(dry.out) && !st.labels.includes(CLAIM) && marks(HANDOFF_MARK) === 0, '--dry prints the decision under its own word, never the START line a session obeys, and writes nothing');
  const h1 = await handoff(['--issue', '21', '--from', 'o/sender']);
  ok(h1.code === 0 && /HANDOFF: START trig_01RECV \(o\/r #21\)/.test(h1.out.trim().split('\n').at(-1)) && /with this id and no text/.test(h1.out) && !/hint:/.test(h1.out) && st.labels.includes(CLAIM) && st.comments.at(-1).body.startsWith(HANDOFF_MARK) && /o\/sender/.test(st.comments.at(-1).body)
    && fires.length === before && !issues.get(21).labels.includes(WAKE), 'START: the claim and the receipt are written first, the last line names the task for fire_trigger, and no outside /fire call is made');
  // K057: in a project that starts by label, this claim fires the label trigger too; the hand-off starts its own run
  const byLabel = await run(['started', '--repo', 'o/r'], { GITHUB_ACTIONS: '', WAKE_REREAD_MS: '1' });
  ok(byLabel.code === 4 && /^WAKE-START: REFUSED .*hand-off/m.test(byLabel.out) && !st.comments.some((c) => c.body.startsWith(USED_MARK)) && st.labels.includes(CLAIM),
    'label start: a run the hand-off\'s claim label started is refused and writes nothing, so a hand-off is one working run (the one fire_trigger starts)');
  add({ number: 22 });
  const h2 = await handoff(['--issue', '22']);
  ok(/HANDOFF: QUEUED a run is on/.test(h2.out) && issues.get(22).labels.includes(WAKE) && marks(HANDOFF_MARK) === 1, 'a second hand-off while that run is on starts nothing: its wake label waits for the run\'s end (one run at a time)');
  ok(/HANDOFF: NOTHING no hand-off start is open/.test((await handoff(['--issue', '22', '--failed', 'another sender'])).out) && st.labels.includes(CLAIM), '--failed for another item releases nothing: the claim of the run that is on stays');
  const f = await handoff(['--issue', '21', '--failed', 'fire_trigger refused: not allowed']);
  ok(/HANDOFF: QUEUED the start failed/.test(f.out) && !st.labels.includes(CLAIM) && st.comments.at(-1).body.startsWith(HANDOFF_FAIL_MARK) && issues.get(21).labels.includes(WAKE), 'a start that failed releases the claim, is marked failed and leaves the wake label for the next start');
  ok(/HANDOFF: NOTHING no hand-off start is open/.test((await handoff(['--failed', 'again'])).out) && marks(HANDOFF_FAIL_MARK) === 1, '--failed releases only a start a hand-off claimed: a second call does nothing');
  // the receiver lowered its cap: a session cannot read its Actions variable, so its file carries the number
  const fires24 = () => [...issues.values()].flatMap((i) => i.comments).filter((c) => c.body.startsWith(FIRE_MARK) || c.body.startsWith(HANDOFF_MARK)).length;
  taskFile = JSON.stringify({ runTask: 'trig_01RECV', dailyCap: fires24() });
  const cap = await handoff(['--issue', '22']);
  taskFile = JSON.stringify({ runTask: 'trig_01RECV', dailyCap: fires24() + 1 });
  const under = await handoff(['--issue', '22', '--dry']);
  taskFile = '{"runTask":"trig_01RECV"}';
  ok(/HANDOFF: QUEUED the daily cap is reached/.test(cap.out) && marks(HANDOFF_MARK) === 1 && /would START/.test(under.out) && capOf('{"dailyCap":500}') === DAILY_CAP && capOf('nope') === DAILY_CAP && capOf('{"dailyCap":3}') === 3,
    'hand-off starts count against the same daily cap as the job\'s runs, and a cap the receiver lowered in its file holds for hand-offs too (lower only)');
  issues.get(22).labels = [STOPPED];
  ok(/HANDOFF: NOTHING #22 is stopped/.test((await handoff(['--issue', '22'])).out) && !issues.get(22).labels.includes(WAKE), 'a stopped issue is never labelled or started for');
  {
    // K095: a label start that no run took holds the claim only for its window, not CLAIM_TTL_H: a hand-off then starts
    const clean = () => { for (const i of issues.values()) i.comments = i.comments.filter((c) => ![HANDOFF_MARK, HANDOFF_FAIL_MARK, FIRE_MARK, USED_MARK, START_MARK].some((m) => c.body.startsWith(m))); };
    clean();
    const ago = (m) => new Date(Date.now() - m * 60000).toISOString();
    const signal = (m) => st.comments.push({ id: ++commentId, user: bot, body: `${FIRE_MARK}{"issue":9,"via":"label","sig":""} -->\nStarting a run (wake label).`, created_at: ago(m) }, { id: ++commentId, user: bot, body: `${START_MARK}\nRun signalled.`, created_at: ago(m) });
    st.labels = [CLAIM]; issues.get(21).labels = [];
    signal(START_WINDOW_MIN + 5);
    const dead = await handoff(['--issue', '21', '--dry']);
    st.comments.push({ id: ++commentId, user: { login: 'owner', type: 'User' }, author_association: 'OWNER', body: `${USED_MARK}\nRun started (label start).`, created_at: ago(START_WINDOW_MIN + 4) });
    const taken = await handoff(['--issue', '21', '--dry']);
    clean(); signal(START_WINDOW_MIN - 5);
    const young = await handoff(['--issue', '21', '--dry']);
    clean(); st.comments.push({ id: ++commentId, user: bot, body: `${FIRE_MARK}{"issue":9,"via":"label","sig":""} -->\nStarting a run (wake label).`, created_at: ago(START_WINDOW_MIN + 5) });
    const viaFire = await handoff(['--issue', '21', '--dry']);
    ok(/would START/.test(dead.out) && /QUEUED a run is on/.test(taken.out) && /QUEUED a run is on/.test(young.out) && /QUEUED a run is on/.test(viaFire.out),
      'K095: a label start no run took within its window leaves a dead claim and a hand-off starts at once; one a run took, one still inside its window, and a /fire start still hold the claim');
    // the job's own path: a wake label while that dead label start's claim is on clears it and signals a new start
    clean(); st.labels = [CLAIM]; signal(START_WINDOW_MIN + 5); issues.get(21).labels = [WAKE];
    const LABEL = { WAKE_START: 'label', WAKE_ROUTINE_URL: '', WAKE_ROUTINE_TOKEN: '', WAKE_DAILY_CAP: '' };
    const receiptsBefore = st.comments.filter((c) => c.body.startsWith(FIRE_MARK)).length;
    const jobDead = await fire('labeled', 21, WAKE, LABEL);
    const noNew = st.comments.filter((c) => c.body.startsWith(FIRE_MARK)).length === receiptsBefore && st.labels.includes(CLAIM);
    const thenHand = await handoff(['--issue', '21', '--dry']);
    ok(jobDead.code === 0 && noNew && /a run is on/.test(jobDead.out) && /would START/.test(thenHand.out),
      'K095: the wake job itself starts no new label start over an unanswered one (no dead starts spending the caps), while a hand-off then starts at once');
    st.labels = []; issues.get(21).labels = []; issues.get(22).labels = [STOPPED]; clean();
  }
  {
    // K103: a receiver that starts by label: a hand-off calls no task, sets no claim and writes no receipt; it wakes the item again and the job starts
    const strip = () => { for (const i of issues.values()) i.comments = i.comments.filter((c) => ![HANDOFF_MARK, HANDOFF_FAIL_MARK, FIRE_MARK, USED_MARK, START_MARK].some((m) => c.body.startsWith(m))); };
    strip(); st.labels = []; issues.get(21).labels = [WAKE];
    const fileBefore = taskFile;
    taskFile = '{"runTask":"trig_01RECV","start":"label"}';
    ok(labelStartOf(taskFile) && !labelStartOf('{"runTask":"trig_01RECV"}') && !labelStartOf('{"start":"LABEL"}') && !labelStartOf('nope'), 'K103: only "start": "label" in the receiver\'s own file marks a label start');
    const fireD2 = { act: 'fire', why: 'w', target: 21 }, open21 = { number: 21, open: true, isState: false, labels: [] };
    ok(handoffPlan(fireD2, { task: 'trig_1', issue: open21, byLabel: true }).rewake === true && handoffPlan(fireD2, { task: 'trig_1', issue: open21, byLabel: true }).claim === false && handoffPlan(fireD2, { task: 'trig_1', byLabel: true }).say === 'NOTHING'
      && handoffPlan({ act: 'none', why: 'a run is on' }, { task: 'trig_1', issue: open21, byLabel: true }).rewake === undefined, 'K103: a label-start receiver is woken again, never claimed; with no issue named nothing; a run that is on still only queues');
    const evDry = labelEvents.length;
    const dryL = await handoff(['--issue', '21', '--task', 'trig_01SENDER', '--dry']);
    ok(/HANDOFF: DRY would wake #21 again/.test(dryL.out) && !/START/.test(dryL.out) && issues.get(21).labels.includes(WAKE) && labelEvents.length === evDry, 'K103: --dry says it would wake, names no task, writes nothing');
    const evBefore = labelEvents.filter((e) => e === `21:${WAKE}`).length;
    const hl = await handoff(['--issue', '21', '--from', 'o/sender', '--task', 'trig_01SENDER']);
    ok(hl.code === 0 && /HANDOFF: QUEUED .*starts by label/.test(hl.out.trim().split('\n').at(-1)) && !/START/.test(hl.out) && !st.labels.includes(CLAIM) && marks(HANDOFF_MARK) === 0
      && issues.get(21).labels.includes(WAKE) && labelEvents.filter((e) => e === `21:${WAKE}`).length === evBefore + 1,
      'K103: the hand-off removes and sets `wake` again (one labeled event for the job), with no claim, no receipt and no task to call, even when the sender names one');
    const LBL = { WAKE_START: 'label', WAKE_ROUTINE_URL: '', WAKE_ROUTINE_TOKEN: '', WAKE_DAILY_CAP: '' };
    const job = await fire('labeled', 21, WAKE, LBL);
    const took = await run(['started', '--repo', 'o/r'], { GITHUB_ACTIONS: '', WAKE_REREAD_MS: '1' });
    ok(job.code === 0 && st.labels.includes(CLAIM) && st.comments.some((c) => c.body.startsWith(FIRE_MARK)) && took.code === 0 && /^WAKE-START: OK/m.test(took.out),
      'K103: the job that event wakes claims, writes its receipt, and the run its claim label starts is accepted');
    taskFile = fileBefore; strip(); st.labels = []; issues.get(21).labels = [];
  }
  {
    // the wake job writes its own receipt in the same moment: the hand-off yields and starts nothing
    for (const i of issues.values()) i.comments = i.comments.filter((c) => !c.body.startsWith(HANDOFF_MARK) && !c.body.startsWith(HANDOFF_FAIL_MARK) && !c.body.startsWith(FIRE_MARK));
    st.labels = []; issues.get(21).labels = [];
    rival = `${FIRE_MARK}{"issue":9,"via":"label","sig":""} -->\nStarting a run (wake label).`;
    const lost = await handoff(['--issue', '21']);
    ok(/HANDOFF: QUEUED another start was written at the same moment/.test(lost.out) && !/HANDOFF: START/.test(lost.out) && issues.get(21).labels.includes(WAKE) && st.labels.includes(CLAIM), 'two starts at the same moment: the hand-off that does not keep the run starts nothing, leaves the claim with the other and queues its item');
    // K057: in a label project that job receipt's claim started a run; the hand-off that yielded must not refuse it
    const jobRun = await run(['started', '--repo', 'o/r'], { GITHUB_ACTIONS: '', WAKE_REREAD_MS: '1' });
    ok(jobRun.code === 0 && /^WAKE-START: OK/m.test(jobRun.out), 'label start: a hand-off that yielded to a job receipt written after its own does not refuse the job\'s run');
    st.labels = []; issues.get(21).labels = [];
    for (const i of issues.values()) i.comments = i.comments.filter((c) => !c.body.startsWith(HANDOFF_MARK) && !c.body.startsWith(FIRE_MARK) && !c.body.startsWith(USED_MARK));
  }
  {
    // K057: the same yield with the job's receipt dated just before the hand-off's (written while it settled, unread when it decided)
    rivalBefore = true;
    rival = `${FIRE_MARK}{"issue":9,"via":"label","sig":""} -->\nStarting a run (wake label).`;
    const lost2 = await handoff(['--issue', '21']);
    const jobRun2 = await run(['started', '--repo', 'o/r'], { GITHUB_ACTIONS: '', WAKE_REREAD_MS: '1' });
    rivalBefore = false;
    ok(/HANDOFF: QUEUED another start/.test(lost2.out) && jobRun2.code === 0 && /^WAKE-START: OK/m.test(jobRun2.out), 'label start: a hand-off that yielded to a job receipt dated just before its own, unread when it decided, does not refuse the job\'s run');
    st.labels = []; issues.get(21).labels = [];
    for (const i of issues.values()) i.comments = i.comments.filter((c) => !c.body.startsWith(HANDOFF_MARK) && !c.body.startsWith(FIRE_MARK) && !c.body.startsWith(USED_MARK));
  }
  {
    // K057: the job's receipt is written, the hand-off reads it before the job's claim lands and keeps its
    // start (fire_trigger); the job's claim then starts a label run, which must not work as well
    st.comments.push({ id: ++commentId, user: bot, author_association: 'OWNER', body: `${FIRE_MARK}{"issue":9,"via":"label","sig":""} -->\nRun signalled (wake label).`, created_at: new Date(Date.now() - 1000).toISOString() });
    const kept = await handoff(['--issue', '21']);
    const labelRun = await run(['started', '--repo', 'o/r'], { GITHUB_ACTIONS: '', WAKE_REREAD_MS: '1' });
    ok(/HANDOFF: START/.test(kept.out) && labelRun.code === 4 && /hand-off, which starts its own run/.test(labelRun.out) && !st.comments.some((c) => c.body.startsWith(USED_MARK)),
      'label start: a hand-off that read the job\'s receipt and kept its start leaves the job\'s label run refused: one working run');
    st.labels = []; issues.get(21).labels = [];
    for (const i of issues.values()) i.comments = i.comments.filter((c) => !c.body.startsWith(HANDOFF_MARK) && !c.body.startsWith(FIRE_MARK) && !c.body.startsWith(USED_MARK));
  }
  {
    // K064, the hand-off's side: a job receipt that did not read this hand-off lands after its settle time (the
    // job backs off): the hand-off keeps its start, the label run is refused, and a failed start is still released
    rivalShift = HANDOFF_SETTLE_MS + 1000;
    rival = (c) => `${FIRE_MARK}${JSON.stringify({ issue: 9, via: 'label', sig: '', seen: c.id - 1 })} -->\nStarting a run (wake label).`;
    const keep = await handoff(['--issue', '21']);
    rivalShift = 0;
    const labelRun = await run(['started', '--repo', 'o/r'], { GITHUB_ACTIONS: '', WAKE_REREAD_MS: '1' });
    ok(/HANDOFF: START/.test(keep.out) && JSON.parse(st.comments.find((c) => c.body.startsWith(HANDOFF_MARK)).body.slice(HANDOFF_MARK.length).split(' -->')[0]).rule === HANDOFF_RULE
      && labelRun.code === 4 && /hand-off, which starts its own run/.test(labelRun.out),
    'K064: a hand-off keeps its start against a job receipt written after its settle time, names the rule in its receipt, and the run the job\'s claim would begin is refused');
    const rel = await handoff(['--issue', '21', '--failed', 'refused']), led21 = ledger(st.comments);
    ok(/HANDOFF: QUEUED the start failed/.test(rel.out) && !st.labels.includes(CLAIM) && led21.find((e) => e.kind === 'fail').released === led21.find((e) => e.via === 'handoff').id,
      'K064: that start, failed, is released although a job receipt came after it: the job backed off, so no claim is left with no run behind it');
    st.labels = []; issues.get(21).labels = [];
    for (const i of issues.values()) i.comments = i.comments.filter((c) => !c.body.startsWith(HANDOFF_MARK) && !c.body.startsWith(HANDOFF_FAIL_MARK) && !c.body.startsWith(FIRE_MARK) && !c.body.startsWith(USED_MARK));
    // within its settle time it still yields to a job receipt that carries `seen`, and the job's run works
    rivalShift = 3000;
    rival = (c) => `${FIRE_MARK}${JSON.stringify({ issue: 9, via: 'label', sig: '', seen: c.id - 1 })} -->\nStarting a run (wake label).`;
    const yieldK = await handoff(['--issue', '21']);
    rivalShift = 0;
    const jobRun = await run(['started', '--repo', 'o/r'], { GITHUB_ACTIONS: '', WAKE_REREAD_MS: '1' });
    ok(/HANDOFF: QUEUED another start/.test(yieldK.out) && jobRun.code === 0 && /^WAKE-START: OK/m.test(jobRun.out),
      'K064: within its settle time a hand-off still yields to the job\'s receipt, and the job\'s run works');
    st.labels = []; issues.get(21).labels = [];
    for (const i of issues.values()) i.comments = i.comments.filter((c) => !c.body.startsWith(HANDOFF_MARK) && !c.body.startsWith(FIRE_MARK) && !c.body.startsWith(USED_MARK));
  }
  {
    // #98: the repository-wide listing lags one comment behind. A job receipt that did not read this hand-off lands
    // inside its settle time; only the STATE issue's own comments show it, and the hand-off must yield to it
    const strip = () => { for (const i of issues.values()) i.comments = i.comments.filter((c) => ![HANDOFF_MARK, HANDOFF_FAIL_MARK, FIRE_MARK, USED_MARK].some((m) => c.body.startsWith(m))); };
    strip(); st.labels = []; issues.get(21).labels = [];
    rivalShift = 3000; hideNewest = true;
    rival = (c) => `${FIRE_MARK}${JSON.stringify({ issue: 9, via: 'label', sig: '', seen: c.id - 1 })} -->\nStarting a run (wake label).`;
    const lag = await handoff(['--issue', '21']);
    rivalShift = 0; hideNewest = false;
    ok(/HANDOFF: QUEUED another start/.test(lag.out) && !/HANDOFF: START/.test(lag.out) && issues.get(21).labels.includes(WAKE),
      '#98: a hand-off reads its read-back from the STATE issue\'s own comments: a job receipt inside its settle time that the repository-wide listing does not show yet still makes it yield');
    strip(); st.labels = []; issues.get(21).labels = [];
    // #98 (from #99's review): --failed after a job claimed and wrote its receipt, which the repository-wide listing
    // does not show yet: the claim is the job's run's, so nothing is released
    const h = await handoff(['--issue', '21']);
    const hid = st.comments.find((c) => c.body.startsWith(HANDOFF_MARK))?.id;
    st.comments.push({ id: ++commentId, user: bot, author_association: 'OWNER', body: `${FIRE_MARK}${JSON.stringify({ issue: 9, via: 'label', sig: '', seen: hid })} -->\nStarting a run (wake label).`, created_at: new Date(Date.now() + 1000).toISOString() });
    hideNewest = true;
    const rel = await handoff(['--issue', '21', '--failed', 'refused']);
    hideNewest = false;
    ok(/HANDOFF: START/.test(h.out) && /HANDOFF: NOTHING no hand-off start is open/.test(rel.out) && st.labels.includes(CLAIM) && !st.comments.some((c) => c.body.startsWith(HANDOFF_FAIL_MARK)),
      '#98: --failed reads the STATE issue\'s own comments after the read wait: a job start written after the hand-off\'s keeps its claim, unseen in the repository-wide listing or not');
    strip(); st.labels = []; issues.get(21).labels = [];
    // #102: the read-back after the receipt fails (every listing down): the start is released by a fail mark naming its
    // own receipt and the item queued; the claim stays (it may be another start's) and the next decision releases it
    listDownAtHandoff = true;
    const blind = await handoff(['--issue', '21'], { WAKE_REREAD_MS: '1' });
    listDown = 0; listAll = false; listDownAtHandoff = false;
    const ledB = ledger(st.comments), mineB = ledB.find((e) => e.via === 'handoff' && e.kind === 'fire');
    ok(blind.code === 0 && /HANDOFF: QUEUED the receipts could not be read back/.test(blind.out) && st.labels.includes(CLAIM) && issues.get(21).labels.includes(WAKE)
      && ledB.at(-1).kind === 'fail' && ledB.at(-1).released === mineB.id,
    '#102: a hand-off whose read-back fails starts nothing, marks its own start failed (naming its receipt), queues the item and leaves the claim');
    issues.get(21).labels = [];
    const next = await handoff(['--issue', '21']);
    ok(/HANDOFF: START/.test(next.out) && st.labels.includes(CLAIM),
      '#102: the next decision treats the claim of that released start as released: the item starts, not 6 hours later');
    const now = Date.now(), H = { kind: 'fire', via: 'handoff', id: 500, at: now - 60e3, seen: 499 };
    const F = { kind: 'fail', via: 'handoff', id: 501, at: now - 50e3, released: 500 }, J = { kind: 'fire', via: 'label', id: 502, at: now - 40e3 };
    const woke = { number: 9, open: true, labels: [WAKE], isState: false };
    ok(decide({ event: 'labeled', label: WAKE, issue: woke, claim: true, ledger: [H, F], now }).act === 'fire'
      && decide({ event: 'labeled', label: WAKE, issue: woke, claim: true, ledger: [H], now }).act !== 'fire'
      && decide({ event: 'labeled', label: WAKE, issue: woke, claim: true, ledger: [H, F, J], now }).act !== 'fire'
      && decide({ event: 'labeled', label: WAKE, issue: woke, claim: true, ledger: [H, { ...F, released: 499 }], now }).act !== 'fire',
    '#102: a claim is released when the newest start is a hand-off its own fail mark released, and only then (a start after it, or a mark naming another receipt, keeps it)');
    // independent review: a start written before the released receipt but after its decision read (unread by it) may keep
    // the run, whether the job's or another hand-off's; and a receipt with no `seen` proves nothing: the claim stays
    const Jb = { kind: 'fire', via: 'label', id: 499.5, at: now - 61e3, seen: 499 }, H1 = { kind: 'fire', via: 'handoff', id: 499.5, at: now - 61e3, seen: 499 };
    ok(decide({ event: 'labeled', label: WAKE, issue: woke, claim: true, ledger: [Jb, H, F], now }).act !== 'fire'
      && decide({ event: 'labeled', label: WAKE, issue: woke, claim: true, ledger: [H1, H, F], now }).act !== 'fire'
      && decide({ event: 'labeled', label: WAKE, issue: woke, claim: true, ledger: [{ ...H, seen: null }, F], now }).act !== 'fire'
      && decide({ event: 'labeled', label: WAKE, issue: woke, claim: true, ledger: [{ ...Jb, id: 498 }, H, F], now }).act === 'fire',
    '#102: a released hand-off frees no claim while a start it never read sits beside it (the job\'s or another hand-off\'s), nor without `seen`; a start it read before deciding does not keep the claim');
    strip(); st.labels = []; issues.get(21).labels = [];
  }
  {
    // two senders hand off to the same project in the same moment: exactly one of them starts the run
    add({ number: 23 }); add({ number: 24 });
    const both = await Promise.all([handoff(['--issue', '23'], { HANDOFF_READ_MS: '400' }), handoff(['--issue', '24'], { HANDOFF_READ_MS: '400' })]);
    const starts = both.filter((r) => /HANDOFF: START/.test(r.out)).length, queued = both.filter((r) => /HANDOFF: QUEUED/.test(r.out)).length;
    ok(starts === 1 && queued === 1 && st.labels.includes(CLAIM), 'two hand-offs at the same moment start exactly one run; the other queues its item (one run at a time)');
    // the one that kept the run could not start it: its release works whichever receipt is the newer
    const winner = /HANDOFF: START/.test(both[0].out) ? '23' : '24', loser = winner === '23' ? '24' : '23';
    ok(/HANDOFF: QUEUED the start failed/.test((await handoff(['--issue', winner, '--failed', 'refused'])).out) && !st.labels.includes(CLAIM), 'a start that kept the run and then failed is released, also when the yielding hand-off wrote the newer receipt: no claim is left with no run behind it');
    ok(/HANDOFF: NOTHING no hand-off start is open/.test((await handoff(['--issue', winner, '--failed', 'again'])).out), 'a start already marked failed is not released twice');
    void loser;
    st.labels = []; for (const n of [21, 23, 24]) issues.get(n).labels = [];
    for (const i of issues.values()) i.comments = i.comments.filter((c) => !c.body.startsWith(HANDOFF_MARK));
  }
  st.labels = [PAUSED];
  ok(/HANDOFF: QUEUED wakes are paused/.test((await handoff(['--issue', '21'])).out) && st.labels.join() === PAUSED, 'while wakes are paused a hand-off starts nothing and lifts nothing');
  st.labels = []; issues.get(21).labels = []; issues.get(22).labels = []; taskFile = null;
}
{
  // K065 (#88), end to end: the tool reads the real permission of a member's marks from GitHub
  const keep = st.comments;
  const member = { user: { login: 'org-reader', type: 'User' }, author_association: 'MEMBER' };
  st.comments = [...keep, ...[3, 2, 1].flatMap((i) => [{ ...member, id: ++commentId, created_at: new Date(Date.now() - i * 60e3).toISOString(), body: `${HANDOFF_MARK}{"issue":5} -->` }, { ...member, id: ++commentId, created_at: new Date(Date.now() - i * 60e3 + 1000).toISOString(), body: HANDOFF_FAIL_MARK }])];
  permAsks.length = 0; perms['org-reader'] = { permission: 'read', role_name: 'triage' };
  const readOnly = JSON.parse((await run(['status', '--repo', 'o/r'])).out);
  ok(readOnly.failStreak === 0 && permAsks.join() === 'org-reader', 'K065: a member\'s hand-off marks are read against GitHub\'s permission once, and with triage they count for nothing');
  perms['org-reader'] = { permission: 'write', role_name: 'maintain' };
  const maint = JSON.parse((await run(['status', '--repo', 'o/r'])).out);
  perms['org-reader'] = { permission: 'write', role_name: 'release-manager' };
  const custom = JSON.parse((await run(['status', '--repo', 'o/r'])).out);
  ok(maint.failStreak === 3 && custom.failStreak === 3, 'K065: the same marks from a member who may maintain, or holds a custom role built on write, count as three failed starts');
  perms['org-reader'] = 'down';
  const down = await run(['status', '--repo', 'o/r']);
  ok(down.code === 1 && /could not be read/.test(down.out), 'K065: a permission GitHub will not show stops the decision: nothing is decided on an unread count');
  delete perms['org-reader']; st.comments = keep;
  // a session whose account is a member who may only read: its own receipt does not count, so it starts nothing
  add({ number: 26 }); st.labels = []; taskFile = JSON.stringify({ runTask: 'trig_01K065' });
  postAs = { user: { login: 'org-reader', type: 'User' }, author_association: 'MEMBER' };
  perms['org-reader'] = { permission: 'read', role_name: 'read' };
  const ro = await run(['handoff', '--repo', 'o/r', '--issue', '26'], { GITHUB_ACTIONS: '', HANDOFF_READ_MS: '0' });
  perms['org-reader'] = { permission: 'write', role_name: 'write' };
  st.labels = []; issues.get(26).labels = []; st.comments = keep;
  const rw = await run(['handoff', '--repo', 'o/r', '--issue', '26'], { GITHUB_ACTIONS: '', HANDOFF_READ_MS: '0' });
  postAs = null; delete perms['org-reader'];
  ok(/HANDOFF: QUEUED this account's receipt does not count/.test(ro.out) && /HANDOFF: START trig_01K065/.test(rw.out), 'K065: a hand-off by a member who may only read starts nothing; with write it starts the run');
  st.labels = []; issues.get(26).labels = []; st.comments = keep; taskFile = null;
}
// kit#112: `status` reads a state issue kept by hand the way the hand-off does (the oldest open one so labelled)
{
  const own = [...issues.values()].filter((i) => i.user.login === bot.login && String(i.body || '').includes(STATE_MARK));
  for (const i of own) i.user = { login: 'owner', type: 'User' };
  add({ number: 98, labels: [STATE, WAKE] }); add({ number: 99, labels: [STATE] });
  const s = JSON.parse((await run(['status', '--repo', 'o/r'])).out);
  ok(s.state === 98 && s.stateBy === 'hand' && !s.queue.includes(98), 'kit#112: status finds a state issue opened by hand (the oldest open one), as the hand-off does, and says so');
  for (const i of own) i.user = bot;
  const j = JSON.parse((await run(['status', '--repo', 'o/r'])).out);
  ok(j.state === own[0]?.number && j.stateBy === 'job', 'and the job\'s own state issue is still the one it reads first');
  issues.delete(98); issues.delete(99);
}
{
  // K100: `wake.mjs ended`, then the job's `ended` event, against the stand-in GitHub
  const sti = [...issues.values()].find((i) => isState(view(i)) && i.state === 'open');
  for (const i of issues.values()) { i.comments = []; i.labels = i.labels.filter((l) => l !== WAKE && l !== CLAIM && l !== PAUSED && l !== STOPPED); }
  sti.labels.push(CLAIM);
  sti.comments.push({ id: ++commentId, user: bot, body: `${FIRE_MARK}${JSON.stringify({ issue: null, via: 'label' })} -->\nStarting a run.`, created_at: new Date(Date.now() - 60e3).toISOString() });
  add({ number: 120, labels: [WAKE] });
  const before = fires.length;
  const busy = await fire('ended');
  ok(busy.code === 0 && fires.length === before && sti.labels.includes(CLAIM) && /no "Run ended"/.test(busy.out), 'K100: the event with no "Run ended" posted starts nothing and leaves the claim');
  const e = await run(['ended', '--repo', 'o/r']);
  ok(e.code === 0 && /^WAKE-END: OK/m.test(e.out) && sti.comments.at(-1).body.startsWith(ENDED_MARK) && sti.labels.includes(CLAIM), 'K100: `ended` posts "Run ended" on the STATE issue and touches no label');
  const f = await fire('ended');
  ok(f.code === 0 && fires.length === before + 1 && /#120/.test(fires.at(-1).body.text) && sti.labels.includes(CLAIM), 'K100: the job then clears the ended run\'s claim and starts the next run for the queued wake, under a new claim');
  const again = await fire('ended');
  ok(again.code === 0 && fires.length === before + 1 && sti.labels.includes(CLAIM), 'K100: the same "Run ended" does not release the new run\'s claim');
  issues.get(120).labels = [];
  await run(['ended', '--repo', 'o/r']);
  const rel = await fire('ended');
  ok(rel.code === 0 && fires.length === before + 1 && !sti.labels.includes(CLAIM) && /released the claim/.test(rel.out), 'K100: with nothing queued the job only takes the claim off');
  postAs = { user: { login: 'x', type: 'User' }, author_association: 'CONTRIBUTOR' };
  const no = await run(['ended', '--repo', 'o/r']);
  postAs = null;
  ok(no.code === 4 && /^WAKE-END: REFUSED/m.test(no.out), 'K100: `ended` posted by an account that may not write is refused: it releases nothing');
}
{
  // K111: a run that ended spends the wake that started it. Seen 13 Dec 2026: eight runs in a row were woken by one
  // card that waited on other work; each ended leaving `wake`, so the end of each run started the next for the same card
  const sti = [...issues.values()].find((i) => isState(view(i)) && i.state === 'open');
  for (const i of issues.values()) { i.comments = []; i.labels = i.labels.filter((l) => l !== WAKE && l !== CLAIM && l !== PAUSED && l !== STOPPED); }
  const ago = (ms) => new Date(Date.now() - ms).toISOString();
  add({ number: 130, labels: [WAKE] }).wakeAt = ago(3600e3);   // the waiting card, woken an hour ago
  add({ number: 131, labels: [WAKE] }).wakeAt = ago(1800e3);   // other queued work
  sti.labels.push(CLAIM);
  sti.comments.push({ id: ++commentId, user: bot, body: `${FIRE_MARK}${JSON.stringify({ issue: 130, via: 'queue' })} -->\nStarting a run.`, created_at: ago(60e3) });
  const before = fires.length;
  await run(['ended', '--repo', 'o/r']);
  const f = await fire('ended');
  ok(f.code === 0 && !issues.get(130).labels.includes(WAKE) && issues.get(130).comments.at(-1).body.startsWith(SPENT_MARK) && fires.length === before + 1 && /#131/.test(fires.at(-1).body.text),
    'K111: the run woken by #130 ended: its wake is spent (label off, one note) and the next run is for the other queued wake, never #130 again');
  // the same, with nothing else queued: no run starts for the spent wake, and the claim is released
  sti.comments.push({ id: ++commentId, user: bot, body: `${FIRE_MARK}${JSON.stringify({ issue: 131, via: 'queue' })} -->\nStarting a run.`, created_at: ago(30e3) });
  issues.get(131).wakeAt = ago(3600e3);
  await run(['ended', '--repo', 'o/r']);
  const g = await fire('ended');
  ok(g.code === 0 && !issues.get(131).labels.includes(WAKE) && fires.length === before + 1 && !sti.labels.includes(CLAIM), 'K111: with only the spent wake queued, its run ending starts nothing and only releases the claim');
  // a wake set again after the start is a new wake: it stays and starts the next run
  add({ number: 132, labels: [WAKE] }).wakeAt = ago(5e3);
  sti.labels.push(CLAIM);
  sti.comments.push({ id: ++commentId, user: bot, body: `${FIRE_MARK}${JSON.stringify({ issue: 132, via: 'label' })} -->\nStarting a run.`, created_at: ago(20e3) });
  await run(['ended', '--repo', 'o/r']);
  const h = await fire('ended');
  ok(h.code === 0 && issues.get(132).labels.includes(WAKE) && fires.length === before + 2 && /#132/.test(fires.at(-1).body.text), 'K111: a wake set again on the issue after its run started is not spent: the next run is for it');
  // --keep: the run asks for one more run on the same issue
  sti.labels = sti.labels.filter((l) => l !== CLAIM); sti.labels.push(CLAIM);
  issues.get(132).wakeAt = ago(3600e3);
  const k = await run(['ended', '--repo', 'o/r', '--keep', '132']);
  ok(k.code === 0 && sti.comments.at(-1).body.startsWith(ENDED_MARK) && sti.comments.at(-1).body.includes(`${KEEP_MARK}[132] -->`), 'K111: `ended --keep 132` records the kept wake in the "Run ended" comment');
  const kf = await fire('ended');
  ok(kf.code === 0 && issues.get(132).labels.includes(WAKE) && fires.length === before + 3 && /#132/.test(fires.at(-1).body.text), 'K111: a kept wake stays and starts the next run');
  ok((await run(['ended', '--repo', 'o/r', '--keep', 'x'])).code === 4, 'K111: `--keep` takes issue numbers only');
  // the label time cannot be read: nothing is spent (the chain stop still holds)
  issues.get(132).eventsDown = true;
  await run(['ended', '--repo', 'o/r']);
  const u = await fire('ended');
  ok(u.code === 0 && issues.get(132).labels.includes(WAKE), 'K111: when the label\'s time cannot be read, the wake is left as it was');
  issues.get(132).eventsDown = false;
  // the run removed its claim itself (the `unlabeled` event): the same spending
  sti.labels = sti.labels.filter((l) => l !== CLAIM);
  issues.get(132).wakeAt = ago(3600e3);
  const ul = await fire('unlabeled', sti.number, CLAIM);
  ok(ul.code === 0 && !issues.get(132).labels.includes(WAKE), 'K111: a run that removed its own claim spends its wake too');
  for (const i of issues.values()) i.labels = i.labels.filter((l) => l !== WAKE && l !== CLAIM);
  // review of K111: a hand-off whose start failed removes the claim (`handoff --failed`): that start never ran, so
  // the wake stays and starts the next run
  add({ number: 133, labels: [WAKE] }).wakeAt = ago(3600e3);
  const hid = ++commentId;
  sti.comments.push({ id: hid, user: { login: 'owner', type: 'User' }, author_association: 'OWNER', body: `${HANDOFF_MARK}${JSON.stringify({ issue: 133, via: 'handoff', seen: 1, rule: HANDOFF_RULE })} -->\nStarting a run from inside.`, created_at: ago(20e3) });
  sti.comments.push({ id: ++commentId, user: { login: 'owner', type: 'User' }, author_association: 'OWNER', body: `${HANDOFF_FAIL_MARK}<!-- released ${JSON.stringify({ id: hid })} -->\nNot started.`, created_at: ago(10e3) });
  const n0 = fires.length;
  const hf = await fire('unlabeled', sti.number, CLAIM);
  ok(hf.code === 0 && issues.get(133).labels.includes(WAKE) && fires.length === n0 + 1 && /#133/.test(fires.at(-1).body.text), 'K111: a failed hand-off\'s claim leaving spends no wake: the wake stays and starts the run');
  for (const i of issues.values()) i.labels = i.labels.filter((l) => l !== WAKE && l !== CLAIM);
}
{
  // ended --next against the stand-in GitHub: wake goes on the named item first, the mark is in "Run ended",
  // and the job's ended event starts that item ahead of an older queued wake
  const sti = [...issues.values()].find((i) => isState(view(i)) && i.state === 'open');
  for (const i of issues.values()) { i.comments = []; i.labels = i.labels.filter((l) => l !== WAKE && l !== CLAIM && l !== PAUSED && l !== STOPPED); }
  const ago = (ms) => new Date(Date.now() - ms).toISOString();
  add({ number: 140, labels: [WAKE] }).wakeAt = ago(1800e3);   // older queued work
  add({ number: 141, labels: [] });                               // the run's next ranked item
  add({ number: 142, labels: [STOPPED] });                        // stopped: skipped
  sti.labels.push(CLAIM);
  sti.comments.push({ id: ++commentId, user: bot, body: `${FIRE_MARK}${JSON.stringify({ issue: null, via: 'label' })} -->\nStarting a run.`, created_at: ago(60e3) });
  const bad = await run(['ended', '--repo', 'o/r', '--next', 'abc']);
  ok(bad.code === 4 && /^WAKE-END: REFUSED .*--next/m.test(bad.out) && !sti.comments.at(-1).body.startsWith(ENDED_MARK), 'ended refuses a --next that is not issue numbers, and records nothing');
  const st2 = await run(['ended', '--repo', 'o/r', '--next', String(sti.number)]);
  ok(st2.code === 4 && /STATE/.test(st2.out), 'ended refuses --next naming the STATE issue');
  const before = fires.length;
  const e = await run(['ended', '--repo', 'o/r', '--next', '142,141']);
  ok(e.code === 0 && /^WAKE-END: OK .*next: #141/m.test(e.out) && /142 carries/.test(e.out) && issues.get(141).labels.includes(WAKE) && !issues.get(142).labels.includes(WAKE)
    && sti.comments.at(-1).body.includes(`${NEXT_MARK}[141] -->`), 'ended --next puts wake on the named item (skipping a stopped one) and names it in "Run ended"');
  const f = await fire('ended');
  ok(f.code === 0 && fires.length === before + 1 && /#141/.test(fires.at(-1).body.text) && /named its next item/.test(f.out), 'the job then starts the named next item at once, ahead of the older queued wake');
  // K118: the usage guard on --next: LOW names only top items, OUT none
  for (const i of issues.values()) i.labels = i.labels.filter((l) => l !== WAKE && l !== CLAIM);
  add({ number: 143, labels: [] }); add({ number: 144, labels: ['Now'] });
  sti.labels.push(CLAIM);
  sti.comments.push({ id: ++commentId, user: bot, body: `${FIRE_MARK}${JSON.stringify({ issue: null, via: 'label' })} -->\nStarting a run.`, created_at: new Date().toISOString() });
  rateCore = { remaining: 3000, limit: 15000, reset: Math.floor(Date.now() / 1000) + 600 };
  const low = await run(['ended', '--repo', 'o/r', '--next', '143,144']);
  ok(low.code === 0 && /usage guard LOW/.test(low.out) && /not named next while the guard is LOW: #143/.test(low.out) && issues.get(144).labels.includes(WAKE) && !issues.get(143).labels.includes(WAKE)
    && sti.comments.at(-1).body.includes(`${NEXT_MARK}[144] -->`), 'K118: near GitHub\'s hourly limit a run\'s end names only its top item (Now); the rest stay for a later run');
  issues.get(144).labels = issues.get(144).labels.filter((l) => l !== WAKE);
  rateCore = { remaining: 100, limit: 15000, reset: Math.floor(Date.now() / 1000) + 600 };
  const out = await run(['ended', '--repo', 'o/r', '--next', '144']);
  ok(out.code === 0 && /usage guard OUT/.test(out.out) && !issues.get(144).labels.includes(WAKE) && !sti.comments.at(-1).body.includes(NEXT_MARK), 'K118: with the hour used up it names none, not even a top item; the end is still recorded');
  rateCore = { remaining: 15000, limit: 15000, reset: Math.floor(Date.now() / 1000) + 1800 };
  // second review of K118: the status feed counts too when the run has it (--feed); the weekly AI allowance at its
  // serious line names none, though GitHub's budget is full
  const fdir = mkdtempSync(join(tmpdir(), 'wake-feed-')), ff = join(fdir, 'status.json');
  writeFileSync(ff, JSON.stringify({ written_at: new Date().toISOString(), allowances: [{ id: 'claude-weekly', level: 'serious' }] }));
  const fed = await run(['ended', '--repo', 'o/r', '--next', '144', '--feed', ff]);
  rmSync(fdir, { recursive: true, force: true });
  ok(fed.code === 0 && /usage guard OUT/.test(fed.out) && !issues.get(144).labels.includes(WAKE) && !sti.comments.at(-1).body.includes(NEXT_MARK),
    'K118: ended --next --feed: the weekly AI allowance at its serious line names no next item, with GitHub\'s budget full');
  const unread = await run(["ended", "--repo", "o/r", "--next", "144", "--feed", "/nonexistent/status.json"]);
  ok(unread.code === 0 && /status feed could not be read/.test(unread.out) && issues.get(144).labels.includes(WAKE) && sti.comments.at(-1).body.includes(`${NEXT_MARK}[144] -->`),
    'K118: a feed that cannot be read is said, and GitHub\'s budget alone decides');
  issues.delete(140); issues.delete(141); issues.delete(142); issues.delete(143); issues.delete(144);
}
srv.close();

// --- K127: one start path: the gate and the chain -----------------------------------------------------------------
{
  const M = 60e3, t = Date.parse('2026-12-23T12:00:00Z');
  const hand = (min, issue = null, more = {}) => ({ at: t - min * M, issue, via: 'handoff', chain: null, id: null, ...more });
  ok(gateDecide({ now: t, paused: true, asks: [hand(5)] }).act === 'off', 'K127 gate: wakes paused (wake-paused) is OFF, whatever is asked');
  ok(gateDecide({ now: t, starts: [t - 30 * M], asks: [hand(20)] }).act === 'nothing' && /has not ended/.test(gateDecide({ now: t, starts: [t - 30 * M], asks: [hand(20)] }).why),
    'K127 gate: a run that started under the live window ago with no "Run ended" is on: NOTHING, though a start was asked for meanwhile');
  ok(gateDecide({ now: t, starts: [t - 30 * M], ends: [t - 25 * M], asks: [hand(20)] }).act === 'start', 'K127 gate: once that run said it ended, an ask written after its start is owed: START');
  ok(gateDecide({ now: t, starts: [t - (GATE_LIVE_MIN + 1) * M], asks: [hand(GATE_LIVE_MIN - 10)] }).act === 'start', `K127 gate: a run past the live window (${GATE_LIVE_MIN} min) with no end no longer counts as on`);
  ok(gateDecide({ now: t, asks: [hand(GATE_ASK_MIN + 1)] }).act === 'nothing' && gateDecide({ now: t, asks: [hand(GATE_ASK_MIN - 1)] }).act === 'start', `K127 gate: a receipt counts as an ask for ${GATE_ASK_MIN} minutes, longer than one 3-hour clock period`);
  ok(gateDecide({ now: t, starts: [t - 60 * M], ends: [t - 50 * M], asks: [hand(70)] }).act === 'nothing', 'K127 gate: a receipt older than the last run start was taken by that run');
  ok(GATE_ASK_MIN >= GATE_LIVE_MIN + 180 && GATE_LIVE_MIN < 180 && INBOX_LATE_MIN === 30, 'K127 gate: the windows fit a 3-hour clock (live under it, the ask window at least live plus one clock period)');
  ok(gateDecide({ now: t, starts: [t - 270 * M], asks: [hand(260)] }).act === 'start' && gateDecide({ now: t, starts: [t - 400 * M], asks: [hand(390)] }).act === 'start' && gateDecide({ now: t, asks: [hand(390)] }).act === 'nothing' && gateDecide({ now: t - 180 * M, starts: [t - 270 * M], asks: [hand(260)] }).act === 'nothing',
    'K127 gate (review 1): a run that hid a clock start and never ended loses no ask written after its start, however old by the next tick');
  ok(gateDecide({ now: t, starts: [t - 290 * M], ends: [t - 175 * M], asks: [hand(280)] }).act === 'start',
    'K127 gate (review 1): an ask written early in a long run that ended after a clock tick is still owed at the next tick');
  const ran = { starts: [t - 60 * M], ends: [t - 50 * M] };
  ok(gateDecide({ now: t, ...ran, queue: [{ number: 7, wokenAt: t - 40 * M }] }).keys.join() === 'wake:#7' && gateDecide({ now: t, ...ran, queue: [{ number: 7, wokenAt: t - 70 * M }] }).act === 'nothing',
    'K127 gate: a wake item labelled after the last run start is an ask; one the last run already saw is not (its wake was spent, K111)');
  ok(gateDecide({ now: t, ...ran, queue: [{ number: 7, wokenAt: t - 70 * M }], kept: [7] }).act === 'start' && gateDecide({ now: t, starts: [t - 200 * M], queue: [{ number: 7, wokenAt: t - 300 * M }] }).act === 'start'
    && gateDecide({ now: t, queue: [{ number: 7, wokenAt: t - 3000 * M }] }).act === 'start' && gateDecide({ now: t, ...ran, queue: [{ number: 7, wokenAt: null }] }).act === 'start',
    'K127 gate: a wake item counts too when the last run kept it, when the last run never ended, when no run ever started, or when its label time is unread');
  ok(gateDecide({ now: t, ...ran, inbox: [{ key: 'o/r#3', createdAt: t - 40 * M }] }).act === 'start' && gateDecide({ now: t, inbox: [{ key: 'o/r#3', createdAt: t - 100 * M }] }).act === 'start' && gateDecide({ now: t, inbox: [{ key: 'o/r#3', createdAt: t - 20 * M }] }).act === 'nothing'
    && gateDecide({ now: t, starts: [t - 40 * M], ends: [t - 35 * M], inbox: [{ key: 'o/r#3', createdAt: t - 100 * M }] }).act === 'nothing',
    `K127 gate: a queued inbox request ${INBOX_LATE_MIN} minutes old with no run started after that is an ask; a younger one, or one a later run saw, is not`);
  ok(gateDecide({ now: t, asks: [hand(5)], fires24h: 48, cap: 48 }).act === 'nothing' && gateDecide({ now: t, asks: [hand(5, 9)], stopped: [9] }).act === 'nothing' && gateDecide({ now: t }).act === 'nothing',
    'K127 gate: the daily cap holds; an ask for a stopped item is none; with nothing asked, NOTHING');
  // which receipts are asks
  const fail = { kind: 'fail', at: t - 9 * M };
  const L = [{ kind: 'fire', at: t - 10 * M, issue: 1, via: 'label', id: 11 }, fail, { kind: 'fire', at: t - 8 * M, issue: 2, via: 'handoff', id: 12 },
    { kind: 'fail', at: t - 7 * M, via: 'handoff', released: 12 }, { kind: 'fire', at: t - 6 * M, issue: null, via: 'edited' }, { kind: 'fire', at: t - 5 * M, issue: 4, via: 'handoff', id: 14, chain: 'next' }, { kind: 'fire', at: t - 4 * M, issue: 5, via: 'queue', id: 15 }];
  ok(receiptAsks(L).map((a) => a.issue).join() === '4,5', 'K127 gate: a failed job start, a released hand-off and an edited comment are no asks; a chain receipt and a job receipt are');
  const own = { user: { login: 'owner', type: 'User' }, author_association: 'OWNER' }, stranger = { user: { login: 'x', type: 'User' }, author_association: 'NONE' };
  const C = [{ ...own, body: 'In-project run started: a thread', created_at: new Date(t - 30 * M).toISOString() }, { ...stranger, body: `${USED_MARK}\nRun started`, created_at: new Date(t - 20 * M).toISOString() },
    { ...own, body: `${ENDED_MARK}\nRun ended.\n${KEEP_MARK}[7] -->\n${NEXT_MARK}[8,9] -->`, created_at: new Date(t - 10 * M).toISOString() }];
  const rm = runMarks({ comments: C, startMark: startMarkOf('{"startMark":"In-project run started"}') });
  ok(rm.starts.join() === String(t - 30 * M) && rm.ends.join() === String(t - 10 * M) && runMarks({ comments: C }).starts.length === 0,
    'K127: the receiver\'s own start mark counts as a run start beside "Run started"; a stranger\'s comment never does');
  const e = endAfter({ comments: C, after: t - 30 * M });
  ok(e.keep.join() === '7' && e.next.join() === '8,9' && endAfter({ comments: C, after: t - 5 * M }) === null && startMarkOf('{"startMark":"ab"}') === null && startMarkOf('x') === null,
    'K127: the "Run ended" after a run start, with its keep and next marks; a start mark is plain text of 3 to 80 characters');
  // the chain receipt
  const rc = ledger([{ ...own, id: 70, created_at: new Date(t).toISOString(), body: `${HANDOFF_MARK}${JSON.stringify({ issue: 8, via: 'handoff', seen: 1, rule: HANDOFF_RULE, chain: 'queue' })} -->` }]);
  ok(rc[0].via === 'handoff' && rc[0].chain === 'queue' && ledger([{ ...own, id: 71, created_at: new Date(t).toISOString(), body: `${HANDOFF_MARK}{"chain":"evil"} -->` }])[0].chain === undefined,
    'K127: a chain receipt is a hand-off receipt (every cap counts it) that keeps its `chain` kind; any other kind is dropped');
  const chq = Array.from({ length: CHAIN_STOP }, (_, i) => ({ kind: 'fire', at: t - (60 - i) * M, issue: 40 + i, via: 'handoff', chain: 'queue', id: 100 + i }));
  ok(chainLength(chq) === CHAIN_STOP && chainLength([...chq, { kind: 'fire', at: t, via: 'handoff', chain: 'next' }]) === CHAIN_STOP && chainLength([...chq, { kind: 'fire', at: t, via: 'handoff' }]) === 0,
    'K127: chain receipts from the queue extend a chain, a named next item neither extends nor ends one, and an outside hand-off ends it');
  // the chain decision
  const base = { runStart: t - 30 * M, endedAt: t - M, now: t, task: 'trig_01X' };
  ok(chainDecide({ ...base, endedAt: null, named: [8] }).act === 'nothing' && /Run ended/.test(chainDecide({ ...base, endedAt: null, named: [8] }).why), 'K127 next: no chain before the run said it ended');
  const n8 = chainDecide({ ...base, named: [8] });
  ok(n8.act === 'start' && n8.target === 8 && n8.chain === 'next', 'K127 next: a run that ended naming its next item chains it (as the job\'s `next` start)');
  ok(chainDecide({ ...base, named: [8], ledger: [{ kind: 'fire', at: t, issue: 8, via: 'handoff', chain: 'next' }] }).act === 'nothing', 'K127 next: never twice: a start written after the run ended ends the chain step');
  ok(chainDecide({ ...base, queue: [{ number: 9, wokenAt: t - 40 * M }] }).act === 'nothing' && chainDecide({ ...base, queue: [{ number: 9, wokenAt: t - 10 * M }] }).chain === 'queue',
    'K127 next: a wake the run saw at its start and left is spent (no chain for it); one set while it ran chains from the queue');
  const dn = chainDecide({ ...base, during: [null] });
  ok(dn.act === 'start' && dn.target === null && chainDecide({ ...base, during: [12] }).target === 12, 'K127 next: a start asked for while the run was on (a hand-off its gate turned away) is chained, with or without an item');
  ok(chainDecide({ ...base, named: [8], paused: true }).act === 'nothing' && chainDecide({ ...base, named: [8], byLabel: true }).act === 'nothing' && chainDecide({ ...base, named: [8], task: null }).act === 'nothing',
    'K127 next: paused, a repository that starts by label (its job chains), or no runTask: nothing');
  ok(chainDecide({ ...base, queue: [{ number: 80, wokenAt: t - 10 * M }], ledger: chq }).act === 'nothing' && /chain ends here/.test(chainDecide({ ...base, queue: [{ number: 80, wokenAt: t - 10 * M }], ledger: chq }).why)
    && chainDecide({ ...base, named: [80], ledger: chq }).act === 'start',
    `K127 next: ${CHAIN_STOP} queue chains in a row stop the chain (a session sets no stop; the clock takes the rest), a named next item still chains (K118)`);
  const old8 = chq.map((e) => ({ ...e, at: e.at - 10 * 24 * 60 * M }));
  ok(chainDecide({ ...base, queue: [{ number: 99, wokenAt: t - 10 * M }], ledger: old8 }).act === 'start'
    && chainDecide({ ...base, queue: [{ number: 99, wokenAt: t - 10 * M }], ledger: chq, outside: [t - 2 * M] }).act === 'start'
    && chainDecide({ ...base, queue: [{ number: 99, wokenAt: t - 10 * M }], ledger: chq, outside: [t - 100 * M] }).act === 'nothing',
    `K127 next (review 2): the chain stop counts only links within ${CHAIN_WINDOW_H} h and after the last outside start (a gate start no chain asked for)`);
  ok(runMarks({ comments: [{ ...own, body: `${USED_MARK}\nRun started (gate).\n${GATE_OUTSIDE_MARK}`, created_at: new Date(t).toISOString() }, { ...own, body: `${USED_MARK}\nRun started (gate).`, created_at: new Date(t + M).toISOString() }] }).outside.join() === String(t),
    'K127: a gate start marked outside is read as one; a chained start is not');
  ok(chainDecide({ ...base, named: [8], cap: 2, ledger: [{ kind: 'fire', at: t - 50 * M, issue: 1, via: 'label' }, { kind: 'fire', at: t - 40 * M, issue: 2, via: 'label' }] }).act === 'nothing',
    'K127 next: the daily cap holds');
}
{
  // wiring: the commands against a stand-in GitHub
  const R = 'o/g', own = { user: { login: 'owner', type: 'User' }, author_association: 'OWNER' };
  const gis = new Map();
  let cid = 500, down = null, downMethod = null, failAfterUsed = false, deleteDown = false, memberReceipt = false, rivalUsed = false, wakeFile = JSON.stringify({ runTask: 'trig_01X', startMark: 'In-project run started' });
  const gadd = (i) => gis.set(i.number, { state: 'open', labels: [], comments: [], events: [], user: own.user, body: '', created_at: new Date().toISOString(), ...i }).get(i.number);
  const gview = (i) => ({ number: i.number, state: i.state, body: i.body, user: i.user, author_association: 'OWNER', created_at: i.created_at, labels: i.labels.map((name) => ({ name })) });
  const s2 = createServer((q, res) => {
    let data = '';
    q.on('data', (c) => { data += c; });
    q.on('end', () => {
      const u = new URL(q.url, 'http://x'), send = (code, j) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(j)); };
      const p1 = u.searchParams.get('page') === '1';
      if (down && u.pathname.includes(down) && (!downMethod || q.method === downMethod)) return send(403, { message: 'Resource not accessible by integration' });
      if (failAfterUsed === 'on' && q.method === 'GET' && u.pathname === `/repos/${R}/issues/1/comments`) return send(403, { message: 'Resource not accessible by integration' });
      if (u.pathname === '/repos/o/h/issues') return send(200, p1 ? inboxH : []);
      if (u.pathname === '/repos/o/c/issues') return send(200, Array.from({ length: 100 }, (_, k) => ({ number: 1000 + k, state: 'open', labels: [{ name: 'inbox' }], author_association: 'OWNER', user: own.user, body: '', created_at: ago(100) })));
      if (u.pathname === `/repos/${R}/collaborators/m/permission`) return send(403, { message: 'Resource not accessible by integration' });
      if (u.pathname === '/rate_limit') return send(200, { resources: { core: { remaining: 5000, limit: 5000, reset: Math.floor(Date.now() / 1000) + 1800 } } });
      if (u.pathname === `/repos/${R}/issues` && q.method === 'GET') {
        if (!p1) return send(200, []);
        let l = [...gis.values()].sort((a, b) => a.number - b.number);
        if (u.searchParams.get('state') !== 'all') l = l.filter((i) => i.state === 'open');
        if (u.searchParams.get('labels')) l = l.filter((i) => i.labels.includes(u.searchParams.get('labels')));
        if (u.searchParams.get('creator')) l = l.filter((i) => i.user.login === u.searchParams.get('creator'));
        return send(200, l.map(gview));
      }
      if (u.pathname === `/repos/${R}/contents/${RUN_TASK_FILE}`) return wakeFile == null ? send(404, {}) : send(200, { content: Buffer.from(wakeFile).toString('base64') });
      if (u.pathname === `/repos/${R}/issues/comments`) return send(200, p1 ? [...gis.values()].flatMap((i) => i.comments) : []);
      const dm = q.method === 'DELETE' && u.pathname.match(/^\/repos\/o\/g\/issues\/comments\/(\d+)$/);
      if (dm && deleteDown) return send(403, { message: 'no' });
      if (dm) { for (const x of gis.values()) x.comments = x.comments.filter((c) => c.id !== Number(dm[1])); return send(204, {}); }
      const m = u.pathname.match(/^\/repos\/o\/g\/issues\/(\d+)(\/comments|\/events|\/labels(?:\/([\w-]+))?)?$/);
      const i = m && gis.get(Number(m[1]));
      if (!i) return send(404, {});
      if (m[2] === '/events') return send(200, p1 ? i.events : []);
      if (m[2] === '/comments' && q.method === 'GET') return send(200, p1 ? i.comments : []);
      if (m[2] === '/comments') {
        const body = JSON.parse(data).body;
        if (rivalUsed && body.startsWith(USED_MARK)) { i.comments.push({ ...own, id: ++cid, body: `${USED_MARK}\nRun started (another run).`, created_at: new Date(Date.now() - 500).toISOString() }); rivalUsed = false; }
        if (failAfterUsed && body.startsWith(USED_MARK)) failAfterUsed = 'on';
        const who = memberReceipt && body.startsWith(HANDOFF_MARK) ? { user: { login: 'm', type: 'User' }, author_association: 'MEMBER' } : own;
        const c = { ...who, id: ++cid, body, created_at: new Date().toISOString() }; i.comments.push(c); return send(201, c);
      }
      if (m[2]?.startsWith('/labels') && q.method === 'DELETE') { i.labels = i.labels.filter((x) => x !== m[3]); return send(200, []); }
      if (m[2]?.startsWith('/labels')) { for (const l of JSON.parse(data).labels) if (!i.labels.includes(l)) { i.labels.push(l); i.events.push({ event: 'labeled', label: { name: l }, created_at: new Date().toISOString() }); } return send(200, i.labels.map((name) => ({ name }))); }
      return send(200, gview(i));
    });
  });
  await new Promise((d) => s2.listen(0, '127.0.0.1', d));
  const b2 = `http://127.0.0.1:${s2.address().port}`;
  let inboxH = [];
  const w = (args, env = {}) => new Promise((d) => execFile(process.execPath, [tool, ...args], { env: { ...process.env, GITHUB_API_URL: b2, GH_TOKEN: 't', HARNESS_GH_CACHE: 'off', HARNESS_GH_RETRY_MS: '0', WAKE_REREAD_MS: '0', WAKE_DAILY_CAP: '', ...env } }, (e, stdout, stderr) => d({ code: e ? e.code : 0, out: stdout + stderr, last: stdout.trim().split('\n').at(-1) })));
  const ago = (min) => new Date(Date.now() - min * 60e3).toISOString();
  const st = gadd({ number: 1, user: { login: 'github-actions[bot]', type: 'Bot' }, labels: [STATE], body: `${STATE_MARK}\nstate` });
  gadd({ number: 5, labels: [] });
  st.comments.push({ ...own, id: ++cid, body: `${HANDOFF_MARK}${JSON.stringify({ issue: null, via: 'handoff', from: 'o/other', seen: 0, rule: HANDOFF_RULE })} -->\nStarting a run from inside.`, created_at: ago(10) });

  down = '/issues/comments';
  const f = await w(['gate', '--repo', R]);
  ok(f.code === 1 && /^WAKE-GATE: FAILED /.test(f.last) && /403/.test(f.last) && !st.comments.some((c) => c.body.startsWith(USED_MARK)), 'K127 gate wiring: a refused read (403) is FAILED with exit 1, never a quiet NOTHING, and writes nothing');
  down = '/events'; gis.get(5).labels = [WAKE];
  const fe = await w(['gate', '--repo', R]);
  ok(fe.code === 1 && /^WAKE-GATE: FAILED /.test(fe.last), 'K127 gate wiring: a wake item whose label time cannot be read is FAILED too');
  down = null; gis.get(5).labels = [];
  const dry = await w(['gate', '--repo', R, '--dry']);
  ok(dry.code === 0 && /^WAKE-GATE: START .*handoff.*dry/.test(dry.last) && !st.comments.some((c) => c.body.startsWith(USED_MARK)), 'K127 gate wiring: --dry says START for a hand-off no run took, and writes nothing');
  const g1 = await w(['gate', '--repo', R]);
  ok(g1.code === 0 && /^WAKE-GATE: START /.test(g1.last) && st.comments.filter((c) => c.body.startsWith(USED_MARK)).length === 1 && st.comments.find((c) => c.body.startsWith(USED_MARK)).body.includes(GATE_OUTSIDE_MARK), 'K127 gate wiring: START records "Run started" on the STATE issue, which spends the ask');
  const g2 = await w(['gate', '--repo', R]);
  ok(g2.code === 0 && /^WAKE-GATE: NOTHING .*has not ended/.test(g2.last) && st.comments.filter((c) => c.body.startsWith(USED_MARK)).length === 1, 'K127 gate wiring: a second start while that run is on is NOTHING and writes nothing');
  const n0 = await w(['next', '--repo', R]);
  ok(n0.code === 0 && /^WAKE-NEXT: NOTHING .*Run ended/.test(n0.last), 'K127 next wiring: before "Run ended", no chain');
  const e1 = await w(['ended', '--repo', R, '--next', '5', '--chain']);
  const rec = st.comments.filter((c) => c.body.startsWith(HANDOFF_MARK)).at(-1);
  ok(e1.code === 0 && /WAKE-END: OK/.test(e1.out) && /^WAKE-NEXT: START trig_01X \(o\/g #5\)/.test(e1.last) && /fire_trigger once/.test(e1.last) && /--issue 5 --failed/.test(e1.last)
    && rec && JSON.parse(rec.body.slice(HANDOFF_MARK.length, rec.body.indexOf(' -->'))).chain === 'next' && gis.get(5).labels.includes(WAKE),
    'K127 wiring: `ended --next 5 --chain` posts "Run ended", writes a chain receipt and prints WAKE-NEXT: START with the run task as its last line');
  const n1 = await w(['next', '--repo', R]);
  ok(n1.code === 0 && /^WAKE-NEXT: NOTHING .*never twice/.test(n1.last) && st.comments.filter((c) => c.body.startsWith(HANDOFF_MARK)).length === 2, 'K127 next wiring: run again, it chains nothing more');
  const g3 = await w(['gate', '--repo', R]);
  ok(g3.code === 0 && /^WAKE-GATE: START .*chain:#5/.test(g3.last) && !st.comments.filter((c) => c.body.startsWith(USED_MARK)).at(-1).body.includes(GATE_OUTSIDE_MARK), 'K127 gate wiring: the chained run\'s gate takes the chain receipt: START, and its record is no outside start (a clock or hand-off start\'s is)');
  const e2 = await w(['ended', '--repo', R, '--chain']);
  ok(e2.code === 0 && /^WAKE-NEXT: NOTHING /.test(e2.last) && st.comments.filter((c) => c.body.startsWith(HANDOFF_MARK)).length === 2, 'K127 next wiring: #5\'s wake, seen by the run at its start and left, chains nothing (spent)');
  const g4 = await w(['gate', '--repo', R]);
  ok(g4.code === 0 && /^WAKE-GATE: NOTHING no run is on and nothing asked/.test(g4.last), 'K127 gate wiring: a clock start with nothing asked is NOTHING');
  await new Promise((d) => setTimeout(d, 1100));
  st.comments.push({ ...own, id: ++cid, body: 'In-project run started: a thread of the project', created_at: new Date().toISOString() });
  const g5 = await w(['gate', '--repo', R]);
  ok(/^WAKE-GATE: NOTHING .*has not ended/.test(g5.last), 'K127 gate wiring: the repository\'s own start mark (.github/wake.json startMark) is a run start too');
  st.comments.push({ ...own, id: ++cid, body: `${ENDED_MARK}\nRun ended.`, created_at: new Date().toISOString() });
  gis.get(5).labels = []; gadd({ number: 6, labels: [] });
  await new Promise((d) => setTimeout(d, 1100));
  gis.get(6).labels = [WAKE]; gis.get(6).events.push({ event: 'labeled', label: { name: WAKE }, created_at: new Date().toISOString() });
  rivalUsed = true;
  const g6 = await w(['gate', '--repo', R]);
  ok(/^WAKE-GATE: NOTHING another run took this start/.test(g6.last) && st.comments.filter((c) => c.body.startsWith(USED_MARK)).length === 3, 'K127 gate wiring: two gates at once: the older "Run started" wins and the other takes its record back');
  st.comments = st.comments.filter((c) => !/another run/.test(c.body));
  st.labels = [STATE, PAUSED];
  const g7 = await w(['gate', '--repo', R]);
  ok(g7.code === 0 && /^WAKE-GATE: OFF /.test(g7.last), 'K127 gate wiring: wake-paused on the STATE issue is OFF');
  st.labels = [STATE];
  const g8 = await w(['gate', '--repo', R]);
  ok(/^WAKE-GATE: START .*wake:#6/.test(g8.last), 'K127 gate wiring: a wake set after the last run is an ask: START');
  wakeFile = JSON.stringify({ runTask: 'trig_01X', start: 'label' });
  await w(['ended', '--repo', R, '--next', '6']);
  const n2 = await w(['next', '--repo', R]);
  ok(/^WAKE-NEXT: NOTHING .*starts by label/.test(n2.last), 'K127 next wiring: a repository that starts by label gets no chain from inside (its job chains)');

  // review 3: every input of the two commands is wired, and every failed read or write says FAILED
  const reset = () => {
    gis.clear(); down = null; downMethod = null; failAfterUsed = false; deleteDown = false; memberReceipt = false; rivalUsed = false; inboxH = [];
    wakeFile = JSON.stringify({ runTask: 'trig_01X' });
    return gadd({ number: 1, user: { login: 'github-actions[bot]', type: 'Bot' }, labels: [STATE], body: `${STATE_MARK}\nstate` });
  };
  const say = (S, body, min) => S.comments.push({ ...own, id: ++cid, body, created_at: ago(min) });
  const handAsk = (S, min, issue = null) => say(S, `${HANDOFF_MARK}${JSON.stringify({ issue, via: 'handoff', from: 'o/other', seen: 0, rule: HANDOFF_RULE })} -->\nStarting a run from inside.`, min);
  const woken = (n, min, more = {}) => gadd({ number: n, labels: [WAKE], events: [{ event: 'labeled', label: { name: WAKE }, created_at: ago(min) }], ...more });
  const used = (S) => S.comments.filter((c) => c.body.startsWith(USED_MARK)).length;
  let S = reset(); handAsk(S, 10);
  const cap = await w(['gate', '--repo', R], { WAKE_DAILY_CAP: '1' });
  ok(/^WAKE-GATE: NOTHING the daily cap/.test(cap.last) && used(S) === 0, 'K127 gate wiring: the daily cap (WAKE_DAILY_CAP, or dailyCap in the file) holds');
  S = reset(); gadd({ number: 9, labels: [STOPPED] }); handAsk(S, 10, 9);
  ok(/^WAKE-GATE: NOTHING no run is on and nothing asked/.test((await w(['gate', '--repo', R])).last), 'K127 gate wiring: an ask for a wake-stopped item starts nothing');
  S = reset(); woken(7, 100); say(S, `${USED_MARK}\nRun started.`, 90); say(S, `${ENDED_MARK}\nRun ended.\n${KEEP_MARK}[7] -->`, 80);
  ok(/^WAKE-GATE: START .*wake:#7/.test((await w(['gate', '--repo', R])).last), 'K127 gate wiring: an item the last run kept (ended --keep) is an ask');
  S = reset(); inboxH = [{ number: 3, state: 'open', labels: [{ name: 'inbox' }], author_association: 'OWNER', user: own.user, body: 'Please.\n\n- **State:** queued', created_at: ago(40) }];
  const ib = await w(['gate', '--repo', R, '--inbox-repos', 'o/h']);
  ok(/^WAKE-GATE: START .*inbox:o\/h#3/.test(ib.last) && /^WAKE-GATE: NOTHING /.test((await w(['gate', '--repo', R])).last), 'K127 gate wiring: a queued inbox request 30 minutes old in an --inbox-repos repository is an ask');
  S = reset(); down = '/repos/o/h/issues';
  const ibf = await w(['gate', '--repo', R, '--inbox-repos', 'o/h']);
  const ibc = await w(['gate', '--repo', R, '--inbox-repos', 'o/c']);
  ok(ibf.code === 1 && /^WAKE-GATE: FAILED .*403/.test(ibf.last) && ibc.code === 1 && /^WAKE-GATE: FAILED .*cannot all be read/.test(ibc.last), 'K127 gate wiring: an inbox listing refused or cut off is FAILED');
  S = reset(); handAsk(S, 10); down = '/issues/1/comments'; downMethod = 'POST';
  const nr = await w(['gate', '--repo', R]);
  ok(nr.code === 1 && /^WAKE-GATE: FAILED the start could not be recorded/.test(nr.last), 'K127 gate wiring: a "Run started" that cannot be written is FAILED');
  S = reset(); handAsk(S, 10); failAfterUsed = true;
  const rb = await w(['gate', '--repo', R]);
  ok(rb.code === 1 && /^WAKE-GATE: FAILED the start could not be read back.*taken back/.test(rb.last) && used(S) === 0, 'K127 gate wiring: a read-back that fails is FAILED, and its record is taken back');
  S = reset(); handAsk(S, 10); rivalUsed = true; deleteDown = true;
  const tb = await w(['gate', '--repo', R]);
  ok(tb.code === 1 && /^WAKE-GATE: FAILED another run took this start first.*could not be taken back/.test(tb.last), 'K127 gate wiring: a lost race whose record cannot be taken back is FAILED');
  S = reset(); gadd({ number: 5 }); say(S, `${USED_MARK}\nRun started.`, 30); S.labels = [STATE, PAUSED];
  ok(/^WAKE-NEXT: NOTHING .*paused/.test((await w(['ended', '--repo', R, '--next', '5', '--chain'])).last), 'K127 next wiring: wake-paused ends the chain');
  S = reset(); say(S, `${USED_MARK}\nRun started.`, 30); handAsk(S, 20);
  ok(/^WAKE-NEXT: START trig_01X \(o\/g\)/.test((await w(['ended', '--repo', R, '--chain'])).last), 'K127 next wiring: a start asked for while the run was on is chained');
  S = reset(); say(S, `${USED_MARK}\nRun started.`, 30); gadd({ number: 7, state: 'closed' }); gadd({ number: 8, labels: [STOPPED] });
  ok(/^WAKE-NEXT: NOTHING /.test((await w(['ended', '--repo', R, '--keep', '7,8', '--chain'])).last), 'K127 next wiring: a kept item that is closed or wake-stopped chains nothing');
  S = reset(); say(S, `${USED_MARK}\nRun started.`, 30); say(S, `${ENDED_MARK}\nRun ended.`, 1); down = '/issues/comments';
  const nf = await w(['next', '--repo', R]);
  ok(nf.code === 1 && /^WAKE-NEXT: FAILED a read failed/.test(nf.last), 'K127 next wiring: a refused read is FAILED with exit 1');
  S = reset(); gadd({ number: 5 }); say(S, `${USED_MARK}\nRun started.`, 30); memberReceipt = true;
  const pf = await w(['ended', '--repo', R, '--next', '5', '--chain']);
  ok(pf.code === 1 && /^WAKE-NEXT: FAILED whether this account may write/.test(pf.last) && !S.comments.some((c) => c.body.startsWith(HANDOFF_MARK)), 'K127 next wiring: a permission read that fails after the receipt is FAILED, and the receipt is taken back');
  // review round 2: `next` reads the outside mark from GitHub and passes it on to the chain stop
  for (const mark of [true, false]) {
    S = reset();
    for (let k = 0; k < CHAIN_STOP; k++) say(S, `${HANDOFF_MARK}${JSON.stringify({ issue: 40 + k, via: 'handoff', from: R, seen: 0, rule: HANDOFF_RULE, chain: 'queue' })} -->\nChained start.`, 120 - k * 10);
    say(S, `${USED_MARK}\nRun started (gate).${mark ? `\n${GATE_OUTSIDE_MARK}` : ''}`, 30);
    woken(9, 10);
    const r = await w(['ended', '--repo', R, '--chain']);
    ok(mark ? /^WAKE-NEXT: START trig_01X \(o\/g #9\)/.test(r.last) : /^WAKE-NEXT: NOTHING .*chain ends here/.test(r.last),
      `K127 next wiring: after ${CHAIN_STOP} queue chains in 24 h, a run whose gate start ${mark ? 'carries the outside mark chains a wake set while it ran' : 'carries no outside mark chains nothing (the chain stop)'}`);
  }
  s2.close();
}

// --- the installed workflow ---------------------------------------------------------------------
const text = readFileSync(join(new URL('..', import.meta.url).pathname, '.harness/templates/workflows/harness-wake.yml'), 'utf8');
const wf = parseYaml(text);
const job = wf.jobs.wake, p = job.permissions;
ok(/\(vars\.WAKE_ROUTINE_URL != '' \|\| vars\.WAKE_START == 'label'\) &&/.test(job.if) && /label\.name == 'wake'/.test(job.if) && /label\.name == 'coordinator-running'/.test(job.if) && /WAKE_START: \$\{\{ vars\.WAKE_START \}\}/.test(text), 'the job is skipped with neither the routine URL nor the label start, and runs only for the wake label or the claim leaving');
ok(job['timeout-minutes'] <= 3 && Object.entries(p).filter(([, v]) => v === 'write').map(([k]) => k).join() === 'issues' && p.contents === 'read', 'it is short and writes only issues (labels and comments), never code');
ok(!/pull_request_target/.test(text) && /sparse-checkout: \.harness\/tools/.test(text) && /default_branch/.test(text) && /secrets\.WAKE_ROUTINE_TOKEN/.test(text), 'it never runs PR code: only the default branch\'s tools, and the token comes from a secret');
ok(/created/.test(String(wf.on.issue_comment?.types)) && /issue_comment:\n    types: \[created\]/.test(text) && /github\.event_name == 'issue_comment' && startsWith\(github\.event\.comment\.body, '<!-- wake-run-ended -->'\)/.test(job.if)
  && /github\.event_name == 'issue_comment' && 'ended'/.test(text) && /ISSUE: \$\{\{ github\.event_name != 'issue_comment' &&/.test(text) && '<!-- wake-run-ended -->' === ENDED_MARK,
  'K100: a new comment runs the job only when it starts with the "Run ended" mark, as the `ended` event, with no issue');
ok(String(wf.on.schedule?.[0]?.cron || wf.on.schedule).includes('* * *') && job.concurrency?.group === 'harness-wake' && !wf.concurrency, 'one daily backstop, one decision at a time, the group on the job so a skipped comment displaces no pending decision (K100)');

ok(Object.hasOwn(wf.on.workflow_dispatch.inputs, 'via') && /inputs\.via == 'inbox' && 'labeled' \|\| github\.event_name \}\}/.test(text) && /LABEL: \$\{\{ github\.event\.label\.name \|\| inputs\.via == 'inbox' && 'wake' \|\| '' \}\}/.test(text),
  'K120: a start by harness-inbox (`via: inbox`) counts as the wake label, never as a start by hand, which would lift a pause');

// its GitHub client, pinned before the clean-up that shares it (0.56.1)
ok(ghHeads.filter((h) => h['user-agent'] === 'harness-wake').length > 50 && ghHeads.every((h) => h.authorization === 'Bearer t' && ['harness-wake', 'harness-stale'].includes(h['user-agent']) && h.accept === 'application/vnd.github+json'),
  'its GitHub client sends GH_TOKEN and its own user-agent (the backstop\'s stale-work read keeps the stale tool\'s)');

console.log(`test-wake: OK · ${n} checks`);
