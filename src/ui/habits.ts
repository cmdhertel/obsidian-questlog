// Habits in the UI: one row per habit (today's state, the week, actions), the Habits section of a quest page,
// the compact part of a Home quest card, and the dialogs to create a habit or change one day of it.
// Nothing here is shown while a quest has no habits or the module is off; the data stays as it is either way.
import { Menu, Modal, Notice, Setting, setIcon, setTooltip } from "obsidian";
import * as hb from "../data/habits";
import { fmtDuration, isoDay, isoWeek, parseDay } from "../data/dates";
import type { Quest } from "../data/model";
import { moduleOn } from "../data/modules";
import { fmtDate, t } from "../i18n";
import type QuestlogPlugin from "../main";
import type { Ctx } from "./ctx";
import { act, bar, empty, iconButton, keyToggle, liveClock, pill, playButton, questIcon, questName, radioKeys, sectionHead, segmented } from "./components";
import { SessionModal } from "./modals";

/** True when the Habits module is on. */
export function habitsOn(ctx: Pick<Ctx, "plugin">): boolean {
  return moduleOn(ctx.plugin.settings.modules, "habits");
}

/** "Mon, Wed, Fri" in the UI language (0 = Monday). */
function weekdayList(days: number[]): string {
  return days.map((d) => t(`wd.short.${(d + 1) % 7}` as "wd.short.0")).join(", ");
}

/** How often, in words: "Daily", "Mon, Thu", "4 days a week". */
export function frequencyText(c: hb.HabitConfig): string {
  if (c.frequency === "daily") return t("habit.daily");
  if (c.frequency === "weekdays") return weekdayList(c.weekdays);
  return t("habit.perWeek", { n: c.targetDays });
}

/** The week so far, "3/4 days", and for a duration habit today's minutes, "12/20 min". */
export function progressText(today: hb.HabitToday): string {
  const parts = [t("habit.days", { done: today.week.done, goal: today.week.goal })];
  if (today.minutes) parts.push(t("habit.minutes", { done: today.minutes.done, target: today.minutes.target }));
  return parts.join(" · ");
}

const STATE_TEXT: Record<hb.TodayState, Parameters<typeof t>[0]> = {
  due: "habit.state.due",
  open: "habit.state.open",
  done: "habit.state.done",
  skipped: "habit.state.skipped",
  met: "habit.state.met",
  rest: "habit.state.rest",
  off: "habit.state.off",
};

export interface HabitRowOpts {
  /** Shorter row (Home): no frequency line. */
  compact?: boolean;
}

