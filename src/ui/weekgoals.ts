// Week goals on Home (progress, the tasks under each goal) and in the week review (reached, partly, missed).
// Nothing shows while a week has no goals.
import { setIcon } from "obsidian";
import { fmtHours, isoWeek } from "../data/dates";
import type { Quest, Session, Task } from "../data/model";
import { inArea, type HomeArea } from "../data/work";
import { GOAL_STATUSES, goalMinutes, goalProgress, suggestStatus, type GoalStatus, type WeekGoal } from "../data/weekgoals";
import { t } from "../i18n";
import type { Ctx } from "./ctx";
import { act, addTaskField, bar, empty, iconButton, keyToggle, questName, sectionHead, segmented, taskRow } from "./components";

const PLAN_WEEK = "ritual:plan:week";

function goalQuest(ctx: Ctx, g: WeekGoal): Quest | undefined {
  return g.quest ? ctx.store.quest(g.quest) : undefined;
}

function goalTasks(ctx: Ctx, g: WeekGoal): Task[] {
  return g.tasks.map((id) => ctx.store.task(id)).filter((x): x is Task => !!x);
}

/** Open Plan the week on the goals of `week`. */
function editGoals(ctx: Ctx, week: string): void {
  ctx.view.openRitual({ id: "plan-week", day: ctx.today });
  ctx.state.drafts.set(PLAN_WEEK, week);
  ctx.rerender();
}

/** Home: one line per goal of this week with its progress; tapping a goal unfolds its open tasks. */
export function renderHomeGoals(parent: HTMLElement, ctx: Ctx, mode: HomeArea): void {
  const { store, today, state } = ctx;
  const week = isoWeek(today);
  const work = store.workOn();
  // With work and life apart, a goal shows on the side of its quest; a goal without a quest shows on both.
  const goals = store
    .weekGoals(week)
    .map((g, k) => ({ g, k }))
    .filter(({ g }) => {
      const q = goalQuest(ctx, g);
      return !work || !q || inArea(q.kind === "other" ? "life" : q.area, mode);
    });
  if (!goals.length) return;

  const progress = goals.map(({ g }) => goalProgress(g, store.taskDone));
  const reached = goals.filter(({ g }, i) => g.status === "reached" || suggestStatus(progress[i]!) === "reached").length;
  const card = parent.createDiv({ cls: "ql-card ql-section ql-goals" });
  const acts = sectionHead(card, t("goals.title"), "target", `${reached}/${goals.length}`);
  iconButton(acts, "pencil", t("goals.edit"), () => editGoals(ctx, week));

  goals.forEach(({ g, k }, i) => {
    const q = goalQuest(ctx, g);
    const p = progress[i]!;
    const complete = g.status === "reached" || (p.total > 0 && p.done === p.total);
    const key = `home-goal:${k}`;
    const open = state.expanded.has(key);
    const item = card.createDiv({ cls: "ql-goal" + (complete ? " is-done" : "") + (open ? " is-open" : "") });
    if (q) item.style.setProperty("--ql-color", q.color);
    const toggle = () => {
      if (state.expanded.has(key)) state.expanded.delete(key);
      else state.expanded.add(key);
      ctx.rerender();
    };
    const row = item.createDiv({
      cls: "ql-goal-row",
      attr: { role: "button", tabindex: "0", "aria-expanded": String(open), "aria-label": `${t("goals.goal", { n: k + 1 })}: ${g.text}` },
    });
    row.onclick = toggle;
    keyToggle(row, toggle);
    const mark = row.createSpan({ cls: "ql-goal-mark", attr: { "aria-hidden": "true" } });
    if (complete) setIcon(mark, "check");
    else mark.setText(String(k + 1));
    const text = row.createDiv({ cls: "ql-goal-text" });
    text.createSpan({ cls: "ql-goal-title", text: g.text });
    if (q) {
      const meta = text.createSpan({ cls: "ql-goal-meta" });
      meta.createSpan({ cls: "ql-dot", attr: { "aria-hidden": "true" } });
      meta.createSpan({ text: questName(q) });
    }
    const side = row.createDiv({ cls: "ql-goal-progress" });
    if (p.total) {
      bar(side, p.done, p.total, q?.color ?? "var(--interactive-accent)");
      side.createSpan({ cls: "ql-mono ql-small", text: `${p.done}/${p.total}` });
    } else side.createSpan({ cls: "ql-small ql-muted", text: t("goals.noTasks") });

    if (!open) return;
    const body = item.createDiv({ cls: "ql-goal-body" });
    const list = body.createDiv({ cls: "ql-list" });
    const tasks = goalTasks(ctx, g).filter((x) => !x.done);
    for (const x of tasks) taskRow(list, ctx, x, { compact: true, showQuest: !!q && store.questOf(x) !== q });
    if (!tasks.length) empty(list, p.total ? t("goals.allDone") : t("goals.noTasks"), null);
    addTaskField(body, ctx, {
      quest: q ?? store.other,
      day: null,
      stateKey: `home-goal-${week}-${k}`,
      placeholder: t("ritual.plan.goalAdd", { quest: questName(q ?? store.other) }),
      onAdded: (id) =>
        void act(async () => {
          const x = store.task(id);
          if (x) await store.setTaskGoal(x, week, k);
          ctx.rerender();
        })(),
    });
  });
}

