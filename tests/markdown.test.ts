import { describe, expect, it } from "vitest";
import * as md from "../src/data/markdown";

const QUEST = `---
type: quest
status: active
---

## Tasks
- [ ] Outline chapters 🆔 abc123
- [x] Research ✅ 2026-11-19 🆔 def456
- [ ] No id yet
- [-] Cancelled
\`\`\`
- [ ] inside code
\`\`\`
`;

describe("tasks", () => {
  it("parses tasks with id and done date, skipping cancelled and code blocks", () => {
    const ts = md.parseTasks(QUEST, "Q.md");
    expect(ts.map((t) => [t.text, t.id, t.done, t.doneDate])).toEqual([
      ["Outline chapters", "abc123", false, null],
      ["Research", "def456", true, "2026-11-19"],
      ["No id yet", "", false, null],
    ]);
    expect(ts[0]!.line).toBe(6);
  });

  it("marks done with date before the id, and undoes it", () => {
    const done = md.setTaskDone(QUEST, 6, true, "2026-11-20");
    expect(done.split("\n")[6]).toBe("- [x] Outline chapters ✅ 2026-11-20 🆔 abc123");
    const undone = md.setTaskDone(done, 6, false, "2026-11-20");
    expect(undone.split("\n")[6]).toBe("- [ ] Outline chapters 🆔 abc123");
  });

  it("adds an id only once", () => {
    const a = md.setTaskId(QUEST, 8, "zzz999");
    expect(a.split("\n")[8]).toBe("- [ ] No id yet 🆔 zzz999");
    expect(md.setTaskId(a, 8, "other1")).toBe(a);
  });

  it("renames while keeping done date and id", () => {
    const r = md.setTaskText(QUEST, 7, "Deep research");
    expect(r.split("\n")[7]).toBe("- [x] Deep research ✅ 2026-11-19 🆔 def456");
  });

  it("locates a task by id after lines moved", () => {
    const shifted = QUEST.replace("## Tasks\n", "## Tasks\n- [ ] new first\n");
    expect(md.locateTask(shifted, { id: "def456", line: 7, text: "Research" })).toBe(8);
    expect(md.locateTask(shifted, { id: "", line: 8, text: "No id yet" })).toBe(9);
    expect(md.locateTask(shifted, { id: "", line: 1, text: "gone" })).toBe(-1);
  });

  it("appends to an existing section before the next heading", () => {
    const c = "## Tasks\n- [ ] a\n\n## Notes\ntext\n";
    expect(md.appendToSection(c, "Tasks", "- [ ] b")).toBe("## Tasks\n- [ ] a\n- [ ] b\n\n## Notes\ntext\n");
  });

  it("creates a missing section", () => {
    expect(md.appendToSection("---\na: 1\n---\n", "Tasks", "- [ ] x")).toBe("---\na: 1\n---\n\n## Tasks\n- [ ] x\n");
  });
});

describe("sessions", () => {
  const DAY = `---
plan: []
---

## Sessions
- 09:15–10:05 Outline chapters · [[Write the book]] 🆔 abc123
- 13:00-13:30 Inbox · zero · [[Admin|alias]]
- garbage line
`;

  it("parses session lines, tolerating hyphens, aliases and ' · ' inside task text", () => {
    const ss = md.parseSessions(DAY, "2026-11-20");
    expect(ss).toEqual([
      { day: "2026-11-20", start: 555, end: 605, taskText: "Outline chapters", quest: "Write the book", taskId: "abc123", note: "", line: 5 },
      { day: "2026-11-20", start: 780, end: 810, taskText: "Inbox · zero", quest: "Admin", taskId: "", note: "", line: 6 },
    ]);
  });

  it("round-trips a session line", () => {
    const line = md.sessionLine({ start: 61, end: 1440, taskText: "Late", quest: "Q", taskId: "id1" });
    expect(line).toBe("- 01:01–24:00 Late · [[Q]] 🆔 id1");
    expect(md.parseSessions(line, "d")[0]).toMatchObject({ start: 61, end: 1440, quest: "Q" });
  });

  it("inserts sorted by start time", () => {
    const c = md.insertSession(DAY, "Sessions", { start: 600 + 60, end: 700, taskText: "Mid", quest: "Q", taskId: "" });
    expect(md.parseSessions(c, "d").map((s) => s.taskText)).toEqual(["Outline chapters", "Mid", "Inbox · zero"]);
    const early = md.insertSession(DAY, "Sessions", { start: 60, end: 90, taskText: "Early", quest: "Q", taskId: "" });
    expect(md.parseSessions(early, "d")[0]!.taskText).toBe("Early");
  });

  it("round-trips a session without a task text as a dash", () => {
    const line = md.sessionLine({ start: 540, end: 580, taskText: "", quest: "Travel book", taskId: "" });
    expect(line).toBe("- 09:00–09:40 — · [[Travel book]]");
    expect(md.parseSessions(line, "d")[0]).toMatchObject({ start: 540, end: 580, taskText: "—", taskId: "", quest: "Travel book" });
  });

  it("round-trips a session note and keeps it out of the link", () => {
    const line = md.sessionLine({ start: 555, end: 605, taskText: "Draft", quest: "Q", taskId: "abc123", note: "intro\n  done — mostly" });
    expect(line).toBe("- 09:15–10:05 Draft · [[Q]] 🆔 abc123 — intro done — mostly");
    expect(md.parseSessions(line, "d")[0]).toMatchObject({ taskText: "Draft", quest: "Q", taskId: "abc123", note: "intro done — mostly" });
    expect(md.parseSessions("- 09:00–10:00 A · [[Q]]", "d")[0]!.note).toBe("");
  });

  it("creates the sessions section in an empty note", () => {
    const c = md.insertSession("", "Sessions", { start: 60, end: 90, taskText: "X", quest: "Q", taskId: "" });
    expect(c).toBe("## Sessions\n- 01:00–01:30 X · [[Q]]\n");
  });

  it("replaces a session and keeps order", () => {
    const c = md.replaceSession(DAY, "Sessions", 5, { start: 900, end: 960, taskText: "Moved", quest: "Q", taskId: "" });
    expect(md.parseSessions(c, "d").map((s) => s.taskText)).toEqual(["Inbox · zero", "Moved"]);
  });
});

