import Link from "next/link";
import type { ReactNode } from "react";

const links = [
  ["Home", "/"],
  ["Participant", "/participant"],
  ["Volunteer", "/volunteer"],
  ["Investigator", "/investigator"],
  ["Admin", "/admin"],
  ["Login", "/login"],
] as const;

export function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="shell">
      <header className="topbar">
        <Link className="brand" href="/">
          <span className="logo">H</span>
          <span>Hackathon OS</span>
        </Link>
        <nav className="nav" aria-label="Role screens">
          {links.map(([label, href]) => (
            <Link key={href} href={href}>
              {label}
            </Link>
          ))}
        </nav>
      </header>
      {children}
    </div>
  );
}

export function PageTitle({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <section className="hero">
      <div className="eyebrow">{eyebrow}</div>
      <h1>{title}</h1>
      <p>{description}</p>
      <span className="badge warn">Demo data until Supabase is connected</span>
    </section>
  );
}
