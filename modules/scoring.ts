export interface ScoreCriterion {
  key: string;
  weightPercent: number;
  maxScore: number;
}

export function weightedScore(
  criteria: readonly ScoreCriterion[],
  scores: Readonly<Record<string, number>>,
): number {
  const totalWeight = criteria.reduce((sum, criterion) => sum + criterion.weightPercent, 0);
  if (Math.abs(totalWeight - 100) > 0.001) {
    throw new Error("Score criterion weights must add up to 100");
  }

  return criteria.reduce((sum, criterion) => {
    const score = scores[criterion.key];
    if (score == null || score < 0 || score > criterion.maxScore) {
      throw new Error(`Score for ${criterion.key} is outside its allowed range`);
    }
    return sum + (score / criterion.maxScore) * criterion.weightPercent;
  }, 0);
}

export interface TeamScoreInput {
  teamId: string;
  investigatorScores: readonly number[];
  judgeScores: readonly number[];
}

export interface RankedTeam {
  teamId: string;
  finalScore: number;
  rank: number;
}

const average = (values: readonly number[]) =>
  values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;

/** Averages within each panel first, so adding more investigators cannot inflate a score. */
export function rankTeams(
  teams: readonly TeamScoreInput[],
  weights = { investigator: 40, judge: 60 },
): RankedTeam[] {
  if (weights.investigator + weights.judge !== 100) {
    throw new Error("Panel weights must add up to 100");
  }

  const scored = teams.map((team) => {
    const investigator = average(team.investigatorScores);
    const judge = average(team.judgeScores);
    const availableWeight =
      (investigator == null ? 0 : weights.investigator) + (judge == null ? 0 : weights.judge);
    const finalScore = availableWeight
      ? (((investigator ?? 0) * weights.investigator + (judge ?? 0) * weights.judge) /
          availableWeight)
      : 0;
    return { teamId: team.teamId, finalScore };
  });

  scored.sort((a, b) => b.finalScore - a.finalScore || a.teamId.localeCompare(b.teamId));
  let previousScore: number | null = null;
  let previousRank = 0;
  return scored.map((team, index) => {
    const rank = previousScore === team.finalScore ? previousRank : index + 1;
    previousScore = team.finalScore;
    previousRank = rank;
    return { ...team, rank };
  });
}
