import { describe, expect, it } from "vitest";
import { addDays } from "../src/data/dates";
import * as hb from "../src/data/habits";
import * as md from "../src/data/markdown";
import type { Session } from "../src/data/model";

const NOTE = `---
type: quest
status: active
---

## Tasks
- [ ] Buy a notebook 🆔 abc123

## Habits

### Journaling
- ID: h-journal
- Frequency: daily
- Tracking: duration
- Target minutes: 10
- Status: active
- Start date: 2026-11-01
- Created: 2026-11-01
a note of my own

### Reading
- ID: h-read
- Frequency: weekly
- Target days: 4
- Tracking: duration
- Target minutes: 20
- Status: active
- Start date: 2026-11-01

### Weekly reflection
- ID: h-reflect
- Frequency: weekdays
- Weekdays: Sun
- Status: active

## Check-ins
- 2026-11-20 · keep · fine
`;

const crlf = (s: string) => s.replace(/\n/g, "\r\n");
const draft = (over: Partial<hb.HabitDraft> = {}): hb.HabitDraft => ({
  name: "Meditation", description: "", start: "2026-11-29", frequency: "daily", weekdays: [], targetDays: 0, tracking: "binary", targetMinutes: 0, ...over,
});
const habit = (over: Partial<hb.Habit> = {}): hb.Habit => ({
  ...hb.newHabit("h-x", "Q", draft({ start: "2026-11-02" }), "2026-11-02"),
  ...over,
});
const session = (day: string, start: number, end: number, habitId?: string): Session => ({
  day, start, end, taskText: "t", quest: "Q", taskId: "", note: "", line: 0, ...(habitId ? { habitId } : {}),
});

/** A context from marks and sessions; `today` is Sunday 2026-11-29 unless given. */
function ctx(o: { marks?: [string, hb.HabitMark][]; sessions?: Session[]; off?: hb.DayRange[]; today?: string; id?: string } = {}): hb.HabitContext {
  const id = o.id ?? "h-x";
  const days = new Map<string, { day: string; habitLog: Record<string, hb.HabitMark>; sessions: Session[] }>();
  const get = (day: string) => days.get(day) ?? (days.set(day, { day, habitLog: {}, sessions: [] }), days.get(day)!);
  for (const [day, m] of o.marks ?? []) get(day).habitLog[id] = m;
  for (const s of o.sessions ?? []) get(s.day).sessions.push(s);
  return { facts: hb.habitFacts(days.values()), off: o.off ?? [], today: o.today ?? "2026-11-29" };
}
const done = (...days: string[]): [string, hb.HabitMark][] => days.map((d) => [d, "completed"]);

