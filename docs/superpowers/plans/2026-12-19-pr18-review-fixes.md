# PR #18 Review Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Resolve all Required, Optional, and Nit findings from the code review of PR #18 (`jet2511:dev` → `jet2511:master`), verify with unit + E2E tests and GitNexus checks, and update the PR title and description.

**Architecture:** Keep every fix minimal and scoped to the exact review findings: reuse the existing `applyDurationChange(previousMinutes)` helper inside `sync.ts`, validate `PW_PORT` once in `playwright.config.ts` and switch legacy E2E specs to relative `'./'` navigation so they honor `baseURL`, guard `localStorage.setItem` in `state.ts:saveSettings()`, tighten minor timer/test hygiene, and keep git metadata aligned with the `dev` → `master` merge target.

**Tech Stack:** TypeScript, Vite, Vitest (jsdom), Playwright, ESLint, GitNexus, GitHub CLI (`gh`).

---

## GitNexus Blast Radius Summary (Pre-checked)

| Symbol | File | Risk | Direct Callers | Notes |
|---|---|---|---|---|
| `setupRealtimeSync` | `src/js/modules/sync.ts` | **LOW** | `initAuth` (`auth.ts`) | 2 affected processes (`initAuth`, `init`) |
| `setMode` | `src/js/modules/timer.ts` | **CRITICAL** | `init`, `handleTimerComplete`, `setupRealtimeSync`, `saveSettings`, `app.ts` | Not modifying `setMode` itself; switching `sync.ts` caller to `applyDurationChange` |
| `handleTimerComplete` | `src/js/modules/timer.ts` | **HIGH** | `timer.ts`, `startTimer`, `skipPhase` | Only removing redundant `if (!isSkipped)` guard inside `if (isLongBreakDue)` |
| `saveSettings` | `src/js/modules/state.ts` | **LOW/MED** | `settings.ts`, `timer.ts` | Adding `try/catch` around `localStorage.setItem` so timer completion cannot abort on quota errors |

> Before committing, run `gitnexus_detect_changes()` to verify only the expected symbols and flows changed.

---

## File Structure & Responsibility Map

| File | Action | Issue Addressed |
|---|---|---|
| `src/js/modules/sync.ts` | Modify | #1 — Replace `setMode(state.mode)` with `applyDurationChange(previousMinutes)` so realtime sync does not reset a paused timer |
| `playwright.config.ts` | Modify | #3 — Validate `PW_PORT` so `""` or non-numeric values do not produce port `0` or `NaN` |
| `tests/auth.spec.js` | Modify | #2 — Navigate with `'./'` to honor Playwright `baseURL` / `PW_PORT` |
| `tests/features.spec.js` | Modify | #2 — Navigate with `'./'` to honor Playwright `baseURL` / `PW_PORT` |
| `tests/pip.spec.js` | Modify | #2 — Navigate with `'./'` to honor Playwright `baseURL` / `PW_PORT` |
| `src/js/modules/timer.ts` | Modify | #5, #7 — Remove redundant `if (!isSkipped)` inside `if (isLongBreakDue)`; mark fire-and-forget `setMode` with `void` |
| `src/js/modules/state.ts` | Modify | #6 — Guard `localStorage.setItem` in `saveSettings()` against storage quota errors |
| `tests/unit/state.test.ts` | Modify | #6 — Add regression unit test confirming `saveSettings()` does not throw when `localStorage.setItem` fails |
| `tests/regressions.spec.js` | Modify | #8, #9 — Parameterize `freshStart(page, seed)` to remove duplicated setup; tighten pause regex to `/^(24:00|23:5\d)$/` |
| PR #18 metadata (GitHub) | Update | #4 — Rename title to remove `to dev` and add a complete PR description |

---

### Task 1: Use `applyDurationChange` in `sync.ts` (Issue #1 — Required)

**Files:**
- Modify: `src/js/modules/sync.ts:8`
- Modify: `src/js/modules/sync.ts:99-107`

- [ ] **Step 1: Replace `setMode` import and call in `src/js/modules/sync.ts`**

Change line 8:
```ts
import { applyDurationChange } from './timer';
```

Change lines 99–107:
```ts
                    // Merge Settings (skip overwrite while local changes are pending)
                    if (!hasPendingLocalChanges && data.settings && typeof data.settings === 'object') {
                        const previousMinutes = state.settings[state.mode];
                        state.settings = { ...state.settings, ...data.settings };
                        applySettingsToUI();
                        applyTheme();
                        updateVolume();
                        applyDurationChange(previousMinutes);
                    }
```

- [ ] **Step 2: Run typecheck and unit tests**

Run: `npm run typecheck; npm run test:unit`
Expected: both exit `0`, `3` test files / `7` tests passing.

- [ ] **Step 3: Commit**

```bash
git add src/js/modules/sync.ts
git commit -m "fix(sync): preserve paused timer when applying remote settings"
```

---

### Task 2: Validate `PW_PORT` and unify `baseURL` across Playwright specs (Issues #2 & #3 — Required)

