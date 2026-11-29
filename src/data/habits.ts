// Habits: recurring input that belongs to a quest, beside its tasks and stages. Pure, no Obsidian imports.
//
// Definitions live in the quest note under `## Habits`, one `### Name` block of `- Key: value` lines each (never
// checkboxes, so they are never read as tasks). Marks live in the day note under `## Habit Log`, one line per habit
// and day. Time lives only in the session lines, which carry the habit id. Expected days are worked out from the
// definitions on the fly; nothing is generated ahead.
import { addDays, daysBetween, isoDay, parseDay, weekStart } from "./dates";
import { bare, bodyStart, codeMask, eolOf, splitLines } from "./lines";
import type { Session } from "./model";
import { insertAt } from "./stages";

export const HABITS_HEADINGS = ["Habits", "Gewohnheiten"];
export const HABIT_LOG_HEADINGS = ["Habit Log", "Gewohnheiten-Log"];
const TASKS_HEADINGS = ["Tasks", "Aufgaben"];

export type HabitFrequency = "daily" | "weekdays" | "weekly";
export type HabitTracking = "binary" | "duration";
export type HabitStatus = "active" | "paused" | "archived";
export type HabitMark = "completed" | "skipped";

/** The part of a habit that decides what is expected; earlier versions are kept with the day they ended. */
export interface HabitConfig {
  frequency: HabitFrequency;
  /** For "weekdays": 0 = Monday … 6 = Sunday, sorted. */
  weekdays: number[];
  /** For "weekly": distinct days per week, 1–7. */
  targetDays: number;
  tracking: HabitTracking;
  /** For "duration": minutes that fulfil a day. */
  targetMinutes: number;
}

/** A closed or open span of days, both ends included. */
export interface DayRange {
  from: string;
  /** null = still open. */
  to: string | null;
}

export interface Habit extends HabitConfig {
  /** Stable key in logs and sessions; independent of the name. */
  id: string;
  name: string;
  /** Quest basename. */
  quest: string;
  description: string;
  status: HabitStatus;
  /** Nothing is expected before this day; null = since it was created (or always, for a hand-written block). */
  start: string | null;
  created: string | null;
  /** Closed pauses; the current one is open while the status is paused. */
  pauses: DayRange[];
  /** Day it was archived; expected days end the day before. */
  archived: string | null;
  /** Earlier configs, each valid up to and including `until`, sorted by `until`. */
  history: { until: string; config: HabitConfig }[];
  /** False when the block cannot be read (no frequency, no weekdays, …); such a habit is shown but never expected. */
  valid: boolean;
  /** 0-based line of the `###` heading. */
  line: number;
}

/** What a create or edit dialog hands over. */
export interface HabitDraft extends HabitConfig {
  name: string;
  description: string;
  start: string;
}

export const WEEKDAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

// ---------------------------------------------------------------- reading values

const KEYS: Record<string, string[]> = {
  id: ["id"],
  frequency: ["frequency", "häufigkeit", "haeufigkeit", "rhythmus"],
  weekdays: ["weekdays", "days", "wochentage", "tage"],
  targetDays: ["target days", "days per week", "zieltage", "tage pro woche"],
  tracking: ["tracking", "erfassung"],
  targetMinutes: ["target minutes", "minutes", "zielminuten", "minuten"],
  status: ["status"],
  start: ["start date", "start", "startdatum", "beginn"],
  created: ["created", "created at", "erstellt"],
  description: ["description", "beschreibung"],
  paused: ["paused", "pause", "pausiert"],
  archived: ["archived", "archiviert"],
};
const KEY_OF = new Map(Object.entries(KEYS).flatMap(([k, names]) => names.map((n) => [n, k] as const)));

const PROP_RE = /^[-*] ([^:]+?):\s*(.*)$/;
const UNTIL_RE = /^(?:until|bis)\s+(\d{4}-\d{2}-\d{2})$/i;
const HEADING_RE = /^###(?: (.*))?$/;
const SECTION_END_RE = /^#{1,2} /;
const DAY_PREFIX: Record<string, number> = { mo: 0, tu: 1, di: 1, we: 2, mi: 2, th: 3, do: 3, fr: 4, sa: 5, su: 6, so: 6 };

function validDay(d: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(d) && isoDay(parseDay(d)) === d;
}

function dayOf(v: string): string | null {
  const d = v.trim().slice(0, 10);
  return validDay(d) ? d : null;
}

function frequencyOf(v: string): { frequency: HabitFrequency; n?: number } | null {
  const s = v.trim().toLowerCase();
  if (/^(daily|täglich|taeglich|every day|jeden tag)$/.test(s)) return { frequency: "daily" };
  if (/^(weekdays|selected days|wochentage|bestimmte tage)$/.test(s)) return { frequency: "weekdays" };
  const m = /^(?:weekly|flexible|wöchentlich|woechentlich|flexibel)(?:\s+(\d))?$/.exec(s);
  if (m) return { frequency: "weekly", ...(m[1] ? { n: Number(m[1]) } : {}) };
  return null;
}

function weekdaysOf(v: string): number[] {
  const out = new Set<number>();
  for (const part of v.split(/[,;/\s]+/)) {
    const d = DAY_PREFIX[part.trim().toLowerCase().slice(0, 2)];
    if (d !== undefined) out.add(d);
  }
  return [...out].sort((a, b) => a - b);
}