describe("parseHabits", () => {
  it("reads the blocks of the Habits section", () => {
    const hs = hb.parseHabits(NOTE, "Self-Reflection");
    expect(hs.map((h) => [h.id, h.name, h.frequency, h.tracking, h.targetMinutes, h.targetDays, h.weekdays, h.valid])).toEqual([
      ["h-journal", "Journaling", "daily", "duration", 10, 0, [], true],
      ["h-read", "Reading", "weekly", "duration", 20, 4, [], true],
      ["h-reflect", "Weekly reflection", "weekdays", "binary", 0, 0, [6], true],
    ]);
    expect(hs[0]!.quest).toBe("Self-Reflection");
    expect(hs[0]!.start).toBe("2026-11-01");
    expect(hs[2]!.start).toBeNull();
  });

  it("never reads habits as tasks", () => {
    expect(md.parseTasks(NOTE, "q.md").map((t) => t.text)).toEqual(["Buy a notebook"]);
  });

  it("reads German keys and values", () => {
    const de = `## Gewohnheiten\n\n### Lesen\n- ID: h-lesen\n- Häufigkeit: wöchentlich\n- Zieltage: 3\n- Erfassung: Dauer\n- Zielminuten: 15\n- Status: pausiert\n- Pausiert: 2026-11-20 –\n- Wochentage: Mo, Mi\n`;
    const [h] = hb.parseHabits(de, "Q");
    expect(h).toMatchObject({ id: "h-lesen", frequency: "weekly", targetDays: 3, tracking: "duration", targetMinutes: 15, status: "paused" });
    expect(h!.pauses).toEqual([{ from: "2026-11-20", to: null }]);
  });

  it("reads weekly with fixed weekdays as a weekday habit", () => {
    const [h] = hb.parseHabits("## Habits\n### Review\n- Frequency: weekly\n- Weekdays: Sun\n", "Q");
    expect(h).toMatchObject({ frequency: "weekdays", weekdays: [6], valid: true });
  });

  it("keeps unreadable blocks as invalid, never throws", () => {
    const hs = hb.parseHabits("## Habits\n### A\n- Frequency: sometimes\n### B\n- Frequency: weekdays\n### C\n- Frequency: weekly\n- Target days: 9\n###\n- ID: h-noname\n", "Q");
    expect(hs.map((h) => [h.name, h.valid])).toEqual([["A", false], ["B", false], ["C", false]]);
  });

  it("gives a block without an id a stable id from its name, and keeps the first of a repeated id", () => {
    const hs = hb.parseHabits("## Habits\n### Morgenlauf über 5 km\n- Frequency: daily\n### Twin\n- ID: h-a\n- Frequency: daily\n### Twin 2\n- ID: h-a\n- Frequency: daily\n", "Q");
    expect(hs.map((h) => h.id)).toEqual(["h-morgenlauf-uber-5-km", "h-a"]);
  });

  it("ignores ### headings outside the section and in code blocks", () => {
    const c = "## Stages\n### Research\n## Habits\n```\n### Not a habit\n```\n### Real\n- Frequency: daily\n";
    expect(hb.parseHabits(c, "Q").map((h) => h.name)).toEqual(["Real"]);
  });

  it("returns nothing for a note without the section", () => {
    expect(hb.parseHabits("## Tasks\n- [ ] a\n", "Q")).toEqual([]);
  });
});

