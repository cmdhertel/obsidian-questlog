// Week goals: up to three results a week should bring, each with an optional quest and the tasks that lead to it.
// Kept in the week note as `week_goals`; planned top-down in Plan the week and checked in the week review.
// Pure, no Obsidian imports.
import type { Session } from "./model";

export const MAX_GOALS = 3;

export const GOAL_STATUSES = ["reached", "partly", "missed"] as const;
export type GoalStatus = (typeof GOAL_STATUSES)[number];

export interface WeekGoal {
  text: string;
  /** Quest name; "" when the goal belongs to no quest. */
  quest: string;
  /** 🆔 ids of the tasks that lead to the goal, in the order they were added. */
  tasks: string[];
  /** Set in the week review; null until then. */
  status: GoalStatus | null;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : typeof v === "number" ? String(v) : "");

/** `week_goals` of a week note. Takes objects or plain strings; drops empty ones, keeps at most three. */
export function parseWeekGoals(v: unknown): WeekGoal[] {
  if (!Array.isArray(v)) return [];
  const out: WeekGoal[] = [];
  for (const raw of v) {
    const g: Record<string, unknown> = isRecord(raw) ? raw : { text: raw };
    const text = str(g.text);
    if (!text) continue;
    // A quest written as a link ("[[Spanish]]") counts as its name.
    const quest = str(g.quest).replace(/^\[\[(.*?)(\|.*)?\]\]$/, "$1").trim();
    const list: unknown[] = Array.isArray(g.tasks) ? g.tasks : typeof g.tasks === "string" ? g.tasks.split(",") : [];
    const tasks = [...new Set(list.map(str).filter(Boolean))];
    const status = GOAL_STATUSES.find((s) => s === str(g.status).toLowerCase()) ?? null;
    out.push({ text, quest, tasks, status });
    if (out.length === MAX_GOALS) break;
  }
  return out;
}

/** Goals as written to a note: empty fields left out, so a plain goal is one line of text. */
export function weekGoalsValue(goals: WeekGoal[]): Record<string, unknown>[] {
  return cleanGoals(goals).map((g) => {
    const o: Record<string, unknown> = { text: g.text };
    if (g.quest) o.quest = g.quest;
    if (g.tasks.length) o.tasks = [...g.tasks];
    if (g.status) o.status = g.status;
    return o;
  });
}

/** Goals with text only, trimmed, at most three; a task id stays with the first goal that lists it. */
export function cleanGoals(goals: WeekGoal[]): WeekGoal[] {
  const seen = new Set<string>();
  const out: WeekGoal[] = [];
  for (const g of goals) {
    const text = str(g.text);
    if (!text) continue;
    const tasks = g.tasks.filter((id) => id && !seen.has(id));
    for (const id of tasks) seen.add(id);
    out.push({ text, quest: g.quest.trim(), tasks, status: g.status });
    if (out.length === MAX_GOALS) break;
  }
  return out;
}

/** Index of the goal a task belongs to, or -1. */
export function goalIndexOf(goals: WeekGoal[], taskId: string): number {
  if (!taskId) return -1;
  return goals.findIndex((g) => g.tasks.includes(taskId));
}

/** Put a task under goal `index` (taking it away from any other goal), or under none with `index = -1`. */
export function assignTask(goals: WeekGoal[], taskId: string, index: number): WeekGoal[] {
  return goals.map((g, i) => {
    const rest = g.tasks.filter((id) => id !== taskId);
    return { ...g, tasks: i === index ? [...rest, taskId] : rest };
  });
}

export interface GoalProgress {
  done: number;
  /** Tasks that still exist; a deleted task no longer counts. */
  total: number;
}

export function goalProgress(goal: WeekGoal, isDone: (id: string) => boolean | null): GoalProgress {
  let done = 0;
  let total = 0;
  for (const id of goal.tasks) {
    const d = isDone(id);
    if (d === null) continue;
    total += 1;
    if (d) done += 1;
  }
  return { done, total };
}

/** What the review suggests before you answer: every task done → reached, some → partly, none → missed. */
export function suggestStatus(p: GoalProgress): GoalStatus | null {
  if (!p.total) return null;
  if (p.done === p.total) return "reached";
  return p.done ? "partly" : "missed";
}

/** Goals of last week worth carrying over: not marked reached and not all of their tasks done. */
export function carryOver(goals: WeekGoal[], isDone: (id: string) => boolean | null): WeekGoal[] {
  return goals
    .filter((g) => g.status !== "reached" && suggestStatus(goalProgress(g, isDone)) !== "reached")
    .map((g) => ({ text: g.text, quest: g.quest, tasks: g.tasks.filter((id) => isDone(id) === false), status: null }));
}

/** Minutes of the sessions spent on goal tasks. */
export function goalMinutes(sessions: Pick<Session, "taskId" | "start" | "end">[], goals: WeekGoal[]): number {
  const ids = new Set(goals.flatMap((g) => g.tasks));
  return sessions.reduce((a, s) => a + (s.taskId && ids.has(s.taskId) ? s.end - s.start : 0), 0);
}

/** The quests the week's goals belong to, once each, in goal order. */
export function goalQuests(goals: WeekGoal[]): string[] {
  return [...new Set(goals.map((g) => g.quest).filter(Boolean))];
}
