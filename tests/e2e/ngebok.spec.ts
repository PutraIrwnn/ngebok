import { test, expect } from '@playwright/test';

const RANK_VALUES: Record<string, number[]> = {
  A: [1, 14],
  '2': [2],
  '3': [3],
  '4': [4],
  '5': [5],
  '6': [6],
  '7': [7],
  '8': [8],
  '9': [9],
  '10': [10],
  J: [11],
  Q: [12],
  K: [13],
};

function findFourCardRunIndicesFromLabels(labels: string[]): number[] | null {
  const parsed = labels.map((label, idx) => {
    if (label.startsWith('Joker')) {
      return { idx, suit: 'JOKER', rank: 'JOKER', isWild: true };
    }
    const isWild = label.includes('(Poh Wildcard)');
    const clean = label.replace(' (Poh Wildcard)', '');
    const [rank = '', suit = ''] = clean.split(' ');
    return { idx, suit, rank, isWild };
  });

  const wildIndices = parsed.filter((c) => c.isWild).map((c) => c.idx);

  for (const suit of ['SPADES', 'HEARTS', 'CLUBS', 'DIAMONDS']) {
    const suitCards = parsed.filter((c) => !c.isWild && c.suit === suit);
    for (let start = 1; start <= 11; start++) {
      const end = start + 3;
      const chosen: number[] = [];
      let wildUsed = 0;

      for (let v = start; v <= end; v++) {
        const match = suitCards.find(
          (c) =>
            !chosen.includes(c.idx) &&
            (RANK_VALUES[c.rank] ?? []).includes(v)
        );
        if (match) {
          chosen.push(match.idx);
        } else if (wildUsed < wildIndices.length) {
          chosen.push(wildIndices[wildUsed++]!);
        }
      }

      const naturalCount = chosen.filter(
        (i) => !parsed[i]?.isWild
      ).length;
      if (chosen.length === 4 && naturalCount >= 1) {
        return chosen;
      }
    }
  }

  return null;
}

