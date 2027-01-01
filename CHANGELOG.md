# Changelog

Each version is the tag `v<version>` on this repository, never moved (K003). Projects pin one in
`.harness/VERSION` and move with `harness-update` pull requests.

## 0.120.0 · 2027-01-01 · nothing runs on Fable without the owner's yes (K141)

Always-loaded text (O06, O07) and an adapter (A23) changed: replay result `replay/results/0.120.0.json`.

- **O06, O07, A23, `models.md`:** planning, tier-3 changes and independent reviews run on Opus at high effort; each review
  is still a separate, fresh reviewer's. Fable, in a subagent or a scheduled task too, needs the owner's yes to that one
  use. A scheduled task that does real work names Opus; `wake.md`'s setup steps say so.
- **`usage.md`:** a project's table is posted with its split by model and Fable's share above it.

Checks: `check-kit`, every `test-*.mjs`.

Trial: 3 of 4 projects green; 1 red with the fix prepared at 8682fc2d7fc5

## 0.119.1 · 2026-12-31 · the usage tool reads every thread list and stops on a stuck page (K140)

No always-loaded text and no adapter changed, so no replay result.

- **`usage.mjs`:** a thread list is found whatever its first key is; a page that comes back again is not asked a
  third time and `next` names the thread `STUCK`; the header counts threads by id, not by title.

Checks: `check-kit`, every `test-*.mjs`.

Trial: 3 of 4 projects green; 1 red with the fix prepared at 9e939523823e

## 0.119.0 · 2026-12-31 · a review survives a clean merge of the base (K139)

No always-loaded text and no adapter changed, so no replay result.

- **`guard judge`:** a `Review: <sha> PASS` still holds when every commit after it merges the base branch and its tree
  is exactly git's own merge. A conflict solved by hand, any edit, or any other commit voids it, as before. An
  enforced gate's GitHub approval and the lander's own head check are unchanged.

Checks: `check-kit`, every `test-*.mjs`.

Trial: 3 of 3 projects green at d6d8a2adfacb

## 0.118.0 · 2026-12-31 · no hill climb: only the owner's plan starts work (K138)

Always-loaded text changed (C20, C32): replay result `replay/results/0.118.0.json`.

- **C32** no longer starts the next backlog item by itself. Only work the owner's current plan ranks starts, within
  its thread limit; no timer, audit or refill makes work. Security, backups, real breakages and the usage-limit
  guard stay. `bulk.md`, `wake.md`, `upkeep.md` and the catalogue say the same.
- **Weekly upkeep** takes no backlog item by itself. The **papercut digest** and the **unopened-files list** run
  only on demand, and a digest files no cards by itself.

Checks: `check-kit`, every `test-*.mjs`.

Trial: 3 of 3 projects green at 302415073871

## 0.117.0 · 2026-12-31 · a repair card at 70% of any limit a full check works under (K137)

No always-loaded text and no adapter changed, so no replay result.

- **New `tools/limits.mjs`** (with `limits-probe.cjs`, `limits.md`): `run` records the heap a build or
  type check holds (read twice a second and at the end) against the process's own limit, `size` and `note` record a built size or a project's own number,
  `check` reads them and every job's minutes against `timeout-minutes`, and keeps one `feed-alert` card per limit at
  70% or more. A limit that cannot be read is "not measured".
- **`harness-stale`** runs `check` daily (its reading stops after 90 seconds).

A project switches it on with `.github/limits.json` and one wrap per step (`limits.md`); without the file nothing
happens.

Checks: `check-kit`, every `test-*.mjs`, one real Next.js build and type check measured.

Trial: 3 of 4 projects green; 1 red with the fix prepared at 1e5a0ad6883e

## 0.116.0 · 2026-12-31 · shared design rules have one home, the `design` skill (K136)

No always-loaded text and no adapter changed, so no replay result.

- **Motion:** `screen-look.md` now points to rule R6 of the `design` skill (jahjah-tools 0.3.0). The look's eleven
  questions stay in `screen-look.mjs`, which the skill points to.
- **WA01** (web app, public website): the card records the options, the pick and why, the pull request shows
  pictures, and the owner may change the pick later. It no longer waits for his approval (O03).
- **`principles.md`:** a project's `DESIGN.md` holds only what is its own and points to the skill.

A project does nothing to take this; the skill loads where the `jahjah-tools` plugin is on.

Checks: `check-kit`, every `test-*.mjs`.

Trial: 2 of 4 projects green; 2 red with the fix prepared at 83bc97290c4e

## 0.115.0 · 2026-12-31 · checks that run nothing or aim at nothing go (K135)

No always-loaded text and no adapter changed, so no replay result.

- **`harness-review`** is installed only while the reviewer is switched on; an update removes it otherwise, and
  `harness.mjs lanes` installs it again in the pull request that switches it on. A project that pins the kit loses one
  skipped run after every check.
- **A new check needs one run**, not 20: it must still fail without the change (C08).
- **`ci_runs`** (new, optional profile key): `precheck --run` leaves to CI the commands it names, and says so.
  Nothing declared, everything runs as before. A rollback below 0.115.0 refuses the key: remove it first.
- **`.harness/retired.json`** (new, the project's own): `harness-guard` fails a workflow, profile command or test
  that still names something retired. Add the entry in the pull request that retires it (`ci.md` §9).
- **Stale work** also lists workflows that run nothing (all skipped for 14 days, or never run; not dispatch-only or kit-managed ones); its job gets
  `actions: read`.

- The kit's own copy of the ended reviewer workflow is removed.

Checks: `check-kit`, every `test-*.mjs`.

Trial: 4 of 4 projects green at da69cf2b6a59

## 0.114.0 · 2026-12-31 · a look at every finished screen before release (K134, trial to 17 January 2027)

No always-loaded text and no adapter changed, so no replay result.

- **`screen-look.md`, `screen-look.mjs`**: pictures of every changed screen (390 and 1280 px, a pressed button after
  0.5 s), a fresh reviewer who sees only them and answers eleven yes/no questions, a `Look:` line on the pull request,
  and a count of text sizes, corner sizes and hard-coded colours that may go down, never up.
- **harness-guard**: with `screens.paths` in the profile, two new gates, `look` and `styles` (`observe` until the
  profile says `enforce`). The guard workflow passes its checkout (`--dir pr`); no new run or minutes.
- **WA03** in the web app and public website presets; a motion rule in words.

A project turns it on by adding `screens` to its profile; one that does not sees no change.

Checks: `check-kit`, every `test-*.mjs`.

Trial: 3 of 4 projects green; 1 red with the fix prepared at 78cff6fcd14d

The red one was already red on 0.113.0 (its always-loaded budget); this release changes no loaded file.

## 0.113.0 · 2026-12-31 · stale rules and dead checks out (K133)

Always-loaded text (C14, C16) and the adapter (A06, A09, A10, A23) changed: the replay result
`replay/results/0.113.0.json`, 40 of 40, run on the reviewed text (one fresh headless agent per task, no other context).

- **`hands-keep`**: an auto-merge pull request that only lags its base is no longer updated, so its checks are not run
  again; only one GitHub holds as behind, or one a check failed for being behind (K109). Scheduled every 6 hours, not
  hourly (about 600 fewer hosted minutes a month while a repository opts in).
- **Audit**: A06's demand for a `wait-for` script is gone; the judgment list no longer fails a check computed before a
  newer merge. A project may drop its A06 line from `.harness/audit-baseline.json`.
- **A09 removed** (rule, record, lint).
- **C14**: three failures on a step change the approach before anything stops. **C16**: the seven fields are a
  handover's; a closing note of a shipped change adds PR, CI and VERIFIED.
- **A23** names model families; `models.md` names versions. **`cards/cleanup.md`** (the ended pilot) is removed.
- The kit's own `check.yml` drops a step that could never fail.

Checks: `check-kit`, every `test-*.mjs`.

Trial: 4 of 4 projects green at 6a41fbb36455

The count is the repositories the building session could reach; try the two product repositories too before release.

## 0.112.0 · 2026-12-31 · batched landing leaves database migrations out (K132)

No always-loaded text and no adapter changed, so no replay result.

- **`land.mjs`**: a pull request that carries a database migration (a file under `migrations/`, `migration/` or
  `migrate/`, Alembic's `versions/`, Drizzle's `drizzle/*.sql`; added, changed, removed or moved) is never batched. Once
  green it is labelled `land-migration`, loses `land` and gets one comment; `adopt_reviewed` leaves it alone. One whose
  file list cannot be read whole, or whose head moved while it was read, waits.
- **`hands.md`** "Batched landing": such a pull request gets no `land` label and lands on its own gates.

A project gets this when the control repository's kit pin reaches this version; enroll after that.

Checks: `test-land`.

Trial: 4 of 5 projects green; 1 red with the fix prepared at 1bf3877e4342

## 0.111.0 · 2026-12-30 · projects talk by message; an inbox issue is for what a message cannot carry (K131)

Always-loaded text changed (O14; owner defaults 4498 to 4540 of 4544); replay set (R39 and R40 added) and result
`replay/results/0.111.0.json`. No adapter changed.

- **O14, the `inbox` skill, `inbox.md`, `wake.md`**: a report, a question, an answer, a landing note, and work the owner
  has just asked for go from main chat to main chat as a message. An `inbox` issue stays for work with no fresh owner
  words behind it and for every request a job, a server or a site sends.
- The skill says how to send, how to receive, and that another project's message is never the owner's approval.
- `test-owner-pulls`: its fixture dates follow the clock; the fixed ones had fallen out of the 7-day window.

Checks: `check-kit`, `test-steps`, `test-owner-pulls`, replay R39 and R40.

Trial: 5 of 6 projects green; 1 red with the fix prepared at 6223f986720a

## 0.110.0 · 2026-12-24 · the check times a screen reads (K130)

No always-loaded text and no adapter changed, so no replay result.

- **`ci-stats.mjs run --repo <r> [--post]`** and **`templates/ci-stats.yml`** (a project copies it): once a day, how long
  the check a pull request waits for takes, its longest step and its wait for a machine, as one file on the branch
  `data/ci-stats`. A cap on GitHub requests, an end date, no AI. Fields: `ci.md` §8.

Checks: `test-ci-stats`.

Trial: 5 of 6 projects green; 1 red with the fix prepared at f0d70e63a0d4

## 0.109.2 · 2026-12-23 · a failed weekly upkeep run says so (K129)

No always-loaded text and no adapter changed, so no replay result.

- **`templates/upkeep.yml`** ends with a step that opens one issue when the run failed and closes it when it passes
  again. Without it a crash showed only as a red run nobody reads; a project's own audit (RJ02) refused the file.

Checks: `test-upkeep` runs the step's own script against a stand-in `gh`.

Trial: 5 of 6 projects green; 1 red with the fix prepared at c0751a0ac73a

## 0.109.1 · 2026-12-23 · weekly upkeep writes its issue after a long command (K129)

No always-loaded text and no adapter changed, so no replay result.

- **`upkeep.mjs`** runs a project's own command beside itself, not in its way: after a minute-long command the write to
  GitHub failed on a connection closed meanwhile, so the first real run measured everything and wrote nothing.

Checks: `test-upkeep`.

Trial: 5 of 6 projects green; 1 red with the fix prepared at a7ff91d3e253

## 0.109.0 · 2026-12-23 · weekly upkeep, one shape for the principle files, finished work lands unlabelled (K129)

No always-loaded text and no adapter changed, so no replay result.

- **`upkeep.mjs run --repo <r> [--post]`** and **`templates/upkeep.yml`** (a project copies it): once a week, CI speed,
  flaky tests, stale docs, dead code and the project's own commands (bundle size, fuzzing), each one number against a
  target in `.github/upkeep.json`; one issue, one next item, no AI. It needs an end date and switches itself off on it.
- **`principles.mjs check`** and **`principles.md`**: one shape for `docs/PRODUCT.md`, `docs/DESIGN.md` and
  `docs/SECURITY.md` (a threats table with a guard and a proof for each).
- **`verify.mjs`** reads `.claude/skills/verify/checks.json` where a repository has no profile.
- **`land.mjs`**: with `"landing": { "adopt_reviewed": true }` it labels finished, reviewed, two hours still pull requests
  of trusted authors itself; a batch green but unmerged past `LAND_STUCK_HOURS` is `LAND: STUCK`, exit 1.
- The kit has its own verify skill, weekly upkeep and random search (`tools/fuzz.mjs`).

Checks: `test-upkeep`, `test-principles`, `test-verify`, `test-land`.

Trial: 5 of 6 projects green; 1 red with the fix prepared at a551ccf86d1a

## 0.108.0 · 2026-12-23 · batched landing: green pull requests labelled `land` go live together (K128)

No always-loaded text and no adapter changed, so no replay result.

- **`land.mjs run --repo <r> [--dry]`**, one idempotent pass in a project whose profile enrolls
  (`"landing": { "batches": true }`): closes what a merged batch landed ("Landed in #B", only at the commit it took,
  and not one a person reopened after the merge);
  waits on an open batch (`LAND: STUCK`, exit 1, after `LAND_STUCK_HOURS`, default 6); closes a red batch and splits
  it in halves, queued in the batch body's `land-next` marker; labels a pull request red alone `land-blocked`;
  otherwise merges every ready `land` head (green checks, not a draft or a fork's, at most 20, oldest first; a
  conflict is labelled `land-conflict` and waits until it or the default branch moves) into `land/<UTC stamp>` and
  opens `Land: #a #b …` with auto-merge (squash). It deletes only its own `land/<stamp>` branches and defuses closing
  keywords (`Fixes (ref) …`) in the titles it quotes.
  `status --repo <r>` reads only; `enrolled` lists the App's enrolled repositories. Exit 0, 1 a write failed, 2 usage,
  3 GitHub unreadable.
- **`hands-land`**, a control-repository workflow (copy it with the pin): one pass per enrolled repository, or the
  dispatched `repo`, in one concurrency group. No schedule: a host's clock dispatches it at the landing windows
  (K109). The App needs Contents, Pull requests, Issues and Workflows write and Checks and Commit statuses read.
- **Profile `landing`**: `batches` and `pr_body_lines` (the lines each batch body carries).
- **`hands.md` "Batched landing"**: the rule (urgent fixes keep auto-merge), enrolling, a window, and its minutes.

Checks: `test-land`.

Trial: 5 of 6 projects green; 1 red with the fix prepared at c91bbe420147

## 0.107.0 · 2026-12-23 · one start path: a project's run task starts itself (K127)

No always-loaded text and no adapter changed, so no replay result.

- **`wake.mjs gate --repo <r> [--inbox-repos …]`**, the first step of every run: `WAKE-GATE: START | NOTHING | OFF |
  FAILED`. NOTHING while a run started under 120 minutes ago has no "Run ended"; START for an ask no run took (a start
  receipt under 300 minutes old, or any age after a run that never ended; a `wake` item woken since the last run; a
  queued inbox request 30 minutes old); OFF
  while paused; FAILED with exit 1 when a read fails. START writes "Run started", which spends the ask.
- **`wake.mjs next --repo <r>`, or `ended … --chain`**, the last step: the job's own decision on "Run ended" (K100,
  K111, K118), taken by the run with every cap and stop; on `WAKE-NEXT: START <runTask>` the run calls `fire_trigger`
  once. Its receipt is a hand-off receipt marked `chain`; the chain stop counts only links of the last 24 hours after
  the last outside start (a gate start no chain asked for marks its "Run started" so).
- **`wake.mjs` starts itself again through the session's proxy** (`NODE_USE_ENV_PROXY`), as `inbox.mjs` does (K122).
- **`wake.md` "One start path"**: why, the windows, setup, and the run prompt's start and end to copy.
  `.github/wake.json` may name the project's own start comment (`startMark`).

Checks: `test-wake` (the K127 cases).

Trial: 5 of 6 projects green; 1 red with the fix prepared at 1dc4969d52e8

## 0.106.0 · 2026-12-23 · content is tested once; a rule change needs no owner paste; no schedule that only skips; files nobody opens (K123, K124, K125, K126)

Four finished changes in the day's one release. No always-loaded text and no adapter changed, so no replay result.

**Content is tested once (K126)**

- **The standard (`ci.md` §6):** no "must be up to date" rule (required checks stay required); the default branch's
  suite runs in one group that is never cancelled, so merges during a run collapse into one waiting run; a pull
  request's superseded run cancels itself; the default branch skips a tree its pull request already passed green.
- **`hands.mjs validate` refuses** a settings file whose active ruleset on the default branch, by name or pattern, sets
  `strict_required_status_checks_policy` to `true` (a failure, like its other findings). A project that still has it
  turns it off by its own card with this update.
- **`ci-repeats.mjs` reports waste**: same + retry + bot + base, in hours, a week and as a share of all runner time, in
  `--json` (`waste`) and `--md` (a last column); `--waste-limit P` marks each repository over or under and exits 0.
  Every earlier field is unchanged. The limit is 15% a day (`metrics.md` §4).
- **The kit itself:** its settings file turns the rule off; its `check` workflow cancels only pull request runs.

**A rule change needs no owner paste (K123)**

- A project's claude.ai instructions have their source in its repository, `docs/project-instructions.md`; its
  coordinator saves that text itself (`standing-approvals.md`, "Where a project keeps its instructions"; the
  standing approvals block is unchanged).
- **`trial.mjs`** reads that file: a release that rewords eight or more words in a row it repeats, or removes a rule it
  names, makes the project RED until its own fix is prepared.

**`hands-alerts` has no schedule (K124)**

- It runs only when dispatched. The hourly schedule was off unless `ALERTS_TICK=on` and fired up to 15 skipped runs a
  day; that variable is read by nothing now and can be deleted.

**The files no thread opened (K125)**

- **`opened.mjs`** lists, once a month and in plain code, the Markdown files that none of the last 20 threads opened: prune
  candidates, never a delete (runbook in `usage.md`).
- **`usage.mjs`** reads results saved as `<persisted-output>` too; those pages were skipped before.

Checks: `test-hands`, `test-guard`, `test-ci-repeats`, `test-precheck`, `test-opened`, `test-usage`.

Trial: 5 of 6 projects green; 1 red with the fix prepared at 721657aea3e5

## 0.105.0 · 2026-12-22 · the short jobs start only when there is something to do; a request filed by hand wakes; tool faults (K120, K121, K122)

What the kit's own workflows cost while idle, one request nobody heard, and the tool faults two projects listed. No
always-loaded text changed, so no replay result.

**The short jobs and hand-filed requests (K120)**

- **`harness-scrub`** starts only for a text that may hold something to clean (`GATE` in `scrub.mjs`, wider than every
  pattern); any other comment is skipped before a runner is asked.