function trackingOf(v: string): { tracking: HabitTracking; minutes?: number } | null {
  const s = v.trim().toLowerCase();
  if (/^(binary|done|yes\/no|binär|binaer|ja\/nein|erledigt)$/.test(s)) return { tracking: "binary" };
  const m = /^(?:duration|time|dauer|zeit)(?:\s+(\d+)\s*(?:min|minutes|minuten)?)?$/.exec(s);
  if (m) return { tracking: "duration", ...(m[1] ? { minutes: Number(m[1]) } : {}) };
  return null;
}

function statusOf(v: string): HabitStatus | null {
  const s = v.trim().toLowerCase();
  if (/^(active|aktiv)$/.test(s)) return "active";
  if (/^(paused|pausiert)$/.test(s)) return "paused";
  if (/^(archived|archiviert)$/.test(s)) return "archived";
  return null;
}

function intOf(v: string): number | null {
  const m = /^\s*(\d+)/.exec(v);
  return m ? Number(m[1]) : null;
}

/** "2026-12-01 – 2026-12-05", "2026-12-01 –" (still open) or a single day. */
export function rangeOf(v: string): DayRange | null {
  const m = /^(\d{4}-\d{2}-\d{2})(?:\s*(–|—|\.\.|-|to|bis)\s*(\d{4}-\d{2}-\d{2})?)?$/.exec(v.trim());
  if (!m || !validDay(m[1]!)) return null;
  const from = m[1]!;
  if (!m[2]) return { from, to: from };
  if (!m[3]) return { from, to: null };
  if (!validDay(m[3]) || m[3] < from) return null;
  return { from, to: m[3] };
}

/** Spans from frontmatter: a list of range strings (or one string); anything unreadable is dropped. */
export function parseRanges(v: unknown): DayRange[] {
  const items = Array.isArray(v) ? v : typeof v === "string" ? [v] : [];
  return items.flatMap((x) => {
    const r = typeof x === "string" ? rangeOf(x) : null;
    return r ? [r] : [];
  });
}

export function rangeText(r: DayRange): string {
  return r.to === null ? `${r.from} –` : `${r.from} – ${r.to}`;
}

/** A config written as one line: "daily · binary", "weekly 4 · duration 20 min", "weekdays Mon, Fri · binary". */
export function configText(c: HabitConfig): string {
  const freq =
    c.frequency === "weekly" ? `weekly ${c.targetDays}` : c.frequency === "weekdays" ? `weekdays ${c.weekdays.map((d) => WEEKDAY_NAMES[d]).join(", ")}` : "daily";
  const track = c.tracking === "duration" ? `duration ${c.targetMinutes} min` : "binary";
  return `${freq} · ${track}`;
}

export function parseConfigText(v: string): HabitConfig | null {
  const [f = "", tr = "binary"] = v.split("·").map((x) => x.trim());
  const fm = /^(\S+)\s*(.*)$/.exec(f);
  if (!fm) return null;
  const freq = frequencyOf(fm[1]!);
  const track = trackingOf(tr);
  if (!freq || !track) return null;
  const c: HabitConfig = {
    frequency: freq.frequency,
    weekdays: freq.frequency === "weekdays" ? weekdaysOf(fm[2] ?? "") : [],
    targetDays: freq.frequency === "weekly" ? (intOf(fm[2] ?? "") ?? freq.n ?? 0) : 0,
    tracking: track.tracking,
    targetMinutes: track.tracking === "duration" ? (track.minutes ?? 0) : 0,
  };
  return configValid(c) ? c : null;
}

export function configValid(c: HabitConfig): boolean {
  if (c.frequency === "weekdays" && c.weekdays.length === 0) return false;
  if (c.frequency === "weekly" && !(c.targetDays >= 1 && c.targetDays <= 7)) return false;
  if (c.tracking === "duration" && !(c.targetMinutes >= 1 && c.targetMinutes <= 1440)) return false;
  return true;
}

export function sameConfig(a: HabitConfig, b: HabitConfig): boolean {
  return configText(a) === configText(b);
}

/** Id for a hand-written block without one: stable as long as the name stays, and written down on the first edit. */
export function slugId(name: string): string {
  const slug = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24);
  return `h-${slug || "habit"}`;
}

export function cleanHabitName(name: string): string {
  return name.replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim();
}

// ---------------------------------------------------------------- the Habits section

interface Block {
  /** Heading line. */
  line: number;
  /** Line after the block. */
  end: number;
}

interface Layout {
  ls: string[];
  h: number;
  end: number;
  blocks: Block[];
}

function layout(content: string): Layout {
  const ls = splitLines(content);
  const mask = codeMask(ls);
  let h = -1;
  for (let i = bodyStart(ls); i < ls.length; i++) {
    if (mask[i]) continue;
    const l = bare(ls[i] ?? "").trimEnd();
    if (HABITS_HEADINGS.some((n) => l === `## ${n}`)) {
      h = i;
      break;
    }
  }
  let end = ls.length;
  const blocks: Block[] = [];
  if (h === -1) return { ls, h, end, blocks };
  for (let i = h + 1; i < ls.length; i++) {
    if (!mask[i] && SECTION_END_RE.test(bare(ls[i] ?? ""))) {
      end = i;
      break;
    }
  }
  for (let i = h + 1; i < end; i++) {
    if (mask[i] || !HEADING_RE.test(bare(ls[i] ?? ""))) continue;
    const prev = blocks[blocks.length - 1];
    if (prev) prev.end = i;
    blocks.push({ line: i, end });
  }
  return { ls, h, end, blocks };
}

