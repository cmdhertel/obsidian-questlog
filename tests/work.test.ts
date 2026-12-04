import { describe, expect, it } from "vitest";
import {
  DEFAULT_WORK,
  dayTarget,
  endsAround,
  inArea,
  isUnplanned,
  isWorkday,
  lifeDaysValue,
  mergeWork,
  parseArea,
  parseDayOff,
  parseLifeDays,
  parseWorkHours,
  plannedCount,
  previousWorkday,
  shutdownReady,
  splitMinutes,
  standupText,
  stripUnplanned,
  unplannedText,
  weeklyStatusText,
  workWindow,
} from "../src/data/work";
import { pickRitual, type RitualInput } from "../src/data/rituals";
import { rankOf } from "../src/data/daysummary";
import * as st from "../src/data/stages";
import * as md from "../src/data/markdown";

const WS = { ...DEFAULT_WORK, enabled: true };
// 2026-12-04 is a Friday, 2026-12-05 a Saturday.
const FRI = "2026-12-04";
const SAT = "2026-12-05";

describe("work settings", () => {
  it("falls back field by field", () => {
    expect(mergeWork(undefined)).toEqual(DEFAULT_WORK);
    expect(mergeWork({ enabled: true, days: [1, 1, 3, 9, "x"], hoursPerDay: 7.5, from: 450, to: 960 })).toEqual({
      enabled: true,
      days: [1, 3],
      hoursPerDay: 7.5,
      from: 450,
      to: 960,
    });
    // An end before the start keeps the default window; a wrong hour count keeps 8.
    expect(mergeWork({ from: 900, to: 600, hoursPerDay: 30 })).toMatchObject({ from: DEFAULT_WORK.from, to: DEFAULT_WORK.to, hoursPerDay: 8 });
  });
});

describe("parsing", () => {
  it("reads the area, English and German", () => {
    expect(parseArea("work")).toBe("work");
    expect(parseArea(" Arbeit ")).toBe("work");
    expect(parseArea("life")).toBe("life");
    expect(parseArea(undefined)).toBe("life");
    expect(parseArea(3)).toBe("life");
  });
  it("reads days off and work hours", () => {
    expect(parseDayOff("vacation")).toBe("vacation");
    expect(parseDayOff("Urlaub")).toBe("vacation");
    expect(parseDayOff("krank")).toBe("sick");
    expect(parseDayOff("party")).toBeNull();
    expect(parseWorkHours(4)).toBe(4);
    expect(parseWorkHours("4,5")).toBe(4.5);
    expect(parseWorkHours("")).toBeNull();
    expect(parseWorkHours(30)).toBeNull();
  });
  it("reads and writes life days", () => {
    expect(parseLifeDays({ Spanish: ["tue", "thu"], Garden: "sat", Bad: 3 })).toEqual({ Spanish: [2, 4], Garden: [6], Bad: [] });
    expect(parseLifeDays({ Spanish: [0, 6, 6, 9] })).toEqual({ Spanish: [0, 6] });
    expect(parseLifeDays(null)).toBeNull();
    expect(lifeDaysValue([4, 2, 2])).toEqual(["tue", "thu"]);
  });
});

