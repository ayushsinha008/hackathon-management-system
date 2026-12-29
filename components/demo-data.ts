export const announcements = [
  { title: "Lunch starts at 1:00 PM", body: "Meal QR is active at Gate 2 and Gate 3.", time: "12:40 PM" },
  { title: "Mentor round in Lab 4", body: "Teams in Zone B should keep one member at the table.", time: "11:15 AM" },
  { title: "Submission deadline", body: "GitHub and demo links lock at 6:00 PM.", time: "9:00 AM" },
];

export const schedule = [
  ["9:00 AM", "Check-in and team seating"],
  ["10:00 AM", "Problem statement briefing"],
  ["1:00 PM", "Lunch"],
  ["4:00 PM", "Investigator round"],
  ["6:00 PM", "Submission lock"],
  ["7:00 PM", "Judge presentations"],
] as const;

export const assignedTeams = [
  { id: "alpha", name: "Alpha Coders", room: "Lab 1 · Table 12", project: "Campus safety assistant" },
  { id: "beta", name: "Beta Builders", room: "Lab 2 · Table 7", project: "Smart attendance" },
  { id: "gamma", name: "Gamma Geeks", room: "Lab 3 · Table 19", project: "Food waste tracker" },
];

export const breakAlerts = [
  { name: "Riya · Gate 1", status: "12 min left", tone: "warn" },
  { name: "Arjun · Food zone", status: "Overtime 6 min", tone: "bad" },
  { name: "Sana · Lab 2", status: "On duty", tone: "good" },
] as const;
