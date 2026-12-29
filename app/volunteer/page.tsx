"use client";

import { useEffect, useState } from "react";
import { PageTitle } from "@/components/Shell";

export default function VolunteerPage() {
  const [checkpoint, setCheckpoint] = useState("Main gate · Entry");
  const [code, setCode] = useState("");
  const [queue, setQueue] = useState<string[]>([]);
  const [onBreak, setOnBreak] = useState(false);
  const [usedMinutes, setUsedMinutes] = useState(48);
  const remaining = Math.max(0, 120 - usedMinutes);

  useEffect(() => {
    if (!onBreak) return;
    const timer = window.setInterval(() => setUsedMinutes((value) => value + 1 / 60), 1000);
    return () => window.clearInterval(timer);
  }, [onBreak]);

  function addScan() {
    if (!code.trim()) return;
    setQueue((items) => [`${checkpoint}: ${code.trim()}`, ...items]);
    setCode("");
  }

  return (
    <main>
      <PageTitle
        eyebrow="Volunteer"
        title="Scan fast. Keep working when Wi-Fi does not."
        description="Only assigned checkpoints are available. Scans queue on the device and sync idempotently when the network returns."
      />
      <section className="grid">
        <article className="card wide">
          <div className="row"><h2>QR scanner</h2><span className="badge good">Offline ready</span></div>
          <div className="scanner">
            <div>
              <div style={{ fontSize: "2.4rem" }}>▦</div>
              <strong>Camera scanner area</strong>
              <p>Demo mode accepts a manual participant code below.</p>
            </div>
          </div>
          <div className="grid">
            <label className="card half" style={{ padding: 0, border: 0, background: "none", boxShadow: "none" }}>
              Checkpoint
              <select value={checkpoint} onChange={(event) => setCheckpoint(event.target.value)}>
                <option>Main gate · Entry</option>
                <option>Food zone · Meal</option>
                <option>Swag desk · Swag</option>
              </select>
            </label>
            <label className="card half" style={{ padding: 0, border: 0, background: "none", boxShadow: "none" }}>
              Participant code
              <input value={code} onChange={(event) => setCode(event.target.value)} placeholder="SH-1042" />
            </label>
          </div>
          <button className="btn" style={{ marginTop: 16 }} onClick={addScan}>Record scan</button>
        </article>

        <article className="card">
          <h2>Break budget</h2>
          <div className="stat">{Math.floor(remaining)} min</div>
          <p>remaining from the total 120-minute budget. Split breaks share the same budget.</p>
          <div className="progress"><div style={{ width: `${(usedMinutes / 120) * 100}%` }} /></div>
          <p className="label">{onBreak ? "Break running — warning at 15 minutes left." : "Currently on duty at Main gate."}</p>
          <button className="btn secondary" onClick={() => setOnBreak((value) => !value)}>
            {onBreak ? "End break" : "Start break"}
          </button>
        </article>

        <article className="card half">
          <h2>Sync queue</h2>
          {queue.length ? (
            <ul className="list">{queue.map((item, i) => <li key={`${item}-${i}`}><span>{item}</span><span className="badge warn">Queued</span></li>)}</ul>
          ) : <p>No queued scans. Accepted and duplicate scans leave the device after sync.</p>}
          <button className="btn secondary" disabled={!queue.length} onClick={() => setQueue([])}>Sync now</button>
        </article>

        <article className="card half">
          <h2>Duty</h2>
          <ul className="list">
            <li><span>Shift</span><strong>8:00 AM – 2:00 PM</strong></li>
            <li><span>Zone</span><strong>Main gate</strong></li>
            <li><span>Manager</span><strong>Event admin</strong></li>
            <li><span>Status</span><span className="badge good">Checked in</span></li>
          </ul>
        </article>
      </section>
    </main>
  );
}