/** One habit: a check for today, its name and week, a play button for duration habits, and a menu. */
export function habitRow(parent: HTMLElement, ctx: Ctx, habit: hb.Habit, quest: Quest, hctx: hb.HabitContext, opts: HabitRowOpts = {}): HTMLElement {
  const { plugin } = ctx;
  const today = hb.habitToday(habit, hctx);
  const live = hb.isLive(habit);
  const running = plugin.timer.isRunningForHabit(habit);
  const mark = hb.markOn(habit, hctx.today, hctx.facts);
  const settled = today.state === "done" || today.state === "skipped";
  const row = parent.createDiv({
    cls: `ql-task ql-habit is-${live ? today.state : habit.status}` + (running ? " is-running" : "") + (opts.compact ? " is-compact" : ""),
    attr: { "data-habit": habit.id },
  });
  row.style.setProperty("--ql-color", quest.color);

  // Today's check: on a day the habit asks for, or any day of a flexible week. Time alone can fulfil a
  // duration habit; then the check shows done and there is no manual mark to take back.
  const checkable = live && habit.valid && !["rest", "off"].includes(today.state);
  const byTime = today.state === "done" && mark !== "completed";
  const hit = row.createEl("label", { cls: "ql-check-hit" });
  hit.onclick = (e) => e.stopPropagation();
  const cb = hit.createEl("input", { type: "checkbox", cls: "task-list-item-checkbox ql-check ql-habit-check" });
  cb.checked = today.state === "done";
  cb.disabled = !checkable || byTime;
  cb.setAttr("aria-label", cb.checked ? t("habit.undoToday") : t("habit.completeToday"));
  cb.onclick = (e) => e.stopPropagation();
  cb.onchange = act(async () => {
    if (cb.checked) await plugin.completeHabit(habit);
    else await ctx.store.markHabit(habit, hctx.today, null);
  });
  if (!checkable) hit.addClass("is-hidden");

  const main = row.createDiv({ cls: "ql-task-main" });
  main.createSpan({ cls: "ql-task-text", text: habit.name });
  const meta = main.createDiv({ cls: "ql-task-meta" });
  if (!habit.valid) meta.createSpan({ cls: "ql-task-hint", text: t("habit.invalid") });
  else if (!live) meta.createSpan({ cls: "ql-task-hint", text: habit.status === "paused" ? t("habit.paused") : t("habit.archived") });
  else {
    if (!opts.compact) meta.createSpan({ cls: "ql-task-hint", text: frequencyText(today.config) });
    if (today.state !== "off") meta.createSpan({ cls: "ql-habit-progress ql-mono", text: progressText(today) });
    if (!settled && today.state !== "due") meta.createSpan({ cls: "ql-task-hint", text: t(STATE_TEXT[today.state]) });
    if (today.state === "skipped") meta.createSpan({ cls: "ql-task-hint", text: t(STATE_TEXT.skipped) });
  }
  if (!opts.compact && habit.description) main.createDiv({ cls: "ql-habit-desc", text: habit.description });

  if (running) {
    const c = plugin.settings.timer!;
    liveClock(row, c.start, c.box ?? 0, "ql-chip ql-chip-live");
  }

  const actions = row.createDiv({ cls: "ql-task-actions" });
  if (live && today.config.tracking === "duration" && (running || ctx.store.isWorkable(quest))) {
    playButton(actions, ctx, { kind: "habit", habit, quest }, { cls: "ql-task-play" });
  }
  const menu = (e: MouseEvent) => habitMenu(ctx, habit, quest, hctx, today).showAtMouseEvent(e);
  iconButton(actions, "more-horizontal", t("habit.more"), () => {}).onclick = (e) => {
    e.stopPropagation();
    menu(e);
  };
  row.oncontextmenu = (e) => {
    e.preventDefault();
    menu(e);
  };
  return row;
}

