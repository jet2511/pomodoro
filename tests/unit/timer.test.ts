import { describe, it, expect, beforeEach, vi } from 'vitest';
import { state, resetLocalState } from '../../src/js/modules/state';

const mockElements = vi.hoisted(() => ({
    timeDisplay: { textContent: '' },
    progressCircle: {
        r: { baseVal: { value: 100 } },
        style: { strokeDasharray: '', strokeDashoffset: '0' },
    },
    statusText: { textContent: '' },
    body: { className: '' },
    modeBtns: [] as Array<{ dataset: { mode: string }; classList: { toggle: () => void }; setAttribute: () => void }>,
    mainBtn: { textContent: 'Start', setAttribute: vi.fn() },
}));

vi.mock('../../src/js/modules/elements', () => ({
    elements: mockElements,
}));

vi.mock('../../src/js/modules/audio', () => ({
    toggleBackgroundSound: vi.fn(),
    playAlarm: vi.fn(),
}));

vi.mock('../../src/js/modules/utils', () => ({
    customConfirm: vi.fn().mockResolvedValue(true),
}));

import { applyDurationChange, updateDisplay } from '../../src/js/modules/timer';

describe('timer module', () => {
    beforeEach(() => {
        resetLocalState();
        state.mode = 'pomodoro';
        state.timeRemaining = 25 * 60;
        state.isRunning = false;
        mockElements.timeDisplay.textContent = '';
        mockElements.progressCircle.style.strokeDashoffset = '0';
        vi.clearAllMocks();
    });

    it('updates timeRemaining when duration changes while timer is untouched and idle', () => {
        state.settings.pomodoro = 30;
        applyDurationChange(25);
        expect(state.timeRemaining).toBe(30 * 60);
        expect(mockElements.timeDisplay.textContent).toBe('30:00');
    });

    it('preserves paused timeRemaining and refreshes display when duration changes', () => {
        state.timeRemaining = 23 * 60;
        state.settings.pomodoro = 30;
        applyDurationChange(25);
        expect(state.timeRemaining).toBe(23 * 60);
        expect(mockElements.timeDisplay.textContent).toBe('23:00');
        const offset = Number(mockElements.progressCircle.style.strokeDashoffset);
        expect(offset).toBeGreaterThan(0);
    });

    it('clamps progress ratio when timeRemaining exceeds new total duration', () => {
        state.timeRemaining = 23 * 60;
        state.settings.pomodoro = 10;
        updateDisplay();
        const circumference = 100 * 2 * Math.PI;
        expect(Number(mockElements.progressCircle.style.strokeDashoffset)).toBeCloseTo(circumference, 5);
    });

    it('does nothing while timer is running', () => {
        state.isRunning = true;
        state.settings.pomodoro = 30;
        applyDurationChange(25);
        expect(state.timeRemaining).toBe(25 * 60);
        expect(mockElements.timeDisplay.textContent).toBe('');
    });
});