test.describe('NGEBOK PC Web App E2E', () => {
  test('renders round table with zero scrollbars, zero hint/tip buttons, and plays Opening & normal turns cleanly', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    await page.goto('/');
    await page.waitForLoadState('networkidle');

    // 1. Verify Home Lobby
    await expect(page.getByTestId('home-screen')).toBeVisible();
    await page.getByTestId('player-name-input').fill('Bang Putra');
    await page.getByTestId('target-score-200').click();
    await page.getByTestId('bot-speed-cepat').click();
    await page.screenshot({ path: 'test-results/ngebok-home.png', fullPage: true });

    // Verify Home Leaderboard & Rules modals open and close cleanly
    await page.getByTestId('home-leaderboard-btn').click();
    await expect(page.getByTestId('leaderboard-modal')).toBeVisible();
    await page.getByTestId('close-leaderboard-btn').click();
    await expect(page.getByTestId('leaderboard-modal')).toBeHidden();

    await page.getByTestId('home-rules-btn').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('button', { name: 'Tutup panel aturan' }).click();

    await page.getByTestId('start-game-btn').click();

    // 2. Wait for deal animation to complete
    const dealOverlay = page.getByTestId('deal-overlay');
    await expect(dealOverlay).toBeVisible();
    await expect(dealOverlay).toBeHidden({ timeout: 6_000 });

    // 3. Verify NO hint/tip buttons exist (pure thinking mode!)
    await expect(page.getByTestId('hint-btn')).toHaveCount(0);
    await expect(page.getByTestId('select-all-in-btn')).toHaveCount(0);

    // 4. Verify table arena has NO vertical scrollbar
    const arenaOverflow = await page.getByTestId('table-arena').evaluate((el) => ({
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight,
    }));
    expect(arenaOverflow.scrollHeight).toBeLessThanOrEqual(arenaOverflow.clientHeight + 2);

    // 5. Verify 21 human cards and sort cycle
    const handButtons = page.getByTestId('human-hand').locator('button');
    await expect(handButtons).toHaveCount(21);

    const sortBtn = page.getByTestId('sort-hand-btn');
    await expect(sortBtn).toContainText('Acak');
    await sortBtn.click();
    await expect(sortBtn).toContainText('Kembang');

    // 6. Wait for bots to start opening proactively during OPENING phase
    await page.waitForFunction(
      () => {
        const hasBotMeld = document.querySelectorAll('[data-testid^="meld-"]').length > 0;
        const tickerText = document.querySelector('[data-testid="activity-ticker"]')?.textContent ?? '';
        return hasBotMeld || tickerText.includes('BUTE') || tickerText.includes('buka seri');
      },
      { timeout: 6_000 }
    );

    // 7. Regression check: illegal human action MUST show feedback banner and NEVER crash to blank screen!
    const labels = await handButtons.evaluateAll((els) =>
      els.map((el) => el.getAttribute('aria-label') ?? '')
    );
    const runIndices = findFourCardRunIndicesFromLabels(labels);

    if (runIndices) {
      // Clicking Bute when human actually has a valid opening run triggers a rule error
      await page.getByTestId('declare-bute-btn').click();
      await expect(page.getByTestId('feedback-banner')).toContainText('tidak boleh Bute');
      await expect(page.getByTestId('human-hand')).toBeVisible();

      for (const idx of runIndices) {
        await handButtons.nth(idx).click();
      }
      await page.getByTestId('open-run-btn').click();

      const placementBtn = page.locator('[data-testid^="placement-choice-"]').first();
      if (await placementBtn.isVisible().catch(() => false)) {
        await placementBtn.click();
      }
      expect(await handButtons.count()).toBe(17);
    } else {
      // Selecting 4 cards when no valid run exists triggers a rule error without crashing
      await handButtons.nth(0).click();
      await handButtons.nth(1).click();
      await handButtons.nth(2).click();
      await handButtons.nth(3).click();
      await page.getByTestId('open-run-btn').click();
      await expect(page.getByTestId('feedback-banner')).toContainText('tidak sah');
      await expect(page.getByTestId('human-hand')).toBeVisible();

      await page.getByTestId('declare-bute-btn').click();
    }

    // 8. Wait for all bots to finish opening and reach PLAYING or ROUND_OVER
    await page.waitForFunction(
      () => {
        const hasRoundOver = !!document.querySelector('[data-testid="next-round-btn"]');
        const hasDiscardBtn = !!document.querySelector('[data-testid="discard-dead-btn"]');
        return hasRoundOver || hasDiscardBtn;
      },
      { timeout: 15_000 }
    );

    // 9. Verify table arena still has NO vertical scrollbar after opening melds are laid down!
    const postOpenOverflow = await page.getByTestId('table-arena').evaluate((el) => ({
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight,
    }));
    expect(postOpenOverflow.scrollHeight).toBeLessThanOrEqual(
      postOpenOverflow.clientHeight + 2
    );

    // 10. Capture round table screenshot
    await page.screenshot({ path: 'test-results/ngebok-desktop.png', fullPage: true });

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('renders clean mobile (390x844) and tablet (820x1024) layouts with zero horizontal overflow and 44px tap targets', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    // 0. Android Landscape Home Lobby (844x390) fits primary CTA above the fold with zero fullscreen toast triggers
    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await expect(page.getByTestId('home-screen')).toBeVisible();
    await expect(page.getByTestId('landscape-fullscreen-btn')).toHaveCount(0);
    await expect(page.getByTestId('home-orientation-btn')).toBeVisible();
    await expect(page.getByTestId('home-orientation-btn')).toContainText('Portrait');
    const landStartBox = await page.getByTestId('start-game-btn').boundingBox();
    expect(landStartBox).not.toBeNull();
    expect(landStartBox!.y + landStartBox!.height).toBeLessThanOrEqual(392);
    await page.screenshot({ path: 'test-results/ngebok-landscape-home.png', fullPage: true });

    // 1. Mobile Home Lobby (390x844)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(100);

    await expect(page.getByTestId('home-screen')).toBeVisible();
    await expect(page.getByTestId('home-orientation-btn')).toBeVisible();
    await expect(page.getByTestId('home-orientation-btn')).toContainText('Landscape');
    const mobileHomeOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(mobileHomeOverflow.scrollWidth).toBeLessThanOrEqual(mobileHomeOverflow.innerWidth);

    const startBtnBox = await page.getByTestId('start-game-btn').boundingBox();
    expect(startBtnBox).not.toBeNull();
    expect(startBtnBox!.height).toBeGreaterThanOrEqual(44);

    await page.getByTestId('bot-speed-cepat').click();
    await page.screenshot({ path: 'test-results/ngebok-mobile-home.png', fullPage: true });

    // 2. Mobile Game Table (390x844)
    await page.getByTestId('start-game-btn').click();
    const dealOverlay = page.getByTestId('deal-overlay');
    await expect(dealOverlay).toBeVisible();
    await expect(dealOverlay).toBeHidden({ timeout: 6_000 });

    const handButtons = page.getByTestId('human-hand').locator('button');
    await expect(handButtons).toHaveCount(21);

    const mobileTableOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(mobileTableOverflow.scrollWidth).toBeLessThanOrEqual(mobileTableOverflow.innerWidth);

    for (const id of ['home-btn', 'sort-hand-btn', 'leaderboard-btn', 'rules-btn', 'declare-bute-btn', 'game-orientation-btn']) {
      const box = await page.getByTestId(id).boundingBox();
      expect(box, `Missing boundingBox for ${id}`).not.toBeNull();
      expect(box!.height, `${id} height < 44px on mobile`).toBeGreaterThanOrEqual(44);
    }

    // Wait briefly so bots open melds on mobile view as well
    await page.waitForFunction(
      () =>
        document.querySelectorAll('[data-testid^="meld-"]').length > 0 ||
        (document.querySelector('[data-testid="activity-ticker"]')?.textContent ?? '').includes('BUTE'),
      { timeout: 6_000 }
    );
    await page.screenshot({ path: 'test-results/ngebok-mobile-table.png', fullPage: true });

    // Confirm redundant portrait nag banner is gone and clean header orientation toggle shows 'Landscape'
    await expect(page.getByTestId('portrait-landscape-banner')).toHaveCount(0);
    await expect(page.getByTestId('game-orientation-btn')).toBeVisible();
    await expect(page.getByTestId('game-orientation-btn')).toContainText('Landscape');

    // Check mobile modal fits without horizontal overflow
    await page.getByTestId('leaderboard-btn').click();
    await expect(page.getByTestId('leaderboard-modal')).toBeVisible();
    const modalOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(modalOverflow.scrollWidth).toBeLessThanOrEqual(modalOverflow.innerWidth);
    await page.getByTestId('close-leaderboard-btn').click();

    // 3. Android Mobile Landscape (844x390) - single-screen oval tabletop & 1-row 21-card hand
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForTimeout(200);
    await expect(page.getByTestId('portrait-landscape-banner')).toBeHidden();
    await expect(page.getByTestId('game-orientation-btn')).toBeVisible();
    await expect(page.getByTestId('game-orientation-btn')).toContainText('Portrait');

    const landOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      scrollHeight: document.documentElement.scrollHeight,
      innerHeight: window.innerHeight,
    }));
    expect(landOverflow.scrollWidth).toBeLessThanOrEqual(landOverflow.innerWidth);
    expect(landOverflow.scrollHeight).toBeLessThanOrEqual(landOverflow.innerHeight + 2);

    const leftSeatBox = await page.getByTestId('seat-p2').boundingBox();
    const rightSeatBox = await page.getByTestId('seat-p4').boundingBox();
    const arenaBox = await page.getByTestId('table-arena').boundingBox();
    expect(leftSeatBox && rightSeatBox && arenaBox).toBeTruthy();
    expect(leftSeatBox!.x + leftSeatBox!.width).toBeLessThanOrEqual(arenaBox!.x + 4);
    expect(rightSeatBox!.x).toBeGreaterThanOrEqual(arenaBox!.x + arenaBox!.width - 4);

    // Confirm all 21 cards fit on 1 row in mobile landscape without vertical bloat
    const handRailBox = await page.getByTestId('human-hand').boundingBox();
    expect(handRailBox).not.toBeNull();
    expect(handRailBox!.height).toBeLessThanOrEqual(92);

    // Confirm Emote popover opens unclipped on Android Landscape and displays Emote bubble
    await page.getByTestId('emote-picker-toggle-btn').click();
    const emotePopover = page.getByTestId('emote-picker-popover');
    await expect(emotePopover).toBeVisible();
    const popoverBox = await emotePopover.boundingBox();
    expect(popoverBox).not.toBeNull();
    expect(popoverBox!.y).toBeGreaterThanOrEqual(0);
    expect(popoverBox!.y + popoverBox!.height).toBeLessThanOrEqual(390);
    expect(popoverBox!.x + popoverBox!.width).toBeLessThanOrEqual(844);
    await page.getByTestId('emote-send-laugh').click();
    await expect(page.getByTestId('seat-emote-p1')).toBeVisible();

    await page.screenshot({ path: 'test-results/ngebok-android-landscape.png', fullPage: true });

    // 4. Tablet Tabletop (820x1024)
    await page.setViewportSize({ width: 820, height: 1024 });
    await page.waitForTimeout(200);
    const tabletOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(tabletOverflow.scrollWidth).toBeLessThanOrEqual(tabletOverflow.innerWidth);
    await page.screenshot({ path: 'test-results/ngebok-tablet-table.png', fullPage: true });

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('Always lands on Beranda even with ?addfriend URL and lets users freely switch ProfileModal tabs', async ({
    page,
  }) => {
    await page.goto('/?addfriend=NGB-B9X2K&name=Budi');

    // Should land cleanly on Beranda, not auto-hijacked by Friends tab, and strip ?addfriend= from URL
    await expect(page.getByTestId('home-screen')).toBeVisible();
    await expect(page.getByTestId('profile-modal')).toHaveCount(0);
    await expect(page.getByTestId('pending-friend-link-banner')).toBeVisible();
    await expect.poll(() => page.url()).not.toContain('addfriend=');

    // Create an account and confirm all ProfileModal tabs remain selectable without bouncing back to Friends
    await page.getByTestId('profile-btn').click();
    await expect(page.getByTestId('profile-modal')).toBeVisible();
    await page.getByTestId('profile-create-username').fill('putra_owner');
    await page.getByTestId('profile-create-displayname').fill('Putra Owner');
    await page.getByTestId('profile-create-submit').click();
    await expect(page.getByTestId('toggle-owner-panel-btn')).toBeVisible();

    await page.getByTestId('profile-tab-friends').click();
    await expect(page.getByPlaceholder('User ID (NGB-7K4M2), @username, atau Link')).toBeVisible();

    await page.getByTestId('profile-tab-account').click();
    await expect(page.getByTestId('toggle-owner-panel-btn')).toBeVisible();

    await page.getByTestId('profile-tab-create').click();
    await expect(page.getByTestId('profile-create-submit')).toBeVisible();

    await page.getByTestId('profile-tab-switch').click();
    await expect(page.getByText(/• @putra_owner •/)).toBeVisible();

    await page.getByTestId('profile-tab-account').click();
    await expect(page.getByTestId('toggle-owner-panel-btn')).toBeVisible();

    // Closing and re-opening via profile button should land on Profil Saya, never forced back to Friends
    await page.getByTestId('close-profile-btn').click();
    await page.getByTestId('open-pending-friend-btn').click();
    await expect(page.getByPlaceholder('User ID (NGB-7K4M2), @username, atau Link')).toHaveValue(/addfriend=NGB-B9X2K/);
    await page.getByTestId('profile-tab-account').click();
    await expect(page.getByTestId('toggle-owner-panel-btn')).toBeVisible();
    await page.getByTestId('close-profile-btn').click();

    await page.getByTestId('profile-btn').click();
    await expect(page.getByTestId('toggle-owner-panel-btn')).toBeVisible();
  });

  test('Restores active Solo match directly after APK/page close & shows opponent chat bubbles unclipped on Android portrait', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');

    await page.getByTestId('bot-speed-cepat').click();
    await page.getByTestId('solo-difficulty-extreme').click();
    await page.getByTestId('start-game-btn').click();

    const dealOverlay = page.getByTestId('deal-overlay');
    await expect(dealOverlay).toBeVisible();
    await expect(dealOverlay).toBeHidden({ timeout: 6_000 });
    await expect(page.getByTestId('human-hand').locator('button')).toHaveCount(21);

    // Wait briefly for an Extreme bot (e.g. Yoga) taunt bubble, and verify if visible it sits below the header unclipped
    const botEmote = page.locator('[data-testid^="seat-emote-p2"], [data-testid^="seat-emote-p3"], [data-testid^="seat-emote-p4"]').first();
    const appeared = await botEmote.waitFor({ state: 'visible', timeout: 5_000 }).then(() => true).catch(() => false);
    if (appeared) {
      const box = await botEmote.boundingBox();
      const seatBox = await page.getByTestId('seat-p2').boundingBox();
      expect(box && seatBox).toBeTruthy();
      // Should appear below the opponent seat row (not upward behind the header!) and stay inside 390px width
      expect(box!.y).toBeGreaterThanOrEqual(seatBox!.y + seatBox!.height - 2);
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(390);
    }

    // Single tomato button on player's side -> tap opponent seat -> flying tomato + splat stain with zero overflow
    await expect(page.getByTestId('throw-tomato-p2')).toHaveCount(0);
    await page.getByTestId('tomato-mode-btn').click();
    await expect(page.getByTestId('tomato-aim-banner')).toBeVisible();
    await page.getByTestId('throw-tomato-p2').click();
    await expect(page.getByTestId('tomato-aim-banner')).toBeHidden();
    await expect(page.getByTestId('tomato-splat-p2')).toBeVisible({ timeout: 4_000 });
    const portraitOverflow = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(portraitOverflow).toBeLessThanOrEqual(390);

    // Simulate closing/reopening APK via full navigation back to root '/'
    await page.goto('/');
    await expect(page.getByTestId('deal-overlay')).toBeHidden();
    await expect(page.getByTestId('home-screen')).toHaveCount(0);
    await expect(page.getByTestId('human-hand')).toBeVisible();
    await expect(page.getByTestId('human-hand').locator('button').first()).toBeVisible();

    // Visible Exit button works directly on Android Portrait -> Save & Go Home preserves resume button, Abandon clears it
    await page.getByTestId('home-btn').click();
    await expect(page.getByTestId('leave-game-modal')).toBeVisible();
    await page.getByTestId('leave-save-home-btn').click();
    await expect(page.getByTestId('home-screen')).toBeVisible();
    await expect(page.getByTestId('resume-game-btn')).toBeVisible();

    await page.getByTestId('resume-game-btn').click();
    await page.getByTestId('home-btn').click();
    await page.getByTestId('leave-abandon-solo-btn').click();
    await expect(page.getByTestId('home-screen')).toBeVisible();
    await expect(page.getByTestId('resume-game-btn')).toHaveCount(0);
  });
});