describe("writing habits", () => {
  it("writing a habit unchanged leaves the note byte for byte", () => {
    for (const c of [NOTE, crlf(NOTE)]) {
      for (const h of hb.parseHabits(c, "Q")) expect(hb.writeHabit(c, h)).toBe(c);
    }
  });

  it("adds a section after Tasks and before the next section", () => {
    const c = "---\ntype: quest\n---\n\n## Tasks\n- [ ] a\n\n## Check-ins\n- x\n";
    const h = hb.newHabit("h-abc", "Q", draft(), "2026-11-29");
    const out = hb.addHabit(c, h, "Habits");
    expect(out).toBe(
      "---\ntype: quest\n---\n\n## Tasks\n- [ ] a\n\n## Habits\n\n### Meditation\n- ID: h-abc\n- Frequency: daily\n- Tracking: binary\n- Status: active\n- Start date: 2026-11-29\n- Created: 2026-11-29\n\n## Check-ins\n- x\n",
    );
    expect(hb.parseHabits(out, "Q").map((x) => x.id)).toEqual(["h-abc"]);
    expect(md.parseTasks(out, "q").length).toBe(1);
  });

  it("appends a section to a note without Tasks, and to an existing section", () => {
    const one = hb.addHabit("# Note\n", hb.newHabit("h-1", "Q", draft({ name: "One" }), "2026-11-29"), "Gewohnheiten");
    expect(one.startsWith("# Note\n\n## Gewohnheiten\n\n### One\n")).toBe(true);
    const two = hb.addHabit(one, hb.newHabit("h-2", "Q", draft({ name: "Two" }), "2026-11-29"), "Habits");
    expect(hb.parseHabits(two, "Q").map((x) => x.name)).toEqual(["One", "Two"]);
    expect(two).toContain("- Created: 2026-11-29\n\n### Two\n");
    expect(two.endsWith("- Created: 2026-11-29\n")).toBe(true);
  });

  it("keeps CRLF line endings", () => {
    const c = crlf("## Tasks\n- [ ] a\n\n## Habits\n\n### One\n- ID: h-1\n- Frequency: daily\n");
    const out = hb.addHabit(c, hb.newHabit("h-2", "Q", draft({ name: "Two" }), "2026-11-29"), "Habits");
    expect(out.replace(/\r\n/g, "").includes("\n")).toBe(false);
    const [one] = hb.parseHabits(out, "Q");
    const renamed = hb.writeHabit(out, { ...one!, name: "Uno" });
    expect(renamed.replace(/\r\n/g, "").includes("\n")).toBe(false);
    expect(hb.parseHabits(renamed, "Q").map((x) => x.name)).toEqual(["Uno", "Two"]);
  });

  it("keeps lines of its own in a block and writes a missing id on the first edit", () => {
    const [j] = hb.parseHabits(NOTE, "Q");
    const out = hb.writeHabit(NOTE, { ...j!, name: "Journal" });
    expect(out).toContain("### Journal\n- ID: h-journal\n");
    expect(out).toContain("a note of my own\n\n### Reading");
    const c = "## Habits\n### Walk\n- Frequency: daily\n";
    const [w] = hb.parseHabits(c, "Q");
    expect(hb.writeHabit(c, { ...w!, description: "outside" })).toContain("- ID: h-walk\n");
  });

  it("moves a habit past its neighbour", () => {
    const out = hb.moveHabit(NOTE, "Q", "h-read", -1);
    expect(hb.parseHabits(out, "Q").map((h) => h.id)).toEqual(["h-read", "h-journal", "h-reflect"]);
    expect(hb.moveHabit(out, "Q", "h-read", -1)).toBe(out);
    expect(hb.moveHabit(hb.moveHabit(NOTE, "Q", "h-read", 1), "Q", "h-read", -1)).toBe(NOTE);
    const c = crlf(NOTE);
    expect(hb.moveHabit(hb.moveHabit(c, "Q", "h-reflect", -1), "Q", "h-reflect", 1)).toBe(c);
  });
});

describe("changing a habit", () => {
  it("keeps the old config up to yesterday when one that has run changes", () => {
    const h = habit({ start: "2026-11-02" });
    const e = hb.editHabit(h, draft({ start: "2026-11-02", frequency: "weekly", targetDays: 3, tracking: "duration", targetMinutes: 20 }), "2026-11-29");
    expect(e.history).toEqual([{ until: "2026-11-28", config: hb.pickConfig(h) }]);
    expect(hb.configOn(e, "2026-11-28").frequency).toBe("daily");
    expect(hb.configOn(e, "2026-11-29")).toMatchObject({ frequency: "weekly", targetDays: 3 });
    // A second change on the same day keeps what held yesterday.
    const again = hb.editHabit(e, draft({ frequency: "weekly", targetDays: 5 }), "2026-11-29");
    expect(again.history).toEqual(e.history);
    // Survives a round trip through the note.
    const c = hb.addHabit("", again, "Habits");
    expect(c).toContain("- Until 2026-11-28: daily · binary\n");
    expect(hb.parseHabits(c, "Q")[0]!.history).toEqual(again.history);
  });

  it("writes no history for a rename or a habit that has not run yet", () => {
    const h = habit({ start: "2026-11-02" });
    expect(hb.editHabit(h, draft({ name: "Sit" }), "2026-11-29").history).toEqual([]);
    expect(hb.editHabit(habit({ start: "2026-11-29" }), draft({ frequency: "weekly", targetDays: 2 }), "2026-11-29").history).toEqual([]);
  });

  it("pauses, resumes, archives and restores with closed spans", () => {
    const h = habit();
    const p = hb.pauseHabit(h, "2026-11-20");
    expect(p).toMatchObject({ status: "paused", pauses: [{ from: "2026-11-20", to: null }] });
    const r = hb.resumeHabit(p, "2026-11-25");
    expect(r).toMatchObject({ status: "active", pauses: [{ from: "2026-11-20", to: "2026-11-24" }] });
    // Paused and resumed on the same day leaves no pause.
    expect(hb.resumeHabit(hb.pauseHabit(h, "2026-11-25"), "2026-11-25").pauses).toEqual([]);
    const a = hb.archiveHabit(r, "2026-11-27");
    expect(a).toMatchObject({ status: "archived", archived: "2026-11-27" });
    const back = hb.resumeHabit(a, "2026-11-29");
    expect(back).toMatchObject({ status: "active", archived: null, pauses: [{ from: "2026-11-20", to: "2026-11-24" }, { from: "2026-11-27", to: "2026-11-28" }] });
    const c = hb.addHabit("", back, "Habits");
    expect(hb.parseHabits(c, "Q")[0]!.pauses).toEqual(back.pauses);
  });
});

