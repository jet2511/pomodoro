# PR #20 Review Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Khắc phục toàn bộ issue từ code review PR #20 (`feat/inline-edit-task`): bug IME composition khi nhấn `Enter`, làm sạch `editingTaskId` khi đổi category filter, chặn drag/drop lên item đang edit, chuẩn hoá số nguyên `estPomodoros`, sửa indent, bổ sung a11y (`aria-invalid` + trả focus về nút Edit), viết E2E test Playwright, cập nhật tài liệu plan cũ, và làm gọn mô tả/phạm vi PR.

**Architecture:**
- Giữ nguyên cấu trúc domain (`src/js/modules/tasks.ts`) và UI event wiring (`src/js/app.ts`), chỉ sửa nhỏ và tập trung đúng các điểm lỗi đã review.
- Unit test (Vitest) kiểm chứng logic domain `updateTask()` cho số thực/`Infinity`; E2E test (Playwright) kiểm chứng luồng người dùng thực tế (Edit → sửa → Enter/Save, Cancel/Escape, validation rỗng, giữ nguyên giá trị khi re-render, persistence sau reload, trả focus về nút Edit).
- Không chạm vào `src/js/modules/icons.ts`, `src/js/modules/pip.ts`, hay theme CSS đã có trong PR để tránh phát sinh thay đổi ngoài yêu cầu (chỉ ghi rõ trong PR description hoặc tách PR nếu người dùng muốn).

**Tech Stack:** TypeScript, Vanilla DOM, Vitest (unit test), Playwright (E2E test), GitHub CLI/MCP (cập nhật mô tả PR).

---

## File Structure

| File | Responsibility |
|------|----------------|
| `src/js/modules/tasks.ts` | Chuẩn hoá `Math.trunc` + `Number.isFinite` trong `updateTask()`, chuyển check `editingTaskId` sang `filteredTasks`, guard `dragover`/`dragleave`/`drop` khi item đang ở trạng thái `editing`, sửa thụt lề nhánh `if (!item)` trong `renderTasks()`. |
| `src/js/app.ts` | Chặn `e.isComposing` trong handler `Enter`/`Escape` của inline edit, thêm `aria-invalid="true"` (và gỡ khi `input`), trả focus về nút Edit (`[data-action="edit"]`) sau khi Save/Cancel/Escape. |
| `tests/unit/tasks.test.ts` | Thêm unit test kiểm chứng `updateTask()` cắt phần thập phân của số thực và bỏ qua `Infinity`/`NaN`. |
| `tests/features.spec.js` | Thêm E2E tests cho toàn bộ luồng inline edit task (Edit → Save/Enter, Cancel/Escape, title rỗng `.invalid` + `aria-invalid`, trả focus về nút Edit, persist qua reload). |
| `docs/superpowers/plans/2026-12-19-inline-edit-task.md` | Ghi chú ngắn ở đầu file về việc layout thực tế đã chuyển sang form ngang 1 dòng (`--clr-accent` / trắng) thay vì 2 dòng `#4F46E5`. |
| PR #20 description | Cập nhật mô tả PR liệt kê đầy đủ phạm vi thay đổi (inline edit, icon tree-shaking, PiP active task pill, theme/modal CSS) và checklist kiểm thử. |

---

### Task 1: Chuẩn hoá `updateTask()` cho số thực / giá trị không hữu hạn (TDD)

**Files:**
- Modify: `src/js/modules/tasks.ts:300-310`
- Test: `tests/unit/tasks.test.ts:81-105`

- [ ] **Step 1: Viết unit test fail trước trong `tests/unit/tasks.test.ts`**

Thêm test case sau vào bên trong `describe('tasks & utils', () => { ... })` ngay sau dòng 104:

