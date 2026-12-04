// Focus: one task on screen, a big clock with an optional time box, a session note, and what comes next.
import { Platform, setIcon } from "obsidian";
import { fmtDuration, fmtHours, isoDay } from "../../data/dates";
import { totalMinutes } from "../../data/stats";
import type { Task } from "../../data/model";
import { TIME_BOXES, isOn } from "../../settings";
import { workTitle } from "../../data/timerlog";
import { t } from "../../i18n";
import type { Ctx } from "../ctx";
import { StartTimeModal, TaskSuggestModal, type HabitPick } from "../modals";
import * as hb from "../../data/habits";
import { habitsOn, progressText } from "../habits";
import { clampToday } from "../../data/startearlier";
import type { StartOpts } from "../../timer";
import { continueTitle } from "../startbox";
import { currentQuest } from "../../data/lastwork";
import { UnplannedModal } from "../work";
import { act, addTaskField, button, empty, iconButton, keyToggle, liveClock, radioKeys, questIcon, questName, taskKey, timeOf } from "../components";

export function renderFocus(el: HTMLElement, ctx: Ctx): void {
  const { store, plugin, state, today } = ctx;
  const running = plugin.settings.timer;
  const queue = store.dayTasks(today, today);
  const chosen = state.focusTask ? store.allTasks().find((x) => taskKey(x) === state.focusTask && !x.done) : undefined;
  const task: Task | undefined = running ? store.task(running.taskId) : chosen ?? queue[0];

  if (state.zen) {
    if (task || running) return renderZen(el, ctx, task);
    ctx.view.setZen(null);
    return;
  }

  const stage = el.createDiv({ cls: "ql-card ql-focus" + (running ? " is-running" : "") });

  if (!task && !running) {
    empty(stage, store.doneOn(today).length ? t("focus.allDone") : t("focus.nothing"), "target");
    const row = stage.createDiv({ cls: "ql-focus-actions" });
    button(row, t("focus.choose"), () => picker(ctx).open(), { icon: "search", cta: true });
    if (isOn(plugin.settings, "plan")) button(row, t("tab.plan"), () => ctx.view.showTab("plan"), { icon: "list-checks" });
    continueButton(row, ctx);
    if (store.workOn()) button(row, t("unplanned.short"), () => new UnplannedModal(plugin).open(), { icon: "zap" });
    upNext(el, ctx, queue, undefined);
    habitsToday(el, ctx);
    footer(el, ctx);
    return;
  }

  const quest = task ? store.questOf(task) : store.quest(running?.quest ?? "");
  stage.style.setProperty("--ql-color", quest?.color ?? "var(--interactive-accent)");

  const modes = stage.createDiv({ cls: "ql-focus-modes" });
  iconButton(modes, "focus", t("focus.zen"), () => ctx.view.setZen("zen"));
  if (Platform.isDesktopApp) iconButton(modes, "maximize-2", t("focus.fullscreen"), () => ctx.view.setZen("fullscreen"));

  // A quest-only run has the quest name as its title, so the small quest row above it is left out.
  const qname = questName(quest, running?.quest ?? "");
  const title = workTitle(task?.text ?? running?.taskText ?? "", qname);
  if (title !== qname) {
    const qrow = stage.createDiv({ cls: "ql-focus-quest" });
    if (quest) questIcon(qrow, quest, "is-small");
    qrow.createSpan({ text: qname });
  }
  if (quest?.why && isOn(plugin.settings, "vision")) stage.createDiv({ cls: "ql-focus-why", text: quest.why });
  stage.createDiv({ cls: "ql-focus-task", text: title });

  // Clock: live while running (counts down within a box), otherwise the box length or 00:00.
  const box = running ? running.box ?? 0 : state.focusBox;
  if (running) liveClock(stage, running.start, box, "ql-focus-clock");
  else stage.createDiv({ cls: "ql-focus-clock ql-mono is-idle", text: box ? `${String(box).padStart(2, "0")}:00` : "00:00" });
  stage.createDiv({ cls: "ql-focus-state", text: running ? (box ? t("focus.boxRunning", { n: box }) : t("focus.running")) : t("focus.ready") });

  // Time box chips
  const chips = stage.createDiv({ cls: "ql-chips", attr: { role: "radiogroup", "aria-label": t("set.box") } });
  radioKeys(chips);
  for (const b of TIME_BOXES) {
    const c = chips.createEl("button", {
      cls: "ql-chip-btn" + (b === box ? " is-active" : ""),
      text: b ? t("focus.boxMin", { n: b }) : t("focus.boxFree"),
      attr: { role: "radio", "aria-checked": String(b === box) },
    });
    c.onclick = act(async () => {
      state.focusBox = b;
      if (running) await plugin.timer.setBox(b);
      else ctx.rerender();
    });
  }

  if (task) {
    const invested = timeOf(ctx, task);
    if (invested > 0) stage.createDiv({ cls: "ql-focus-invested", text: t("focus.invested", { time: fmtDuration(invested) }) });
  }
  // A habit run: how far today and this week are; time alone never ticks it off.
  const habit = running?.habitId ? store.habit(running.habitId) : undefined;
  if (habit) stage.createDiv({ cls: "ql-focus-invested", text: progressText(hb.habitToday(habit.habit, store.habitContext(habit.quest, store.habitFacts(), today))) });

  // Actions
  const actions = stage.createDiv({ cls: "ql-focus-actions" });
  if (running) button(actions, t("timer.pause"), act(() => plugin.timer.stop()), { icon: "pause" });
  else if (task) {
    button(actions, t("timer.start"), act(async () => {
      await startNow(ctx, task, 0);
    }), { icon: "play", cta: true });
    continueButton(actions, ctx, task);
  }
  if (task) {
    button(actions, t("task.complete"), act(async () => {
      state.focusTask = null;
      await plugin.complete(task);
    }), { icon: "check", cls: "ql-btn-done" });
  } else if (habit) {
    button(actions, t("habit.completeToday"), act(() => plugin.completeCurrent()), { icon: "check", cls: "ql-btn-done" });
  }
  if (task && !running) startEarlierChips(stage, ctx, task);
  const more = stage.createDiv({ cls: "ql-focus-more" });
  if (task && !running) {
    button(more, t("focus.skip"), act(async () => {
      state.focusTask = null;
      await store.moveToDay(task, today, "bottom");
    }), { icon: "skip-forward" });
  }
  button(more, t("focus.pick"), () => picker(ctx).open(), { icon: "search" });
  if (store.workOn()) button(more, t("unplanned.short"), () => new UnplannedModal(plugin).open(), { icon: "zap" });
  // A run from an earlier day keeps its start; it is split at midnight when it stops.
  if (running && isoDay(new Date(running.start)) === isoDay(new Date())) {
    button(more, t("focus.changeStart"), () => new StartTimeModal(plugin).open(), { icon: "clock" });
  }
  if (running) button(more, t("timer.discardShort"), act(() => plugin.timer.discard()), { icon: "trash-2" });

  // Session note
  const note = stage.createEl("textarea", {
    cls: "ql-focus-note",
    attr: { rows: "2", placeholder: t("focus.notePh"), "aria-label": t("focus.note") },
  });
  note.value = running ? running.note ?? "" : state.focusNote;
  let pending = 0;
  note.oninput = () => {
    if (!running) {
      state.focusNote = note.value;
      return;
    }
    note.win.clearTimeout(pending);
    pending = note.win.setTimeout(() => void plugin.timer.setNote(note.value), 400);
  };
  note.onblur = () => {
    if (running) {
      note.win.clearTimeout(pending);
      void plugin.timer.setNote(note.value);
    }
  };

  upNext(el, ctx, queue, task);
  if (!habit) habitsToday(el, ctx);

  footer(el, ctx);
}