describe("habit log", () => {
  const DAY = "---\ntype: questlog-day\ndate: 2026-11-29\nplan: []\n---\n\n## Sessions\n- 07:00–07:20 Journaling · [[Self-Reflection]] 🆔 h-journal\n";

  it("marks, re-marks and clears without ever doubling a line", () => {
    const once = hb.setHabitMark(DAY, "Habit Log", "h-journal", "Journaling", "completed");
    expect(once).toBe(`${DAY}\n## Habit Log\n- h-journal | completed | Journaling\n`);
    expect(hb.setHabitMark(once, "Habit Log", "h-journal", "Journaling", "completed")).toBe(once);
    const skip = hb.setHabitMark(once, "Habit Log", "h-journal", "Journaling", "skipped");
    expect(hb.parseHabitLog(skip)).toEqual({ "h-journal": "skipped" });
    expect(skip.match(/h-journal \|/g)?.length).toBe(1);
    expect(hb.setHabitMark(skip, "Habit Log", "h-journal", "Journaling", null)).toBe(DAY);
    expect(hb.setHabitMark(DAY, "Habit Log", "h-journal", "Journaling", null)).toBe(DAY);
  });

  it("keeps other lines and sections, and works with CRLF", () => {
    const c = crlf(`${DAY}\n## Habit Log\n- h-a | completed | A\n\n## Closing line\nGood day\n`);
    const out = hb.setHabitMark(c, "Habit Log", "h-b", "B", "completed");
    expect(out).toBe(crlf(`${DAY}\n## Habit Log\n- h-a | completed | A\n- h-b | completed | B\n\n## Closing line\nGood day\n`));
    expect(hb.setHabitMark(out, "Habit Log", "h-b", "B", null)).toBe(c);
    const gone = hb.setHabitMark(c, "Habit Log", "h-a", "A", null);
    expect(gone).toBe(crlf(`${DAY}\n## Closing line\nGood day\n`));
  });

  it("reads hand-written lines: repeats count once, a completion wins, a date as third field is fine", () => {
    const c = "## Gewohnheiten-Log\n- h-a | skipped\n- h-a | completed | 2026-11-29\n- h-a | skipped\n- h-b | erledigt\n- h-c | maybe\n";
    expect(hb.parseHabitLog(c)).toEqual({ "h-a": "completed", "h-b": "completed" });
  });
});

