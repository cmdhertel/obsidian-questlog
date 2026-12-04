// Plan the week (#21), top-down: up to three week goals, the tasks that lead to each, then hours per quest, the
// next stage and tasks onto days. Only Finish writes `week_goals` and `plan_hours`; adding or ticking a task for a
// goal and the day chips change the notes at once.
import { addDays, fmtHours, isoWeek, parseDay, weekDays, weekIdToDay } from "../../data/dates";
import type { Quest, Task } from "../../data/model";
import { MAX_GOALS, assignTask, carryOver, type WeekGoal } from "../../data/weekgoals";
import { planPrefill, questFocusTasks, weekToPlan } from "../../data/rituals";
import { activeStages } from "../../data/stages";
import { totalMinutes } from "../../data/stats";
import { isOn, weeklyTargetHours } from "../../settings";
import { fmtDate, t } from "../../i18n";
import type { Ctx } from "../ctx";
import { act, button, iconButton, questIcon, questName, segmented, taskKey } from "../components";
import { setIcon } from "obsidian";
import { stageLabel } from "../stagepath";
import { actionRow, closeRitual, dismissCard, goStep, groupName, notNow, ritualCard, stepHead, stepIndex } from "./frame";

const WEEK = "ritual:plan:week";
const hoursKey = (week: string, q: Quest) => `ritual:plan:h:${week}:${q.name}`;
const shownKey = (week: string) => `ritual:plan:shown:${week}`;

const slotKey = (week: string, q: Quest) => `ritual:plan:slot:${week}:${q.name}`;
const goalsKey = (week: string) => `ritual:plan:goals:${week}`;
const moreKey = (week: string, i: number) => `ritual:plan:more:${week}:${i}`;

type Step = "goals" | "tasks" | "hours" | "slots" | "stages" | "days";

/** Candidate tasks shown per goal before "Show more". */
const PICKS = 6;

/** The week's goals (draft, else the saved ones) as three slots; an empty slot has no text. */
function goalsOf(ctx: Ctx, week: string): WeekGoal[] {
  const d = ctx.state.drafts.get(goalsKey(week));
  let list: WeekGoal[] = [];
  if (d !== undefined) {
    try {
      list = JSON.parse(d) as WeekGoal[];
    } catch {
      list = [];
    }
  } else list = ctx.store.weekGoals(week).map((g) => ({ ...g, tasks: [...g.tasks] }));
  while (list.length < MAX_GOALS) list.push({ text: "", quest: "", tasks: [], status: null });
  return list.slice(0, MAX_GOALS);
}

function setGoals(ctx: Ctx, week: string, goals: WeekGoal[]): void {
  ctx.state.drafts.set(goalsKey(week), JSON.stringify(goals));
}

/** Weekdays picked for a life quest (draft), else the week's saved ones. */
function slotsOf(ctx: Ctx, week: string, q: Quest): number[] {
  const d = ctx.state.drafts.get(slotKey(week, q));
  if (d !== undefined) return d.split(",").filter(Boolean).map(Number);
  return ctx.store.reviews.get(week)?.lifeDays?.[q.name] ?? [];
}

function short(day: string): string {
  return fmtDate(parseDay(day), { day: "numeric", month: "short" });
}

