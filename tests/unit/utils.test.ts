import { describe, it, expect } from 'vitest';
import { getTodayKey, formatPomodoroStats, renderCategoryLabelHtml } from '../../src/js/modules/utils';
import { clampFiniteInt } from '../../src/js/modules/state';

describe('utils helpers', () => {
    it('formats today key as YYYY-MM-DD', () => {
        expect(getTodayKey(new Date(2026, 11, 19))).toBe('2026-12-19');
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

    it('clamps finite integers and falls back for invalid values', () => {
        expect(clampFiniteInt(50, 0, 100, 10)).toBe(50);
        expect(clampFiniteInt(-5, 0, 100, 10)).toBe(0);
        expect(clampFiniteInt(150, 0, 100, 10)).toBe(100);
        expect(clampFiniteInt(42.6, 0, 100, 10)).toBe(43);
        expect(clampFiniteInt(NaN, 0, 100, 10)).toBe(10);
        expect(clampFiniteInt(Infinity, 0, 100, 10)).toBe(10);
        expect(clampFiniteInt('25', 0, 100, 10)).toBe(10);
    });
});
