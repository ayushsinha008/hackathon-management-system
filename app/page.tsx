import Link from "next/link";

const roles = [
  ["Participant", "/participant", "QR pass, team, schedule, announcements and submission."],
  ["Volunteer", "/volunteer", "Offline scanner, duty status and 2-hour break budget."],
  ["Investigator", "/investigator", "Assigned teams, weighted scoring and locked submission."],
  ["Admin", "/admin", "Live counts, custom notifications, rooms, breaks and leaderboard."],
] as const;

export default function HomePage() {
  return (
    <main>
      <section className="hero">
        <div className="eyebrow">Free for 1,500 people</div>
        <h1>Run the whole hackathon from one calm dashboard.</h1>
        <p>
          Signed QR entry, volunteer break control, investigator scoring, room allocation and
          custom notifications — with database rules that cannot be bypassed from the browser.
        </p>
        <div className="row" style={{ justifyContent: "flex-start" }}>
          <Link className="btn" href="/admin">Open admin demo</Link>
          <Link className="btn secondary" href="/login">Role login</Link>
        </div>
      </section>

      <section className="grid" aria-label="Event summary">
        <article className="card"><div className="stat">1,284</div><div className="label">Checked in</div></article>
        <article className="card"><div className="stat">312</div><div className="label">Teams seated</div></article>
        <article className="card"><div className="stat">₹0</div><div className="label">Infrastructure target</div></article>
      </section>

      <section className="grid" aria-label="Role screens">
        {roles.map(([title, href, description]) => (
          <article className="card half" key={href}>
            <span className="badge">Role screen</span>
            <h2 style={{ marginTop: 14 }}>{title}</h2>
            <p>{description}</p>
            <Link className="btn secondary" href={href}>Open {title.toLowerCase()}</Link>
          </article>
        ))}
      </section>
    </main>
  );
}