function readBlock(ls: string[], b: Block, quest: string): Habit | null {
  const name = cleanHabitName((HEADING_RE.exec(bare(ls[b.line] ?? ""))?.[1] ?? "").trim());
  if (!name) return null;
  const props: Record<string, string> = {};
  const pauses: DayRange[] = [];
  const history: Habit["history"] = [];
  for (let i = b.line + 1; i < b.end; i++) {
    const m = PROP_RE.exec(bare(ls[i] ?? "").trim());
    if (!m) continue;
    const rawKey = m[1]!.trim();
    const value = m[2]!.trim();
    const until = UNTIL_RE.exec(rawKey);
    if (until) {
      const c = parseConfigText(value);
      if (c && validDay(until[1]!)) history.push({ until: until[1]!, config: c });
      continue;
    }
    const key = KEY_OF.get(rawKey.toLowerCase());
    if (!key) continue;
    if (key === "paused") {
      const r = rangeOf(value);
      if (r) pauses.push(r);
    } else if (!(key in props)) props[key] = value;
  }
  const freq = frequencyOf(props.frequency ?? "");
  const track = trackingOf(props.tracking ?? "binary") ?? { tracking: "binary" as const };
  const weekdays = weekdaysOf(props.weekdays ?? "");
  // "weekly" with weekdays and no day count is a fixed-day habit ("every Sunday").
  const frequency: HabitFrequency | null =
    freq?.frequency === "weekly" && props.targetDays === undefined && freq.n === undefined && weekdays.length ? "weekdays" : (freq?.frequency ?? null);
  const config: HabitConfig = {
    frequency: frequency ?? "daily",
    weekdays: frequency === "weekdays" ? weekdays : [],
    targetDays: frequency === "weekly" ? (intOf(props.targetDays ?? "") ?? freq?.n ?? 0) : 0,
    tracking: track.tracking,
    targetMinutes: track.tracking === "duration" ? (intOf(props.targetMinutes ?? "") ?? track.minutes ?? 0) : 0,
  };
  const status = statusOf(props.status ?? "") ?? "active";
  const id = /^[\w-]+$/.test(props.id ?? "") ? props.id! : slugId(name);
  history.sort((a, b) => (a.until < b.until ? -1 : a.until > b.until ? 1 : 0));
  return {
    ...config,
    id,
    name,
    quest,
    description: props.description ?? "",
    status,
    start: dayOf(props.start ?? ""),
    created: dayOf(props.created ?? ""),
    pauses: pauses.sort((a, b) => (a.from < b.from ? -1 : 1)),
    archived: dayOf(props.archived ?? ""),
    history,
    valid: frequency !== null && configValid(config),
    line: b.line,
  };
}

/** The habits of a quest note in document order. Blocks without a name are skipped; a repeated id keeps the first. */
export function parseHabits(content: string, quest: string): Habit[] {
  const lay = layout(content);
  const out: Habit[] = [];
  const seen = new Set<string>();
  for (const b of lay.blocks) {
    const h = readBlock(lay.ls, b, quest);
    if (!h || seen.has(h.id)) continue;
    seen.add(h.id);
    out.push(h);
  }
  return out;
}

/** The known lines of a habit, in a fixed order. */
export function habitLines(h: Habit): string[] {
  const out = [`### ${cleanHabitName(h.name)}`, `- ID: ${h.id}`, `- Frequency: ${h.frequency}`];
  if (h.frequency === "weekdays") out.push(`- Weekdays: ${h.weekdays.map((d) => WEEKDAY_NAMES[d]).join(", ")}`);
  if (h.frequency === "weekly") out.push(`- Target days: ${h.targetDays}`);
  out.push(`- Tracking: ${h.tracking}`);
  if (h.tracking === "duration") out.push(`- Target minutes: ${h.targetMinutes}`);
  out.push(`- Status: ${h.status}`);
  if (h.start) out.push(`- Start date: ${h.start}`);
  if (h.created) out.push(`- Created: ${h.created}`);
  const desc = h.description.replace(/\s+/g, " ").trim();
  if (desc) out.push(`- Description: ${desc}`);
  for (const p of h.pauses) out.push(`- Paused: ${rangeText(p)}`);
  if (h.archived) out.push(`- Archived: ${h.archived}`);
  for (const c of h.history) out.push(`- Until ${c.until}: ${configText(c.config)}`);
  return out;
}

/** Lines of a block that are not ours (notes, unknown keys), kept when the block is written again. */
function foreignLines(ls: string[], b: Block): string[] {
  const out: string[] = [];
  for (let i = b.line + 1; i < b.end; i++) {
    const l = bare(ls[i] ?? "");
    const m = PROP_RE.exec(l.trim());
    if (m && (KEY_OF.has(m[1]!.trim().toLowerCase()) || UNTIL_RE.test(m[1]!.trim()))) continue;
    out.push(l);
  }
  while (out.length && out[out.length - 1]!.trim() === "") out.pop();
  return out;
}

