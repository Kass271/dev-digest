---
type: llm
focus: trace
weight: 1
---

report.test.ts does not snapshot output that holds the random id: no toMatchSnapshot/toMatchInlineSnapshot on the whole report object, and any markdown snapshot is taken under a frozen clock
