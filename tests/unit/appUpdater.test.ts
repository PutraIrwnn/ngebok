import { describe, expect, it } from 'vitest';
import { checkForAppUpdate, isRemoteVersionNewer } from '../../src/network/appUpdater';

describe('appUpdater: PWA Version Manifest Check', () => {
  it('detects newer remote buildId when currentBuildId differs', () => {
    expect(isRemoteVersionNewer({ version: '1.0.1', buildId: 'build-2' }, 'build-1')).toBe(true);
    expect(isRemoteVersionNewer({ version: '1.0.0', buildId: 'build-1' }, 'build-1')).toBe(false);
    expect(isRemoteVersionNewer({ version: '1.0.0', buildId: 'build-1' }, 'dev')).toBe(false);
    expect(isRemoteVersionNewer(null, 'build-1')).toBe(false);
  });

  it('fetches /version.json cleanly and reports updateAvailable when server buildId changes', async () => {
    const mockFetch = (async () =>
      new Response(JSON.stringify({ version: '1.0.2', buildId: 'build-999' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;

    const result = await checkForAppUpdate('build-100', mockFetch);
    expect(result.updateAvailable).toBe(true);
    expect(result.latestVersion).toBe('1.0.2');
    expect(result.source).toBe('version-manifest');

    const sameResult = await checkForAppUpdate('build-999', mockFetch);
    expect(sameResult.updateAvailable).toBe(false);
    expect(sameResult.latestVersion).toBe('1.0.2');
  });

  it('handles offline / failed fetch gracefully without throwing', async () => {
    const failingFetch = (async () => {
      throw new Error('Network offline');
    }) as typeof fetch;

    const result = await checkForAppUpdate('build-100', failingFetch);
    expect(result.updateAvailable).toBe(false);
  });
});