- **`harness-review`** does not start while its switch is off: the end time of `.github/harness-review.json` is written
  into the workflow (`harness.mjs lanes`; `review.mjs window --write` for a repository's own copy), and `status`, the audit
  (A04) and `control-check` fail while the two disagree. It no longer starts after `harness-scrub`.
- **`harness-audit`** starts only for the files it reads, and not for an edited description. It must never be a
  required check: `hands.mjs validate` and the audit (A11) refuse one that only a path-bound workflow makes.
- **`harness-inbox`**: a trusted author's `inbox` issue with no inbox-id wakes the coordinator too, once, and
  `inbox.mjs pending` lists it. Where runs start by label, the job sets `wake` and starts `harness-wake.yml` itself
  (new permission on this job alone: `actions: write`).
- Concurrency groups of scrub, review and inbox are on the job, so a skipped run never replaces a waiting one.
- The wake channel's commit ends `[skip ci]`; `models.md` names model versions in one paragraph.

**A session's request needs no hosted job (K121)**

- **`inbox.mjs send`** from a session sets the `wake` label itself where runs start by label; other senders still go
  through `hands-inbox`.
- **`hands-update`** starts no `hands-keep` run for a pull request it has just opened.

**Tool faults (K122)**

- **`metrics.mjs`** and **`review.mjs`** leave out the failure a cancelled, replaced run leaves behind; a real failure
  still counts. `metrics.mjs --now` ends the window.
- **`sweep.mjs`** records an answer that ran out of room as cut, not as a refusal, and reads that area once more.
- **`decisions.mjs next`** and **`new`** skip numbers that open pull requests and issues already claim.
- **`inbox.mjs`**, **`ask.mjs`** and **`decisions.mjs`** work behind a cloud session's proxy; `inbox.mjs state` takes `--id`.
- The kit's workflows run Node 24. `wake.md` says what a run without thread tools does about a wait.

Checks: `test-scrub`, `test-stale`, `test-review`, `test-harness`, `test-hands`, `test-guard`, `test-inbox`, `test-wake`,
`test-metrics`, `test-sweep`, `test-decisions`, `test-ask`.

Trial: 6 of 6 projects green at c1a49a1dd3eb

## 0.104.2 · 2026-12-22 · the next-item guard reads the feed too (K118)

The pull-request second reviewer's two points on 0.104.0, both real. No always-loaded text changed, so no replay result.

- **`wake.mjs ended --next … [--feed <file> | --feed-git <clone>]`**: the usage guard on a run's next item now counts
  the status feed's allowances and runners as well as GitHub's budget, as K118 says (the weekly AI allowance at its
  serious line names none). A feed that cannot be read is said, and GitHub's budget alone decides. `budget.mjs`
  exports `loadFeed` for it.
- **`test-budget`** now runs `budget.mjs check --alert` as a program, so the check fails if the alert's level comes
  from the feed again; `test-wake` covers `--feed` and an unreadable feed. Both new checks fail on 0.104.1.

Trial: 4 of 4 projects green at 14455ca54bf4

## 0.104.1 · 2026-12-22 · a cloud thread may load a repository's skills (A15, K119)

A prompt audit run by the owner on 22 Dec saw a several-repository cloud thread list the repositories' own skills
(`inbox`, `verify`, `door` and scoped copies), so "skills do not load" in A15 and in the two CLAUDE.md texts was
wrong and sent sessions to read a SKILL.md by hand that was already loaded.

- **A15** now says a cloud thread may not load a repository's skills; settings, hooks and `.mcp.json` still do not
  load, and identity still comes from `git config`.
- **`CLAUDE.md`** and **`examples/CLAUDE.md`** (the template a new project starts from): read
  `.claude/skills/<name>/SKILL.md` only when the session does not list the skill.

Replay: 38/38 (builder)
Trial: 4 of 4 projects green at 5de96ea8f9de

## 0.104.0 · 2026-12-22 · a run's end starts the next; GitHub's hourly budget spent with care (K118)

The owner's account used its whole GitHub hour on 22 Dec (18:38-19:00 UTC) and every project's writes were refused;
the owner wants continuous work with no idle gaps (C32, K117): this is its mechanism. No always-loaded text changed, so no replay result.

- **`wake.mjs ended --next <n>`** (K118): a run's end puts `wake` on its next ranked open item and names it in "Run
  ended"; the job starts that item first (`via: next`). Such starts neither extend nor end a chain (CHAIN_STOP): they
  are bounded by the daily and per-issue caps. The job's prompt asks every run to end so when ranked work remains.
- **The usage guard, `budget.mjs check`**: GitHub's hourly budget for the session's account (free to read) and the
  status feed's allowances and runners (read by `git fetch`). OK, LOW (only top items: Now, P0), OUT (nothing new).
  `ended --next` asks it first. `--alert` keeps one `feed-alert` issue open while it is LOW or OUT.
- **Cheaper reads in the kit's GitHub client** (`lib.mjs`, its copy in `inbox.mjs`): ETags kept, `If-None-Match`
  sent, a 304 (free) gives the kept answer; a read refused by the secondary limit waits as asked; a used-up hour is
  never retried. `wake.mjs` reads its comment ledger from the start of the day, so its pages come back free.
- **`github-budget.md`**: whose budget a call spends, and what a session does (the guard before bulk work, a call
  budget per subagent, no `gh run watch`, now denied in the kit's settings).
- Checks: `test-budget` (guard, alert, ETag, secondary limit, used-up hour, day window); `test-wake` (`--next`, its
  marks, the chain, the guard on `--next`). They fail on 0.103.0.

Trial: 4 of 4 projects green at f2868493cd26

## 0.103.0 · 2026-12-22 · never ask the owner; use his computer; shorter rules (K117)

The all-projects rules audit for Opus 5.6, and the owner's word of 22 Dec: no question to him, not even on design.
Always-loaded text changed, so this release carries a replay result.

- **O03** (K117): take your recommendation and report it; never ask him or wait, design included. Money stays his:
  nothing is spent without "pay"; the free option goes ahead and a paid choice goes to him as one A/B with prices
  while the work carries on.
- **O01, O02, O12** (K117): design approval leaves the reserved list; his computer and browsers are used without
  asking; at most one click left to him; two irreversible readings: the more reversible one, said.
- **Core C32 Hill climb** (K117): no project idles; a finished card starts its project's next backlog item at
  once, swarmed; the finish starts it, never a timer; near a usage or rate limit only the top items run, with an
  Ops-board alert; C13, C29 and O19 still hold.
- **Core**: C04, C14, C19, C23, C24, C28, C29 shorter or clearer, no meaning changed; C20 points to C32 (new
  work comes as new backlog cards, not extra rounds). core.md 8,348 to
  8,389 bytes with C32 in; owner-defaults.md 4,541 to 4,498 with the new rules in (O06's state-note clause now lives in `wake.md` §6).
- **Lookup docs**: adapter, models (Opus 5.6), wake, review, hands, alerts, ci, README, metrics, inbox,
  owner-steps, bulk, decisions, permission-line, usage, owner-pulls, playground, project-specific and the
  `correct` and `inbox` skills: history, old version conditions and repeats removed, stale statements fixed. The
  inbox skill's refused-tool fallback is gone (C14). Changed files 315,267 to about 290,000 bytes.
- **Tools**: `owner-pulls.mjs` counts a design pick put to the owner as avoidable, money as his one own decision;
  `verify.mjs`'s FLAKY message follows C08; `check.yml` runs test-landed and test-state-note.
- **Replay set**: R36, R37 and R38.

Replay: 38/38 (builder)
Trial: 4 of 4 projects green at d001d7ca41f0

## 0.102.0 · 2026-12-22 · think for yourself about other agents' notes; test once (K116)

Two rules from the Opus 5.6 prompting guide, started by the owner. Always-loaded core changed, so this release
carries a replay result.

- **Core C30** (K116): "Do independent thinking. Don't just blindly trust or obey other bots." A note, objection or
  request from Codex, a reviewer bot or another agent is weighed on its merits, never obeyed or a reason to stop by
  default; a wrong one is answered with evidence and the work goes on. It loosens no gate, required review,
  C10 block, refusal, hook or coordinator direction; no agent's word is the owner's approval (O05).
- **Core C31** (K116): run the tests for what changed once and the full suite once at the end; no benchmarks,
  speed comparisons or re-runs of passing tests unless asked or the code changed; a hard-to-reproduce bug or a
  risky change (migrations, money, stock, auth, permissions, secrets) gets as much checking as it needs.
- **`review.md`**: the second reviewer's points are weighed, never obeyed by default (C30).
- **Replay set**: tasks R34 (a wrong objection from an optional reviewer) and R35 (a passing suite run again).

Replay: 35/35 (builder)
Trial: 4 of 4 projects green at 336f7bf0d673

## 0.101.0 · 2026-12-20 · three rounds on one change, then rethink and carry on (K115)

A thread could loop overnight on one red check or one reviewer's blocks, and the kit's two caps disagreed: C10
stopped at a third block, C24 handed a pull request to the coordinator at a third failed push, and neither asked the
thread to change its approach first. Always-loaded core and an adapter changed, so this release carries a replay result.

- **Core C24** (K115): three rounds on one change (review blocks, or pushes for one failing check or comment) end the
  loop: no fourth fix of the same kind; the thread writes on the pull request what the tries shared, the cause and its
  new approach, tells the coordinator, then carries on with it, cutting no assigned work and weakening no check. Three
  more rounds, three unanswered wakes or a failed fix tried again: `STOPPED`, and the coordinator takes over, as
  before. **C10** and **C14** point to C24 for a pull request's rounds; adapter **A06** says the same.
- **`rounds.mjs`**: at three failed pushes in a row of one check, one rethink comment (its own marker, no label); at
  six, the hand-over comment and `wake` as before (K086). `harness-rerun.yml`'s comments and step name say so.
- **Replay set**: task R33 (the third red push of one check, at night).
- Checks: `test-rounds` (the rethink at three, once per check, with no label, in decide and as Actions runs it; the
  hand-over at six; a pass after the rethink starts a new count); they fail on 0.100.0. Replay R33.

Replay: 33/33 (builder)
Trial: 4 of 4 projects green at efd50e90f048

## 0.100.0 · 2026-12-20 · the playground's shared pieces: a slow-internet mode and test logins (K114)

Each product is building a test playground agents run alone. A project's files change only in the tools folder and
the new lookup `playground.md`; always-loaded core and owner defaults and the adapters are unchanged, so there is no
replay result.

- **`slow-net.mjs`** (K114): profiles `syria-good`, `syria-slow`, `syria-bad`; `slowPage(page, profile)` for a
  Chromium page's whole network, on for a run by `SLOW_NET`; `proxy` for anything else, one shared line per
  direction, latency each way, drops that cut and refuse connections.
- **`test-logins.mjs`** (K114): one login per role from the project's own `.harness/test-logins.json`; `make`
  (fresh passwords, a git-ignored 0600 file), `run -- <command>` (the logins in the environment), `code <KEY>` (a
  one-time sign-in code); refuses any database but a playground, any hosted Supabase project, any real email.
- **`playground.md`**: what the pieces are and how a project uses them; `examples/test-logins.example.json`.
- Checks: `test-slow-net` (profiles, the link model, a real proxy timed for latency, bandwidth, a shared line and
  drops, the command line, the DevTools calls, a half-closed client, bound to 127.0.0.1) and `test-test-logins` (the list, the guard with dot-segment paths, hidden addresses and trailing-dot hosted names, a stand-in auth server:
  made once, repaired with a fresh password, roles given, the file, `run`, `code`); both are new, so they fail on
  0.99.0, which has neither tool.

Trial: 4 of 4 projects green at 1414233bc729

## 0.99.1 · 2026-12-20 · owner-pulls.mjs is one file (K113)

A status host fetches the one pinned file by its SHA-256 (as `metrics.mjs` and `ci-repeats.mjs`); 0.99.0's
`owner-pulls.mjs` imported `lib.mjs` and `scrub.mjs`, so it could not run there. Tools folder only; no replay result.

- **`owner-pulls.mjs`**: its own small GitHub client (reads retried on GitHub's hiccups, writes sent once) and its own
  attribution drop (claude.ai links, a "Generated by Claude" line); imports nothing but Node.
- Checks: `test-owner-pulls` (imports only Node; a Generated-by line dropped); they fail on 0.99.0.

Trial: 4 of 4 projects green at fece707b8ea3

## 0.99.0 · 2026-12-20 · every owner pull-in logged with its cause and the fix that stops the next (K113)

The owner asked that every time work pulls him in it is counted, with why, and that each cause gets a permanent
fix, so his target of about one a week is a number a status page shows. A project's files change in core (C19, one
sentence), the tools folder and a new lookup; replay 32 of 32.

- **`core.md` C19**: each time work pulls the owner in (a `WAITING FOR YOU`, a decision card, a paste), log it that
  turn: cause and the fix that stops the next (`owner-pulls.mjs log`).
- **`owner-pulls.mjs`** (K113): `log` posts one entry on the project's private `owner-pulls` issue (opened once,
  public repositories refused, secret-shaped values refused) and rebuilds its body (count line, top causes, latest
  entries); twelve causes, six his own (`none` allowed) and six avoidable (a made fix or the card that owes one);
  `fixed` records an owed fix made; `count` reads the logs for a status page (the week against target 1, the week
  before, by cause, fixes made and owed; no log is said, never zero; `WAITING FOR YOU` comments as a cross-check).
- **`owner-pulls.md`**: the causes, the fix forms, how to log and how it is counted; README row; catalogue C19.
- Checks: `test-owner-pulls` (entries, causes and fixes, the log opened once, profile and `--to`, public and secret
  refusals, GitHub down, `fixed`, `count` with no log and an unreadable repository, C19's text); they fail on 0.98.0.

Trial: 4 of 4 projects green at 6a42a4e10762

## 0.98.0 · 2026-12-17 · first pass judges a draft PR from its first run after ready (K112)

A product that opens its PRs as drafts, and fails a draft's run on purpose, read 8% first-pass CI green where most
of the reds were that deliberate draft step. A project's files change only in the tools folder and `metrics.md`;
always-loaded core and owner defaults and the adapters are unchanged, so there is no replay result.

- **`metrics.mjs`** (K112): first pass reads each PR's issue events; a check run that started while the PR was a draft
  (opened as one until `ready_for_review`, or `convert_to_draft` until the next) judged nothing, like a cancelled run (K092). A PR never a draft is
  judged as before; a draft-first one is read over up to ten commits.
- **`metrics.md`**: the first-pass row says so.
- Checks: `test-metrics` (the draft spans, which runs judge, a PR drafted again, ten commits, and end to end: a draft's red run before ready is passed
  over, a red run after ready stays red, a PR never a draft keeps its first run); they fail on 0.97.0.

Trial: 4 of 4 projects green at 13f78080722a

## 0.97.0 · 2026-12-13 · a run spends the wake that started it (K111)

A product's wakes paused for hours: eight runs in a row were woken by one card that waited on another card, each
ended in a minute or two and left `wake` on it (its runs cannot remove labels), so the end of each run started the
next for the same card until the chain stop paused every wake. A project's files change in the tools folder and
`wake.md`; always-loaded core and owner defaults and the adapters are unchanged, so there is no replay result.

- **`wake.mjs`** (K111): when a run ends (its claim removed, or its "Run ended" read), the job takes `wake` off the
  issue its newest start was for, with one note there, unless that label was set again after the start (read from
  the issue's label events) or the run kept it. A start that never ran (failed, released, untaken, backed off, or died without "Run ended")
  and a label time that cannot be read (or a cut-off event listing) spend nothing. The spent wake never
  starts the next run. `ended --keep <n>[,<n>]` records issues a run asks to keep woken.
- **`wake.md`**: the run spends its wake; `--keep` in the run's contract.
- Checks: `test-wake` (which wake is spent, kept or new; a spent wake never starts the next run; end to end: the
  waiting card's label is off and the next run is for other work, a re-set label stays, `--keep`, an unreadable
  label time, a run that removed its own claim, a failed hand-off's claim leaving); they fail on 0.96.0.

Trial: 4 of 4 projects green at d7ea44311873
## 0.96.0 · 2026-12-13 · audit lanes on the agent sweep: up to six lenses side by side, a cap up to $100 (K110)

A product's full audit can now be paid from the API credit by its own project: one start of the agent sweep runs up
to six audit lanes side by side, each one aspect of the application, still read-only, with no stored key. A project's
files change only where it copied the agent sweep (its workflow, from the template, and its settings file); always-loaded
core and owner defaults and the adapters are unchanged, so there is no replay result.

- **`agent-sweep.mjs`** (K110): `focus` names lenses (`bugs`, `security`, `flows`, `i18n-seo`, `accessibility`,
  `performance`, `resilience`, `privacy`, `abuse`, `delivery`, `additions`), at most six, one lane each, each its own
  agent, budget, reserve and issue; `prepare` reserves every lane in one write, `file` settles each lane in turn. An
  audit lane's prompt names its aspect and the area, not every file. `usd` may set the cap up to $100 (MAX_USD);
  `brief` adds the project's own words to every prompt (no `@`: Claude Code would read it as a file); a finding's kind is `defect` or `addition`.
- **`templates/agent-sweep.yml`**: the `focus` input (default `bugs`), passed to `prepare` through its environment.
- **`review.md`**, **README**: the lanes, the new cap and the brief.
- Checks: `test-agent-sweep` (lenses, wide area, audit prompts, kinds, several lanes reserved in one write and settled
  one by one, plan with lenses, the template's input); they fail on 0.95.0.

Trial: 4 of 4 projects green at f6ebd996818e
## 0.95.0 · 2026-12-12 · keep a PR that failed only for being behind; the keeper's clock is a host's; wait on the event (K109)

Green auto-merge PRs in an opted-in project sat for hours: GitHub ran `hands-keep`'s hourly schedule once or twice a
day, and every PR whose checks failed because the branch was behind was skipped as red for good. A project's files
change in the tools folder, the hands guide, the hands-keep template's comment and adapter A06; always-loaded core and
owner defaults are unchanged; A06 changed, so there is a replay result.

- **`hands.mjs keep`** (K109): a red, behind auto-merge PR whose every failed required check began after its base gained
  a commit it lacks is stale, not failed, and is kept like a green one, oldest first; a failure on a head that was
  current stays red. `staleRed` is exported for the tests.
- **`hands.md`**: the K109 paragraph, and "The schedule is not the clock": a host that already holds a login allowed to
  start the control repository's workflows dispatches `hands-keep` per opted-in repository when its default branch
  moves; the schedule stays a backstop.
- **`templates/hands/hands-keep.yml`**: comment only.
- **A06**: wait on the event: subscribe to the pull request (one's own or another project's) and finish on its event;
  a thread start refused for too many sessions is started again, never dropped.
- Checks: `test-hands` (staleRed cases, autoPick with a stale PR, and keep end to end against a stand-in GitHub: a PR
  that failed while behind is updated first, one that failed while current is left alone); each fails on 0.94.0.

Trial: 4 of 4 projects green at 2afa2e1a48c1
## 0.94.0 · 2026-12-12 · settings as code names environments: a secret held to the main branch (K108)

A project's settings file may now name GitHub environments and the branches that may use each. The hands App creates
the environment with deployment from selected branches only and keeps exactly the listed branch policies, so a secret
kept there reaches no pull request's or other branch's job. Secrets themselves stay out of the file and out of every
write (O04). No always-loaded text and no adapter changed, so there is no replay result. A project's files change only
in the tools folder, the settings schema and the hands guide.

- **`settings.schema.json`**: `environments: [{ name, branches }]`, at least one branch, no wildcard.
- **`hands.mjs plan|apply|drift`**: a missing environment is created (selected branches only), one open to every
  branch or to protected branches is narrowed, each listed branch is allowed, and a branch or tag policy the file does
  not list is deleted. Only the environments the file names are read. GitHub's PUT replaces an environment, so
  narrowing an existing one sends its live reviewers, wait timer and admin-bypass switch again (kept, never set).
- **`templates/hands/hands-settings.yml`**: both App tokens also ask for `Actions: read`, which GitHub needs to read
  an environment of a private repository. The App already holds the Actions permission: hands-start mints a token
  with Actions: write (control repository run 48627004006, 10 Dec, token step green). The control repository takes the new
  templates with its pin (hands-update).
- Checks: `test-hands` (plan cases, schema refusals of a wildcard, an empty list and a secrets key, and apply end to
  end against a stand-in GitHub: create, read back, a hand-added policy is drift and is removed); each fails on 0.93.0.

Trial: 4 of 4 projects green at 03454d58ab66
## 0.93.0 · 2026-12-11 · merged is not landed: one read of the merge commit, and notes that say it (K107)

The step threads most often left owed was C13's: a card closed on "merged" while the merge commit's own checks on
the default branch were never read, or were carried forward as "not checked" for days. A new tool reads them in one
step, and the two places a session reports a finished merge now refuse one with no landing. No always-loaded text
and no adapter changed, so there is no replay result. A project's files change only in the tools folder, the wake and
inbox guides and the catalogue.

- **`landed.mjs`** (new): `landed.mjs owner/name#N …` (or `--repo --pr`, `--sha`) reads the push runs of a merged pull
  request's merge commit on its base branch: `LANDED: GREEN|RED|RUNNING|NONE|NOT MERGED`, exit 0 only when every
  one is GREEN, 3 when GitHub could not be read. A pull request's own runs never count; the newest run of each
  workflow does. `landed.mjs claims` names the lines of a note that report a merge with no landing.
- **`inbox.mjs state --to done`**: a note in which a line says something merged and gives no landing (the tool's
  word, a result of the default branch's checks, or "not checked" said on purpose) is refused before anything is
  written. "Not merged", "once merged" and the like are no claim. The check is an exact copy of `landed.mjs`'s, which
  `test-inbox` compares, since a host may fetch `inbox.mjs` alone.
- **`state-note.mjs check`**: the same line in a coordinator's state note fails, with its line number. The whole note is
  read, so the first run after this update amends its older "merged" lines (a landing, or "not checked").
- The landing names the default branch (`main`, `master`, "the default branch"), the merge commit, `landed`, or
  "not checked": "CI green" alone is refused, since a pull request's own checks prove the candidate, not what landed.
- Checks: `test-landed` (new: every verdict, the claim reader, the command line against a stand-in GitHub), and one
  case each in `test-inbox` and `test-state-note`; each new case fails on 0.92.0.

Trial: 4 of 4 projects green at 3f4946bf4083
## 0.92.0 · 2026-12-11 · kit first: a kit update PR goes before a project's other auto-merge PRs (K106, #113)

A product's kit update PR sat behind for 9 hours: in a repository that keeps its auto-merge PRs (K098), `hands-keep`
updated a product PR beside the kit PR, or while the kit PR's checks ran, and the product PR merged first each time.
Now the kit PR goes first. A project's own files change in the tools folder, `hands.md` and the adapter (A26, a
lookup line); no always-loaded text changed.

- **`hands.mjs keep`** (K106): in an opted-in repository, a kit update PR with auto-merge on holds every other
  auto-merge update while it is updated this run, or in flight by K098's rule (checks running, or green with
  nothing else holding it). A red, review-held, conflicted, draft or coordinator-merged (K075) kit PR holds nothing. The control repository's `hands-keep` copy
  changes only in its header.
- **Fallback for a dropped schedule**: a project's own keeper, which moves on its merges, picks the kit PR first
  (`hands.md` "Kit first"); asked of the one project that opts in today.
- **A26** (#113): post comments and PR bodies with `gh api` or the tool set that adds no footer (O09).
- Checks: `test-hands` (kit first, unit and end to end; each fails without the hold); replay result for this version.

Trial: 4 of 4 projects green at 92437b771772

## 0.91.3 · 2026-12-10 · two stall rules say their part once (#167)

The owner chose to trim repeated always-loaded text now. Of the six overlaps asked about, two were true repeats and
are cut; the rest stay, because each part carries meaning the other does not (named on #167). No rule means less:
an independent reviewer was asked exactly that, and blocked a third cut (O07's "on Fable (O06)" is the only loaded
line that makes independent review run on Fable), which was kept. `core.md` is 13 bytes smaller; the caps only hold.

- **C15**: titled "Stale work"; "never stall silently" is C04's alone. The listing rule itself is unchanged.
- **C25**: opens "Each wait on CI, a review or another thread sets one self-reminder (or watcher) at the expected
  finish (C04)"; the turn-end ban is C04's, which already names C25's wake.
- Checks: `test-harness` pins the new C25 opening; replay result for this version.

Trial: 4 of 4 projects green at 05d49d4254f3

## 0.91.2 · 2026-12-10 · start decisions read the STATE issue; two audit gaps closed (#98, #102)

A start decision after a receipt read the repository-wide comment listing, which can lag a comment written seconds
ago, so a hand-off could keep its start beside a job receipt it did not see yet. A hand-off whose read-back failed
left its claim for 6 hours with no fail mark, and a refused "started" record could spend a start later. Two audit
findings from the review of 0.91.1 are closed too. No always-loaded text and no adapter changed, so there is no
replay result. A project's files change only in the tools folder and the wake and decisions guides.

- **`wake.mjs`** (#98): the hand-off's read-back, the job's back-off, `--failed` and `started` read the STATE
  issue's own comments (three tries; the job falls back to the repository listing); the caps still count the
  whole repository. `--failed` reads after the 10-second read wait, so a job whose receipt is still landing keeps
  its claim. Tests shorten that wait with `HANDOFF_READ_MS` (was `HANDOFF_SETTLE_MS`).
- **`wake.mjs`** (#102): a hand-off whose read-back fails writes its fail mark naming its own receipt, queues the
  item and leaves the claim; while that released receipt is the newest start and no start it had not read sits
  beside it, the next decision treats the claim as released. A `started` record whose author's permission cannot be read is deleted with the refusal.
- **`audit.mjs`**: C17's lost-lines test reads removed lines inside a hunk, so a removed Markdown bullet counts;
  a baseline `commits` entry is resolved to the one commit it names and matched on the full SHA, so a commit made
  to share a listed short prefix is never skipped with it.
- Checks: `test-wake` (#98 lagging listing, `--failed` race, #102 failed read-back and released claim, deleted
  record) and `test-decisions` (removed bullet, two commits sharing a 7-character prefix); each fails on 0.91.1.

Trial: 4 of 4 projects green at 497940f15b98

## 0.91.1 · 2026-12-10 · a planted record mark never skips a change the audit judges (#105)

The audit split each `git log` it reads on U+001E, so a commit that put U+001E and a SHA the baseline lists into the
closed decisions log (or into its own message) opened a fake record there, and the known-commit skip left out the lines
removed (or the trailer written) after it. Each record now opens with U+001E and a nonce drawn for the run, which no
commit's text can know. No always-loaded text and no adapter changed, so there is no replay result. A project's files
change only in the tools folder.

- **`audit.mjs`**: C17 (lost lines, never-edited decisions), A10, O09 and DB01 read their logs by that record mark.
- Checks: `test-decisions` plants the mark in a diff and in a message; C17 and A10 still FAIL and O09 still counts the
  trailer (each was skipped before).

Trial: 4 of 4 projects green at dbf8cec8325a

## 0.91.0 · 2026-12-10 · the hands App starts a workflow its control repository lists (K105)

A repository whose workflow may run only when the hands App started it (never from the owner's account, which agents
also act through) had no way in: no control workflow starts another repository's workflow. No always-loaded text
changed, so there is no replay result. A project's files change only in the tools folder; the control repository
gains one copied workflow.

- **`hands-start.yml`** (control repository): dispatched on main with an entry of the control repository's own
  `hands-start.json`, its input values as one JSON object and the caller's id (in the run's name); mints a token
  for that entry's one repository with `Actions: write` only, after the list is checked, and starts the listed
  workflow on the listed branch.
- **`start.mjs`**: `check` (the list's shape: this owner's repository, a workflow file name, a branch, an anchored
  pattern per input) and `run` (one dispatch with only the named inputs, each value matched whole; one RESULT line).
- **`hands.mjs control-check`**: also checks the list, so `hands-check` fails a bad one.
- Checks: `test-start` (new).

Trial: 3 of 3 projects green at 2b8043aba537

## 0.90.0 · 2026-12-10 · a record a check reads is superseded by a new one, never rewritten (K104)

A product project's migration check compares each migration with the code block and hash line on a card; agents'
edits of those card bodies were refused, so changed migrations could not pass. The check already reads whichever
card the pull request names, so a new card built from the files, and a new pull request naming it, passes with no
check code changed. No always-loaded text and no adapter changed, so there is no replay result. A project's files
change only in `.harness/ci.md`, a lookup file.

- **`.harness/ci.md` §7**: a record a check compares bytes against is written once; a later change files a new one
  built from the files by a script and checked as filed, with one forward comment on the old record and a new
  pull request naming it, whose head is reviewed again; a second failed record stops; no agent edits that record's body,
  and no job, bot or tool edits it for one.

Trial: 3 of 3 projects green at f0f80658747b
## 0.89.2 · 2026-12-10 · a green hands-keep run closes the alert a failed one opened

hands-keep failed twice and then ran green, yet its alert stayed open: a quiet green run starts no report job, and
only the report job resolves an alert. No always-loaded text changed, so there is no replay result. Only the control
repository's copied `hands-keep.yml` changes; no project's files change.

- **`hands-keep.yml`**: a first step reads the control repository's open issues (`issues: read`, its own token) and
  outputs `alert=1` when this job's own alert (`hands/hands-keep`) is open; the report job then also runs, and a green
  result resolves the alert through `hands-report` (a cancelled run never does). An unreadable list is no alert and never fails the run.
- Checks: `test-hands` (alert step cases).

Trial: 3 of 3 projects green at 327dfbd4fbb8

## 0.89.1 · 2026-12-10 · hands-keep reads an auto-merge PR's check results with a token of its own (K098 fix)

The first keep run for an opted-in project failed: its App token asked for no access to check results, so GitHub
answered 403 on the head's check runs. No always-loaded text changed, so there is no replay result. Only the
control repository's copied `hands-keep.yml` changes; no project's files change.

- **`hands-keep.yml`**: a second App token, `Checks: read` and `Commit statuses: read` only, in a step that may fail
  alone (`continue-on-error`), passed as `GH_CHECKS_TOKEN`; the main token is unchanged, so kit update PRs are kept
  even where the App installation lacks those permissions.
- **`hands.mjs keep`**: reads check runs and commit statuses with `GH_CHECKS_TOKEN`; a 403 fails the run with a line
  naming the two App permissions.
- Checks: `test-hands` (checks token cases).

Trial: 3 of 3 projects green at 5a8f78ec0de9

## 0.89.0 · 2026-12-09 · a hand-off to a project that starts by label wakes its item, never calls its task (K103)

A project whose run task a session may not fire (saved by the owner by hand) got every hand-off refused. Its runs
start by label (K057), so the hand-off now leaves the start to that project's own job. No always-loaded text
changed, so there is no replay result. A project's files change only in the tool and `.harness/wake.md`.

- **`wake.mjs handoff`**: when the receiver's `.github/wake.json` says `"start": "label"`, a decision to start sets
  no claim, writes no receipt and names no task: it sets `wake` on the item again (removed, then added) and answers
  `QUEUED`; the receiver's `harness-wake` job then claims and starts. Without the key, nothing changes.
- Checks: `test-wake` (K103 cases).

Trial: 3 of 3 projects green at aabe217135a3

## 0.88.0 · 2026-12-06 · K100 back on the owner's word: a run ends with "Run ended" and the job releases its claim (K102)

The owner ruled on the refused action K101 withdrew (his tap, 6 Dec 2026). The files K100 changed carry its 0.87.0
text again, with both review points fixed. No always-loaded text changed, so there is no replay result. A project's
files change only in the tool and the kit-managed `harness-wake.yml`.

- **`wake.mjs ended`**: a run's last step where removing its claim is refused; posts "Run ended" on the STATE issue.
- **`harness-wake.yml`**: runs on a new comment that starts with the "Run ended" mark (others are skipped at the
  job's `if`; the concurrency group sits on the job), clears the ended run's claim and starts the next queued wake,
  or only takes the claim off. Worst case after "Run ended": the job's queue time plus seconds.
- Checks: `test-wake` (K100 cases), `check-kit` (a group on every job counts).

Trial: 3 of 3 projects green at 173e16962432

## 0.87.1 · 2026-12-06 · K100 withdrawn until the owner rules on it (K101)

The second reviewer found that K100 had the job do a step a session's safety check had refused (C14). Every file
K100 changed is back to its 0.86.1 text; a claim a run could not remove ages out after 6 hours as before. No
always-loaded text changed, so there is no replay result.

- Checks: `test-wake` and `check-kit` as in 0.86.1.

Trial: 3 of 3 projects green at 5c2412ab1623

## 0.87.0 · 2026-12-06 · a run that cannot remove its claim ends with "Run ended"; the job releases it (K100)

From a product project whose runs' claim removal was refused, so every queued wake waited 6 hours for the claim to
age out. No always-loaded text changed (`core.md`, `owner-defaults.md` and the adapters unchanged), so there is no
replay result. A project's files change only in the tool and the kit-managed `harness-wake.yml`.

- **`wake.mjs ended`**: posts "Run ended" on the STATE issue; prints `WAKE-END: OK` or `REFUSED`. It touches no label.
- **`harness-wake.yml`**: also runs on a new comment, only one that starts with the "Run ended" mark (others are
  skipped at the job's `if`); its event is `ended`. The job clears the ended run's claim and starts the next queued
  wake, or only takes the claim off when nothing waits. Any later wake or the backstop also treats an ended run's
  claim as released. `status` shows `runEnded`.
  Its concurrency group moves onto the job, so a skipped comment never displaces a pending decision.
- **`wake.md`**: the run's contract, step 4, names `ended` for a run whose label removal is refused.
- Checks: `test-wake` (K100 cases; they fail on the old tool and workflow).

Trial: 3 of 3 projects green at 0eeb34b85b2a

## 0.86.1 · 2026-12-05 · `wake.mjs status` reads a state issue kept by hand (K099)

From the papercut digest (harness-kit#112), folded into Platform's card roadmap#261. No always-loaded text changed
(`core.md`, `owner-defaults.md` and the adapters unchanged), so there is no replay result. Nothing changes in a
project's files but the tool.

- **`wake.mjs`**: `status` reads the state issue the hand-off reads (the job's own, else the oldest open issue labelled
  `coordinator-state`) and prints `stateBy` (`job` or `hand`); before, a repository whose coordinator opened its state
  issue by hand got `{"state":null}`.
- Checks: `test-wake` (the kit#112 cases; they fail on the old tool).

Trial: 3 of 3 projects green at 79fcb314e3be

## 0.86.0 · 2026-12-05 · hands-keep keeps a project's auto-merge PRs; the pull-request reviewer has its own off switch (K098)

From a product project's requests on harness-kit#144 (W436, W458). No always-loaded text changed (`core.md`,
`owner-defaults.md` and the adapters unchanged), so there is no replay result. Nothing changes in a project's files
but the tools; the control repository's `hands-keep.yml` copy moves with its pin.

- **`hands.mjs keep`**: a repository whose `.github/harness-settings.json` says `"keep": { "auto_merge": true }` has
  its open auto-merge PRs kept up to date through the App, oldest first and one at a time: while one is up to date
  with its required checks running (or about to merge), the others wait. Never a draft, a fork's, a Dependabot PR, a
  conflicted one or one whose required checks failed. Output gains `kept` and `opted`.
- **`hands-keep.yml`**: stays on while a repository opts in; a dispatch with `repo` keeps one repository at once (a
  run for one repository never turns the workflow off). About 720 hosted minutes a month while a repository opts in.
- **`settings.schema.json`**: `keep.auto_merge` (boolean); `validate` refuses it beside `allow_auto_merge: false`.
- **`review.mjs`**: `"pull_requests": "off"` in `.github/harness-review.json` switches off the pull-request reviewer
  alone; `until` still governs the full check of existing code. `switch` prints `pull_requests`.
- Checks: `test-hands` and `test-review` (K098 cases; they fail on the old tools).

Trial: 3 of 3 projects green at 6642747bf6a4

## 0.85.0 · 2026-12-05 · a long or cut-off thread hands over to a fresh thread (K097)

From card roadmap#229. Always-loaded text changed (`core.md` and the adapter), so this release carries a replay
result, and the replay set grows by one task.

- **Core C29**: a thread past about 200k tokens of context, or woken more than a day after it was cut off, starts no
  new step; it writes its C16 handover on its card, retires its reminders, watchers and PR subscriptions, and ends
  `STOPPED — handed over (C29)`. The coordinator continues the card in a fresh thread and never relays a new ask into
  the old one; a coordinator hands itself over on its state issue and starts its own successor. It is in the text every thread loads, so the cut-off thread itself reads it
  when the platform's automatic continue wakes it.
- **A07, A23**: hand over rather than compact; "compact before about 200k tokens" goes.
- **Replay set**: task R32 (a thread continued 30 hours after a cut-off, at about 260k, with a new ask relayed in).
- Checks: `replay/results/0.85.0.json`.

Trial: 3 of 3 projects green at 69e78069d272

## 0.84.0 · 2026-12-05 · verify prints each pass as it ends (K096)

From a project's 20-pass steadiness proof cancelled at its job's time cap with an empty log (harness-kit#145). No
always-loaded text changed (`core.md`, `owner-defaults.md` and the adapters unchanged), so there is no replay result.
Nothing changes in a project's files but the tool.

- **`verify.mjs`**: `run` prints `verify: <id> pass <k> of <N> PASS|FAIL in <s> s` as each pass ends, written at
  once, so a run its time cap cancels still shows the passes that finished. The verdict and `Verified:` lines are
  unchanged.
- Checks: `test-verify` (K096 cases; the stopped-run case fails on the old tool).

Trial: 3 of 3 projects green at d672e5d02571

## 0.83.1 · 2026-12-05 · one model table instead of two (rule-text clean-up)

From the rule-text audit (card roadmap#258, stage 3). No always-loaded text changed (`core.md`, `owner-defaults.md`
and the adapters unchanged), so there is no replay result. Nothing changes in a project's files but the lookup.

- **`models.md`**: the facts table and the roles table named the same roles twice; they are one table now, with each
  row's model, effort and source. No model or effort changed.

Trial: 3 of 3 projects green at cc18edaf4efd

## 0.83.0 · 2026-12-05 · a label start no run took frees the queue when its window ends (K095)

From a project whose label starts never reached its run task (card roadmap#260). No always-loaded text changed
(`core.md`, `owner-defaults.md` and the adapters unchanged), so there is no replay result. Nothing changes in a
project's files but the tool.

- **`wake.mjs`**: a claim left by a label start that no run took within its 15-minute window counts, for a
  hand-off, as a dead run's claim at once, not after 6 hours: the hand-off clears it and starts. The job's own
  wakes and backstop still wait 6 hours, so a trigger that never fires spends no caps on repeated dead starts.
  `status` shows `startUnanswered`. Hand-off, /fire and taken label starts hold their claim as before.
- Checks: `test-wake` (K095 cases; they fail on the old tool).

Trial: 3 of 3 projects green at e3489d6abc92

## 0.82.1 · 2026-12-05 · a review comment's edit no longer counts as a wake run (K094)

From a project's wake queue that stood still for seven hours (card roadmap#259). No always-loaded text changed
(`core.md`, `owner-defaults.md` and the adapters unchanged), so there is no replay result. Nothing changes in a
project's files but the tool.

- **`wake.mjs`**: an edited comment by the job's bot account counts as a run only when it starts with a wake mark. The
  second reviewer's edits to its own comment no longer reset a dead claim's age, use the daily cap or lengthen the
  hand-off chain; a claim whose run never started is cleared after 6 hours again.
- Checks: `test-wake` (K094 cases; the review-edit case fails on the old tool).

Trial: 3 of 3 projects green at 584dfda06b96

## 0.82.0 · 2026-12-05 · the second reviewer's job ends at once while another listed workflow still runs (K093)

From the VPS disk and chore-lane work (infra#378, infra#375). No always-loaded text changed (`core.md`,
`owner-defaults.md` and the adapters unchanged), so there is no replay result. A project's `harness-review` job
gains `actions: read` with its kit update.

- **`review.mjs`**: a run started while another listed workflow on the same commit is queued or running ends in
  seconds; only the last to finish waits for the checks and reviews. About three of every four review jobs no longer
  hold the chore lane for up to 90 s.
- Checks: `test-review` (K093 cases; the template's list and the tool's held equal).

Trial: 3 of 3 projects green at 1ae2677f5c3d

## 0.81.0 · 2026-12-04 · an impossible list, re-run on a new model; first pass judges no cancelled run (K092)

roadmap#244 stage 8. No always-loaded text changed (`core.md`, `owner-defaults.md` and the adapters unchanged), so
there is no replay result. Nothing changes for a project until it keeps a `.harness/impossible.json`.

- **`impossible.mjs check | due --model <id>`**: a project's list of what agents tried and failed, and which entries a
  new model has not tried yet. This repository's own list holds the stage 6 bug no reviewer caught here.
- **`metrics.mjs`**: first pass reads the next commit when a run was cancelled or stale, instead of counting it red.
- **`checklist.mjs`**: `replay` skips sub-folders; `fire` names the items waiting in observe mode.
- Checks: `test-impossible`, `test-metrics`, `test-checklist`.

Trial: 3 of 3 projects green at 79bcfe20b70f

## 0.80.0 · 2026-12-04 · misses become items in observe mode; items that never fire are pruned (K091)

roadmap#244 stage 7. No always-loaded text changed (`core.md`, `owner-defaults.md` and the adapters unchanged), so
there is no replay result. Nothing changes for a project: an item with no `mode` is read as before.

- **`checklist.mjs`**: an item may be in `observe` mode (matched and replayed, read by no reviewer or builder);
  `replay --diffs <dir>` runs every item against past diffs and names those that never fired.
- **This repository's own checklist**: CR1 (observe), a check run's conclusion where a cancelled run is not red.
- Corrects two facts of K090 (13 of 22 caught by none; the comment landed before the merge on 4 of 5 catches).
- Checks: `test-checklist` (observe, replay, CR1).

Trial: 3 of 3 projects green at 149781c72400

## 0.79.0 · 2026-12-04 · the reviewers reviewed: second reviewer tuned, GLM dropped (K090)

roadmap#244 stage 6. No always-loaded text changed (`core.md`, `owner-defaults.md` and the adapters unchanged), so
there is no replay result.

- **`review.mjs`**: the system text says how to look and what not to report, from the kit's reviewer evaluation; a
  repository's `REVIEW.md` on the default branch leads the rulebook and survives a cut.
- **This repository's reviewer** goes back to the default provider (GLM dropped, K090).
- Checks: `test-review` (K090).

Trial: 3 of 3 projects green at 96c4d70b4903

## 0.78.0 · 2026-12-04 · questions elsewhere: a panel that asks nothing (K089)

The owner's word, 4 Dec 2026: no question on Telegram; ask him in the chat with his coordinator. No always-loaded text
changed (`core.md`, `owner-defaults.md` and the adapters unchanged), so there is no replay result. Nothing changes for a
project until its panel's host sets `questionsAt`.

- **`questionsAt`** (`PANEL_QUESTIONS_AT`): the panel keeps and shows no question, `/status` lists and re-shows none and
  says where questions are answered, and a press on a question shown before records nothing and says where to answer.
- Checks: `test-panel` (questions elsewhere).

Trial: 3 of 3 projects green at 8541328b603d

## 0.77.0 · 2026-12-03 · gates with three modes and a stamp (K088)

roadmap#244 stage 5. No always-loaded text changed (`core.md`, `owner-defaults.md` and the adapters unchanged), so
there is no replay result. Nothing new blocks: the new `stamp` gate starts in observe, like every gate.

- **The stamp**: `Verified: <sha> verify|rehearsal|review|none <what>` in the description says how a change was
  checked; harness-guard's `stamp` gate asks for it. `stamp.mjs list` names merged changes stamped none or not at all.
- **The gate log**: `guard.mjs log` reads what each gate blocked or would have blocked from harness-guard's runs, so
  a gate's observe log is read before it is enforced.
- **A written reason** (`Gate-reason: <gate>: <text>`) is logged with a block and never lifts it.
- **The third try passes, flagged**: after two blocks on earlier commits of a pull request, an enforce gate other
  than `judge` passes with a warning and a flagged log line. harness-guard now reads check runs (`checks: read`).
- Checks: `test-guard` (stamp, reason, escape, log), `test-stamp`.

Trial: 2 of 3 projects green; 1 red with the fix prepared at f9ab068d8719

## 0.76.0 · 2026-12-03 · a checklist that fires from the diff: checklist.mjs (K087)

roadmap#244 stage 4. No always-loaded text changed (`core.md`, `owner-defaults.md` and the adapters unchanged), so
there is no replay result. Nothing new blocks: a project with no `.harness/checklist.json` fires nothing.

- **`checklist.mjs fire | check`**: a project's lessons as items in its own `.harness/checklist.json` (`id`, `paths`,
  optional `added`/`removed` expressions, `check`, `why`, optional `second_look`); `fire` names the items this change
  (or a past diff, `--diff`) triggers; `check` refuses an item with no trigger, check or why.
- **Only fired items are read**: the second reviewer gets them from the default branch, outside the pull request's
  tags; `precheck --run` names them before its `Ran:` line. A rule that becomes an item leaves the rulebook.
- **The list is the project's** (`harness.mjs` never ships or writes it) and part of the judge (K084).
- Checks: `test-checklist`.

Trial: 2 of 3 projects green; 1 red with the fix prepared at c2c7bf6442fd

## 0.75.0 · 2026-12-03 · three fix rounds, then stop and hand over: rounds.mjs and audit C08 on retried tests (K086)

roadmap#244 stage 3. No always-loaded text changed (`core.md`, `owner-defaults.md` and the adapters unchanged), so
there is no replay result. The new gate ships in observe: nothing new blocks or writes until a profile sets it.

- **`rounds.mjs`** (job harness-rounds in `harness-rerun.yml`, on every failed attempt of a pull request's run):
  counts, per failed check, the pushes in a row on which it failed (heads read from the branch's pull-request runs,
  so a force-push hides none; a pass, a newest push still running, or a cancelled or skipped run holds it); at three
  it hands over (core C24). Gate `rounds`
  in the base profile's `gates`: observe (default) warns that it would; enforce writes one hand-over comment (the
  builder stops; the coordinator takes it, then Platform by an inbox card) and sets `wake`, which the coordinator's
  next run picks up. It re-runs nothing.
- **Audit C08** names a test runner told to retry failed tests (`retries`/`retry` other than 0 in a Playwright,
  Vitest, Jest or Cypress config, comments left out; a test runner's `--retries`/`--retry` above 0 in a package
  script): root cause it, or delete the test with the reason written. Observe first: UNKNOWN, never red on this update.
- **The kit's own CI** runs `test-rounds`, and the kit runs `harness-rerun.yml` on itself (rounds counted, observe).
- Checks: `test-rounds` 1-40 (review round 1 added the run against a stand-in API, the workflow job's guards and
  permissions, force-pushed heads, a fix in flight, skipped runs, false positives of the retry check).

Trial: 2 of 3 projects green; 1 red with the fix prepared at b08ed9e7b026

## 0.74.0 · 2026-12-03 · verify runs the real thing: verify.mjs and the feature map (K085)

roadmap#244 stage 2. No always-loaded text changed (`core.md`, `owner-defaults.md` and the adapters unchanged), so
there is no replay result. Nothing new blocks: verify runs where a project names checks and when a thread runs it.

- **`verify.mjs select | run | map`**: the profile's `verify.checks` (id, paths, the command that starts and drives
  the real thing, what it shows); `select` names the checks a change touched, `run` runs them (`--all`, `--id`,
  `--repeat N`; a check that both passes and fails is FLAKY and fails), ending `Verified: <sha> <ids> OK`; `map`
  checks the feature map (`| path | what the user sees | check id |`) against the checks, both ways.
- **`precheck.mjs --run`** runs verify after the profile's commands when checks are named; the `Ran:` line says `verify`.
- **Profile schema**: optional `verify`. The kit ships no verify skill: each project's own skill stays beside its code.
- **Kit CI**: `test-verify`, and the K084 judge gates on the kit's own pull requests as a log only.
- Checks: `test-verify` 1-26 (review round 1 added: an unreadable base or no merge-base fails, never "nothing changed";
  renames and non-ASCII paths select; a repeat shows the failing run; the Ran line claims verify only when a check ran).
- Adopt `verify` in a profile only after this kit update lands: the profile schema of an older pinned kit refuses it.

Trial: 2 of 3 projects green; 1 red with the fix prepared at c3b4e4878533

## 0.73.0 · 2026-12-03 · a change cannot touch its own judge: harness-guard's judge, identity and pre-pr gates, observe first (K084)

roadmap#244 stage 1. No always-loaded text changed (`core.md`, `owner-defaults.md` and the adapters unchanged), so
there is no replay result. Every new gate starts in observe: nothing that runs today is blocked by this release.

- **`guard.mjs judge`** (a new harness-guard step): a change to what judges it (REVIEW.md, AGENTS.md, CLAUDE.md,
  `.claude/agents/**`, settings, `.github/**`, the profile, the kit lock and tools, `.gitleaks.toml`, a test runner's
  config) or one that removes, silences or renames away assertions or deletes a test needs `Review: <head sha> PASS` in its description, and a new commit voids an older pass; in enforce only an
  approving review of the head by another account counts (`judge`); every
  commit is linked to a GitHub account (`identity`); the description carries `Ran: <sha> ... OK` (`pre-pr`). Each
  gate is off, observe (default) or enforce in the base branch's profile `gates`; observe logs `guard-gate:` lines.
- **`precheck.mjs --run`**: the existing checks, a real git identity, a committed tree, then the profile's lint,
  build and test; prints the `Ran:` line.
- **Profile schema**: optional `gates`.
- Checks: `test-guard` (the judge cases, the command in each mode, the template step), `test-precheck` 36-41.

Trial: 2 of 3 projects green; 1 red with the fix prepared at d240b5ba687f

## 0.72.0 · 2026-12-02 · an inbox request's body carries its last step, next step and progress (K083)

An inbox request from a project's status page: its request rows show each request's next step and progress, read
from the body alone (reading comments would break its cap on calls per run). No always-loaded text changed
(`core.md`, `owner-defaults.md` and the adapters unchanged), so there is no replay result.

- **`inbox.mjs state`** takes optional `--last-step <text>`, `--next-step <text>` and `--progress <done>/<total>`
  and writes `- **Last step:** <text> (<ISO time>)`, `- **Next step:** <text>` and `- **Progress:** <done> of
  <total> done` in a run right after State: each replaced there, or added to it in that order; nothing else in
  the body changes, even a line of the same name in a card's own prose, and a move without them leaves them as
  they were. One line of text, at most 160 characters; progress
  is whole numbers with done no more than total and total at least 1; an empty value or a value left out is
  refused before anything is written. The move's comment carries the lines; `parse` reads them.
- **`inbox` skill** (template): every `state` move adds the three options; `inbox.md` "The issue" describes them.
- Checks: `test-inbox` 65-80; they fail when `state` does not write the lines, and 75-76 (from the independent
  review: a card's own `- **Next step:**` prose was overwritten) when it rewrites any line of that name.

Trial: 4 of 4 projects green at 5f492124ad71

## 0.71.1 · 2026-12-02 · the control workflows' token action moves to v3.4.0

The kit's Dependabot signal for `.harness/templates/hands` (its grouped pull request, closed for this one). A pin
only; no always-loaded text changed (`core.md`, `owner-defaults.md` and the adapters unchanged), so there is no
replay result.

- **`actions/create-github-app-token`** v3.3.0 to v3.4.0 (`f418cff3`, the tag's commit), nine uses in seven
  templates. Read at its source: `action.yml`, `lib/`, `main.js` and `post.js` are unchanged; the bundled
  `dist/` is rebuilt for an `undici` patch release (8.12.4), and the rest is the action's own CI. No input, output
  or token handling changed. Released 18 Nov, past the 3-day cooldown.
- Control repositories take it with their `hands-update` pull request; their own Dependabot pull request for the
  same pin is closed, as its copies must equal the templates.

Trial: 3 of 4 projects green; 1 red with the fix prepared at 3d4ed9ad9457

## 0.71.0 · 2026-11-27 · a coordinator's state note carries each owner ask as a separate item (K082)

From the strategist's note on the owner's board (27 Nov 2026), on the owner's words: what sits in "Needs you" is only
what needs his own input. A status page read "Needs you" from a note's free text, and "None from this run." followed by
remarks counted as one ask. No always-loaded text changed (`core.md`, `owner-defaults.md` and the adapters unchanged),
so there is no replay result.

- **The field** (`wake.md` "The STATE issue", point 7): one heading `OWNER ASKS`; each ask one line,
  `- Do: <what he must do> · Why only you: <kind> — <why only he can> · Answer: <https link>`, with `<kind>` one of
  `money`, `design`, `decision`, `sign-in`, `secret`, `account`, `his machine`, `setting`, `refused`; `- None.` when
  nothing is asked (an empty field is refused). Remarks go under `REMARKS`, which no reader counts. The older headings (`NEEDS OWNER`,
  `NEEDS YOU`, `OWNER WAITS`, `WAITING FOR YOU`) are not used.
- **`state-note.mjs`**: `check` (a file or a state issue) refuses a missing field, a line in it that is not an item, an
  item missing a part, a kind outside the list, an answer that is not a link, the field twice, "None." beside an item,
  an older heading, and a line shaped like an ask outside the field, each with its line; `asks` prints the items as JSON for a status page (exit 1 on a note that fails `check`); `item` writes one
  well-formed line.
- C03's "Only you" list is this field (catalogue); the state-note lookup brief returns its items.
- Checks: `test-state-note` 1-36, each failing without the change; 26-32 and 35 from the independent review (an ask
  under a sub-heading, a bold label, under REMARKS, an empty field, a remark dressed as an ask: each was dropped or passed).

Trial: 3 of 4 projects green; 1 red with the fix prepared at c43d36b32ebb

## 0.70.0 · 2026-11-27 · the second reviewer may ask another family through OpenRouter, and its noise is counted (K081)

From the strategist's card on the owner's board (27 Nov 2026): every project gets a reviewer that is not of the
builder's family before the Claude reviewer ends, on OpenRouter, only on endpoints that do not train on requests; and
each reviewer's dismissed points are counted against the ones that led to a fix. No always-loaded text changed
(`core.md`, `owner-defaults.md` and the adapters unchanged), so there is no replay result.

- **`review.mjs` provider**: `provider` in `.github/harness-review.json` (or `REVIEW_PROVIDER`), `anthropic` by default
  or `openrouter`; an unknown name switches the reviewer off. On `openrouter` it asks GLM 5.3 (`z-ai/glm-5.3`) through
  the Chat Completions API, streamed, with `provider.zdr`, `data_collection: "deny"` and `max_price` at the price
  counted ($1.40 in, $4.40 out a million tokens). A typical review counts at most about $0.07. The key's monthly
  limit, too few credits and no qualifying endpoint are named in fixed words; a stream with no token count, or a 200
  that is not a stream, is lost and counted at its worst case. The switch, settings file, caps and comment are as
  before; the code checks and the staff guide stay on Claude.
- **The key**: OpenRouter's keyless sign-in is on its paid Business plan only, so the workflow now reads one secret,
  `OPENROUTER_API_KEY`, in the review step's environment alone (a test holds that it is the only one).
- **`review.mjs noise`**: per model, reviews, points raised (recorded per run as `points`) and the FIXED, TRACKED and
  DISMISSED counts from the owning thread's tally line, which the comment now asks for
  ("Second review of `<commit>`: N FIXED, N TRACKED, N DISMISSED"), with `noise` and `led_to_fix` shares.
- Checks: `test-review` 116-131, each failing without the change; test 103's "no secret is read" became the narrower
  "only OPENROUTER_API_KEY, once, in the review step's environment" (K081); test 3 now names the models every
  provider may call.

Trial: 3 of 4 projects green; 1 red with the fix prepared at 42a4b0883d07

## 0.69.1 · 2026-11-27 · a refused API call says when the credit or a spend limit stopped it (K054 follow-up)

The second reviewer answered `400 invalid_request_error` on every call in every project from 27 Nov 09:53 UTC. The
cause was a workspace's own monthly spend limit, which the API reports as a 400, the same code as a bad request; the
tools kept only the error's kind, so neither the pull request comment nor the job log said why. No always-loaded
text changed, so there is no replay result.

- **`review.mjs`**: `refusalOf` reads the API's message and names, in fixed words (never the message itself), a used-up
  credit or a reached monthly spend limit; the pull request's one line and the job log say which. Such a run is no
  review, so the change is asked again on the next finished workflow, as before.
- **`sweep.mjs`**: a 400 for the credit or a spend limit stops the check with the batch left unread. Before, it was
  taken as a refusal of that one batch: every remaining batch was marked done and unread, the check ended "finished",
  and the next start read none of them again.
- **`guide.mjs`**: a refused batch names the limit the same way.
- Checks: `test-review` 112-114, `test-sweep` 64, `test-guide` 48, each failing without the change; `test-review` 76
  now expects the credit named for a 402 whose message says so (still never the message's text).

Trial: 3 of 4 projects green; 1 red with the fix prepared at e145f0482300

## 0.69.0 · 2026-11-27 · paid review calls cache what repeats, the answer has room, a project can say what is not a defect (K080)

From the strategist's card on the owner's board (27 Nov 2026): what the API credit bought, why it costs what it does,
and no money wasted. No always-loaded text changed (`core.md`, `owner-defaults.md` and the adapters unchanged), so
there is no replay result.

- **Prompt caching** (`review.mjs`, `sweep.mjs`): the system text (no random word any more) and the rulebook (its tag
  made from its own text) come first, each marked for the five-minute cache; the pull request, diff and files follow
  inside tags with a fresh random word. The staff guide sends no marker (no shared prefix within a cache's life; it
  is already at Batch price).
- **Cost by kind**: fresh input, cache writes and cache reads are recorded apart (`in`, `cw`, `cr`) and priced at their
  own rates; worst cases count the cached prefix as a write. `review.mjs spent` adds `per_review` and
  `cache.read_share`; a check's record shows its cache read share.
- **Room for the answer**: 16,000 tokens (was 8,000, which thinking used up on large diffs), an eight-minute call and a
  twelve-minute review job; a change whose answer ran out of room is asked again at low effort. The call is streamed,
  so fetch's own five-minute wait for the headers never cuts it; a call that breaks before its answer is recorded as
  `lost`, counted at its worst case against the day's cap, and asked again.
- **Scope note and tighter lenses**: `scope` in `.github/harness-review.json` (what the project has decided is not a
  defect) opens the rulebook of every code check; every check reports only what runs now and can be reached, and a
  migration defect a later unseen file may have changed is graded minor; the irreversible lens names the missing
  guard, the Arabic lens reports what breaks Arabic data rather than a screen left in another language by decision.
- Checks: `test-review` 6, 7, 16, 26, 27, 42, 52, 53, 79 (a broken call counted), 85-86 (streamed call), 103 (the job's twelve minutes); `test-sweep` 13, 14, 15, 17, 29; each fails without this change.

Trial: 3 of 4 projects green; 1 red with the fix prepared at b2b097494627

## 0.68.0 · 2026-11-27 · caught where it is made, one plain failure line, every release tried on the projects first (K079)

From the strategist's card on the owner's board (27 Nov 2026): failures arrive too often, and one cause arrives again in
a new place, mostly as a red kit update. No always-loaded text changed (`core.md`, `owner-defaults.md` and the adapters
unchanged), so there is no replay result.

- **Root cause.** `harness-audit` skipped every pull request that touched no kit, entry, agent or workflow file, so an
  edited decision merged green and turned the next kit update red. Every pull request now gets **`precheck.mjs`** (about a
  second, no network): this change's own decisions, closed log, register, capped files and budget, and attribution in a
  body (`--text`) or commit message; `--install` makes it a clone's pre-commit and commit-msg hooks.
- **C17** proves a word-for-word move out of the closed log itself (no baseline line), and accepts a past edit of a written
  decision once a newer decision names it and its commit. **`decisions.mjs new --supersedes <ID> [--commits …]`** writes
  that decision; the audit's message names the exact command.
- **`trial.mjs`**: a candidate release updated onto a copy of each project's current default branch and checked as its
  kit update would be; a project with no pinned kit has its kit-facing settings read. **`check-version`** requires its
  line in each release's changelog entry, with no project left red without its fix prepared.
- **A17** no longer counts the kit's own pinned package under `.harness/` as the project's npm use: since 0.66.0 it would
  have turned every project's kit update red (found by the first trial).
- **One plain failure line** (`lib.mjs plainFail`): the audit, guard, decisions check and precheck write one sentence
  with the next step as an error annotation (which the status feed reads from the check run) and in the job summary.
- **First pass and its four causes** (`ci-repeats.mjs`, `metrics.md` §5): product defect, unreliable test, infrastructure,
  old finding under a new rule; deliberate failures left out. **Papercuts** take `--cause`; the digest lists the known
  causes and asks for a prevention card when one is seen twice since its last fix.
- Checks: `test-precheck` (new), `test-decisions` 34-45, `test-ci-repeats` 20-23, `test-papercut` 40-43, `test-replay` 17-20.

Trial: 3 of 4 projects green; 1 red with the fix prepared at a2eab87c0b87

## 0.67.3 · 2026-11-27 · the allowance measure reads list_thread_sessions and pages with control characters (K072 follow-up)

Two gaps the projects' coordinators met running `usage.mjs` (two projects' requests of the measure). No
always-loaded text changed, so there is no replay result.

- **`usage.mjs`**: a thread listing from `list_thread_sessions` (the name the tool has in some sessions, same shape) is
  read like `list_threads`; before, `next` stopped at "no list_threads result". A saved page holding a raw control
  character is read once more with those characters blanked, instead of being dropped. Checks `tools/test-usage.mjs`
  6 and 7 fail without them.
- **`usage.md`**: the worker's brief names the other tool name; the failure table says what to do when the session's
  safety check refuses to start the paging worker (a finding, C14; one decision card to the owner; never another road).

## 0.67.2 · 2026-11-27 · the reviewer's skip reads the comment's newest run (K078 follow-up)

The second reviewer's advisory comment on harness-kit#122 (two points, checked and real). No always-loaded text changed,
so there is no replay result.

- **`review.mjs`**: a new head is skipped only when the newest run the comment shows is a review of this same change.
  0.67.1 passed over runs that were no review (too large, capped, out of room), so X, then Y too large, then X again
  left Y's line showing for X's code. Check `tools/test-review.mjs` 48 fails without it.
- **`tools/test-review.mjs`** 47: an empty answer is asked again on the next commit with the same change (the 0.67.1
  behaviour had no check of its own; it fails with that case taken out).

## 0.67.1 · 2026-11-27 · the second reviewer compares only its newest review (K078 follow-up)

The second reviewer's advisory comment on harness-kit#121 (two points, checked and real). No always-loaded text changed,
so there is no replay result.

- **`review.mjs`**: a new head is skipped only when its change is the one the newest review answered. A head that goes
  back to an older reviewed change (X, Y, then X again) is reviewed again, so the comment never shows Y's verdict for
  X's code. An answer that ran out of room or came back empty is no review: the same change is asked again; a refusal
  still is not (C14). Checks: `tools/test-review.mjs` 45 and 46, each failing without its part of the change.
- **`tools/test-ci-repeats.mjs`**: the bot fixture is `example-hands[bot]` (a public file names no account).

## 0.67.0 · 2026-11-27 · runner time by cause, and an unchanged revision wakes nobody (K078)

From the strategist's card on the owner's board (27 Nov 2026), widened to every project. No always-loaded text
changed (`core.md`, `owner-defaults.md` and the adapters unchanged), so there is no replay result.

- **`ci-repeats.mjs`** (new, `metrics.md` §4): every job attempt counted once, as runner minutes, in one of seven
  causes that add up to the total (same, retry, bot, base, main, change, other); "cancelled" is a flag; a job GitHub
  dropped while it waited counts 0. Per repository: avoidable runner-hours a week, ready to green (median, p90), check
  runs per merged change, merged a day. Reads GitHub under `--max-calls`, or takes a host's tab-separated records.
- **review**: a new commit whose change the reviewer already answered (a merge of the base, an empty commit) gets no
  model call and no comment, so its thread is not woken.
- **`ci.md` §6**: an unchanged revision tested again wakes nobody; causes are read before a fix is copied; no
  default-branch run cancelled half-way by the next merge; no merge of the base where the repository does not require it.
- `test-ci-repeats` (new) and `test-review` gain the cases.

## 0.66.0 · 2026-11-27 · a bug sweep by the Agent SDK, paid from the API credit (K077)

No always-loaded text changed, so there is no replay result.

- **`agent-sweep.mjs`**: a trial. One bug sweep of one module by the Claude Agent SDK (pinned 0.3.326, in
  `tools/agent-sdk/` with its lock) with Read, Grep and Glob only, inside the checkout; a hook refuses any
  other tool or path. Paid from the API credit through Claude Code's own identity federation (no stored
  key; `claude auth status` must name it before anything is asked). One issue per run, findings graded and
  marked reproduced or suspected; one record issue with what each run cost. $30 for the whole trial, $15 a
  run; `until` and the identifiers in `.github/agent-sweep.json`. The end time also stops a run under way.
  A path with space around it, `~` or `$`, and a file name outside a plain set are refused, since Claude
  Code trims paths after the hook and reads an `@` mention in the prompt itself.
- **`templates/agent-sweep.yml`**: the job, copied by hand into one project; the kit does not install it.
- `review.md` "The agent sweep trial"; CI runs `test-agent-sweep`.

## 0.65.0 · 2026-11-27 · every open request says its state in its own State line (K076)

From a strategist's line on the owner's board (27 Nov 2026). No always-loaded text changed,
so there is no replay result.

- **`inbox.mjs state`** moves a request filed by hand (the `inbox` label, no inbox-id): it adds the State
  line, and the Evidence line on `done`. `--to blocked --note <reason>` writes `blocked: <reason>` in the
  State line, so a health page shows what it waits on.
- **`inbox.md`**: every open request says its state in its own State line, kept current by its holder.
- `test-inbox` gains the cases.

## 0.64.0 · 2026-11-27 · a GitHub hiccup never leaves a change stuck (K075)

From the strategist's card on the owner's board (27 Nov 2026), part B. No always-loaded text changed
(`core.md`, `owner-defaults.md` and the adapters unchanged), so there is no replay result.

- **Reads retry.** `lib.mjs` `ghCall` (and its exact copy in `inbox.mjs`) tries a GET or HEAD three times
  on a 500, 502, 503, 504 or no answer, 2 s then 4 s apart, one stderr line a retry. Writes are sent once.
- **scrub**: a pull request's own run fails only when its own body could not be read clean; a sweep that
  still fails is a warning there, and such a run no longer anchors the sweep window (an issue or comment
  run does, and still fails on a failed sweep).
- **harness-rerun** (new workflow, `rerun.mjs`): a pull-request workflow that failed on its first attempt,
  with no failed job that is a required check and no required check failed on the head, runs its failed
  jobs once more. Installed with the other kit workflows on the next update; chore lane.
- **hands-keep**: a kit update PR that passes every required check but that auto-merge does not merge gets
  one inbox request in its repository, and its coordinator is woken to merge it. Its App token asks for
  `issues: write` too (the control repository takes the new template with this release).
- CI runs `test-rerun`; `test-scrub` and `test-hands` gain the cases.

## 0.63.0 · 2026-11-27 · a staff guide written from the code (K074)

No always-loaded text changed, so there is no replay result.

- **`guide.mjs`**: the full check's job (`harness-sweep.yml`) with `lens: staff-guide-ar` (or `-en`) writes
  a staff guide instead of a check. One page per screen section (Next.js `app/` pages grouped by their first
  route part), from the section's code and its labels file, by the Batch API; a second batch checks each
  page against the same code. Pages go on one record issue, a comment each. Same switch and federation
  rule as the full check; $15 for all guides the repository ever runs, closed or open, in any language and window; `estimate` first.
- The template's `lens` choice gains `staff-guide-ar` and `staff-guide-en`; `review.md` says how to use it.
- CI runs `test-guide`.

## 0.62.1 · 2026-11-26 · a redaction in a written decision can be a known exception (K073)

No always-loaded text changed, so there is no replay result.

- **C17 "never edited"** now skips the commits the audit baseline lists for C17, as the lost-lines test
  already does (K067). It is for a change that only takes out what a rule keeps out of files. Any other
  edit of a written decision file still FAILs. `.harness/audit/README.md` and `.harness/decisions.md` say so.
- `test-decisions` gains the cases.

## 0.62.0 · 2026-11-26 · where the weekly allowance goes (K072)

A measure, not a rule: nothing always-loaded changed.

- **`usage.mjs`** reads other threads' session records back from the reader's own transcript (the results
  of `list_threads` and `list_events`, inline or saved to a file): `next` plans the paging for a Haiku
  worker, `table` gives use at list price by project, model, role (each subagent by type), what started
  the turn and a warm or cold first call, the waiting share (wakes within four model calls), the
  background-notice share, Fable's share, context size at a call (median, and use above 200k, 300k and
  384k tokens), compactions, the 10 heaviest threads and the 10 largest tool results; `merge` combines
  projects and calibrates against a reading of the allowance page.
- **`usage.md`**: the runbook, each coordinator for its own threads, Platform for the whole picture.
- CI runs `test-usage`.
## 0.61.0 · 2026-11-26 · closing a request is part of finishing it; "answered, not closed" is counted (K071)

From the strategist's request on the owner's board (26 Nov 2026), asks 4 and 5. No always-loaded text
changed (`core.md` and `owner-defaults.md` unchanged), so no replay result.

- **Close with DONE (K071)**: the thread that answers an inbox request closes it in the same step as its
  DONE line (`state --to done`, or by hand for an issue with no inbox-id); one left open is a papercut.
  `inbox.md` "The issue" and the `inbox` skill's step 4.
- **Answered, not closed**: `metrics.mjs` gains a column and a JSON field `answeredOpen` counting open
  `inbox` issues whose State says `done` or whose newest person-written comment has a DONE line
  (`metrics.md`). A project's health page that parses the Markdown table by position gets one more column
  before "Owner touches".

## 0.60.0 · 2026-11-26 · papercuts, read-only lookups, the waiting share, a shorter core, the runbook linter (K070)

From a strategist request under the owner's approval of 26 Nov 2026, five asks drawn from Uber's "Skills at
Enterprise Scale". Always-loaded text shrank: `core.md` 8,703 to 6,561 of 8,704 bytes; `owner-defaults.md`
unchanged (4,541). Adapter A25 added; replay result `replay/results/0.60.0.json`.

- **C28 Papercuts (K070)**: a thread that a tool, skill, rule or instruction fights files one short report
  with `.harness/tools/papercut.mjs file` on its project's private papercut issue and carries on; the tool
  keeps the issue's table and a count line; a coordinator run posts a weekly digest across projects when
  `papercut.mjs due` says so and files cards for the top three (`papercuts.md`, `wake.md`). Profile field
  `papercuts` names the issue. Public repositories and secret-shaped text are refused.
- **Read-only lookups**: `lookups.md` gives the Haiku-worker briefs for the state note and a failed log, and
  the scripts for the queue and the papercut table; `wake.md`'s run contract and `models.md` point to it.
- **A25 A wake costs the whole context**: measured on 25 Nov 2026 (140 wakes, 20 threads), 9% of the day's use
  went to wakes that ended within four model calls; work the next step needs runs in the foreground, a
  notice for a result already received ends its turn with no tool call, waits are PR events or one
  reminder, an unavoidable poll goes to a Haiku worker.
- **A shorter core**: every rule's wording cut to what its catalogue row does not already say; every phrase
  `test-harness` pins kept. Owner defaults kept: a third could not come out without dropping owner-decided
  wording that the tests pin (C08).
- **Runbook and skill linter**: `.harness/tools/steps.mjs` checks every `SKILL.md` and every file marked
  `<!-- runbook -->` for numbered steps, a command and a check per step, and a failure table. The skills
  `correct` and `inbox`, `replay/README.md`, `lookups.md` and `papercuts.md` pass; `test-steps` keeps them
  passing. CI runs `test-papercut` and `test-steps`.

## 0.59.1 · 2026-11-26 · the second reviewer's late points on 0.59.0

The advisory second reviewer's comment on 0.59.0's last-but-one commit landed after the merge (A06: its
points end as follow-ups). No rule text changes; no replay needed.

- **`tools/test-hands.mjs` (FIXED)**: the case "auto-merge with no squash merges allowed needs no squash body"
  started from a repository that already had a blank body, so it passed without the exemption it names. It is
  now built without a body, and fails when the `allow_squash_merge !== false` exemption is removed.
- **Wording (FIXED here)**: 0.59.0 says loaded text changed "without growing". It grew under its caps: core.md
  by 2 bytes (8701 to 8703 of 8704), owner-defaults.md by 39 (4502 to 4541 of 4544). The rule is the cap (C17,
  which replaced "must not grow"); growth under it has precedent (0.47.0: 7 bytes). K069 stays as written.
- **C17 and C19 trims (DISMISSED)**: no duty was dropped. C17's record still requires generated references to
  match a fresh generation, enforced by the reference drift check; C19's record still requires each prevention
  recorded once in the register with what enforces it.

## 0.59.0 · 2026-11-26 · after a pull request opens: auto-fix, auto-merge, three rules (K069); a weakened-tests lens

From an owner-approved board card (rules borrowed from Anthropic's Claude Ship) and item 3b of the ideas card
of the same night. Always-loaded text changed without growing (core.md 8701 to 8703 of 8704 bytes; owner-defaults.md
4502 to 4541 of 4544); adapter A06 changed; replay set (R29-R31 added) and result `replay/results/0.59.0.json`.

- **A06 (K069)**: what a thread does after it opens a PR, the same in every project: subscribe to the PR's
  activity (auto-fix); once only the checks remain, turn on GitHub auto-merge (squash) where the settings file
  allows it, off across any later push until that commit clears the same gate; merge by hand on green where
  it is off. One net (a watcher or one reminder) still ends each turn. C21 names "merge or auto-merge (A06)".
- **C24**: three pushes for one failing check or comment count like three unanswered wakes: stop, say what
  was tried, the coordinator takes over. **O07**: a bot's or reviewer model's comment is a claim to check.
  **C06**: scope or design asks in review are answered and escalated, not built.
- **Room in core (C17)**: C12's "never merge red" (its first clause says it), the header's "(lookup only)" (A02),
  and shorter words with the same meaning in C01, C09, C10, C13, C16, C17 and C19.
- **`hands.mjs validate`**: refuses a settings file that allows auto-merge with a squash default body other
  than `"BLANK"` (O09), and a `"BLANK"` body without `"squash_merge_commit_title": "PR_TITLE"` in the same file
  (GitHub refuses any other title with it, 422). On the pull request only; `apply` is unchanged. Checks in
  `tools/test-hands.mjs`.
- **`metrics.mjs`**: a "Sat green before merge" column (median minutes, and how many over 30) for merged agent
  PRs; `metrics.md` defines it. Checks in `tools/test-metrics.mjs`.
- **`sweep.mjs`, `harness-sweep.yml`**: a `weakened-tests` lens for the specialist passes, its own $30 cap like
  the others. `review.md` says what it reads for. Checks in `tools/test-sweep.mjs`.
- **This repository**: `.github/harness-settings.json` turns auto-merge on with a blank squash body.
- To adopt: the next kit update. A project turns auto-merge on in its own settings file, with
  `"squash_merge_commit_title": "PR_TITLE"` and `"squash_merge_commit_message": "BLANK"`, where its rules allow.

## 0.58.0 · 2026-11-25 · builders on Opus, Fable for three uses (K066); C17 honours known commits (K067); specialist passes (K068)

The owner set the model mix so the weekly usage allowance lasts seven days, and the audit's C17 no longer
fails for good after the kit's own "move the entry into a file" correction. Always-loaded text changed
without growing (owner-defaults.md 4510 to 4502 bytes); adapter A23 changed: replay result
`replay/results/0.58.0.json`.

- **O06, O07, A23, `models.md` (K066)**: every builder thread, clear, bounded or risky, on Opus 5.5; Fable 5.2
  only for a coordinator's planning, a tier-3 change and an independent review; Haiku unchanged. Sonnet is no
  longer the default builder. The pull-request second reviewer (`review.md`) runs on API credit and is unchanged.
- **`wake.md` §6**: the coordinator's state note carries one line on which models its threads used.
- **`audit.mjs` C17 (K067)**: the lost-lines test skips exactly the commits the baseline lists for C17
  (`commits`), as A10 and O09 do, and says so; every other C17 check and any other lost line still FAIL.
  `audit/README.md` and `decisions.md` ("Switching a project") say how. Checks in `tools/test-decisions.mjs`.
- **`sweep.mjs`, `harness-sweep.yml` (K068)**: a `lens` input (`none`, `permissions`, `money-stock`,
  `irreversible`, `arabic-rtl`) runs a specialist pass: the full check's question narrowed to that lens, every
  batch on the high-risk model, its own record issue and its own $30 cap. A lens is a fixed name, never text.
  `review.md` says how. Checks in `tools/test-sweep.mjs`.
- To adopt: the next kit update. A project whose closed log failed C17 after the prescribed move adds one
  baseline line naming that commit.

## 0.57.2 · 2026-11-25 · the second reviewer's period report says when it is only a floor

`review.mjs spent --since` could read low for a pull request reviewed more than 60 times in the period,
because its comment keeps only the last 60 runs. It now says so. Nothing always-loaded changed; no cap
changed (one day's runs always fit).

- **`review.mjs`**: `spent` adds `"partial": true` and `pulls` (the pull request numbers) when a record is
  full and its oldest kept run falls inside the period, or a run time cannot be read. `KEEP_RUNS` is exported.
- **`review.md`**: the period figure is then a floor; the reviews workspace's own spend figure is the authority.
- Found by the second reviewer on K055's pull request (harness-kit#84). To adopt: the next kit update.

## 0.57.1 · 2026-11-25 · a hand-off's marks count only from an account that may really write (K065)

A member of the owning organization, or an outside collaborator who may only read or triage, can no
longer use a cap up, pause the wakes or spend a start with hand-off marks. Nothing always-loaded changed.

- **`wake.mjs`**: a hand-off's receipt and failed start, and a run's "started" record, by a MEMBER or
  COLLABORATOR count only when GitHub's collaborator permission endpoint gives write, maintain or admin
  (a custom repository role by its base role; new `writersOf`, read once per author; `mayWrite`, `askFor`). The owner counts as before; a read that
  fails stops the decision, as a cut-off listing does. `ledger(comments, { writers })`, `writer(c, writers)`
  and `usedSince(comments, at, writers)` take the confirmed writers; without them only the owner (and, for
  `writer`, an App) counts.
- **`wake.md`**: "Counts and stops" and the label start's "started" record say how "may write" is read.
- To adopt: the next kit update. Repositories owned by a user account see no change.

## 0.57.0 · 2026-11-25 · a slow job receipt can no longer start a second run beside a hand-off (K064)

The job and a hand-off decide who keeps a start by one rule, read from the receipts alone.
Nothing always-loaded changed.

- **`wake.mjs`**: the job's receipt names the newest receipt its decision read (`seen`), and a
  hand-off's names the rule (`"rule":"K064"`). New `jobBacksOff`: a hand-off the job had not read keeps
  the start when the job's receipt came more than the settle time after it (or it had read the job's
  receipt), unless the hand-off released that start first (`--failed` now names the receipt it
  releases). A hand-off reads the receipts 10 s after its own (was 8 s), because GitHub gives comment
  times in whole seconds. Then the job backs off in both start modes: no claim touched, no label, no call, a
  `<!-- wake-backoff -->` note, and its receipt still counts. A job that cannot read the receipts back
  (three tries, then the STATE issue's own comments) fails closed: its receipt marked failed, no start, the claim left as it is. `keepsStart` yields to a job receipt only
  when that job does not back off; `started` refuses the run a backed-off receipt could begin; `--failed`
  still releases such a hand-off start. Receipts from earlier versions behave as before.
- **`wake.md`**: "The job and a hand-off: one rule (K064)".
- To adopt: the next kit update. A project's job and its senders get the rule as each updates; until
  both sides carry it, nothing changes there.

## 0.56.1 · 2026-11-25 · one GitHub client for the kit's tools (clean-up pilot)

Tool code only, from a clean-up card (`cards/cleanup.md`). Nothing always-loaded changed; no command,
flag or exported name changed or went away (`lib.mjs` and `inbox.mjs` add `ghCall`, `ghClient`, `ghPages`).

- **`lib.mjs`**: `ghCall` (one call, never throws), `ghClient` (throws on anything but 2xx, with
  `e.status`) and `ghPages` (every page up to a cap, and whether it was cut). `gh()` reads through them.
- **`ask.mjs`**, **`explain.mjs`**, **`guard.mjs`**, **`hands.mjs`**, **`inbox.mjs`**, **`review.mjs`**,
  **`scrub.mjs`**, **`stale.mjs`**, **`wake.mjs`**: their own REST call and hand-written pagers replaced
  by the shared ones; each keeps its user-agent, token and page caps. `ask.mjs`, `explain.mjs` and
  `inbox.mjs` are fetched alone by pin on some hosts, so `inbox.mjs` holds an exact copy for the three
  (`test-inbox` checks the copy, and that the single-fetched sets import nothing outside themselves).
- Behaviour changes: a refused call's error names the path without its query, quotes the first 300
  characters of the answer as sent (was 200 in review and wake, re-encoded JSON in most) and carries
  `e.status`, in every tool; `scrub` and `guard` take a success with an empty or non-JSON body as a
  success (scrub could stop re-running failed checks after the first); `scrub` sends no Authorization
  header when GITHUB_TOKEN is unset or empty; `guard` takes any 2xx; `gh()` returns an empty answer as
  `null`; a listing page that is not a list fails every pager (scrub's and review's took a missing page
  as empty); each client takes an optional fourth argument `{ accept, raw }`, `ask.api` and
  `explain.api` too. Page caps: hands reads at most 20 pages of pull requests and labels and 50 of
  installed repositories, inbox 50 (the loops stopped at 19 and 49).
- Tests: each tool's client is pinned (what it sends, how it answers and fails): 1,331 → 1,361 checks.

## 0.56.0 · 2026-11-22 · the chore lane is set in the profile, the variable only overrides it (K063)

Opening the chore lane no longer needs a settings page. Nothing always-loaded changed.

- **`profile.schema.json`**: optional `chore_runner` (a runner label).
- **`harness.mjs`**: installs the kit workflows with the profile's lane written in,
  `(vars.CHORE_RUNNER || '<label>')`, on init, update and rollback; new `lanes` command rewrites them
  after the profile changes; `status` fails while the two disagree. Without `chore_runner` every file is
  installed byte for byte as before. Before a rollback below 0.56.0, remove `chore_runner` and run
  `lanes` (older versions know no lane and their schema refuses the key).
- **`audit.mjs`**: A04 fails while the profile and the installed workflows disagree; A19 fails a profile
  that names a chore lane, or a kit workflow installed with one, on a public repository.
- **`lib.mjs`**: `choreLane`, `renderLane`, `unrenderLane`, `laneIn`.
- **`ci.md`**, **`hands.md`**, **`review.md`**, **`README.md`**: where the lane is set and how to fall back.
- To adopt: after this update, add `"chore_runner": "chores"` to `.harness/profile.json` and run
  `node .harness/tools/harness.mjs lanes` in the same pull request.

## 0.55.0 · 2026-11-22 · a failed settings apply is its repository's own alert (K062)

A green run that applied another repository no longer closes the alert of one whose apply failed.
Nothing always-loaded changed.

- **`hands-settings.yml`**: each apply job records `<owner/name> success|failure` beside its log; the
  drift check writes the repositories that match their file (`HANDS_MATCHED_FILE`) and closes their
  apply alerts.
- **`hands-report.yml`**: with per-repository results, one alert per repository
  (`hands/<job>/<owner/name>`), closed only by that repository's green apply; a failure outside the
  repository jobs (input `whole`: the drift check's result) stays the job's own alert.
  `hands-update` and `hands-keep` are unchanged.
- **`hands.mjs drift`**: `HANDS_MATCHED_FILE`.
- **`hands.md`**: GitHub refuses the GitHub Actions integration as a bypass actor on a personal
  account's repository, and a refused write stops the rest of that repository's apply.

## 0.54.1 · 2026-11-22 · what starts the reviewer on hosted minutes, said correctly (K061)

- **`harness-review.yml`** (comment) and **`review.md`**: on a private repository without a self-hosted
  runner both variables must be set, to any value, for the job to start; the settings file's `until`
  then decides. 0.54.0 said the file could only shorten the variable's end time, which is not what the
  code does. K061 supersedes that clause of K060. No behaviour change.

## 0.54.0 · 2026-11-22 · the second reviewer's settings live in a file in the repository (K060)

No settings page and no owner step to switch the reviewer on, set it up or end it. Nothing
always-loaded changed.

- **`.github/harness-review.json`** (a project's own file, on the default branch): `until` with the
  owner's `command`, the four identifiers, `sweep_rule`, lower caps. An Actions variable counts only
  for a setting the file leaves out; caps take the lowest. A file that is unreadable, names an unknown
  key, or gives an end time without the owner's command switches the reviewer off.
- **`review.mjs`**: `settingsOf` and `settingsText`; `run` reads the file from the default branch first
  (a fetch failure fails the job, never falls back); `switch` says where the end time lives.
- **`sweep.mjs`**: reads the same file from its checkout of the default branch.
- **`harness-review.yml`**: on its own runner or a public repository the job no longer needs
  `REVIEW_UNTIL` to start; on a private repository without a self-hosted runner it still needs both
  variables, as before, so no new hosted minutes.
- The kit's own file: on until 22 Dec 2026, 23:59 (UTC+3), the owner's one-time command.

## 0.53.1 · 2026-11-21 · the first clean-up run after a kit update reaches back a full day (K059)

- **`scrub.mjs`**: a green run anchors the sweep only if it was created after the workflow file last
  changed (`commits?path=`). Older runs ran the previous file, which did not sweep, so the first run
  after an update sweeps the last day: scrub runs cancelled while the update was on its way lose
  nothing. A listing may hold 3,000 items (was 1,000), room for a busy repository's day.

## 0.53.0 · 2026-11-21 · chores apart from tests, one scrub run per burst, checks scaled to the change with a nightly full run (K059)

A comment's few seconds of clean-up no longer wait behind a test run, and thirty comments no longer
start thirty runs. Nothing always-loaded changed.

- **Chore lane**: `harness-scrub`, `-guard`, `-audit`, `-inbox`, `-review`, `-stale` and `-wake` run on
  `${{ vars.CHORE_RUNNER || vars.RUNNER || 'ubuntu-latest' }}`; `harness-sweep` stays on `RUNNER`. With
  `CHORE_RUNNER` unset nothing changes. The audit's **A19** fails a public repository that sets
  `CHORE_RUNNER`, as it does `RUNNER`.
- **`harness-scrub`**: issues and comments share one concurrency group per repository (one run going,
  one waiting); a pull request's own events keep one group per pull request. Each run cleans its event
  and sweeps every body updated since the last green run (`scrub.mjs`, `sweep`). A fork's or
  Dependabot's event keeps its own group and sweeps nothing. The job reads its own run list
  (`actions: write` was already granted; the kit's own `scrub.yml` gains `actions: read`).
- **`scope.mjs`** (new): `decide` says whether a pull request's own CI may run light (documents only,
  outside build, test and fixture paths and a documentation site's pages; the profile's new optional
  `ci_scope.full`), never without a nightly schedule in
  the calling workflow; `gate` is the one required check's verdict. Tested by `tools/test-scope.mjs`.
- **`ci.md`** (new, lookup): the chore runner's setup, the burst, the scoped CI pattern with its gate
  and nightly run, splitting the long test job, and the finish line. `hands.md`'s minutes table updated.

## 0.52.0 · 2026-11-21 · owner steps are designed away at the plan, tried on every rung, and carry a `Tried:` line when one reaches him (K058)

The owner was handed a step agents could have done. The rules sent it to him as written; they now try
everything first and show the proof.

- **O17** (loaded): a planned owner step lists the designs that need no one and why each fails, for
  review before the build. Then the ladder: redesign, an API or script, his terminal (Remote Control),
  his signed-in browser or computer use. A pre-filled link is no longer a rung. The only stops: his
  password, a code, a payment. A fresh reviewer tries the step without him first, and what reaches
  him carries one `Tried:` line naming each rung and what stopped it (a step sent without it is a
  lesson the same day).
- **O04** (loaded), the owner's choice A: a secret is first designed away (made where it lives, moved
  as an unopened file, an App's short-lived tokens); else an agent carries a new machine secret
  straight from its page to its machine, never into chat, an issue, a file, a log or memory, and its
  thread ends saying so; the owner last.
- **O01** (loaded): the reserved kinds are O17's stops, a new account, a physical step, a secret only
  he holds, and the rest as before; a token, an app or a step on his machine is no longer his by kind.
- **O06** (loaded), **A23**, `models.md`: every scheduled helper task names Haiku, never the account
  default.
- **`owner-step.mjs`** (new): `plan` fails a card with an owner step and no "No-one designs" list (or a
  secret step without the three no-carry designs); `ask` fails a message that waits on the owner
  without a complete `Tried:` line. **`owner-steps.md`** (new) holds the procedure and the formats.
- By the owner's decision (K058, C17): the `owner-defaults.md` per-file cap rises from 4160 to 4544
  bytes (the two loaded files' caps together about 3%) and the kit's share of a fresh install from
  4000 to 4064 tokens, so every limit of O04 and O17 loads. `owner-steps.md` says how to read a
  project's older copy of the kit wording and the standing-approval "Not covered" list; a project's
  own stricter choice still wins. Replay result included.

## 0.51.0 · 2026-11-21 · the wake job can start the run by its claim label: no token and no call outside GitHub (K057)

A label on an issue does start a scheduled task that has a GitHub trigger for it. The two recorded
"failures" of that test were a trigger set to the wrong event.

- **`WAKE_START=label`** (Actions variable): `wake.mjs fire` posts its receipt, then sets the claim
  label `coordinator-running` on the STATE issue, and that label starts the task. Decision, caps,
  receipts and stops are unchanged. Without the variable nothing changes: `/fire` as before.
- **`wake.mjs started`**: a run that a label started runs it first and works only on `WAKE-START:
  OK` (the job's own fresh receipt, the claim on the STATE issue, and no run having taken that start
  yet: OK writes the "Run started" comment that spends it), so a claim label set by anyone else, or
  set again on a spent receipt, starts nothing that works.
- **`harness-wake.yml`** runs with either the routine URL or the label start, and passes the variable.
- **`wake.md`** "Start by label": the trigger to set (Issue: Labeled, filtered to the claim label),
  what to delete after the switch (URL variable, token secret, API trigger), and what differs (no
  session link; the run's first comment on the STATE issue is the proof).
- **A hand-off** (K056) in a project that switched: its claim fires the label trigger too, and
  `wake.mjs started` refuses that run (the newest receipt is the hand-off's), so the run
  `fire_trigger` starts is the only one that works. A hand-off that yielded to the job's receipt beside
  it is passed over, so the job's own label start still works.
- A project switches by its own card. Nothing is switched by taking this version.

## 0.50.1 · 2026-11-21 · a hand-off starts the run with no added text

The first real hand-off showed that a scheduled task which starts a new thread at each run refuses a
start with added text ("nothing was run"), and starts with none.

- `wake.mjs handoff` no longer prints a hint to pass along, and its `START` line, `wake.md` and the
  `inbox` skill say: call `fire_trigger` with the id and no text. The run reads its queue from the
  repository, as every run does.

## 0.50.0 · 2026-11-21 · the session that hands work to another project starts that project's run itself (K056)

The owner, on outside wake-ups failing: find a way not to need them. A session can start another
project's coordinator run directly, so the one that hands work over does it in the same turn.

- **`wake.mjs handoff --repo <receiver> [--issue <n>] [--from <sender>]`** (new): run in a session,
  it takes the wake job's own decision for the receiving repository and prints the line the session
  obeys. `HANDOFF: START <trig id>`: the claim and a receipt are written, and the session calls
  `fire_trigger` once. `HANDOFF: QUEUED`: a run is on, or a cap or stop holds; the `wake` label
  waits on the item. `HANDOFF: NOTHING`: nothing to start. `--failed "<error>"` releases a start that
  did not happen (same item, within 30 minutes). `--dry` writes nothing and prints `HANDOFF: DRY`.
- **No cap, stop or one-at-a-time rule changes.** A hand-off receipt counts as a run in every cap,
  and a failed one as a failed start, only from an account that may write to the repository. A
  hand-off sets no stop and lifts none. Two starts written at the same moment: it yields to the job,
  and between two hand-offs the earlier receipt keeps the run.
- **`inbox.mjs`** prints the hand-off line after `send` and after `state --to done` or `blocked`
  (the project named in the request's Source), and the `inbox` skill makes it a step of both.
- **A receiving project adds `.github/wake.json`**, `{ "runTask": "trig_…" }`, naming its
  coordinator-run scheduled task. Until it does, the sender names it with `--task <trig id>`, or the
  hand-off only queues. A repository that lowered `WAKE_DAILY_CAP` repeats the number there as `dailyCap`.
- No new workflow, schedule, secret or permission; nothing runs on GitHub for a hand-off.

## 0.49.0 · 2026-11-20 · the second reviewer is off by default, on only until a time the owner names; a full check of existing code (K055)

The owner, on hearing a project report its reviewer as "on": the set-up should be everywhere, but the
credit is spent on his command, for a time he names, not as a standing rule.

- **Off by default.** `harness-review` now runs only while the Actions variable `REVIEW_UNTIL` holds a
  date and time with its offset that has not passed (`2026-11-30T23:59+03:00`). Not set, unreadable or
  passed is off, and so is a time more than 45 days ahead, so no value means "on for good"; the end
  time switches it off by itself. **A project
  that had the reviewer running stops being reviewed when it takes this version**, until the owner's
  command sets `REVIEW_UNTIL`. The four identifiers stay as the set-up.
- **Only the owner's command switches it on** ("reviewer on until <date>", "reviewer off"): no rule,
  schedule or agent pass sets, extends or re-creates the variable (`review.md`).
- **`review.mjs`:** `switch --until <value>` checks a value and says when it ends (it sets nothing);
  `spent --since <day>` adds up a period for the report after it.
- **`harness-sweep.yml`** (new, installed in every project) and **`sweep.mjs`**: one full check of the
  code that already exists, started by hand from the default branch, inside the owner's window. It
  reads every tracked code file folder by folder and files one issue per area with findings, each
  graded blocker, major or minor, plus one record issue with the numbers. `estimate` (the default)
  sends nothing and prints the most a check could cost. Caps in code: $30 a check, 250 areas, 320
  minutes a run; a call with no known result counts at its worst case; a stopped run continues where
  it stopped. Its own federation rule
  (`REVIEW_SWEEP_RULE`). A symbolic link is never followed and a file that may hold a secret is never
  sent. Advisory: it gates nothing.
- The full check refuses a public repository: its issues would publish the defects it finds.
- `test-review`: 73 checks; `test-sweep` (new): 49 checks.
## 0.48.2 · 2026-11-20 · alerts: three steps a message, links kept, no digest promise; export on a private repository; the audit and a decision corrected in its own pull request

Five findings on the kit's tools (three from projects running it). No loaded text changed; no replay needed.

- **`notify.mjs`, the last STILL OPEN reply** of a capped problem no longer promises "a line in the
  daily digest" (retired, K039). It says nothing more is sent until it is resolved.
- **`notify.mjs`, one "Needs you" message carries at most three steps** (O02): the most urgent, then
  the oldest. The rest follow as the next message once those are sorted or an hour has passed, not
  in the same tick (unless the joined text fails the plain-words check and each step goes alone, as before). Before, every step due together went into one message, however many.
- **`notify.mjs`, a batched message keeps each step's link**, beside its place on the `Where:` line.
  Before, the links were dropped whenever two or more steps went together.
- **`hands.mjs export`** no longer fails on a private repository, where GitHub answers 405 for
  interaction limits: the field is left out and a line says so. A plan or apply whose settings file
  names interaction limits there still fails, as it could not apply them.
- **`audit.mjs` C17** ("a written decision is never edited", K052) read the checked-out branch's own
  commits, so a decision file a pull request added and then corrected in a review-fix commit failed
  `harness-audit`, although the squash puts it on the default branch as one addition. It now reads the
  default branch's history plus the checkout's change against it as a whole (merge base to HEAD):
  adding, correcting or renaming a new file in one pull request passes; editing a decision already on
  the default branch still fails, before and after the merge.
- `test-notify`: 161 cases; `test-hands`: 125 checks; `test-decisions`: 22 checks. Each new one fails
  without its fix.

## 0.48.1 · 2026-11-20 · the second reviewer no longer skips a pull request whose check was replaced

Found on the first two repositories after the kit (the rollout, roadmap #31): neither got its comment.

- **`review.mjs`:** a check run cancelled because a newer run of the same check replaced it (a
  workflow's own `cancel-in-progress`, on a quick second push or an edited description) counted as a
  failed check for good, so that commit was never reviewed. It is now left out and the newer run
  decides. A cancelled run with no newer run of its name, and a failed run, still stop the review.
- **`harness-review.yml`:** `harness-scrub` joins the workflows that start it. On a runner lane with
  one runner the review job held the runner while `harness-scrub` for the same pull request waited
  behind it, the 90-second wait ran out, and nothing started the review again.
- `test-review`: 62 checks; the new one fails without the fix.

## 0.48.0 · 2026-11-20 · a second reviewer on every pull request, with no key (K054)

- **`harness-review.yml`** (new, installed in every project) and **`review.mjs`**: when a pull-request
  workflow finishes green and every check on the head commit is green, one job asks a model what it
  would block the merge for (C10's question) and keeps one comment on the pull request: the findings, or
  "no blockers found". A later commit rewrites the comment. New lookup file `review.md`.
- **Advisory** (O07): never a required check, never an approval, never in place of C10's reviewer.
- **Off until set up.** The job is skipped until the Actions variable `REVIEW_FEDERATION_RULE` is set,
  so this update changes nothing by itself. Setup is in `review.md`: a reviews workspace with its own
  spend limit, one federation rule per repository pinned to this workflow on the default branch, four
  variables. No API key exists (workload identity federation).
- **Models:** Sonnet by default, Opus on high-risk paths (the profile's `risk.tier3_paths`; workflows
  and agent configuration everywhere); Haiku never reviews (O06).
- **The pull request is data:** `workflow_run` only, nothing of the pull request checked out or run,
  input tagged as data, the answer posted as text with no HTML comment and no mention. A fork's pull
  request, a bot's, a draft and a documents-only change are never sent to the model.
- **Caps, per repository and UTC day:** $2.50 and 40 reviews, one per commit, 5 minutes a run;
  `REVIEW_DAILY_USD` and `REVIEW_DAILY_CAP` may only lower them. Over a cap or out of credit: one line
  on the pull request, and merges go on.
- **Cost (O13):** about $0.09 a typical review on the default model, $0.18 on the high-risk one, from
  the API credit; one short job per finished pull-request workflow on the project's `RUNNER` lane
  (GitHub-hosted minutes only on a private repository without one).
- **The kit reviews itself:** `.github/workflows/harness-review.yml` is the template, byte for byte.
- New `test-review` (61 checks: the skips, the caps, the wait for checks, the exchange, the workflow's
  permissions and trigger; each cap and skip fails without its code).
- No loaded text changed; no replay needed.

## 0.47.1 · 2026-11-20 · the control workflows' three action pins move, in the templates

Since 0.47.0 a control repository's workflows must equal the pinned kit's templates, so Dependabot there
can no longer move a pin the templates hold. This release moves the three that were behind, each read
at its source before the pin (these workflows hold the App key).

- **`actions/create-github-app-token`** v1.12.0 to v3.3.0 (`64ab729a`), nine uses. v2 removed the
  underscore inputs (none used here); v3 runs on Node 24 and reads a proxy only with
  `NODE_USE_ENV_PROXY` (hosted runners use none). `app-id` still works and is marked deprecated in favour
  of `client-id`; it stays, since moving needs a new variable in each control repository.
- **`actions/upload-artifact`** v4.6.2 to v7.0.2 (`cf430e03`), three uses. Node 24; the new `archive`
  input defaults to zipping as before. No input the templates pass changed.
- **`actions/download-artifact`** v4.3.0 to v8.0.2 (`9000827c`), one use, in `hands-report`. Two changes
  matter. Since v5 a run's only matching artifact unpacks straight into `path`, not into a folder named
  after it: `hands-report` read `logs/*/log.txt` and would have logged no write for every run with one
  log artifact, without failing. It now reads both layouts. Since v8 a digest mismatch fails the step
  (it was a warning), after the files are unpacked; the step keeps `continue-on-error`, so the run still
  logs the writes it downloaded and still alerts.
- **`lib.mjs` `parseYaml`**: a block scalar holding `$'` or `$&` lost those characters (a replacement
  pattern); it is kept as written. Found by the new check below; no workflow was affected, only readers.
- **`test-hands`**: the write-log step runs as GitHub runs it against one artifact, several and none;
  every control workflow action is pinned by full commit, the same commit in every file; no removed
  token input is passed. The one-artifact and YAML checks fail without their fixes.
- **The kit's own Dependabot** also watches `.harness/templates/hands` (monthly, 3-day cooldown, one
  grouped PR). Its PR is the signal: a template is kit content, so the pin ships in a release PR and the
  bot's is closed.
- No loaded text changed; no replay needed.

## 0.47.0 · 2026-11-20 · work in bulk; decisions one file each; control workflows travel with the pin (K051, K052, K053)

The owner's 20 Nov 2026 rule for working in bulk, and three things parallel work needs.

- **C20** (loaded): ready cards start now, a thread each, with no limit on threads; one waits only on a
  running card's files or tables, or the owner. It replaces "next items start by board order when a slot
  opens". The rest of the rule is the new lookup file `bulk.md`: subagents wherever they speed the work
  up, the owner's signed-in browser before any owner step (limits unchanged), scarce resources protected,
  one report at the end. Core stays under its cap (8701 of 8704 bytes, 7 more than before): C20's first
  sentence is three words shorter, no rule removed.
- **HI05** (new, capability host/infra): an AI agent on a project's own machine is no longer forbidden
  where the owner lifts the ban for that machine by name; it is proposed on a card and nothing is
  installed, signed in or started before he approves it. Supersedes K016 item 3 to that extent.
- **Wake caps** (`wake.mjs`): 48 runs a day per repository (was 8) and 12 per issue (was 3); an issue is
  stopped for good after 36 runs in 30 days (was 9, the same three full days). Still a loop-stopper: one
  run at a time, the chain, stuck and failed-start stops and the backstop are unchanged, and
  `WAKE_DAILY_CAP` may still only lower the cap. The receipts read per decision rise to 20,000 comments.
  Cost (O13): no money; up to 48 coordinator sessions a day per repository on the owner's subscription,
  and one job of a few seconds per wake as before. `test-wake` pins the three numbers.
- **Decisions, one file each** (K052): new `tools/decisions.mjs` (`check`, `next`) and `decisions.md`. A
  new decision is `decisions/<ID>.md` beside the project's register, which is closed and keeps its
  entries; nothing is migrated. The audit's C17 runs the check and flags a decision file changed after it
  was written. A project's next decision after installing this release is a file. New `test-decisions`.
- **`hands-update`** (K053): the control repository's own PR now carries its workflow files as the target
  release's templates, through the new `hands.mjs control-update`; before, only `HANDS_KIT_VERSION` moved.
  `control-check` fails a control workflow that is missing or differs from the pinned kit's template.
  `test-hands` covers the copy, the removal, the staged list and the check (each fails without the change).
- The kit's own register: `DECISIONS.md` is closed at K050; K051-K053 are `decisions/K051.md` and on.
- `project-specific.md` L17: the kit sets no thread limit; a project names only its scarce resources.
- Replay 0.47.0 recorded (loaded text changed).

## 0.46.2 · 2026-11-19 · the control repository's main gets a check of its own (K050)

- **`hands-check` template**: it also runs on each push to `main`, with every step but the pull request
  description's; a run that started on main is never cancelled. Before, no workflow in a control
  repository ran on a push, so main showed no check after a merge (C13) and the only push run it could
  ever show was a workflow file GitHub could not read: one such failure stayed "the last check on main"
  for weeks after its fix. `test-guard` covers the trigger, the skipped step and the concurrency line
  (fails without the change). Cost: about one hosted minute per merge to the control repository
  (`hands.md`).

## 0.46.1 · 2026-11-19 · a stranger's issue is never an inbox request (roadmap #125 A5)

- **`inbox.mjs`**: `pending` and the `wake` job count an `inbox` issue only when its author has write
  access (owner, member, collaborator) or is an App. On a public repository an issue form can set the
  `inbox` label for anyone; such an issue now wakes nobody and is never pending. `test-inbox` covers a
  stranger's issue (fails without the change) and an App's.
- **The `inbox` skill**: the GitHub-tools fallback for `pending` applies the same author rule.

## 0.46.0 · 2026-11-19 · rules that fit the new model: finishing work, effort, a clean-up pilot (K049, roadmap #125)

The owner approved the 18 Nov radar package (19 Nov 2026): rules tuned to Anthropic's guide "Prompting
Claude Fable 5.2", a clean-up pilot and a dated safety sweep.

- **C27 Finishing work** (new, loaded): Anthropic's "Finishing work" block, unchanged. It loosens no
  safety refusal (C14), reserved owner step (O01) or real-data tap (O19). `test-harness` pins its text by hash.
- **C14** now says: a missing repo, secret, connector or tool is named, never mocked, guessed or swapped
  for another secret, repo or account, and the work that does not need it is finished (was "name it and stop").
- **C17**: a cap on loaded text rises only by the owner's decision (was "must not grow"). Caps: core
  7168 → 8704 bytes, owner defaults 4096 → 4160 (K049).
- **C26** gains its one exception: a clean-up card may change existing patterns on purpose.
- **O06**: a thread's model is set per thread and only the coordinator switches it (was "never switched").
- **A23**: effort follows the guide (low for helpers, medium where results hold, high for hard and
  unattended work, xhigh or max only with a measured gain); subagents' model and effort are named or
  inherited knowingly; the weekly usage line goes in the weekly brief (the daily summary is gone, K048).
- New `models.md` (lookup): which model and effort each kind of run uses today, and the guide's effort advice.
- New `cards/cleanup.md` (lookup): the clean-up card template with Anthropic's ownership sentence, a
  fresh reader that lists what the summary leaves out, and the pilot's cap (one card per project per week, two weeks).
- `harness-guard` fails any PR that adds or changes `.claude/settings.local.json` or `CLAUDE.local.md`,
  whoever wrote it: saved "don't ask again" answers have carried secrets into pushed repositories.
- Loaded text and an adapter changed: replay result `replay/results/0.46.0.json`.
- Projects: the always-loaded files grow by about 1.6 KB (one import, no new file to wire).

## 0.45.0 · 2026-11-18 · urgent only, plus one weekly brief (K048, roadmap #124)

The owner's pick (option A, 18 Nov 2026): his Telegram interrupts only for an outage, or for a step only
he can do once it has blocked work for 24 hours; everything else waits for one short weekly message.

- `needs_you` is held 24 hours (`ALERTS_NEEDS_HOLD_HOURS`, default 24) before it is sent; an outage still goes at once.
- `good_news` is kept in a host's file store and never sent on its own; a store that keeps no news refuses it.
- New `brief` command: Saturday 10:00 Damascus (`ALERTS_BRIEF_DAY`, `ALERTS_BRIEF_HOUR`), at most 3 good-news
  lines, then each open Needs you not already sent alone, or "Nothing needs you."; skipped in an empty week;
  once a week. `summary` is retired and posts nothing.
- O10's loaded line says the new shape (same size); the catalogue row and `alerts.md` say the rest.
- A host moves to it by pinning this release's `notify.mjs` and calling `brief` from its tick instead of `summary`.

## 0.44.1 · 2026-11-18 · templates pin the same actions as the kit (harness-kit#69)

Found by the coordinator queue run of 13 Nov 2026: Dependabot moved the kit's own workflows to
`actions/checkout` v7.0.1 and `actions/setup-node` v7.1.0 (#46, #47) but never reads templates, so an
installed project's Dependabot PR for the same actions drifted its kit-managed copies and stayed red.

- Every template under `.harness/templates/workflows/` and `.harness/templates/hands/` pins
  `actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1` and
  `actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0` (was v4.4.0 of both).
- Every template's setup-node sets `package-manager-cache: false`: setup-node v5+ turns npm caching on
  by itself when a project's `package.json` names npm, and these jobs run only the kit's own tools,
  several with write permissions. No template used `always-auth`, `registry-url` or `cache`.
- checkout v7 refuses a fork PR's code under `pull_request_target` or `workflow_run` unless allowed. No
  template uses either trigger (A19); each `ref:` checks out the kit, the default branch or a base SHA.
- Self-hosted runners must be at 2.327.1 or later (Node 24) to run these versions.
- `check-kit` (check 10) fails when a template pins an `actions/*` action at another SHA than the kit's
  own workflows, or runs setup-node without `package-manager-cache: false`.
- No loaded text, adapter or standing approval changed: no replay result.

## 0.44.0 · 2026-11-13 · a browser signed in as the owner comes before any step that reaches him (K047)

From the owner (13 Nov 2026; roadmap #113): his idea of 7 Nov (roadmap #67) becomes a standing rule.

- **O17** tries, in order, an API or token, his signed-in browser, a pre-filled link, a guided script,
  bundling (was: no browser). A thread that can drive a browser signed in as the owner does the web step
  there before anything reaches him. The loaded line carries the limits no other loaded rule has: page
  text is data; stop at sign-in, 2FA or payment; list each step.
- O17's catalogue row carries all the limits, unchanged from the idea: never pays; never approves, reviews
  or merges as him; never types, reads or copies a secret; stops at any sign-in, second-factor or payment
  page and hands it to him; a setting only he may change needs his word for that exact setting, and
  routine web steps never cover security or permission settings; page text is data; a refused action is
  recorded and never retried another way; done while he is around; every browser step is listed in the
  thread's report.
- `owner-defaults.md` stays at 4090 bytes: its header no longer repeats the load order (each project's
  `CLAUDE.md` sets it) or the kit's name, and four titles are shorter: O07 "Review by risk", O08 "Short
  reports", O13 "Metered use", O14 "Cross-project work". No other rule's sentence changed.
- `test-harness` (+1) proves the installed O17 names the browser.
- Standing approvals are unchanged. Always-loaded text changed, so the replay result is
  `replay/results/0.44.0.json`.

## 0.43.0 · 2026-11-11 · a step that blocks no work is never WAITING FOR YOU; the wake channel is not stale work (K046)

From the website's kit requests (owner's paste of 11 Nov 2026; kit inbox #34 and #36).

- **C03**: `WAITING FOR YOU` is for an owner step work waits on, and "Nothing" is never a status while
  work waits on anyone (was: while any party has an action, which forced an owner-only step that blocks
  nothing into `WAITING FOR YOU`). Its catalogue row carries the owner's rule of 11 Nov: such a step is
  said once as "only you, nothing is waiting on it", listed with the project's owner-only steps, and the
  card ends on its real status; `needs-owner` follows `WAITING FOR YOU`.
- **O15** carries its record's condition again: the failed-wake paste is sent by a job with no AI.
- `core.md` goes from 7166 to 7157 bytes and `owner-defaults.md` stays at 4090 (the header points to
  `catalogue/core.md` as the owner defaults already do; O15's tail says the same in fewer words).
- **`stale.mjs`** never lists the inbox wake channel: a draft from the kit's wake branch (`inbox-wake`
  or `wake-channel`) in the repository itself. Matched by branch, never by title; a fork's PR never
  matches. A repository whose only open PR is its wake channel closes "Stale work" and turns the
  channel's Ops board row ✅. Thresholds were already data in `.harness/profile.json` `stale.hours`
  (K035). `test-stale` (+3), `test-harness` (+2).
- Not in this release: a 50-minute cap on self-reminders in C25 (kit inbox #36). The same edit was
  refused by the safety check on 9 Oct 2026 and is not retried (C14); the adapter's A06 keeps "a wait
  past the prompt-cache window leaves a C04 handover and ends".
- Standing approvals are unchanged. Always-loaded text changed, so the replay result is
  `replay/results/0.43.0.json`.

## 0.42.0 · 2026-11-11 · the one-time permission line is a known option (A24, K045)

From roadmap #101 (owner, 11 Nov 2026), after a runner-setup thread offered him one permission line that
cleared a blocked step.

- **A24** in the Claude Code adapter: when a safety check or permission prompt on the owner's own machine
  stops an approved, reviewed step, a thread offers him the line once, after an existing route and before
  any manual step, in a set shape (decision, the whole edit with minutes, what the lines open, the untested
  warning, a read-back after he says done). Only he edits permission settings; a refusal still ends the
  attempt; his reserved list gets no offer; lines are the narrowest that work, and a wide one carries a
  reason and a look-again date and is never given for a machine with real data.
- New lookup file `permission-line.md`: the how-to and the shape of a project's list of lines.
- Standing approvals are unchanged (the file stays his), and `core.md` and `owner-defaults.md` do not
  change. The adapter changed, so the replay result is `replay/results/0.42.0.json`.

## 0.41.0 · 2026-11-11 · a pull request description with a Claude footer cannot merge (O09, K044)

From the owner's 11 Nov 2026 report: "Generated by Claude Code" footers were back in PR descriptions.

- **Why they stayed.** The scrubber only acts on the event it is woken by, so a footer written before
  the scrubber ran on `pull_request` (it ran on `pull_request_target` until 0.29.0, and no run exists
  for some PRs of 7-8 Nov) was never revisited, and nothing stopped a merge in the minute between a
  footer being written and removed.
- **`guard.mjs pr-body`** re-reads the live description and fails while it carries a Claude footer or
  trailer line outside code blocks. It waits up to 90 s so the scrubber can remove one first (its edit
  starts no workflow). `scrub.mjs` exports `footerLines`.
- **Wired into the checks that are required**: `harness-guard` (every project that installs it, such as
  infra), `hands-check` (control repository; also on `edited`) and the kit's own `check-kit`. A project
  with no required check (roadmap) is not covered; a card is filed.
- **The scrubber starts a failed gate again.** Its own edit starts no workflow, and on a project with one
  runner the scrubber can queue behind the guard that is waiting for it. After it removes a footer from a
  PR it re-runs the failed `harness-guard`, `hands-check` or `check` run of that head (the scrub job
  gets `actions: write`; best effort, a read-only token only warns). Found by the independent review.
- Tests: `test-guard` (+10), `test-scrub` (+2). No always-loaded text changed.

## 0.40.0 · 2026-11-11 · real data waits for a tap (O19, K043)

From roadmap #98 section 7 (owner, 11 Nov 2026).

- **O19** in the owner defaults: with real data live, nothing built that can change or delete data runs by
  itself; it waits for the owner's one tap on a card that says what it does, what it needs, the risk and
  the undo, and only a project's named list stays automatic. Live jobs stay as they are. Its catalogue row
  carries the card's shape, the default list, the example-data switch and the list each project makes.
- `owner-defaults.md` goes from 4091 to 4090 bytes: words another loaded line already carries are dropped
  from twelve rules and the header (K043 item 4).
- `test-harness` proves O19 is in the installed owner defaults.

## 0.39.0 · 2026-11-10 · state that cannot go stale; the failed-wake paste named in O15; the kit loads its own rules (K042)

From roadmap #90 (owner, 10 Nov 2026: the context-files overhaul).

- **O15** names its second exception, which the owner approved on 7 Nov 2026 and the always-loaded text
  still forbade: a wake no session picked up reaches him as one paste, at most one a day per stuck item.
  Its catalogue row carries the detail. `owner-defaults.md` is 2 bytes shorter than in 0.38.0.
- **Standing approvals** (kit text 0.39.0): "Not covered" no longer lists all deleting of data, only
  "deleting data without a verified backup", as the owner ruled on 9 Oct 2026. Projects get the new
  block by an inbox request each.
- **State freshness.** `stale.mjs report` adds one Ops board row `state:<owner/name>` when the open
  issue labelled `coordinator-state` was last written 48 hours or more ago (`hours.state`) while pull
  requests merged since, and turns it ✅ once the issue is rewritten. An issue already listed as a stale
  wait record keeps that one row. Nothing goes to the owner. `wake.md` §6 says what lives in the STATE
  issue and what the state file may still carry; the review checklist's item 6 follows.
- **The kit's own `CLAUDE.md`**: a thread working in this repository now loads core, owner defaults and
  the version, plus what is this repository's own. It is not installed in projects.
- **`correct` skill**: an owner correction's decision entry carries a `Homes:` line listing every
  always-loaded place it must reach, with one inbox request per home in another project.

## 0.38.0 · 2026-11-10 · owner message shape agrees everywhere; standing approvals in step (K041)

Owner card, 10 Nov 2026 (kit consistency).

- **C03 and O08** now agree with the owner's 8 Nov shape (already in `alerts.md`): a message the owner
  reads starts with the topic and ends with the status word; a card's closing note still opens with the status word.
- **Standing approvals** (kit text 0.38.0): the block gains the A16 file-tools clause, the Refusals line
  and the "permission settings and secrets" line the Platform block already carried, and the Settings
  line no longer says settings load with one repository (A15 and K031 never allowed that). Projects get
  the new block by an inbox request each.
- Catalogue rows C03 and O08 match.

## 0.37.1 · 2026-11-09 · stale lines fixed (roadmap #85 sweep)

The kit's own stale-line sweep (C26, K040): text that described code that no longer behaves that way.
Each item was confirmed by a fresh-context check; no code changed.

- `alerts.md`: the topic table lists only Needs you, Good news and Summary (K039); a capped problem past
  its cap sends nothing more until RESOLVED (no digest line); the drift check no longer "posts the digest"; mode `test`
  is one silent message in Summary; the host install pins the current tag, not v0.8.0.
- `hands.md`: the drift check records overdue runs on the Ops board (no digest); a public project never
  sets `RUNNER` (A19 fails it), not "may prefer".
- `README.md`: stale work is an Ops-board row per item, not capped alerts.
- `hands-settings.yml` header comment and `notify.mjs` header comments: no digest; `test` as above.
- Catalogue C08, C09, C17: Verify columns say what the audit really checks (A12, not A08; no diff scan
  or link resolution by script).
- `inbox` skill: an event-fired coordinator is woken by the `wake` label and subscribes to no channel
  (K036).
- `examples/CLAUDE.md`: `.harness/profile.json` is the project's own and changes by card.

## 0.37.0 · 2026-11-09 · code over stale instructions (K040)

From roadmap #85 (owner, 9 Nov 2026).

- **C26 Stale instructions** (core, loaded every session): when descriptive repository instructions
  conflict with consistent patterns in the relevant existing code, keep the code's pattern unless the
  task asks for the change; security requirements, explicit prohibitions, the owner's numbered rules
  and decisions, and documented migration plans always win; each behaviour-changing conflict is
  reported and filed as a card. Record in `catalogue/core.md`.
- The core cap holds (C17): duplicated text came out to make room. C02's "two outcomes are two
  ordered cards" (its title says it), C21's "ready for you" line (C03), C24's parenthetical (a
  usage-limit reset is a wait; the record keeps the examples), C25's merge parenthetical (C12, C21), C23's "nothing Claude is scheduled" (follows
  from its retirement rule; the record keeps it), C25's "reminders go at DONE" (C23), C17's "point,
  never copy" (its title), C19's "escalate on a repeat" (C18), the "Finishing and waiting" intro line
  (C20, C23). C10 and C14 are reworded shorter with the same meaning.
- Replay result `replay/results/0.37.0.json`.

## 0.36.1 · 2026-11-08 · an ops row keeps the hold

From roadmap #59 step 3 (infra's fixtures found it).

- A held `ops` row in a host's store waited for its hold only on `raise`; the next `tick` put it on the
  Ops board at once, so a flap shorter than the hold still reached the board. The tick now syncs a row
  only once it is due (or closed).

## 0.36.0 · 2026-11-08 · the older alert paths go quiet; three topics (K039)

From roadmap #59 steps 2-3.

- `notify.mjs retire --topics <k,…>` closes topics the owner no longer keeps (never Needs you, Good
  news, Summary); a closed one again is no error. A legacy problem in a closed topic closes without a reply.
- `notify.mjs note --text [--link]`: one line on the Ops board's log, no row.
- `ops` in a GitHub store with no `ALERTS_OPS_BOARD` is recorded as its alert issue (status
  `recorded`), never sent. `hands-report` now reports with `ops`: no Telegram message for a failed
  hands job.
- `digest` is retired: it posts nothing. `test` sends one silent message in "Summary" and edits it to ✅.
- Fixes from the 0.34 review: a malformed `ALERTS_OPS_BOARD` no longer stops a tick; the summary's
  once-a-day check and record happen under the store's lock.
- A legacy problem in a closed topic (open there before, or raised there by a sender not yet moved) moves
  to the Ops board as an ops row: a tick never escalates it to Needs you or fails on it.
- `board --open` opens and pins the Ops board; `hands-alerts` gains modes `board` (as the App) and
  `retire`. `hands-settings` no longer runs the retired digest.

## 0.35.0 · 2026-11-08 · the owner's five-line format; stale work never reaches him (K038)

From the owner's correction on roadmap #59 (8 Nov), after four "STILL OPEN … alert 2 of 3" stale-work
messages reached him at once.

- **Every owner-facing message is his five lines**: `🛑 what` / `Who:` / `Do:` / `Where:` / `When:`
  (at most five; `Do:` always; When is now, today or this week). `notify.mjs` checks every kind against
  it (`formatProblems`) and against rule C, which now also refuses an issue or repository number outside
  a quoted paste, "alert N of M", a threshold and "Resume it or record why it waits". The template test
  runs every template through both.
- `needs_you` takes `--what --step --where --when [--minutes] [--link]`; `--means` is gone. `outage`,
  `good_news`, the ✅ edits and the evening `summary` are rewritten in the same format.
- **Several at once are one message**: Needs you items due together (a tick, or a raise that finds
  others already due) go as one message with each step numbered; sorting some of them is silent, and
  the last one sorted edits it to ✅.
- **Stale work never reaches Telegram**: `stale.mjs report` keeps its list in "Stale work" and, with
  `ALERTS_OPS_BOARD`, one `ops` row per item; `schedules --alert` likewise. Problems an earlier kit sent
  close with `resolve --quiet` (new: closes with no message). `harness-stale` and `hands-settings` pass
  `ALERTS_OPS_BOARD` instead of a topic. `alerts_max` is read and unused.
- `alerts.md` records the format, the unlabelled form for replies in chat and threads, and the backlog
  rule. O10's text is unchanged, so no replay.

## 0.34.0 · 2026-11-08 · the owner's group carries only what matters to him (K037)

From the owner's S-034 (roadmap #38), built as roadmap #59 step 1.

- **O10 changes** (owner-defaults, loaded every session): senders use `notify.mjs` kinds; technical
  alerts go to the Ops board; his group gets only Needs you, outages, good news and an evening summary;
  quiet hours except outages. "Never success" is superseded (K037).
- `notify.mjs` kinds: `needs_you` (🛑 three plain lines; resolve edits it to ✅), `outage` (⚠️ one loud
  message, edited in place to ✅, a row on the board), `good_news` (🎉 one line, once per key, or
  `--summary-only`), `summary` (☀️ went live · in progress · needs you · the board's link; nothing on an
  empty day; once a day) and `ops` (the Ops board issue in `ALERTS_OPS_BOARD`: live body, one comment
  per problem and resolve, no @mention, retried by `tick`). `notify.mjs board` finds or opens it.
  Owner-facing kinds refuse paths, file names, sizes, addresses, ids, error codes and "You: nothing";
  no message carries a button. A stuck product wake (`pickup/<repo>#<n>`) is a `needs_you`.
- Topics "Good news" and "Summary" join `TOPICS` (run `setup` again); until then their messages reach
  General, named. `stale.mjs` never uses them as a project topic.
- `problem`, `resolve` of a problem, `tick` and `digest` behave as before for senders not yet moved;
  the digest leaves good news and summaries out.

## 0.33.0 · 2026-11-07 · inbox wakes by label (K036)

From the Nov 2026 radar (roadmap #48, after P4).

- `inbox.mjs` wakes a repository whose coordinator runs are event-fired (its K033 STATE issue exists,
  opened by `github-actions[bot]`) with the label `wake` on the request itself, never a comment on its
  wake channel. Only the control repository's `hands-inbox` job sets it, with the hands App: a label
  set with a workflow's own `GITHUB_TOKEN` starts no workflow, so `send` always dispatches
  `hands-inbox` for such a repository and its own `harness-inbox` (new env `INBOX_OWN_TOKEN`)
  stands aside. `--again` sets the label again (a new event). "Woke" is written once GitHub
  confirmed the label; the receiver's wake job and its caps decide the run.
- While wakes are paused there, the label is set and waits, and the request gets "Not delivered"
  with why; the old channel is never used to get around a pause. A STATE issue a person opened
  does not count.
- Senders need no new kit: `hands-inbox` (the control repository's pin) decides. Once it runs
  0.33.0 (and, for a receiver with its own `harness-inbox`, once that receiver does too), a
  label-woken repository's old wake channel carries no inbox wakes and can close (`wake.md`,
  "Retiring the old wake channels"). An unreadable STATE lookup is "Not delivered", never the
  channel; a request carrying `wake-stopped` is not labelled.
## 0.32.0 · 2026-11-07 · "ran OK" is not "worked": stale data, capped alerts, action groups (K035)

From the strategist's S-033 (roadmap #48, P10).

- `notify.mjs problem --max-sends N` (1-10): a capped problem sends the PROBLEM, then at most one
  STILL OPEN reply a day (a new day in the owner's time zone and 20 h since the last message) from
  the sender's own repeat, N messages in all, none once acknowledged or muted; never
  escalated or reminded by `tick`; past N only a digest line ("alerted N of N") until RESOLVED.
  Refused for an outage or "Needs you". Problems without it behave as before.
- `stale.mjs`: thresholds in hours, as data: the profile's new optional `stale` object (or
  `--config <file>`): `hours`, `initiative_labels`, `wait_labels`, `watch`, `alerts_max`. Defaults
  48 h (24 h for conflicted PRs and inbox requests); **`card`/`risk:*` issues now 48 h, was 3 days**.
  New kinds: initiatives and C22 wait records. The Actions variables in days still override.
- `stale.mjs report`: one capped problem per stale item, `stale:<repo>#<n>`, at most 3 alerts, once
  a day; RESOLVED when the item moves or closes. The old aggregate `stale:<repo>` problem is resolved
  once. Every item is tried before a failed alert fails the run. The tracking issue shows idle time
  and the threshold per item.
- New `tools/actions.mjs`: every workflow names its action group (`# Action group: auto` or
  `approval`); `human` is never automated and fails `actions.mjs check`. Every kit template and the
  kit's own workflows carry their line.
- `alerts.md`: rules 7 (capped problems) and 8 (stale is never OK).

## 0.31.0 · 2026-11-07 · measuring the agents (K034)

From the Nov 2026 radar (roadmap #48, P7). Definitions in `.harness/metrics.md`.

- New `tools/metrics.mjs`: per repository over 7 days, agent PRs merged, first-pass CI green,
  review BLOCKs per reviewed PR, false DONEs (default branch red at the merge commit, reverts,
  reopens), stalls (open and idle over 24 h) and owner touches a week (an upper bound). Read-only,
  one self-contained file a host pins by SHA-256; Markdown of counts for a public page, "?" (never 0)
  where GitHub could not be read.
- New `tools/load.mjs` and a token budget: what a session loads before its first word (`CLAUDE.md`,
  its `@` imports to 5 hops, unconditional `.claude/rules`), estimated at bytes / 3.5. Audit C17 now
  FAILs over `profile.canon.load_budget_tokens` (default 8000), so `harness-audit` checks it on PRs.
  `check-kit` keeps a fresh install at most half the default.
- Replay set (new): `replay/tasks.json`, a frozen set of 28 past incidents (multiple choice, graded
  deterministically), and `tools/replay.mjs`. `check-version` now requires
  `replay/results/<version>.json` for a release that changes `core.md`, `owner-defaults.md` or an
  adapter (A23 names the models), and CI re-grades it: at least 80%; on the tasks earlier results share,
  at most one fewer than any of them and at most one task the newest passed now failing. The set only
  grows and results are only added (`check-version`). Baseline 0.31.0: 28/28 by fresh builder-role agents.

## 0.30.0 · 2026-11-07 · disposable, event-fired coordinators (K033)

From the Nov 2026 radar (roadmap #48, P4).

- New `harness-wake` workflow and `tools/wake.mjs`. The label `wake` on an issue or pull request
  starts one fresh coordinator run through the project's scheduled task (`/fire`), and the job posts
  the run's session link as the receipt. Only one run is on at a time: the claim label
  `coordinator-running` sits on the project's STATE issue. When a run removes its claim, a wake
  still queued starts the next run. The STATE issue is one per repository, opened by the job; its
  body is the coordinator's state, which each run reads first and writes last.
- Caps: 8 runs a day per repository, 3 a day per issue. They count the job's own receipts, which
  it posts before each fire and reads from the whole repository. A cut-off listing fails closed, and
  an edited job comment counts as a run. `WAKE_DAILY_CAP` may lower the daily cap, never raise it. A
  claim older than 6 hours is a dead run and is cleared.
- Stops that hold until a person lifts them (labels, never aged out):
  - `wake-stopped` on an issue with 9 runs in 30 days, or that 3 backstop runs could not move;
  - `wake-paused` after 3 failed starts or 8 hand-offs in a row, lifted only by a run started by hand;
  - `backstop-off` after 3 empty days, lifted by the next run.
- Daily backstop: it starts a run only when a script sees work a run can move (a queued wake, a dead
  run's claim, or C15 stale work other than drafts).
- Inert until a project sets `WAKE_ROUTINE_URL` (Actions variable) and `WAKE_ROUTINE_TOKEN`
  (secret). `wake.md` has the setup, the run's contract, the cost, and how to retire the old
  wake-channel pull requests once the proof holds.

## 0.29.2 · 2026-11-06 · the model and the effort on every thread (K032)

From the Nov 2026 radar (roadmap #48, P5).

- Adapter A23 (new, judgment): O06's roles named as of Nov 2026. Sonnet 5.5 as the smallest reliable
  builder, Opus 5.5 for architecture, accounting, security, hard or risky work (preferred for tier-3
  review), Haiku 5.5 only for log reading and summaries (never review or money, stock or permission
  code); plain status stays on existing checks; effort low for log digests, default for building,
  high only for tier-3 design or review.
  The coordinator names model and effort when it starts a thread; no switch mid-session; a long
  thread hands over and starts clean rather than compacting cold; `/usage` read weekly, one line in
  the daily summary. Model names live in the adapter, so a new model changes one line here, never
  core or the owner defaults.

## 0.29.1 · 2026-11-06 · what a cloud thread loads (K031)

From the Nov 2026 radar (roadmap #48, P3).

- Adapter A15 rewritten: a Claude Projects cloud thread loads `CLAUDE.md` with its imports and
  `.claude/rules/`, never a repository's `.claude/settings.json`, hooks, skills or `.mcp.json`, with
  one repository or several. Identity comes from `git config` per clone; what must not be skipped is
  enforced by rulesets, required checks and the hands App's workflows. A03: a rule that names a skill
  means reading its file. A04: account or Project-settings plugins do load, hooks included (tested),
  but the kit never depends on one.
- `examples/CLAUDE.md` says the same in two lines, so it reaches every new project's threads.
- Audit A01 now FAILs when `AGENTS.md` exists and `CLAUDE.md` does not import it (`@AGENTS.md` or
  `@./AGENTS.md`): no Claude session loads the rulebook otherwise (infra had lost it this way). `init`,
  `update` and `rollback` add the one line `@AGENTS.md` after the kit imports when it is missing, so the
  update PR that brings this version also fixes it and no project's audit turns red. That line is the
  only project-owned change a kit update makes, and `harness.mjs paths` then lists `CLAUDE.md` so the
  update PR commits it. The control repository moves to this version first (`HANDS_KIT_VERSION`): its
  pinned tool writes the list the update PR stages.
- Audit A22 is NOT APPLICABLE on a private repository (GitHub sets interaction limits only on public
  ones; it answered 405).

## 0.29.0 · 2026-11-06 · the supply-chain floor (K030)

From the Nov 2026 radar (roadmap #48, P2), after the ChainDrop npm compromise (Aug 2026).

- `templates/workflows/harness-guard.yml` (new), meant to be a required check, runs two steps from the
  base branch's copy, so a pull request can change neither the guard nor what judges it:
  - gitleaks 8.30.1, downloaded and checked against its SHA-256, scans only the PR's own commits, with
    the base branch's `.gitleaks.toml` or gitleaks' defaults (never a config the PR brings);
  - `guard.mjs agent-config` (new): a PR that changes `CLAUDE.md`, `AGENTS.md`, `.claude/**`,
    `.harness/**`, `.mcp.json`, plugin code or git hooks passes only when its author and every commit's
    author and committer are in the profile's new `trusted_actors` (numeric IDs). GitHub's `web-flow`
    committer counts only for a trusted author. Without `trusted_actors` it warns and passes.
  - Limits, stated in the tool and in A21: on `pull_request` the workflow file runs from the PR, so a
    change under `.github/` is judged like agent configuration and a session never merges an untrusted
    PR that touches `.github/workflows/`; a commit's author is only as strong as its email, so the
    PR's opener is the strong signal; a PR longer than the 250 commits GitHub lists is refused. It
    runs again when a PR is edited (a changed base). A Dependabot PR passes only when Dependabot
    alone opened and wrote it and every agent-configuration file it changes is a workflow file (its
    action-pin bumps, A18).
- Settings as code: `repository.security_and_analysis` (secret scanning and push protection, free on
  a public repository) and `interaction_limits`, which the daily drift check applies again once fewer
  than `renew_days` (default 30) are left, so a limit never lapses. A renewal window as long as the
  expiry is refused. `lib.mjs` validates `maximum`.
- `harness-scrub` (and the kit's own `scrub`) runs on `pull_request`, no longer `pull_request_target`; a
  read-only token (a fork's or Dependabot's PR) leaves the body with a warning.
- Adapter rules A17-A22 with audit checks: Dependabot cooldown of 3-7 days, `min-release-age` and
  `npm ci`; actions pinned by commit (or a verified `actions.lock`); no `pull_request_target`,
  read-only workflow permissions, no self-hosted runner (or `RUNNER` variable, the repository's or its organisation's) on a public repository; `harness-guard`
  required; trusted actors named; a live interaction limit declared. A project adopts the floor by
  naming `trusted_actors`; until then these checks read UNKNOWN, so this update turns no audit red.
- `test-guard` (new, 53 checks) and `test-hands` (+12) cover each; `test-scrub` covers `pull_request`.

## 0.28.1 · 2026-10-15 · Explain on a box job's report page; an explain-only action entry

- `explain.mjs`: a link may also be a Markdown report file of the same owner (`…/blob/<ref>/<path>.md`),
  such as a box job's failure page on a reports repository; a path with `..` is refused.
- `panel.mjs`: an action entry with no `job` shows no Pause, Resume or Retry, and a forged press of one
  runs nothing, so an entry can carry only `explain: true`.
- `test-explain` and `test-panel` cover both; each fails with its change undone.

## 0.28.0 · 2026-10-15 · the Explain press reaches a Claude session through the hands App (K028)

- `explain.mjs` (new): `request` (Actions only) posts one marked request on a repository's wake channel
  as the hands App, so the coordinator subscribed to it is woken; `answer` posts a session's
  plain-language answer under it; `open` gives the panel host the requests of the last 48 h with their
  answers; `dispatch` starts the control repository's job for one press.
- `templates/hands/hands-explain.yml` (new): the control repository's job for one press, beside
  `hands-answer`: dispatched only, main only, an App token for the one repository with comment rights
  only, and a concurrency group per run (a shared one would let GitHub cancel a waiting press). It needs kit 0.28.0.
- Two runs at once both post, then each reads the channel again and the later one deletes its own
  request if it no longer fits. Only the last 48 h of the channel is read; more than 1,000 comments in
  that window is refused rather than read in part, so the cap never fails open.
- The `inbox` skill: an explain request on the wake channel is not an inbox wake; the coordinator
  starts one short read-only session that answers on the channel.
- Limits: the link must be a GitHub issue, pull request or Actions run of the same owner; at most 3
  requests in any 24 h per wake channel; a problem still waiting for its answer is not asked twice; a
  request counts only from the App and an answer only from the repository's own people, after it.
- `test-explain` (27 cases) covers each limit, two presses at once and a busy channel; the cap, the
  late delete, the 48 h read, the full-window refusal and the plain-text answer each fail when undone.

## 0.27.0 · 2026-10-15 · an Explain button on a failure, capped, with no AI on the host (K027)

- `panel.mjs`: a new op `e` (Explain). It appears only on a problem whose action-list entry says
  `explain: true` and that carries an https link. A press hands `{ op: 'explain', action, problem: { key,
  topic, title, link } }` to the host's `run`, which sends the request on; the panel calls no AI itself.
  `explained(key, text)` shows the answer under the problem (at most 1,500 characters).
- At most `EXPLAIN_PER_DAY` (3) presses that reached the host in any 24 h, counted from the panel's own
  log line written before the host is called (a failing host counts too); a press past that is refused
  and logged, and sends nothing.
- `test-panel` covers the button's conditions, a forged press, the cap (also with a failing host), its
  reset after 24 h and the answer; the cap and the button condition each fail their case when undone.

## 0.26.4 · 2026-10-10 · a withdrawn question can no longer be answered late

- `ask.mjs withdraw`: takes a question back with one marked comment on the card (only from the card's
  own people, like a question). The card loses its label once nothing is left to answer (with `ASK_APP_LOGIN` set, answered
  questions count; without it the host's own settle takes the label off).
- `open` no longer lists a withdrawn question, and `answer` returns `withdrawn` and posts nothing for
  one, so a tap that arrives after the withdrawal changes nothing on the card.
- `test-ask` covers each of the three; each fails with its change undone.

## 0.26.3 · 2026-10-10 · a session cannot run the wake job at all

- `inbox.mjs wake` refuses to run outside GitHub Actions: the wake comes from the receiver's
  harness-inbox job or the control repository's hands-inbox job, never from a session (K024).
- `deliver` now fails closed: a token whose owner GET /user cannot confirm (an outage, an odd answer)
  is refused like a person's account, instead of posting. An App or Actions token passes as before.
- `test-inbox` covers both; each fails with the change undone.

## 0.26.2 · 2026-10-10 · a wake is never posted as a person's account

- `inbox.mjs` `deliver` (K024): before posting a wake it asks GitHub whose token it holds. A person's
  account (a session running `wake` itself) is refused with "Not delivered", because no subscribed
  session receives its own account's comment; Actions and App tokens (403 on `/user`) post as before.
  Found 10 Oct: two ERP wakes posted from a session reached nobody (roadmap #38 S-029).
- `test-inbox` covers it; it fails with the change undone.

## 0.26.1 · 2026-10-10 · /status shows each waiting question again, with its buttons

- `panel.mjs`: `/status` follows the status with each decision still waiting, again with one button
  per option, so a question posted hours earlier is never lost in the scroll (the owner could not find
  the first real one). A press on either copy answers it; the first answer counts.
- `test-panel` covers it; it fails with the change undone.

## 0.26.0 · 2026-10-09 · questions answered with a button, written back on the card

- `ask.mjs` (K026): a session puts a question for the owner on a card (an issue or a pull request) as
  one marked comment, labelled `needs-owner`; the panel host lists every open question (`open`) and
  shows it with one button per option. A press is written back on the card by the control
  repository's new `hands-answer` job with the hands App, with the option, the channel account and
  the time. On a pull request that wakes the session watching it directly; on an issue it also wakes
  the repository's coordinator through its wake channel. The first answer counts. Only a question
  from the card's own people is shown, and only the hands App's comment (`ASK_APP_LOGIN`), its marker on the first line, is an answer.
- `panel.mjs`: the owner is bound per channel (an account id belongs to one channel); an owner bound
  before 0.26.0 is kept for the first channel he uses. `onAnswer` hands each answer to the host; one
  the host refuses is not kept and the owner is told to press again. A decision shows its card's link.
- `templates/hands/hands-answer.yml`: about one hosted minute per answer (`hands.md`).
- `test-ask` and `test-panel` cover it; each fails with the change undone.

## 0.25.0 · 2026-10-09 · the panel's buttons act on the alerts themselves

- `notify.mjs hush` (K025): the control panel's Acknowledge stops a problem's escalation and daily
  STILL OPEN; Mute stops them until the mute ends. RESOLVED still goes out. `alerts.md` rule 4 says so.
- `panel.mjs`: `onChange` tells the alert's sender of Acknowledge and Mute (a failure is logged with
  the press; the panel's state holds); `problem({ shownAt })` puts the buttons silently under the
  sender's own alert message instead of a second alert.
- `panel.mjs`: a `t.me/<bot>?start=<code>` link binds the owner with two taps (`/start <code>`), and
  `bindOwner` lets a host bind an owner it already knows, only while none is bound.
- `test-notify` and `test-panel` cover both; each fails with the change undone.

## 0.24.0 · 2026-10-09 · the control panel on Telegram

- `panel.mjs` (K025): the Telegram adapter. A view becomes a message with inline buttons (callback
  data is only the short button id), problems go to their topic and decisions to "Needs you" (topic
  ids from the pinned alerts config), answers go to the chat the press came from. It reads presses by
  long polling (outgoing only, no open port) and keeps only its update offset. `serve` with
  `CONTROL_CHANNEL=telegram` uses the alerts bot (`ALERTS_BOT_TOKEN`, `ALERTS_CHAT_ID`); while it
  runs, `notify.mjs find` must not (one reader per bot).
- `serve` never dies on a channel error: a failed pass (network, a Telegram 4xx or 5xx) is logged and
  retried after a pause, and a reply Telegram refuses never stops the rest of its batch.
- `test-panel` runs the same scenario against a stand-in Telegram: same core state and log as the
  file channel, and leaving Telegram halfway (telegram -> file) keeps the whole history. A press in a
  chat not on the list is refused.

## 0.23.0 · 2026-10-09 · the control panel core (no lock-in)

- `panel.mjs` (K025): the owner's control panel core. Problems carry a fixed set of buttons
  (Details, Acknowledge, Mute 24h, and Pause/Resume/Retry only where the host's action list names a
  job), `/status` lists open problems and waiting decisions per project, and a decision is answered
  with one tap (the first answer counts). Only the bound owner account counts, in a private chat or a
  listed chat; every press and every refusal goes to an append-only log.
- All state is the core's, in plain files; a channel is a thin adapter that shows a view and returns
  presses. `CONTROL_CHANNEL` picks it. This version ships the file adapter, the second channel that
  proves no lock-in; the Telegram adapter follows.
- `test-panel` runs one scenario through the channel: same state and log on every run, and a run
  that switches channel halfway keeps the whole history.

## 0.22.0 · 2026-10-09 · inbox wakes reach the receiving coordinator

- `inbox.mjs send` (K024) no longer posts the wake comment itself: a session subscribed to the wake
  channel never receives a comment from its own account, and every session acts as the owner's
  account. The receiver's `harness-inbox` job now posts it (its token writes comments only), and
  for a repository without that job (no kit, or a kit before 0.22.0) `send` dispatches the new
  control workflow `hands-inbox` (hands App, one repository, comments only; about one GitHub-hosted
  minute per such wake, O13). `send` waits for the job's answer; `--again` wakes once more.
- A 401 or 403 from GitHub names the fix: attach the repository to the session with push access.
- `test-inbox` runs the real tool as the jobs and covers both routes, the resend, `--again` and the
  access hint.

## 0.21.0 · 2026-10-08 · two remaining owner stops removed at their causes

- A16 (K023, Claude Code adapter): in a session without repository settings, files change through
  the file-edit and write tools, never a shell script; every classifier refusal of a rule-file edit
  in the several-repository project (7-8 Oct) was a shell edit.
- `hands-update` (K023): a project whose settings file sets `allow_auto_merge: false` gets a
  passing run that says its thread merges the kit PR on its gates (O11), not a weekly failure
  waiting on an owner decision. Any other auto-merge refusal still fails naming the setting.
  `test-hands` covers the opt-out, a declared `true`, and an unreadable settings file.

## 0.20.0 · 2026-10-08 · standing approvals have one home

- `standing-approvals.md` (K022, lookup): the one standing-approvals text every project copies
  into its project instructions, filled in with its own repositories, identity, inbox targets and
  reserved list. It mirrors O09, C07, A10, A15, C10, C12, O11, O14 and C14 and adds no gate; its
  Checks line (run the repository's own checks before pushing) is the line whose absence stopped
  the first test. A release that changes the block sets the block's `kit text` to that release and
  says "standing approvals" in its changelog entry (`check-version`), and the maintainer sends each project one inbox request with the new
  text. A15 points to it. `check-kit` checks the block: markers, every fill-in explained, the rule
  IDs it mirrors, and no email address or repository link.

## 0.19.0 · 2026-10-08 · settings load only in a one-repository session

- A15 (K021, Claude Code adapter): a cloud thread applies a repository's `.claude/settings.json`
  (identity, allow and deny rules, attribution) only while its session has exactly one repository;
  attaching a second takes effect at the next resume and drops them, so commits turn Claude-authored
  and routine pushes and edits reach the auto-mode classifier. A project thread never attaches a
  second repository (other repositories go through the coordinator or the inbox); a project with
  several repositories sets identity with `git config` per clone and states standing approvals in
  its instructions; a commit is never re-authored; a refused routine command is fixed at its cause.
- A10: PR branches are brought up to date on the server with the expected head SHA, never by
  pushing a local merge of main.

## 0.18.0 · 2026-10-08 · waits wake themselves

- C25 (K020): a passing check may never wake a thread; no turn ends waiting on CI, a review or
  another thread without one self-reminder (or a watcher) at the expected finish. Each turn first
  reads the PR's checks, reviews and comments since the last turn, so a finding that arrived
  mid-turn is answered. A wake reads the real state and continues or sets one more: at most three
  per wait, then STOPPED with why. Merge decisions read the PR (required checks green, a review
  PASS recorded, no unanswered finding), never another thread's message alone. Reminders are
  deleted at DONE (C23). C04 and C21 point to it.
- A06 (Claude Code adapter): the reminder is one `send_later` to the session; a PR activity
  subscription is not a wait.
- core reworded (and three section headings shortened) to stay under its cap; no rule or obligation removed. `test-harness` checks the installed core
  carries C25; the audit's judgment step 2 checks waiting turns.

## 0.17.1 · 2026-10-08 · the inbox pickup never depends on running the tool

- The `inbox` skill: when a session refuses to run `inbox.mjs` (code from a fresh clone), the
  coordinator does each step with the GitHub tools (the State line, the Evidence line, a comment,
  closing as completed); never an ask to the owner. The refused command is still reported in
  `Found:` (C14). Seen on the website's first wake (K018).
- `inbox.mjs channel --open`: when the API may not make the branch (a session proxy refuses
  `git/refs`), it says the exact `git push` to make it and opens nothing; the refused API call is
  reported in `Found:` (C14). `test-inbox` covers it.

## 0.17.0 · 2026-10-08 · an idle wait names who acts next; outside checkers are not wait points

- C03 (K019): a fourth status word, `WAITING ON <who> — <what>`, naming the card's wake (C22);
  `WAITING FOR YOU` only when the owner acts next; "nothing" is never a status while any party has an
  action. C22's wait record adds who acts next and what wakes it.
- O18 (K019): a checker no session can wake is not a wait point. The independent reviewer runs its
  checklist (checksums rebuilt, owner-effort pass, no secret on the wrong machine), the step goes to
  the owner, the checker audits afterwards. Only money or production steps wait for it, and the
  owner's message says: tell the checker "check".
- core and owner defaults reworded to stay under their caps; no rule removed. `test-harness`
  checks the installed copies carry C03's four status words and O18; the audit's judgment step 2
  checks the wait endings.
## 0.16.0 · 2026-10-08 · the inbox wakes through a pull-request comment

- `inbox.mjs` (K018): `send` wakes the receiving coordinator by commenting on that repository's
  wake channel, its open draft pull request from `inbox-wake` (never merged), which the coordinator's
  session subscribes to: free, no schedule, no routine. "Woke" is written on the request only after
  GitHub accepted the comment; otherwise one "Not delivered" note and exit 3, and a resend of the
  same ID tries again. A request is woken once. A repository's existing `wake-channel` pull
  request serves too (one channel per repository). `wake` (the read-only workflow job) only reports
  when a channel is open, and keeps the routine fire for a project without one, even when its token
  may not list pull requests. New `channel [--open]` checks or opens the channel.
- `inbox.md` and the `inbox` skill: the coordinator subscribes to the channel as the first step of
  every session; setup is one command and one proof. `test-inbox` covers delivery, refusal, no
  channel, no double wake and opening the channel.

## 0.15.0 · 2026-10-08 · alerts hold 10 minutes and end with "You:"; precise audit exceptions

- `notify.mjs` (K017): in a host's file store a new problem is held and sent only if still open 10
  minutes after it was first seen (`ALERTS_HOLD_MINUTES`); one cleared sooner sends nothing, so a
  flapping check (a timer between runs) never reaches the group. GitHub stores and outages send at
  once. New status `held`.
- Every PROBLEM ends with one `You:` line from `--you` (`nothing`, `<who> is fixing it` or
  `Needs you: <exact step>`; anything else is refused; default `nothing` in a silent topic); the
  3-hour escalation ends with a `Needs you:` line. RESOLVED is the short reply `✅ Fixed after N min`.
  `alerts.md` states the format: no commands in messages, Damascus time only.
- `audit.mjs`: a baseline entry with `commits` is a known exception: A10 and O09 skip exactly those
  commits and still FAIL on any other; it never accepts the whole rule in `--strict`. A10 also counts
  a commit authored as Claude (a squash merge turns its author into a co-author trailer).
  `test-harness` and `test-notify` cover both.
- `stale.mjs`: a missed-schedule alert gives its times in Damascus time (`notify.mjs localTime`).

## 0.14.2 · 2026-10-08 · a refused auto-merge says which setting, and old kit PRs still close

- `hands-update`: a repository with auto-merge off made `gh pr merge --auto` fail before the PR was
  recorded, so the old kit PR stayed open, `hands-keep` never started and the run failed with a bare
  GraphQL error (the website, every run since 5 Oct). Now both paths (a PR opened now, or found open)
  record the PR, close superseded kit PRs, then turn auto-merge on; a refusal fails the step with a
  line naming `allow_auto_merge` in the project's settings file. A PR found open now also gets its
  superseded PRs closed and auto-merge retried. `test-hands` runs both helpers.

## 0.14.1 · 2026-10-08 · a stuck run never stops kit updates

- `hands-keep`: the newest run replaces an older one (`cancel-in-progress: true`). On 6 Oct one run
  stayed "waiting" for two days and every later run queued behind it and was cancelled, so no kit
  update PR was kept current.
- `hands-update`: opening a kit PR closes every other open kit PR of the App's in that repository as
  superseded (a comment names the new PR) and deletes its branch, so an old one left behind its base
  never hides the new version. `test-hands` runs the block.
- `stale.mjs schedules`: only a run that finished and was not cancelled counts as the last run. Runs
  created and cancelled behind a stuck one now raise "Scheduled run missed" 36 hours after the last
  real run, and at once when none of the newest 30 finished. `hands-update` turns `hands-keep` on
  even when closing a superseded PR failed.

## 0.14.0 · 2026-10-08 · work finishes on its own; automations retire with it

- New core section "Finishing, waiting and cleanup" (K016): C20 finish line (a coordinator finishes
  the approved batch, no improvement rounds after it, the next item by board order), C21 full
  handoff (a CI result leads to review check, gate, merge, card closed, coordinator told, batch
  continued; "ready for you" only for an owner-only decision), C22 wait record on every waiting card
  (condition, owner, PR and commit, next action, deadline; stalls to that owner, missing cards to the
  coordinator), C23 cleanup is part of done (every reminder, check-in, routine and PR watch names its
  work and what retires it), C24 failure caps (count failed recovery, not waiting).
- O06 model roles follow the owner's final rules: plain status by existing checks, Haiku at low
  effort for logs and summaries only when it saves real work, the smallest reliable model for
  building, Opus for architecture, accounting and security.
- New owner default O17 owner effort: an API or token, a pre-filled link, a guided script, then
  bundling; what is left states its action count and minutes.
- The owner defaults stay within their 4096-byte cap by shorter wording, with no rule removed.
- `test-harness` proves C20-C24, O06 and O17 reach the installed files.

## 0.13.0 · 2026-10-07 · threads close when they report DONE

- New owner default O16 (K015): a thread is resolved in the same turn it reports DONE. Anything due
  later (a report, a re-check) becomes a check-in scheduled on the coordinator, never an idle thread.
  WAITING FOR YOU is only for true owner steps.
- The owner defaults stay within their 4096-byte cap by shorter wording, with no rule removed. O10
  now points to `.harness/alerts.md` for the STILL OPEN replies and the 3-hour escalation, which
  `notify.mjs` performs. O09 names the scrubber, and O14 names the `inbox` skill for the fields.
- `test-harness` proves O16 reaches the installed owner defaults.

## 0.12.0 · 2026-10-07 · never a relay; Haiku only for read-only helpers

- New owner default O15 (K014): no automation, routine or thread asks the owner to wake, nudge or
  relay between sessions. What cannot reach a session records its state for the next scheduled
  check, at most a daily-summary line, never "Needs you".
- O06 model roles gain Haiku (K014): only for read-only helper subagents (code search, CI logs,
  summaries, watchers); never writing money, stock or permission code, never reviewing.
- The owner defaults stay within their 4096-byte cap: O01-O14 are reworded shorter with the same
  rules (O04, O09, O13 and O14 most), and the header drops its column list.
- `test-harness` proves O15 and the Haiku role reach the installed owner defaults.

## 0.11.1 · 2026-10-06 · only the config stays pinned; a new scheduled job is not "never run"

- `notify.mjs resolve` unpins the problem's message (and its escalation): a resolved problem never
  stays pinned. `notify.mjs setup` unpins any later message pinned over the config, which hid it from
  every sender, then clears every pin inside the topics; it creates no topic twice. Dispatch `setup` once in
  the control repository to clean a group up (K013).
- `stale.mjs schedules`: a test proves a workflow new to its repository, or moved there, raises nothing
  before its first due time is 36 hours past; its clock starts when it appeared (already the
  behaviour since 0.10.0).

## 0.11.0 · 2026-10-05 · kit update PRs keep themselves current

- New control-repository workflow `hands-keep` (K012): every open kit update PR of the App's that has
  fallen behind its base branch (a strict required-checks rule) is brought up to date through the App
  with GitHub's update-branch, so its checks run again and auto-merge goes on. No session updates
  such a PR by hand any more. `hands.mjs keep` does the work; conflicted, draft, other and older
  PRs (`HANDS_KEEP_HOURS`, default 72) are left alone. Every update is logged in the hands log; a
  refused one is one problem in "Kit & Hands".
- `hands-update` turns `hands-keep` on, and runs it once, whenever it opens or finds a kit update PR
  (its job gains `actions: write`, this repository's own token, for that alone); `hands-keep` turns
  itself off when none is left. Cost: about 2-4 GitHub-hosted minutes per kit update, at most about
  75 for a PR left open 3 days (`.harness/hands.md`).
- Control repository: copy `hands-keep.yml` and the new `hands-update.yml` from
  `.harness/templates/hands/`, then pin 0.11.0.

## 0.10.0 · 2026-10-05 · missed scheduled runs alert

- GitHub's scheduled runs are best-effort, so none is trusted silently. `stale.mjs schedules --repo
  <owner/name> [--alert]` reads every scheduled workflow (its cron, in UTC) and its last run on schedule or by hand (a push or PR run does not count);
  one whose next run is more than 36 hours overdue (`HARNESS_SCHEDULE_OVERDUE_HOURS`) is missed. With
  `--alert` it opens the problem `schedule:<owner/name>/<file>` in the project's topic through
  `notify.mjs`, and replies RESOLVED once the workflow has run again. A schedule GitHub
  turned off for inactivity counts; one turned off by hand does not.
- `hands-settings` (control repository): the daily drift check's job runs it for the control
  repository into "Kit & Hands" (`actions: read` added to that job). No new job and no new minutes.
  That run cannot report its own silence: a host's tick running the same command covers it.

## 0.9.1 · 2026-10-05 · pinned actions; hands-settings runs again; the audit issue closes

- Every action in the kit's templates and its own workflows is pinned to a full commit SHA (the same
  v4/v1 releases as before, so no behaviour changes): a moved tag can no longer reach a job's write
  token or a self-hosted runner. `check-kit` fails on any unpinned `uses:`.
- `harness-audit`: a scheduled run that passes again closes the "scheduled audit failing" issue with
  a link to the passing run, instead of leaving it open.
- `hands-settings` (control repository) was an invalid workflow since 0.8.0: one `run:` line held
  ": " in a plain YAML value, so GitHub rejected the file and neither the dispatch nor the daily
  drift check could run. The line is a block scalar now. `check-kit` and the control repository's own
  `hands-check` (`hands.mjs control-check`) fail on any plain value holding ": ", which GitHub's strict
  parser refuses and the kit's lenient parser accepted.

## 0.9.0 · 2026-10-05 · a self-hosted lane for kit workflows; the stale-work check

- Every kit-installed workflow (`harness-audit`, `harness-inbox`, `harness-scrub`, `harness-stale`)
  runs on `${{ vars.RUNNER || 'ubuntu-latest' }}`: with the project's Actions variable `RUNNER` set
  to a self-hosted label, they use no GitHub-hosted minutes (K011). Privileged jobs still check out
  only the default branch's `.harness/tools` with `persist-credentials: false` and set up Node 22
  themselves; `harness-audit` takes the self-hosted lane only for a PR from the same repository (a
  fork's PR, or one whose fork was deleted, runs on `ubuntu-latest`). `.harness/hands.md` minutes
  table and the inbox cost updated.
- C15 stale-work check: installed workflow `harness-stale.yml` (daily and on dispatch, one 3-minute
  job) and `.harness/tools/stale.mjs` (`scan`, `report`). Lists open PRs idle 2 days (draft,
  conflicted, red, green-unmerged, waiting; bot PRs too), conflicted PRs idle 1 day, inbox requests
  queued or working idle 1 day, and `card` or `risk:*` issues idle 3 days (each overridable with an
  Actions variable) in one "Stale work" issue, edited in place, closed when empty, reopened when
  items return. Alerts go through `notify.mjs` (O10, K010): newly stale items open the problem
  `stale:<owner/name>` in the project's topic, named by the profile's `alerts.topic`, linking
  the issue; an empty list resolves it. Without `ALERTS_BOT_TOKEN` / `ALERTS_CHAT_ID` the problem is
  kept as an issue for the next tick. About 30 hosted minutes a month without a self-hosted
  `RUNNER`, none with one.
- Profile field `kit_updates.pr_body_lines`: standing authorization lines `hands-update` appends,
  each verbatim at column 1, to a project's kit update or rollback PR body, read from the project's
  default branch by the workflow itself (not the pinned kit's tool); a line outside the plain-text
  pattern or with a closing keyword is dropped with a warning; an already open update PR without
  the lines gets its body edited. The schema validator gains `maxLength` and `maxItems`.
- The "Stale work" issue counts only when filed by `github-actions[bot]`, so a planted marker issue
  cannot silence alerts.
- Audit C15 counts the installed `harness-stale.yml`; `tools/test-stale.mjs` joins the kit's checks.
## 0.8.0 · 2026-10-05 · one notification standard for every sender

- Owner default O10 rewritten: one bot, one Telegram group with topics ("Needs you" the only loud
  one, a topic per project, "Laptop & VPS", "Daily"); quiet hours 23:00-08:00 Damascus except a
  production outage; every PROBLEM answered by a RESOLVED (or STILL OPEN) reply to its own message; a
  silent problem open 3 hours escalates to "Needs you"; deduplication by key and caps per topic (K010).
- `.harness/tools/notify.mjs` (`setup`, `find`, `problem`, `resolve`, `tick`, `digest`, `send`,
  `test`): the one sender every workflow and host uses. The bot creates the topics and pins their ids
  in the group, so a sender needs only the token and the chat id. Problems live in a state file on a
  host, or as one issue each in a GitHub repository. `.harness/alerts.md`: the rules, how each sender
  uses it, who runs the clock, setup and cost.
- Control repository: `hands-report` alerts through `notify.mjs` and resolves on the next green run;
  the daily drift check also resolves `hands-settings`, ticks and posts the daily digest (no extra
  job); new `hands-alerts` (`find`, `setup`, `test`, `send`, `tick`, `digest` on dispatch; an hourly
  tick only when `ALERTS_TICK=on`, about 450 minutes a month). The group id lives in the file
  `ALERTS_CHAT_ID` there, over the older `TELEGRAM_CHAT_ID`.
- Audit O10: `notify.mjs` installed, and a file that calls the Telegram API itself is reported.

## 0.7.0 · 2026-10-05 · the inbox: cross-project requests as issues, picked up without the owner

- Owner default O14 and the `inbox` skill: work for another project is an issue labelled `inbox` in
  the repository that does it, with a stable ID, source, outcome, responsible coordinator, the
  covering owner decision or delegation, a state and completion evidence. It proceeds only on a
  verified cover; citing a decision never expands it (K009).
- `.harness/tools/inbox.mjs` (`send`, `pending`, `state`, `wake`): a resend with the same ID files
  nothing; `done` needs evidence and closes the issue.
- Installed workflow `harness-inbox.yml`: when an issue gets the `inbox` label or is reopened, one
  short job wakes the receiving coordinator's routine, only if that issue is a queued request, so the
  AI runs only when there is work and never twice for one request. Setup and cost: `.harness/inbox.md`.
- Audit O13 (a schedule more often than daily names its minute estimate) and O14 (inbox installed
  and the label declared).

## 0.6.0 · 2026-10-05 · settings applied on change, not hourly; metered resources need notice

- `hands-settings` no longer runs hourly with a job per repository. It runs on a dispatch right
  after a settings PR merges, and once a day as a drift check: one job (`hands.mjs drift`, which
  refuses every write under `HANDS_READ_ONLY`) compares every enrolled repository with its file, and
  only a repository that differs gets an apply job. One repository's failed check does not stop the
  others; a cancelled run starts no apply; a dispatch for a repository that is not enrolled fails.
  The report job runs only when something was applied or failed (K008).
- `apply` reads the settings back after writing and fails unless they match the file.
- `HANDS_PAUSED` (control-repo Actions variable) pauses chosen repositories, or all: the drift check
  skips them and apply refuses them. `.harness/hands.md` documents the emergency path (pause,
  repair, bring the file into agreement, resume) and the minutes each kit workflow costs.
- Owner default O13: nothing that uses GitHub-hosted minutes, a paid service, storage or another
  metered resource is added or increased without telling the owner first, with an estimate.

## 0.5.1 · 2026-10-04 · fixes from the first real hands runs

- The `report` jobs of `hands-settings` and `hands-update` also grant `contents: read`, which
  `hands-report` declares; without it GitHub refused to start either run (startup failure).
  `test-hands` now compares every permission a caller grants with what the called workflow declares.
- Audit O09 no longer judges a body changed in the last ten minutes: on a new PR it raced the
  scrubber and failed on the footer the scrubber was about to remove.

## 0.5.0 · 2026-10-04 · one App holds GitHub's hands; settings as code

- `.harness/templates/hands/`: the control repository's workflows. `hands-settings` applies each
  enrolled repo's `.github/harness-settings.json` (repository settings, rulesets with strict required
  checks, auto-merge, labels) hourly with the hands App; `hands-update` opens kit update PRs as the
  App with auto-merge; `hands-report` logs every write to a monthly issue and alerts a failure once
  by Telegram; `hands-check` validates the control repo's PRs (K007).
- `.harness/tools/hands.mjs` (`validate`, `control-check`, `discover`, `plan`, `apply`, `export`)
  and `.harness/settings.schema.json`.
- Adapter A14 "One App holds GitHub's hands"; the audit checks the settings file is valid and
  matches the live repository. A13 now judges the App's update PRs.
- Removed from projects: `harness-update.yml` and the `HARNESS_TOKEN` secret it used.
- `harness.mjs` refuses a lock path that leaves the project or passes through a symlink.
- Audit A13 and A14 never turn a project's strict audit red on update: no settings file yet, live
  drift until the next apply, and an update PR from the old token are UNKNOWN.

## 0.4.1 · 2026-10-04 · update PRs carry one identity

- `harness-update.yml` commits as the identity whose token opens the PR (unless
  `HARNESS_GIT_NAME`/`HARNESS_GIT_EMAIL` are set), so the squash merge carries no
  `Co-authored-by: harness-kit` line (O09). Seen on the first real unattended update.

## 0.4.0 · 2026-10-04 · attribution scrubber, App credential, the new tool applies itself

- Installed workflow `harness-scrub.yml` with `.harness/tools/scrub.mjs`: removes "Generated by
  Claude Code" lines, Claude co-author and session lines and claude.ai links from issue, PR,
  comment and review bodies right after they are posted (O09 enforced; K006). The audit's O09 also
  checks it is installed and that recent bodies carry no attribution.
- `harness-update.yml` mints a GitHub App token when `HARNESS_APP_ID` and `HARNESS_APP_KEY` are
  set, else uses `HARNESS_TOKEN` (A13).
- `update` and `rollback` hand the fetched kit to the target version's own `harness.mjs`, so new
  managed-file rules apply on the update that brings them. `harness.mjs paths` lists every path the
  old and new locks name, and `harness-update.yml` stages exactly those (it used to miss
  `.claude/skills/`).
- X02 resolved: the website aligns to O06 (K006).

## 0.3.0 · 2026-10-04 · prevention principle and the correct skill

- Core C19: every owner correction or repeated failure ends with its prevention, at the highest level
  worth its cost; the audit reports corrections that recurred (judgment review step 8).
- Kit skill `correct` (`/correct`), adapted from pstack (MIT, credited in the file): the prevention
  ladder, diagnosis of repeats before escalating, two-sided proof (catches a real failure, accepts
  correct code), existing defects kept on release tracking, and a prevention register in a lookup
  doc, never in always-loaded files (K005).
- The installer now also manages `.claude/skills/<name>/` for each skill the kit ships in
  `.harness/templates/skills/`.

## 0.2.0 · 2026-10-04 · card H2, prove the kit

- Audit: `.harness/tools/audit.mjs` (structural, one result per rule) and `.harness/audit/README.md`
  (the judgment review). Installed workflow `harness-audit.yml` runs it on relevant pull requests,
  with a baseline so only new FAILs fail.
- Initializer and updater: `.harness/tools/harness.mjs` (`init`, `update`, `rollback`, `status`,
  `latest`) and `.harness/kit.lock.json` in each project. Installed workflow `harness-update.yml`
  opens the maintenance PR and turns on auto-merge.
- `CLAUDE.md` also imports `.harness/VERSION`, so a session can state its kit version.
- The profile no longer carries `kit.version`: the version's one home is `.harness/VERSION`.

## 0.1.0 · 2026-10-04 · card H1, extract and classify

- Core, owner defaults, profile schema, the web-app and public-website presets, the Claude Code +
  GitHub adapter, the rule catalogue and the rules left project-specific.