describe("habit sessions", () => {
  it("carry the habit id in the id slot, not as a task id", () => {
    const [s] = md.parseSessions("- 07:00–07:20 Journaling · [[Self-Reflection]] 🆔 h-journal — calm\n", "2026-11-29");
    expect(s).toMatchObject({ taskId: "", habitId: "h-journal", taskText: "Journaling", quest: "Self-Reflection", note: "calm" });
    expect(md.sessionLine(s!)).toBe("- 07:00–07:20 Journaling · [[Self-Reflection]] 🆔 h-journal — calm");
    const [t] = md.parseSessions("- 07:00–07:20 Task · [[Q]] 🆔 abc123\n", "2026-11-29");
    expect(t!.habitId).toBeUndefined();
    expect(t!.taskId).toBe("abc123");
  });

  it("are found again by their habit id", () => {
    const c = "- 07:00–07:20 Journaling · [[Q]]\n- 07:00–07:20 Journaling · [[Q]] 🆔 h-j\n";
    const [, h] = md.parseSessions(c, "d");
    expect(md.findSessionLine(c, { ...h!, line: 0 })).toBe(1);
  });

  it("sum minutes per habit and day", () => {
    const f = hb.habitFacts([{ day: "2026-11-29", habitLog: {}, sessions: [session("2026-11-29", 420, 430, "h-x"), session("2026-11-29", 600, 612, "h-x"), session("2026-11-29", 700, 760)] }]);
    expect(f.minutes.get("h-x")?.get("2026-11-29")).toBe(22);
  });
});

describe("fulfilment", () => {
  const dur = (over: Partial<hb.Habit> = {}) => habit({ tracking: "duration", targetMinutes: 20, ...over });

  it("a duration habit is fulfilled by reaching the target over several sessions", () => {
    const h = dur();
    const c = ctx({ sessions: [session("2026-11-28", 420, 432, "h-x"), session("2026-11-28", 600, 608, "h-x")] });
    expect(hb.fulfilledOn(h, "2026-11-28", c)).toBe(true);
    expect(hb.fulfilledOn(h, "2026-11-27", c)).toBe(false);
  });

  it("partial time is not fulfilment but stays time", () => {
    const h = dur();
    const c = ctx({ sessions: [session("2026-11-29", 420, 432, "h-x")] });
    expect(hb.fulfilledOn(h, "2026-11-29", c)).toBe(false);
    expect(hb.habitToday(h, c).minutes).toEqual({ done: 12, target: 20 });
    expect(hb.weekTally(h, "2026-11-23", c).minutes).toBe(12);
  });

  it("a manual completion fulfils without making up time", () => {
    const h = dur();
    const c = ctx({ marks: done("2026-11-29") });
    expect(hb.fulfilledOn(h, "2026-11-29", c)).toBe(true);
    expect(hb.weekTally(h, "2026-11-23", c).minutes).toBe(0);
  });

  it("a binary habit needs the explicit completion, time alone does not do it", () => {
    const c = ctx({ sessions: [session("2026-11-29", 420, 480, "h-x")] });
    expect(hb.fulfilledOn(habit(), "2026-11-29", c)).toBe(false);
  });

  it("a completion and enough time count once", () => {
    const h = dur();
    const c = ctx({ marks: done("2026-11-28"), sessions: [session("2026-11-28", 420, 460, "h-x")] });
    expect(hb.weekTally(h, "2026-11-23", c)).toMatchObject({ done: 1 });
  });

  it("never in the future, even with a hand-written mark", () => {
    expect(hb.fulfilledOn(habit(), "2026-11-30", ctx({ marks: done("2026-11-30"), today: "2026-11-29" }))).toBe(false);
  });
});

