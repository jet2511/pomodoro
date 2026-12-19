import { describe, it, expect, beforeEach, vi } from 'vitest';
import { state, resetLocalState, saveSettings, loadSettings } from '../../src/js/modules/state';

describe('state module', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    it('resets pomodorosCompleted and localStorage keys on resetLocalState', () => {
        state.pomodorosCompleted = 4;
        state.activeTaskId = 'task-1';
        localStorage.setItem('pomodoro_tasks', '[]');
        localStorage.setItem('pomodoro_categories', '[]');
        localStorage.setItem('pomodoro_settings', '{}');

        resetLocalState();

        expect(state.pomodorosCompleted).toBe(0);
        expect(state.activeTaskId).toBeNull();
        expect(state.tasks).toEqual([]);
        expect(localStorage.getItem('pomodoro_tasks')).toBeNull();
        expect(localStorage.getItem('pomodoro_categories')).toBeNull();
        expect(localStorage.getItem('pomodoro_settings')).toBeNull();
    });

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

    it('sanitizes and clamps invalid localStorage settings in loadSettings', () => {
        resetLocalState();
        localStorage.setItem('pomodoro_settings', JSON.stringify({
            settings: {
                pomodoro: 120,
                shortBreak: 0,
                volume: 250,
                alarmSound: 'unknown',
                darkMode: 'invalid',
            },
            focusHistory: { '2026-12-19': { seconds: 1500, pomodoros: 1 } },
        }));

        loadSettings();

        expect(state.settings.pomodoro).toBe(90);
        expect(state.settings.shortBreak).toBe(1);
        expect(state.settings.volume).toBe(100);
        expect(state.settings.alarmSound).toBe('bell');
        expect(state.settings.darkMode).toBe(true);
        expect(state.focusHistory['2026-12-19']).toEqual({ seconds: 1500, pomodoros: 1 });
    });
});
