import { describe, expect, test } from "vitest";
import { canStartBreak, summarizeBreaks } from "../../modules/breaks";
import { resolveAudience } from "../../modules/notifications";
import { OfflineScanQueue, type QueuedScan } from "../../modules/offline-queue";
import { signPass, verifyPass } from "../../modules/passes";
import { hasPermission, isWithinScope } from "../../modules/permissions";
import { allocateRooms } from "../../modules/rooms";
import { pollingDelayMs } from "../../modules/schedule";
import { rankTeams, weightedScore } from "../../modules/scoring";

describe("permissions", () => {
  test("a live deny beats a role grant and an expired deny is ignored", () => {
    expect(hasPermission({ role: "admin", permission: "notify:send" })).toBe(true);
    expect(
      hasPermission({
        role: "admin",
        permission: "notify:send",
        overrides: [{ permission: "notify:send", effect: "deny" }],
      }),
    ).toBe(false);
    expect(
      hasPermission({
        role: "volunteer",
        permission: "notify:send",
        overrides: [
          { permission: "notify:send", effect: "grant", expiresAt: "2026-01-01T00:00:00Z" },
          { permission: "notify:send", effect: "deny", expiresAt: "2026-01-01T00:00:00Z" },
        ],
        now: new Date("2027-01-01T00:00:00Z"),
      }),
    ).toBe(false);
  });

  test("scope limits where a permission can be used", () => {
    expect(isWithinScope(["gate-1"], "gate-1")).toBe(true);
    expect(isWithinScope(["gate-1"], "gate-2")).toBe(false);
  });
});

describe("volunteer breaks", () => {
  test("split breaks share one 2-hour budget and warn at 15 minutes left", () => {
    const summary = summarizeBreaks({
      now: new Date("2027-02-01T12:45:00Z"),
      sessions: [
        { startedAt: "2027-02-01T09:00:00Z", endedAt: "2027-02-01T09:30:00Z" },
        { startedAt: "2027-02-01T12:00:00Z", endedAt: null },
      ],
    });
    expect(summary.usedMinutes).toBe(75);
    expect(summary.remainingMinutes).toBe(45);
    expect(summary.state).toBe("on_break");
    expect(canStartBreak(summary)).toBe(false);
  });

  test("approved extra time extends the budget", () => {
    const summary = summarizeBreaks({
      approvedExtraMinutes: 30,
      now: new Date("2027-02-01T12:20:00Z"),
      sessions: [{ startedAt: "2027-02-01T10:00:00Z", endedAt: null }],
    });
    expect(summary.budgetMinutes).toBe(150);
    expect(summary.state).toBe("warning");
  });
});

describe("rooms", () => {
  test("375 teams of four fit into 38 rooms of 40 without splitting a team", () => {
    const teams = Array.from({ length: 375 }, (_, i) => ({ id: `team-${i}`, size: 4 }));
    const rooms = Array.from({ length: 38 }, (_, i) => ({ id: `room-${i}`, capacity: 40 }));
    const plan = allocateRooms(teams, rooms);
    expect(plan.unplacedTeamIds).toEqual([]);
    expect(plan.assignments).toHaveLength(375);
    expect(plan.roomLoads.every((room) => room.used <= room.capacity)).toBe(true);
  });

  test("accessible rooms are preserved and unplaced teams are reported", () => {
    const plan = allocateRooms(
      [
        { id: "regular", size: 4 },
        { id: "needs-access", size: 4, needsAccessibleRoom: true },
        { id: "too-big", size: 9 },
      ],
      [
        { id: "accessible", capacity: 4, accessible: true },
        { id: "normal", capacity: 4 },
      ],
    );
    expect(plan.assignments).toContainEqual({ teamId: "needs-access", roomId: "accessible" });
    expect(plan.assignments).toContainEqual({ teamId: "regular", roomId: "normal" });
    expect(plan.unplacedTeamIds).toEqual(["too-big"]);
  });
});