describe("weeks and consistency", () => {
  const W = ["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23"];
  const weekly = (n = 4) => habit({ frequency: "weekly", targetDays: n, start: "2026-11-02" });

  it("a daily habit: past days count, today only once settled, the future never", () => {
    const h = habit({ start: "2026-11-02" });
    const c = ctx({ marks: done("2026-11-23", "2026-11-24", "2026-11-26", "2026-11-27", "2026-11-28"), today: "2026-11-29" });
    expect(hb.weekTally(h, "2026-11-23", c)).toMatchObject({ goal: 7, done: 5, expected: 6, fulfilled: 5 });
    const mid = ctx({ marks: done("2026-11-23"), today: "2026-11-25" });
    expect(hb.weekTally(h, "2026-11-23", mid)).toMatchObject({ goal: 7, done: 1, expected: 2, fulfilled: 1 });
    expect(hb.dayStatus(h, "2026-11-24", mid)).toBe("missed");
    expect(hb.dayStatus(h, "2026-11-25", mid)).toBe("due");
    expect(hb.dayStatus(h, "2026-11-26", mid)).toBe("future");
  });

  it("flexible weeks: 4/4, 3/4, 5/4 capped, 4/4 gives 93.75 %", () => {
    const h = weekly();
    const days = (m: string, n: number) => Array.from({ length: n }, (_, i) => addDays(m, i));
    const c = ctx({ marks: done(...days(W[0]!, 4), ...days(W[1]!, 3), ...days(W[2]!, 5), ...days(W[3]!, 4)), today: "2026-11-30" });
    const t = W.map((m) => hb.weekTally(h, m, c));
    expect(t.map((x) => [x.done, x.expected])).toEqual([[4, 4], [3, 4], [4, 4], [4, 4]]);
    expect(hb.rate(hb.spanTally(h, "2026-11-02", "2026-11-29", c))).toBe(93.75);
  });

  it("a flexible week in progress is only missed by what can no longer be reached", () => {
    const h = weekly();
    // Friday, two done, three days left: nothing missed yet.
    const fri = ctx({ marks: done("2026-11-23", "2026-11-24"), today: "2026-11-27" });
    expect(hb.weekTally(h, "2026-11-23", fri)).toMatchObject({ goal: 4, done: 2, expected: 2, fulfilled: 2 });
    expect(hb.habitToday(h, fri).state).toBe("open");
    // Sunday, still two: one day left, so one is missed for sure.
    const sun = ctx({ marks: done("2026-11-23", "2026-11-24"), today: "2026-11-29" });
    expect(hb.weekTally(h, "2026-11-23", sun)).toMatchObject({ expected: 3, fulfilled: 2 });
    // Goal met: no longer open.
    const met = ctx({ marks: done("2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26"), today: "2026-11-27" });
    expect(hb.habitToday(h, met).state).toBe("met");
  });

  it("a habit started mid-week asks for no more days than are left", () => {
    const h = weekly(4);
    const late = { ...h, start: "2026-11-27" };
    const c = ctx({ marks: done("2026-11-27", "2026-11-28"), today: "2026-11-30" });
    expect(hb.weekTally(late, "2026-11-23", c)).toMatchObject({ goal: 3, done: 2, expected: 3 });
    const nothing = ctx({ today: "2026-11-30" });
    expect(hb.weekTally(late, "2026-11-16", nothing)).toMatchObject({ goal: 0, expected: 0 });
    expect(hb.rate(hb.weekTally(late, "2026-11-16", nothing))).toBeNull();
  });

  it("paused days expect nothing, and a paused week gives no percentage", () => {
    const h = { ...habit({ start: "2026-11-02" }), pauses: [{ from: "2026-11-16", to: "2026-11-25" }] };
    const c = ctx({ marks: done("2026-11-26"), today: "2026-11-30" });
    expect(hb.rate(hb.weekTally(h, "2026-11-16", c))).toBeNull();
    expect(hb.weekTally(h, "2026-11-23", c)).toMatchObject({ goal: 4, expected: 4, fulfilled: 1 });
    expect(hb.dayStatus(h, "2026-11-24", c)).toBe("off");
  });

  it("a paused or archived status takes effect, and the past keeps its history", () => {
    const paused = hb.pauseHabit(habit({ start: "2026-11-02" }), "2026-11-26");
    const c = ctx({ marks: done("2026-11-23"), today: "2026-11-29" });
    expect(hb.weekTally(paused, "2026-11-23", c)).toMatchObject({ goal: 3, expected: 3, fulfilled: 1 });
    expect(hb.habitToday(paused, c).state).toBe("off");
    const archived = hb.archiveHabit(habit({ start: "2026-11-02" }), "2026-11-26");
    expect(hb.weekTally(archived, "2026-11-23", c)).toMatchObject({ goal: 3, expected: 3, fulfilled: 1 });
    // Hand-set status without a date: from today on.
    expect(hb.activeOn({ ...habit(), status: "paused" }, "2026-11-28", [], "2026-11-29")).toBe(true);
    expect(hb.activeOn({ ...habit(), status: "paused" }, "2026-11-29", [], "2026-11-29")).toBe(false);
  });

  it("a quest that is away expects nothing, and its own spans stay after it is back", () => {
    const h = habit({ start: "2026-11-02" });
    const off = hb.questOff({ status: "active", paused: null, finished: null, inactive: [{ from: "2026-11-23", to: "2026-11-26" }] }, "2026-11-29");
    const c = ctx({ off, today: "2026-11-29" });
    expect(hb.weekTally(h, "2026-11-23", c)).toMatchObject({ goal: 3, expected: 2 });
    const paused = hb.questOff({ status: "paused", paused: "2026-11-27", finished: null }, "2026-11-29");
    expect(hb.habitToday(h, ctx({ off: paused })).state).toBe("off");
    expect(hb.awaySpan("paused", "2026-11-23", null, "2026-11-27")).toEqual({ from: "2026-11-23", to: "2026-11-26" });
    expect(hb.awaySpan("paused", "2026-11-27", null, "2026-11-27")).toBeNull();
    expect(hb.awaySpan("active", null, null, "2026-11-27")).toBeNull();
  });

  it("weekday habits ask only for their days; extra days do not make up a missed one", () => {
    const h = habit({ frequency: "weekdays", weekdays: [0, 2, 4], start: "2026-11-02" });
    const c = ctx({ marks: done("2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26"), today: "2026-11-30" });
    expect(hb.weekTally(h, "2026-11-23", c)).toMatchObject({ goal: 3, done: 2, expected: 3, fulfilled: 2 });
    expect(hb.dayStatus(h, "2026-11-24", c)).toBe("done");
    expect(hb.dayStatus(h, "2026-11-28", c)).toBe("rest");
    expect(hb.habitToday(h, ctx({ today: "2026-11-29" })).state).toBe("rest");
  });

  it("a skipped day is visible, not open, and not fulfilled", () => {
    const h = habit({ start: "2026-11-02" });
    const c = ctx({ marks: [["2026-11-29", "skipped"]], today: "2026-11-29" });
    expect(hb.habitToday(h, c).state).toBe("skipped");
    expect(hb.weekTally(h, "2026-11-23", c)).toMatchObject({ expected: 7, fulfilled: 0 });
  });

  it("judges past weeks by the config they had", () => {
    const h = hb.editHabit(habit({ start: "2026-11-02" }), draft({ start: "2026-11-02", frequency: "weekly", targetDays: 2 }), "2026-11-23");
    const c = ctx({ marks: done("2026-11-16", "2026-11-17", "2026-11-24", "2026-11-25", "2026-11-26"), today: "2026-11-30" });
    expect(hb.weekTally(h, "2026-11-16", c)).toMatchObject({ goal: 7, done: 2, expected: 7 });
    expect(hb.weekTally(h, "2026-11-23", c)).toMatchObject({ goal: 2, done: 2, expected: 2 });
  });

  it("counts flexible weeks in the span that holds their Thursday, fixed days by date", () => {
    const h = weekly(2);
    const c = ctx({ marks: done("2026-11-30", "2026-12-01"), today: "2026-12-31" });
    // Week of Mon 30 Nov: Thursday 3 Dec is in December.
    expect(hb.spanTally(h, "2026-11-01", "2026-11-30", c).expected).toBe(8);
    expect(hb.spanTally(h, "2026-12-01", "2026-12-31", c)).toMatchObject({ fulfilled: 2 });
    const d = habit({ start: "2026-11-02" });
    expect(hb.spanTally(d, "2026-11-01", "2026-11-30", ctx({ today: "2026-12-31" })).expected).toBe(29);
  });

  it("caps at 100 % and has no percentage when nothing was expected", () => {
    expect(hb.rate({ expected: 0, fulfilled: 0 })).toBeNull();
    expect(hb.rate({ expected: 3, fulfilled: 5 })).toBe(100);
  });
});

