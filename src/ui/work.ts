// Work mode in the UI: Home's area switch, the ⚡ unplanned-work dialog, the standup and weekly status texts,
// the day-off menu and the week targets of both areas.
import { Menu, Modal, Notice, Setting } from "obsidian";
import { addDays, fmtDuration, isoDay, isoWeek, parseDay, weekDays } from "../data/dates";
import type { Quest, Session, Task } from "../data/model";
import type { QuestStore } from "../data/store";
import {
  DAY_OFF_KINDS,
  isUnplanned,
  previousWorkday,
  standupText,
  stripUnplanned,
  weeklyStatusText,
  type HomeArea,
  type StandupItem,
} from "../data/work";
import type QuestlogPlugin from "../main";
import { fmtDate, t, type Key } from "../i18n";
import type { Ctx } from "./ctx";
import { act, segmented } from "./components";
import { TextModal } from "./modals";

/** The Home mode while work mode is on; "all" otherwise. */
export function homeArea(plugin: QuestlogPlugin): HomeArea {
  return plugin.store.workOn() ? plugin.settings.homeArea : "all";
}

/** Work · Life · All, remembered in the settings. */
export function areaSwitch(parent: HTMLElement, ctx: Ctx): HTMLElement {
  const { plugin } = ctx;
  const seg = segmented<HomeArea>(
    parent,
    [
      { id: "work", label: t("area.work") },
      { id: "life", label: t("area.life") },
      { id: "all", label: t("area.all") },
    ],
    homeArea(plugin),
    (v) => {
      plugin.settings.homeArea = v;
      void plugin.saveSettings();
      plugin.refreshViews();
    },
  );
  seg.addClass("ql-area-switch");
  seg.setAttr("aria-label", t("area.switch"));
  return seg;
}

/** Closing a workday in work mode is the shutdown: work only, then Home turns to life. */
export function isShutdown(store: QuestStore, day: string): boolean {
  return store.isWorkday(day);
}

/** Work minutes of a week asked for by the workdays (0 with work mode off). */
export function workWeekTarget(store: QuestStore, days: string[]): number {
  return days.reduce((a, d) => a + store.dayTarget(d), 0);
}

/** Hours planned for life quests in a week: each quest's week target (plan_hours, else weekly_hours). */
export function lifeWeekTarget(store: QuestStore, week: string): number {
  return store.activeIn("life").reduce((a, q) => a + store.weekTarget(q, week), 0);
}

/** Active work quests, the week's focus first. */
export function workQuestsOrdered(store: QuestStore, day: string): Quest[] {
  const focus = store.weekFocus(isoWeek(day));
  const list = store.activeIn("work");
  return [...list.filter((q) => focus.includes(q.name)), ...list.filter((q) => !focus.includes(q.name))];
}

/** Active life quests, those set aside for the day first. */
export function lifeQuestsOrdered(store: QuestStore, day: string): Quest[] {
  const slots = store.lifeSlotsOn(day);
  const list = store.activeIn("life");
  return [...list.filter((q) => slots.includes(q.name)), ...list.filter((q) => !slots.includes(q.name))];
}

// ---------------------------------------------------------------- ⚡ unplanned work

/** Quests unplanned work can go to: the work quests, else every active quest. */
function unplannedQuests(store: QuestStore): Quest[] {
  const work = store.activeIn("work");
  return work.length ? work : store.activeQuests();
}

