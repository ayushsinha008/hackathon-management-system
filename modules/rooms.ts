export interface TeamForRoom {
  id: string;
  size: number;
  needsAccessibleRoom?: boolean;
}

export interface RoomForAllocation {
  id: string;
  capacity: number;
  accessible?: boolean;
}

export interface RoomPlan {
  assignments: Array<{ teamId: string; roomId: string }>;
  unplacedTeamIds: string[];
  roomLoads: Array<{ roomId: string; capacity: number; used: number; remaining: number }>;
}

/**
 * Best-fit decreasing: largest teams first, each into the room with the
 * smallest sufficient remaining space. Teams are never split. Accessible
 * rooms are preserved for teams that need them when another room also fits.
 */
export function allocateRooms(
  teams: readonly TeamForRoom[],
  rooms: readonly RoomForAllocation[],
): RoomPlan {
  const loads = rooms.map((room) => ({ ...room, used: 0 }));
  const assignments: RoomPlan["assignments"] = [];
  const unplacedTeamIds: string[] = [];

  for (const team of [...teams].sort((a, b) => b.size - a.size || a.id.localeCompare(b.id))) {
    if (!Number.isInteger(team.size) || team.size <= 0) {
      throw new Error(`Team ${team.id} has an invalid size`);
    }
    const candidates = loads
      .filter(
        (room) =>
          room.capacity - room.used >= team.size &&
          (!team.needsAccessibleRoom || room.accessible),
      )
      .sort((a, b) => {
        const accessiblePenalty = (room: typeof a) =>
          !team.needsAccessibleRoom && room.accessible ? 1 : 0;
        return (
          accessiblePenalty(a) - accessiblePenalty(b) ||
          a.capacity - a.used - (b.capacity - b.used) ||
          a.id.localeCompare(b.id)
        );
      });

    const room = candidates[0];
    if (!room) {
      unplacedTeamIds.push(team.id);
      continue;
    }
    room.used += team.size;
    assignments.push({ teamId: team.id, roomId: room.id });
  }

  return {
    assignments,
    unplacedTeamIds,
    roomLoads: loads.map((room) => ({
      roomId: room.id,
      capacity: room.capacity,
      used: room.used,
      remaining: room.capacity - room.used,
    })),
  };
}