/** Hours typed for a quest (draft), else the prefill. Empty or invalid counts as 0. */
function hoursOf(ctx: Ctx, week: string, q: Quest): number {
  const d = ctx.state.drafts.get(hoursKey(week, q));
  if (d === undefined) return planPrefill(q, week, (w) => ctx.store.planHours(w));
  const n = Number(d.replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function renderPlanWeek(slot: HTMLElement, ctx: Ctx): void {
  const { store, state, today, plugin } = ctx;
  const thisWeek = isoWeek(today);
  const nextWeek = isoWeek(addDays(today, 7));
  const week = state.drafts.get(WEEK) ?? weekToPlan(today, !store.reviewMissing(today));
  const monday = weekIdToDay(week) ?? today;
  const days = weekDays(monday);
  const all = store.activeQuests().filter((q) => q.kind === "quest");
  // Work mode: the workday sets the work hours, so hours and evenings are planned for life quests only.
  const work = store.workOn();
  const life = work ? all.filter((q) => q.area !== "work") : all;
  const quests = life;

  const card = ritualCard(slot, t("ritual.plan.title"), `${short(days[0]!)} – ${short(days[6]!)}`);
  segmented(
    card,
    [
      { id: thisWeek, label: t("ritual.plan.thisWeek") },
      { id: nextWeek, label: t("ritual.plan.nextWeek") },
    ],
    week === thisWeek ? thisWeek : nextWeek,
    (w) => {
      state.drafts.set(WEEK, w);
      ctx.rerender();
    },
  );

  // Steps of switched-off modules are left out; Finish still saves the hours, which marks the week as planned.
  // Top-down: what the week should bring first, then the tasks that lead there, then time and days.
  const steps: Step[] = ["goals"];
  if (goalsOf(ctx, week).some((g) => g.text.trim())) steps.push("tasks");
  if (isOn(plugin.settings, "hours")) steps.push("hours");
  if (work && life.length) steps.push("slots");
  if (isOn(plugin.settings, "stages") && all.some((q) => q.stages.length)) steps.push("stages");
  steps.push("days");
  const i = stepIndex(ctx, steps.length);
  const step = steps[i]!;

  if (step === "goals") renderGoals(card, ctx, week, i, steps.length);
  else if (step === "tasks") renderGoalTasks(card, ctx, week, i, steps.length);
  else if (step === "hours") renderHours(card, ctx, week, quests, i, steps.length);
  else if (step === "slots") renderSlots(card, ctx, week, life, i, steps.length);
  else if (step === "stages") renderStages(card, ctx, all, i, steps.length);
  else renderDays(card, ctx, week, days, all, i, steps.length);

  const acts = actionRow(card);
  if (i > 0) button(acts, t("ritual.back"), () => goStep(ctx, i - 1));
  if (i < steps.length - 1) {
    // Every step is optional: Next never needs an answer, so there is no separate Skip.
    button(acts, t("ritual.next"), () => goStep(ctx, i + 1));
  }
  button(
    acts,
    t("ritual.plan.finish"),
    act(async () => {
      const map: Record<string, number> = {};
      for (const q of quests) map[q.name] = hoursOf(ctx, week, q);
      await store.savePlanHours(week, map);
      await store.saveWeekGoals(week, goalsOf(ctx, week));
      if (work) await store.saveLifeDays(week, Object.fromEntries(life.map((q) => [q.name, slotsOf(ctx, week, q)])));
      closeRitual(ctx, t("ritual.plan.saved"));
      plugin.refreshViews();
    }),
    { cta: true },
  );
  notNow(acts, act(() => dismissCard(ctx, "plan-week")));
}

function renderHours(card: HTMLElement, ctx: Ctx, week: string, quests: Quest[], i: number, n: number): void {
  const { store, state, plugin } = ctx;
  stepHead(card, i, n, t("ritual.plan.hours"));
  if (!quests.length) {
    card.createDiv({ cls: "ql-ritual-intro", text: t("ritual.plan.noQuests") });
    return;
  }
  const monday = weekIdToDay(week)!;
  const prevDays = weekDays(addDays(monday, -7));
  const list = card.createDiv({ cls: "ql-ritual-list" });
  const sumEl = card.createDiv({ cls: "ql-ritual-sum", attr: { "aria-live": "polite" } });
  // Work mode: these are the life hours; the work hours come from the workday.
  const target = store.workOn() ? 0 : weeklyTargetHours(plugin.settings, store.quests);
  const updateSum = () => {
    const sum = Math.round(quests.reduce((a, q) => a + hoursOf(ctx, week, q), 0) * 10) / 10;
    sumEl.setText(target ? t("ritual.plan.sum", { sum, target }) : t("ritual.plan.sumNoTarget", { sum }));
  };
  for (const q of quests) {
    const r = list.createDiv({ cls: "ql-ritual-hours" });
    r.style.setProperty("--ql-color", q.color);
    const id = groupName("plan-hours");
    const l = r.createEl("label", { cls: "ql-ritual-pick-text", attr: { for: id } });
    questIcon(l, q, "is-small");
    l.createSpan({ cls: "ql-ritual-task", text: questName(q) });
    const field = r.createDiv({ cls: "ql-ritual-hours-field" });
    const input = field.createEl("input", {
      type: "number",
      attr: { id, min: "0", step: "0.5", inputmode: "decimal", "aria-label": t("ritual.plan.hoursLabel", { quest: q.name }) },
    });
    input.value = state.drafts.get(hoursKey(week, q)) ?? String(hoursOf(ctx, week, q));
    field.createSpan({ text: "h", attr: { "aria-hidden": "true" } });
    input.oninput = () => {
      state.drafts.set(hoursKey(week, q), input.value);
      updateSum();
    };
    const last = totalMinutes(store.sessions(prevDays).filter((s) => s.quest === q.name));
    r.createSpan({ cls: "ql-ritual-meta ql-mono", text: `${fmtHours(last)} ${t("ritual.plan.lastWeek")}` });
  }
  updateSum();
}

/** Step 1: up to three results the week should bring, each with an optional quest. */
function renderGoals(card: HTMLElement, ctx: Ctx, week: string, i: number, n: number): void {
  const { store } = ctx;
  stepHead(card, i, n, t("ritual.plan.goals"));
  card.createDiv({ cls: "ql-ritual-intro", text: t("ritual.plan.goalsIntro") });
  const goals = goalsOf(ctx, week);
  const work = store.workOn();
  const quests = [...store.activeQuests().filter((q) => q.kind === "quest"), store.other];

  // Goals of the week before that are still open, one tap to take them over.
  const prev = isoWeek(addDays(weekIdToDay(week)!, -7));
  const taken = new Set(goals.map((g) => g.text.trim().toLowerCase()));
  const open = carryOver(store.weekGoals(prev), store.taskDone).filter((g) => !taken.has(g.text.toLowerCase()));
  if (open.length) {
    card.createDiv({ cls: "ql-ritual-sub-head", text: t("ritual.plan.goalsOpen") });
    const list = card.createDiv({ cls: "ql-ritual-list" });
    const free = goals.findIndex((g) => !g.text.trim());
    for (const g of open) {
      const r = list.createDiv({ cls: "ql-ritual-row" });
      const q = g.quest ? store.quest(g.quest) : undefined;
      if (q) r.style.setProperty("--ql-color", q.color);
      const text = r.createDiv({ cls: "ql-ritual-pick-text" });
      text.createSpan({ cls: "ql-ritual-task", text: g.text });
      const bits = [q ? questName(q) : "", g.tasks.length ? t("ritual.plan.openTasks", { n: g.tasks.length }) : ""].filter(Boolean);
      if (bits.length) text.createSpan({ cls: "ql-ritual-meta", text: bits.join(" · ") });
      const acts = r.createDiv({ cls: "ql-ritual-row-actions" });
      const b = button(acts, t("ritual.plan.carry"), () => {
        const next = goalsOf(ctx, week);
        const at = next.findIndex((x) => !x.text.trim());
        if (at < 0) return;
        next[at] = { ...g, tasks: g.tasks.filter((id) => !next.some((x) => x.tasks.includes(id))) };
        setGoals(ctx, week, next);
        ctx.rerender();
      }, { icon: "corner-down-right" });
      if (free < 0) b.disabled = true;
    }
  }

  const list = card.createDiv({ cls: "ql-ritual-list ql-ritual-goals" });
  goals.forEach((g, k) => {
    const r = list.createDiv({ cls: "ql-ritual-goal" });
    r.createSpan({ cls: "ql-ritual-goal-n", text: String(k + 1), attr: { "aria-hidden": "true" } });
    const input = r.createEl("input", {
      type: "text",
      cls: "ql-ritual-input ql-ritual-goal-text",
      attr: { placeholder: k === 0 ? t("ritual.plan.goalExample") : t("ritual.plan.goalOptional"), "aria-label": t("ritual.plan.goalLabel", { n: k + 1 }), maxlength: "140" },
    });
    input.value = g.text;
    input.oninput = () => {
      const next = goalsOf(ctx, week);
      next[k]!.text = input.value;
      setGoals(ctx, week, next);
    };
    const select = r.createEl("select", { cls: "dropdown ql-ritual-goal-quest", attr: { "aria-label": t("ritual.plan.goalQuest", { n: k + 1 }) } });
    select.createEl("option", { value: "", text: t("ritual.plan.goalNoQuest") });
    const groups: [string, Quest[]][] = work
      ? [
          [t("area.work"), quests.filter((q) => q.kind === "quest" && q.area === "work")],
          [t("area.life"), quests.filter((q) => q.kind === "other" || q.area !== "work")],
        ]
      : [["", quests]];
    for (const [label, qs] of groups) {
      if (!qs.length) continue;
      const parent = label ? select.createEl("optgroup", { attr: { label } }) : select;
      for (const q of qs) parent.createEl("option", { value: q.name, text: questName(q) });
    }
    // A saved goal can name a quest that is no longer active; keep it selectable.
    if (g.quest && !quests.some((q) => q.name === g.quest)) select.createEl("option", { value: g.quest, text: g.quest });
    select.value = g.quest;
    select.onchange = () => {
      const next = goalsOf(ctx, week);
      next[k]!.quest = select.value;
      setGoals(ctx, week, next);
    };
  });
}

/** Step 2: for each goal, tick the tasks that lead to it or add new ones (into the goal's quest, else Other). */
function renderGoalTasks(card: HTMLElement, ctx: Ctx, week: string, i: number, n: number): void {
  const { store, state } = ctx;
  stepHead(card, i, n, t("ritual.plan.goalTasks"));
  card.createDiv({ cls: "ql-ritual-intro", text: t("ritual.plan.goalTasksIntro") });
  const goals = goalsOf(ctx, week);
  const taken = new Map<string, number>();
  goals.forEach((g, k) => g.tasks.forEach((id) => taken.set(id, k)));

  goals.forEach((g, k) => {
    if (!g.text.trim()) return;
    const q = g.quest ? store.quest(g.quest) : undefined;
    const block = card.createDiv({ cls: "ql-ritual-goal-block" });
    if (q) block.style.setProperty("--ql-color", q.color);
    const head = block.createDiv({ cls: "ql-ritual-goal-head" });
    setIcon(head.createSpan({ cls: "ql-ritual-goal-icon", attr: { "aria-hidden": "true" } }), "target");
    head.createSpan({ cls: "ql-ritual-task", text: g.text.trim() });
    if (q) head.createSpan({ cls: "ql-ritual-meta", text: questName(q) });

    const attached = g.tasks.map((id) => store.task(id)).filter((x): x is Task => !!x);
    const seen = new Set(attached);
    const pool = q ? [...questFocusTasks(q), ...q.tasks.filter((x) => !x.done)] : [];
    const candidates: Task[] = [];
    for (const x of pool) {
      if (seen.has(x) || (x.id && taken.has(x.id))) continue;
      seen.add(x);
      candidates.push(x);
    }
    const more = state.drafts.has(moreKey(week, k));
    const shown = [...attached, ...(more ? candidates : candidates.slice(0, PICKS))];

    const list = block.createDiv({ cls: "ql-ritual-list" });
    for (const x of shown) {
      const tq = store.questOf(x);
      const r = list.createDiv({ cls: "ql-ritual-row" });
      if (tq) r.style.setProperty("--ql-color", tq.color);
      const pick = r.createEl("label", { cls: "ql-ritual-pick" });
      const box = pick.createEl("input", { type: "checkbox", attr: { "aria-label": t("ritual.plan.goalTaskLabel", { task: x.text, goal: g.text.trim() }) } });
      box.checked = attached.includes(x);
      box.onchange = act(async () => {
        const id = await store.ensureId(x);
        setGoals(ctx, week, assignTask(goalsOf(ctx, week), id, box.checked ? k : -1));
        ctx.rerender();
      });
      const text = pick.createDiv({ cls: "ql-ritual-pick-text" });
      text.createSpan({ cls: "ql-ritual-task", text: x.text });
      const bits: string[] = [];
      if (tq && tq !== q) bits.push(questName(tq));
      if (x.done) bits.push(t("ritual.plan.goalTaskDone"));
      if (bits.length) text.createSpan({ cls: "ql-ritual-meta", text: bits.join(" · ") });
    }
    if (!more && candidates.length > PICKS) {
      button(block, t("ritual.plan.goalMore", { n: candidates.length - PICKS }), () => {
        state.drafts.set(moreKey(week, k), "1");
        ctx.rerender();
      }, { cls: "ql-btn-plain ql-ritual-link" });
    }

    const target = q ?? store.other;
    const add = block.createDiv({ cls: "ql-add" });
    const input = add.createEl("input", {
      type: "text",
      cls: "ql-add-input",
      attr: {
        placeholder: t("ritual.plan.goalAdd", { quest: questName(target) }),
        enterkeyhint: "done",
        "aria-label": t("ritual.plan.goalAddLabel", { goal: g.text.trim() }),
        // keeps focus and typed text across the re-render after each new task
        "data-add-key": `plan-goal-${week}-${k}`,
      },
    });
    const submit = act(async () => {
      const text = input.value.trim();
      if (!text) return;
      input.value = "";
      const id = await store.addTask(target, text);
      setGoals(ctx, week, assignTask(goalsOf(ctx, week), id, k));
      ctx.rerender();
    });
    input.onkeydown = (e) => {
      if (e.key === "Enter" && !e.isComposing) {
        e.preventDefault();
        submit();
      }
    };
    iconButton(add, "plus", t("task.add"), submit);
  });
}

/** Life: which evenings or weekend days each life quest gets. */
function renderSlots(card: HTMLElement, ctx: Ctx, week: string, quests: Quest[], i: number, n: number): void {
  stepHead(card, i, n, t("ritual.plan.slots"));
  card.createDiv({ cls: "ql-ritual-intro", text: t("ritual.plan.slotsIntro") });
  const list = card.createDiv({ cls: "ql-ritual-list" });
  for (const q of quests) {
    const r = list.createDiv({ cls: "ql-ritual-left" });
    r.style.setProperty("--ql-color", q.color);
    const text = r.createDiv({ cls: "ql-ritual-pick-text" });
    const head = text.createDiv({ cls: "ql-ritual-task" });
    questIcon(head, q, "is-small");
    head.createSpan({ text: ` ${questName(q)}` });
    const picked = new Set(slotsOf(ctx, week, q));
    const group = r.createDiv({ cls: "ql-toggle-chips is-days", attr: { role: "group", "aria-label": t("ritual.plan.slotGroup", { quest: q.name }) } });
    for (const d of [1, 2, 3, 4, 5, 6, 0]) {
      const on = picked.has(d);
      const b = group.createEl("button", { cls: "ql-toggle-chip" + (on ? " is-active" : ""), text: t(`wd.short.${d}` as "wd.short.0"), attr: { "aria-pressed": String(on), "aria-label": t(`wd.long.${d}` as "wd.long.0") } });
      b.onclick = () => {
        if (picked.has(d)) picked.delete(d);
        else picked.add(d);
        ctx.state.drafts.set(slotKey(week, q), [...picked].join(","));
        ctx.rerender();
      };
    }
  }
}

function renderStages(card: HTMLElement, ctx: Ctx, quests: Quest[], i: number, n: number): void {
  const { store } = ctx;
  stepHead(card, i, n, t("ritual.plan.stages"));
  const list = card.createDiv({ cls: "ql-ritual-list" });
  for (const q of quests) {
    const r = list.createDiv({ cls: "ql-ritual-stage" });
    r.style.setProperty("--ql-color", q.color);
    const text = r.createDiv({ cls: "ql-ritual-pick-text" });
    const head = text.createDiv({ cls: "ql-ritual-task" });
    questIcon(head, q, "is-small");
    head.createSpan({ text: ` ${questName(q)}` });
    const meta = text.createDiv({ cls: "ql-ritual-meta" });
    if (!q.stages.length) {
      meta.setText(t("ritual.plan.noStages"));
      continue;
    }
    const running = activeStages(q.stages);
    if (!running.length) {
      meta.setText(t("stage.allReached"));
      continue;
    }
    // One line per active stage; a stage without open tasks offers to be marked reached.
    let actions: HTMLElement | null = null;
    running.forEach((cur, k) => {
      const open = q.tasks.filter((x) => !x.done && x.stageIndex === cur.index).length;
      const bits = [stageLabel(cur), t("ritual.plan.openTasks", { n: open })];
      if (cur.target) bits.push(`📅 ${short(cur.target)}`);
      if (cur.index === q.stages.length - 1) bits.push(t("ritual.plan.lastStage"));
      (k === 0 ? meta : text.createDiv({ cls: "ql-ritual-meta" })).setText(bits.join(" · "));
      if (open) return;
      actions ??= r.createDiv({ cls: "ql-ritual-row-actions" });
      const label = running.length > 1 ? `${t("ritual.plan.reached")}: ${stageLabel(cur)}` : t("ritual.plan.reached");
      button(actions, label, act(() => store.reachStage(q, cur, "next")), { icon: "flag" });
    });
  }
}

function renderDays(card: HTMLElement, ctx: Ctx, week: string, days: string[], quests: Quest[], i: number, n: number): void {
  const { store, state, today, view } = ctx;
  stepHead(card, i, n, t("ritual.plan.days"));
  const inWeek = (x: Task) => {
    const d = store.scheduledDay(x, today);
    return d !== null && days.includes(d) ? d : null;
  };
  // Tasks stay in the list after a chip moved them, for this run of the card.
  const shown = new Set((state.drafts.get(shownKey(week)) ?? "").split("\n").filter(Boolean));
  const wanted = (x: Task) => !x.done && (shown.has(taskKey(x)) || !inWeek(x));
  // Goal tasks first, one group per goal, then the rest of the current stages.
  const goals = goalsOf(ctx, week).filter((g) => g.text.trim());
  const goalIds = new Set(goals.flatMap((g) => g.tasks));
  const groups: { title: string | null; tasks: Task[] }[] = goals.map((g) => ({
    title: g.text.trim(),
    tasks: g.tasks.map((id) => store.task(id)).filter((x): x is Task => !!x && wanted(x)),
  }));
  const rest: Task[] = [];
  for (const q of quests) for (const x of questFocusTasks(q)) if (!(x.id && goalIds.has(x.id)) && wanted(x)) rest.push(x);
  groups.push({ title: goals.length ? t("ritual.plan.otherTasks") : null, tasks: rest });
  const all = groups.flatMap((g) => g.tasks);
  for (const x of all) shown.add(taskKey(x));
  state.drafts.set(shownKey(week), [...shown].join("\n"));

  if (!all.length) card.createDiv({ cls: "ql-ritual-intro", text: t("ritual.plan.daysEmpty") });
  else card.createDiv({ cls: "ql-ritual-intro", text: t("ritual.plan.daysIntro") });
  for (const grp of groups) {
    if (!grp.tasks.length) continue;
    if (grp.title !== null) {
      const h = card.createDiv({ cls: "ql-ritual-sub-head ql-ritual-goal-head" });
      if (grp.tasks.some((x) => x.id && goalIds.has(x.id))) setIcon(h.createSpan({ cls: "ql-ritual-goal-icon", attr: { "aria-hidden": "true" } }), "target");
      h.createSpan({ text: grp.title });
    }
    const list = card.createDiv({ cls: "ql-ritual-list" });
    for (const x of grp.tasks) dayRow(list, ctx, x, days, inWeek(x));
  }
  if (!isOn(ctx.plugin.settings, "plan")) return;
  const link = card.createDiv({ cls: "ql-ritual-link" });
  button(
    link,
    t("ritual.plan.board"),
    () => {
      state.planDay = days[0]!;
      view.showTab("plan");
    },
    { icon: "list-checks", cls: "ql-btn-plain" },
  );
}

/** One task with a chip per day of the week and "Later". */
function dayRow(list: HTMLElement, ctx: Ctx, x: Task, days: string[], cur: string | null): void {
  const { store, today } = ctx;
  const q = store.questOf(x);
  const r = list.createDiv({ cls: "ql-ritual-left" });
  if (q) r.style.setProperty("--ql-color", q.color);
  const text = r.createDiv({ cls: "ql-ritual-pick-text" });
  text.createSpan({ cls: "ql-ritual-task", text: x.text });
  if (q) {
    const meta = text.createSpan({ cls: "ql-ritual-meta" });
    meta.createSpan({ cls: "ql-dot", attr: { "aria-hidden": "true" } });
    meta.createSpan({ text: questName(q) });
  }
  const name = groupName("plan-day");
  const group = r.createDiv({ cls: "ql-radio-chips is-days", attr: { role: "radiogroup", "aria-label": t("ritual.plan.dayGroup", { task: x.text }) } });
  const chip = (value: string | null, label: string, full: string) => {
    const c = group.createEl("label", { cls: "ql-radio-chip" });
    const input = c.createEl("input", { type: "radio", attr: { name, "aria-label": full } });
    input.checked = value === cur;
    input.disabled = value !== null && value < today;
    c.toggleClass("is-disabled", input.disabled);
    c.createSpan({ text: label, attr: { "aria-hidden": "true" } });
    input.onchange = act(async () => {
      if (!input.checked) return;
      // "Later" only undoes a day picked in this card; a task never planned stays untouched.
      if (value === null && cur === null) return;
      await store.moveToDay(x, value, "bottom");
      ctx.rerender();
    });
  };
  for (const d of days) chip(d, t(`wd.short.${parseDay(d).getDay()}` as "wd.short.0"), fmtDate(parseDay(d), { weekday: "long", day: "numeric", month: "long" }));
  chip(null, t("ritual.plan.later"), t("ritual.plan.later"));
}
