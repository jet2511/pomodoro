/**
 * Utility functions for FocusTimer
 */

/**
 * Escapes HTML characters in a string to prevent XSS injection
 * @param {string} str - Input string to escape
 * @returns {string} Sanitized string
 */
export function escapeHtml(str: string): string {
    if (!str) return '';
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/**
 * Validates and sanitizes a hex color string to prevent style/HTML injection
 */
export function sanitizeHexColor(color: string | undefined, fallback: string = '#6B7280'): string {
    if (!color) return fallback;
    const trimmed = color.trim();
    return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed : fallback;
}

/**
 * Returns a YYYY-MM-DD date key in the user's local timezone
 */
export function getTodayKey(date: Date = new Date()): string {
    return date.toLocaleDateString('en-CA');
}

/**
 * Formats actual/estimated pomodoro counts with singular/plural label
 */
export function formatPomodoroStats(actual: number, estimated: number): string {
    const unit = actual === 1 && estimated === 1 ? 'pomodoro' : 'pomodoros';
    return `${actual} / ${estimated} ${unit}`;
}

/**
 * Renders safe HTML for a category color dot and escaped label
 */
export function renderCategoryLabelHtml(name: string, color: string | undefined): string {
    const safeName = escapeHtml(name);
    const safeColor = sanitizeHexColor(color);
    return `<span class="category-dot" style="background-color: ${safeColor}"></span><span>${safeName}</span>`;
}

/**
 * Checks if the user is currently typing in an input, textarea or contenteditable element
 * @param {KeyboardEvent} e - Keyboard event
 * @returns {boolean}
 */
export function isUserTyping(e: KeyboardEvent): boolean {
    const target = e.target as HTMLElement;
    return (
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable
    );
}

/**
 * Simple debounce function to limit how often a function is called
 * @param {Function} func - Function to debounce
 * @param {number} wait - Wait time in milliseconds
 * @returns {Function}
 */
export function debounce<T extends (...args: any[]) => void>(func: T, wait: number): (...args: Parameters<T>) => void {
    let timeout: any;
    return function executedFunction(...args: Parameters<T>) {
        const later = () => {
            clearTimeout(timeout);
            func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
}

/**
 * Traps focus inside a modal element
 * @param {KeyboardEvent} e - Keyboard event
 * @param {HTMLElement} modalElement - The modal wrapper
 */
export function trapFocus(e: KeyboardEvent, modalElement: HTMLElement): void {
    if (e.key !== 'Tab') return;
    
    const focusableElements = modalElement.querySelectorAll(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
    );
    
    if (focusableElements.length === 0) return;

    const firstElement = focusableElements[0] as HTMLElement;
    const lastElement = focusableElements[focusableElements.length - 1] as HTMLElement;

    if (e.shiftKey) {
        if (document.activeElement === firstElement) {
            lastElement.focus();
            e.preventDefault();
        }
    } else {
        if (document.activeElement === lastElement) {
            firstElement.focus();
            e.preventDefault();
        }
    }
}

export interface ConfirmOptions {
    title?: string;
    confirmText?: string;
    cancelText?: string;
    isDanger?: boolean;
}

let activeConfirmCleanup: (() => void) | null = null;

/**
 * Custom confirm modal
 * @param {string} message - Message to display
 * @param {ConfirmOptions} [options] - Optional custom title, button labels, and style
 * @returns {Promise<boolean>}
 */
export function customConfirm(message: string, options?: ConfirmOptions): Promise<boolean> {
    if (activeConfirmCleanup) {
        activeConfirmCleanup();
    }

    return new Promise((resolve) => {
        const modal = document.getElementById('confirm-modal');
        const titleEl = document.getElementById('confirm-title');
        const msgEl = document.getElementById('confirm-message');
        const okBtn = document.getElementById('confirm-ok-btn') as HTMLButtonElement | null;
        const cancelBtn = document.getElementById('confirm-cancel-btn') as HTMLButtonElement | null;
        const iconWrap = document.getElementById('confirm-icon-wrap');

        if (!modal || !msgEl || !okBtn || !cancelBtn) {
            resolve(window.confirm(message));
            return;
        }

        const previouslyFocused = document.activeElement as HTMLElement | null;
        const isDanger = options?.isDanger ?? /delete|remove|clear|cannot be undone/i.test(message);
        const title = options?.title ?? (isDanger ? 'Confirm Delete' : 'Confirm Action');
        const confirmText = options?.confirmText ?? (isDanger ? 'Delete' : 'Confirm');
        const cancelText = options?.cancelText ?? 'Cancel';

        if (titleEl) titleEl.textContent = title;
        msgEl.textContent = message;
        okBtn.textContent = confirmText;
        cancelBtn.textContent = cancelText;

        if (iconWrap) {
            if (isDanger) {
                iconWrap.className = 'confirm-icon-wrap danger';
                iconWrap.innerHTML = `
                    <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2">
                        <polyline points="3 6 5 6 21 6"></polyline>
                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                        <line x1="10" y1="11" x2="10" y2="17"></line>
                        <line x1="14" y1="11" x2="14" y2="17"></line>
                    </svg>
                `;
                okBtn.className = 'confirm-btn-confirm danger';
            } else {
                iconWrap.className = 'confirm-icon-wrap info';
                iconWrap.innerHTML = `
                    <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2">
                        <circle cx="12" cy="12" r="10"></circle>
                        <line x1="12" y1="16" x2="12" y2="12"></line>
                        <line x1="12" y1="8" x2="12.01" y2="8"></line>
                    </svg>
                `;
                okBtn.className = 'confirm-btn-confirm primary';
            }
        }

        modal.classList.remove('hidden');

        let settled = false;
        const cleanup = () => {
            modal.classList.add('hidden');
            okBtn.removeEventListener('click', onOk);
            cancelBtn.removeEventListener('click', onCancel);
            document.removeEventListener('keydown', onKeyDown);
            if (activeConfirmCleanup === cancelPending) {
                activeConfirmCleanup = null;
            }
            if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
                previouslyFocused.focus();
            }
        };

        const cancelPending = () => {
            if (settled) return;
            settled = true;
            cleanup();
            resolve(false);
        };
        activeConfirmCleanup = cancelPending;

        const onOk = () => {
            if (settled) return;
            settled = true;
            cleanup();
            resolve(true);
        };
        const onCancel = () => cancelPending();
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                e.stopPropagation();
                cancelPending();
            }
        };

        okBtn.addEventListener('click', onOk);
        cancelBtn.addEventListener('click', onCancel);
        document.addEventListener('keydown', onKeyDown);
    });
}