```ts
    it('truncates decimal estPomodoros and ignores non-finite values', () => {
        addTask('Decimal task', 3);
        const task = state.tasks[0];

        expect(updateTask(task.id, 'Decimal task', 3.7)).toBe(true);
        expect(task.estPomodoros).toBe(3);

        expect(updateTask(task.id, 'Decimal string', '4.9')).toBe(true);
        expect(task.estPomodoros).toBe(4);

        expect(updateTask(task.id, 'NaN keeps old', Number.NaN)).toBe(true);
        expect(task.estPomodoros).toBe(4);

        expect(updateTask(task.id, 'Infinity keeps old', Number.POSITIVE_INFINITY)).toBe(true);
        expect(task.estPomodoros).toBe(4);
    });
```

- [ ] **Step 2: Chạy unit test để xác nhận fail**

Run: `npm run test:unit`
Expected: FAIL — `expected 3.7 to be 3` (và `Infinity` bị clamp thành `100` thay vì giữ `4`).

- [ ] **Step 3: Sửa `updateTask()` trong `src/js/modules/tasks.ts`**

Thay dòng 307–308:

```ts
    const parsedEst = typeof estPomodoros === 'string' ? parseInt(estPomodoros, 10) : Math.trunc(estPomodoros);
    const clampedEst = Math.min(100, Math.max(1, Number.isFinite(parsedEst) ? parsedEst : task.estPomodoros));
```

- [ ] **Step 4: Chạy lại unit test để xác nhận pass**

Run: `npm run test:unit`
Expected: PASS toàn bộ test trong `tests/unit/`.

- [ ] **Step 5: Commit Task 1**

```bash
git add src/js/modules/tasks.ts tests/unit/tasks.test.ts
git commit -m "fix(tasks): truncate float estPomodoros and reject non-finite values"
```

---

### Task 2: Sửa `editingTaskId` theo `filteredTasks`, chặn drag/drop khi đang edit, và sửa indent trong `tasks.ts`

**Files:**
- Modify: `src/js/modules/tasks.ts:349-356`
- Modify: `src/js/modules/tasks.ts:447-509`

- [ ] **Step 1: Chuyển kiểm tra `editingTaskId` sang sau `filteredTasks`**

Trong `renderTasks()` (dòng 349–356), đổi thành:

```ts
    const activeTasks = state.tasks.filter(t => !t.isArchived && !t.deletedAt);
    const filteredTasks = state.selectedCategoryFilter === 'all'
        ? activeTasks
        : activeTasks.filter(t => (t.categoryId || 'cat_general') === state.selectedCategoryFilter);
    if (editingTaskId && !filteredTasks.some(t => t.id === editingTaskId)) {
        editingTaskId = null;
    }
```

- [ ] **Step 2: Chặn `dragstart`, `dragover`, `drop` khi item đang ở trạng thái `editing` và chuẩn hoá thụt lề nhánh `if (!item)`**

Trong `renderTasks()` (dòng 447–509), thụt lề đúng 1 cấp cho block `if (!item) { ... } else { ... }` và thêm guard `if (item.classList.contains('editing')) return;` vào `dragstart`, `dragover`, `drop`:

