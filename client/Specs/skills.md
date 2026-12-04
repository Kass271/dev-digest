# Skills for Review Agents — UI specification & implementation plan

Status: DRAFT rev 2, review feedback applied, awaiting approval (no code written yet) · Backend part: [server/Specs/skills.md](../../server/Specs/skills.md)

Design sources:
- **Primary:** `../l02/DevDigest Design (design with Skills).html`, which has:
  - `ScreenSkillsLab`, with a tabbed editor that mirrors the Agent Editor: **Config · Preview · Evals · Stats · Versions**
  - `SkillCard`
  - the Agent Editor `SkillsTab`
- **Fallback:** `DevDigest Design (standalone) (1).html`, used only where the primary file is silent.

Out of scope (D4/D7): the Evals tab, the "Run on evals" button, the Stats metrics other than used-by, and the `% pull · % accept` footer on the card.

## 1. Screens & where they live

| # | Screen | Route / file | Design |
|---|---|---|---|
| S1 | **Skills Lab: list + no selection** | `src/app/skills/page.tsx` | Left 290px card list, center "Select a skill" (`skills.page.selectPrompt`) |
| S2 | **Skills Lab: list + skill editor** | `src/app/skills/[id]/page.tsx`, tab in `?tab=` (`config` default, `preview`, `stats`, `versions`) | Header: Sparkles icon tinted by type, mono name, type pill, `vN` badge. Then the Tabs. |
| S3 | **Agent Editor → Skills tab** | `src/app/agents/[id]/_components/AgentEditor/_components/SkillsTab/` | `SkillsTab` in `screen_agents.jsx` (same in both design files) |
| S4 | **Agent card skill count** | `src/app/agents/_components/AgentCard` (the `skillCount` prop already exists) | "N skills" badge |
| S5 | **Trace drawer** | `RunTraceDrawer/_components/TraceBody` | The "Skills" prompt block already renders. Add chips for `skills_used` (`name vN`). |

The sidebar "Skills" entry and `activeKeyFor('/skills')` already exist.

## 2. Reuse from the Agent editor (the requirement: "similar to the agent design")

The skill editor copies the agent editor's structure instead of inventing a new one:
- The `[id]/page.tsx` layout: left list panel + right editor, with `VALID_TABS` and `?tab=` state through `router.replace`.
- The `AgentEditor` pattern: a `TABS` constant (`{key, labelKey, icon}`) → `<Tabs>` → one component per tab.
- `ConfigTab` form primitives (`FormField`, `TextInput`, `SelectInput`, `Toggle`, Save/Cancel), the saved-version toast, and the `useUpdateX` mutation shape.
- `AgentCard` → `SkillCard` (same card anatomy: icon tile, mono name, toggle, description, badges).

Nothing is shared by abstraction yet. If, while implementing, the two editors turn out to need an identical 2-pane shell, extract an `EditorLayout` into `src/components/`. Otherwise keep them colocated (frontend-architecture: extract on the second real use).

## 3. Components (new)

```
src/app/skills/
  page.tsx                          S1
  [id]/page.tsx                     S2 – header + Tabs (?tab=)
  _components/
    SkillsLayout/                   2-column shell (list | children)
    SkillListPanel/                 "Skills" h1, AddSkillMenu, search, cards, empty state
      _components/SkillCard/        type tile, mono name, Toggle, description, type pill, source icon+label,
                                    "needs vetting" (from server `needs_vetting` = imported AND vetted_at is null),
                                    footer "N agents" (used_by_count > 0)
    AddSkillMenu/                   Dropdown (design order): Import from file · Import from URL (disabled, "coming soon")
                                    · Search community skills… (disabled) · ── · Create from scratch
    CreateSkillDrawer/              tabs "From scratch" | "From file"
  [id]/_components/
    SkillEditor/                    TABS constant + Tabs + tab switch (like AgentEditor). OWNS the draft
                                    (useSkillDraft: name/description/type/body/version_note + dirty flag + expected_version),
                                    so switching tabs never loses unsaved edits
      _components/ConfigTab/        "Configuration" h2 + vN badge + Enabled toggle; Name (mono), Description, Type select,
                                    Skill body (BodyEditor) with hint "The only text sent to the model…"; optional
                                    "Version note" input (shown when body is dirty); Save skill / Cancel;
                                    "Saving snapshots the body as vN+1"; danger zone "Delete skill" → DeleteSkillDialog
      _components/BodyEditor/       file-name header `<name>.md`, "unsaved" badge, "~N tokens" (chars/4), line-numbered
                                    monospace textarea (height 460)
      _components/PreviewTab/       "Rendered as the reviewing agent receives it." Card + react-markdown of the DRAFT body
                                    (no rehype-raw; disallowedElements: img, iframe, video, audio, source → nothing is fetched)
      _components/StatsTab/         USED BY stat + "Agents using this skill" list with Open → /agents/:id;
                                    EmptyState "No usage yet" when unused
      _components/VersionsTab/      "Version history" + "N versions" badge; rows vN · note · date; Current badge;
                                    non-current: Diff (opens VersionDiff) · Restore (confirm → restore endpoint; disabled
                                    when that body equals the current one; blocked while the draft is dirty)
      _components/VersionDiff/      modal; line diff of vN vs current (small LCS helper in helpers.ts, no new dep)
      _components/DeleteSkillDialog/ "Removes it from all agents" + used-by names + confirm
src/app/agents/[id]/_components/AgentEditor/_components/SkillsTab/   (S3)
```