describe("ranges", () => {
  it("reads closed, open and single-day spans", () => {
    expect(hb.rangeOf("2026-11-01 – 2026-11-05")).toEqual({ from: "2026-11-01", to: "2026-11-05" });
    expect(hb.rangeOf("2026-11-01 bis 2026-11-05")).toEqual({ from: "2026-11-01", to: "2026-11-05" });
    expect(hb.rangeOf("2026-11-01 –")).toEqual({ from: "2026-11-01", to: null });
    expect(hb.rangeOf("2026-11-01")).toEqual({ from: "2026-11-01", to: "2026-11-01" });
    expect(hb.rangeOf("2026-11-05 – 2026-11-01")).toBeNull();
    expect(hb.parseRanges(["2026-11-01 – 2026-11-02", 3, "x"])).toEqual([{ from: "2026-11-01", to: "2026-11-02" }]);
  });
});

describe("review rows", () => {
  it("trend: ten points or more is a change, nothing expected has no trend", () => {
    expect(hb.trendOf(80, 60)).toBe("up");
    expect(hb.trendOf(60, 75)).toBe("down");
    expect(hb.trendOf(70, 75)).toBe("flat");
    expect(hb.trendOf(null, 50)).toBeNull();
    expect(hb.trendOf(50, null)).toBeNull();
  });

  it("a week under review: rate, trend against the week before, a strip of weeks", () => {
    const h = habit({ start: "2026-11-09" });
    const c = ctx({ marks: done("2026-11-16", "2026-11-17", "2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28"), today: "2026-11-29" });
    const [row] = hb.reviewRows([{ habit: h, ctx: c }], { from: "2026-11-23", to: "2026-11-29" }, { from: "2026-11-16", to: "2026-11-22" }, 4);
    // Today (Sunday) is not settled yet: 6 of 6 so far.
    expect(row!.tally).toMatchObject({ goal: 7, expected: 6, fulfilled: 6 });
    expect(row!.rate).toBe(100);
    expect(row!.trend).toBe("up");
    expect(row!.weeks.map((w) => [w.monday, w.rate])).toEqual([
      ["2026-11-02", null],
      ["2026-11-09", 0],
      ["2026-11-16", (2 / 7) * 100],
      ["2026-11-23", 100],
    ]);
  });

  it("leaves out habits that asked for nothing and invalid ones; archived history stays", () => {
    const late = habit({ id: "h-late", start: "2026-12-01" });
    const bad = habit({ id: "h-bad", valid: false });
    const gone = habit({ id: "h-x", status: "archived", archived: "2026-11-20" });
    const c = ctx({ marks: done("2026-11-16", "2026-11-17"), today: "2026-11-29" });
    const rows = hb.reviewRows([late, bad, gone].map((x) => ({ habit: x, ctx: c })), { from: "2026-11-16", to: "2026-11-22" }, { from: "2026-11-09", to: "2026-11-15" }, 4);
    expect(rows.map((r) => r.habit.id)).toEqual(["h-x"]);
    expect(rows[0]!.tally).toMatchObject({ expected: 4, fulfilled: 2 });
    expect(hb.reviewRows([{ habit: late, ctx: c }], { from: "2026-11-16", to: "2026-11-22" }, { from: "2026-11-09", to: "2026-11-15" }, 4)).toEqual([]);
  });

  it("a paused span asks for nothing", () => {
    const h = habit({ pauses: [{ from: "2026-11-16", to: "2026-11-22" }] });
    const c = ctx({ today: "2026-11-29" });
    expect(hb.reviewRows([{ habit: h, ctx: c }], { from: "2026-11-16", to: "2026-11-22" }, { from: "2026-11-09", to: "2026-11-15" }, 4)).toEqual([]);
  });
});
