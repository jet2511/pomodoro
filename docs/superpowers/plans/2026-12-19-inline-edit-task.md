# Inline Edit Task Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cho phép người dùng chỉnh sửa `title` và `estPomodoros` của task ngay trên danh sách task (inline edit) mà không làm mất tiến độ `actualPomodoros`, tương thích hoàn toàn với đồng bộ Firebase LWW (`updatedAt`) và hỗ trợ dark/light theme.

**Architecture:**
- Thêm hàm domain `updateTask(id, title, estPomodoros)` trong `src/js/modules/tasks.ts` (giữ nguyên validation như `addTask`, cập nhật `updatedAt`, gọi `saveTasks()`, `renderTasks()`, `notifyStateChange()`).
- Quản lý trạng thái chỉnh sửa bằng biến module-local `editingTaskId: string | null` trong `src/js/modules/tasks.ts` (không lưu vào `localStorage` hay sync lên Firestore). Khi `editingTaskId === task.id`, `renderTasks()` render form inline edit thay vì view thường, tắt `draggable` trên item đó, và giữ nguyên DOM form nếu người dùng đang gõ (tránh timer tick hoặc cloud snapshot ghi đè).
- Nối sự kiện click (`edit`, `save-edit`, `cancel-edit`) và phím (`Enter` lưu, `Escape` huỷ) trong `src/js/app.ts`, đồng thời gọi `updateActiveTaskDisplay()` sau khi lưu để đồng bộ tiêu đề trên PiP/header nếu task đang active.

**Tech Stack:** TypeScript, Vanilla DOM, CSS Modules (custom properties + `data-theme="light"`), Vitest (unit test), Playwright (E2E test).

> **Cập nhật sau triển khai:** Form inline edit thực tế dùng layout ngang 1 dòng (`flex-direction: row`) với `--clr-accent` / nền trắng để đồng bộ theme thay vì layout dọc 2 dòng (`#4F46E5`) nêu trong bản nháp này.

---

## File Structure

| File | Responsibility |
|------|----------------|
| `src/js/modules/tasks.ts` | Thêm `updateTask()`, `startEditingTask()`, `cancelEditingTask()`, `getEditingTaskId()`; cập nhật `archiveTask()` / `deletePermanently()` để clear `editingTaskId` nếu trùng; cập nhật `renderTasks()` để render nút Edit + form inline edit và bảo vệ input đang gõ. |
| `src/js/app.ts` | Đăng ký delegation cho `edit`, `save-edit`, `cancel-edit` trên `elements.taskList`; bắt phím `Enter`/`Escape` trong inline edit; xử lý `Escape` toàn cục khi đang edit task; gọi `updateActiveTaskDisplay()` sau khi lưu. |
| `src/css/modules/tasks.css` | Styling cho `.action-btn.edit-btn:hover`, `.task-item.editing`, `.task-edit-form`, `.task-edit-title-input`, `.task-edit-est-input`, `.task-edit-actions`, dark/light theme và responsive mobile (`max-width: 480px`). |
| `tests/unit/tasks.test.ts` | Unit test cho `updateTask()` (đổi title & estPomodoros, giữ `actualPomodoros`, trim & max 200 ký tự, clamp `estPomodoros` 1–100, bỏ qua title rỗng, cập nhật `updatedAt`, bỏ qua task đã xoá). |
| `tests/features.spec.js` | E2E test luồng inline edit: bấm Edit → sửa title + est → Enter/Save → kiểm tra UI & reload `localStorage`; bấm Cancel/Esc → không đổi dữ liệu. |

> **Lưu ý GitNexus (theo `AGENTS.md`):** Trước khi sửa `renderTasks`, `archiveTask`, `deletePermanently` trong `src/js/modules/tasks.ts`, chạy `gitnexus_impact` cho từng symbol. Trước khi commit, chạy `gitnexus_detect_changes()`.

---

### Task 1: Thêm `updateTask()` vào domain layer (TDD)

**Files:**
- Modify: `src/js/modules/tasks.ts` (thêm sau `updateTaskCategory`, quanh dòng 267)
- Test: `tests/unit/tasks.test.ts`

- [ ] **Step 1: Viết unit test fail trước trong `tests/unit/tasks.test.ts`**

Cập nhật import ở đầu file và thêm các test case cho `updateTask`:

```ts
import { addTask, archiveTask, restoreTask, deletePermanently, updateTask } from '../../src/js/modules/tasks';
```

Thêm vào bên trong `describe('tasks & utils', () => { ... })`:

```ts
    it('updates task title and estPomodoros while preserving actualPomodoros', () => {
        addTask('Draft spec', 2);
        const task = state.tasks[0];
        task.actualPomodoros = 1;
        task.updatedAt = 1000;

        const updated = updateTask(task.id, '  Finalize spec  ', 5);
        expect(updated).toBe(true);
        expect(task.title).toBe('Finalize spec');
        expect(task.estPomodoros).toBe(5);
        expect(task.actualPomodoros).toBe(1);
        expect(task.updatedAt).toBeGreaterThan(1000);
    });

    it('rejects empty title and clamps estPomodoros between 1 and 100', () => {
        addTask('Original', 3);
        const task = state.tasks[0];

        expect(updateTask(task.id, '   ', 4)).toBe(false);
        expect(task.title).toBe('Original');
        expect(task.estPomodoros).toBe(3);

        expect(updateTask(task.id, 'A'.repeat(250), 0)).toBe(true);
        expect(task.title.length).toBe(200);
        expect(task.estPomodoros).toBe(1);

        expect(updateTask(task.id, 'Capped', 999)).toBe(true);
        expect(task.estPomodoros).toBe(100);
    });

    it('ignores deleted tasks when updating', () => {
        addTask('Temp', 2);
        const task = state.tasks[0];
        deletePermanently(task.id);

        expect(updateTask(task.id, 'Should fail', 5)).toBe(false);
        expect(task.title).toBe('Temp');
    });
```

- [ ] **Step 2: Chạy test để xác nhận fail**

Run: `npm run test:unit`
Expected: FAIL — `updateTask is not a function` / export không tồn tại.

- [ ] **Step 3: Implement `updateTask()` tối giản trong `src/js/modules/tasks.ts`**

Thêm sau `updateTaskCategory`:

```ts
export function updateTask(taskId: string, title: string, estPomodoros: string | number): boolean {
    const task = state.tasks.find(t => t.id === taskId && !t.deletedAt);
    if (!task) return false;

    const trimmedTitle = title.trim().substring(0, 200);
    if (!trimmedTitle) return false;

    const parsedEst = typeof estPomodoros === 'string' ? parseInt(estPomodoros, 10) : estPomodoros;
    const clampedEst = Math.min(100, Math.max(1, Number.isNaN(parsedEst) ? task.estPomodoros : parsedEst));

    const hasChanged = task.title !== trimmedTitle || task.estPomodoros !== clampedEst;
    if (!hasChanged) return true;

    task.title = trimmedTitle;
    task.estPomodoros = clampedEst;
    task.updatedAt = Date.now();
    saveTasks();
    renderTasks();
    notifyStateChange();
    return true;
}
```

- [ ] **Step 4: Chạy lại unit test để xác nhận pass**

Run: `npm run test:unit`
Expected: PASS toàn bộ test trong `tests/unit/`.

- [ ] **Step 5: Commit Task 1**

```bash
git add src/js/modules/tasks.ts tests/unit/tasks.test.ts
git commit -m "feat(tasks): add updateTask domain function with validation"
```

---

### Task 2: Quản lý inline edit state và render form trong `src/js/modules/tasks.ts`

**Files:**
- Modify: `src/js/modules/tasks.ts`

- [ ] **Step 1: Chạy GitNexus impact analysis trước khi sửa**

Run MCP tool `gitnexus` → `impact` cho `renderTasks`, `archiveTask`, `deletePermanently` (direction: `upstream`) và kiểm tra blast radius.

- [ ] **Step 2: Thêm `editingTaskId` và helper `startEditingTask`, `cancelEditingTask`, `getEditingTaskId`**

Ngay dưới dòng `const TOMBSTONE_TTL_MS = ...`:

```ts
let editingTaskId: string | null = null;

export function getEditingTaskId(): string | null {
    return editingTaskId;
}

export function startEditingTask(id: string): void {
    const task = state.tasks.find(t => t.id === id && !t.isArchived && !t.deletedAt);
    if (!task) return;
    editingTaskId = id;
    renderTasks();

    const titleInput = elements.taskList.querySelector('.task-edit-title-input') as HTMLInputElement | null;
    if (titleInput) {
        titleInput.focus();
        titleInput.select();
    }
}

export function cancelEditingTask(): void {
    if (!editingTaskId) return;
    editingTaskId = null;
    renderTasks();
}
```