describe("the workday", () => {
  it("knows workdays, days off and own hours", () => {
    expect(isWorkday(FRI, WS)).toBe(true);
    expect(isWorkday(SAT, WS)).toBe(false);
    expect(isWorkday(FRI, WS, { dayOff: "vacation", workHours: null })).toBe(false);
    expect(isWorkday(SAT, WS, { dayOff: null, workHours: 3 })).toBe(true);
    expect(isWorkday(FRI, WS, { dayOff: null, workHours: 0 })).toBe(false);
  });
  it("asks for the right minutes", () => {
    expect(dayTarget(FRI, WS)).toBe(480);
    expect(dayTarget(SAT, WS)).toBe(0);
    expect(dayTarget(FRI, WS, { dayOff: "sick", workHours: 4 })).toBe(0);
    expect(dayTarget(FRI, WS, { dayOff: null, workHours: 4.5 })).toBe(270);
    expect(workWindow(FRI, WS)).toEqual({ start: 480, end: 990 });
    expect(workWindow(SAT, WS)).toBeNull();
  });
  it("tells when the target will be reached", () => {
    expect(endsAround(13 * 60, 480, 300)).toBe(16 * 60);
    expect(endsAround(13 * 60, 480, 480)).toBeNull();
    expect(endsAround(13 * 60, 0, 10)).toBeNull();
    expect(endsAround(23 * 60, 480, 0)).toBe(24 * 60);
  });
  it("offers the shutdown once the hours are in or the usual end has passed", () => {
    const base = { workday: true, nowMin: 14 * 60, to: 990, targetMin: 480, workMin: 300 };
    expect(shutdownReady(base)).toBe(false);
    expect(shutdownReady({ ...base, workMin: 480 })).toBe(true);
    expect(shutdownReady({ ...base, nowMin: 990 })).toBe(true);
    expect(shutdownReady({ ...base, nowMin: 990, workMin: 0 })).toBe(false);
    expect(shutdownReady({ ...base, workday: false, workMin: 600 })).toBe(false);
  });
  it("filters by Home mode", () => {
    expect(inArea("work", "all")).toBe(true);
    expect(inArea("work", "life")).toBe(false);
    expect(inArea("life", "life")).toBe(true);
  });
});

describe("unplanned work", () => {
  it("marks the text with ⚡ at the start", () => {
    expect(unplannedText("  Prod alert ")).toBe("⚡ Prod alert");
    expect(unplannedText("⚡ again")).toBe("⚡ again");
    expect(isUnplanned("⚡ Prod alert")).toBe(true);
    expect(isUnplanned("Fix ⚡ later")).toBe(false);
    expect(stripUnplanned("⚡️ Prod alert")).toBe("Prod alert");
  });
  it("stays a valid session line that older versions read", () => {
    const line = md.sessionLine({ start: 600, end: 640, taskText: unplannedText("Prod alert"), quest: "Ops", taskId: "", note: "PVC full" });
    expect(line).toBe("- 10:00–10:40 ⚡ Prod alert · [[Ops]] — PVC full");
    const [s] = md.parseSessions(`## Sessions\n${line}\n`, FRI);
    expect(s).toMatchObject({ taskText: "⚡ Prod alert", quest: "Ops", taskId: "", note: "PVC full" });
  });
});

describe("sums", () => {
  it("splits minutes by area", () => {
    const sessions = [
      { quest: "Ops", start: 0, end: 60 },
      { quest: "Spanish", start: 60, end: 90 },
      { quest: "Other", start: 90, end: 100 },
    ];
    const area = (q: string) => (q === "Ops" ? "work" : q === "Other" ? "other" : "life") as "work" | "life" | "other";
    expect(splitMinutes(sessions, area)).toEqual({ work: 60, life: 30, other: 10 });
  });
  it("counts how often a task was planned", () => {
    const days = [
      { day: "2026-11-30", plan: ["a", "b"] },
      { day: "2026-12-01", plan: ["a"] },
      { day: "2026-12-03", plan: ["a", "c"] },
    ];
    expect(plannedCount(days, "a")).toBe(3);
    expect(plannedCount(days, "c")).toBe(1);
    expect(plannedCount(days, "")).toBe(0);
  });
  it("finds the last day with work", () => {
    expect(previousWorkday("2026-12-07", (d) => d === FRI)).toBe(FRI);
    expect(previousWorkday("2026-12-07", () => false, 5)).toBeNull();
  });
});

