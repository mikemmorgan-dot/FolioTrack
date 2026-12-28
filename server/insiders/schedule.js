// Background Form 4 refresh. Does not run during listen, and a slow SEC pull
// must not block /api/health or the rest of boot.

import { INSIDER_STALE_MS } from './config.js';

export function startInsiderScheduler({
  run,
  intervalMs = INSIDER_STALE_MS,
  initialDelayMs = 20_000,
  logger = console,
} = {}) {
  if (typeof run !== 'function') throw new Error('startInsiderScheduler requires run()');

  const tick = () => {
    Promise.resolve()
      .then(() => run())
      .then((summary) => {
        if (!summary) return;
        logger.log?.(`[insiders] scheduled refresh finished`);
      })
      .catch((e) => logger.error?.(`[insiders] scheduled refresh failed: ${e.message}`));
  };

  const starter = setTimeout(() => {
    tick();
    const interval = setInterval(tick, intervalMs);
    if (typeof interval.unref === 'function') interval.unref();
  }, Math.max(0, initialDelayMs));
  if (typeof starter.unref === 'function') starter.unref();

  return {
    stop() {
      clearTimeout(starter);
    },
  };
}