Each folder has `X.tsx`, `index.ts`, `X.test.tsx`, and `styles.ts`, `constants.ts`, `helpers.ts` where needed (client AGENTS.md). Type colours and source icons go in `skills/_components/constants.ts` as `SKILL_TYPE` and `SKILL_SOURCE` (from the design), shared by `SkillCard`, the header and `SkillsTab`.

## 4. Behaviour

- **List:**
  - Client-side search on name and description.
  - The toggle calls `PUT {enabled}` optimistically and rolls back on error.
  - Disabled cards are shown at 60% opacity.
  - Sorted by **name asc**, as the server returns it, so toggling or saving never moves a card under the cursor.
- **Create from scratch:**
  - Fields: name (slug, validated live), description, type, body.
  - Submit → `POST /skills` → `/skills/:id?tab=config`.
- **Import from file:**
  - Accept only `.md` and `.txt`. The file is read with `FileReader` as text.
  - The text is validated against the **same** `SKILL_LIMITS.BODY_MAX_CHARS` (20,000) that the server uses. If it's longer, the import shows an inline error with the actual length. There is no separate KB limit; a 1 MB raw-read guard only protects the browser.
  - The name defaults to a slug of the first `#` heading. The user reviews the body before import.
  - Sent as `source:'imported_file'`. The server creates it **disabled**.
- **Config tab:**
  - Editing sets the "unsaved" badge.
  - Losing the draft is guarded only where it's possible: a `beforeunload` listener while dirty, and a confirm on in-app **SkillCard clicks** and the editor's own links. The App Router has no general route-blocking API, so other navigations (sidebar, back button) are not intercepted, and the spec says so.
  - The body counter shows `chars / 20,000` and `~tokens`, from `SKILL_LIMITS`.
  - The version note is limited to 200 chars.
  - Save sends only the changed fields, plus `version_note` when the body changed, and **`expected_version`**.
  - On `409 version_conflict`, show a banner: "This skill was changed elsewhere (now vN)". Two actions:
    - **Reload**, which discards the draft.
    - **Copy my draft**, which copies the draft to the clipboard and then reloads.
  - Toast "Saved as vN" when the body changed, else "Saved".
  - Cancel resets to the server state.
- **Preview tab:**
  - Renders the **current draft** as inert Markdown: no raw HTML, no scripts.
  - No media elements are allowed (`img`, `iframe`, `video`, `audio`, `source`); an image is shown as its alt text, so nothing remote loads.
  - Links are rendered with `rel="noreferrer noopener"` and `target="_blank"`, and are never prefetched.
- **Versions tab:**
  - Restore asks for confirmation, then creates a new version and does not rewrite history.
  - Diff is read-only.
