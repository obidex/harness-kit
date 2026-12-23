---
name: verify
description: Run the kit's real tools for the kind of change made, before every commit that touches .harness/, tools/ or .github/, and in review.
---

# verify: a kit change is verified by running the tool it changes (K085, K129)

Each check in [`checks.json`](checks.json) starts the real command, as a project's workflow or a person starts it, against
a temporary repository or a stand-in GitHub, and reads what it printed and wrote. [`features.md`](features.md) says what
each one shows from the user's side.

1. Run `node .harness/tools/verify.mjs run`; it picks the checks the change needs.
   Check: the last line is `Verified: <sha> <ids> OK`.
2. Do what the kind of change adds, in the table below; for a kit file, `node .harness/tools/trial.mjs --project <checkout>`.
   Check: what the "Pass means" column says.
3. Run `node .harness/tools/verify.mjs map`; a changed tool with no row in the feature map gets one in the same pull request.
   Check: it says the map names every check.
4. Put the `Verified: <sha> <ids> OK` line in the pull request's body.
   Check: its sha is the pull request's head.

| Change | Also do | Pass means |
|---|---|---|
| A tool | run its command once on a real repository in its read-only form (`--dry`, `status`, `check`, or without `--post`) and read the output as the person who gets it | the words are true and say what to do next |
| A template workflow | read it as a stranger's pull request would use it: what token, whose code, on which machine | nothing a stranger writes runs with a write token |
| Anything a project installs (`.harness/`) | `node .harness/tools/trial.mjs --project <checkout>` for each project's current main | every project green, or red with its fix prepared |
| Loaded text (`core.md`, `owner-defaults.md`, an adapter) | the replay (`replay/README.md`) | no answer got worse |

## When it fails

| Failure | Fix |
|---|---|
| A check says FAIL | read what the command printed, fix the change, and run that one check with `--id <id>`; it is never run again unchanged until it passes |
| A check says FLAKY under `--repeat` | find what it depends on (time, order, a shared folder) and remove that; never delete or skip it |
| Several tests that use a stand-in server fail in a cloud session | unset `NODE_USE_ENV_PROXY`: the stand-in is on this machine, not behind the proxy |
| `the starting point … cannot be read` | the clone is shallow: `git fetch --unshallow origin`, or name a commit with `--base` |
