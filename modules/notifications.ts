import type { Role } from "./permissions";

export interface NotificationPerson {
  id: string;
  role: Role;
  teamId?: string | null;
  zoneId?: string | null;
  shiftId?: string | null;
  checkedIn: boolean;
  onBreak?: boolean;
  pushOptedOut?: boolean;
}

export interface AudienceSelector {
  roles?: readonly Role[];
  teamIds?: readonly string[];
  zoneIds?: readonly string[];
  shiftIds?: readonly string[];
  userIds?: readonly string[];
  checkedIn?: boolean;
  onBreak?: boolean;
}

const matches = (selected: readonly string[] | undefined, value: string | null | undefined) =>
  !selected?.length || (value != null && selected.includes(value));

/**
 * Resolves a custom audience to a de-duplicated recipient snapshot. The
 * snapshot is stored with the notification, so later team or shift changes do
 * not rewrite who was meant to receive it.
 */
export function resolveAudience(
  people: readonly NotificationPerson[],
  selector: AudienceSelector,
  options: { emergency?: boolean } = {},
): string[] {
  const ids = new Set<string>();
  for (const person of people) {
    if (person.pushOptedOut && !options.emergency) continue;
    if (!matches(selector.roles, person.role)) continue;
    if (!matches(selector.teamIds, person.teamId)) continue;
    if (!matches(selector.zoneIds, person.zoneId)) continue;
    if (!matches(selector.shiftIds, person.shiftId)) continue;
    if (!matches(selector.userIds, person.id)) continue;
    if (selector.checkedIn != null && person.checkedIn !== selector.checkedIn) continue;
    if (selector.onBreak != null && Boolean(person.onBreak) !== selector.onBreak) continue;
    ids.add(person.id);
  }
  return [...ids].sort();
}
