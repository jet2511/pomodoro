import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../../src/js/modules/timer', () => ({
    toggleTimer: vi.fn(),
    skipPhase: vi.fn(),
}));

import { updateActiveTaskDisplay } from '../../src/js/modules/pip';
import { state, resetLocalState } from '../../src/js/modules/state';
import type { Task } from '../../src/js/types';

function createTask(overrides: Partial<Task> = {}): Task {
    return {
        id: 't1',
        title: 'Write specs',
        estPomodoros: 4,
        actualPomodoros: 1,
        isCompleted: false,
        isActive: true,
        ...overrides,
    };
}

describe('updateActiveTaskDisplay', () => {
    let displayEl: HTMLElement;

    beforeEach(() => {
        resetLocalState();
        document.body.innerHTML = '<div id="current-task-display"></div>';
        displayEl = document.getElementById('current-task-display')!;
    });

    it('renders task title and actual/est progress safely', () => {
        state.tasks = [createTask({ title: '<b>Focus</b>', actualPomodoros: 2, estPomodoros: 5 })];
        state.activeTaskId = 't1';

        updateActiveTaskDisplay();

        expect(displayEl.classList.contains('has-task')).toBe(true);
        expect(displayEl.querySelector('.task-display-title')?.textContent).toBe('<b>Focus</b>');
        expect(displayEl.querySelector('.task-display-pomo')?.textContent).toBe('2/5');
        expect(displayEl.querySelector('b')).toBeNull();
    });

    it('renders only actualPomodoros when estPomodoros is 0', () => {
        state.tasks = [createTask({ actualPomodoros: 3, estPomodoros: 0 })];
        state.activeTaskId = 't1';

        updateActiveTaskDisplay();

        expect(displayEl.querySelector('.task-display-pomo')?.textContent).toBe('3');
    });

    it('falls back to isActive task when activeTaskId points to an archived or deleted task', () => {
        state.tasks = [
            createTask({ id: 'stale', title: 'Archived', isArchived: true, isActive: true }),
            createTask({ id: 'live', title: 'Live task', actualPomodoros: 1, estPomodoros: 2, isActive: true }),
        ];
        state.activeTaskId = 'stale';

        updateActiveTaskDisplay();

        expect(displayEl.querySelector('.task-display-title')?.textContent).toBe('Live task');
        expect(displayEl.querySelector('.task-display-pomo')?.textContent).toBe('1/2');
    });

    it('clears display when no visible active task exists', () => {
        state.tasks = [createTask({ id: 't1', deletedAt: Date.now() })];
        state.activeTaskId = 't1';

        updateActiveTaskDisplay();

        expect(displayEl.classList.contains('has-task')).toBe(false);
        expect(displayEl.childNodes.length).toBe(0);
    });

    it('skips replacing child nodes when title and progress are unchanged', () => {
        state.tasks = [createTask({ title: 'Same', actualPomodoros: 1, estPomodoros: 3 })];
        state.activeTaskId = 't1';

        updateActiveTaskDisplay();
        const firstTitleNode = displayEl.querySelector('.task-display-title');
        const replaceSpy = vi.spyOn(displayEl, 'replaceChildren');

        updateActiveTaskDisplay();

        expect(replaceSpy).not.toHaveBeenCalled();
        expect(displayEl.querySelector('.task-display-title')).toBe(firstTitleNode);

        state.tasks[0].actualPomodoros = 2;
        updateActiveTaskDisplay();

        expect(replaceSpy).toHaveBeenCalledTimes(1);
        expect(displayEl.querySelector('.task-display-pomo')?.textContent).toBe('2/3');
    });
});
