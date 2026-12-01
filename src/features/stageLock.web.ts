// Desktop: no brightness control, but the screen must not sleep mid-stream.
let holders = 0;
let lock: WakeLockSentinel | null = null;
let wanted = false;

async function requestLock(): Promise<void> {
  try {
    lock = (await navigator.wakeLock?.request('screen')) ?? null;
    lock?.addEventListener('release', () => {
      lock = null;
    });
  } catch {
    lock = null;
  }
}

// The browser drops the lock when the window is hidden; take it back on return.
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (wanted && document.visibilityState === 'visible' && lock === null) void requestLock();
  });
}

export async function acquireStage(keepAwake: boolean): Promise<void> {
  holders++;
  if (holders > 1 || !keepAwake) return;
  wanted = true;
  await requestLock();
}

export async function releaseStage(): Promise<void> {
  if (holders === 0) return;
  holders--;
  if (holders > 0) return;
  wanted = false;
  try {
    await lock?.release();
  } catch {
  }
  lock = null;
}