/** "Something came up": a short text and a quest, then the timer runs on it right away. */
export class UnplannedModal extends Modal {
  constructor(private plugin: QuestlogPlugin) {
    super(plugin.app);
  }
  onOpen(): void {
    const { store, settings } = this.plugin;
    this.modalEl.addClass("ql-modal");
    this.setTitle(t("unplanned.title"));
    this.contentEl.createDiv({ cls: "ql-muted ql-small ql-modal-intro", text: t("unplanned.intro") });
    const quests = unplannedQuests(store);
    if (!quests.length) {
      this.contentEl.createDiv({ text: t("unplanned.noQuest") });
      return;
    }
    const last = settings.lastWork?.quest;
    const v = { text: "", quest: quests.some((q) => q.name === last) ? last! : quests[0]!.name };
    const start = act(async () => {
      if (!v.text.trim()) {
        new Notice(t("unplanned.empty"));
        return;
      }
      this.close();
      await this.plugin.timer.startUnplanned(v.quest, v.text);
    });
    new Setting(this.contentEl).setName(t("unplanned.what")).addText((x) => {
      x.setPlaceholder(t("unplanned.placeholder")).onChange((s) => (v.text = s));
      x.inputEl.addClass("ql-wide");
      x.inputEl.win.setTimeout(() => x.inputEl.focus(), 0);
      x.inputEl.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.isComposing) {
          e.preventDefault();
          start();
        }
      });
    });
    if (quests.length > 1) {
      new Setting(this.contentEl).setName(t("session.quest")).addDropdown((d) => {
        for (const q of quests) d.addOption(q.name, q.name);
        d.setValue(v.quest).onChange((s) => (v.quest = s));
      });
    }
    new Setting(this.contentEl)
      .addButton((b) => b.setButtonText(t("common.cancel")).onClick(() => this.close()))
      .addButton((b) => b.setButtonText(t("unplanned.start")).setCta().onClick(start));
  }
  onClose(): void {
    this.contentEl.empty();
  }
}

/** Unplanned sessions of some days. */
export function unplannedSessions(store: QuestStore, days: string[]): Session[] {
  return store.sessions(days).filter((s) => isUnplanned(s.taskText));
}

// ---------------------------------------------------------------- standup and status

async function copy(text: string, done: string): Promise<void> {
  try {
    await activeWindow.navigator.clipboard.writeText(text);
    new Notice(done);
  } catch (e) {
    // Some platforms refuse the clipboard; the text is logged so it is not lost.
    console.error("Questlog: clipboard", e, text);
    new Notice(t("standup.failed"));
  }
}

/** Yesterday / Today / Blocker from the last workday with work, today's plan and the blocker line. */
export function buildStandup(store: QuestStore, today: string): string {
  const isWorkTask = (x: Task) => !!store.questOf(x) && store.isWorkQuest(store.questOf(x)!);
  const hasWork = (d: string) => store.workSessions([d]).length > 0 || store.doneOn(d).some(isWorkTask);
  const prev = previousWorkday(today, hasWork);
  const yesterday: StandupItem[] = [];
  if (prev) {
    const sessions = store.workSessions([prev]);
    const minutesOf = (x: Task) => sessions.filter((s) => s.taskId && s.taskId === x.id).reduce((a, s) => a + (s.end - s.start), 0);
    const done = store.doneOn(prev).filter(isWorkTask);
    for (const x of done) yesterday.push({ text: x.text, done: true, minutes: minutesOf(x) });
    // Tasks worked on and still open.
    const seen = new Set(done.map((x) => x.id));
    const open = new Map<string, number>();
    for (const s of sessions) {
      if (!s.taskId || seen.has(s.taskId) || isUnplanned(s.taskText)) continue;
      open.set(s.taskId, (open.get(s.taskId) ?? 0) + (s.end - s.start));
    }
    for (const [id, min] of open) {
      const x = store.task(id);
      if (x) yesterday.push({ text: x.text, minutes: min });
    }
    const fires = new Map<string, number>();
    for (const s of sessions) if (isUnplanned(s.taskText)) fires.set(stripUnplanned(s.taskText) || "⚡", (fires.get(stripUnplanned(s.taskText) || "⚡") ?? 0) + (s.end - s.start));
    for (const [text, min] of fires) yesterday.push({ text: `⚡ ${text}`, minutes: min });
  }
  const todayItems: StandupItem[] = store.dayTasks(today, today).filter(isWorkTask).map((x) => ({ text: x.text }));
  const blocker = store.days.get(today)?.blocker || (prev ? store.days.get(prev)?.blocker : "") || "";
  const prevLabel = !prev || prev === addDays(today, -1) ? t("standup.yesterday") : fmtDate(parseDay(prev), { weekday: "long" });
  return standupText({
    yesterday,
    today: todayItems,
    blocker,
    labels: { yesterday: prevLabel, today: t("standup.today"), blocker: t("standup.blocker"), none: t("standup.none") },
    fmt: fmtDuration,
  });
}

