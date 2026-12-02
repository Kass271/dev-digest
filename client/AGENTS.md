# client (@devdigest/web)

## Rules (not obvious from code)
- Data only via hooks in `src/lib/hooks/*` → `src/lib/api.ts`; no `fetch` in components.
- UI strings live in `messages/en/*.json` (next-intl), not inline.
- UI primitives come from `src/vendor/ui` (`@devdigest/ui`).
- Feature code goes in colocated `_components/<Name>/` folders, each with its own `*.test.tsx`.

## Read when
- Where components / constants / helpers / hooks / business logic go, how to split → [frontend-architecture skill](../.claude/skills/frontend-architecture/SKILL.md)
- Route map → [README.md](README.md) · UI kit → [src/vendor/ui/README.md](src/vendor/ui/README.md)
- Deep-dives → [Docs/](Docs/) · feature specs → [Specs/](Specs/) · lessons → [Insights.md](Insights.md)
- Project-wide rules → [root AGENTS.md](../AGENTS.md)