**Files:**
- Modify: `playwright.config.ts:1-5`
- Modify: `tests/auth.spec.js:3,15`
- Modify: `tests/features.spec.js:3,10`
- Modify: `tests/pip.spec.js:3,7`

- [ ] **Step 1: Validate `PW_PORT` in `playwright.config.ts`**

Replace lines 3–4:
```ts
const DEFAULT_PORT = 5174;
const rawPort = process.env.PW_PORT?.trim();
const PORT = rawPort ? Number(rawPort) : DEFAULT_PORT;
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new Error(`Invalid PW_PORT value: "${process.env.PW_PORT}". Expected an integer between 1 and 65535.`);
}
const BASE_URL = `http://localhost:${PORT}/pomodoro/`;
```

- [ ] **Step 2: Update `tests/auth.spec.js`, `tests/features.spec.js`, and `tests/pip.spec.js` to use Playwright `baseURL`**

In `tests/auth.spec.js`, remove line 3 (`const BASE_URL = ...;`) and change line 15:
```js
        await page.goto('./', { waitUntil: 'domcontentloaded' });
```

In `tests/features.spec.js`, remove line 3 (`const BASE_URL = ...;`) and change line 10:
```js
        await page.goto('./', { waitUntil: 'domcontentloaded' });
```

In `tests/pip.spec.js`, remove line 3 (`const BASE_URL = ...;`) and change line 7:
```js
        await page.goto('./', { waitUntil: 'domcontentloaded' });
```

- [ ] **Step 3: Verify `PW_PORT` validation fails fast on invalid input and full Playwright suite runs on an alternate port**

Run invalid port check:
```powershell
$env:PW_PORT='abc'; npx playwright test tests/auth.spec.js --list
```
Expected: exits non-zero with `Invalid PW_PORT value: "abc"`.

Run empty port check:
```powershell
$env:PW_PORT=''; npx playwright test tests/auth.spec.js --list
```
Expected: exits `0` (falls back to `5174`).

Run full E2E suite on port `5188`:
```powershell
$env:PW_PORT='5188'; npm test
```
Expected: all 4 spec files (`auth`, `features`, `pip`, `regressions`) target `http://localhost:5188/pomodoro/` and pass.

- [ ] **Step 4: Run ESLint**

Run: `npm run lint`
Expected: exit `0`.

- [ ] **Step 5: Commit**

```bash
git add playwright.config.ts tests/auth.spec.js tests/features.spec.js tests/pip.spec.js
git commit -m "test(e2e): validate PW_PORT and use shared baseURL across all specs"
```

---

### Task 3: Guard `saveSettings()` against `localStorage` quota errors (Issue #6 — Optional)

**Files:**
- Modify: `src/js/modules/state.ts:59-74`
- Test: `tests/unit/state.test.ts`

- [ ] **Step 1: Write the failing unit test in `tests/unit/state.test.ts`**

Add `vi` import and test case:
```ts
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { state, resetLocalState, saveSettings } from '../../src/js/modules/state';
```

Append inside `describe('state module', () => { ... })`:
```ts
    it('does not throw when localStorage.setItem fails in saveSettings', () => {
        const setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new DOMException('QuotaExceededError', 'QuotaExceededError');
        });
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        try {
            expect(() => saveSettings()).not.toThrow();
            expect(errorSpy).toHaveBeenCalledTimes(1);
        } finally {
            setItemSpy.mockRestore();
            errorSpy.mockRestore();
        }
    });
```

- [ ] **Step 2: Run the unit test to verify it fails**

Run: `npx vitest run tests/unit/state.test.ts`
Expected: FAIL because `saveSettings()` currently throws `QuotaExceededError`.

- [ ] **Step 3: Implement minimal `try/catch` in `src/js/modules/state.ts`**

Wrap `localStorage.setItem` in `saveSettings()` (lines 70–73):
```ts
    try {
        localStorage.setItem('pomodoro_settings', JSON.stringify({
            settings: state.settings,
            focusHistory: state.focusHistory
        }));
    } catch (e) {
        console.error("Failed to save pomodoro_settings to localStorage", e);
    }
```

- [ ] **Step 4: Run the unit test to verify it passes**

Run: `npx vitest run tests/unit/state.test.ts`
Expected: PASS (`2 passed`).

- [ ] **Step 5: Commit**

```bash
git add src/js/modules/state.ts tests/unit/state.test.ts
git commit -m "fix(state): catch localStorage errors in saveSettings"
```

---

### Task 4: Minor cleanup in `timer.ts` and `tests/regressions.spec.js` (Issues #5, #7, #8, #9 — Optional/Nit)

**Files:**
- Modify: `src/js/modules/timer.ts:120-126,273-283`
- Modify: `tests/regressions.spec.js:7-18,65,105-113`

- [ ] **Step 1: Clean up `timer.ts`**

In `applyDurationChange` (line 124):
```ts
export function applyDurationChange(previousMinutes: number): void {
    if (state.isRunning) return;
    const untouched = state.timeRemaining === previousMinutes * 60;
    if (untouched && state.settings[state.mode] !== previousMinutes) {
        void setMode(state.mode);
    }
}
```

