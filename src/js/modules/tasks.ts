import { state, notifyStateChange } from './state';
import { elements } from './elements';
import { Task } from '../types/index';
import { getCategoryById, categoryEvents } from './categories';
import { escapeHtml, sanitizeHexColor } from './utils';

const TOMBSTONE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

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

export const taskEvents = {
    onTaskActivated: () => { }
};

categoryEvents.onCategoryChanged = () => {
    renderTasks();
};

export function getFirstIncompleteTask(): Task | null {
    return state.tasks.find(t => !t.isCompleted && !t.isArchived && !t.deletedAt) || null;
}

export function loadTasks(): void {
    const saved = localStorage.getItem('pomodoro_tasks');
    if (saved) {
        try {
            state.tasks = JSON.parse(saved);
        } catch (e) {
            state.tasks = [];
        }
        const active = state.tasks.find(t => t.isActive && !t.isArchived && !t.deletedAt);
        if (active) state.activeTaskId = active.id;
        else state.activeTaskId = null;
        renderTasks();
    }
    updateArchiveBadgeCount();
}

export function saveTasks(): void {
    const cutoff = Date.now() - TOMBSTONE_TTL_MS;
    state.tasks = state.tasks.filter(t => !t.deletedAt || t.deletedAt > cutoff);
    localStorage.setItem('pomodoro_tasks', JSON.stringify(state.tasks));
}

