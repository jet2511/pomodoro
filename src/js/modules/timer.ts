import { state, notifyStateChange, saveSettings as persistSettings } from './state';
import { elements } from './elements';
import { toggleBackgroundSound, playAlarm } from './audio';
import { customConfirm } from './utils';

let sessionStartTime: number | null = null;
let sessionAccumulatedMs: number = 0;
let targetEndTime: number | null = null;
let autoStartTimeoutId: ReturnType<typeof setTimeout> | null = null;

function clearAutoStartTimeout(): void {
    if (autoStartTimeoutId !== null) {
        clearTimeout(autoStartTimeoutId);
        autoStartTimeoutId = null;
    }
}

export const timerEvents: {
    onPomodoroComplete: () => void;
    onPomodoroStart: (() => Promise<boolean> | boolean) | null;
} = {
    onPomodoroComplete: () => { },
    onPomodoroStart: null // returns true if start should proceed
};

// Progress Circle setup
const radius = elements.progressCircle ? elements.progressCircle.r.baseVal.value : 113;
const circumference = radius * 2 * Math.PI;
if (elements.progressCircle) {
    elements.progressCircle.style.strokeDasharray = `${circumference} ${circumference}`;
    elements.progressCircle.style.strokeDashoffset = '0';
}

function setProgress(percent: number): void {
    if (!elements.progressCircle) return;
    const offset = circumference - percent / 100 * circumference;
    elements.progressCircle.style.strokeDashoffset = String(offset);
}

