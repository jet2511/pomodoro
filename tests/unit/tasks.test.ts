import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../../src/js/modules/elements', () => ({
    elements: {
        form: null,
        taskList: {
            innerHTML: '',
            querySelector: () => null,
            children: [],
            prepend: vi.fn(),
        },
        taskCategorySelect: null,
        archiveCountBadge: null,
        archiveModalCount: null,
        archiveTaskList: null,
        archiveSearchInput: null,
        categoryFiltersContainer: null,
    },
}));

import { addTask, archiveTask, restoreTask, deletePermanently, updateTask } from '../../src/js/modules/tasks';
import { state, resetLocalState } from '../../src/js/modules/state';
import { sanitizeHexColor } from '../../src/js/modules/utils';

describe('tasks & utils', () => {
    beforeEach(() => {
        localStorage.clear();
        resetLocalState();
    });

    it('marks new task active when all existing tasks are archived', () => {
        addTask('First', 1);
        const firstId = state.tasks[0].id;
        archiveTask(firstId);
        expect(state.tasks[0].isActive).toBe(false);
        expect(state.activeTaskId).toBeNull();

        addTask('Second', 1);
        const second = state.tasks.find(t => t.title === 'Second')!;
        expect(second.isActive).toBe(true);
        expect(state.activeTaskId).toBe(second.id);
    });

    it('restores archived task without stealing active state', () => {
        addTask('Task A', 1);
        const idA = state.tasks[0].id;
        archiveTask(idA);
        restoreTask(idA);
        expect(state.tasks[0].isArchived).toBe(false);
        expect(state.tasks[0].isActive).toBe(false);
    });

    it('soft-deletes task with deletedAt tombstone', () => {
        addTask('Task B', 1);
        const idB = state.tasks[0].id;
        deletePermanently(idB);
        expect(state.tasks[0].deletedAt).toBeTypeOf('number');
        expect(state.activeTaskId).toBeNull();
    });

    it('sanitizes hex colors', () => {
        expect(sanitizeHexColor('#4F46E5')).toBe('#4F46E5');
        expect(sanitizeHexColor('red; background: url(x)')).toBe('#6B7280');
        expect(sanitizeHexColor('"><script>')).toBe('#6B7280');
    });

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
});