describe("answers", () => {
  it("reads and writes question sections without touching other content", () => {
    const base = "---\nx: 1\n---\n\n## Sessions\n- 09:00–10:00 A · [[Q]]\n";
    const w = md.writeAnswers(base, "Reflection", [["Went well?", "Lots"], ["Next?", "More\nlines"]]);
    expect(md.readAnswers(w, "Reflection")).toEqual({ "Went well?": "Lots", "Next?": "More\nlines" });
    expect(md.parseSessions(w, "d")).toHaveLength(1);
    const w2 = md.writeAnswers(w, "Reflection", [["Went well?", "Changed"]]);
    // A question that is no longer asked keeps its answer.
    expect(md.readAnswers(w2, "Reflection")).toEqual({ "Went well?": "Changed", "Next?": "More\nlines" });
    expect(w2.match(/## Reflection/g)).toHaveLength(1);
  });

  it("keeps sections after the reflection", () => {
    const c = "## Reflection\n\n### Q\nold\n\n## After\nkeep\n";
    const w = md.writeAnswers(c, "Reflection", [["Q", "new"]]);
    expect(w).toBe("## Reflection\n\n### Q\nnew\n\n## After\nkeep\n");
  });

  it("keeps text written under the heading itself", () => {
    const c = "## Reflection\n\nMy own paragraph.\n\n### Q\nold\n";
    const w = md.writeAnswers(c, "Reflection", [["Q", "new"]]);
    expect(w).toBe("## Reflection\n\nMy own paragraph.\n\n### Q\nnew\n");
  });

  it("keeps CRLF line endings and leaves other sections byte for byte", () => {
    const c = "---\r\nx: 1\r\n---\r\n## Notes\r\n\r\n\r\n\r\nkeep\r\n## Reflection\r\n### Q1\r\nold\r\n\r\n## After\r\nend\r\n";
    const w = md.writeAnswers(c, "Reflection", [["Q1", "new\nline"], ["Q2", "two"]]);
    expect(w).toBe("---\r\nx: 1\r\n---\r\n## Notes\r\n\r\n\r\n\r\nkeep\r\n## Reflection\r\n\r\n### Q1\r\nnew\r\nline\r\n\r\n### Q2\r\ntwo\r\n\r\n## After\r\nend\r\n");
    expect(w.replace(/\r\n/g, "")).not.toContain("\n");
    expect(md.readAnswers(w, "Reflection")).toEqual({ Q1: "new\nline", Q2: "two" });
  });

  it("appends the section in the note's line endings", () => {
    expect(md.writeAnswers("# T\r\n", "Reflection", [["Q", "a"]])).toBe("# T\r\n\r\n## Reflection\r\n\r\n### Q\r\na\r\n");
  });
});

describe("finding a session line", () => {
  const C = "## Sessions\n- 09:00–10:00 A · [[Q]]\n- 10:00–11:00 B · [[Q]]\n- 11:00–12:00 C · [[Q]]\n";

  it("uses the remembered line while it still holds the session", () => {
    const [, b] = md.parseSessions(C, "d");
    expect(md.findSessionLine(C, b!)).toBe(2);
  });

  it("finds the session again after an earlier line was deleted", () => {
    const [a, b] = md.parseSessions(C, "d");
    const after = md.deleteLine(C, a!.line);
    // b still remembers line 2, which now holds C.
    expect(md.findSessionLine(after, b!)).toBe(1);
    const edited = md.replaceSession(after, "Sessions", md.findSessionLine(after, b!), { start: 600, end: 690, taskText: "B2", quest: "Q", taskId: "" });
    expect(md.parseSessions(edited, "d").map((s) => s.taskText)).toEqual(["B2", "C"]);
  });

  it("returns -1 when the session is gone", () => {
    const [a] = md.parseSessions(C, "d");
    expect(md.findSessionLine(md.deleteLine(C, a!.line), a!)).toBe(-1);
  });
});

describe("section text", () => {
  const H = ["Closing line", "Tagesfazit"];
  const DAY = "---\nplan: [a]\n---\n## Sessions\n- 10:30–12:00 Draft · [[Travel book]] 🆔 def456\n";

  it("reads English and German headings", () => {
    expect(md.readSectionText(`${DAY}\n## Closing line\nFinished it.\n`, H)).toBe("Finished it.");
    expect(md.readSectionText(`## Tagesfazit\nGeschafft.\n\n## Sessions\n- x\n`, H)).toBe("Geschafft.");
    expect(md.readSectionText(DAY, H)).toBe("");
  });

  it("appends a missing section at the end, other bytes untouched", () => {
    expect(md.writeSectionText(DAY, "Closing line", "Finished it.", H)).toBe(`${DAY}\n## Closing line\nFinished it.\n`);
    expect(md.writeSectionText("---\nplan: []\n---\n", "Closing line", "One.", H)).toBe("---\nplan: []\n---\n\n## Closing line\nOne.\n");
  });

  it("replaces in place and keeps a German heading", () => {
    const de = `## Tagesfazit\nAlt.\n\n## Sessions\n- x\n`;
    expect(md.writeSectionText(de, "Closing line", "Neu.", H)).toBe(`## Tagesfazit\nNeu.\n\n## Sessions\n- x\n`);
    const en = `${DAY}\n## Closing line\nOld.\n`;
    expect(md.writeSectionText(en, "Closing line", "New.", H)).toBe(`${DAY}\n## Closing line\nNew.\n`);
  });

  it("removes the section on empty text", () => {
    expect(md.writeSectionText(`${DAY}\n## Closing line\nOld.\n`, "Closing line", "", H)).toBe(DAY);
    expect(md.writeSectionText(`## Tagesfazit\nAlt.\n\n## Sessions\n- x\n`, "Closing line", " ", H)).toBe(`## Sessions\n- x\n`);
    expect(md.writeSectionText(DAY, "Closing line", "", H)).toBe(DAY);
  });

  it("keeps CRLF", () => {
    const crlf = "## Sessions\r\n- x\r\n\r\n## Closing line\r\nOld.\r\n";
    expect(md.writeSectionText(crlf, "Closing line", "New.", H)).toBe("## Sessions\r\n- x\r\n\r\n## Closing line\r\nNew.\r\n");
  });
});

describe("sections written under another language", () => {
  it("adds a session under an existing English heading while the UI is German", () => {
    const c = "---\ntype: questlog-day\n---\n\n## Sessions\n";
    const out = md.insertSession(c, ["Sitzungen", "Sessions"], { start: 60, end: 90, taskText: "X", quest: "Q", taskId: "" });
    expect(out).toBe("---\ntype: questlog-day\n---\n\n## Sessions\n- 01:00–01:30 X · [[Q]]\n");
    expect(out).not.toContain("Sitzungen");
  });

  it("creates the section in the first language when none exists", () => {
    const out = md.insertSession("", ["Sitzungen", "Sessions"], { start: 60, end: 90, taskText: "X", quest: "Q", taskId: "" });
    expect(out).toContain("## Sitzungen\n");
  });

  it("finds the heading in any language", () => {
    expect(md.sectionHeading("## Tasks\n- [ ] a\n", ["Aufgaben", "Tasks"])).toBe("Tasks");
    expect(md.sectionHeading("## Notes\n", ["Aufgaben", "Tasks"])).toBe("Aufgaben");
    expect(md.appendToSectionAny("## Tasks\n- [ ] a\n", ["Aufgaben", "Tasks"], "- [ ] b")).toBe("## Tasks\n- [ ] a\n- [ ] b\n");
  });

  it("writes review answers under an existing heading of another language", () => {
    const c = "## Reflection\n\n### Q1\nold\n";
    const out = md.writeAnswers(c, md.sectionHeading(c, ["Reflexion", "Reflection"]), [["Q1", "new"]]);
    expect(out).toBe("## Reflection\n\n### Q1\nnew\n");
  });
});