function habitMenu(ctx: Ctx, habit: hb.Habit, quest: Quest, hctx: hb.HabitContext, today: hb.HabitToday): Menu {
  const { store, plugin } = ctx;
  const m = new Menu();
  const live = hb.isLive(habit);
  const mark = hb.markOn(habit, hctx.today, hctx.facts);
  if (live && habit.valid && today.state !== "off") {
    if (mark) m.addItem((i) => i.setTitle(mark === "skipped" ? t("habit.unskip") : t("habit.undoToday")).setIcon("rotate-ccw").onClick(act(() => store.markHabit(habit, hctx.today, null))));
    else if (today.state !== "done") {
      m.addItem((i) => i.setTitle(t("habit.completeToday")).setIcon("check").onClick(act(() => plugin.completeHabit(habit))));
      if (today.state !== "rest") m.addItem((i) => i.setTitle(t("habit.skipToday")).setIcon("skip-forward").onClick(act(() => store.markHabit(habit, hctx.today, "skipped"))));
    }
    if (store.isWorkable(quest) && !plugin.timer.isRunningForHabit(habit)) {
      m.addItem((i) => i.setTitle(t("habit.focus")).setIcon("play").onClick(act(() => plugin.timer.startHabit(habit))));
    }
    if (today.config.tracking === "duration") m.addItem((i) => i.setTitle(t("habit.logTime")).setIcon("clock").onClick(() => logTime(plugin, habit, quest)));
  }
  if (habit.valid) m.addItem((i) => i.setTitle(t("habit.editDay")).setIcon("calendar-check").onClick(() => new HabitDayModal(plugin, habit, quest).open()));
  m.addSeparator();
  m.addItem((i) => i.setTitle(t("habit.edit")).setIcon("pencil").onClick(() => new HabitModal(plugin, quest, habit).open()));
  m.addItem((i) => i.setTitle(t("quest.moveUp")).setIcon("arrow-up").onClick(act(() => store.moveHabit(quest, habit.id, -1))));
  m.addItem((i) => i.setTitle(t("quest.moveDown")).setIcon("arrow-down").onClick(act(() => store.moveHabit(quest, habit.id, 1))));
  m.addSeparator();
  if (habit.status === "active") {
    m.addItem((i) => i.setTitle(t("habit.pause")).setIcon("pause").onClick(act(() => store.setHabitStatus(quest, habit.id, "paused"))));
    m.addItem((i) => i.setTitle(t("habit.archive")).setIcon("archive").onClick(act(() => store.setHabitStatus(quest, habit.id, "archived"))));
  } else {
    const label = habit.status === "paused" ? t("habit.resume") : t("habit.restore");
    m.addItem((i) => i.setTitle(label).setIcon("play").onClick(act(() => store.setHabitStatus(quest, habit.id, "active"))));
    if (habit.status === "paused") m.addItem((i) => i.setTitle(t("habit.archive")).setIcon("archive").onClick(act(() => store.setHabitStatus(quest, habit.id, "archived"))));
  }
  m.addItem((i) => i.setTitle(t("task.openNote")).setIcon("file-text").onClick(() => void plugin.app.workspace.openLinkText(quest.path, "", false)));
  return m;
}

/** Add time to a duration habit by hand: the session dialog, set to this habit, ending now. */
function logTime(plugin: QuestlogPlugin, habit: hb.Habit, quest: Quest): void {
  const now = new Date();
  const end = now.getHours() * 60 + now.getMinutes();
  const len = Math.max(1, hb.configOn(habit, isoDay(now)).targetMinutes || 15);
  const start = Math.max(0, end - len);
  new SessionModal(plugin, { day: isoDay(now), start, end: Math.max(end, start + 1), quest: quest.name, habitId: habit.id, taskText: habit.name }).open();
}

/** The Habits section of a quest page; absent while the quest has none. Paused and archived ones fold away. */
export function renderHabitSection(page: HTMLElement, ctx: Ctx, q: Quest): void {
  if (!habitsOn(ctx) || !q.habits.length) return;
  const { store, state, plugin } = ctx;
  const hctx = store.habitContext(q, store.habitFacts(), ctx.today);
  const shown = q.habits.filter((h) => h.status === "active");
  const hidden = q.habits.filter((h) => h.status !== "active");
  const card = page.createDiv({ cls: "ql-card ql-section ql-habits" });
  const actions = sectionHead(card, t("habit.section"), "repeat", String(shown.length));
  if (q.status !== "done") iconButton(actions, "plus", t("habit.new"), () => new HabitModal(plugin, q).open());
  const list = card.createDiv({ cls: "ql-list" });
  for (const h of shown) habitRow(list, ctx, h, q, hctx);
  if (!shown.length) list.createDiv({ cls: "ql-empty is-quiet", text: t("habit.noneActive") });
  if (q.status !== "active" && shown.length) card.createDiv({ cls: "ql-habit-note", text: t("habit.questAway") });
  if (hidden.length) {
    const key = `habits-hidden:${q.path}`;
    const open = state.expanded.has(key);
    const toggle = () => {
      if (open) state.expanded.delete(key);
      else state.expanded.add(key);
      ctx.rerender();
    };
    const h = card.createEl("button", { cls: "ql-linkbtn ql-small ql-habits-more", attr: { "aria-expanded": String(open) } });
    h.setText(open ? t("habit.hideOthers") : t("habit.showOthers", { n: hidden.length }));
    h.onclick = toggle;
    keyToggle(h, toggle);
    if (open) {
      const more = card.createDiv({ cls: "ql-list ql-habits-hidden" });
      for (const x of hidden) habitRow(more, ctx, x, q, hctx);
    }
  }
}