/**
 * Up next: an add field for the current quest that puts the new task at the very top of today, then the next few
 * tasks. Shown even with an empty queue, so an ad-hoc task is always one Enter away. When no timer runs, a new task
 * becomes the one on screen.
 */
function upNext(el: HTMLElement, ctx: Ctx, queue: Task[], shown: Task | undefined): void {
  const { store, plugin, state, today } = ctx;
  const running = plugin.settings.timer;
  const rest = queue.filter((x) => x !== shown);
  const quest = currentQuest(
    { running: running?.quest ?? null, shown, last: plugin.settings.lastWork?.quest ?? null },
    store,
    store.other,
  );
  const next = el.createDiv({ cls: "ql-card ql-section ql-focus-next" });
  const h = next.createDiv({ cls: "ql-section-head" });
  setIcon(h.createSpan({ cls: "ql-section-icon" }), "layers");
  h.createSpan({ cls: "ql-section-title", text: t("focus.upNext") });
  if (rest.length) h.createSpan({ cls: "ql-section-meta", text: t("focus.rest", { n: rest.length }) });

  const add = addTaskField(next, ctx, {
    quest,
    day: today,
    pos: "top",
    placeholder: t("focus.addPh", { quest: questName(quest) }),
    stateKey: "focus-adhoc",
    onAdded: () => {
      if (!plugin.settings.timer) state.focusTask = null;
    },
  });
  add.addClass("ql-focus-add");
  add.style.setProperty("--ql-color", quest.color || "var(--text-faint)");
  add.prepend(createSpan({ cls: "ql-dot" }));
  add.querySelector("input")?.setAttr("aria-label", t("focus.addAria", { quest: questName(quest) }));

  for (const x of rest.slice(0, 3)) {
    const r = next.createDiv({ cls: "ql-next-row", attr: { role: "button", tabindex: "0" } });
    const q = store.questOf(x);
    if (q) r.style.setProperty("--ql-color", q.color);
    r.createSpan({ cls: "ql-dot" });
    r.createSpan({ cls: "ql-next-text", text: x.text });
    r.createSpan({ cls: "ql-muted ql-small", text: questName(q) });
    r.onclick = () => pick(ctx, x);
    keyToggle(r, () => pick(ctx, x));
  }
}