```ts
            if (!item) {
                item = document.createElement('div');
                item.className = `task-item ${task.isActive ? 'active' : ''} ${task.isCompleted ? 'completed' : ''}`;
                item.innerHTML = `
                    <div class="task-check" data-action="toggle" data-id="${task.id}" title="Toggle completion">
                        <svg viewBox="0 0 448 512" width="14" height="14" fill="currentColor"><path d="M438.6 105.4c12.5 12.5 12.5 32.8 0 45.3l-256 256c-12.5-12.5-32.8 12.5-45.3 0l-128-128c-12.5-12.5-12.5-32.8 0-45.3s32.8-12.5 45.3 0L160 338.7 393.4 105.4c12.5-12.5 32.8-12.5 45.3 0z"/></svg>
                    </div>
                    <div class="task-content" data-action="activate" data-id="${task.id}" draggable="true">
                        <div class="task-text">${titleWithBadge}</div>
                        <div class="task-stats">${statsText}</div>
                    </div>
                    <div class="task-actions">
                        ${actionsHtml}
                    </div>
                `;
                item.setAttribute('data-task-id', task.id);
                item.addEventListener('dragstart', (e: DragEvent) => {
                    if (!item || item.classList.contains('editing')) {
                        e.preventDefault();
                        return;
                    }
                    item.classList.add('dragging');
                    if (e && e.dataTransfer) {
                        try { e.dataTransfer.setData('text/plain', task.id); } catch (_) {}
                        e.dataTransfer.effectAllowed = 'move';
                    }
                });
                item.addEventListener('dragend', () => {
                    if (item) {
                        item.classList.remove('dragging');
                        document.querySelectorAll('.task-item').forEach(el => el.classList.remove('drag-over'));
                    }
                });
                item.addEventListener('dragover', (e: DragEvent) => {
                    if (!item || item.classList.contains('editing')) return;
                    e.preventDefault();
                    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
                    item.classList.add('drag-over');
                });
                item.addEventListener('dragleave', () => {
                    if (item) item.classList.remove('drag-over');
                });
                item.addEventListener('drop', (e: DragEvent) => {
                    if (!item || item.classList.contains('editing')) return;
                    e.preventDefault();
                    let draggedId = '';
                    if (e.dataTransfer) {
                        try { draggedId = e.dataTransfer.getData('text/plain'); } catch (_) {}
                    }
                    if (!draggedId) {
                        const draggingEl = document.querySelector('.task-item.dragging') as HTMLElement;
                        if (draggingEl) draggedId = draggingEl.getAttribute('data-task-id') || '';
                    }
                    if (draggedId && draggedId !== task.id) reorderTasks(draggedId, task.id);
                });
            } else {
                item.className = `task-item ${task.isActive ? 'active' : ''} ${task.isCompleted ? 'completed' : ''}`;
                const textEl = item.querySelector('.task-text') as HTMLElement;
                if (textEl && textEl.innerHTML !== titleWithBadge) textEl.innerHTML = titleWithBadge;
                const statsEl = item.querySelector('.task-stats') as HTMLElement;
                if (statsEl && statsEl.textContent !== statsText) statsEl.textContent = statsText;
                const actionsEl = item.querySelector('.task-actions') as HTMLElement;
                if (actionsEl && actionsEl.innerHTML.trim() !== actionsHtml.trim()) {
                    actionsEl.innerHTML = actionsHtml;
                }
                existingMap.delete(task.id);
            }
```

- [ ] **Step 3: Chạy typecheck & unit test**

Run: `npm run typecheck; npm run test:unit`
Expected: PASS không lỗi TypeScript và toàn bộ unit test xanh.

- [ ] **Step 4: Commit Task 2**

```bash
git add src/js/modules/tasks.ts
git commit -m "fix(tasks): clear editing state on filter change, guard drag events, fix indent"
```

---

### Task 3: Sửa IME composition (`isComposing`), `aria-invalid`, và trả focus về nút Edit trong `src/js/app.ts`

**Files:**
- Modify: `src/js/app.ts:81-172`
- Modify: `src/js/app.ts:472-475`

- [ ] **Step 1: Thêm helper `focusTaskEditButton(taskId)` và cập nhật `submitTaskEdit`, `cancel-edit`, `keydown`, `input`**

Thay `submitTaskEdit` (dòng 81–96):

```ts
function focusTaskEditButton(taskId: string): void {
    const editBtn = elements.taskList.querySelector(`[data-action="edit"][data-id="${taskId}"]`) as HTMLElement | null;
    editBtn?.focus();
}

function submitTaskEdit(taskId: string): void {
    const formEl = elements.taskList.querySelector(`.task-edit-form[data-edit-id="${taskId}"]`) as HTMLElement | null;
    if (!formEl) return;

    const titleInput = formEl.querySelector('.task-edit-title-input') as HTMLInputElement | null;
    const estInput = formEl.querySelector('.task-edit-est-input') as HTMLInputElement | null;
    if (!titleInput || !estInput) return;

    const ok = updateTask(taskId, titleInput.value, estInput.value);
    if (!ok) {
        titleInput.focus();
        titleInput.classList.add('invalid');
        titleInput.setAttribute('aria-invalid', 'true');
        return;
    }
    updateActiveTaskDisplay();
    focusTaskEditButton(taskId);
}
```

Cập nhật nhánh `cancel-edit` (dòng 113–117):