/**
 * The habits of a quest on its Home card: due and open ones as rows, those done today as a short line.
 * Returns nothing to show when no habit asks for anything today.
 */
export function renderHabitsCompact(parent: HTMLElement, ctx: Ctx, q: Quest, facts: hb.HabitFacts): void {
  if (!habitsOn(ctx) || !q.habits.length) return;
  const hctx = ctx.store.habitContext(q, facts, ctx.today);
  const items = q.habits.filter(hb.isLive).map((habit) => ({ habit, today: hb.habitToday(habit, hctx) }));
  const open = items.filter((x) => x.today.state === "due" || x.today.state === "open");
  const done = items.filter((x) => x.today.state === "done");
  if (!open.length && !done.length) return;
  const box = parent.createDiv({ cls: "ql-hcard-habits" });
  const list = box.createDiv({ cls: "ql-list" });
  for (const x of open) habitRow(list, ctx, x.habit, q, hctx, { compact: true });
  if (done.length) {
    const line = box.createDiv({ cls: "ql-habit-done-line" });
    for (const x of done) pill(line, x.habit.name, { icon: "check", cls: "is-muted ql-habit-done-pill", title: progressText(x.today) });
  }
}

/** Create or edit a habit. A change of its rhythm counts from today; earlier days keep the old one. */
export class HabitModal extends Modal {
  constructor(private plugin: QuestlogPlugin, private quest: Quest, private habit?: hb.Habit) {
    super(plugin.app);
  }
  onOpen(): void {
    const h = this.habit;
    this.setTitle(h ? t("habit.edit") : t("habit.new"));
    this.modalEl.addClass("ql-modal");
    const today = isoDay(new Date());
    const v: hb.HabitDraft = {
      name: h?.name ?? "",
      description: h?.description ?? "",
      start: h?.start ?? today,
      frequency: h?.frequency ?? "daily",
      weekdays: [...(h?.weekdays ?? [])],
      targetDays: h?.targetDays || 3,
      tracking: h?.tracking ?? "binary",
      targetMinutes: h?.targetMinutes || 15,
    };
    let busy = false;
    const submit = act(async () => {
      if (busy) return;
      v.name = hb.cleanHabitName(v.name);
      if (!v.name) return void new Notice(t("habit.errName"));
      if (v.frequency === "weekdays" && !v.weekdays.length) return void new Notice(t("habit.errWeekdays"));
      if (!hb.configValid(v)) return void new Notice(t("habit.errConfig"));
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v.start)) v.start = h?.start ?? today;
      busy = true;
      try {
        if (h) await this.plugin.store.editHabit(this.quest, h.id, v);
        else await this.plugin.store.createHabit(this.quest, v);
        this.close();
      } finally {
        busy = false;
      }
    });
    const enter = (el: HTMLInputElement) => {
      el.onkeydown = (e) => {
        if (e.key === "Enter" && !e.isComposing) {
          e.preventDefault();
          submit();
        }
      };
    };

    new Setting(this.contentEl).setName(t("habit.name")).addText((x) => {
      x.setPlaceholder(t("habit.namePh")).setValue(v.name).onChange((s) => (v.name = s));
      x.inputEl.addClass("ql-wide");
      enter(x.inputEl);
      x.inputEl.win.setTimeout(() => (h ? x.inputEl.select() : x.inputEl.focus()), 0);
    });

    const rhythm = this.contentEl.createDiv();
    const paint = () => {
      rhythm.empty();
      new Setting(rhythm).setName(t("habit.frequency")).addDropdown((d) => {
        d.addOption("daily", t("habit.daily"));
        d.addOption("weekdays", t("habit.onWeekdays"));
        d.addOption("weekly", t("habit.flexible"));
        d.setValue(v.frequency).onChange((s) => {
          v.frequency = s as hb.HabitFrequency;
          paint();
        });
      });
      if (v.frequency === "weekdays") {
        const s = new Setting(rhythm).setName(t("habit.weekdays"));
        const group = s.controlEl.createDiv({ cls: "ql-weekday-picks", attr: { role: "group", "aria-label": t("habit.weekdays") } });
        for (let d = 0; d < 7; d++) {
          const on = v.weekdays.includes(d);
          const b = group.createEl("button", {
            cls: "ql-weekday-pick" + (on ? " is-active" : ""),
            text: t(`wd.short.${(d + 1) % 7}` as "wd.short.0"),
            attr: { "aria-pressed": String(on), "aria-label": t(`wd.long.${(d + 1) % 7}` as "wd.long.0") },
          });
          b.onclick = () => {
            v.weekdays = on ? v.weekdays.filter((x) => x !== d) : [...v.weekdays, d].sort((a, b) => a - b);
            paint();
            rhythm.querySelector<HTMLElement>(`.ql-weekday-pick:nth-child(${d + 1})`)?.focus();
          };
        }
      }
      if (v.frequency === "weekly") {
        new Setting(rhythm)
          .setName(t("habit.targetDays"))
          .setDesc(t("habit.targetDaysDesc"))
          .addSlider((x) => x.setLimits(1, 7, 1).setValue(v.targetDays).onChange((n) => (v.targetDays = n)));
      }
      new Setting(rhythm).setName(t("habit.tracking")).setDesc(t("habit.trackingDesc")).addDropdown((d) => {
        d.addOption("binary", t("habit.binary"));
        d.addOption("duration", t("habit.duration"));
        d.setValue(v.tracking).onChange((s) => {
          v.tracking = s as hb.HabitTracking;
          paint();
        });
      });
      if (v.tracking === "duration") {
        new Setting(rhythm).setName(t("habit.targetMinutes")).addText((x) => {
          x.inputEl.type = "number";
          x.inputEl.min = "1";
          x.inputEl.max = "1440";
          x.setValue(String(v.targetMinutes)).onChange((s) => (v.targetMinutes = Math.round(Number(s) || 0)));
          enter(x.inputEl);
        });
      }
    };
    paint();
    if (h && h.start && h.start < today) rhythm.createDiv({ cls: "setting-item-description ql-habit-note", text: t("habit.changeNote") });

    new Setting(this.contentEl).setName(t("habit.description")).addTextArea((x) => {
      x.setPlaceholder(t("habit.descriptionPh")).setValue(v.description).onChange((s) => (v.description = s));
      x.inputEl.rows = 2;
      x.inputEl.addClass("ql-wide");
    });
    if (!h || (h.start ?? today) >= today) {
      new Setting(this.contentEl).setName(t("habit.start")).addText((x) => {
        x.inputEl.type = "date";
        x.setValue(v.start).onChange((s) => (v.start = s));
      });
    }
    new Setting(this.contentEl)
      .addButton((b) => b.setButtonText(t("common.cancel")).onClick(() => this.close()))
      .addButton((b) => b.setButtonText(h ? t("common.save") : t("habit.create")).setCta().onClick(submit));
  }
  onClose(): void {
    this.contentEl.empty();
  }
}

