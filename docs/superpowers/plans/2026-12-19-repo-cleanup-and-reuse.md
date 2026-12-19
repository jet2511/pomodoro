# Repo Cleanup and Reuse Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove confirmed dead code, fix minor UI state/CSS defects found during review, and extract small reusable helpers to eliminate duplication without changing app behavior.

**Architecture:** All changes are behavior-preserving refactors and dead-code removals across the existing TypeScript modules and CSS files. Shared pure helpers live in `src/js/modules/utils.ts` and `src/js/modules/state.ts`; each task ends with `npm run typecheck`, `npm run test:unit`, and a focused commit.

**Tech Stack:** TypeScript, Vite, Vitest (jsdom), Playwright, ESLint, Vanilla CSS.

---

## File Structure

- `src/js/modules/firebase.ts` — Remove unused `initFirebase()` wrapper.
- `src/js/modules/categories.ts` — Remove unused `deleteCategory()` (YAGNI), reuse `TOMBSTONE_TTL_MS` from `state.ts`, reuse `ensureDefaultCategories()`, reuse `renderCategoryDotLabel()` from `utils.ts`.
- `src/js/modules/elements.ts` — Remove unused `elements.timerSection` (or reuse it in `pip.ts` and `timer.ts`; plan removes duplication by reusing `elements.timerSection` in `timer.ts` and `pip.ts` where safe, or removing it — choosing **remove `elements.timerSection`** because `pip.ts` moves `.timer-section` into the PiP window and unit tests construct fresh DOM after module import).
- `src/css/modules/modal.css` — Remove unused `.inline-input` selector.
- `src/js/modules/auth.ts` — Clear stale `sync-active` class inside `updateSyncUI()`.
- `src/js/modules/pip.ts` — Remove duplicate `playSvg2`/`pauseSvg2` constants and noisy `console.log('PiP: ...')` calls.
- `src/js/modules/audio.ts` — Extract `ensureAudioLoaded(sound)` and `playAudioWithFallback(...)` so `previewAlarm`, `playAlarm`, and `toggleBackgroundSound` share the lazy-load + offline-fallback logic.
- `src/js/modules/state.ts` — Export `TOMBSTONE_TTL_MS` and `clampFiniteInt` so `categories.ts`, `tasks.ts`, `settings.ts`, and `app.ts` share one source of truth.
- `src/js/modules/utils.ts` — Export `getTodayKey()`, `formatPomodoroStats(actual, est)`, and `renderCategoryLabelHtml(name, color)`.
- `src/js/modules/settings.ts` — Reuse `sanitizeSettings()` / `clampFiniteInt()` instead of duplicating min/max bounds.
- `src/js/modules/stats.ts` — Reuse `getTodayKey()`.
- `src/js/modules/timer.ts` — Reuse `getTodayKey()`.
- `src/js/modules/tasks.ts` — Reuse `TOMBSTONE_TTL_MS`, `formatPomodoroStats()`, and `renderCategoryLabelHtml()`.
- `src/js/app.ts` — Reuse `clampFiniteInt()` for test alarm volume, reuse `renderCategoryLabelHtml()`, and decide on `.pulse-warning` CSS animation.
- `tests/unit/utils.test.ts` — Unit tests for the new pure helpers (`getTodayKey`, `formatPomodoroStats`, `renderCategoryLabelHtml`).

---

### Task 1: Remove Unused Dead Code (`initFirebase`, `deleteCategory`, `elements.timerSection`, `.inline-input`)

**Files:**
- Modify: `src/js/modules/firebase.ts:52-57`
- Modify: `src/js/modules/categories.ts:83-108`
- Modify: `src/js/modules/elements.ts:74-76`
- Modify: `src/css/modules/modal.css:151-154`

- [ ] **Step 1: Verify zero remaining references before deleting**

Run:
```powershell
Select-String -Path src,tests,index.html -Include *.ts,*.js,*.html,*.css -Recurse -Pattern '\b(initFirebase|deleteCategory|timerSection|inline-input)\b'
```
Expected: Only the definition lines in `firebase.ts`, `categories.ts`, `elements.ts`, and `modal.css` appear (note: `initFirebaseAuth` is a different symbol and must remain).

- [ ] **Step 2: Delete `initFirebase()` from `src/js/modules/firebase.ts`**

