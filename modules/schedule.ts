/** Correct a phone clock once from server time, then count down locally. */
export function correctedNow(deviceNowMs: number, serverOffsetMs: number): number {
  return deviceNowMs + serverOffsetMs;
}

export function countdownMs(endsAtMs: number, deviceNowMs: number, serverOffsetMs: number): number {
  return Math.max(0, endsAtMs - correctedNow(deviceNowMs, serverOffsetMs));
}

/**
 * Participant polling is spread with jitter. Without it, an announcement can
 * make 1,500 phones poll in the same second.
 */
export function pollingDelayMs(
  baseMs = 300_000,
  jitterRatio = 0.4,
  random: () => number = Math.random,
): number {
  const spread = baseMs * jitterRatio;
  return Math.round(baseMs - spread + random() * spread * 2);
}
