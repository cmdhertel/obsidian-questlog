// Work and life: which quests belong to the job, the workday (days, hours, usual window), days off, unplanned work
// (⚡), the end of the workday and the standup text. Pure, no Obsidian imports.
import { addDays, parseDay } from "./dates";
import type { PlanDay } from "./plan";
import type { Session, Span } from "./model";

export type Area = "work" | "life";
/** What Home shows: only work, only life, or everything. Picked by hand and remembered. */
export type HomeArea = "all" | Area;
export const HOME_AREAS: HomeArea[] = ["work", "life", "all"];

export const DAY_OFF_KINDS = ["vacation", "sick", "holiday", "comp"] as const;
export type DayOff = (typeof DAY_OFF_KINDS)[number];

export interface WorkSettings {
  /** Separate work and life. Off: Questlog behaves as before, every `area` field is ignored. */
  enabled: boolean;
  /** JS weekdays (0 = Sunday) that are workdays. */
  days: number[];
  hoursPerDay: number;
  /** Usual start and end of the workday, minutes since midnight. */
  from: number;
  to: number;
}

export const DEFAULT_WORK: WorkSettings = { enabled: false, days: [1, 2, 3, 4, 5], hoursPerDay: 8, from: 8 * 60, to: 16 * 60 + 30 };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const minuteOk = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 1440;

/** Stored work settings over the defaults; wrong types fall back field by field. */
export function mergeWork(stored: unknown): WorkSettings {
  const base: WorkSettings = { ...DEFAULT_WORK, days: [...DEFAULT_WORK.days] };
  if (!isRecord(stored)) return base;
  if (typeof stored.enabled === "boolean") base.enabled = stored.enabled;
  if (Array.isArray(stored.days)) {
    base.days = [...new Set(stored.days.filter((d): d is number => Number.isInteger(d) && (d as number) >= 0 && (d as number) <= 6))].sort();
  }
  if (typeof stored.hoursPerDay === "number" && Number.isFinite(stored.hoursPerDay) && stored.hoursPerDay >= 0 && stored.hoursPerDay <= 24) {
    base.hoursPerDay = stored.hoursPerDay;
  }
  if (minuteOk(stored.from) && minuteOk(stored.to) && stored.to > stored.from) {
    base.from = stored.from;
    base.to = stored.to;
  }
  return base;
}

/** `area: work` in a quest's frontmatter (case and spaces ignored, also German "arbeit"); everything else is life. */
export function parseArea(v: unknown): Area {
  if (typeof v !== "string") return "life";
  const s = v.trim().toLowerCase();
  return s === "work" || s === "arbeit" ? "work" : "life";
}

/** `day_off` of a day note; unknown values are ignored (German words are read too). */
export function parseDayOff(v: unknown): DayOff | null {
  if (typeof v !== "string") return null;
  const s = v.trim().toLowerCase();
  const de: Record<string, DayOff> = { urlaub: "vacation", krank: "sick", feiertag: "holiday", ausgleich: "comp" };
  return (DAY_OFF_KINDS as readonly string[]).includes(s) ? (s as DayOff) : de[s] ?? null;
}

/** `work_hours` of a day note: a number of hours from 0 to 24, else null. */
export function parseWorkHours(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v.replace(",", ".")) : NaN;
  return Number.isFinite(n) && n >= 0 && n <= 24 ? n : null;
}

/** What a day note says about work: a day off, or other hours than usual. */
export interface DayWork {
  dayOff: DayOff | null;
  workHours: number | null;
}

/** A workday: a usual weekday that is not off, or any day with its own `work_hours` above 0. */
export function isWorkday(day: string, ws: WorkSettings, d?: DayWork): boolean {
  if (d?.dayOff) return false;
  if (d && d.workHours !== null) return d.workHours > 0;
  return ws.days.includes(parseDay(day).getDay());
}

/** Minutes of work a day asks for: 0 on days off and free days. */
export function dayTarget(day: string, ws: WorkSettings, d?: DayWork): number {
  if (d?.dayOff) return 0;
  if (d && d.workHours !== null) return Math.round(d.workHours * 60);
  return ws.days.includes(parseDay(day).getDay()) ? Math.round(ws.hoursPerDay * 60) : 0;
}

/** The usual work window of a workday, or null on other days. */
export function workWindow(day: string, ws: WorkSettings, d?: DayWork): Span | null {
  return isWorkday(day, ws, d) ? { start: ws.from, end: ws.to } : null;
}

/** When the work target will be reached at the current pace: now plus what is missing. Null once it is reached. */
export function endsAround(nowMin: number, targetMin: number, loggedMin: number): number | null {
  if (targetMin <= 0 || loggedMin >= targetMin) return null;
  return Math.min(24 * 60, nowMin + (targetMin - loggedMin));
}

/** The end of the workday is near: work was logged and the target is reached or the usual end has passed. */
export function shutdownReady(i: { workday: boolean; nowMin: number; to: number; targetMin: number; workMin: number }): boolean {
  if (!i.workday || i.workMin <= 0) return false;
  return (i.targetMin > 0 && i.workMin >= i.targetMin) || i.nowMin >= i.to;
}