/** Change one past day (or today) of a habit: done, skipped or no mark. Days still to come cannot be set. */
export class HabitDayModal extends Modal {
  constructor(private plugin: QuestlogPlugin, private habit: hb.Habit, private quest: Quest, private day?: string) {
    super(plugin.app);
  }
  onOpen(): void {
    this.setTitle(t("habit.editDay"));
    this.modalEl.addClass("ql-modal");
    const store = this.plugin.store;
    const today = isoDay(new Date());
    let day = this.day && this.day <= today ? this.day : today;
    let mark: hb.HabitMark | null = null;
    const info = this.contentEl.createDiv({ cls: "ql-habit-dayinfo" });
    let choices!: HTMLElement;
    const read = () => {
      const facts = store.habitFacts();
      mark = hb.markOn(this.habit, day, facts);
      const min = hb.minutesOn(this.habit, day, facts);
      const status = hb.dayStatus(this.habit, day, store.habitContext(this.quest, facts, today));
      info.setText(`${fmtDate(parseDay(day), { weekday: "long", day: "numeric", month: "long" })} · ${t(`habit.day.${status}` as "habit.day.done")}${min ? ` · ${fmtDuration(min)}` : ""}`);
      paintChoices();
    };
    new Setting(this.contentEl).setName(t("session.day")).addText((x) => {
      x.inputEl.type = "date";
      x.inputEl.max = today;
      x.setValue(day).onChange((s) => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return;
        day = s;
        read();
      });
    });
    const s = new Setting(this.contentEl).setName(t("habit.dayMark"));
    choices = s.controlEl.createDiv({ cls: "ql-seg", attr: { role: "radiogroup", "aria-label": t("habit.dayMark") } });
    radioKeys(choices);
    const paintChoices = () => {
      choices.empty();
      const opts: [hb.HabitMark | null, string][] = [["completed", t("habit.mark.completed")], ["skipped", t("habit.mark.skipped")], [null, t("habit.mark.none")]];
      for (const [m, label] of opts) {
        const on = m === mark;
        const b = choices.createEl("button", { cls: "ql-seg-btn" + (on ? " is-active" : ""), text: label, attr: { role: "radio", "aria-checked": String(on), tabindex: on ? "0" : "-1" } });
        b.onclick = () => {
          mark = m;
          paintChoices();
          choices.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
        };
      }
    };
    read();
    new Setting(this.contentEl)
      .addButton((b) => b.setButtonText(t("common.cancel")).onClick(() => this.close()))
      .addButton((b) =>
        b.setButtonText(t("common.save")).setCta().onClick(
          act(async () => {
            if (day > today) return void new Notice(t("habit.future"));
            await store.markHabit(this.habit, day, mark);
            this.close();
          }),
        ),
      );
  }
  onClose(): void {
    this.contentEl.empty();
  }
}

