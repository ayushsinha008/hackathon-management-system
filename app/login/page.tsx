"use client";

import Link from "next/link";
import { useState } from "react";
import { PageTitle } from "@/components/Shell";

export default function LoginPage() {
  const [role, setRole] = useState("participant");
  return (
    <main>
      <PageTitle
        eyebrow="Login"
        title="Log in before event day."
        description="Google or password login avoids OTP and magic-link limits when the whole campus shares one Wi-Fi IP."
      />
      <section className="grid">
        <article className="card half">
          <h2>Continue</h2>
          <div className="stack">
            <label>Role
              <select value={role} onChange={(event) => setRole(event.target.value)}>
                <option value="participant">Participant</option>
                <option value="volunteer">Volunteer</option>
                <option value="investigator">Investigator</option>
                <option value="admin">Admin</option>
              </select>
            </label>
            <label>Email<input type="email" placeholder="you@example.com" /></label>
            <label>Password<input type="password" placeholder="••••••••" /></label>
            <Link className="btn" href={`/${role}`} style={{ textAlign: "center" }}>Open demo dashboard</Link>
            <button className="btn secondary">Continue with Google</button>
          </div>
        </article>
        <article className="card half">
          <h2>Why no OTP at the gate?</h2>
          <p>
            Campus Wi-Fi can place everyone behind one public IP. Password sign-in limits and the
            built-in email sender would become the bottleneck before the gate queue does.
          </p>
          <div className="notice">Imported profiles link only after confirmed email or Google identity.</div>
        </article>
      </section>
    </main>
  );
}
