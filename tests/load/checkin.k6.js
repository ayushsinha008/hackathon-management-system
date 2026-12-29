import http from "k6/http";
import { check, sleep } from "k6";

// Run only against staging. Set BASE_URL and a staging volunteer token.
// Scenario: 10 scanners syncing batches while participants poll announcements.
export const options = {
  scenarios: {
    scanners: {
      executor: "constant-vus",
      vus: 10,
      duration: "15m",
      exec: "scanner",
    },
    participantPolling: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "2m", target: 300 },
        { duration: "10m", target: 300 },
        { duration: "2m", target: 0 },
      ],
      exec: "participant",
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<800"],
  },
};

const base = __ENV.BASE_URL;
const headers = {
  Authorization: `Bearer ${__ENV.VOLUNTEER_TOKEN}`,
  "Content-Type": "application/json",
};

export function scanner() {
  const scans = Array.from({ length: 20 }, (_, i) => ({
    eventId: crypto.randomUUID(),
    participantId: __ENV.TEST_PARTICIPANT_ID,
    checkpointId: __ENV.TEST_CHECKPOINT_ID,
    kind: "entry",
    scannedAt: new Date().toISOString(),
    sequence: i,
  }));
  const response = http.post(`${base}/api/scans/sync`, JSON.stringify({ scans }), { headers });
  check(response, { "scan sync accepted": (r) => r.status === 200 });
  sleep(6);
}

export function participant() {
  const response = http.get(`${base}/api/health`);
  check(response, { "health ok": (r) => r.status === 200 });
  sleep(30 + Math.random() * 60);
}
