"use client";

import { useMemo, useState } from "react";
import { PageTitle } from "@/components/Shell";
import { assignedTeams } from "@/components/demo-data";
import { weightedScore } from "@/modules/scoring";

const criteria = [
  { key: "idea", label: "Idea", weightPercent: 30, maxScore: 10 },
  { key: "build", label: "Build quality", weightPercent: 40, maxScore: 10 },
  { key: "impact", label: "Impact", weightPercent: 30, maxScore: 10 },
];

export default function InvestigatorPage() {
  const [teamId, setTeamId] = useState(assignedTeams[0].id);
  const [scores, setScores] = useState({ idea: 8, build: 7, impact: 8 });
  const [submitted, setSubmitted] = useState(false);
  const total = useMemo(() => weightedScore(criteria, scores), [scores]);
  const team = assignedTeams.find((item) => item.id === teamId) ?? assignedTeams[0];

  return (
    <main>
      <PageTitle
        eyebrow="Investigator"
        title="Score only your assigned teams."
        description="Criteria are weighted in the database, scores lock after submission, and the leaderboard stays hidden until admins publish it."
      />
      <section className="grid">
        <article className="card">
          <h2>Assigned teams</h2>
          <div className="stack">
            {assignedTeams.map((item) => (
              <button
                key={item.id}
                className={item.id === teamId ? "btn" : "btn secondary"}
                onClick={() => { setTeamId(item.id); setSubmitted(false); }}
              >
                {item.name}
              </button>
            ))}
          </div>
        </article>

        <article className="card wide">
          <div className="row">
            <div><h2>{team.name}</h2><p>{team.project} · {team.room}</p></div>
            <span className="badge">{total.toFixed(0)} / 100</span>
          </div>
          <div className="stack">
            {criteria.map((criterion) => (
              <label key={criterion.key}>
                <span className="row"><span>{criterion.label} · {criterion.weightPercent}%</span><strong>{scores[criterion.key as keyof typeof scores]}/10</strong></span>
                <input
                  type="range" min="0" max="10" step="1" disabled={submitted}
                  value={scores[criterion.key as keyof typeof scores]}
                  onChange={(event) => setScores((value) => ({ ...value, [criterion.key]: Number(event.target.value) }))}
                />
              </label>
            ))}
            <label>Remarks<textarea rows={3} disabled={submitted} placeholder="What should judges verify?" /></label>
            <div className="row">
              <span className="label">{submitted ? "Score locked in demo mode." : "Panel average is calculated before investigator/judge weights."}</span>
              <button className="btn" disabled={submitted} onClick={() => setSubmitted(true)}>
                {submitted ? "Submitted" : "Submit and lock score"}
              </button>
            </div>
          </div>
        </article>
      </section>
    </main>
  );
}