```ts
    const cancelEditBtn = target.closest('[data-action="cancel-edit"]') as HTMLElement | null;
    if (cancelEditBtn) {
        const editingId = getEditingTaskId();
        cancelEditingTask();
        if (editingId) focusTaskEditButton(editingId);
        return;
    }
```

Cập nhật listener `keydown` và `input` trên `elements.taskList` (dòng 151–172):

```ts
elements.taskList.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.isComposing) return;
    const editingId = getEditingTaskId();
    if (!editingId) return;
    const target = e.target as HTMLElement;
    if (!target.closest('.task-edit-form')) return;

    if (e.key === 'Enter') {
        e.preventDefault();
        submitTaskEdit(editingId);
    } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        cancelEditingTask();
        focusTaskEditButton(editingId);
    }
});

elements.taskList.addEventListener('input', (e: Event) => {
    const target = e.target as HTMLElement;
    if (target.classList.contains('task-edit-title-input')) {
        target.classList.remove('invalid');
        target.removeAttribute('aria-invalid');
    }
});
```

Cập nhật nhánh `Escape` toàn cục (dòng 472–475):

```ts
        if (!isSettingsOpen && !isAuthOpen && !isCategoryOpen && !isArchiveOpen && getEditingTaskId()) {
            const editingId = getEditingTaskId();
            cancelEditingTask();
            if (editingId) focusTaskEditButton(editingId);
            return;
        }
```

- [ ] **Step 2: Chạy typecheck & build**

Run: `npm run typecheck; npm run build`
Expected: PASS, bundle build sạch không lỗi.

- [ ] **Step 3: Commit Task 3**

```bash
git add src/js/app.ts
git commit -m "fix(tasks): guard IME composition, set aria-invalid, and restore edit focus"
```

---

### Task 4: Bổ sung E2E tests cho inline edit trong `tests/features.spec.js`

**Files:**
- Modify: `tests/features.spec.js:384-395`

- [ ] **Step 1: Thêm test suite inline edit vào cuối `tests/features.spec.js` (trước dấu `});` ở dòng 393)**

```js
    test('supports inline editing, validation, cancel/escape, focus restore, and persistence', async ({ page }) => {
        await page.locator('#task-input').fill('Write docs');
        await page.locator('#est-pomodoros').fill('2');
        await page.locator('#task-input').press('Enter');

        const firstTask = page.locator('.task-item').first();
        await expect(firstTask).toContainText('Write docs');
        await expect(firstTask).toContainText('0 / 2 pomodoros');

        // Enter edit mode and verify focus + initial values
        await firstTask.locator('[data-action="edit"]').click();
        const titleInput = firstTask.locator('.task-edit-title-input');
        const estInput = firstTask.locator('.task-edit-est-input');
        await expect(titleInput).toBeFocused();
        await expect(titleInput).toHaveValue('Write docs');
        await expect(estInput).toHaveValue('2');

        // Validation: empty title sets invalid class and aria-invalid
        await titleInput.fill('   ');
        await firstTask.locator('[data-action="save-edit"]').click();
        await expect(titleInput).toHaveClass(/invalid/);
        await expect(titleInput).toHaveAttribute('aria-invalid', 'true');

        // Typing clears invalid state
        await titleInput.fill('Write full docs');
        await expect(titleInput).not.toHaveClass(/invalid/);
        await expect(titleInput).not.toHaveAttribute('aria-invalid', 'true');

        // IME composing Enter does not submit early
        await estInput.fill('4');
        await titleInput.evaluate(el => {
            el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, isComposing: true }));
        });
        await expect(firstTask.locator('.task-edit-form')).toBeVisible();

        // Normal Enter saves and restores focus to edit button
        await titleInput.press('Enter');
        await expect(firstTask).toContainText('Write full docs');
        await expect(firstTask).toContainText('0 / 4 pomodoros');
        await expect(firstTask.locator('[data-action="edit"]')).toBeFocused();

        // Escape cancels edit without mutating task and restores focus
        await firstTask.locator('[data-action="edit"]').click();
        await firstTask.locator('.task-edit-title-input').fill('Should cancel');
        await firstTask.locator('.task-edit-title-input').press('Escape');
        await expect(firstTask).toContainText('Write full docs');
        await expect(firstTask.locator('[data-action="edit"]')).toBeFocused();

        // Persistence across reload
        await page.reload({ waitUntil: 'domcontentloaded' });
        const reloadedTask = page.locator('.task-item').first();
        await expect(reloadedTask).toContainText('Write full docs');
        await expect(reloadedTask).toContainText('0 / 4 pomodoros');
    });
```

