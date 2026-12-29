export type Role =
  | "super_admin"
  | "admin"
  | "volunteer"
  | "investigator"
  | "judge"
  | "mentor"
  | "participant";

export type Permission =
  | "event:manage"
  | "people:manage"
  | "permission:manage"
  | "team:manage"
  | "checkin:scan"
  | "volunteer:manage"
  | "break:approve"
  | "score:submit"
  | "score:view_all"
  | "notify:send"
  | "submission:manage"
  | "report:export"
  | "audit:view";

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  super_admin: [
    "event:manage",
    "people:manage",
    "permission:manage",
    "team:manage",
    "checkin:scan",
    "volunteer:manage",
    "break:approve",
    "score:submit",
    "score:view_all",
    "notify:send",
    "submission:manage",
    "report:export",
    "audit:view",
  ],
  admin: [
    "people:manage",
    "team:manage",
    "checkin:scan",
    "volunteer:manage",
    "break:approve",
    "score:view_all",
    "notify:send",
    "submission:manage",
    "report:export",
    "audit:view",
  ],
  volunteer: ["checkin:scan"],
  investigator: ["score:submit"],
  judge: ["score:submit"],
  mentor: [],
  participant: [],
};

export interface PermissionOverride {
  permission: Permission;
  effect: "grant" | "deny";
  expiresAt?: string | null;
}

/**
 * A live deny always beats both the role bundle and a live grant. Expired
 * overrides are ignored, so temporary event-day access removes itself.
 */
export function hasPermission(input: {
  role: Role;
  permission: Permission;
  overrides?: readonly PermissionOverride[];
  now?: Date;
}): boolean {
  const now = input.now ?? new Date();
  const live = (input.overrides ?? []).filter(
    (override) =>
      override.permission === input.permission &&
      (!override.expiresAt || new Date(override.expiresAt).getTime() > now.getTime()),
  );

  if (live.some((override) => override.effect === "deny")) return false;
  if (live.some((override) => override.effect === "grant")) return true;
  return ROLE_PERMISSIONS[input.role].includes(input.permission);
}

/** Permission says what may be done; scope says where it may be done. */
export function isWithinScope(
  assignedIds: readonly string[] | null | undefined,
  targetId: string,
): boolean {
  return assignedIds == null || assignedIds.includes(targetId);
}