/** The task picker; it offers habits too while the module is on. Picking a habit starts it right away. */
function picker(ctx: Ctx): TaskSuggestModal {
  return new TaskSuggestModal(ctx.plugin, (x) => pick(ctx, x), habitsOn(ctx) ? (h) => pickHabit(ctx, h) : undefined);
}

function pickHabit(ctx: Ctx, h: HabitPick): void {
  const { plugin, state } = ctx;
  ctx.state.focusTask = null;
  act(async () => {
    await plugin.timer.startHabit(h.habit, { box: state.focusBox, note: state.focusNote });
    state.focusNote = "";
  })();
}

/** Habits that still ask for something today, as a short list to start from. Absent when there are none. */
function habitsToday(el: HTMLElement, ctx: Ctx): void {
  if (!habitsOn(ctx)) return;
  const { store, today } = ctx;
  const facts = store.habitFacts();
  const items = store
    .habits()
    .filter((x) => hb.isLive(x.habit) && store.isWorkable(x.quest))
    .map((x) => ({ ...x, today: hb.habitToday(x.habit, store.habitContext(x.quest, facts, today)) }))
    .filter((x) => x.today.state === "due" || x.today.state === "open");
  if (!items.length) return;
  const card = el.createDiv({ cls: "ql-card ql-section ql-focus-next ql-focus-habits" });
  const h = card.createDiv({ cls: "ql-section-head" });
  setIcon(h.createSpan({ cls: "ql-section-icon" }), "repeat");
  h.createSpan({ cls: "ql-section-title", text: t("habit.today") });
  h.createSpan({ cls: "ql-section-meta", text: String(items.length) });
  for (const x of items.slice(0, 4)) {
    const r = card.createDiv({ cls: "ql-next-row", attr: { role: "button", tabindex: "0", "aria-label": t("timer.startWork", { work: x.habit.name }) } });
    r.style.setProperty("--ql-color", x.quest.color);
    r.createSpan({ cls: "ql-dot" });
    r.createSpan({ cls: "ql-next-text", text: x.habit.name });
    r.createSpan({ cls: "ql-muted ql-small ql-mono", text: progressText(x.today) });
    r.onclick = () => pickHabit(ctx, x);
    keyToggle(r, () => pickHabit(ctx, x));
  }
}

