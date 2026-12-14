# Cross-model review of the plan
- Reviewer: `openai/gpt-4.1` via OpenRouter (a different model family from the Claude planner)
- Date: 2026-12-14 · input 85484 tokens, output 1259 · cost $0.181
- Sent: both specs and plan.md; no source code

## Findings (verbatim)

1. **High | S2 (Project Context: stored order, effective order, brief document order) | Incorrect document order for brief facts**  
The plan changes the brief's attached document order to use a new "brief document order" (BO) rule (see S2, S6, S8), but the brief spec (FR-005, §3, AC-22) requires the order to be "every document attached in the PR's repository to any agent or skill of the workspace, de-duplicated by path, path ascending." The plan's BO rule instead orders by agent name, then each agent's effective order, then skills not reached by any agent, each in their own order. This contradicts the spec and will cause AC-22 and related requirements to fail unless the spec is revised.  
**Suggested change:** Align the brief's document order with the spec's required path-ascending order, or obtain explicit approval for the new rule and update the spec and ACs accordingly.

2. **High | S2 (Project Context: stored order, effective order, brief document order) | Migration may break existing order**  
The plan's migration for adding the `position` column to attachments backfills positions in path-ascending order, regardless of the order in which attachments were created. If users relied on the previous (implicit) order of attachments, this could silently change the effective order after migration, violating NFR-008 and user expectations.  
**Suggested change:** Before applying the migration, confirm with users whether the current order is important. If so, preserve the insertion order or document the change and obtain user acceptance.

3. **Medium | S6 (Brief prompt: template, sections, token budget, untrusted wrapping) | Potential over-budget prompt construction**  
The plan describes a process for trimming untrusted text to `cap × 8` chars before token counting and then binary-search trimming to fit section caps. However, if the tokenizer's tokenization is highly non-linear (e.g., for certain Unicode inputs), this may still allow a section to exceed its token cap, violating FR-008.  
**Suggested change:** After trimming, always check the final token count and, if still over, further trim or remove sections as per the final trim rule, ensuring the prompt never exceeds the budget.

4. **Medium | S8 (Brief service: facts, one call, validation, grounding, storage, slots, logs) | Possible race condition in slot expiry**  
The plan moves generation slot management to a shared helper with a TTL, but does not specify how clock skew or delayed requests are handled. If a slot expires just before a late LLM response is processed, the result may be stored after the slot is released, violating the "one running generation per PR" guarantee (NFR-004).  
**Suggested change:** Ensure that after slot expiry, any late results are discarded and not stored, and document this explicitly in the implementation.

5. **Medium | S13 (PR Brief section on Overview) | Intent and Blast panels placement before brief exists**  
The plan states that Intent and Blast panels are shown below the empty state before a brief exists (FR-049), but also says that OverviewTab renders `PrBrief` first and Intent/Blast only inside `PrBrief`, so they are not duplicated. This could result in Intent/Blast not being shown at all before a brief exists, contradicting FR-049 and AC-47.  
**Suggested change:** Ensure that Intent and Blast panels are rendered below the empty PR Brief state when no brief exists, matching the spec.

6. **Low | S3 (Project Context: reorder UI, order-aware unsaved state, copy, search icons) | Drag-and-drop and Move buttons disabled while filtered**  
The plan disables reordering while the filter is active (FR-052), but the Skills tab precedent allows reordering while filtered. This is a minor deviation from user expectations and may cause confusion.  
**Suggested change:** Clearly communicate this behavior in the UI and documentation, or consider matching the Skills tab precedent for consistency.

7. **Low | S10 (Client brief data layer and value mirror) | Potential for out-of-sync constants**  
The plan mirrors constants from the shared contract in the client, with a sync test. However, if the sync test is not run or fails silently, the client and server may use different values, leading to subtle bugs (e.g., in list maxima or polling intervals).  
**Suggested change:** Make the sync test part of the CI pipeline and fail builds if the constants diverge.

8. **Low | S11 (brief.json copy) | Incomplete i18n coverage for new/changed strings**  
The plan adds and changes many keys in `brief.json`, but does not specify a process for ensuring all new/changed strings are actually used in the UI and that no inline strings remain.  
**Suggested change:** Add a verification step to check that all user-facing strings in the PR Brief UI come from `brief.json` and that no inline English strings remain.

9. **Low | S12 (Files changed navigation target) | No error for unknown file/line in deep link**  
The plan specifies that unknown files/lines in the deep link result in no target and no error (AC-49), but does not mention any user feedback. This could confuse users if they expect navigation to a specific file/line.  
**Suggested change:** Optionally, provide a subtle UI indication when a requested file/line is not found, or document this behavior.

10. **Low | S14 (Documentation) | No explicit mention of documenting migration effects**  
The plan does not specify that the documentation should include the effects of the new migration on existing data, especially regarding attachment order.  
**Suggested change:** Ensure the documentation clearly describes the migration's effect on attachment order and any user-visible changes.

**Verdict:** The plan is generally thorough and well-ordered, but the most severe issue is the contradiction between the planned brief document order and the spec's required order; this must be resolved before proceeding. Other issues are mostly minor or require clarification/documentation.

## Triage (Claude main session, checked against plan.md and the specs)
| # | Outcome | Reason |
|---|---|---|
| 1 | Valid at review time; fixed in the spec | The user accepted the new document order on 2026-12-14; brief spec FR-005 and AC-22 are being updated |
| 2 | Not an issue | The previous order was by path, and the backfill keeps exactly that (PC FR-051, AC-45) |
| 3 | Already covered | S6: a final trim, and messages over budget are never returned |
| 4 | Already covered | S8: ownership guard, a late result is not stored |
| 5 | Already covered | S13: the empty state shows Intent and Blast radius below the card |
| 6 | By design | PC Q-19, approved |
| 7 | Already covered | The mirror sync test is part of the client suite |
| 8 | Already covered | V-4 inspects for inline strings |
| 9 | By design | Spec AC-49 |
| 10 | Accepted, minor | Docs task S14 to mention the order backfill |

Result: no change to the plan's steps; one spec change (finding 1).
