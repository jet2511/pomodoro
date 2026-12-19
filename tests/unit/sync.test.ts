import { describe, it, expect, beforeEach, vi } from 'vitest';
import { mergeByUpdatedAt, mergeRemoteSettings, setupRealtimeSync, syncDataToCloud } from '../../src/js/modules/sync';
import { state, resetLocalState } from '../../src/js/modules/state';
import { setDoc, onSnapshot } from 'firebase/firestore';

vi.mock('firebase/firestore', () => ({
    setDoc: vi.fn().mockResolvedValue(undefined),
    doc: vi.fn(() => 'mock-doc-ref'),
    serverTimestamp: vi.fn(() => 'mock-timestamp'),
    onSnapshot: vi.fn(),
}));

vi.mock('../../src/js/modules/firebase', () => ({
    getDbRef: vi.fn(() => ({})),
    initFirestore: vi.fn().mockResolvedValue({}),
}));

vi.mock('../../src/js/modules/settings', () => ({
    applySettingsToUI: vi.fn(),
    applyTheme: vi.fn(),
}));

vi.mock('../../src/js/modules/audio', () => ({
    updateVolume: vi.fn(),
}));

vi.mock('../../src/js/modules/timer', () => ({
    applyDurationChange: vi.fn(),
}));

describe('sync module', () => {
    beforeEach(() => {
        resetLocalState();
        vi.clearAllMocks();
    });

    it('merges items by updatedAt (LWW) and respects preferLocalOnEqual', () => {
        const local = [
            { id: '1', title: 'Local newer', updatedAt: 200 },
            { id: '2', title: 'Local equal', updatedAt: 100 },
            { id: '3', title: 'Local only', updatedAt: 50 },
        ];
        const cloud = [
            { id: '1', title: 'Cloud older', updatedAt: 100 },
            { id: '2', title: 'Cloud equal', updatedAt: 100 },
            { id: '4', title: 'Cloud only', updatedAt: 150 },
        ];

        const mergedPreferLocal = mergeByUpdatedAt(local, cloud, true);
        expect(mergedPreferLocal.find(i => i.id === '1')?.title).toBe('Local newer');
        expect(mergedPreferLocal.find(i => i.id === '2')?.title).toBe('Local equal');
        expect(mergedPreferLocal.find(i => i.id === '3')?.title).toBe('Local only');
        expect(mergedPreferLocal.find(i => i.id === '4')?.title).toBe('Cloud only');

        const mergedPreferCloud = mergeByUpdatedAt(local, cloud, false);
        expect(mergedPreferCloud.find(i => i.id === '2')?.title).toBe('Cloud equal');
    });

    it('syncs state to Firestore with setDoc merge', async () => {
        state.tasks = [{
            id: 't1',
            title: 'Focus',
            estPomodoros: 2,
            actualPomodoros: 0,
            isCompleted: false,
            isActive: true,
            updatedAt: 123,
        }];
        await syncDataToCloud({ uid: 'user-1' } as any);
        expect(setDoc).toHaveBeenCalledTimes(1);
        const payload = (setDoc as any).mock.calls[0][1];
        expect(payload.tasks).toEqual(state.tasks);
        expect(payload.lastSynced).toBe('mock-timestamp');
    });

    it('sanitizes and clamps invalid remote settings in mergeRemoteSettings', () => {
        const merged = mergeRemoteSettings(state.settings, {
            pomodoro: 150,
            shortBreak: 0,
            longBreak: Number.NaN,
            longBreakInterval: '4',
            volume: -10,
            alarmSound: 'invalid',
            tickingSound: 'rain',
            autoStartBreaks: 'yes',
            autoStartPomodoros: true,
            darkMode: false,
        });

        expect(merged.pomodoro).toBe(90);
        expect(merged.shortBreak).toBe(1);
        expect(merged.longBreak).toBe(state.settings.longBreak);
        expect(merged.longBreakInterval).toBe(state.settings.longBreakInterval);
        expect(merged.volume).toBe(0);
        expect(merged.alarmSound).toBe(state.settings.alarmSound);
        expect(merged.tickingSound).toBe('rain');
        expect(merged.autoStartBreaks).toBe(state.settings.autoStartBreaks);
        expect(merged.autoStartPomodoros).toBe(true);
        expect(merged.darkMode).toBe(false);
    });

    it('applies remote settings via applyDurationChange with previous duration', async () => {
        const { applyDurationChange } = await import('../../src/js/modules/timer');
        state.mode = 'pomodoro';
        state.settings.pomodoro = 25;
        state.timeRemaining = 23 * 60;
        state.isRunning = false;

        let snapshotCb: ((snap: any) => void) | undefined;
        (onSnapshot as any).mockImplementation((_ref: any, cb: (snap: any) => void) => {
            snapshotCb = cb;
            return vi.fn();
        });

        await setupRealtimeSync({ uid: 'user-1' } as any);
        snapshotCb?.({
            exists: () => true,
            data: () => ({ settings: { pomodoro: 30 } }),
        });

        expect(state.settings.pomodoro).toBe(30);
        expect(applyDurationChange).toHaveBeenCalledWith(25);
        expect(state.timeRemaining).toBe(23 * 60);
    });
});
