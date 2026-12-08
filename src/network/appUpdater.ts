export interface VersionManifest {
  version: string;
  buildId: string;
  builtAt?: string;
}

export interface UpdateCheckResult {
  updateAvailable: boolean;
  latestVersion: string;
  remoteBuildId?: string;
  source?: 'version-manifest' | 'service-worker';
}

export const SW_UPDATE_EVENT = 'ngebok:sw-update-available';

export const APP_VERSION: string =
  typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0';

export const APP_BUILD_ID: string =
  typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : 'dev';

export function isRemoteVersionNewer(
  remote: Partial<VersionManifest> | null | undefined,
  currentBuildId: string = APP_BUILD_ID
): boolean {
  if (!remote || typeof remote.buildId !== 'string' || remote.buildId.trim().length === 0) {
    return false;
  }
  if (!currentBuildId || currentBuildId === 'dev') {
    return false;
  }
  return remote.buildId.trim() !== currentBuildId.trim();
}

export async function checkForAppUpdate(
  currentBuildId: string = APP_BUILD_ID,
  fetcher: typeof fetch = fetch
): Promise<UpdateCheckResult> {
  let swWaiting = false;

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        if (reg.waiting) {
          swWaiting = true;
        }
        await reg.update().catch(() => {
          // Ignore offline SW check errors
        });
        if (reg.waiting) {
          swWaiting = true;
        }
      }
    } catch {
      // Ignore restricted SW context
    }
  }

  try {
    const res = await fetcher(`/version.json?ts=${Date.now()}`, {
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache' },
    });
    if (res.ok) {
      const data = (await res.json()) as Partial<VersionManifest>;
      if (isRemoteVersionNewer(data, currentBuildId)) {
        return {
          updateAvailable: true,
          latestVersion: typeof data.version === 'string' && data.version ? data.version : APP_VERSION,
          remoteBuildId: data.buildId,
          source: 'version-manifest',
        };
      }
      if (swWaiting) {
        return {
          updateAvailable: true,
          latestVersion: typeof data.version === 'string' && data.version ? data.version : APP_VERSION,
          source: 'service-worker',
        };
      }
      return {
        updateAvailable: false,
        latestVersion: typeof data.version === 'string' && data.version ? data.version : APP_VERSION,
      };
    }
  } catch {
    // Offline or blocked network: silent fallback
  }

  return {
    updateAvailable: swWaiting,
    latestVersion: APP_VERSION,
    source: swWaiting ? 'service-worker' : undefined,
  };
}

export async function applyAppUpdateAndReload(): Promise<void> {
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg?.waiting) {
        reg.waiting.postMessage({ type: 'SKIP_WAITING' });
      }
    } catch {
      // Ignore
    }
  }

  if (typeof window !== 'undefined' && 'caches' in window) {
    try {
      const keys = await window.caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith('ngebok-pwa-'))
          .map((key) => window.caches.delete(key))
      );
    } catch {
      // Ignore cache API failure
    }
  }

  if (typeof window !== 'undefined') {
    window.location.reload();
  }
}