Trong `archiveTask(id)` và `deletePermanently(id)`, thêm:

```ts
if (editingTaskId === id) {
    editingTaskId = null;
}
```

Trong `updateTask(taskId, ...)`, nếu `editingTaskId === taskId`, set `editingTaskId = null;` trước khi gọi `renderTasks()` (cả khi `!hasChanged` để đóng form khi bấm Save không đổi giá trị).

- [ ] **Step 3: Cập nhật `renderTasks()` để render nút Edit và form inline edit**

Trong `renderTasks()`, thay đổi 3 điểm sau:

1. Khi tạo `existingMap`, nhận diện item bằng `data-task-id` trước (vì item đang edit không có `[data-action="toggle"]`):

```ts
    const existingMap = new Map<string, Element>();
    existingElements.forEach(el => {
        const taskId = el.getAttribute('data-task-id');
        if (taskId) {
            existingMap.set(taskId, el);
        } else {
            el.remove();
        }
    });
```

2. Thêm nút Edit bên cạnh nút Archive trong `actionsHtml`:

```ts
        const actionsHtml = `
            <button type="button" class="action-btn edit-btn" data-action="edit" data-id="${task.id}" title="Edit task" aria-label="Edit Task">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
            </button>
            <button type="button" class="action-btn archive-btn" data-action="archive" data-id="${task.id}" title="Archive task" aria-label="Archive Task">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><polyline points="21 8 21 21 3 21 3 8"/><rect x="1" y="3" width="22" height="5"/><line x1="10" y1="12" x2="14" y2="12"/></svg>
            </button>
        `;
```

3. Xử lý nhánh `if (editingTaskId === task.id)` trong vòng lặp `filteredTasks.forEach(task => { ... })`:
   - Nếu `item` đã ở trạng thái `editing` (`item.classList.contains('editing')`) thì **giữ nguyên DOM** (không ghi đè giá trị user đang gõ khi timer tick hoặc cloud sync về).
   - Nếu chưa ở trạng thái `editing`, render nội dung form inline edit và tắt `draggable`:

```ts
        const isEditing = editingTaskId === task.id;
        if (isEditing) {
            if (!item) {
                item = document.createElement('div');
                item.setAttribute('data-task-id', task.id);
            }
            if (!item.classList.contains('editing')) {
                item.className = `task-item editing ${task.isActive ? 'active' : ''} ${task.isCompleted ? 'completed' : ''}`;
                item.setAttribute('draggable', 'false');
                item.innerHTML = `
                    <div class="task-edit-form" data-edit-id="${task.id}">
                        <input
                            type="text"
                            class="task-edit-title-input"
                            value="${sanitizedTitle}"
                            maxlength="200"
                            aria-label="Edit task title"
                            placeholder="Task title..."
                        />
                        <div class="task-edit-bottom">
                            <label class="task-edit-est-label">
                                <span>Est</span>
                                <input
                                    type="number"
                                    class="task-edit-est-input"
                                    value="${task.estPomodoros}"
                                    min="1"
                                    max="100"
                                    aria-label="Edit estimated pomodoros"
                                />
                            </label>
                            <div class="task-edit-actions">
                                <button type="button" class="task-edit-btn cancel" data-action="cancel-edit" data-id="${task.id}">Cancel</button>
                                <button type="button" class="task-edit-btn save" data-action="save-edit" data-id="${task.id}">Save</button>
                            </div>
                        </div>
                    </div>
                `;
            } else {
                existingMap.delete(task.id);
            }
        } else {
            // Nếu item vừa thoát chế độ edit, reset lại về markup view thường
            if (item && item.classList.contains('editing')) {
                item.remove();
                item = undefined;
            }
            // ... giữ nguyên logic render view thường hiện tại ...
        }
```

> **Lưu ý:** Trong nhánh `else`, nếu `item` vừa thoát chế độ `editing`, ta remove và đặt `item = undefined` để tạo lại đầy đủ drag listeners và markup view thường sạch sẽ.

- [ ] **Step 4: Chạy typecheck & unit test**

Run: `npm run typecheck; npm run test:unit`
Expected: Không có lỗi TypeScript và unit test PASS.

- [ ] **Step 5: Commit Task 2**