In `handleTimerComplete` (line 278):
```ts
        // Only a completed (not skipped) pomodoro can earn a long break
        const isLongBreakDue = !isSkipped
            && state.pomodorosCompleted > 0
            && state.pomodorosCompleted % state.settings.longBreakInterval === 0;
        if (isLongBreakDue) {
            showNotification('Pomodoro Completed!', 'Time for a long break.');
            setMode('longBreak');
        } else {
            if (!isSkipped) showNotification('Pomodoro Completed!', 'Time for a short break.');
            setMode('shortBreak');
        }
```

- [ ] **Step 2: Deduplicate `freshStart` and tighten regex in `tests/regressions.spec.js`**

Update `freshStart` (lines 7–18):
```js
async function freshStart(page, initialSettings) {
    await page.addInitScript((settingsSeed) => {
        if (!sessionStorage.getItem('__pw_init')) {
            localStorage.clear();
            if (settingsSeed) {
                localStorage.setItem('pomodoro_settings', JSON.stringify(settingsSeed));
            }
            sessionStorage.setItem('__pw_init', '1');
        }
    }, initialSettings);
    await page.clock.install();
    await page.goto('./', { waitUntil: 'domcontentloaded' });
    // Let time flow normally; a paused fake clock stalls Playwright's own actionability checks
    await page.clock.resume();
}
```

Tighten line 65:
```js
        // Without the fix the timer restarts from 25:00 and shows 24:5x after the first tick
        await expect(page.locator('#time-display')).toHaveText(/^(24:00|23:5\d)$/);
```

Reuse `freshStart` in the last test (lines 105–113):
```js
    test('skipping an idle pomodoro always leads to a short break', async ({ page }) => {
        await freshStart(page, { settings: { longBreakInterval: 1 } });
```

- [ ] **Step 3: Run typecheck, lint, unit tests, and regression tests**

Run:
```powershell
npm run typecheck; npm run lint; npm run test:unit; $env:PW_PORT='5188'; npx playwright test tests/regressions.spec.js
```
Expected: all pass with exit code `0`.

- [ ] **Step 4: Commit**

```bash
git add src/js/modules/timer.ts tests/regressions.spec.js
git commit -m "refactor(timer): remove redundant skip guard and reuse freshStart helper"
```

---

### Task 5: Full Verification, GitNexus Check & Update PR #18 Metadata (Issue #4 — Required)

**Files:**
- None (verification + git/PR metadata update)

- [ ] **Step 1: Run full verification suite**

```powershell
npm run typecheck; npm run lint; npm run test:unit; $env:PW_PORT='5188'; npm test; npm run build
```
Expected: all commands exit `0`.

- [ ] **Step 2: Run GitNexus change detection**

Call `gitnexus:detect_changes` (or `npx gitnexus detect-changes`) to confirm only `sync.ts`, `timer.ts`, `state.ts`, `playwright.config.ts`, and test files are affected.

- [ ] **Step 3: Push commits and update PR #18 title & body**

> Ask user confirmation before `git push` or mutating the GitHub PR metadata.

Proposed PR title:
```
fix(timer): port missing repo review fixes and regression tests
```

Proposed PR body:
```markdown
## Summary
- Persist `focusHistory` on pomodoro completion (`persistSettings()`) so stats survive reload.
- Preserve paused/running pomodoro timer when activating or confirming a task (`app.ts`).
- Use `applyDurationChange(previousMinutes)` in both `settings.ts` and `sync.ts` so saving or syncing settings never resets a paused timer.
- Prevent skipped pomodoros from triggering a long break (`isLongBreakDue`).
- Guard `saveSettings()` against `localStorage` quota errors.
- Validate `PW_PORT`, enable `--strictPort`, remove stale `sync.spec.js` ignore, and use shared `baseURL` (`'./'`) across all Playwright specs.
- Remove stale tracked `dist/` build artifacts (already gitignored and rebuilt by CI) and ignore ad-hoc `/screenshot_*.png`.
- Add 6 Playwright regression tests in `tests/regressions.spec.js` and a unit test for `saveSettings()` error handling.

## Verification
- `npm run typecheck`
- `npm run lint`
- `npm run test:unit`
- `PW_PORT=5188 npm test`
- `npm run build`
```

---

## Self-Review Checklist
- [x] Issue #1 (`sync.ts` missing `applyDurationChange`) → Task 1
- [x] Issue #2 (`PW_PORT` vs `POMODORO_BASE_URL` in 3 specs) → Task 2
- [x] Issue #3 (`PW_PORT` validation) → Task 2
- [x] Issue #4 (PR title `to dev` mismatch + missing description) → Task 5
- [x] Issue #5 (redundant `if (!isSkipped)`) → Task 4
- [x] Issue #6 (`localStorage.setItem` guard in `saveSettings`) → Task 3
- [x] Issue #7 (`void setMode(...)` clarity) → Task 4
- [x] Issue #8 (`freshStart` reuse in `regressions.spec.js`) → Task 4
- [x] Issue #9 (regex consistency in `regressions.spec.js`) → Task 4
- [x] No placeholders, exact paths and full code snippets included