const DAY_ICON: Record<hb.DayStatus, string> = {
  done: "check-circle-2",
  skipped: "skip-forward",
  missed: "circle",
  due: "circle-dot",
  open: "circle-dot",
  rest: "minus",
  off: "pause-circle",
  future: "circle-dashed",
};

/** The fixed-day habits (daily, weekdays) asked for on `day`: actionable rows today, a quiet line on other days. */
export function renderPlanDayHabits(col: HTMLElement, ctx: Ctx, day: string, facts: hb.HabitFacts): void {
  if (!habitsOn(ctx)) return;
  const { store, plugin, today } = ctx;
  const items = store.habits().filter(({ habit, quest }) => {
    if (!habit.valid) return false;
    const c = hb.configOn(habit, day);
    return c.frequency !== "weekly" && hb.scheduledOn(c, day) && hb.activeOn(habit, day, hb.questOff(quest, today), today);
  });
  if (!items.length) return;
  const box = col.createDiv({ cls: "ql-plan-habits" });
  for (const { habit, quest } of items) {
    const hctx = store.habitContext(quest, facts, today);
    if (day === today) {
      habitRow(box, ctx, habit, quest, hctx, { compact: true });
      continue;
    }
    const status = hb.dayStatus(habit, day, hctx);
    const line = box.createEl("button", { cls: `ql-plan-habit is-${status}` });
    line.style.setProperty("--ql-color", quest.color);
    setIcon(line.createSpan({ cls: "ql-plan-habit-icon" }), DAY_ICON[status]);
    line.createSpan({ cls: "ql-plan-habit-name", text: habit.name });
    const min = hb.minutesOn(habit, day, facts);
    if (min) line.createSpan({ cls: "ql-plan-habit-min ql-mono", text: fmtDuration(min) });
    const label = `${habit.name}: ${t(`habit.day.${status}` as "habit.day.done")}`;
    line.setAttr("aria-label", label);
    setTooltip(line, label);
    if (day < today) line.onclick = () => new HabitDayModal(plugin, habit, quest, day).open();
    else line.disabled = true;
  }
}