- [ ] **Step 2: Chạy lint & toàn bộ test suite**

Run: `npm run lint; npm run typecheck; npm run test:unit; npm run build; npm test`
Expected: Tất cả lệnh đều PASS (không lỗi ESLint, TS, Vitest, Vite build, Playwright).

- [ ] **Step 3: Commit Task 4**

```bash
git add tests/features.spec.js
git commit -m "test(tasks): add e2e coverage for inline edit, validation, IME, and focus"
```

---

### Task 5: Cập nhật ghi chú plan cũ & PR #20 description

**Files:**
- Modify: `docs/superpowers/plans/2026-12-19-inline-edit-task.md:1-10`
- Update: GitHub PR #20 description (`https://github.com/jet2511/pomodoro/pull/20`)

- [ ] **Step 1: Thêm note đồng bộ ở đầu `docs/superpowers/plans/2026-12-19-inline-edit-task.md`**

Thêm ngay dưới dòng header `**Tech Stack:** ...`:

```markdown
> **Cập nhật sau triển khai:** Form inline edit thực tế dùng layout ngang 1 dòng (`flex-direction: row`) với `--clr-accent` / nền trắng để đồng bộ theme thay vì layout dọc 2 dòng (`#4F46E5`) nêu trong bản nháp này.
```

- [ ] **Step 2: Commit tài liệu**

```bash
git add docs/superpowers/plans/2026-12-19-inline-edit-task.md
git commit -m "docs(plan): note horizontal inline edit layout update"
```

- [ ] **Step 3: Cập nhật PR #20 description (sau khi push branch)**

Cập nhật PR body trên GitHub với nội dung đầy đủ:
- Tóm tắt tính năng **Inline Edit Task** (`updateTask`, `startEditingTask`, `cancelEditingTask`, keyboard `Enter`/`Escape`, `isComposing` guard, `aria-invalid`, trả focus về nút Edit, chặn drag/drop khi đang edit, clear `editingTaskId` khi đổi filter).
- Liệt kê rõ các thay đổi đi kèm trong PR (`icons.ts` + `lucide-subpaths.d.ts`, `pip.ts` active task pill, theme/modal CSS) — kèm lưu ý nếu cần tách PR ở các lần sau.
- Kết quả verify: `npm run lint`, `npm run typecheck`, `npm run test:unit`, `npm run build`, `npm test`.

---

## Self-Review Checklist
- **Coverage đủ các issue từ review PR #20:**
  - `e.isComposing` guard khi nhấn `Enter` → Task 3
  - E2E test (`tests/features.spec.js`) → Task 4
  - `dragstart` / `dragover` / `drop` guard khi item đang edit → Task 2
  - `updateTask()` số thực & `Infinity`/`NaN` → Task 1
  - Clear `editingTaskId` khi đổi category filter → Task 2
  - `aria-invalid` + trả focus về nút Edit → Task 3
  - Thụt lề nhánh `if (!item)` trong `tasks.ts` → Task 2
  - Lệch tài liệu plan & PR description trống / chưa liệt kê phạm vi → Task 5
- **Ghi chú về `icons.ts` / `lucide-subpaths.d.ts` và tách PR:** Không tự động revert code đang hoạt động hoặc force-split branch của người dùng; chỉ ghi rõ phạm vi trong PR description (Task 5). Nếu người dùng muốn tách PR hoặc revert `icons.ts`, sẽ thực hiện thành bước riêng khi được xác nhận.
- **Không có placeholder/TODO:** Tất cả code block và command đều đầy đủ, đúng path và convention của repo.