/** Quests shown for a Home mode. */
export function inArea(area: Area, mode: HomeArea): boolean {
  return mode === "all" || mode === area;
}

// ---------------------------------------------------------------- unplanned work

export const UNPLANNED = "⚡";

/** Unplanned work is a session whose text starts with ⚡, so older versions read it as plain text. */
export function isUnplanned(text: string): boolean {
  return text.trimStart().startsWith(UNPLANNED);
}

export function unplannedText(text: string): string {
  const clean = stripUnplanned(text);
  return clean ? `${UNPLANNED} ${clean}` : UNPLANNED;
}

export function stripUnplanned(text: string): string {
  return text.trimStart().replace(/^⚡️?\s*/u, "").trim();
}

// ---------------------------------------------------------------- sums

/** Minutes per area; `areaOf` returns "other" for the inbox. */
export function splitMinutes(sessions: Pick<Session, "quest" | "start" | "end">[], areaOf: (quest: string) => Area | "other"): { work: number; life: number; other: number } {
  const out = { work: 0, life: 0, other: 0 };
  for (const s of sessions) out[areaOf(s.quest)] += Math.max(0, s.end - s.start);
  return out;
}

/** Days a task was planned on: every day note whose plan lists it. */
export function plannedCount(days: Iterable<PlanDay>, id: string): number {
  if (!id) return 0;
  let n = 0;
  for (const d of days) if (d.plan.includes(id)) n++;
  return n;
}

/** Tasks planned this often without being done are worth a second look. */
export const SLIP_AFTER = 3;

/** The last day before `today` (up to `back` days) for which `hasWork` is true. */
export function previousWorkday(today: string, hasWork: (day: string) => boolean, back = 14): string | null {
  for (let i = 1; i <= back; i++) {
    const d = addDays(today, -i);
    if (hasWork(d)) return d;
  }
  return null;
}

// ---------------------------------------------------------------- standup

export interface StandupItem {
  text: string;
  /** Minutes worked on it that day; 0 = leave out. */
  minutes?: number;
  done?: boolean;
}

export interface StandupInput {
  yesterday: StandupItem[];
  today: StandupItem[];
  blocker: string;
  labels: { yesterday: string; today: string; blocker: string; none: string };
  fmt: (min: number) => string;
}

function item(i: StandupItem, fmt: (min: number) => string): string {
  const bits = [i.text];
  if (i.done) bits.push("✅");
  if (i.minutes) bits.push(`(${fmt(i.minutes)})`);
  return `- ${bits.join(" ")}`;
}

/** "Yesterday / Today / Blocker" as Markdown, ready to paste into a chat. Empty parts say "none". */
export function standupText(i: StandupInput): string {
  const part = (label: string, items: string[]) => [`**${label}**`, ...(items.length ? items : [`- ${i.labels.none}`])];
  const blocker = i.blocker.trim();
  return [
    ...part(i.labels.yesterday, i.yesterday.map((x) => item(x, i.fmt))),
    "",
    ...part(i.labels.today, i.today.map((x) => item(x, i.fmt))),
    "",
    ...part(i.labels.blocker, blocker ? blocker.split(/\r?\n/).map((l) => `- ${l.trim()}`).filter((l) => l !== "- ") : []),
  ].join("\n");
}

export interface StatusQuest {
  name: string;
  minutes: number;
  done: string[];
}

/** The week's work by project as Markdown: hours, done tasks, and the unplanned share. */
export function weeklyStatusText(i: {
  title: string;
  quests: StatusQuest[];
  unplannedMin: number;
  totalMin: number;
  labels: { unplanned: string; nothing: string };
  fmt: (min: number) => string;
}): string {
  const out = [`**${i.title}**`, ""];
  const shown = i.quests.filter((q) => q.minutes > 0 || q.done.length);
  if (!shown.length) out.push(`- ${i.labels.nothing}`);
  for (const q of shown) {
    out.push(`- **${q.name}**${q.minutes ? ` (${i.fmt(q.minutes)})` : ""}`);
    for (const d of q.done) out.push(`  - ${d} ✅`);
  }
  if (i.unplannedMin > 0 && i.totalMin > 0) {
    out.push("", `${i.labels.unplanned}: ${i.fmt(i.unplannedMin)} (${Math.round((i.unplannedMin / i.totalMin) * 100)} %)`);
  }
  return out.join("\n");
}

// ---------------------------------------------------------------- life slots

const WD_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

/** `life_days` of a week note: quest name → JS weekdays, from `[mon, thu]` (or numbers 0–6). */
export function parseLifeDays(v: unknown): Record<string, number[]> | null {
  if (!isRecord(v)) return null;
  const out: Record<string, number[]> = {};
  for (const [name, raw] of Object.entries(v)) {
    const list = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(",") : [];
    const days = list
      .map((x) => (typeof x === "number" ? x : WD_KEYS.indexOf(String(x).trim().toLowerCase().slice(0, 3))))
      .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
    out[name] = [...new Set(days)].sort();
  }
  return out;
}

/** Weekdays as written to a note: `[mon, thu]`. */
export function lifeDaysValue(days: number[]): string[] {
  return [...new Set(days)].sort().map((d) => WD_KEYS[d] ?? "mon");
}