/** Flexible habits as goals of the week: "Reading 2/4" with a bar. Absent when no such habit runs that week. */
export function renderWeekGoals(el: HTMLElement, ctx: Ctx, monday: string, facts: hb.HabitFacts): void {
  if (!habitsOn(ctx)) return;
  const { store, today } = ctx;
  const goals = store
    .habits()
    .filter(({ habit }) => habit.valid)
    .map((x) => ({ ...x, tally: hb.weekTally(x.habit, monday, store.habitContext(x.quest, facts, today)) }))
    .filter((x) => x.tally.goal > 0 && hb.configOn(x.habit, hb.lastDayOf(monday)).frequency === "weekly");
  if (!goals.length) return;
  const strip = el.createDiv({ cls: "ql-week-goals", attr: { role: "group", "aria-label": t("habit.weekPlan") } });
  strip.createSpan({ cls: "ql-week-goals-label", text: t("habit.weekPlan") });
  for (const g of goals) {
    const chip = strip.createDiv({ cls: "ql-week-goal" + (g.tally.done >= g.tally.goal ? " is-met" : "") });
    chip.style.setProperty("--ql-color", g.quest.color);
    const top = chip.createDiv({ cls: "ql-week-goal-top" });
    top.createSpan({ cls: "ql-week-goal-name", text: g.habit.name });
    top.createSpan({ cls: "ql-mono", text: t("habit.days", { done: g.tally.done, goal: g.tally.goal }) });
    bar(chip, g.tally.done, g.tally.goal, g.quest.color);
    setTooltip(chip, `${g.quest.name} · ${t("habit.weekGoal", { done: g.tally.done, goal: g.tally.goal })}`);
  }
}

const TREND_ICON: Record<hb.Trend, string> = { up: "trending-up", down: "trending-down", flat: "minus" };

/**
 * "Habit consistency" for a review span: one row per habit that asked for something, grouped by quest, with its
 * rhythm, done of expected, rate, time, trend and a strip of the last 4 or 8 weeks. Kept apart from task numbers.
 * Absent while the module is off or no quest has habits; a quiet line when none asked for anything in the span.
 */
export function renderHabitReview(parent: HTMLElement, ctx: Ctx, span: hb.Span, before: hb.Span): void {
  if (!habitsOn(ctx)) return;
  const { store, state, today } = ctx;
  const all = store.habits();
  if (!all.length) return;
  const facts = store.habitFacts();
  const eight = state.expanded.has("habit-review-8");
  const rows = hb.reviewRows(
    all.map(({ habit, quest }) => ({ habit, ctx: store.habitContext(quest, facts, today) })),
    span,
    before,
    eight ? 8 : 4,
  );
  const questOf = new Map(all.map((x) => [x.habit.id, x.quest]));

  const card = parent.createDiv({ cls: "ql-card ql-section ql-habit-review" });
  const total = rows.reduce((a, r) => ({ expected: a.expected + r.tally.expected, fulfilled: a.fulfilled + r.tally.fulfilled }), { expected: 0, fulfilled: 0 });
  const overall = hb.rate(total);
  const head = sectionHead(card, t("review.habits"), "repeat", overall === null ? undefined : t("habit.rate", { n: Math.round(overall) }));
  if (!rows.length) {
    empty(card, t("habit.reviewEmpty"), null);
    return;
  }
  segmented<"4" | "8">(
    head,
    [
      { id: "4", label: t("habit.weeks4") },
      { id: "8", label: t("habit.weeks8") },
    ],
    eight ? "8" : "4",
    (v) => {
      if (v === "8") state.expanded.add("habit-review-8");
      else state.expanded.delete("habit-review-8");
      ctx.rerender();
    },
  ).addClass("ql-habit-review-weeks");
  card.createDiv({ cls: "ql-small ql-muted ql-habit-review-sub", text: t("review.habitsSub") });

  const groups = new Map<string, { quest: Quest; rows: hb.ReviewRow[] }>();
  for (const r of rows) {
    const q = questOf.get(r.habit.id)!;
    const g = groups.get(q.path) ?? { quest: q, rows: [] };
    g.rows.push(r);
    groups.set(q.path, g);
  }
  for (const { quest, rows: list } of groups.values()) {
    const group = card.createDiv({ cls: "ql-habit-review-group" });
    group.style.setProperty("--ql-color", quest.color);
    const gh = group.createDiv({ cls: "ql-habit-review-quest" });
    questIcon(gh, quest);
    gh.createSpan({ text: questName(quest) });
    for (const r of list) reviewRow(group, r, span);
  }
}

