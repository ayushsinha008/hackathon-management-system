export interface QueuedScan {
  eventId: string;
  participantId: string;
  checkpointId: string;
  kind: "entry" | "exit" | "meal" | "swag" | "session";
  scannedAt: string;
  attempts: number;
}

export interface QueueStorage {
  read(): Promise<QueuedScan[]>;
  write(items: QueuedScan[]): Promise<void>;
}

export type ScanSyncResult = {
  eventId: string;
  status: "accepted" | "duplicate" | "rejected" | "retry";
  reason?: string;
};

/**
 * Device-side scan queue. Every scan gets its UUID before the first sync
 * attempt, so retrying after a timeout cannot create a second record.
 */
export class OfflineScanQueue {
  constructor(
    private readonly storage: QueueStorage,
    private readonly maxAttempts = 8,
  ) {}

  async enqueue(scan: Omit<QueuedScan, "attempts">): Promise<boolean> {
    const items = await this.storage.read();
    if (items.some((item) => item.eventId === scan.eventId)) return false;
    items.push({ ...scan, attempts: 0 });
    await this.storage.write(items);
    return true;
  }

  async nextBatch(limit = 100): Promise<QueuedScan[]> {
    return (await this.storage.read()).slice(0, Math.min(limit, 100));
  }

  async acknowledge(results: readonly ScanSyncResult[]): Promise<QueuedScan[]> {
    const byId = new Map(results.map((result) => [result.eventId, result]));
    const remaining: QueuedScan[] = [];
    const deadLetters: QueuedScan[] = [];

    for (const item of await this.storage.read()) {
      const result = byId.get(item.eventId);
      if (!result || result.status === "retry") {
        const next = { ...item, attempts: item.attempts + 1 };
        if (next.attempts >= this.maxAttempts) deadLetters.push(next);
        else remaining.push(next);
      } else if (result.status === "rejected") {
        deadLetters.push(item);
      }
      // accepted and duplicate are both safe to remove from the device.
    }

    await this.storage.write(remaining);
    return deadLetters;
  }
}