Remove lines 52-57:
```ts
export async function initFirebase(): Promise<{ app: FirebaseApp, auth: Auth, db: Firestore, googleProvider: GoogleAuthProvider } | null> {
    const authRes = await initFirebaseAuth();
    const firestoreDb = await initFirestore();
    if (!authRes || !firestoreDb) return null;
    return { ...authRes, db: firestoreDb };
}
```

- [ ] **Step 3: Delete `deleteCategory()` from `src/js/modules/categories.ts`**

*(Skip this step if you want to keep `deleteCategory()` for an upcoming category-delete UI.)*

Remove lines 83-108:
```ts
export function deleteCategory(id: string): boolean {
    const cat = state.categories.find(c => c.id === id && !c.deletedAt);
    if (!cat || cat.isDefault) return false;

    const now = Date.now();
    // Reassign tasks to general
    state.tasks.forEach(task => {
        if (task.categoryId === id) {
            task.categoryId = 'cat_general';
            task.updatedAt = now;
        }
    });

    cat.deletedAt = now;
    cat.updatedAt = now;
    if (state.selectedCategoryFilter === id) {
        state.selectedCategoryFilter = 'all';
    }

    saveCategories();
    renderCategoryFilters();
    renderCategoryOptions();
    notifyStateChange();
    categoryEvents.onCategoryChanged();
    return true;
}
```

- [ ] **Step 4: Delete unused `elements.timerSection` from `src/js/modules/elements.ts`**

Remove lines 74-75:
```ts
    // Timer Section
    timerSection: document.querySelector('.timer-section') as HTMLElement,
```

- [ ] **Step 5: Delete unused `.inline-input` from `src/css/modules/modal.css`**

Remove lines 151-154:
```css
.inline-input {
    width: 60px !important;
    text-align: center;
}
```

- [ ] **Step 6: Verify typecheck and unit tests**

Run:
```powershell
npm run typecheck; npm run test:unit
```
Expected: Both exit with code 0; 24/24 unit tests pass.

- [ ] **Step 7: Commit**

```powershell
git add src/js/modules/firebase.ts src/js/modules/categories.ts src/js/modules/elements.ts src/css/modules/modal.css
git commit -m "chore: remove unused dead code and css selector"
```

---

### Task 2: Fix Stale `.sync-active` Class & Missing `.pulse-warning` CSS

**Files:**
- Modify: `src/js/modules/auth.ts:103-121`
- Modify: `src/css/modules/tasks.css` (add `.pulse-warning` animation, or remove the class toggle in `src/js/app.ts:34-35`)

- [ ] **Step 1: Clear `sync-active` in `updateSyncUI()`**

In `src/js/modules/auth.ts`, update line 107 from:
```ts
    indicator.classList.remove('syncing', 'synced', 'error');
```
to:
```ts
    indicator.classList.remove('sync-active', 'syncing', 'synced', 'error');
```

- [ ] **Step 2: Resolve `.pulse-warning` in `src/js/app.ts` / `src/css/modules/tasks.css`**

Choose one:
- **Option A (keep visual feedback):** add to the end of `src/css/modules/tasks.css`:
```css
@keyframes pulseWarning {
    0%, 100% { box-shadow: 0 0 0 0 rgba(255, 255, 255, 0); }
    50% { box-shadow: 0 0 0 4px rgba(255, 193, 7, 0.65); }
}

.task-form.pulse-warning {
    animation: pulseWarning 0.5s ease 2;
}
```
- **Option B (remove dead toggle):** delete lines 34-35 in `src/js/app.ts`.

- [ ] **Step 3: Verify typecheck and unit tests**

Run:
```powershell
npm run typecheck; npm run test:unit
```
Expected: Exit code 0; 24/24 unit tests pass.

- [ ] **Step 4: Commit**

```powershell
git add src/js/modules/auth.ts src/css/modules/tasks.css
git commit -m "fix: clear stale sync-active class and define pulse-warning animation"
```

---

### Task 3: Clean Up `pip.ts` (Deduplicate SVGs & Remove Debug Logs)

**Files:**
- Modify: `src/js/modules/pip.ts:40-251`

- [ ] **Step 1: Remove duplicate `playSvg2`/`pauseSvg2` inside `updateUI()`**