function reviewRow(parent: HTMLElement, r: hb.ReviewRow, span: hb.Span): void {
  const c = hb.configOn(r.habit, span.to);
  const row = parent.createDiv({ cls: "ql-habit-review-row" + (r.habit.status !== "active" ? " is-quiet" : "") });
  const name = row.createDiv({ cls: "ql-habit-review-name" });
  name.createSpan({ cls: "ql-habit-review-title", text: r.habit.name });
  const target = [frequencyText(c)];
  if (c.tracking === "duration") target.push(t("habit.minTarget", { n: c.targetMinutes }));
  name.createSpan({ cls: "ql-small ql-muted", text: target.join(" · ") });

  const nums = row.createDiv({ cls: "ql-habit-review-nums" });
  const done = nums.createSpan({ cls: "ql-mono ql-small", text: t("habit.ofExpected", { done: r.tally.fulfilled, expected: r.tally.expected }) });
  done.setAttr("aria-label", `${t("habit.col.actual")}: ${t("habit.ofExpected", { done: r.tally.fulfilled, expected: r.tally.expected })}`);
  nums.createSpan({
    cls: "ql-mono ql-habit-review-rate",
    text: r.rate === null ? t("habit.noRate") : t("habit.rate", { n: Math.round(r.rate) }),
    attr: { "aria-label": r.rate === null ? t("habit.nothingExpected") : `${t("habit.col.rate")}: ${t("habit.rate", { n: Math.round(r.rate) })}` },
  });
  if (r.tally.minutes) nums.createSpan({ cls: "ql-mono ql-small ql-muted", text: fmtDuration(r.tally.minutes), attr: { "aria-label": `${t("habit.col.time")}: ${fmtDuration(r.tally.minutes)}` } });
  if (r.trend) {
    const tr = nums.createSpan({ cls: `ql-habit-trend is-${r.trend}` });
    setIcon(tr, TREND_ICON[r.trend]);
    const label = t(`habit.trend.${r.trend}` as "habit.trend.up");
    tr.setAttr("aria-label", label);
    setTooltip(tr, label);
  }

  const strip = row.createDiv({ cls: "ql-habit-weeks", attr: { role: "img" } });
  const labels: string[] = [];
  for (const w of r.weeks) {
    const n = isoWeek(w.monday).replace(/^\d{4}-W0?/, "");
    const cell = strip.createSpan({ cls: "ql-habit-week" + (w.rate === null ? " is-none" : "") });
    if (w.rate !== null) cell.style.setProperty("--ql-fill", `${Math.round(w.rate)}%`);
    if (w.monday <= span.to && hb.lastDayOf(w.monday) >= span.from) cell.addClass("is-span");
    const text = w.rate === null ? t("habit.weekNone", { w: n }) : t("habit.weekCell", { w: n, done: w.tally.fulfilled, expected: w.tally.expected });
    setTooltip(cell, text);
    labels.push(text);
  }
  strip.setAttr("aria-label", `${t("habit.col.weeks")}: ${labels.join(", ")}`);
}