/** Zen and fullscreen mode: only the task and the clock, plus a quiet row of controls. */
function renderZen(el: HTMLElement, ctx: Ctx, task: Task | undefined): void {
  const { store, plugin, state } = ctx;
  const running = plugin.settings.timer;
  const quest = task ? store.questOf(task) : store.quest(running?.quest ?? "");
  const zen = el.createDiv({ cls: "ql-zen" + (running ? " is-running" : "") });
  zen.style.setProperty("--ql-color", quest?.color ?? "var(--interactive-accent)");

  zen.createDiv({ cls: "ql-zen-task", text: workTitle(task?.text ?? running?.taskText ?? "", questName(quest, running?.quest ?? "")) });
  const box = running ? running.box ?? 0 : state.focusBox;
  if (running) liveClock(zen, running.start, box, "ql-focus-clock ql-zen-clock");
  else zen.createDiv({ cls: "ql-focus-clock ql-zen-clock ql-mono is-idle", text: box ? `${String(box).padStart(2, "0")}:00` : "00:00" });

  const row = zen.createDiv({ cls: "ql-zen-controls" });
  if (running) iconButton(row, "pause", t("timer.pause"), act(() => plugin.timer.stop()));
  else if (task) {
    iconButton(row, "play", t("timer.start"), act(async () => {
      await startNow(ctx, task, 0);
    }));
  }
  if (task) {
    iconButton(row, "check", t("task.complete"), act(async () => {
      state.focusTask = null;
      await plugin.complete(task);
    }));
  }
  if (state.zen === "fullscreen") iconButton(row, "minimize-2", t("focus.fullscreenExit"), () => ctx.view.setZen(null));
  else iconButton(row, "x", t("focus.zenExit"), () => ctx.view.setZen(null));
}

/** "Continue: <title>" for the last work; nothing when there is nothing to resume or Start already does it. */
function continueButton(parent: HTMLElement, ctx: Ctx, shown?: Task): void {
  const { plugin, state } = ctx;
  const target = plugin.timer.continueTarget();
  const title = continueTitle(target);
  if (!title || (target.kind === "task" && target.task === shown)) return;
  button(parent, t("focus.continue", { title }), act(async () => {
    await plugin.continueLast({ box: state.focusBox, note: state.focusNote });
    state.focusNote = "";
  }), { icon: "rotate-ccw", cls: "ql-btn-continue" });
}

/** Choose a task for Focus. While a timer runs, switch the timer to it. */
function pick(ctx: Ctx, task: Task): void {
  ctx.state.focusTask = taskKey(task);
  if (ctx.plugin.settings.timer) act(() => ctx.plugin.timer.start(task, { box: ctx.state.focusBox }))();
  else ctx.rerender();
}

function footer(el: HTMLElement, ctx: Ctx): void {
  const { store, today } = ctx;
  const f = el.createDiv({ cls: "ql-focus-footer" });
  f.createSpan({ text: t("focus.today", { time: fmtHours(totalMinutes(store.sessions([today]))) }) });
  f.createSpan({ text: " · " });
  f.createSpan({ text: t("home.doneCount", { n: store.doneOn(today).length }) });
}

// ---------------------------------------------------------------- start earlier

const EARLIER_MINUTES = [5, 10, 20];

/** Start now, or n minutes ago within what is already logged today. */
async function startNow(ctx: Ctx, task: Task, minutesAgo: number): Promise<void> {
  const { plugin, store, state } = ctx;
  const opts: StartOpts = { box: state.focusBox, note: state.focusNote };
  const now = Date.now();
  const clamp = minutesAgo > 0 ? clampToday(now - minutesAgo * 60_000, now, store.sessions([isoDay(new Date(now))]), now) : null;
  if (clamp) opts.startedAt = clamp.start;
  await plugin.timer.start(task, opts);
  state.focusNote = "";
  if (clamp) StartTimeModal.announce(clamp.clamped, clamp.start);
}

/** "Started [5 min ago] [10 min ago] [20 min ago]": each starts the timer right away. */
function startEarlierChips(stage: HTMLElement, ctx: Ctx, task: Task): void {
  const row = stage.createDiv({ cls: "ql-start-earlier" });
  row.createSpan({ cls: "ql-start-earlier-label", text: t("focus.startedLabel") });
  const group = row.createDiv({ cls: "ql-chips", attr: { role: "group", "aria-label": t("focus.startedGroup") } });
  for (const n of EARLIER_MINUTES) {
    const c = group.createEl("button", {
      cls: "ql-chip-btn",
      text: t("focus.startedAgo", { n }),
      attr: { "aria-label": t("focus.startedAgoLong", { n }) },
    });
    c.onclick = act(() => startNow(ctx, task, n));
  }
}