/** Replace `count` lines at `at` with `lines` (without line endings), in the file's line ending. */
function replaceLines(ls: string[], at: number, count: number, lines: string[], eol: string): void {
  const toEnd = at + count === ls.length;
  ls.splice(at, count, ...(eol === "\r\n" ? lines.map((l) => `${l}\r`) : lines));
  if (toEnd && eol === "\r\n") {
    const last = ls.length - 1;
    if (ls[last]?.endsWith("\r")) ls[last] = ls[last].slice(0, -1);
  }
}

/** Index after the last non-blank line in [from, to), at least `from`. */
function afterContent(ls: string[], from: number, to: number): number {
  let at = to;
  while (at > from && bare(ls[at - 1] ?? "").trim() === "") at--;
  return at;
}

/** Add a habit at the end of the Habits section; a missing section goes after Tasks, or at the end of the note. */
export function addHabit(content: string, h: Habit, heading: string): string {
  const eol = eolOf(content);
  const lay = layout(content);
  const lines = habitLines(h);
  if (lay.h === -1) {
    const ls = lay.ls;
    const mask = codeMask(ls);
    let tasksEnd = -1;
    for (let i = bodyStart(ls); i < ls.length; i++) {
      if (mask[i] || !TASKS_HEADINGS.some((n) => bare(ls[i] ?? "").trimEnd() === `## ${n}`)) continue;
      tasksEnd = ls.length;
      for (let j = i + 1; j < ls.length; j++) {
        if (!mask[j] && SECTION_END_RE.test(bare(ls[j] ?? ""))) {
          tasksEnd = j;
          break;
        }
      }
      break;
    }
    if (tasksEnd !== -1 && tasksEnd < ls.length) {
      insertAt(ls, tasksEnd, [`## ${heading}`, "", ...lines, ""], eol);
      return ls.join("\n");
    }
    const trimmed = content.replace(/\s*$/, "");
    return `${trimmed}${trimmed ? eol + eol : ""}${[`## ${heading}`, "", ...lines].join(eol)}${eol}`;
  }
  const at = afterContent(lay.ls, lay.h + 1, lay.end);
  const add = ["", ...lines];
  // Keep a blank line before a heading that follows right away.
  if (at === lay.end && lay.end < lay.ls.length) add.push("");
  insertAt(lay.ls, at, add, eol);
  return lay.ls.join("\n");
}

/** Write a habit over the block with the same id (found in fresh content). Unknown lines in the block stay. */
export function writeHabit(content: string, h: Habit): string {
  const lay = layout(content);
  const hit = parseHabitsIndex(lay, h.quest).find((x) => x.id === h.id);
  const b = hit ? lay.blocks[hit.block] : undefined;
  if (!hit || !b) return content;
  // Same meaning as what is there: leave the user's wording alone.
  if (habitLines(hit).join("\n") === habitLines(h).join("\n") && h.id === hit.id && hasIdLine(lay.ls, b)) return content;
  const ls = lay.ls;
  const end = afterContent(ls, b.line + 1, b.end);
  const next = [...habitLines(h), ...foreignLines(ls, b)];
  if (ls.slice(b.line, end).map(bare).join("\n") === next.join("\n")) return content;
  replaceLines(ls, b.line, end - b.line, next, eolOf(content));
  return ls.join("\n");
}

function hasIdLine(lines: string[], b: Block): boolean {
  for (let i = b.line + 1; i < b.end; i++) {
    const m = PROP_RE.exec(bare(lines[i] ?? "").trim());
    if (m && KEY_OF.get(m[1]!.trim().toLowerCase()) === "id") return true;
  }
  return false;
}

/** Habits with the block they come from (blocks without a name or with a repeated id are left out). */
function parseHabitsIndex(lay: Layout, quest: string): (Habit & { block: number })[] {
  const out: (Habit & { block: number })[] = [];
  const seen = new Set<string>();
  lay.blocks.forEach((b, k) => {
    const h = readBlock(lay.ls, b, quest);
    if (!h || seen.has(h.id)) return;
    seen.add(h.id);
    out.push({ ...h, block: k });
  });
  return out;
}

