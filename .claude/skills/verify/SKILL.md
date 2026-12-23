---
name: verify
description: Run the kit's real tools for the kind of change made, before every commit that touches .harness/, tools/ or .github/, and in review.
---

# verify: a kit change is verified by running the tool it changes (K085, K129)

`node .harness/tools/verify.mjs run` picks the checks the change needs from [`checks.json`](checks.json) and ends
`Verified: <sha> <ids> OK`. Each check starts the real command, as a project's workflow or a person starts it, against a
temporary repository or a stand-in GitHub, and reads what it printed and wrote. [`features.md`](features.md) says what
each one shows from the user's side; `verify.mjs map` keeps the two in step.

| Change | Also do | Pass means |
|---|---|---|
| A tool | Run its command by hand once on a real repository in its read-only form (`--dry`, `status`, `check`, or without `--post`) and read the output as the person who gets it | the words are true and say what to do next |
| A template workflow | Read it as a stranger's pull request would use it: what token, whose code, on which machine | nothing a stranger writes runs with a write token |
| Anything a project installs (`.harness/`) | `node .harness/tools/trial.mjs --project <checkout>` on each project's current main | every project green, or red with its fix prepared |
| Loaded text (`core.md`, `owner-defaults.md`, an adapter) | the replay (`replay/README.md`) | no answer got worse |

Rules: a failing check is a finding, never re-run until green; a changed tool with no row gets one in the same pull request.
Unset `NODE_USE_ENV_PROXY` for the tests: their stand-in servers are on this machine.
