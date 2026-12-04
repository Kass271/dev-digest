# frontend-architecture

A skill for **React + Next.js architecture**: where components, constants, helpers/utils, hooks, types and business logic go, and how components and pages get split. **Performance is out of scope.** For that, and for hook/state anti-patterns and Next.js API details, use `react-best-practices` and `next-best-practices`.

## Files

| File | What it holds |
|---|---|
| [SKILL.md](SKILL.md) | The rules, §1–§10, each with a severity tag. §10 maps them onto the DevDigest `client/` layout. |
| [examples.md](examples.md) | Good and bad folder trees and code for each section. |
| [references.md](references.md) | The 30 verified sources, what we took from each, the § each one backs, and where the sources disagree. |
| `evals/` | Test prompts in the skill-creator / `claude plugin eval` format. |

## Updating

1. Add or change a rule in `SKILL.md`, and keep the § numbers stable.
2. Back every rule with at least one entry in `references.md` (`Backs: §N`). Fetch the source before citing it.
3. If the DevDigest client layout changes, update §10 together with `client/AGENTS.md`.
4. Re-run the evals: `claude plugin eval . --allow-tools Write,Edit,Bash`, run from this directory.
