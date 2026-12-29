export interface BreakSession {
  startedAt: string;
  endedAt: string | null;
}

export interface BreakSummary {
  budgetMinutes: number;
  usedMinutes: number;
  remainingMinutes: number;
  openBreak: BreakSession | null;
  state: "available" | "on_break" | "warning" | "overtime" | "exhausted";
}

const MINUTE_MS = 60_000;

export function summarizeBreaks(input: {
  sessions: readonly BreakSession[];
  budgetMinutes?: number;
  approvedExtraMinutes?: number;
  warningAtRemainingMinutes?: number;
  now?: Date;
}): BreakSummary {
  const now = input.now ?? new Date();
  const budgetMinutes = (input.budgetMinutes ?? 120) + (input.approvedExtraMinutes ?? 0);
  const warningAt = input.warningAtRemainingMinutes ?? 15;
  let usedMs = 0;
  let openBreak: BreakSession | null = null;

  for (const session of input.sessions) {
    const start = new Date(session.startedAt).getTime();
    const end = session.endedAt ? new Date(session.endedAt).getTime() : now.getTime();
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) {
      throw new Error("Invalid break session");
    }
    usedMs += end - start;
    if (!session.endedAt) {
      if (openBreak) throw new Error("A volunteer cannot have two open breaks");
      openBreak = session;
    }
  }

  const usedMinutes = usedMs / MINUTE_MS;
  const remainingMinutes = budgetMinutes - usedMinutes;
  const state = openBreak
    ? remainingMinutes < 0
      ? "overtime"
      : remainingMinutes <= warningAt
        ? "warning"
        : "on_break"
    : remainingMinutes <= 0
      ? "exhausted"
      : "available";

  return { budgetMinutes, usedMinutes, remainingMinutes, openBreak, state };
}

export function canStartBreak(summary: BreakSummary): boolean {
  return !summary.openBreak && summary.remainingMinutes > 0;
}