export function copyStandup(plugin: QuestlogPlugin): Promise<void> {
  return copy(buildStandup(plugin.store, isoDay(new Date())), t("standup.copied"));
}

/** The week's work by project. */
export function buildWeeklyStatus(store: QuestStore, day: string): string {
  const days = weekDays(day);
  const sessions = store.workSessions(days);
  const quests = store.quests.filter((q) => store.isWorkQuest(q) && (q.status === "active" || sessions.some((s) => s.quest === q.name)));
  const done = days.flatMap((d) => store.doneOn(d));
  return weeklyStatusText({
    title: t("status.title", { week: isoWeek(days[0]!).replace(/^\d{4}-W0?/, "") }),
    quests: quests.map((q) => ({
      name: q.name,
      minutes: sessions.filter((s) => s.quest === q.name).reduce((a, s) => a + (s.end - s.start), 0),
      done: done.filter((x) => x.questPath === q.path).map((x) => x.text),
    })),
    unplannedMin: sessions.filter((s) => isUnplanned(s.taskText)).reduce((a, s) => a + (s.end - s.start), 0),
    totalMin: sessions.reduce((a, s) => a + (s.end - s.start), 0),
    labels: { unplanned: t("status.unplanned"), nothing: t("status.nothing") },
    fmt: fmtDuration,
  });
}

export function copyWeeklyStatus(plugin: QuestlogPlugin, day = isoDay(new Date())): Promise<void> {
  return copy(buildWeeklyStatus(plugin.store, day), t("status.copied"));
}

// ---------------------------------------------------------------- days off

/** Menu for a day: mark it off (vacation, sick, holiday, comp), give it other hours, or make it ordinary again. */
export function dayOffMenu(ctx: Ctx, day: string): Menu {
  const { store, plugin } = ctx;
  const cur = store.days.get(day);
  const m = new Menu();
  m.addItem((i) => i.setTitle(t("dayoff.title")).setIsLabel(true));
  for (const k of DAY_OFF_KINDS) {
    m.addItem((i) =>
      i
        .setTitle(t(`dayoff.${k}` as Key))
        .setChecked(cur?.dayOff === k)
        .onClick(act(() => store.setDayOff(day, cur?.dayOff === k ? null : k))),
    );
  }
  m.addSeparator();
  m.addItem((i) =>
    i
      .setTitle(t("dayoff.hours"))
      .setIcon("clock")
      .onClick(() =>
        new TextModal(plugin.app, t("dayoff.hours"), cur?.workHours !== null && cur?.workHours !== undefined ? String(cur.workHours) : "", (v) => {
          const n = Number(v.replace(",", "."));
          if (!v.trim()) act(() => store.setWorkHours(day, null))();
          else if (Number.isFinite(n) && n >= 0 && n <= 24) act(() => store.setWorkHours(day, n))();
          else new Notice(t("dayoff.hoursBad"));
        }).open(),
      ),
  );
  if (cur?.dayOff || (cur && cur.workHours !== null)) {
    m.addItem((i) =>
      i.setTitle(t("dayoff.clear")).setIcon("rotate-ccw").onClick(act(async () => {
        await store.setDayOff(day, null);
        await store.setWorkHours(day, null);
      })),
    );
  }
  return m;
}

/** Short label of a day's work status for headers: "Vacation", "4 h", or "" for an ordinary day. */
export function dayOffLabel(store: QuestStore, day: string): string {
  const d = store.days.get(day);
  if (!store.workOn() || !d) return "";
  if (d.dayOff) return t(`dayoff.${d.dayOff}` as Key);
  if (d.workHours !== null) return t("dayoff.hoursShort", { h: d.workHours });
  return "";
}
