import { State, Settings } from '../types/index';

export const DEFAULT_SETTINGS: Settings = {
    pomodoro: 25,
    shortBreak: 5,
    longBreak: 15,
    longBreakInterval: 4,
    autoStartBreaks: false,
    autoStartPomodoros: false,
    alarmSound: 'bell',
    tickingSound: 'none',
    volume: 50,
    darkMode: true
};

export const state: State = {
    mode: 'pomodoro',
    timeRemaining: 25 * 60,
    isRunning: false,
    timerId: null,
    pomodorosCompleted: 0,
    tasks: [],
    activeTaskId: null,
    categories: [],
    selectedCategoryFilter: 'all',
    settings: { ...DEFAULT_SETTINGS },
    focusHistory: {}
};

// Event listener for state changes (e.g., for syncing)
export const stateEvents = {
    onStateChange: (_state: State) => { }
};

/**
 * Notifies that the state has changed and triggers a sync if needed
 */
export function notifyStateChange() {
    stateEvents.onStateChange(state);
}

export const TOMBSTONE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const VALID_ALARM_SOUNDS = new Set<Settings['alarmSound']>(['bell', 'bird', 'digital']);
const VALID_TICKING_SOUNDS = new Set<Settings['tickingSound']>(['none', 'tick', 'rain']);

export function clampFiniteInt(value: unknown, min: number, max: number, fallback: number): number {
    if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
    return Math.min(max, Math.max(min, Math.round(value)));
}

export function sanitizeSettings(current: Settings, incoming: Record<string, unknown>): Settings {
    return {
        pomodoro: clampFiniteInt(incoming.pomodoro, 1, 90, current.pomodoro),
        shortBreak: clampFiniteInt(incoming.shortBreak, 1, 30, current.shortBreak),
        longBreak: clampFiniteInt(incoming.longBreak, 1, 60, current.longBreak),
        longBreakInterval: clampFiniteInt(incoming.longBreakInterval, 1, 10, current.longBreakInterval),
        autoStartBreaks: typeof incoming.autoStartBreaks === 'boolean' ? incoming.autoStartBreaks : current.autoStartBreaks,
        autoStartPomodoros: typeof incoming.autoStartPomodoros === 'boolean' ? incoming.autoStartPomodoros : current.autoStartPomodoros,
        alarmSound: VALID_ALARM_SOUNDS.has(incoming.alarmSound as Settings['alarmSound'])
            ? (incoming.alarmSound as Settings['alarmSound'])
            : current.alarmSound,
        tickingSound: VALID_TICKING_SOUNDS.has(incoming.tickingSound as Settings['tickingSound'])
            ? (incoming.tickingSound as Settings['tickingSound'])
            : current.tickingSound,
        volume: clampFiniteInt(incoming.volume, 0, 100, current.volume),
        darkMode: typeof incoming.darkMode === 'boolean' ? incoming.darkMode : current.darkMode,
    };
}

export function loadSettings() {
    const saved = localStorage.getItem('pomodoro_settings');
    if (saved) {
        try {
            const data = JSON.parse(saved);
            if (data.settings && typeof data.settings === 'object') {
                state.settings = sanitizeSettings(state.settings, data.settings as Record<string, unknown>);
            } else if (data.pomodoro !== undefined) { // legacy format check
                state.settings = sanitizeSettings(state.settings, data as Record<string, unknown>);
            }
            state.focusHistory = (data.focusHistory && typeof data.focusHistory === 'object') ? data.focusHistory : {};
        } catch (e) {
            console.error("Failed to parse pomodoro_settings from localStorage", e);
        }
    }
}

export function saveSettings() {
    // Limit focusHistory to last 365 days
    const historyKeys = Object.keys(state.focusHistory).sort((a, b) => new Date(b).getTime() - new Date(a).getTime());
    if (historyKeys.length > 365) {
        const newHistory: typeof state.focusHistory = {};
        for (let i = 0; i < 365; i++) {
            newHistory[historyKeys[i]] = state.focusHistory[historyKeys[i]];
        }
        state.focusHistory = newHistory;
    }

    try {
        localStorage.setItem('pomodoro_settings', JSON.stringify({
            settings: state.settings,
            focusHistory: state.focusHistory
        }));
    } catch (e) {
        console.error("Failed to save pomodoro_settings to localStorage", e);
    }
}

export function resetLocalState() {
    state.pomodorosCompleted = 0;
    state.tasks = [];
    state.activeTaskId = null;
    state.categories = [];
    state.selectedCategoryFilter = 'all';
    state.settings = { ...DEFAULT_SETTINGS };
    state.focusHistory = {};
    localStorage.removeItem('pomodoro_tasks');
    localStorage.removeItem('pomodoro_categories');
    localStorage.removeItem('pomodoro_settings');
}
