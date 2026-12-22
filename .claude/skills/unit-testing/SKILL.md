---
name: unit-testing
description: Rules for writing standard DevDigest unit tests (`*.test.ts`, Vitest) in server, reviewer-core, mcp and the client's non-component code — fixed clock, cleanup after each test, mocks only at I/O boundaries, a fake LLM provider, no snapshots of dynamic output, and a comment stating the expected behaviour before each assertion. Use whenever you write, change or review a `*.test.ts` file. Not for `*.it.test.ts` integration tests, `*.test.tsx` component tests (use react-testing-library) or e2e flows.
---

# Unit testing (`*.test.ts`)

Six rules for standard unit tests. They apply to every `*.test.ts` file in `server/`, `reviewer-core/`, `mcp/` and `client/` (hooks, helpers, API clients).

**Out of scope:** `*.it.test.ts` (real Postgres, see `TESTING.md`), `*.test.tsx` component tests (`react-testing-library` skill) and `e2e/` flows.

Vitest 2 is installed. Check any API you are unsure of against the installed types, not memory.

## 1. Use a fixed clock

A test must give the same result at any date, time and time zone.

- If the code under test reads the time (`Date.now()`, `new Date()`, timers, durations, "N days ago"), freeze it:
  ```ts
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-15T12:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  ```
- If the code accepts a clock or `now` argument, pass a fixed value instead of faking timers.
- Use ISO strings with `Z` for fixture dates, never local-time constructors.
- Advance time with `vi.advanceTimersByTime(ms)` / `vi.advanceTimersByTimeAsync(ms)`, never with a real `setTimeout` wait.

## 2. Clean up after each test

No test may depend on, or leak into, another test. Restore everything in `afterEach` (or `afterAll` for shared app instances):

```ts
afterEach(() => {
  vi.restoreAllMocks();   // spies and vi.fn implementations
  vi.unstubAllGlobals();  // vi.stubGlobal('fetch', …)
  vi.unstubAllEnvs();     // vi.stubEnv(…)
  vi.useRealTimers();     // rule 1
});
afterAll(async () => {
  await app.close();      // apps built with buildApp(...)
});
```

- Remove temp files and directories you created (`fs.rm(dir, { recursive: true, force: true })`).
- Reset module-level state you changed (caches, singletons); build fresh fixtures per test instead of mutating a shared one.

## 3. Mock only I/O boundaries

Mock what leaves the process: the LLM, GitHub, git, the network (`fetch`), the file system when it is not a temp dir, env and time. Run everything else for real.

- server: build the app with `buildApp({ overrides })` (`server/src/app.ts`) and pass the fakes from `server/src/adapters/mocks.ts` (`MockGitHubClient`, `MockGitClient`, `MockEmbedder`, `MockCodeIndex`, …) as `ContainerOverrides`. Call routes with `app.inject`, never a real port.
- reviewer-core: stays pure — no network, no DB; pass the fakes as arguments.
- mcp and client: stub `fetch` with `vi.stubGlobal`; no running API.
- Do **not** `vi.mock` the module's own services, repositories, helpers or pure functions to make a test pass — that tests the mock, not the code.
- `vi.mock` calls go at the top level of the file (they are hoisted).

## 4. Use a fake provider for LLM interactions

Unit tests never call a real model and never need an API key.

- Code that takes the shared `LLMProvider`: use `MockLLMProvider` from `server/src/adapters/mocks.ts` (reviewer-core imports it as `../../server/src/adapters/mocks.js`):
  ```ts
  const llm = new MockLLMProvider('openai', {
    structured: { findings: [] },                        // one-call flows
    structuredBySchema: { ConventionExtraction: {…} },   // multi-call flows, keyed by schemaName
    completionText: 'ok',
  });
  ```
- Code with its own client interface (for example `{ complete(req) }`): write a small fake class or object in the test that implements that interface, returns canned responses and records each request. Pass it in as the code expects; do not `vi.mock` the module that creates the real client.
- Assert what was sent to the model through the fake's recorded calls (`llm.calls`), not by spying on internals.
- Where the response has a schema, fixtures returned by the fake must satisfy the real Zod schema, so a schema change breaks the test.
- For failure paths (timeout, invalid JSON, refusal) subclass or wrap the fake to throw or return the bad payload; do not hit a real provider.

## 5. Avoid snapshots of dynamic output

Do not use `toMatchSnapshot` / `toMatchInlineSnapshot` on output that contains anything that varies: timestamps, ids/UUIDs, durations, costs, absolute paths, random values, LLM text, or order from `Set`/`Map`/`Promise.all`/DB.

- Assert the fields that matter instead: `toEqual`, `toMatchObject`, `toContain`, `expect.any(String)`.
- An inline snapshot is acceptable only for fully deterministic output built from fixed input (example: `reviewer-core/test/project-context.test.ts`), and only when it is small enough to review in a diff.
- Never update a snapshot just to make a test pass; find out why it changed.

## 6. Comment the expected behaviour before each assertion

Every `expect` (or a tight group of `expect`s checking one behaviour) is preceded by a one-line comment saying **what should happen and why**, in terms of behaviour, not code:

```ts
const res = await app.inject({ method: 'GET', url: `/pulls/${unknownId}/intent` });

// A PR outside this workspace is not found: 404, never 500 or another tenant's data.
expect(res.statusCode).toBe(404);
```

- Say the expected outcome, not "check status code".
- A failing assertion plus its comment must tell the reader which behaviour broke.

## Checklist

- [ ] Time is frozen or injected wherever the code reads it.
- [ ] `afterEach` restores mocks, globals, envs, timers; temp files removed; apps closed.
- [ ] Only I/O boundaries are mocked; no internal module is `vi.mock`ed.
- [ ] LLM calls go through `MockLLMProvider` with schema-valid fixtures.
- [ ] No snapshot of output with timestamps, ids, LLM text or unstable order.
- [ ] Each assertion has a comment stating the expected behaviour.