Replace lines 116-125 in `src/js/modules/pip.ts`:
```ts
                    const playPauseBtn = overlay.querySelector('.play-pause-btn') as HTMLElement | null;
                    if (playPauseBtn) {
                        const playSvg2 = `<svg viewBox="0 0 24 24" width="min(12vmin, 2.8rem)" height="min(12vmin, 2.8rem)" stroke="currentColor" stroke-width="2" fill="currentColor" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>`;
                        const pauseSvg2 = `<svg viewBox="0 0 24 24" width="min(12vmin, 2.8rem)" height="min(12vmin, 2.8rem)" stroke="currentColor" stroke-width="2" fill="currentColor" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="4" width="4" height="16"></rect><rect x="14" y="4" width="4" height="16"></rect></svg>`;
                        
                        playPauseBtn.innerHTML = `
                            ${state.isRunning ? pauseSvg2 : playSvg2}
                            <span class="pip-control-label">${state.isRunning ? 'Stop' : 'Resume'}</span>
                        `;
                    }
```
with:
```ts
                    const playPauseBtn = overlay.querySelector('.play-pause-btn') as HTMLElement | null;
                    if (playPauseBtn) {
                        playPauseBtn.innerHTML = `
                            ${state.isRunning ? pauseSvg : playSvg}
                            <span class="pip-control-label">${state.isRunning ? 'Stop' : 'Resume'}</span>
                        `;
                    }
```

- [ ] **Step 2: Remove debug `console.log('PiP: ...')` statements**

Remove the 5 `console.log('PiP: ...')` lines (lines 40, 47, 53, 230, 250) in `src/js/modules/pip.ts`, keeping `console.error(...)` for real failures.

- [ ] **Step 3: Verify typecheck and unit tests**

Run:
```powershell
npm run typecheck; npm run test:unit
```
Expected: Exit code 0; 24/24 unit tests pass (including all 5 tests in `tests/unit/pip.test.ts`).

- [ ] **Step 4: Commit**

```powershell
git add src/js/modules/pip.ts
git commit -m "refactor: deduplicate PiP control SVGs and remove debug logs"
```

---

### Task 4: Extract Shared Audio Helpers in `audio.ts`

**Files:**
- Modify: `src/js/modules/audio.ts:117-181`

- [ ] **Step 1: Add `ensureAudioLoaded()` and `playAlarmElement()` helpers**

Replace lines 117-181 of `src/js/modules/audio.ts` with:
```ts
function ensureAudioLoaded(sound: HTMLAudioElement): void {
    if (!sound.src && sound.dataset.src) {
        sound.src = sound.dataset.src;
        sound.load();
    }
}

function playAlarmSound(alarmSound: 'bell' | 'bird' | 'digital', volumeOverride?: number): void {
    const sound = elements.sounds[alarmSound] as HTMLAudioElement | null;
    if (sound && volumeOverride !== undefined) {
        sound.volume = Math.min(1, Math.max(0, volumeOverride / 100));
    }

    if (!sound || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        playFallbackAlarm(alarmSound, volumeOverride);
        return;
    }

    ensureAudioLoaded(sound);
    sound.currentTime = 0;
    sound.play().catch(() => playFallbackAlarm(alarmSound, volumeOverride));
}

export function previewAlarm(alarmSound: 'bell' | 'bird' | 'digital', volume: number): void {
    playAlarmSound(alarmSound, volume);
}

export function playAlarm(): void {
    playAlarmSound(state.settings.alarmSound);
}

export function toggleBackgroundSound(play: boolean): void {
    if (elements.sounds.tick) elements.sounds.tick.pause();
    if (elements.sounds.rain) elements.sounds.rain.pause();
    stopFallbackAmbient();

    if (play && state.settings.tickingSound !== 'none') {
        const tickingSound = state.settings.tickingSound;
        if (tickingSound === 'tick' || tickingSound === 'rain') {
            const sound = elements.sounds[tickingSound] as HTMLAudioElement | null;
            if (!sound || (typeof navigator !== 'undefined' && !navigator.onLine)) {
                startFallbackAmbient(tickingSound);
                return;
            }
            ensureAudioLoaded(sound);
            sound.loop = true;
            sound.play().catch(() => startFallbackAmbient(tickingSound));
        }
    }
}
```

- [ ] **Step 2: Verify typecheck and unit tests**

Run:
```powershell
npm run typecheck; npm run test:unit
```
Expected: Exit code 0; 24/24 unit tests pass.

- [ ] **Step 3: Commit**

```powershell
git add src/js/modules/audio.ts
git commit -m "refactor: extract shared audio lazy-load and alarm fallback helpers"
```

---