describe("standup and status", () => {
  const labels = { yesterday: "Yesterday", today: "Today", blocker: "Blockers", none: "none" };
  const fmt = (m: number) => `${m}m`;
  it("writes the three parts", () => {
    const text = standupText({
      yesterday: [{ text: "Ship it", done: true, minutes: 30 }, { text: "⚡ Alert", minutes: 15 }],
      today: [{ text: "Release workflow" }],
      blocker: "Waiting for DNS",
      labels,
      fmt,
    });
    expect(text).toBe(
      ["**Yesterday**", "- Ship it ✅ (30m)", "- ⚡ Alert (15m)", "", "**Today**", "- Release workflow", "", "**Blockers**", "- Waiting for DNS"].join("\n"),
    );
  });
  it("says none for empty parts", () => {
    const text = standupText({ yesterday: [], today: [], blocker: " ", labels, fmt });
    expect(text.split("\n").filter((l) => l === "- none")).toHaveLength(3);
  });
  it("groups the week by project", () => {
    const text = weeklyStatusText({
      title: "Week 49",
      quests: [
        { name: "Ops", minutes: 120, done: ["Backup test"] },
        { name: "Idle", minutes: 0, done: [] },
      ],
      unplannedMin: 30,
      totalMin: 120,
      labels: { unplanned: "Unplanned", nothing: "No work" },
      fmt,
    });
    expect(text).toBe(["**Week 49**", "", "- **Ops** (120m)", "  - Backup test ✅", "", "Unplanned: 30m (25 %)"].join("\n"));
  });
});

describe("rituals in work mode", () => {
  const input: RitualInput = {
    today: FRI,
    nowMin: 17 * 60,
    todayHasSessions: true,
    todayStarted: true,
    todayClosed: false,
    yesterdayHasSessions: false,
    yesterdayClosed: false,
    yesterdayHasGaps: false,
    reviewAnswered: true,
    hasPlanHours: () => true,
    checkinQuest: null,
    dismissed: { start: null, close: null, week: null, checkin: null },
  };
  it("uses closeReady instead of 16:00", () => {
    expect(pickRitual(input)).toBe("close-day");
    expect(pickRitual({ ...input, closeReady: false })).toBeNull();
    expect(pickRitual({ ...input, nowMin: 14 * 60, closeReady: true })).toBe("close-day");
  });
});

describe("day ranks", () => {
  it("scale with the area", () => {
    expect(rankOf(420)).toBe("S");
    expect(rankOf(120)).toBe("C");
    expect(rankOf(120, 0.25)).toBe("S");
    expect(rankOf(50, 0.25)).toBe("B");
  });
});

describe("moving a task to another quest", () => {
  const NAMES = { stages: "Stages", tasks: "Tasks" };
  it("takes the task with its children and puts it into the current stage", () => {
    const from = ["## Tasks", "- [ ] Move me 🆔 abc", "  - note", "- [ ] Stay 🆔 def", ""].join("\n");
    const taken = st.takeTaskBlock(from, 1);
    expect(taken?.block).toEqual(["- [ ] Move me 🆔 abc", "  - note"]);
    expect(taken?.content).toBe(["## Tasks", "- [ ] Stay 🆔 def", ""].join("\n"));
    const to = ["## Stages", "### Build 🛫 2026-12-01", "- [ ] Other", "", "## Tasks", ""].join("\n");
    const out = st.insertTaskBlock(to, taken!.block, NAMES);
    expect(out).toBe(["## Stages", "### Build 🛫 2026-12-01", "- [ ] Other", "- [ ] Move me 🆔 abc", "  - note", "", "## Tasks", ""].join("\n"));
  });
  it("uses the Tasks section without stages and refuses non-task lines", () => {
    expect(st.insertTaskBlock("## Tasks\n- [ ] a\n", ["- [ ] b"], NAMES)).toBe("## Tasks\n- [ ] a\n- [ ] b\n");
    expect(st.takeTaskBlock("## Tasks\ntext\n", 1)).toBeNull();
  });
});