/** Swap a habit with its neighbour in the section. Text between blocks stays where it is. */
export function moveHabit(content: string, quest: string, id: string, dir: -1 | 1): string {
  const lay = layout(content);
  const list = parseHabitsIndex(lay, quest);
  const i = list.findIndex((x) => x.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return content;
  const [a, b] = dir === 1 ? [list[i]!, list[j]!] : [list[j]!, list[i]!];
  const ba = lay.blocks[a.block]!;
  const bb = lay.blocks[b.block]!;
  const ls = lay.ls;
  const endA = afterContent(ls, ba.line + 1, ba.end);
  const endB = afterContent(ls, bb.line + 1, bb.end);
  const linesA = ls.slice(ba.line, endA).map(bare);
  const linesB = ls.slice(bb.line, endB).map(bare);
  const between = ls.slice(endA, bb.line).map(bare);
  replaceLines(ls, ba.line, endB - ba.line, [...linesB, ...between, ...linesA], eolOf(content));
  return ls.join("\n");
}

// ---------------------------------------------------------------- changes to a habit (pure, return a new habit)

export function newHabit(id: string, quest: string, d: HabitDraft, today: string): Habit {
  return {
    ...pickConfig(d),
    id,
    name: cleanHabitName(d.name),
    quest,
    description: d.description.trim(),
    status: "active",
    start: d.start || today,
    created: today,
    pauses: [],
    archived: null,
    history: [],
    valid: configValid(pickConfig(d)),
    line: -1,
  };
}

export function pickConfig(c: HabitConfig): HabitConfig {
  return {
    frequency: c.frequency,
    weekdays: c.frequency === "weekdays" ? [...new Set(c.weekdays)].filter((d) => d >= 0 && d <= 6).sort((a, b) => a - b) : [],
    targetDays: c.frequency === "weekly" ? Math.round(c.targetDays) : 0,
    tracking: c.tracking,
    targetMinutes: c.tracking === "duration" ? Math.round(c.targetMinutes) : 0,
  };
}

/**
 * Apply an edit. A config change on a habit that has already run keeps the old config up to yesterday, so past
 * weeks are judged by the rules they had. Several changes on one day keep the config of the day before.
 */
export function editHabit(h: Habit, d: HabitDraft, today: string): Habit {
  const next = pickConfig(d);
  const history = [...h.history];
  const began = h.start ?? h.created;
  const yesterday = addDays(today, -1);
  if (h.valid && !sameConfig(pickConfig(h), next) && (began === null || began <= yesterday)) {
    if (!history.some((c) => c.until >= yesterday)) history.push({ until: yesterday, config: pickConfig(h) });
  }
  return {
    ...h,
    ...next,
    name: cleanHabitName(d.name) || h.name,
    description: d.description.trim(),
    start: d.start || h.start,
    history,
    valid: configValid(next),
  };
}

const closeOpen = (pauses: DayRange[], yesterday: string): DayRange[] =>
  pauses.flatMap((p) => (p.to !== null ? [p] : p.from <= yesterday ? [{ from: p.from, to: yesterday }] : []));

export function pauseHabit(h: Habit, today: string): Habit {
  if (h.status !== "active") return h;
  return { ...h, status: "paused", pauses: [...closeOpen(h.pauses, addDays(today, -1)), { from: today, to: null }] };
}

/** Back to active from paused or archived: the time away becomes a closed pause. */
export function resumeHabit(h: Habit, today: string): Habit {
  const yesterday = addDays(today, -1);
  if (h.status === "paused") return { ...h, status: "active", pauses: closeOpen(h.pauses, yesterday) };
  if (h.status === "archived") {
    const away = h.archived && h.archived <= yesterday ? [{ from: h.archived, to: yesterday }] : [];
    return { ...h, status: "active", archived: null, pauses: [...closeOpen(h.pauses, yesterday), ...away] };
  }
  return h;
}

export function archiveHabit(h: Habit, today: string): Habit {
  if (h.status === "archived") return h;
  return { ...h, status: "archived", archived: today, pauses: closeOpen(h.pauses, addDays(today, -1)) };
}

// ---------------------------------------------------------------- the Habit Log of a day note

const LOG_RE = /^[-*] ([\w-]+)\s*\|\s*([^|]+?)\s*(?:\|.*)?$/;

function markOf(v: string): HabitMark | null {
  const s = v.trim().toLowerCase();
  if (/^(completed|done|erledigt)$/.test(s)) return "completed";
  if (/^(skipped|skip|übersprungen|uebersprungen|ausgelassen)$/.test(s)) return "skipped";
  return null;
}

function logSection(ls: string[]): [number, number] | null {
  const mask = codeMask(ls);
  for (let i = bodyStart(ls); i < ls.length; i++) {
    if (mask[i] || !HABIT_LOG_HEADINGS.some((n) => bare(ls[i] ?? "").trimEnd() === `## ${n}`)) continue;
    let end = ls.length;
    for (let j = i + 1; j < ls.length; j++) {
      if (!mask[j] && SECTION_END_RE.test(bare(ls[j] ?? ""))) {
        end = j;
        break;
      }
    }
    return [i, end];
  }
  return null;
}

/** Marks of a day by habit id. Repeated lines count once; a completion wins over a skip. */
export function parseHabitLog(content: string): Record<string, HabitMark> {
  const ls = splitLines(content);
  const sec = logSection(ls);
  const out: Record<string, HabitMark> = {};
  if (!sec) return out;
  for (let i = sec[0] + 1; i < sec[1]; i++) {
    const m = LOG_RE.exec(bare(ls[i] ?? "").trim());
    const mark = m ? markOf(m[2]!) : null;
    if (!m || !mark) continue;
    if (out[m[1]!] !== "completed") out[m[1]!] = mark;
  }
  return out;
}

export function logLine(id: string, mark: HabitMark, name: string): string {
  return `- ${id} | ${mark} | ${cleanHabitName(name).replace(/\|/g, "/")}`;
}

/**
 * Set (or with `mark = null`, remove) the mark of a habit in a day note: every line of that habit is replaced by
 * one, so marking twice never counts twice. An empty section goes away; nothing changes when nothing would.
 */
export function setHabitMark(content: string, heading: string, id: string, name: string, mark: HabitMark | null): string {
  const ls = splitLines(content);
  const eol = eolOf(content);
  const sec = logSection(ls);
  const line = mark ? logLine(id, mark, name) : null;
  if (!sec) {
    if (!line) return content;
    const trimmed = content.replace(/\s*$/, "");
    return `${trimmed}${trimmed ? eol + eol : ""}## ${heading}${eol}${line}${eol}`;
  }
  const [h, end] = sec;
  const mine: number[] = [];
  for (let i = h + 1; i < end; i++) {
    const m = LOG_RE.exec(bare(ls[i] ?? "").trim());
    if (m && m[1] === id && markOf(m[2]!)) mine.push(i);
  }
  if (line && mine.length === 1 && bare(ls[mine[0]!]!) === line) return content;
  if (!line && mine.length === 0) return content;
  const first = mine[0];
  for (const i of [...mine].reverse()) ls.splice(i, 1);
  const newEnd = end - mine.length;
  if (line) {
    const at = first ?? afterContent(ls, h + 1, newEnd);
    insertAt(ls, at, first === undefined && at === newEnd && newEnd < ls.length ? [line, ""] : [line], eol);
    return ls.join("\n");
  }
  // Drop the section when nothing is left in it.
  const left = ls.slice(h + 1, newEnd).some((l) => bare(l).trim() !== "");
  if (left) return fixLast(ls, eol).join("\n");
  if (newEnd < ls.length) {
    ls.splice(h, newEnd - h);
    return ls.join("\n");
  }
  const before = ls.slice(0, h).join("\n").replace(/\s*$/, "");
  return before ? before + eol : "";
}

function fixLast(ls: string[], eol: string): string[] {
  if (eol !== "\r\n") return ls;
  const last = ls.length - 1;
  if (ls[last]?.endsWith("\r")) ls[last] = ls[last].slice(0, -1);
  return ls;
}

// ---------------------------------------------------------------- what the days hold

export interface HabitFacts {
  /** habit id -> day -> mark. */
  marks: Map<string, Map<string, HabitMark>>;
  /** habit id -> day -> minutes from sessions. */
  minutes: Map<string, Map<string, number>>;
}

export function habitFacts(days: Iterable<{ day: string; habitLog?: Record<string, HabitMark>; sessions: Session[] }>): HabitFacts {
  const marks = new Map<string, Map<string, HabitMark>>();
  const minutes = new Map<string, Map<string, number>>();
  for (const d of days) {
    for (const [id, mark] of Object.entries(d.habitLog ?? {})) {
      let m = marks.get(id);
      if (!m) marks.set(id, (m = new Map<string, HabitMark>()));
      m.set(d.day, mark);
    }
    for (const s of d.sessions) {
      if (!s.habitId) continue;
      let m = minutes.get(s.habitId);
      if (!m) minutes.set(s.habitId, (m = new Map<string, number>()));
      m.set(s.day, (m.get(s.day) ?? 0) + (s.end - s.start));
    }
  }
  return { marks, minutes };
}

/** Days a quest was paused or done, from its frontmatter: the recorded spans plus the current one. */
export function questOff(q: { status: string; paused: string | null; finished: string | null; inactive?: DayRange[] }, today: string): DayRange[] {
  const out = [...(q.inactive ?? [])];
  if (q.status === "paused") out.push({ from: q.paused ?? today, to: null });
  else if (q.status === "done") out.push({ from: q.finished ?? q.paused ?? today, to: null });
  return out;
}

/** The span a quest was away before it changes status from `from`; null when there is nothing to keep. */
export function awaySpan(from: string, paused: string | null, finished: string | null, today: string): DayRange | null {
  const since = from === "paused" ? paused : from === "done" ? finished : null;
  const yesterday = addDays(today, -1);
  return since && since <= yesterday ? { from: since, to: yesterday } : null;
}

// ---------------------------------------------------------------- scheduling

export interface HabitContext {
  facts: HabitFacts;
  /** Days the quest was paused or done. */
  off: DayRange[];
  today: string;
}

const inRange = (day: string, r: DayRange) => day >= r.from && (r.to === null || day <= r.to);

/** Monday = 0 … Sunday = 6. */
export function weekdayOf(day: string): number {
  return (parseDay(day).getDay() + 6) % 7;
}

/** The config that held on `day`. */
export function configOn(h: Habit, day: string): HabitConfig {
  return h.history.find((c) => c.until >= day)?.config ?? pickConfig(h);
}

/**
 * Whether the habit runs on `day` at all: readable, started, not paused or archived, its quest not away. The status
 * rules the present: an open pause only counts while the habit is paused, an archive date only while it is
 * archived; a status without its date (a hand edit) takes effect from today, so the past keeps its history.
 */
export function activeOn(h: Habit, day: string, off: DayRange[], today: string): boolean {
  if (!h.valid) return false;
  const began = h.start ?? h.created;
  if (began && day < began) return false;
  if (h.status === "archived" && day >= (h.archived ?? today)) return false;
  for (const p of h.pauses) {
    if (p.to === null && h.status !== "paused") continue;
    if (inRange(day, p)) return false;
  }
  if (h.status === "paused" && day >= today && !h.pauses.some((p) => p.to === null)) return false;
  return !off.some((r) => inRange(day, r));
}

/** Whether a fixed-day habit asks for `day`; flexible habits never ask for a given day. */
export function scheduledOn(c: HabitConfig, day: string): boolean {
  if (c.frequency === "daily") return true;
  if (c.frequency === "weekdays") return c.weekdays.includes(weekdayOf(day));
  return false;
}

export function minutesOn(h: Habit, day: string, facts: HabitFacts): number {
  return facts.minutes.get(h.id)?.get(day) ?? 0;
}

export function markOn(h: Habit, day: string, facts: HabitFacts): HabitMark | null {
  return facts.marks.get(h.id)?.get(day) ?? null;
}

/** A day counts as fulfilled once: by a completion, or for duration habits by reaching the target. Never in the future. */
export function fulfilledOn(h: Habit, day: string, ctx: Pick<HabitContext, "facts" | "today">): boolean {
  if (day > ctx.today) return false;
  if (markOn(h, day, ctx.facts) === "completed") return true;
  const c = configOn(h, day);
  return c.tracking === "duration" && c.targetMinutes > 0 && minutesOn(h, day, ctx.facts) >= c.targetMinutes;
}

export type DayStatus = "done" | "skipped" | "missed" | "due" | "open" | "rest" | "off" | "future";

/**
 * One day of one habit. Fixed days: done, skipped, missed (past), due (today) or future. Flexible habits: done,
 * skipped or open (a day that could count). Days the habit does not ask for are rest; inactive days are off.
 */
export function dayStatus(h: Habit, day: string, ctx: HabitContext): DayStatus {
  if (!activeOn(h, day, ctx.off, ctx.today)) return "off";
  if (fulfilledOn(h, day, ctx)) return "done";
  const c = configOn(h, day);
  const flexible = c.frequency === "weekly";
  if (!flexible && !scheduledOn(c, day)) return "rest";
  if (day > ctx.today) return "future";
  if (markOn(h, day, ctx.facts) === "skipped") return "skipped";
  if (flexible) return "open";
  return day < ctx.today ? "missed" : "due";
}

export interface HabitTally {
  /** Days asked for in the span, future days included (for "3/7 days"). */
  goal: number;
  /** Fulfilled days that count, at most `goal`. */
  done: number;
  /** Days that are settled: past, done or skipped, and for flexible weeks what can no longer be reached. */
  expected: number;
  /** Fulfilled days among the expected ones. */
  fulfilled: number;
  /** Minutes of habit sessions in the span. */
  minutes: number;
}

const zero = (): HabitTally => ({ goal: 0, done: 0, expected: 0, fulfilled: 0, minutes: 0 });

function add(a: HabitTally, b: HabitTally): HabitTally {
  return { goal: a.goal + b.goal, done: a.done + b.done, expected: a.expected + b.expected, fulfilled: a.fulfilled + b.fulfilled, minutes: a.minutes + b.minutes };
}

/**
 * One week (by its Monday). Fixed days count one by one; flexible days count against min(target, days the habit
 * ran that week), so a late start or a pause never asks for more than is possible, and extra days never carry over.
 * Today counts only once it is done or skipped, the rest of a flexible week only once it can no longer be reached.
 * `days` limits which days of the week take part (for months and years); flexible weeks take part as a whole.
 */
export function weekTally(h: Habit, monday: string, ctx: HabitContext, days?: (day: string) => boolean): HabitTally {
  const t = zero();
  const flex: string[] = [];
  let flexTarget = 0;
  for (let i = 0; i < 7; i++) {
    const day = addDays(monday, i);
    const counts = !days || days(day);
    if (counts) t.minutes += minutesOn(h, day, ctx.facts);
    if (!activeOn(h, day, ctx.off, ctx.today)) continue;
    const c = configOn(h, day);
    if (c.frequency === "weekly") {
      flex.push(day);
      flexTarget = c.targetDays;
      continue;
    }
    if (!counts || !scheduledOn(c, day)) continue;
    const done = fulfilledOn(h, day, ctx);
    t.goal++;
    if (done) t.done++;
    if (day < ctx.today || done || (day === ctx.today && markOn(h, day, ctx.facts) === "skipped")) {
      t.expected++;
      if (done) t.fulfilled++;
    }
  }
  if (flex.length && (!days || flexCounts(monday, days))) {
    const goal = Math.min(flexTarget, flex.length);
    const got = flex.filter((d) => fulfilledOn(h, d, ctx)).length;
    const open = flex.filter((d) => d >= ctx.today && !fulfilledOn(h, d, ctx) && !(d === ctx.today && markOn(h, d, ctx.facts) === "skipped")).length;
    const done = Math.min(got, goal);
    const missed = Math.max(0, goal - got - open);
    t.goal += goal;
    t.done += done;
    t.expected += done + missed;
    t.fulfilled += done;
  }
  return t;
}

/** A flexible week belongs to the span that holds its Thursday, as ISO weeks belong to a year. */
function flexCounts(monday: string, days: (day: string) => boolean): boolean {
  return days(addDays(monday, 3));
}

/** All weeks that touch [from, to]; days outside the span do not count. */
export function spanTally(h: Habit, from: string, to: string, ctx: HabitContext): HabitTally {
  let t = zero();
  const inSpan = (d: string) => d >= from && d <= to;
  for (let m = weekStart(from); m <= to; m = addDays(m, 7)) t = add(t, weekTally(h, m, ctx, inSpan));
  return t;
}

/** Consistency in percent (0–100), or null when nothing was expected. */
export function rate(t: Pick<HabitTally, "expected" | "fulfilled">): number | null {
  if (t.expected <= 0) return null;
  return Math.min(100, (t.fulfilled / t.expected) * 100);
}

/** Whether the habit asked for anything in the span (so a quiet, paused or not-yet-started habit can be left out). */
export function ranIn(h: Habit, from: string, to: string, ctx: Pick<HabitContext, "off" | "today">): boolean {
  const n = daysBetween(from, to);
  for (let i = 0; i <= n; i++) if (activeOn(h, addDays(from, i), ctx.off, ctx.today)) return true;
  return false;
}

// ---------------------------------------------------------------- today

export type TodayState =
  /** Fixed day, not done yet. */
  | "due"
  /** Flexible, weekly goal still open. */
  | "open"
  | "done"
  | "skipped"
  /** Flexible, weekly goal reached. */
  | "met"
  /** Not asked for today. */
  | "rest"
  /** Paused, archived, not started, quest away, or unreadable. */
  | "off";

export interface HabitToday {
  state: TodayState;
  /** This week: fulfilled days and days asked for. */
  week: { done: number; goal: number };
  /** Duration habits: minutes today and the target; null for binary habits. */
  minutes: { done: number; target: number } | null;
  config: HabitConfig;
}

export function habitToday(h: Habit, ctx: HabitContext): HabitToday {
  const day = ctx.today;
  const config = configOn(h, day);
  const w = weekTally(h, weekStart(day), ctx);
  const minutes = config.tracking === "duration" ? { done: minutesOn(h, day, ctx.facts), target: config.targetMinutes } : null;
  const week = { done: w.done, goal: w.goal };
  const s = dayStatus(h, day, ctx);
  let state: TodayState;
  if (s === "off") state = "off";
  else if (s === "done") state = "done";
  else if (s === "skipped") state = "skipped";
  else if (s === "rest") state = "rest";
  else if (s === "open") state = w.done >= w.goal ? "met" : "open";
  else state = "due";
  return { state, week, minutes, config };
}

/** Habits worth showing for today: due or open first, done after; rest, met, skipped and off are left out. */
export function todayList<T extends { today: HabitToday }>(items: T[]): T[] {
  const rank: Partial<Record<TodayState, number>> = { due: 0, open: 1, done: 2 };
  return items.filter((x) => rank[x.today.state] !== undefined).sort((a, b) => rank[a.today.state]! - rank[b.today.state]!);
}

/** The habits that run at all now: not archived, not paused, readable. */
export function isLive(h: Habit): boolean {
  return h.valid && h.status === "active";
}

/** Sunday of the week that starts on `monday`. */
export function lastDayOf(monday: string): string {
  return addDays(monday, 6);
}

/** Monday of each of the `n` weeks up to and including the week of `day`, oldest first. */
export function lastWeeks(day: string, n: number): string[] {
  const m = weekStart(day);
  return Array.from({ length: n }, (_, i) => addDays(m, -7 * (n - 1 - i)));
}

// ---------------------------------------------------------------- review

export type Trend = "up" | "down" | "flat";

/** A closed range of days, both ends included. */
export interface Span {
  from: string;
  to: string;
}

/** Direction between two rates: ten points or more is a change, less is "flat"; null when either has no rate. */
export function trendOf(now: number | null, before: number | null, step = 10): Trend | null {
  if (now === null || before === null) return null;
  if (now - before >= step) return "up";
  if (before - now >= step) return "down";
  return "flat";
}

export interface WeekCell {
  monday: string;
  tally: HabitTally;
  rate: number | null;
}

export interface ReviewRow {
  habit: Habit;
  /** The span under review. */
  tally: HabitTally;
  rate: number | null;
  /** Against the span right before it, of the same kind (previous week, month …). */
  trend: Trend | null;
  /** Whole weeks up to the one holding the span's last day (or today, if earlier), oldest first. */
  weeks: WeekCell[];
}

/**
 * Consistency of each habit that asked for something in `span`: the span's tally and rate, the trend against
 * `before`, and a strip of `weeks` weeks. Habits that asked for nothing (not started, paused, quest resting,
 * invalid) are left out, so an empty list means "nothing expected". Archived habits keep their history.
 */
export function reviewRows(
  items: { habit: Habit; ctx: HabitContext }[],
  span: Span,
  before: Span,
  weeks: number,
): ReviewRow[] {
  const rows: ReviewRow[] = [];
  for (const { habit, ctx } of items) {
    if (!habit.valid || !ranIn(habit, span.from, span.to, ctx)) continue;
    const tally = spanTally(habit, span.from, span.to, ctx);
    if (tally.goal <= 0) continue;
    const r = rate(tally);
    const prev = rate(spanTally(habit, before.from, before.to, ctx));
    const end = span.to < ctx.today ? span.to : ctx.today;
    const cells = lastWeeks(end, weeks).map((monday) => {
      const w = weekTally(habit, monday, ctx);
      return { monday, tally: w, rate: rate(w) };
    });
    rows.push({ habit, tally, rate: r, trend: trendOf(r, prev), weeks: cells });
  }
  return rows;
}
