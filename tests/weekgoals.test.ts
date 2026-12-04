import { describe, expect, it } from "vitest";
import {
  assignTask,
  carryOver,
  cleanGoals,
  goalIndexOf,
  goalMinutes,
  goalProgress,
  goalQuests,
  parseWeekGoals,
  suggestStatus,
  weekGoalsValue,
  type WeekGoal,
} from "../src/data/weekgoals";

const goal = (text: string, tasks: string[] = [], quest = "", status: WeekGoal["status"] = null): WeekGoal => ({ text, quest, tasks, status });

describe("parseWeekGoals", () => {
  it("reads objects and plain strings, drops empty ones", () => {
    expect(
      parseWeekGoals([
        { text: " Release is  live ", quest: "Platform Ops", tasks: ["a1", "b2", "a1"], status: "Reached" },
        "Chapter 4",
        { text: "" },
        { quest: "Spanish" },
      ]),
    ).toEqual([goal("Release is live", ["a1", "b2"], "Platform Ops", "reached"), goal("Chapter 4")]);
  });

  it("keeps at most three and ignores unknown status", () => {
    const g = parseWeekGoals(["a", "b", { text: "c", status: "done" }, "d"]);
    expect(g.map((x) => x.text)).toEqual(["a", "b", "c"]);
    expect(g[2]!.status).toBeNull();
  });

  it("takes a quest link, comma-separated tasks and non-arrays", () => {
    expect(parseWeekGoals([{ text: "x", quest: "[[Spanish|Spanish B2]]", tasks: "a1, b2" }])).toEqual([goal("x", ["a1", "b2"], "Spanish")]);
    expect(parseWeekGoals("x")).toEqual([]);
    expect(parseWeekGoals(null)).toEqual([]);
  });

  it("round-trips through weekGoalsValue", () => {
    const goals = [goal("Release is live", ["a1"], "Ops", "partly"), goal("Chapter 4")];
    const value = weekGoalsValue(goals);
    expect(value).toEqual([{ text: "Release is live", quest: "Ops", tasks: ["a1"], status: "partly" }, { text: "Chapter 4" }]);
    expect(parseWeekGoals(value)).toEqual(goals);
  });
});

describe("cleanGoals", () => {
  it("drops empty slots and keeps a task with its first goal", () => {
    expect(cleanGoals([goal(""), goal(" A ", ["t1", "t2"]), goal("B", ["t2", "t3"])])).toEqual([goal("A", ["t1", "t2"]), goal("B", ["t3"])]);
  });
});

describe("assignTask", () => {
  const goals = [goal("A", ["t1"]), goal("B", ["t2"])];
  it("moves a task from one goal to another", () => {
    const next = assignTask(goals, "t1", 1);
    expect(next.map((g) => g.tasks)).toEqual([[], ["t2", "t1"]]);
    expect(goalIndexOf(next, "t1")).toBe(1);
  });
  it("takes it away with -1 and leaves the input alone", () => {
    expect(assignTask(goals, "t2", -1).map((g) => g.tasks)).toEqual([["t1"], []]);
    expect(goals[0]!.tasks).toEqual(["t1"]);
    expect(goalIndexOf(goals, "")).toBe(-1);
  });
});

describe("progress and status", () => {
  const done: Record<string, boolean> = { a: true, b: false, c: true };
  const isDone = (id: string) => (id in done ? done[id]! : null);

  it("counts only tasks that still exist", () => {
    expect(goalProgress(goal("x", ["a", "b", "gone"]), isDone)).toEqual({ done: 1, total: 2 });
  });

  it("suggests from the tasks", () => {
    expect(suggestStatus({ done: 2, total: 2 })).toBe("reached");
    expect(suggestStatus({ done: 1, total: 2 })).toBe("partly");
    expect(suggestStatus({ done: 0, total: 2 })).toBe("missed");
    expect(suggestStatus({ done: 0, total: 0 })).toBeNull();
  });

  it("carries over open goals with their open tasks only", () => {
    const goals = [goal("open", ["a", "b"], "Q", "partly"), goal("all done", ["a", "c"]), goal("marked", ["b"], "", "reached"), goal("no tasks")];
    expect(carryOver(goals, isDone)).toEqual([goal("open", ["b"], "Q"), goal("no tasks")]);
  });
});

describe("goalMinutes and goalQuests", () => {
  it("sums sessions on goal tasks", () => {
    const sessions = [
      { taskId: "a", start: 60, end: 120 },
      { taskId: "x", start: 120, end: 180 },
      { taskId: "", start: 200, end: 230 },
      { taskId: "b", start: 300, end: 315 },
    ];
    expect(goalMinutes(sessions, [goal("A", ["a"]), goal("B", ["b"])])).toBe(75);
  });
  it("lists the goals' quests once each", () => {
    expect(goalQuests([goal("a", [], "Ops"), goal("b"), goal("c", [], "Ops"), goal("d", [], "Spanish")])).toEqual(["Ops", "Spanish"]);
  });
});