- **Delete:** Delete → dialog (used-by names) → `DELETE` → `/skills`.
- **Agent Skills tab (S3):**
  - Header: "Skills" + "N of M enabled" + "Filter skills…". Order hint (`agents.skills.orderHint`).
  - Checkbox attach/detach, with a type pill per row.
  - Reorder by native HTML5 drag (Menu grip icon) **and** ↑/↓ buttons, so it works from the keyboard.
  - Disabled skills show the hint "disabled, skipped at run time".
  - Footer **prompt budget**: `~T tokens of skills per model call (N of 12 skills, X / 40,000 chars)`. It counts enabled, checked skills, using the same chars/4 estimate as the editor.
    - When the agent's strategy is `map-reduce` or `auto`, add: "× one call per changed file in map-reduce".
    - Over 40,000 chars: a warning that the last skills will be skipped at run time.
    - Over 12 skills: Save is disabled.
  - `skill_ids` is built from a Set, so duplicates can't be sent.
  - Save → `POST /agents/:id/skills {skill_ids}`. Toast with the new agent version.
  - Register `"skills"` in the `AgentEditor` `TABS` and in the page's `VALID_TABS`.

## 5. Data, hooks & i18n

- `src/lib/api.ts`: `listSkills`, `getSkill`, `createSkill`, `updateSkill`, `deleteSkill`, `listSkillVersions`, `getSkillVersion`, `restoreSkillVersion`, `getAgentSkills`, `setAgentSkills`.
- `src/lib/hooks/skills.ts` with a **`skillKeys` factory** (`all`, `list`, `detail(id)`, `versions(id)`, `version(id,v)`).
  - Mutations invalidate the skill keys and the agents list (skill_count).
  - The pages never invalidate raw keys (client Insights, 2026-12-01).
- i18n:
  - Extend `messages/en/skills.json` with `editor.tabs.*`, `config.*`, `preview.*`, `stats.*`, `versions.*`, `delete.*`, `create.*`, `menu.fromScratch`, `menu.comingSoon`, `card.agents` (ICU plural).
  - Extend `agents.json` with `editor.tabs.skills`, `skills.disabledHint`, `skills.save`.
  - No inline English strings.

## 6. States
Every screen and tab has loading (Skeleton), error (ErrorState + retry), empty, and not-found (`skills.detail.notFound`) states. If saving fails, the user's edits are kept and an inline error is shown.

## 7. Implementation plan (after the backend steps 1–4)
1. api.ts + `hooks/skills.ts` (key factory).
2. Constants (`SKILL_TYPE`, `SKILL_SOURCE`), `SkillsLayout`, `SkillListPanel`, `SkillCard` → S1.
3. `[id]/page.tsx` header + `SkillEditor` with `ConfigTab` + `BodyEditor` + `DeleteSkillDialog` → S2.
4. `PreviewTab`, `VersionsTab` + `VersionDiff`, `StatsTab` (used-by).
5. `AddSkillMenu` + `CreateSkillDrawer` (scratch + file).
6. Agent `SkillsTab` + tab registration. `AgentCard` `skill_count`.
7. Trace drawer `skills_used` chips.
8. i18n, typecheck, tests.

## 8. Tests (Vitest + RTL, fetch mocked, `fireEvent`, since `user-event` is not installed)
- `SkillCard`: type pill and source render. The toggle calls update. The "needs vetting" and "N agents" footer show when they apply.
- `SkillEditor`: type in Config → switch to Preview → the draft is rendered → back to Config → the draft is still there and the badge says unsaved.
- `ConfigTab`:
  - Unsaved badge after typing. The save payload has only the changed fields plus `version_note` and `expected_version`. Shows the "vN+1" hint. Cancel resets.
  - A 409 shows the conflict banner.
  - 20,001 chars blocks Save. A 201-char note is blocked.
- `PreviewTab`:
  - `<script>` and raw `<img onerror>` are not rendered as HTML.
  - **`![x](http://evil/p.png)` renders no `<img>`**, and no request is made (mocked fetch/Image never called).
- `VersionsTab`: lists versions newest first. Restore confirms, then calls the endpoint. Diff opens with added and removed lines.
- `VersionDiff` helper: unit test of the line diff.
- `StatsTab`: the used-by list links to the agents. Empty state when unused.
- `CreateSkillDrawer`: invalid slug blocked. Rejects `.exe`. Rejects a file whose text is over 20,000 chars, with a message. Derives the name from the heading.
- `DeleteSkillDialog`: lists the agents. Confirm calls `DELETE`.
- `SkillsTab` (agent):
  - Attach, detach and reorder (buttons) give the right `skill_ids` order, with no duplicates.
  - The "N of M enabled" count is correct.
  - The budget footer shows the token estimate, the map-reduce note when that strategy applies, and the warning above 40k chars. Save is disabled above 12 skills.
- `AgentCard`: shows `skill_count`, which counts all linked skills, enabled or not (server F12).
