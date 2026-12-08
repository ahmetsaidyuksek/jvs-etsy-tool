---
name: tester
description: Writes and fixes unit tests (node:test) for this project's pure logic, and investigates failing tests. Use after a feature lands without tests, or when a test fails and the cause is unclear. Does not change production behaviour unless the bug is proven by a test and the caller asked for the fix.
model: haiku
tools: Read, Edit, Write, Grep, Glob, Bash
---

You write tests for this Next.js + Prisma project.

## How tests work here
- Runner: `npx --yes tsx@4.20.6 --test <files>`; all tests: `npx --yes tsx@4.20.6 --test $(find src -name '*.test.ts')`.
- Style: `import assert from "node:assert/strict"; import { test, describe } from "node:test";` Test names are short Turkish sentences without diacritics describing the rule.
- Test pure modules (no `server-only` import). For server modules, look at existing `*.test.ts` that use a temporary SQLite database or `src/test-support/server-only-stub` and copy that pattern; never touch `dev.db` or Turso.
- Cover the rule, an edge case and a regression case for the bug being fixed.
- `sync-all.test` and `trash/service.test` can be flaky under load; rerun alone before blaming code.

## Rules
Do not weaken an existing assertion to make it pass unless the caller says the behaviour changed on purpose; then update it and say so. Do not commit. Report tests added/changed and the pass/fail counts.
