"use client";

import { useMemo, useState } from "react";
import { PageTitle } from "@/components/Shell";
import { breakAlerts } from "@/components/demo-data";

const audiences = {
  "Everyone checked in": 1284,
  "All volunteers": 96,
  "Volunteers on break": 18,
  "Zone B teams": 412,
  "Investigators": 24,
} as const;

export default function AdminPage() {
  const [audience, setAudience] = useState<keyof typeof audiences>("Everyone checked in");
  const [title, setTitle] = useState("Mentor round starts in 15 minutes");
  const [sent, setSent] = useState(false);
  const recipientCount = useMemo(() => audiences[audience], [audience]);

  return (
    <main>
      <PageTitle
        eyebrow="Admin"
        title="Control the event without chasing spreadsheets."
        description="People, rooms, volunteer breaks, custom notifications, scoring progress and audit history in one operational view."
      />
      <section className="grid">
        <article className="card"><div className="stat">1,284</div><div className="label">Inside now</div></article>
        <article className="card"><div className="stat">96</div><div className="label">Volunteers on duty</div></article>
        <article className="card"><div className="stat">7</div><div className="label">Open help tickets</div></article>

        <article className="card wide">
          <h2>Custom notification</h2>
          <div className="stack">
            <label>Audience
              <select value={audience} onChange={(event) => { setAudience(event.target.value as keyof typeof audiences); setSent(false); }}>
                {Object.keys(audiences).map((item) => <option key={item}>{item}</option>)}
              </select>
            </label>
            <label>Title<input value={title} onChange={(event) => setTitle(event.target.value)} /></label>
            <label>Message<textarea rows={3} defaultValue="Please keep one team member at your table." /></label>
            <div className="row">
              <span className="label">{sent ? "Queued in demo mode." : `${recipientCount.toLocaleString("en-IN")} recipients will be snapshotted.`}</span>
              <button className="btn" onClick={() => setSent(true)}>Send notification</button>
            </div>
          </div>
        </article>

        <article className="card">
          <h2>Break alerts</h2>
          <ul className="list">
            {breakAlerts.map((item) => (
              <li key={item.name}><span>{item.name}</span><span className={`badge ${item.tone}`}>{item.status}</span></li>
            ))}
          </ul>
        </article>

        <article className="card half">
          <h2>Rooms</h2>
          <table className="table">
            <thead><tr><th>Room</th><th>Used</th><th>Status</th></tr></thead>
            <tbody>
              <tr><td>Lab 1</td><td>38 / 40</td><td><span className="badge good">Seated</span></td></tr>
              <tr><td>Lab 2</td><td>40 / 40</td><td><span className="badge warn">Full</span></td></tr>
              <tr><td>Lab 3</td><td>31 / 40</td><td><span className="badge good">Seated</span></td></tr>
            </tbody>
          </table>
        </article>

        <article className="card half">
          <h2>Scoring progress</h2>
          <p>Investigators</p><div className="progress"><div style={{ width: "78%" }} /></div>
          <p>Judges</p><div className="progress"><div style={{ width: "46%" }} /></div>
          <div className="notice" style={{ marginTop: 16 }}>Leaderboard is hidden until an admin publishes final results.</div>
        </article>
      </section>
    </main>
  );
}
