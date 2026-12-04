import type { DayRange, Habit, HabitMark } from "./habits";
import type { Period } from "./periods";
import type { Area, DayOff } from "./work";
import type { WeekGoal } from "./weekgoals";

export type QuestStatus = "active" | "paused" | "done";

export interface Task {
  /** Stable id stored as `🆔 xxxxxx` on the task line (Tasks-plugin compatible). Empty until first needed. */
  id: string;
  text: string;
  done: boolean;
  /** "YYYY-MM-DD" from `✅ date`, if completed. */
  doneDate: string | null;
  /** 0-based line in the quest note. */
  line: number;
  questPath: string;
  /** Name of the stage the task belongs to; null = loose. Names can repeat, stageIndex is the key. */
  stage: string | null;
  stageIndex: number | null;
}

/** Minutes since midnight, end exclusive. */
export interface Span {
  start: number;
  end: number;
}

/** A `###` heading in the Stages section of a quest note. */
export interface Stage {
  /** Position in the section, the key of a stage. */
  index: number;
  /** Heading text without the markers; may be empty. */
  name: string;
  started: string | null;
  target: string | null;
  reached: string | null;
  /** 0-based line of the heading. */
  line: number;
  /** Line after the last line of the body (exclusive). */
  end: number;
}

/** `Vision.md`. */
export interface VisionNote {
  text: string;
  updated: string | null;
  /** Earlier versions, newest first. */
  earlier: { until: string; text: string }[];
}

export interface Quest {
  path: string;
  /** File basename, used as the link target in logs. */
  name: string;
  /** "other" is the built-in inbox for everything that is not quest work. */
  kind: "quest" | "other";
  /** `area: work` in the frontmatter; everything else (and Other) is life. Only used with work mode on. */
  area: Area;
  status: QuestStatus;
  color: string;
  /** Lucide icon name. */
  icon: string;
  /** Why this quest matters — the link to the vision (vertical coherence). */
  why: string;
  /** Planned input per week, in hours. 0 = no target. */
  weeklyHours: number;
  order: number;
  tasks: Task[];
  /** Document order; empty for Other and notes without a Stages section. */
  stages: Stage[];
  /** The `## Habits` section, document order; empty for Other and notes without one. */
  habits: Habit[];
  /** Earlier spans the quest was paused or done (`inactive` frontmatter); the current one comes from the status. */
  inactive: DayRange[];
  /** Days from the frontmatter. */
  created: string | null;
  checkedIn: string | null;
  paused: string | null;
  finished: string | null;
}

export interface Session {
  day: string;
  /** Minutes since midnight. */
  start: number;
  end: number;
  taskText: string;
  /** Quest basename (link target). */
  quest: string;
  taskId: string;
  /** Set when the session was time on a habit (the `🆔 h-…` id); taskId is empty then. */
  habitId?: string;
  /** Free-text note written in Focus. */
  note: string;
  /** 0-based line in the day note. */
  line: number;
}

export interface DayLog {
  path: string;
  day: string;
  /** Planned task ids in order. */
  plan: string[];
  /** Time that is not work, from the `breaks` frontmatter. */
  breaks: Span[];
  sessions: Session[];
  /** `day_started`, minutes since midnight. */
  dayStarted: number | null;
  /** `one_thing`: id of the task chosen when starting the day; "" when unset. */
  oneThing: string;
  /** `day_closed`, minutes since midnight. */
  dayClosed: number | null;
  /** Text of the `## Closing line` section. */
  closingLine: string;
  /** The `## Habit Log` section: mark by habit id. */
  habitLog: Record<string, HabitMark>;
  /** `day_off`: vacation, sick, holiday or comp; null on an ordinary day. */
  dayOff: DayOff | null;
  /** `work_hours`: this day's own work target in hours; null = the usual one. */
  workHours: number | null;
  /** `blocker`: what holds work up, written when closing the workday; read by the standup. */
  blocker: string;
}

export interface Review {
  path: string;
  /** Period id, the file name: "2026-W47", "2026-11", "2026-Q4" or "2026". */
  id: string;
  period: Period;
  /** The ISO week id for weekly reviews; "" for longer periods. */
  week: string;
  answers: Record<string, string>;
  /** `plan_hours`: hours per quest name for the week; null when the note has none. */
  planHours: Record<string, number> | null;
  /** `life_days`: weekdays (0 = Sunday) set aside for each life quest that week; null when the note has none. */
  lifeDays: Record<string, number[]> | null;
  /** `work_focus`: work quests picked as the week's focus by older versions (now the goals' quests); read only. */
  workFocus: string[];
  /** `week_goals`: up to three results the week should bring, with their tasks; empty when none were set. */
  weekGoals: WeekGoal[];
}

export interface RunningTimer {
  /** Empty for a run on the quest itself, without a task (taskText is empty then, too). */
  taskId: string;
  taskText: string;
  quest: string;
  /** Epoch ms. */
  start: number;
  /** Time box in minutes; 0 or missing = open-ended. */
  box?: number;
  /** Session note, written to the session line when the timer stops. */
  note?: string;
  /** Set for time on a habit; taskId is empty then and taskText holds the habit name. */
  habitId?: string;
}

/** The last started work, kept in plugin data so it can be resumed. A quest-only run has an empty taskId and taskText. */
export interface LastWork {
  taskId: string;
  taskText: string;
  quest: string;
  habitId?: string;
}
