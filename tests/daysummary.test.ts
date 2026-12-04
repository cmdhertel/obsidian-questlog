import { describe, expect, it } from "vitest";
import { daySummary, rankOf, type DaySummaryInput } from "../src/data/daysummary";
import type { Session } from "../src/data/model";

const DAY = "2026-11-30";
const at = (h: number, m = 0) => h * 60 + m;

function s(day: string, start: number, end: number, quest = "Book"): Session {
  return { day, start, end, quest, taskText: "", taskId: "", note: "", line: 0 };
}

function input(o: Partial<DaySummaryInput> = {}): DaySummaryInput {
  return { day: DAY, sessions: [], doneQuests: [], planned: [], habitsDone: 0, oneThingDone: false, ...o };
}

const ids = (x: ReturnType<typeof daySummary>) => x.trophies.map((t) => t.id);

describe("daySummary", () => {
  it("has no rank for an empty day", () => {
    const x = daySummary(input());
    expect(x.rank).toBeNull();
    expect(x.xp).toBe(0);
    expect(x.trophies).toEqual([]);
  });

  it("counts minutes, tasks and habits into XP, and groups by quest", () => {
    const x = daySummary(
      input({
        sessions: [s(DAY, at(9), at(10)), s(DAY, at(11), at(11, 30), "Run"), s("2026-11-29", at(9), at(12))],
        doneQuests: ["Book", "Book", "Garden"],
        habitsDone: 2,
      }),
    );
    expect(x.minutes).toBe(90);
    expect(x.sessions).toBe(2);
    expect(x.longest).toBe(60);
    expect(x.tasks).toBe(3);
    expect(x.xp).toBe(90 + 3 * 20 + 2 * 10);
    expect(x.quests).toEqual([
      { quest: "Book", minutes: 60, tasks: 2 },
      { quest: "Run", minutes: 30, tasks: 0 },
      { quest: "Garden", minutes: 0, tasks: 1 },
    ]);
  });

  it("ranks by XP", () => {
    expect(rankOf(1)).toBe("C");
    expect(rankOf(150)).toBe("B");
    expect(rankOf(270)).toBe("A");
    expect(rankOf(420)).toBe("S");
  });

  it("gives a record only with enough history to beat", () => {
    const short = daySummary(input({ sessions: [s("2026-11-29", at(9), at(10)), s(DAY, at(9), at(12))] }));
    expect(ids(short)).not.toContain("record");
    const history = [s("2026-11-20", at(9), at(10)), s("2026-11-21", at(9), at(11)), s("2026-11-22", at(9), at(10))];
    expect(ids(daySummary(input({ sessions: [...history, s(DAY, at(9), at(12))] })))).toContain("record");
    expect(ids(daySummary(input({ sessions: [...history, s(DAY, at(9), at(10))] })))).not.toContain("record");
  });

  it("ignores later days for record and streak", () => {
    const later = [s("2026-12-01", at(0), at(23)), s("2026-12-02", at(9), at(10))];
    const x = daySummary(input({ sessions: [...later, s(DAY, at(9), at(10))] }));
    expect(x.streak).toBe(1);
  });

  it("awards streak, deep focus, early bird, explorer, sweep, the one thing and habits", () => {
    const x = daySummary(
      input({
        sessions: [
          s("2026-11-28", at(9), at(10)),
          s("2026-11-29", at(9), at(10)),
          s(DAY, at(7, 30), at(9, 15), "Book"),
          s(DAY, at(10), at(10, 30), "Run"),
          s(DAY, at(11), at(11, 30), "Garden"),
        ],
        planned: [true, true],
        oneThingDone: true,
        habitsDone: 3,
      }),
    );
    expect(x.streak).toBe(3);
    expect(ids(x)).toEqual(["deep", "sweep", "oneThing", "streak", "early", "explorer", "habits"]);
    expect(x.trophies.find((t) => t.id === "deep")?.n).toBe(105);
  });

  it("gives no sweep while something planned is still open, nor for an empty plan", () => {
    expect(ids(daySummary(input({ sessions: [s(DAY, at(9), at(10))], planned: [true, false] })))).not.toContain("sweep");
    expect(ids(daySummary(input({ sessions: [s(DAY, at(9), at(10))], planned: [] })))).not.toContain("sweep");
  });

  it("calls six hours of focus a marathon", () => {
    expect(ids(daySummary(input({ sessions: [s(DAY, at(8), at(11)), s(DAY, at(12), at(15))] })))).toContain("marathon");
  });
});