### Task 5: Share Pure Utility Helpers (`getTodayKey`, `formatPomodoroStats`, `renderCategoryLabelHtml`, `TOMBSTONE_TTL_MS`, `clampFiniteInt`)

**Files:**
- Create: `tests/unit/utils.test.ts`
- Modify: `src/js/modules/utils.ts:20-30`
- Modify: `src/js/modules/state.ts:42-49`
- Modify: `src/js/modules/categories.ts:1-6,39-52,116-143,163-179`
- Modify: `src/js/modules/tasks.ts:1-8,259-275,384-390`
- Modify: `src/js/modules/stats.ts:1-7`
- Modify: `src/js/modules/timer.ts:1-5,263-266`
- Modify: `src/js/modules/settings.ts:1-5,29-45`
- Modify: `src/js/app.ts:11-15,190-195,235-242`

- [ ] **Step 1: Write failing unit tests for new helpers in `tests/unit/utils.test.ts`**

```ts
import { describe, it, expect } from 'vitest';
import { getTodayKey, formatPomodoroStats, renderCategoryLabelHtml } from '../../src/js/modules/utils';

describe('utils helpers', () => {
    it('formats today key as YYYY-MM-DD', () => {
        expect(getTodayKey(new Date('2026-12-19T12:00:00Z'))).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });

    it('pluralizes pomodoro stats accurately', () => {
        expect(formatPomodoroStats(1, 1)).toBe('1 / 1 pomodoro');
        expect(formatPomodoroStats(0, 1)).toBe('0 / 1 pomodoros');
        expect(formatPomodoroStats(2, 3)).toBe('2 / 3 pomodoros');
    });

    it('escapes name and sanitizes color in category label HTML', () => {
        const html = renderCategoryLabelHtml('<Work>', 'javascript:alert(1)');
        expect(html).toContain('&lt;Work&gt;');
        expect(html).toContain('background-color: #6B7280');
    });
});
```

- [ ] **Step 2: Run the new test to verify it fails**

Run:
```powershell
npx vitest run tests/unit/utils.test.ts
```
Expected: FAIL because `getTodayKey`, `formatPomodoroStats`, and `renderCategoryLabelHtml` are not exported yet.

- [ ] **Step 3: Add helpers to `src/js/modules/utils.ts`**

Add after `sanitizeHexColor()`:
```ts
/**
 * Returns a YYYY-MM-DD date key in the user's local timezone
 */
export function getTodayKey(date: Date = new Date()): string {
    return date.toLocaleDateString('en-CA');
}

/**
 * Formats actual/estimated pomodoro counts with singular/plural label
 */
export function formatPomodoroStats(actual: number, estimated: number): string {
    const unit = actual === 1 && estimated === 1 ? 'pomodoro' : 'pomodoros';
    return `${actual} / ${estimated} ${unit}`;
}

/**
 * Renders safe HTML for a category color dot and escaped label
 */
export function renderCategoryLabelHtml(name: string, color: string | undefined): string {
    const safeName = escapeHtml(name);
    const safeColor = sanitizeHexColor(color);
    return `<span class="category-dot" style="background-color: ${safeColor}"></span><span>${safeName}</span>`;
}
```

- [ ] **Step 4: Export `TOMBSTONE_TTL_MS` and `clampFiniteInt` from `src/js/modules/state.ts`**

Add export in `src/js/modules/state.ts`:
```ts
export const TOMBSTONE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
```
and change `function clampFiniteInt` to `export function clampFiniteInt`.

- [ ] **Step 5: Run `tests/unit/utils.test.ts` to verify new helpers pass**

Run:
```powershell
npx vitest run tests/unit/utils.test.ts
```
Expected: PASS (3/3 tests).

- [ ] **Step 6: Reuse the helpers across modules**

1. **`src/js/modules/categories.ts`**:
   - Import `TOMBSTONE_TTL_MS` from `./state` (delete local constant on line 46).
   - Import `renderCategoryLabelHtml` from `./utils` and replace lines 137-139 with `btn.innerHTML = renderCategoryLabelHtml(cat.name, cat.color);`.
   - Extract `function ensureCategories(): void { if (!state.categories || state.categories.length === 0) { state.categories = [...DEFAULT_CATEGORIES]; } }` and call it in `loadCategories()`, `renderCategoryFilters()`, and `renderCategoryOptions()`.