```bash
git add src/js/modules/tasks.ts
git commit -m "feat(tasks): render inline edit form and guard active editing DOM"
```

---

### Task 3: Nối sự kiện Edit / Save / Cancel & Keyboard trong `src/js/app.ts`

**Files:**
- Modify: `src/js/app.ts`

- [ ] **Step 1: Import các hàm mới từ `./modules/tasks`**

Cập nhật dòng import ở đầu `src/js/app.ts`:

```ts
import { loadTasks, addTask, updateTask, startEditingTask, cancelEditingTask, getEditingTaskId, toggleTaskComplete, setActiveTask, archiveTask, restoreTask, deletePermanently, emptyArchivedTasks, renderArchiveModal, updateTaskPomodoros, updateTaskCategory, taskEvents, getFirstIncompleteTask } from './modules/tasks';
```

- [ ] **Step 2: Thêm helper `submitTaskEdit(taskId: string)`**

```ts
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
        return;
    }
    updateActiveTaskDisplay();
}
```

- [ ] **Step 3: Mở rộng click delegation trên `elements.taskList`**

Đặt các nhánh `edit`, `save-edit`, `cancel-edit` lên **trước** `contentBtn` (`activate`):

```ts
    const editBtn = target.closest('[data-action="edit"]') as HTMLElement | null;
    if (editBtn && editBtn.dataset.id) {
        closeCategoryPicker();
        startEditingTask(editBtn.dataset.id);
        return;
    }

    const saveEditBtn = target.closest('[data-action="save-edit"]') as HTMLElement | null;
    if (saveEditBtn && saveEditBtn.dataset.id) {
        submitTaskEdit(saveEditBtn.dataset.id);
        return;
    }

    const cancelEditBtn = target.closest('[data-action="cancel-edit"]') as HTMLElement | null;
    if (cancelEditBtn) {
        cancelEditingTask();
        return;
    }

    // Bỏ qua activate nếu click bên trong form inline edit
    if (target.closest('.task-edit-form')) {
        return;
    }
```

- [ ] **Step 4: Thêm keydown handler cho `elements.taskList` (`Enter` lưu, `Escape` huỷ) và xoá class `invalid` khi gõ**

```ts
elements.taskList.addEventListener('keydown', (e: KeyboardEvent) => {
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
    }
});

elements.taskList.addEventListener('input', (e: Event) => {
    const target = e.target as HTMLElement;
    if (target.classList.contains('task-edit-title-input')) {
        target.classList.remove('invalid');
    }
});
```

Trong global `keydown` handler (quanh dòng 403), nếu `getEditingTaskId()` đang khác `null` và không có modal nào mở, cho `Escape` huỷ edit:

```ts
        if (getEditingTaskId()) {
            cancelEditingTask();
            return;
        }
```

- [ ] **Step 5: Chạy typecheck & build**

Run: `npm run typecheck; npm run build`
Expected: PASS, bundle build sạch không lỗi.

- [ ] **Step 6: Commit Task 3**

```bash
git add src/js/app.ts
git commit -m "feat(tasks): wire inline edit clicks and keyboard shortcuts"
```

---

### Task 4: Styling cho nút Edit và Inline Edit Form trong `src/css/modules/tasks.css`

**Files:**
- Modify: `src/css/modules/tasks.css` (ngay sau `.action-btn.archive-btn:hover` quanh dòng 327)

- [ ] **Step 1: Thêm CSS hỗ trợ dark & light theme**