// --- Favicon Helper ---
function updateFavicon(mode: 'pomodoro' | 'shortBreak' | 'longBreak'): void {
    const color = mode === 'pomodoro' ? '#ba4949' : (mode === 'shortBreak' ? '#38858a' : '#397097');
    const svg = `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="45" fill="${color}" />
            <path d="M50 20V50L70 70" stroke="white" stroke-width="8" stroke-linecap="round" fill="none" />
        </svg>
    `.trim();

    let link = document.querySelector("link[rel~='icon']") as HTMLLinkElement | null;
    if (!link) {
        link = document.createElement('link');
        link.rel = 'icon';
        document.head.appendChild(link);
    }
    link.href = `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export function formatTime(seconds: number): string {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

export function updateDisplay(): void {
    elements.timeDisplay.textContent = formatTime(state.timeRemaining);
    const totalTime = state.settings[state.mode] * 60;
    const mathPercent = Math.min(1, Math.max(0, state.timeRemaining / totalTime));
    const percentage = mathPercent * 100;
    setProgress(100 - percentage);
    document.title = `${formatTime(state.timeRemaining)} - ${getModeName(state.mode)}`;
}

function getModeName(mode: 'pomodoro' | 'shortBreak' | 'longBreak'): string {
    switch (mode) {
        case 'pomodoro': return 'Focus';
        case 'shortBreak': return 'Short Break';
        case 'longBreak': return 'Long Break';
        default: return 'Pomodoro';
    }
}

export async function setMode(mode: 'pomodoro' | 'shortBreak' | 'longBreak'): Promise<void> {
    if (state.isRunning) {
        const wantsToSwitch = await customConfirm('Timer is running. Are you sure you want to switch modes?');
        if (!wantsToSwitch) {
            elements.modeBtns.forEach(btn => {
                btn.classList.toggle('active', btn.dataset.mode === state.mode);
            });
            return;
        }
        stopTimer(false);
    }

    clearAutoStartTimeout();
    sessionAccumulatedMs = 0;
    sessionStartTime = null;

    state.mode = mode;
    state.timeRemaining = state.settings[mode] * 60;

    elements.body.className = `mode-${mode}`;

    elements.modeBtns.forEach(btn => {
        const isActive = btn.dataset.mode === mode;
        btn.classList.toggle('active', isActive);
        btn.setAttribute('aria-pressed', isActive.toString());
    });

    updateDisplay();
    updateStatusText();
    updateFavicon(mode);
}

/**
 * Re-applies the current mode's duration after a settings change, but only when the
 * timer is idle and untouched, so a paused session is never reset.
 * @param previousMinutes - Duration (minutes) of the current mode before the change
 */
export function applyDurationChange(previousMinutes: number): void {
    if (state.isRunning || state.settings[state.mode] === previousMinutes) return;
    const untouched = state.timeRemaining === previousMinutes * 60;
    if (untouched) {
        if (autoStartTimeoutId !== null) {
            // Update the upcoming auto-start session's duration without cancelling the countdown
            state.timeRemaining = state.settings[state.mode] * 60;
            updateDisplay();
            return;
        }
        void setMode(state.mode);
    } else {
        updateDisplay();
    }
}

function updateStatusText(): void {
    if (state.isRunning) {
        elements.statusText.textContent = state.mode === 'pomodoro' ? 'Focus time!' : 'Take a break';
    } else {
        elements.statusText.textContent = state.mode === 'pomodoro' ? 'Ready to focus?' : 'Ready to rest?';
    }
}

async function startTimer(): Promise<void> {
    if (state.mode === 'pomodoro' && !state.activeTaskId) {
        if (timerEvents.onPomodoroStart) {
            const shouldContinue = await timerEvents.onPomodoroStart();
            if (!shouldContinue) return; // Start aborted
        }
    }

    state.isRunning = true;
    elements.mainBtn.textContent = 'Pause';
    elements.mainBtn.setAttribute('aria-label', 'Pause Timer');
    
    // Add classes for animations
    const displayParent = elements.timeDisplay.parentElement;
    if (displayParent) displayParent.classList.add('is-running');
    
    const timerSec = elements.timeDisplay.closest('.timer-section');
    if (timerSec) timerSec.classList.add('running');
    
    updateStatusText();

    toggleBackgroundSound(true);

    if ('Notification' in window && Notification.permission !== 'granted' && Notification.permission !== 'denied') {
        Notification.requestPermission();
    }

    sessionStartTime = Date.now();
    targetEndTime = sessionStartTime + (state.timeRemaining * 1000);

    state.timerId = setInterval(() => {
        if (targetEndTime === null) return;
        const remaining = Math.max(0, Math.ceil((targetEndTime - Date.now()) / 1000));
        
        if (state.timeRemaining !== remaining) {
            state.timeRemaining = remaining;
            updateDisplay();
        }
        
        if (state.timeRemaining <= 0) {
            handleTimerComplete();
        }
    }, 200) as unknown as number; // Update frequently for accuracy
}

// Ensure timer UI updates immediately when returning to the tab
document.addEventListener('visibilitychange', () => {
    if (!document.hidden && state.isRunning && targetEndTime) {
        const remaining = Math.max(0, Math.ceil((targetEndTime - Date.now()) / 1000));
        state.timeRemaining = remaining;
        updateDisplay();
        if (state.timeRemaining <= 0) {
            handleTimerComplete();
        }
    }
});

export function stopTimer(completed: boolean = false): void {
    clearAutoStartTimeout();
    if (state.timerId) {
        clearInterval(state.timerId);
        state.timerId = null;
    }
    
    if (sessionStartTime) {
        sessionAccumulatedMs += (Date.now() - sessionStartTime);
        sessionStartTime = null;
    }

    targetEndTime = null;
    state.isRunning = false;
    elements.mainBtn.textContent = 'Start';
    elements.mainBtn.setAttribute('aria-label', 'Start Timer');
    
    // Remove classes for animations
    const displayParent = elements.timeDisplay.parentElement;
    if (displayParent) displayParent.classList.remove('is-running');
    
    const timerSec = elements.timeDisplay.closest('.timer-section');
    if (timerSec) timerSec.classList.remove('running');
    
    toggleBackgroundSound(false);

    if (!completed) {
        updateStatusText();
    }
}

export async function toggleTimer(): Promise<void> {
    if (state.isRunning) {
        stopTimer();
    } else {
        await startTimer();
    }
}

export async function skipPhase(): Promise<void> {
    if (state.isRunning) {
        const wantsToSkip = await customConfirm("Are you sure you want to skip the current phase?");
        if (!wantsToSkip) return;
    }
    // handleTimerComplete already calls stopTimer(true)
    handleTimerComplete(true);
}

function showNotification(title: string, body: string): void {
    if ('Notification' in window && Notification.permission === 'granted') {
        new Notification(title, { body, icon: 'icons/icon-192.png' });
    }
}

function handleTimerComplete(isSkipped: boolean = false): void {
    stopTimer(true);
    if (!isSkipped) playAlarm();

    if (state.mode === 'pomodoro') {
        if (!isSkipped) {
            state.pomodorosCompleted++;

            // Record Analytics
            const today = new Date().toLocaleDateString('en-CA');
            if (!state.focusHistory[today]) {
                state.focusHistory[today] = { seconds: 0, pomodoros: 0 };
            }
            state.focusHistory[today].pomodoros++;
            
            const elapsedSeconds = Math.round(sessionAccumulatedMs / 1000);
            state.focusHistory[today].seconds += elapsedSeconds;
            sessionAccumulatedMs = 0;

            persistSettings(); // writes settings + focusHistory to localStorage
            notifyStateChange();

            // Notify tasks module via app.js
            timerEvents.onPomodoroComplete();
        }

        // Only a completed (not skipped) pomodoro can earn a long break
        const isLongBreakDue = !isSkipped
            && state.pomodorosCompleted > 0
            && state.pomodorosCompleted % state.settings.longBreakInterval === 0;
        if (isLongBreakDue) {
            showNotification('Pomodoro Completed!', 'Time for a long break.');
            setMode('longBreak');
        } else {
            if (!isSkipped) showNotification('Pomodoro Completed!', 'Time for a short break.');
            setMode('shortBreak');
        }

        if (state.settings.autoStartBreaks) {
            autoStartTimeoutId = setTimeout(startTimer, 1000);
        }

    } else {
        if (!isSkipped) showNotification('Break is over!', 'Time to focus.');
        setMode('pomodoro');

        if (state.settings.autoStartPomodoros) {
            autoStartTimeoutId = setTimeout(startTimer, 1000);
        }
    }
}
