"use client";

import { useState } from "react";
import { PageTitle } from "@/components/Shell";
import { announcements, schedule } from "@/components/demo-data";

const qrCells = Array.from({ length: 81 }, (_, i) => (i * 17 + Math.floor(i / 9) * 11) % 5 < 2);

export default function ParticipantPage() {
  const [saved, setSaved] = useState(false);
  return (
    <main>
      <PageTitle
        eyebrow="Participant"
        title="Your pass, team and deadline in one place."
        description="Show the signed QR at entry, food and swag checkpoints. It can be verified offline by an assigned volunteer."
      />
      <section className="grid">
        <article className="card">
          <div className="row"><h2>Event pass</h2><span className="badge good">Checked in</span></div>
          <div className="qr" aria-label="Demo QR pass">
            {qrCells.map((on, i) => <span key={i} className={on ? "on" : ""} />)}
          </div>
          <p style={{ textAlign: "center" }}>Ayush Sinha · Alpha Coders<br />Lab 1 · Table 12</p>
        </article>

        <article className="card wide">
          <h2>Team Alpha Coders</h2>
          <ul className="list">
            <li><span>Ayush Sinha</span><span className="badge">Leader</span></li>
            <li><span>Team member 2</span><span className="badge good">Inside</span></li>
            <li><span>Team member 3</span><span className="badge warn">On break</span></li>
            <li><span>Team member 4</span><span className="badge good">Inside</span></li>
          </ul>
          <div className="notice" style={{ marginTop: 16 }}>
            Submission locks at 6:00 PM. Save GitHub and demo links before the final rush.
          </div>
        </article>

        <article className="card half">
          <h2>Announcements</h2>
          <ul className="list">
            {announcements.map((item) => (
              <li key={item.title}><span><strong>{item.title}</strong><br /><span className="label">{item.body}</span></span><span>{item.time}</span></li>
            ))}
          </ul>
        </article>

        <article className="card half">
          <h2>Schedule</h2>
          <ul className="list">
            {schedule.map(([time, title]) => <li key={time}><span>{title}</span><strong>{time}</strong></li>)}
          </ul>
        </article>

        <article className="card full">
          <h2>Project submission</h2>
          <div className="grid" style={{ marginTop: 0 }}>
            <label className="card half" style={{ padding: 0, border: 0, background: "none", boxShadow: "none" }}>
              GitHub repository
              <input placeholder="https://github.com/team/project" />
            </label>
            <label className="card half" style={{ padding: 0, border: 0, background: "none", boxShadow: "none" }}>
              Live demo
              <input placeholder="https://project.example.com" />
            </label>
          </div>
          <div className="row" style={{ marginTop: 16 }}>
            <span className="label">{saved ? "Saved in demo mode." : "Deadline enforced by the database in live mode."}</span>
            <button className="btn" onClick={() => setSaved(true)}>Save submission</button>
          </div>
        </article>
      </section>
    </main>
  );
}
