// The end-of-day screen: one day's numbers, a rank and the trophies earned. Pure; no Obsidian imports.
import { addDays } from "./dates";
import type { Session } from "./model";
import { dur, streak } from "./stats";

export type Rank = "S" | "A" | "B" | "C";
export type TrophyId = "record" | "marathon" | "deep" | "sweep" | "oneThing" | "streak" | "early" | "explorer" | "habits";

export interface Trophy {
  id: TrophyId;
  /** Number for the label (streak days, minutes of the longest session); 0 when the label has none. */
  n: number;
}

export interface DaySummaryInput {
  day: string;
  /** Sessions of every day; the day's own and the history for streak and record. */
  sessions: Session[];
  /** Quest name of each task completed on the day. */
  doneQuests: string[];
  /** The day's own plan: done flags of the tasks it lists. */
  planned: boolean[];
  habitsDone: number;
  oneThingDone: boolean;
  /** Scales the rank thresholds (1 = an 8-hour day); a life evening uses a smaller scale than a workday. */
  rankScale?: number;
}

export interface QuestLine {
  quest: string;
  minutes: number;
  tasks: number;
}

export interface DaySummary {
  minutes: number;
  sessions: number;
  /** Minutes of the longest session. */
  longest: number;
  tasks: number;
  habits: number;
  streak: number;
  xp: number;
  /** Null for a day with nothing in it. */
  rank: Rank | null;
  /** By minutes, then tasks. */
  quests: QuestLine[];
  trophies: Trophy[];
}

/** XP: one per focused minute, plus a bonus per task and per habit. */
export const XP_TASK = 20;
export const XP_HABIT = 10;
const RANKS: [Rank, number][] = [
  ["S", 420],
  ["A", 270],
  ["B", 150],
];

export function rankOf(xp: number, scale = 1): Rank | null {
  if (xp <= 0) return null;
  const k = scale > 0 && Number.isFinite(scale) ? scale : 1;
  for (const [r, min] of RANKS) if (xp >= min * k) return r;
  return "C";
}

/** Earlier days needed before "new record" means anything. */
const RECORD_HISTORY = 3;

export function daySummary(i: DaySummaryInput): DaySummary {
  const own = i.sessions.filter((s) => s.day === i.day);
  const minutes = own.reduce((a, s) => a + dur(s), 0);
  const longest = own.reduce((a, s) => Math.max(a, dur(s)), 0);
  const tasks = i.doneQuests.length;

  const byQuest = new Map<string, QuestLine>();
  const line = (q: string) => {
    let l = byQuest.get(q);
    if (!l) byQuest.set(q, (l = { quest: q, minutes: 0, tasks: 0 }));
    return l;
  };
  for (const s of own) line(s.quest).minutes += dur(s);
  for (const q of i.doneQuests) line(q).tasks += 1;
  const quests = [...byQuest.values()].sort((a, b) => b.minutes - a.minutes || b.tasks - a.tasks || a.quest.localeCompare(b.quest));

  const withTime = new Set(i.sessions.filter((s) => s.day <= i.day && dur(s) > 0).map((s) => s.day));
  const run = withTime.has(i.day) ? streak(withTime, i.day, addDays) : 0;

  const earlier = new Map<string, number>();
  for (const s of i.sessions) if (s.day < i.day) earlier.set(s.day, (earlier.get(s.day) ?? 0) + dur(s));
  const best = Math.max(0, ...earlier.values());

  const first = own.length ? Math.min(...own.map((s) => s.start)) : null;
  const trophies: Trophy[] = [];
  if (earlier.size >= RECORD_HISTORY && minutes > best) trophies.push({ id: "record", n: 0 });
  if (minutes >= 6 * 60) trophies.push({ id: "marathon", n: 0 });
  if (longest >= 90) trophies.push({ id: "deep", n: longest });
  if (i.planned.length > 0 && i.planned.every(Boolean)) trophies.push({ id: "sweep", n: 0 });
  if (i.oneThingDone) trophies.push({ id: "oneThing", n: 0 });
  if (run >= 3) trophies.push({ id: "streak", n: run });
  if (first !== null && first < 8 * 60) trophies.push({ id: "early", n: 0 });
  if (quests.filter((q) => q.minutes > 0).length >= 3) trophies.push({ id: "explorer", n: 0 });
  if (i.habitsDone >= 3) trophies.push({ id: "habits", n: i.habitsDone });

  const xp = minutes + XP_TASK * tasks + XP_HABIT * i.habitsDone;
  return { minutes, sessions: own.length, longest, tasks, habits: i.habitsDone, streak: run, xp, rank: rankOf(xp, i.rankScale), quests, trophies };
}
