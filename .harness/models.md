# Models and effort · what runs where

> Lookup only, never loaded. Part of K049. The roles are O06 and A23; this file holds the facts they
> are tuned to and Anthropic's effort advice. Re-check the facts when a model or a default changes.

## Today's versions (the one place that names them, K120)

A role names a family, and the run uses that family's newest model: Opus 5.6 (`claude-opus-5-6`), Fable 5.2
(`claude-fable-5-2`), Haiku 5.5 (`claude-haiku-5-5`), Sonnet 5.6 (`claude-sonnet-5-6`). A new model changes this
paragraph alone; A23 names only the families (K133). A tool that pins an older id
(`review.mjs`, `agent-sweep.mjs`, `impossible.json`) does so on purpose, with its price or its measured result,
and moves in a release of its own.

## Models and effort, one table (roles set by K066 and K141)

| Run | Model | Effort | Source |
|---|---|---|---|
| Coordinator (the project chat), routing and short replies | Opus, as set by the platform | low or medium | its session record; owner, 22 Dec 2026 |
| Anything on Fable, in any role | only on the owner's yes to that one use; no yes yet: Opus, without waiting | | K141 |
| Coordinator's planning (a batch, a card's design) | Opus | high | K141 |
| Builder thread, clear and bounded (tier 1-2), and a rules or process package | Opus | medium | K066; owner, 22 Dec 2026: every project's builders on the newest Opus |
| Builder thread, hard, risky, machine or unattended work (tier 1-2) | Opus | high | K066; owner, 22 Dec 2026 |
| Tier-3 change (C09) | Opus | high | K141 |
| Fresh-context independent reviewer (C10, O07) | Opus, named by the call | high | K141 |
| Log digest, read-only helper; the state note and a failed log, briefs in `lookups.md` (K070) | Haiku | low | O06 |
| Other subagents | the parent thread's model, unless the call names one | the parent's | Claude Code's subagent default |
| Scheduled helper task (a daily start, a check-in, a kickoff, a doorbell that only fires another task), named in its settings, never the account default | Haiku | low | O06, K058 |
| Event-fired coordinator tasks, and any other scheduled task that does real work | Opus, named in its settings (in its Edit dialog where the create tool has no model field) and read back: an unnamed one runs on the account default | default | K141 |
| CI jobs that call the API (credit check, failure digest) | Haiku | none | the workflow files |
| Second review of a pull request, and the full check of existing code (`review.md`) | Sonnet; Opus on high-risk paths | medium | K054, K055 |
| The owner's own sessions on his laptop | the model he picks | his pick | his setting; he changes it, never an agent |
| A session an agent starts on his laptop (Remote Control) | Opus, named | high | K141 |
| Anything at `xhigh` or `max` | | only with a measured gain, recorded on its card | Effort, below |

Why the mix (K066, K141): the account's weekly limit once stopped all work for nearly three days, and
Fable spends it faster. So Opus does the work and its reviews, Haiku the chores, and Fable nothing the
owner has not said yes to; each coordinator's state note names its threads' models
(`wake.md` §6) so a draining mix shows before it stops work. Every helper task names Haiku (K058): one
that named no model once stopped on the default model's weekly limit. The second reviewer and the full
check run on API credit, not on this allowance, and keep their own models.

## Effort (Anthropic's prompting guidance)

- `high` suits hard coding, research, agentic work and long unattended runs; most of the gain is
  reached there.
- `medium` suits interactive coding, chat and everyday work: move down to it wherever results hold.
- `low` suits quick, well-specified tasks and high-volume helpers (fast subagents, log digests).
- `xhigh` and `max` only where a gain was measured: more tokens, uneven gains.
- Below `high`, agentic work stops early more often: C27 (Finishing work) is loaded for that reason.
- Effort barely changes reply length; prompting does. Opus 5.6 does best when told the outcome and how
  it is judged, with the method left open, and without pressure words or scripts for judgment work.
- Subagents can be a large share of a session's cost. A subagent call names its model and effort when
  the parent's would be wasteful (a read-only search on a smaller model); otherwise it inherits them, knowingly.
- Re-tune effort when the model changes; levels rank the same across models but think different amounts.
