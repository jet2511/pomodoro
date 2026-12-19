import { state, saveSettings as saveStateSettings, notifyStateChange, sanitizeSettings } from './state';
import { elements } from './elements';
import { applyDurationChange } from './timer';
import { updateVolume } from './audio';

export function applySettingsToUI(): void {
    elements.inputs.pomodoro.value = String(state.settings.pomodoro);
    elements.inputs.shortBreak.value = String(state.settings.shortBreak);
    elements.inputs.longBreak.value = String(state.settings.longBreak);
    elements.inputs.longBreakInterval.value = String(state.settings.longBreakInterval);
    elements.inputs.autoStartBreaks.checked = state.settings.autoStartBreaks;
    elements.inputs.autoStartPomodoros.checked = state.settings.autoStartPomodoros;
    elements.inputs.alarmSound.value = state.settings.alarmSound;
    elements.inputs.tickingSound.value = state.settings.tickingSound;
    elements.inputs.volume.value = String(state.settings.volume);
    elements.inputs.volume.style.setProperty('--volume-pct', `${state.settings.volume}%`);
    elements.volumeDisplay.textContent = String(state.settings.volume);
    elements.inputs.darkMode.checked = state.settings.darkMode;
}

export function applyTheme(darkMode: boolean = state.settings.darkMode): void {
    if (darkMode) {
        elements.html.removeAttribute('data-theme');
    } else {
        elements.html.setAttribute('data-theme', 'light');
    }
}

export function saveSettings(): void {
    const previousMinutes = state.settings[state.mode];
    const parsedVolume = parseInt(elements.inputs.volume.value, 10);
    state.settings = sanitizeSettings(state.settings, {
        pomodoro: parseInt(elements.inputs.pomodoro.value, 10) || 25,
        shortBreak: parseInt(elements.inputs.shortBreak.value, 10) || 5,
        longBreak: parseInt(elements.inputs.longBreak.value, 10) || 15,
        longBreakInterval: parseInt(elements.inputs.longBreakInterval.value, 10) || 4,
        autoStartBreaks: elements.inputs.autoStartBreaks.checked,
        autoStartPomodoros: elements.inputs.autoStartPomodoros.checked,
        alarmSound: elements.inputs.alarmSound.value,
        tickingSound: elements.inputs.tickingSound.value,
        volume: parsedVolume,
        darkMode: elements.inputs.darkMode.checked,
    });

    saveStateSettings();
    applyTheme();
    updateVolume();
    
    applyDurationChange(previousMinutes);
    notifyStateChange();
}

export function toggleSettingsModal(show: boolean): void {
    if (show) {
        applySettingsToUI();
        elements.settingsModal.classList.remove('hidden');
    } else {
        applyTheme();
        updateVolume();
        elements.settingsModal.classList.add('hidden');
    }
}