2. **`src/js/modules/tasks.ts`**:
   - Import `TOMBSTONE_TTL_MS` from `./state` (delete local constant on line 7).
   - Import `formatPomodoroStats, renderCategoryLabelHtml` from `./utils`.
   - In `renderArchiveModal()`: replace the dot+name spans (lines 270-271) with `${renderCategoryLabelHtml(cat.name, cat.color)}`, and stats line (line 274) with `${formatPomodoroStats(task.actualPomodoros, task.estPomodoros)}`.
   - In `renderTasks()`: replace dot+name spans inside `categoryBadgeHtml` with `${renderCategoryLabelHtml(cat.name, cat.color)}`, and `statsText` (line 389) with `const statsText = formatPomodoroStats(task.actualPomodoros, task.estPomodoros);`.
3. **`src/js/modules/stats.ts`**:
   - Import `getTodayKey` from `./utils` and replace `new Date().toLocaleDateString('en-CA')` with `getTodayKey()`.
4. **`src/js/modules/timer.ts`**:
   - Import `getTodayKey` from `./utils` and replace `new Date().toLocaleDateString('en-CA')` on line 264 with `getTodayKey()`.
5. **`src/js/modules/settings.ts`**:
   - Import `sanitizeSettings` from `./state`.
   - Replace manual field-by-field parsing/clamping in `saveSettings()` with:
     ```ts
     const parsedVolume = parseInt(elements.inputs.volume.value, 10);
     state.settings = sanitizeSettings(state.settings, {
         pomodoro: parseInt(elements.inputs.pomodoro.value, 10) || 25,
         shortBreak: parseInt(elements.inputs.shortBreak.value, 10) || 5,
         longBreak: parseInt(elements.inputs.longBreak.value, 10) || 15,
         longBreakInterval: parseInt(elements.inputs.longBreakInterval.value, 10) || 4,
         autoStartBreaks: elements.inputs.autoStartBreaks.checked,
         autoStartPomodoros: elements.inputs.autoStartPomodoros.checked,
         alarmSound: elements.inputs.alarmSound.value,
         tickingSound: elements.inputs.tickingSound.value,
         volume: Number.isFinite(parsedVolume) ? parsedVolume : state.settings.volume,
         darkMode: elements.inputs.darkMode.checked,
     });
     ```
6. **`src/js/app.ts`**:
   - Import `renderCategoryLabelHtml` from `./modules/utils` and `clampFiniteInt` from `./modules/state`.
   - Remove unused `escapeHtml, sanitizeHexColor` imports from `app.ts` if no longer referenced.
   - Replace lines 192-193 with:
     ```ts
     const parsedVol = parseInt(elements.inputs.volume.value, 10);
     const volume = clampFiniteInt(parsedVol, 0, 100, 50);
     ```
   - Replace lines 239-241 with:
     ```ts
     item.innerHTML = renderCategoryLabelHtml(cat.name, cat.color);
     ```

- [ ] **Step 7: Verify full build, typecheck, lint, and unit tests**

Run:
```powershell
npm run typecheck; npm run lint; npm run test:unit; npm run build
```
Expected: All 4 commands exit with code 0; 27/27 unit tests pass.

- [ ] **Step 8: Commit**

```powershell
git add tests/unit/utils.test.ts src/js/modules/utils.ts src/js/modules/state.ts src/js/modules/categories.ts src/js/modules/tasks.ts src/js/modules/stats.ts src/js/modules/timer.ts src/js/modules/settings.ts src/js/app.ts
git commit -m "refactor: share common helpers for dates, stats, clamping, and category labels"
```

---

## Optional Follow-ups (Separate Decisions — Not Included in Tasks 1-5)

1. **ESLint coverage for `src/`**: Add TypeScript ESLint support so `npm run lint` checks `src/` in addition to `tests/` and `*.mjs`.
2. **Inline `<svg>` icon consolidation**: Replace duplicated archive/trash/close/check `<svg>` markup in `index.html`, `tasks.ts`, and `utils.ts` with `lucide` icons via `src/js/modules/icons.ts`.
3. **Firebase config fallback**: Decide whether to keep client config defaults in `src/js/modules/firebase.ts` (for zero-config local/GH Pages builds) or strictly require `VITE_FIREBASE_*` env vars.
4. **Git working tree housekeeping**: Review the unstaged deletions (`AGENTS.md`, `CLAUDE.md`, `.claude/skills/gitnexus/*`), `.gitignore` diff, and untracked `docs/superpowers/plans/2026-12-19-pr18-review-fixes.md`.