/** Review: how each goal of the week went, with the tasks under it and the time they got. */
export function renderGoalReview(parent: HTMLElement, ctx: Ctx, week: string, sessions: Session[]): void {
  const { store } = ctx;
  const goals = store.weekGoals(week);
  if (!goals.length) return;
  const card = parent.createDiv({ cls: "ql-card ql-section ql-goals ql-goals-review" });
  const reached = goals.filter((g) => g.status === "reached").length;
  const acts = sectionHead(card, t("goals.title"), "target", goals.some((g) => g.status) ? `${reached}/${goals.length}` : undefined);
  iconButton(acts, "pencil", t("goals.edit"), () => editGoals(ctx, week));

  const setStatus = (k: number, status: GoalStatus) =>
    act(async () => {
      const next = store.weekGoals(week).map((g, i) => (i === k ? { ...g, status: g.status === status ? null : status } : g));
      await store.saveWeekGoals(week, next);
      ctx.rerender();
    })();

  goals.forEach((g, k) => {
    const q = goalQuest(ctx, g);
    const p = goalProgress(g, store.taskDone);
    const tip = suggestStatus(p);
    const item = card.createDiv({ cls: "ql-goal is-review" + (g.status === "reached" ? " is-done" : "") });
    if (q) item.style.setProperty("--ql-color", q.color);
    const row = item.createDiv({ cls: "ql-goal-row" });
    row.createSpan({ cls: "ql-goal-mark", text: String(k + 1), attr: { "aria-hidden": "true" } });
    const text = row.createDiv({ cls: "ql-goal-text" });
    text.createSpan({ cls: "ql-goal-title", text: g.text });
    const bits = [q ? questName(q) : "", p.total ? t("goals.tasksDone", { done: p.done, total: p.total }) : t("goals.noTasks")].filter(Boolean);
    text.createSpan({ cls: "ql-goal-meta", text: bits.join(" · ") });
    const seg = segmented(
      row,
      GOAL_STATUSES.map((s) => ({ id: s, label: t(`goals.status.${s}`) })),
      (g.status ?? "") as GoalStatus,
      (s) => setStatus(k, s),
    );
    seg.addClass("ql-goal-status");
    seg.setAttr("aria-label", t("goals.statusLabel", { goal: g.text }));
    if (!g.status && tip) item.createDiv({ cls: "ql-goal-tip", text: t("goals.suggest", { status: t(`goals.status.${tip}`) }) });
    const tasks = goalTasks(ctx, g);
    if (tasks.length) {
      const list = item.createDiv({ cls: "ql-list" });
      for (const x of tasks) taskRow(list, ctx, x, { compact: true, showQuest: !!q && store.questOf(x) !== q });
    }
  });

  const total = sessions.reduce((a, s) => a + s.end - s.start, 0);
  const onGoals = goalMinutes(sessions, goals);
  if (total) {
    card.createDiv({
      cls: "ql-goal-time",
      text: t("goals.time", { h: fmtHours(onGoals), pct: Math.round((onGoals / total) * 100) }),
    });
  }
}

/** Frontmatter numbers of the week review: goals set, reached, and hours on goal tasks. */
export function goalSummary(goals: WeekGoal[], sessions: Session[]): Record<string, number> {
  if (!goals.length) return {};
  return {
    goals: goals.length,
    goals_reached: goals.filter((g) => g.status === "reached").length,
    hours_goals: Math.round((goalMinutes(sessions, goals) / 60) * 10) / 10,
  };
}
