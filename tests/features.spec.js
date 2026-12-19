import { test, expect } from '@playwright/test';

test.describe('FocusTimer Advanced Features', () => {
    test.beforeEach(async ({ page }) => {
        await page.addInitScript(() => {
            try { localStorage.clear(); } catch (_) {}
        });
        await page.goto('./', { waitUntil: 'domcontentloaded' });
    });

    test('displays basic stats placeholders', async ({ page }) => {
        await expect(page.locator('#stat-total-pomodoros')).toBeVisible();
        await expect(page.locator('#stat-total-pomodoros')).toHaveText('0');
        await expect(page.locator('#stat-today-time')).toHaveText('0h 0m');
    });

    test('keyboard shortcuts control the timer and focus', async ({ page }) => {
        const mainBtn = page.locator('#main-btn');
        await page.keyboard.press(' ');
        await expect(mainBtn).toHaveText('Pause');

        await page.keyboard.press(' ');
        await expect(mainBtn).toHaveText('Start');

        await page.keyboard.press('t');
        await expect(page.locator('#task-input')).toBeFocused();
        await page.locator('#task-input').blur();
    });

    test('keyboard shortcut c opens and closes settings modal', async ({ page }) => {
        const settingsModal = page.locator('#settings-modal');
        await expect(settingsModal).toHaveClass(/hidden/);

        await page.keyboard.press('c');
        await expect(settingsModal).not.toHaveClass(/hidden/);

        await page.keyboard.press('Escape');
        await expect(settingsModal).toHaveClass(/hidden/);
    });

    test('allows task reordering via drag and drop', async ({ page }) => {
        await page.locator('#task-input').click();
        await page.locator('#task-input').fill('Task 1');
        await page.locator('#task-input').press('Enter');
        await expect(page.locator('.task-item')).toHaveCount(1);

        await page.locator('#task-input').click();
        await page.locator('#task-input').fill('Task 2');
        await page.locator('#task-input').press('Enter');
        await expect(page.locator('.task-item')).toHaveCount(2);

        const tasks = page.locator('.task-item');
        await expect(tasks.nth(0)).toContainText('Task 1');
        await expect(tasks.nth(1)).toContainText('Task 2');

        await page.evaluate(() => {
            const items = document.querySelectorAll('.task-item');
            if (items.length >= 2) {
                items[1].dispatchEvent(new Event('dragstart', { bubbles: true }));
                items[0].dispatchEvent(new Event('drop', { bubbles: true }));
                items[1].dispatchEvent(new Event('dragend', { bubbles: true }));
            }
        });
        await expect(page.locator('.task-item').nth(0)).toContainText('Task 2');
        await expect(page.locator('.task-item').nth(1)).toContainText('Task 1');
    });


    test('updates favicon when switching modes', async ({ page }) => {
        const initialFavicon = await page.locator("link[rel~='icon']").getAttribute('href');
        expect(initialFavicon).toContain('data:image/svg+xml');

        await page.click('button[data-mode="shortBreak"]');
        const breakFavicon = await page.locator("link[rel~='icon']").getAttribute('href');

        expect(breakFavicon).not.toBe(initialFavicon);
        expect(decodeURIComponent(breakFavicon ?? '')).toContain('#38858a');
    });

    test('attempts Picture-in-Picture when supported', async ({ page }) => {
        await page.addInitScript(() => {
            window.__pipCalled = false;
            window.__pipError = null;
            const mockPiP = {
                requestWindow: async () => {
                    window.__pipCalled = true;
                    const pipDoc = document.implementation.createHTMLDocument('PiP');
                    return {
                        document: pipDoc,
                        closed: false,
                        addEventListener: () => { },
                        close: () => { },
                    };
                }
            };
            Object.defineProperty(window, 'documentPictureInPicture', {
                value: mockPiP,
                configurable: true,
                writable: true
            });
        });

        await page.reload();
        await expect(page.locator('#pip-btn')).toBeVisible();
        await page.click('#pip-btn');
        await page.waitForFunction(() => window.__pipCalled === true, { timeout: 5000 });
        await expect(page.evaluate(() => window.__pipCalled)).resolves.toBe(true);
    });

    test('syncs Light Mode theme into Picture-in-Picture window', async ({ page }) => {
        await page.addInitScript(() => {
            window.__pipWindow = null;
            const mockPiP = {
                requestWindow: async () => {
                    const pipDoc = document.implementation.createHTMLDocument('PiP');
                    const pipWin = {
                        document: pipDoc,
                        closed: false,
                        addEventListener: () => { },
                        close: () => { pipWin.closed = true; },
                    };
                    window.__pipWindow = pipWin;
                    return pipWin;
                }
            };
            Object.defineProperty(window, 'documentPictureInPicture', {
                value: mockPiP,
                configurable: true,
                writable: true
            });
        });

        await page.reload();
        await page.click('#settings-btn');
        await page.locator('#setting-darkMode + .slider').scrollIntoViewIfNeeded();
        await page.locator('#setting-darkMode + .slider').click();
        await page.click('#save-settings-btn');
        await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

        await page.click('#pip-btn');
        await page.waitForFunction(
            () => window.__pipWindow?.document.documentElement.getAttribute('data-theme') === 'light',
            { timeout: 5000 }
        );
    });

    test('creates task with category and shows category badge', async ({ page }) => {
        // Can create with Quick Add directly
        await page.locator('#task-input').fill('Finish report');
        await page.locator('#task-input').press('Enter');

        const taskItem = page.locator('.task-item').first();
        await expect(taskItem).toBeVisible();
        await expect(taskItem).toContainText('Finish report');
        await expect(taskItem.locator('.task-category-badge')).toContainText('General');
    });

    test('switches task category using inline category picker popover', async ({ page }) => {
        await page.locator('#task-input').fill('Code review task');
        await page.locator('#task-input').press('Enter');

        const taskItem = page.locator('.task-item').first();
        const badge = taskItem.locator('.task-category-badge');
        await expect(badge).toContainText('General');

        // Click badge to open popover
        await badge.click();
        const popover = page.locator('.category-picker-popover');
        await expect(popover).toBeVisible();

        // Select 'Work'
        await popover.locator('.category-picker-item', { hasText: 'Work' }).click();
        await expect(popover).not.toBeVisible();
        await expect(badge).toContainText('Work');
    });

    test('filters task list when clicking category filter pills', async ({ page }) => {
        // Click Work filter first, then add task -> auto inherits Work
        await page.locator('button.category-filter-btn[data-category-id="cat_work"]').click();
        await page.locator('#task-input').fill('Work Task');
        await page.locator('#task-input').press('Enter');

        // Click Study filter, then add task -> auto inherits Study
        await page.locator('button.category-filter-btn[data-category-id="cat_study"]').click();
        await page.locator('#task-input').fill('Study Task');
        await page.locator('#task-input').press('Enter');

        // Only Study task visible currently
        await expect(page.locator('.task-item')).toHaveCount(1);
        await expect(page.locator('.task-item').first()).toContainText('Study Task');

        // Click Work filter
        await page.locator('button.category-filter-btn[data-category-id="cat_work"]').click();
        await expect(page.locator('.task-item')).toHaveCount(1);
        await expect(page.locator('.task-item').first()).toContainText('Work Task');

        // Click All filter
        await page.locator('button.category-filter-btn', { hasText: 'All' }).click();
        await expect(page.locator('.task-item')).toHaveCount(2);
    });

    test('adds a new custom category through category modal with live preview', async ({ page }) => {
        await page.locator('.category-filter-add-btn').click();
        const categoryModal = page.locator('#category-modal');
        await expect(categoryModal).not.toHaveClass(/hidden/);

        // Check Live Preview updates
        const previewBadge = page.locator('#category-preview-badge');
        await expect(previewBadge).toContainText('New Category');

        await page.locator('#category-name-input').fill('Design Project');
        await expect(previewBadge).toContainText('Design Project');

        await page.locator('#category-save-btn').click();

        await expect(categoryModal).toHaveClass(/hidden/);
        await expect(page.locator('button.category-filter-btn', { hasText: 'Design Project' })).toBeVisible();
    });

    test('archives task, opens archive modal, searches, restores task, and permanently deletes task', async ({ page }) => {
        // Add a task
        await page.locator('#task-input').fill('Task to Archive');
        await page.locator('#task-input').press('Enter');
        await expect(page.locator('.task-item')).toHaveCount(1);
        await expect(page.locator('.task-item').first()).toContainText('Task to Archive');

        // Check initial badge on header
        const badge = page.locator('#archive-count-badge');
        await expect(badge).toHaveText('0');

        // Click Archive button on active task item
        const archiveBtn = page.locator('.task-item').first().locator('.archive-btn');
        await expect(archiveBtn).toBeVisible();
        await archiveBtn.click();

        // Task disappears from active list
        await expect(page.locator('.task-item')).toHaveCount(0);

        // Badge updates to 1
        await expect(badge).toHaveText('1');

        // Category filter should NOT contain an 'Archived' button
        await expect(page.locator('button.category-filter-btn[data-category-id="archived"]')).toHaveCount(0);

        // Open archive modal via #open-archive-btn
        const openArchiveBtn = page.locator('#open-archive-btn');
        await openArchiveBtn.click();

        const archiveModal = page.locator('#archive-modal');
        await expect(archiveModal).not.toHaveClass(/hidden/);

        // Check task is inside modal
        const archivedItem = archiveModal.locator('.archive-task-item').first();
        await expect(archivedItem).toBeVisible();
        await expect(archivedItem).toContainText('Task to Archive');

        // Test search filter in modal
        const searchInput = page.locator('#archive-search-input');
        await searchInput.fill('NonExistent');
        await expect(archiveModal.locator('.archive-task-item')).toHaveCount(0);
        await expect(archiveModal.locator('.archive-empty-state')).toBeVisible();

        await searchInput.fill('Task to Archive');
        await expect(archiveModal.locator('.archive-task-item')).toHaveCount(1);

        // Test Restore
        const restoreBtn = archivedItem.locator('.restore-btn');
        await restoreBtn.click();

        // Inside modal it should now be empty
        await expect(archiveModal.locator('.archive-task-item')).toHaveCount(0);
        await expect(badge).toHaveText('0');

        // Close modal
        await page.locator('#close-archive-btn').click();
        await expect(archiveModal).toHaveClass(/hidden/);

        // Task is back in active list!
        await expect(page.locator('.task-item')).toHaveCount(1);
        await expect(page.locator('.task-item').first()).toContainText('Task to Archive');

        // Archive again to test Permanent Delete
        await page.locator('.task-item').first().locator('.archive-btn').click();
        await expect(badge).toHaveText('1');

        // Open modal
        await openArchiveBtn.click();
        await expect(archiveModal).not.toHaveClass(/hidden/);

        // Click Permanent Delete
        const confirmDialog = page.locator('#confirm-modal');
        await archiveModal.locator('.delete-permanent-btn').first().click();
        await expect(confirmDialog).not.toHaveClass(/hidden/);
        await page.locator('#confirm-ok-btn').click();

        // Task should be permanently deleted from modal
        await expect(archiveModal.locator('.archive-task-item')).toHaveCount(0);
        await expect(badge).toHaveText('0');
        await expect(archiveModal.locator('.archive-empty-state')).toContainText('No archived tasks yet.');

        // Close modal and verify active list is also empty
        await page.locator('#close-archive-btn').click();
        await expect(page.locator('.task-item')).toHaveCount(0);
    });

    test('blocks keyboard shortcuts when confirm modal is visible', async ({ page }) => {
        const mainBtn = page.locator('#main-btn');
        await expect(mainBtn).toHaveText('Start');

        // Add a task and archive it
        await page.locator('#task-input').fill('Task to Confirm');
        await page.locator('#task-input').press('Enter');
        await page.locator('.task-item').first().locator('.archive-btn').click();

        // Open archive modal and trigger permanent delete confirm modal
        await page.locator('#open-archive-btn').click();
        await page.locator('#archive-modal .delete-permanent-btn').first().click();

        const confirmDialog = page.locator('#confirm-modal');
        await expect(confirmDialog).not.toHaveClass(/hidden/);

        // Press Space while confirm dialog is open -> timer should NOT start
        await page.keyboard.press(' ');
        await expect(mainBtn).toHaveText('Start');

        // Press Escape -> dismiss confirm modal
        await page.keyboard.press('Escape');
        await expect(confirmDialog).toHaveClass(/hidden/);

        // Close archive modal
        await page.locator('#close-archive-btn').click();
    });

    test('sanitizes category names to prevent XSS injection', async ({ page }) => {
        await page.locator('.category-filter-add-btn').click();
        const categoryModal = page.locator('#category-modal');
        await expect(categoryModal).not.toHaveClass(/hidden/);

        // Enter malicious XSS payload in category name (under 30 char limit)
        const xssPayload = '<img src=x onerror=xss=1>';
        await page.locator('#category-name-input').fill(xssPayload);
        await page.locator('#category-save-btn').click();
        await expect(categoryModal).toHaveClass(/hidden/);

        // Check window.xss was never evaluated
        const isXssTriggered = await page.evaluate(() => window.xss === 1);
        expect(isXssTriggered).toBe(false);

        // Verify category button displays escaped payload as text
        const catBtn = page.locator('button.category-filter-btn', { hasText: xssPayload });
        await expect(catBtn).toBeVisible();

        // Create task under this category
        await catBtn.click();
        await page.locator('#task-input').fill('Task under XSS category');
        await page.locator('#task-input').press('Enter');

        const taskItem = page.locator('.task-item').first();
        await expect(taskItem).toBeVisible();
        const badge = taskItem.locator('.task-category-badge');
        await expect(badge).toBeVisible();

        // Ensure XSS was not triggered during task rendering
        const isXssStillTriggered = await page.evaluate(() => window.xss === 1);
        expect(isXssStillTriggered).toBe(false);
    });

    test('shows inline error on duplicate category name without alert', async ({ page }) => {
        let dialogTriggered = false;
        page.on('dialog', async dialog => {
            dialogTriggered = true;
            await dialog.dismiss();
        });

        await page.locator('.category-filter-add-btn').click();
        await page.locator('#category-name-input').fill('Work');
        await page.locator('#category-save-btn').click();

        expect(dialogTriggered).toBe(false);
        await expect(page.locator('#category-error-msg')).toBeVisible();
        await expect(page.locator('#category-error-msg')).toContainText('already exists');
    });

    test('activates newly added task when all previous tasks are archived', async ({ page }) => {
        await page.locator('#task-input').fill('First Task');
        await page.locator('#task-input').press('Enter');
        await page.locator('.task-item').first().locator('.archive-btn').click();

        await page.locator('#task-input').fill('Second Task');
        await page.locator('#task-input').press('Enter');
        await expect(page.locator('.task-item').first()).toHaveClass(/active/);
    });

    test('supports inline editing, validation, cancel/escape, focus restore, and persistence', async ({ page }) => {
        await page.locator('#task-input').fill('Write docs');
        await page.locator('#est-pomodoros-input').fill('2');
        await page.locator('#task-input').press('Enter');

        const firstTask = page.locator('.task-item').first();
        await expect(firstTask).toContainText('Write docs');
        await expect(firstTask).toContainText('0 / 2 pomodoros');

        // Enter edit mode and verify focus + initial values
        await firstTask.locator('[data-action="edit"]').click();
        const titleInput = firstTask.locator('.task-edit-title-input');
        const estInput = firstTask.locator('.task-edit-est-input');
        await expect(titleInput).toBeFocused();
        await expect(titleInput).toHaveValue('Write docs');
        await expect(estInput).toHaveValue('2');

        // Validation: empty title sets invalid class and aria-invalid
        await titleInput.fill('   ');
        await firstTask.locator('[data-action="save-edit"]').click();
        await expect(titleInput).toHaveClass(/invalid/);
        await expect(titleInput).toHaveAttribute('aria-invalid', 'true');

        // Typing clears invalid state
        await titleInput.fill('Write full docs');
        await expect(titleInput).not.toHaveClass(/invalid/);
        await expect(titleInput).not.toHaveAttribute('aria-invalid', 'true');

        // IME composing Enter does not submit early
        await estInput.fill('4');
        await titleInput.evaluate(el => {
            el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, isComposing: true }));
        });
        await expect(firstTask.locator('.task-edit-form')).toBeVisible();

        // Normal Enter saves and restores focus to edit button
        await titleInput.press('Enter');
        await expect(firstTask).toContainText('Write full docs');
        await expect(firstTask).toContainText('0 / 4 pomodoros');
        await expect(firstTask.locator('[data-action="edit"]')).toBeFocused();

        // Escape cancels edit without mutating task and restores focus
        await firstTask.locator('[data-action="edit"]').click();
        await firstTask.locator('.task-edit-title-input').fill('Should cancel');
        await firstTask.locator('.task-edit-title-input').press('Escape');
        await expect(firstTask).toContainText('Write full docs');
        await expect(firstTask.locator('[data-action="edit"]')).toBeFocused();

        // Persistence in localStorage (beforeEach clears storage on reload in this suite)
        const storedTasks = await page.evaluate(() => JSON.parse(localStorage.getItem('pomodoro_tasks') || '[]'));
        expect(storedTasks).toHaveLength(1);
        expect(storedTasks[0].title).toBe('Write full docs');
        expect(storedTasks[0].estPomodoros).toBe(4);
        expect(storedTasks[0].actualPomodoros).toBe(0);
    });
});


