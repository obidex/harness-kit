# CLAUDE.md — harness-kit

@.harness/core.md
@.harness/owner-defaults.md
@.harness/VERSION

This repository is the kit itself, so the rule files above are the source, not a pinned copy; there
is no `AGENTS.md` and no profile here. What is this repository's own:

- **Public.** Generic rules, tools and sanitized examples only: no project's names, hosts, people or
  secrets in any file, issue, PR or comment.
- **A rule change is a release.** A change to `.harness/` or `tools/` is a new `VERSION`, a
  `CHANGELOG.md` entry with its trial line (`.harness/tools/trial.mjs` on each project's current main;
  the per-project table on the private card) and, when always-loaded text or an adapter changed, a
  replay result (`replay/README.md`). `tools/check-version.mjs` enforces this for `.harness/` only; a
  `tools/` change needs it all the same. Always-loaded text stays under its byte caps
  (`tools/check-kit.mjs`); a cap rises only by the owner's decision (C17).
- **Checks.** `node tools/check-kit.mjs`, `node tools/check-version.mjs origin/main` and every
  `node tools/test-*.mjs`; `.github/workflows/check.yml` runs them all.
- **Decisions.** One file each, `decisions/K###.md` (`node .harness/tools/decisions.mjs next`; K052);
  `DECISIONS.md` holds K001-K050 and is closed. A rule's record is its catalogue row.

In a Claude Projects cloud thread the repository's `.claude/settings.json`, hooks and `.mcp.json` do
not load (adapter A15): set `git config user.name` and `user.email` in each clone before the first
commit, and edit files with the file tools (A16). Its one skill here is `verify`
(`.claude/skills/verify/SKILL.md`: run it before a commit); when a rule names a kit skill (`correct`,
`inbox`), read `.harness/templates/skills/<name>/SKILL.md` and follow it.