export function addTask(title: string, estPomodoros: string | number, categoryId?: string): void {
    title = title.substring(0, 200);
    const isFirstTask = !state.tasks.some(t => !t.isArchived && !t.isCompleted && !t.deletedAt);
    const taskId = (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') ? crypto.randomUUID() : 'task_' + Date.now() + '_' + Math.random().toString(36).substring(2, 9);
    const est = typeof estPomodoros === 'string' ? parseInt(estPomodoros) : estPomodoros;
    
    // If not explicitly provided, use current filter if specific, else General
    let selectedCategory = categoryId;
    if (!selectedCategory) {
        if (state.selectedCategoryFilter && state.selectedCategoryFilter !== 'all') {
            selectedCategory = state.selectedCategoryFilter;
        } else if (elements.taskCategorySelect && elements.taskCategorySelect.value) {
            selectedCategory = elements.taskCategorySelect.value;
        } else {
            selectedCategory = 'cat_general';
        }
    }

    const now = Date.now();
    const newTask: Task = {
        id: taskId,
        title,
        estPomodoros: Math.min(100, Math.max(1, est || 1)),
        actualPomodoros: 0,
        isCompleted: false,
        isActive: isFirstTask,
        categoryId: selectedCategory,
        updatedAt: now
    };
    if (isFirstTask) state.activeTaskId = newTask.id;
    state.tasks.push(newTask);
    saveTasks();
    renderTasks();
    notifyStateChange();
}

export function toggleTaskComplete(id: string): void {
    const task = state.tasks.find(t => t.id === id && !t.deletedAt);
    if (task) {
        task.isCompleted = !task.isCompleted;
        task.updatedAt = Date.now();
        if (task.isCompleted && task.isActive) {
            task.isActive = false;
            state.activeTaskId = null;
        }
        saveTasks();
        renderTasks();
        notifyStateChange();
    }
}

export function setActiveTask(id: string): void {
    const task = state.tasks.find(t => t.id === id && !t.deletedAt);
    if (task && !task.isCompleted) {
        const now = Date.now();
        state.tasks.forEach(t => {
            if (t.isActive) {
                t.isActive = false;
                t.updatedAt = now;
            }
        });
        task.isActive = true;
        task.updatedAt = now;
        state.activeTaskId = id;
        saveTasks();
        renderTasks();
        notifyStateChange();

        taskEvents.onTaskActivated();
    }
}

export function archiveTask(id: string): void {
    const task = state.tasks.find(t => t.id === id && !t.deletedAt);
    if (task) {
        const now = Date.now();
        task.isArchived = true;
        task.archivedAt = now;
        task.isActive = false;
        task.updatedAt = now;
        if (state.activeTaskId === id) {
            state.activeTaskId = null;
        }
        if (editingTaskId === id) {
            editingTaskId = null;
        }
        saveTasks();
        renderTasks();
        renderArchiveModal(elements.archiveSearchInput ? elements.archiveSearchInput.value : '');
        notifyStateChange();
    }
}

export function restoreTask(id: string): void {
    const task = state.tasks.find(t => t.id === id && !t.deletedAt);
    if (task) {
        task.isArchived = false;
        task.isActive = false;
        task.updatedAt = Date.now();
        saveTasks();
        renderTasks();
        renderArchiveModal(elements.archiveSearchInput ? elements.archiveSearchInput.value : '');
        notifyStateChange();
    }
}

export function deletePermanently(id: string): void {
    const task = state.tasks.find(t => t.id === id);
    if (task) {
        const now = Date.now();
        task.deletedAt = now;
        task.updatedAt = now;
        task.isActive = false;
    }
    if (state.activeTaskId === id) {
        state.activeTaskId = null;
    }
    if (editingTaskId === id) {
        editingTaskId = null;
    }
    saveTasks();
    renderTasks();
    renderArchiveModal(elements.archiveSearchInput ? elements.archiveSearchInput.value : '');
    notifyStateChange();
}

export function emptyArchivedTasks(): void {
    const now = Date.now();
    state.tasks.forEach(t => {
        if (t.isArchived && !t.deletedAt) {
            t.deletedAt = now;
            t.updatedAt = now;
            t.isActive = false;
        }
    });
    saveTasks();
    renderTasks();
    renderArchiveModal();
    notifyStateChange();
}

export function updateArchiveBadgeCount(): void {
    const count = state.tasks ? state.tasks.filter(t => t.isArchived && !t.deletedAt).length : 0;
    if (elements.archiveCountBadge) {
        elements.archiveCountBadge.textContent = count.toString();
        if (count > 0) {
            elements.archiveCountBadge.classList.add('has-items');
        } else {
            elements.archiveCountBadge.classList.remove('has-items');
        }
    }
    if (elements.archiveModalCount) {
        elements.archiveModalCount.textContent = `${count} ${count === 1 ? 'task' : 'tasks'}`;
    }
}

export function renderArchiveModal(searchQuery: string = ''): void {
    updateArchiveBadgeCount();
    if (!elements.archiveTaskList) return;

    const archivedTasks = (state.tasks || []).filter(t => t.isArchived && !t.deletedAt);
    const query = searchQuery.trim().toLowerCase();
    const filtered = query
        ? archivedTasks.filter(t => t.title.toLowerCase().includes(query))
        : archivedTasks;

    if (filtered.length === 0) {
        const emptyMsg = query
            ? 'No matching archived tasks found.'
            : 'No archived tasks yet.';
        elements.archiveTaskList.innerHTML = `
            <div class="archive-empty-state">
                <svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.5">
                    <polyline points="21 8 21 21 3 21 3 8"></polyline>
                    <rect x="1" y="3" width="22" height="5"></rect>
                    <line x1="10" y1="12" x2="14" y2="12"></line>
                </svg>
                <p>${emptyMsg}</p>
            </div>
        `;
        return;
    }

    elements.archiveTaskList.innerHTML = '';
    filtered.forEach(task => {
        const item = document.createElement('div');
        item.className = `archive-task-item ${task.isCompleted ? 'completed' : ''}`;
        item.setAttribute('data-task-id', task.id);

        const sanitizedTitle = escapeHtml(task.title);
        const cat = getCategoryById(task.categoryId);
        const safeCatName = escapeHtml(cat.name);
        const safeColor = sanitizeHexColor(cat.color);

        item.innerHTML = `
            <div class="archive-task-check">
                <svg viewBox="0 0 448 512" width="12" height="12" fill="currentColor"><path d="M438.6 105.4c12.5 12.5 12.5 32.8 0 45.3l-256 256c-12.5 12.5-32.8 12.5-45.3 0l-128-128c-12.5-12.5-12.5-32.8 0-45.3s32.8-12.5 45.3 0L160 338.7 393.4 105.4c12.5-12.5 32.8-12.5 45.3 0z"/></svg>
            </div>
            <div class="archive-task-info">
                <div class="archive-task-title">
                    <span class="task-title-text">${sanitizedTitle}</span>
                    <span class="task-category-badge-static">
                        <span class="category-dot" style="background-color: ${safeColor}"></span>
                        <span>${safeCatName}</span>
                    </span>
                </div>
                <div class="archive-task-stats">${task.actualPomodoros} / ${task.estPomodoros} ${task.actualPomodoros === 1 && task.estPomodoros === 1 ? 'pomodoro' : 'pomodoros'}</div>
            </div>
            <div class="archive-task-actions">
                <button class="action-btn restore-btn" data-action="restore" data-id="${task.id}" title="Restore to task list" aria-label="Restore task">
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>
                </button>
                <button class="action-btn delete-btn delete-permanent-btn" data-action="delete-permanent" data-id="${task.id}" title="Delete permanently" aria-label="Delete permanently">
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
                </button>
            </div>
        `;
        elements.archiveTaskList.appendChild(item);
    });
}

export function updateTaskCategory(taskId: string, categoryId: string): void {
    const task = state.tasks.find(t => t.id === taskId && !t.deletedAt);
    if (task && task.categoryId !== categoryId) {
        task.categoryId = categoryId;
        task.updatedAt = Date.now();
        saveTasks();
        renderTasks();
        notifyStateChange();
    }
}

export function updateTask(taskId: string, title: string, estPomodoros: string | number): boolean {
    const task = state.tasks.find(t => t.id === taskId && !t.deletedAt);
    if (!task) return false;

    const trimmedTitle = title.trim().substring(0, 200);
    if (!trimmedTitle) return false;

    const parsedEst = typeof estPomodoros === 'string' ? parseInt(estPomodoros, 10) : Math.trunc(estPomodoros);
    const clampedEst = Math.min(100, Math.max(1, Number.isFinite(parsedEst) ? parsedEst : task.estPomodoros));

    const hasChanged = task.title !== trimmedTitle || task.estPomodoros !== clampedEst;
    if (!hasChanged) {
        if (editingTaskId === taskId) {
            editingTaskId = null;
            renderTasks();
        }
        return true;
    }

    task.title = trimmedTitle;
    task.estPomodoros = clampedEst;
    task.updatedAt = Date.now();
    if (editingTaskId === taskId) {
        editingTaskId = null;
    }
    saveTasks();
    renderTasks();
    notifyStateChange();
    return true;
}

export function updateTaskPomodoros(): void {
    if (!state.activeTaskId) return;

    const task = state.tasks.find(t => t.id === state.activeTaskId && !t.deletedAt);
    if (task) {
        task.actualPomodoros++;
        task.updatedAt = Date.now();
        saveTasks();
        renderTasks();
        notifyStateChange();
    }
}

export function renderTasks(): void {
    if (elements.form) {
        elements.form.style.display = 'flex';
    }

    const activeTasks = state.tasks.filter(t => !t.isArchived && !t.deletedAt);
    const filteredTasks = state.selectedCategoryFilter === 'all'
        ? activeTasks
        : activeTasks.filter(t => (t.categoryId || 'cat_general') === state.selectedCategoryFilter);
    if (editingTaskId && !filteredTasks.some(t => t.id === editingTaskId)) {
        editingTaskId = null;
    }

    updateArchiveBadgeCount();

    if (filteredTasks.length === 0) {
        const msg = activeTasks.length === 0 ? 'No tasks yet. Add one above!' : 'No tasks in this category.';
        elements.taskList.innerHTML = `<div style="text-align: center; color: var(--clr-text-muted); font-size: 0.9rem; padding: 1.5rem 0;">${msg}</div>`;
        return;
    }

    const emptyMsg = elements.taskList.querySelector('div[style]');
    if (emptyMsg) emptyMsg.remove();

    const existingElements = Array.from(elements.taskList.children);
    const existingMap = new Map<string, Element>();
    existingElements.forEach(el => {
        const taskId = el.getAttribute('data-task-id');
        if (taskId) {
            existingMap.set(taskId, el);
        } else {
            el.remove();
        }
    });

    let currentSibling: Element | null = null;

    filteredTasks.forEach(task => {
        let item = existingMap.get(task.id) as HTMLElement | undefined;
        const sanitizedTitle = escapeHtml(task.title);
        const cat = getCategoryById(task.categoryId);
        const safeCatName = escapeHtml(cat.name);
        const safeColor = sanitizeHexColor(cat.color);
        const categoryBadgeHtml = `<button type="button" class="task-category-badge" data-action="change-category" data-id="${task.id}" title="Click to change category" aria-label="Category: ${safeCatName}"><span class="category-dot" style="background-color: ${safeColor}"></span><span>${safeCatName}</span><svg class="category-chevron" viewBox="0 0 24 24" width="12" height="12" stroke="currentColor" stroke-width="2" fill="none"><path d="M6 9l6 6 6-6"/></svg></button>`;
        const titleWithBadge = `<span class="task-title-text">${sanitizedTitle}</span> ${categoryBadgeHtml}`;
        const statsText = `${task.actualPomodoros} / ${task.estPomodoros} ${task.actualPomodoros === 1 && task.estPomodoros === 1 ? 'pomodoro' : 'pomodoros'}`;

        const actionsHtml = `
            <button type="button" class="action-btn edit-btn" data-action="edit" data-id="${task.id}" title="Edit task" aria-label="Edit Task">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
            </button>
            <button type="button" class="action-btn archive-btn" data-action="archive" data-id="${task.id}" title="Archive task" aria-label="Archive Task">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><polyline points="21 8 21 21 3 21 3 8"/><rect x="1" y="3" width="22" height="5"/><line x1="10" y1="12" x2="14" y2="12"/></svg>
            </button>
        `;

        const isEditing = editingTaskId === task.id;
        if (isEditing) {
            if (!item) {
                item = document.createElement('div');
                item.setAttribute('data-task-id', task.id);
            } else {
                existingMap.delete(task.id);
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
                        <label class="task-edit-est-label" title="Estimated pomodoros">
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
                            <button type="button" class="task-edit-btn cancel" data-action="cancel-edit" data-id="${task.id}" title="Cancel (Esc)" aria-label="Cancel edit">
                                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                            </button>
                            <button type="button" class="task-edit-btn save" data-action="save-edit" data-id="${task.id}">Save</button>
                        </div>
                    </div>
                `;
            }
        } else {
            if (item && item.classList.contains('editing')) {
                item.remove();
                existingMap.delete(task.id);
                item = undefined;
            }
            if (!item) {
                item = document.createElement('div');
                item.className = `task-item ${task.isActive ? 'active' : ''} ${task.isCompleted ? 'completed' : ''}`;
                item.innerHTML = `
                    <div class="task-check" data-action="toggle" data-id="${task.id}" title="Toggle completion">
                        <svg viewBox="0 0 448 512" width="14" height="14" fill="currentColor"><path d="M438.6 105.4c12.5 12.5 12.5 32.8 0 45.3l-256 256c-12.5 12.5-32.8 12.5-45.3 0l-128-128c-12.5-12.5-12.5-32.8 0-45.3s32.8-12.5 45.3 0L160 338.7 393.4 105.4c12.5-12.5 32.8-12.5 45.3 0z"/></svg>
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
        }

        if (!currentSibling) {
            if (elements.taskList.firstChild !== item) elements.taskList.prepend(item);
        } else {
            if (currentSibling.nextSibling !== item) currentSibling.after(item);
        }
        currentSibling = item;
    });

    existingMap.forEach(item => item.remove());
}

function reorderTasks(draggedId: string, targetId: string): void {
    const draggedIndex = state.tasks.findIndex(t => t.id === draggedId);
    const targetIndex = state.tasks.findIndex(t => t.id === targetId);

    if (draggedIndex !== -1 && targetIndex !== -1) {
        const [draggedTask] = state.tasks.splice(draggedIndex, 1);
        state.tasks.splice(targetIndex, 0, draggedTask);
        saveTasks();
        renderTasks();
        notifyStateChange();
    }
}