```css
.action-btn.edit-btn:hover {
    color: #fbbf24;
}

.task-item.editing {
    transform: none;
    cursor: default;
    background: rgba(0, 0, 0, 0.2);
    border-color: rgba(255, 255, 255, 0.35);
}

:root[data-theme="light"] .task-item.editing {
    background: rgba(255, 255, 255, 0.75);
    border-color: rgba(0, 0, 0, 0.2);
}

.task-edit-form {
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
}

.task-edit-title-input,
.task-edit-est-input {
    background: rgba(0, 0, 0, 0.18);
    border: 1px solid rgba(255, 255, 255, 0.22);
    border-radius: 8px;
    color: var(--clr-text);
    font-family: inherit;
    font-size: 0.95rem;
    padding: 0.5rem 0.75rem;
    transition: var(--transition-smooth);
}

.task-edit-title-input {
    width: 100%;
}

.task-edit-title-input:focus,
.task-edit-est-input:focus {
    outline: none;
    border-color: rgba(255, 255, 255, 0.6);
    background: rgba(0, 0, 0, 0.28);
}

.task-edit-title-input.invalid {
    border-color: #ef4444;
    box-shadow: 0 0 0 2px rgba(239, 68, 68, 0.25);
}

:root[data-theme="light"] .task-edit-title-input,
:root[data-theme="light"] .task-edit-est-input {
    background: #ffffff;
    border-color: rgba(0, 0, 0, 0.18);
    color: #111827;
}

:root[data-theme="light"] .task-edit-title-input:focus,
:root[data-theme="light"] .task-edit-est-input:focus {
    border-color: rgba(0, 0, 0, 0.45);
    background: #ffffff;
}

.task-edit-bottom {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
}

.task-edit-est-label {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    font-size: 0.85rem;
    color: var(--clr-text-muted);
}

.task-edit-est-input {
    width: 68px;
    text-align: center;
    padding: 0.35rem 0.5rem;
}

.task-edit-actions {
    display: flex;
    align-items: center;
    gap: 0.5rem;
}

.task-edit-btn {
    padding: 0.4rem 0.85rem;
    border-radius: 8px;
    font-family: inherit;
    font-size: 0.85rem;
    font-weight: 600;
    cursor: pointer;
    transition: var(--transition-smooth);
    border: 1px solid var(--glass-border);
}

.task-edit-btn.cancel {
    background: rgba(255, 255, 255, 0.08);
    color: var(--clr-text);
}

.task-edit-btn.cancel:hover {
    background: rgba(255, 255, 255, 0.18);
}

:root[data-theme="light"] .task-edit-btn.cancel {
    background: rgba(0, 0, 0, 0.05);
    border-color: rgba(0, 0, 0, 0.15);
    color: #374151;
}

.task-edit-btn.save {
    background: #4F46E5;
    border-color: #4F46E5;
    color: #ffffff;
}

.task-edit-btn.save:hover {
    filter: brightness(1.1);
}
```

- [ ] **Step 2: Chạy build để kiểm tra CSS không lỗi**

Run: `npm run build`
Expected: Build thành công.

- [ ] **Step 3: Commit Task 4**

```bash
git add src/css/modules/tasks.css
git commit -m "style(tasks): add inline edit form styles for dark and light themes"
```

---

### Task 5: E2E Test & Kiểm tra tổng thể

**Files:**
- Modify: `tests/features.spec.js`

- [ ] **Step 1: Thêm E2E test cho inline edit task**

Thêm test case kiểm tra:
1. Tạo task `"Write docs"` với `est = 2`.
2. Bấm `[data-action="edit"]` → input `.task-edit-title-input` xuất hiện và có giá trị `"Write docs"`.
3. Sửa title thành `"Write full docs"`, `est = 4`, bấm `Enter` → dòng task hiển thị `"Write full docs"` và `"0 / 4 pomodoros"`.
4. Bấm Edit lần nữa, sửa thành `"Should cancel"`, bấm `Escape` → vẫn giữ `"Write full docs"`.
5. Reload trang → `"Write full docs"` và `"0 / 4 pomodoros"` vẫn được lưu trong `localStorage`.

- [ ] **Step 2: Chạy toàn bộ test suite & lint**

Run: `npm run typecheck; npm run test:unit; npm run lint; npm run build; npm test`
Expected: Tất cả đều PASS.

- [ ] **Step 3: Chạy GitNexus `detect_changes()` trước commit cuối**

Verify chỉ ảnh hưởng đúng các symbol thuộc `tasks.ts`, `app.ts`, `tasks.css` và tests.

- [ ] **Step 4: Commit Task 5**

```bash
git add tests/features.spec.js
git commit -m "test(tasks): add e2e coverage for inline task editing"
```

---

## Self-Review Checklist
- Không đổi schema `Task` trong `src/js/types/index.ts`, tương thích trực tiếp với Firebase sync LWW (`updatedAt`).
- Đầy đủ keyboard UX (`Enter` lưu, `Escape` huỷ, không xung đột global shortcuts nhờ `isUserTyping()`).
- Bảo vệ DOM đang edit khi timer tick hoặc cloud snapshot về.
- Không có TODO/placeholder code trong các bước.
- Bao gồm đủ unit test, typecheck, build, và E2E test.