describe("scoring", () => {
  test("criteria are weighted and invalid weights are rejected", () => {
    expect(
      weightedScore(
        [
          { key: "idea", weightPercent: 40, maxScore: 10 },
          { key: "build", weightPercent: 60, maxScore: 20 },
        ],
        { idea: 8, build: 15 },
      ),
    ).toBe(77);
    expect(() =>
      weightedScore([{ key: "idea", weightPercent: 90, maxScore: 10 }], { idea: 8 }),
    ).toThrow(/add up to 100/);
  });

  test("panel averages prevent score inflation and ties share a rank", () => {
    const ranked = rankTeams([
      { teamId: "a", investigatorScores: [80, 80, 80], judgeScores: [90] },
      { teamId: "b", investigatorScores: [80], judgeScores: [90, 90] },
      { teamId: "c", investigatorScores: [70], judgeScores: [70] },
    ]);
    expect(ranked.map((team) => [team.teamId, team.rank])).toEqual([
      ["a", 1],
      ["b", 1],
      ["c", 3],
    ]);
  });
});

describe("notifications", () => {
  const people = [
    { id: "1", role: "participant" as const, teamId: "a", checkedIn: true },
    { id: "2", role: "participant" as const, teamId: "b", checkedIn: false },
    { id: "3", role: "volunteer" as const, zoneId: "gate", checkedIn: true, onBreak: true },
    { id: "4", role: "volunteer" as const, zoneId: "gate", checkedIn: true, pushOptedOut: true },
  ];

  test("custom audiences combine role, place and state filters", () => {
    expect(resolveAudience(people, { roles: ["participant"], checkedIn: true })).toEqual(["1"]);
    expect(resolveAudience(people, { zoneIds: ["gate"], onBreak: true })).toEqual(["3"]);
    expect(resolveAudience(people, { roles: ["volunteer"] })).toEqual(["3"]);
    expect(resolveAudience(people, { roles: ["volunteer"] }, { emergency: true })).toEqual([
      "3",
      "4",
    ]);
  });
});

describe("offline scans and passes", () => {
  test("queue retries are de-duplicated and accepted scans leave the device", async () => {
    let stored: QueuedScan[] = [];
    const queue = new OfflineScanQueue({
      read: async () => [...stored],
      write: async (items) => {
        stored = [...items];
      },
    });
    const scan = {
      eventId: "scan-1",
      participantId: "p1",
      checkpointId: "gate-1",
      kind: "entry" as const,
      scannedAt: "2027-02-01T09:00:00Z",
    };
    expect(await queue.enqueue(scan)).toBe(true);
    expect(await queue.enqueue(scan)).toBe(false);
    await queue.acknowledge([{ eventId: "scan-1", status: "retry" }]);
    expect(stored[0].attempts).toBe(1);
    await queue.acknowledge([{ eventId: "scan-1", status: "duplicate" }]);
    expect(stored).toEqual([]);
  });

  test("a signed pass verifies offline and an edited pass fails", async () => {
    const keys = await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      true,
      ["sign", "verify"],
    );
    const token = await signPass(
      {
        version: 1,
        eventId: "event-1",
        participantId: "participant-1",
        issuedAt: Date.now(),
        expiresAt: Date.now() + 60_000,
      },
      keys.privateKey,
    );
    await expect(verifyPass(token, keys.publicKey, "event-1")).resolves.toMatchObject({
      participantId: "participant-1",
    });
    await expect(verifyPass(`${token}x`, keys.publicKey, "event-1")).rejects.toThrow();
    await expect(verifyPass(token, keys.publicKey, "event-2")).rejects.toThrow(/another event/);
  });
});

describe("polling", () => {
  test("jitter spreads participant polling instead of synchronising it", () => {
    expect(pollingDelayMs(300_000, 0.4, () => 0)).toBe(180_000);
    expect(pollingDelayMs(300_000, 0.4, () => 1)).toBe(420_000);
  });
});
