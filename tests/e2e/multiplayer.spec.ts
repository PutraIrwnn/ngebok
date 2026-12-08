import { spawn, type ChildProcess } from 'node:child_process';
import { test, expect } from '@playwright/test';

const TEST_WS_PORT = 3099;
const TEST_WS_URL = `ws://127.0.0.1:${TEST_WS_PORT}/ws`;

async function waitForHealth(url: string, timeoutMs = 6000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry until ready
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

test.describe('NGEBOK Online Multiplayer E2E', () => {
  let serverProc: ChildProcess | null = null;

  test.beforeAll(async () => {
    serverProc = spawn('node', ['dist-server/server.cjs'], {
      env: {
        ...process.env,
        NODE_ENV: 'production',
        HOST: '127.0.0.1',
        PORT: String(TEST_WS_PORT),
      },
      stdio: 'ignore',
    });
    await waitForHealth(`http://127.0.0.1:${TEST_WS_PORT}/health`);
  });

  test.afterAll(async () => {
    if (serverProc && !serverProc.killed) {
      serverProc.kill('SIGTERM');
    }
  });

  test('allows 2 real browser clients to create/join a room, rotate seats, deal 21 cards, and sync moves', async ({
    browser,
  }) => {
    const hostContext = await browser.newContext();
    const guestContext = await browser.newContext();
    const hostPage = await hostContext.newPage();
    const guestPage = await guestContext.newPage();

    const errors: string[] = [];
    for (const p of [hostPage, guestPage]) {
      p.on('pageerror', (err) => errors.push(err.message));
      p.on('console', (msg) => {
        if (msg.type() === 'error') errors.push(msg.text());
      });
    }

    // Host creates room
    await hostPage.goto('/');
    await hostPage.getByTestId('tab-online-btn').click();
    await hostPage.getByTestId('player-name-input').fill('HostPutra');
    await hostPage.getByTestId('bot-speed-cepat').click();
    await hostPage.getByRole('button', { name: 'Atur Server WS' }).click();
    await hostPage.getByTestId('ws-url-input').fill(TEST_WS_URL);
    await hostPage.getByTestId('create-room-btn').click();

    await expect(hostPage.getByTestId('online-waiting-room')).toBeVisible();
    const roomCode = (await hostPage.getByTestId('online-room-code').textContent())?.trim() ?? '';
    expect(roomCode).toHaveLength(5);

    // Guest joins using the room code
    await guestPage.goto('/');
    await guestPage.getByTestId('tab-online-btn').click();
    await guestPage.getByTestId('player-name-input').fill('GuestDewi');
    await guestPage.getByRole('button', { name: 'Atur Server WS' }).click();
    await guestPage.getByTestId('ws-url-input').fill(TEST_WS_URL);
    await guestPage.getByTestId('join-room-input').fill(roomCode);
    await guestPage.getByTestId('join-room-btn').click();

    await expect(guestPage.getByTestId('online-waiting-room')).toBeVisible();
    await expect(hostPage.getByTestId('lobby-seat-p2')).toContainText('GuestDewi');

    // Host toggles Squad Tongkrongan (Extreme bots: Hazri/Yoga/Ikwan/Rizky) for remaining seats
    await hostPage.getByTestId('lobby-botmode-tongkrongan').click();
    await expect(guestPage.getByTestId('lobby-botmode-badge')).toContainText('Squad Tongkrongan');

    // Host starts match (2 humans + 2 Tongkrongan bots)
    await hostPage.getByTestId('online-start-match-btn').click();

    await expect(hostPage.getByTestId('online-room-badge')).toContainText(roomCode);
    await expect(guestPage.getByTestId('online-room-badge')).toContainText(roomCode);

    // Wait for deal animation to complete on both screens
    await expect(hostPage.getByTestId('deal-overlay')).toBeHidden({ timeout: 6000 });
    await expect(guestPage.getByTestId('deal-overlay')).toBeHidden({ timeout: 6000 });

    // Both receive 21 real playable cards in their bottom hand dock
    await expect(hostPage.getByTestId('human-hand').locator('button')).toHaveCount(21);
    await expect(guestPage.getByTestId('human-hand').locator('button')).toHaveCount(21);

    // Verify clockwise seat rotation: Guest (p2) sees HostPutra on their Right seat (p1)
    await expect(guestPage.getByTestId('seat-p1')).toContainText('HostPutra');
    await expect(hostPage.getByTestId('seat-p2')).toContainText('GuestDewi');

    // Opponent seats have NO individual tomato buttons until the single player-side button is clicked
    await expect(hostPage.getByTestId('throw-tomato-p2')).toHaveCount(0);

    // Host clicks their single tomato button -> target mode activates -> clicks Guest profile -> splat stain & bubble sync
    await hostPage.getByTestId('tomato-mode-btn').click();
    await expect(hostPage.getByTestId('tomato-aim-banner')).toBeVisible();
    await hostPage.getByTestId('throw-tomato-p2').click();
    await expect(hostPage.getByTestId('tomato-aim-banner')).toBeHidden();
    await expect(guestPage.getByTestId('seat-emote-p2')).toContainText('Kena tomat HostPutra!', {
      timeout: 4000,
    });
    await expect(hostPage.getByTestId('tomato-splat-p2')).toBeVisible();
    await expect(guestPage.getByTestId('tomato-splat-p2')).toBeVisible();

    // Verify Voice Controls (Speaker & Mic/PTT toggle) render cleanly
    await expect(hostPage.getByTestId('voice-controls')).toBeVisible();
    await expect(hostPage.getByTestId('voice-mic-mode-btn')).toContainText('Mic Mati');
    await hostPage.getByTestId('voice-speaker-btn').click();
    await hostPage.getByTestId('voice-speaker-btn').click();

    // Host sends Emote -> synced bubble appears on BOTH Host's dock & Guest's p1 seat
    await hostPage.getByTestId('emote-picker-toggle-btn').click();
    await expect(hostPage.getByTestId('emote-picker-popover')).toBeVisible();
    await hostPage.getByTestId('emote-send-laugh').click();

    await expect(hostPage.getByTestId('seat-emote-p1')).toContainText('Wkwk!');
    await expect(guestPage.getByTestId('seat-emote-p1')).toContainText('Wkwk!');

    // Guest types free text chat -> bubble appears above Guest seat on BOTH Host & Guest
    await guestPage.getByTestId('quick-chat-toggle-btn').click();
    await guestPage.getByTestId('quick-chat-input').fill('Gas terus bang!');
    await guestPage.getByTestId('quick-chat-send-btn').click();
    await expect(hostPage.getByTestId('seat-emote-p2')).toContainText('Gas terus bang!');
    await expect(guestPage.getByTestId('seat-emote-p2')).toContainText('Gas terus bang!');

    await guestPage.screenshot({ path: 'test-results/ngebok-multiplayer.png', fullPage: true });

    // Check Android Landscape (844x390) multiplayer view keeps voice bar & hand crisp
    await guestPage.setViewportSize({ width: 844, height: 390 });
    await guestPage.waitForTimeout(150);
    const landOverflow = await guestPage.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(landOverflow.scrollWidth).toBeLessThanOrEqual(landOverflow.innerWidth);
    await guestPage.screenshot({
      path: 'test-results/ngebok-multiplayer-mobile-land.png',
      fullPage: true,
    });

    // Reloading mid-match (simulating Android app switch/kill) seamlessly reconnects into active GAME (not bounced to HOME)
    await guestPage.reload({ waitUntil: 'networkidle' });
    await expect(guestPage.getByTestId('online-room-badge')).toContainText(roomCode, {
      timeout: 8000,
    });
    await expect(guestPage.getByTestId('home-screen')).toHaveCount(0);
    await expect(guestPage.getByTestId('deal-overlay')).toBeHidden({ timeout: 6000 });
    await expect(guestPage.getByTestId('human-hand').locator('button')).toHaveCount(21);

    expect(errors).toEqual([]);

    await hostContext.close();
    await guestContext.close();
  });

  test('allows inspecting player profile and sending/accepting Add Friend directly inside Online Room', async ({
    browser,
  }) => {
    const hostContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const guestContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const hostPage = await hostContext.newPage();
    const guestPage = await guestContext.newPage();

    // Create Host account
    await hostPage.goto('/');
    await hostPage.getByTestId('profile-btn').click();
    await hostPage.getByTestId('profile-create-username').fill('host_room99');
    await hostPage.getByTestId('profile-create-displayname').fill('HostRoom');
    await hostPage.getByTestId('profile-create-submit').click();
    await hostPage.getByTestId('close-profile-btn').click();

    // Create Guest account with Bio
    await guestPage.goto('/');
    await guestPage.getByTestId('profile-btn').click();
    await guestPage.getByTestId('profile-create-username').fill('guest_room99');
    await guestPage.getByTestId('profile-create-displayname').fill('GuestRoom');
    await guestPage.getByPlaceholder('misal: Anti Bute, Spesialis Kembar').fill('Spesialis Seri Panjang');
    await guestPage.getByTestId('profile-create-submit').click();
    await guestPage.getByTestId('close-profile-btn').click();

    // Host creates Online Room on TEST_WS_URL
    await hostPage.getByTestId('tab-online-btn').click();
    await hostPage.getByRole('button', { name: 'Atur Server WS' }).click();
    await hostPage.getByTestId('ws-url-input').fill(TEST_WS_URL);
    await hostPage.getByTestId('create-room-btn').click();
    const roomCodeEl = hostPage.getByTestId('online-room-code');
    await expect(roomCodeEl).toBeVisible({ timeout: 8000 });
    const roomCode = (await roomCodeEl.textContent())!.trim();

    // Guest joins room on TEST_WS_URL
    await guestPage.getByTestId('tab-online-btn').click();
    await guestPage.getByRole('button', { name: 'Atur Server WS' }).click();
    await guestPage.getByTestId('ws-url-input').fill(TEST_WS_URL);
    await guestPage.getByTestId('join-room-input').fill(roomCode);
    await guestPage.getByTestId('join-room-btn').click();
    await expect(guestPage.getByTestId('online-waiting-room')).toBeVisible({ timeout: 8000 });

    // Host sees Profil & Add Friend buttons on Guest's seat in lobby, opens Guest's profile modal & sends request
    await expect(hostPage.getByTestId('lobby-seat-add-friend-p2')).toBeVisible({ timeout: 5000 });
    await hostPage.getByTestId('lobby-seat-profile-p2').click();
    await expect(hostPage.getByTestId('friend-profile-modal')).toBeVisible();
    await expect(hostPage.getByTestId('friend-profile-modal')).toContainText('Spesialis Seri Panjang');
    await hostPage.getByTestId('friend-profile-add-btn').click();
    await expect(hostPage.getByTestId('friend-profile-modal')).toContainText('Batalkan', {
      timeout: 5000,
    });
    await hostPage.getByTestId('close-friend-profile-btn').click();

    // Guest receives live Accept button right on Host's seat in Room Lobby and confirms friendship
    await expect(guestPage.getByTestId('lobby-seat-accept-friend-p1')).toBeVisible({ timeout: 5000 });
    await guestPage.getByTestId('lobby-seat-accept-friend-p1').click();
    await expect(guestPage.getByTestId('lobby-seat-p1')).toContainText('Teman', { timeout: 5000 });

    await hostContext.close();
    await guestContext.close();
  });
});
