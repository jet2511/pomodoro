import { test, expect } from '@playwright/test';

/**
 * Clears storage only on the first navigation of a test, so page.reload() keeps data.
 * Installs a fake clock so the timer can be fast-forwarded.
 */
async function freshStart(page, initialSettings) {
    await page.addInitScript((settingsSeed) => {
        if (!sessionStorage.getItem('__pw_init')) {
            localStorage.clear();
            if (settingsSeed) {
                localStorage.setItem('pomodoro_settings', JSON.stringify(settingsSeed));
            }
            sessionStorage.setItem('__pw_init', '1');
        }
    }, initialSettings);
    await page.clock.install();
    await page.goto('./', { waitUntil: 'domcontentloaded' });
    // Let time flow normally; a paused fake clock stalls Playwright's own actionability checks
    await page.clock.resume();
}

// dispatchEvent: avoid coordinate misses from layout shift and Playwright's rAF-based stability check, which stalls under the fake clock
async function toggleTimer(page) {
    await page.locator('#main-btn').dispatchEvent('click');
}

async function addTask(page, title) {
    await page.locator('#task-input').fill(title);
    await page.locator('#task-input').press('Enter');
    await expect(page.locator('.task-item', { hasText: title })).toBeVisible();
}

test.describe('Regressions', () => {
    test('focus stats survive a reload', async ({ page }) => {
        await freshStart(page);
        await addTask(page, 'Write report'); // first task becomes active, so no confirm prompt
        await toggleTimer(page);
        await expect(page.locator('#main-btn')).toHaveText('Pause');

        await page.clock.fastForward('25:01');
        await expect(page.locator('#stat-total-pomodoros')).toHaveText('1');

        await page.reload({ waitUntil: 'domcontentloaded' });
        await expect(page.locator('#stat-total-pomodoros')).toHaveText('1');
    });

    test('confirming a task on start keeps paused progress', async ({ page }) => {
        await freshStart(page);
        await addTask(page, 'Done already');
        await addTask(page, 'Next up');
        // Completing the active task leaves no active task
        await page.locator('.task-item').first().locator('[data-action="toggle"]').click();
        await expect(page.locator('.task-item.active')).toHaveCount(0);

        await toggleTimer(page);
        await expect(page.locator('#confirm-modal')).not.toHaveClass(/hidden/);
        await page.locator('#confirm-cancel-btn').click(); // starts anyway, without a task
        await expect(page.locator('#main-btn')).toHaveText('Pause');
        await page.clock.fastForward('01:00');
        await toggleTimer(page); // pause
        await expect(page.locator('#time-display')).toHaveText(/^(24:00|23:5\d)$/);

        await toggleTimer(page);
        await expect(page.locator('#confirm-modal')).not.toHaveClass(/hidden/);
        await page.locator('#confirm-ok-btn').click();
        await expect(page.locator('#main-btn')).toHaveText('Pause');
        // Without the fix the timer restarts from 25:00 and shows 24:5x after the first tick
        await expect(page.locator('#time-display')).toHaveText(/^(24:00|23:5\d)$/);
        await expect(page.locator('.task-item.active')).toContainText('Next up');
    });

    test('switching task during a running pomodoro does not reset the timer', async ({ page }) => {
        await freshStart(page);
        await addTask(page, 'Task A');
        await addTask(page, 'Task B');
        await toggleTimer(page);
        await expect(page.locator('#main-btn')).toHaveText('Pause');
        await page.clock.fastForward('00:30');

        await page.locator('.task-item', { hasText: 'Task B' }).locator('.task-title-text').click();
        await expect(page.locator('#confirm-modal')).toHaveClass(/hidden/);
        await expect(page.locator('#main-btn')).toHaveText('Pause');
        await expect(page.locator('#time-display')).toHaveText(/^24:[0-3]\d$/);
        await expect(page.locator('.task-item.active')).toContainText('Task B');
    });

    test('saving settings while paused keeps the paused time', async ({ page }) => {
        await freshStart(page);
        await addTask(page, 'Task A');
        await toggleTimer(page);
        await expect(page.locator('#main-btn')).toHaveText('Pause');
        await page.clock.fastForward('02:00');
        await toggleTimer(page); // pause
        const pausedAt = await page.locator('#time-display').textContent();
        expect(pausedAt).toMatch(/^2[23]:\d\d$/);

        await page.locator('#settings-btn').click();
        await page.locator('#save-settings-btn').click();
        await expect(page.locator('#time-display')).toHaveText(pausedAt);
    });

    test('changing the duration while idle applies it immediately', async ({ page }) => {
        await freshStart(page);
        await page.locator('#settings-btn').click();
        await page.locator('#setting-pomodoro').fill('30');
        await page.locator('#save-settings-btn').click();
        await expect(page.locator('#time-display')).toHaveText('30:00');
    });

    test('skipping an idle pomodoro always leads to a short break', async ({ page }) => {
        await freshStart(page, { settings: { longBreakInterval: 1 } });

        await addTask(page, 'Task A');
        await toggleTimer(page);
        await expect(page.locator('#main-btn')).toHaveText('Pause');
        await page.clock.fastForward('25:01');
        await expect(page.locator('body')).toHaveClass(/mode-longBreak/);

        await page.locator('#skip-btn').click(); // idle, so no confirm
        await expect(page.locator('body')).toHaveClass(/mode-pomodoro/);

        await page.locator('#skip-btn').click();
        await expect(page.locator('body')).toHaveClass(/mode-shortBreak/);
    });
});
