// The end-of-day screen, like the results screen after a level: rank, XP, numbers that count up,
// a bar per quest, trophies and the loot (tasks done). Opens after "Close the day", from a command and
// from Done today on Home. The copy stays calm; the cheering is visual and off under reduced motion.
import { Modal, setIcon } from "obsidian";
import { fmtDuration, parseDay } from "../data/dates";
import { daySummary, type DaySummary, type Trophy, type TrophyId } from "../data/daysummary";
import type { Quest, Task } from "../data/model";
import type QuestlogPlugin from "../main";
import { fmtDate, t, type Key } from "../i18n";
import { questIcon, questName } from "./components";
import type { Area } from "../data/work";

const TROPHY_ICON: Record<TrophyId, string> = {
  record: "trophy",
  marathon: "mountain",
  deep: "brain",
  sweep: "sparkles",
  oneThing: "crosshair",
  streak: "flame",
  early: "sunrise",
  explorer: "compass",
  habits: "repeat",
};

const LOOT_MAX = 8;

/** A life day counts against a quarter of a workday: an evening on your own quests can rank too. */
const LIFE_SCALE = 0.25;

/** The summary of `day` from the store; with an area (work mode), only that area's time and tasks. */
export function summaryOf(plugin: QuestlogPlugin, day: string, area?: Area): { summary: DaySummary; done: Task[] } {
  const { store } = plugin;
  const inArea = (quest: string) => !area || (store.areaOf(quest) === "work") === (area === "work");
  const done = store.doneOn(day).filter((x) => inArea(store.questOf(x)?.name ?? ""));
  const log = store.days.get(day);
  const one = log?.oneThing ? store.task(log.oneThing) : undefined;
  const scale = area === "work" ? (store.dayTarget(day) || 480) / 480 : area === "life" ? LIFE_SCALE : 1;
  const summary = daySummary({
    day,
    rankScale: scale,
    sessions: store.allSessions().filter((s) => inArea(s.quest)),
    doneQuests: done.map((x) => store.questOf(x)?.name ?? ""),
    planned: store.plannedOn(day).filter((x) => inArea(store.questOf(x)?.name ?? "")).map((x) => x.done),
    habitsDone: Object.entries(log?.habitLog ?? {}).filter(([id, m]) => m === "completed" && inArea(store.habit(id)?.quest.name ?? "")).length,
    oneThingDone: !!one && one.done && one.doneDate === day,
  });
  return { summary, done };
}

export class DaySummaryModal extends Modal {
  private frame = 0;
  private timers: number[] = [];

  constructor(private plugin: QuestlogPlugin, private day: string, private area?: Area) {
    super(plugin.app);
  }

  private get calm(): boolean {
    return this.modalEl.win.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  onOpen(): void {
    const { store } = this.plugin;
    const { summary: s, done } = summaryOf(this.plugin, this.day, this.area);
    const m = this.modalEl;
    m.addClass("ql-modal", "ql-victory", `is-rank-${(s.rank ?? "none").toLowerCase()}`);
    const c = this.contentEl;
    let seq = 0;
    const stagger = (el: HTMLElement) => el.style.setProperty("--i", String(seq++));

    // Banner
    const head = c.createDiv({ cls: "ql-vic-head" });
    stagger(head.createDiv({ cls: "ql-vic-kicker ql-vic-in", text: this.area ? t(this.area === "work" ? "day.kickerWork" : "day.kickerLife") : t("day.kicker") }));
    stagger(head.createDiv({ cls: "ql-vic-date ql-vic-in", text: fmtDate(parseDay(this.day), { weekday: "long", day: "numeric", month: "long" }) }));

    if (!s.rank) {
      const rest = c.createDiv({ cls: "ql-vic-rest ql-vic-in" });
      stagger(rest);
      setIcon(rest.createDiv({ cls: "ql-vic-rest-icon" }), "moon");
      rest.createDiv({ cls: "ql-vic-rank-title", text: t("day.rest") });
      rest.createDiv({ cls: "ql-vic-rest-text", text: t("day.restText") });
      this.actions(c);
      return;
    }

    // Rank and XP
    const rank = c.createDiv({ cls: "ql-vic-rank" });
    const badge = rank.createDiv({ cls: "ql-vic-badge", attr: { "aria-hidden": "true" } });
    badge.createDiv({ cls: "ql-vic-rays" });
    badge.createDiv({ cls: "ql-vic-letter", text: s.rank });
    rank.createDiv({ cls: "ql-vic-rank-title ql-vic-in", text: t(`day.rank.${s.rank}` as Key) }).style.setProperty("--i", "3");
    const xp = rank.createDiv({ cls: "ql-vic-xp ql-vic-in", attr: { "aria-label": `${s.xp} ${t("day.xp")}` } });
    xp.style.setProperty("--i", "4");
    xp.createSpan({ text: "+" });
    this.countUp(xp.createSpan({ cls: "ql-vic-xp-n" }), s.xp, (n) => String(n), 700, 1400);
    xp.createSpan({ cls: "ql-vic-xp-unit", text: ` ${t("day.xp")}` });
    seq = 5;

    // Stat tiles
    const stats = c.createDiv({ cls: "ql-vic-stats" });
    const tile = (icon: string, label: string, value: number, fmt: (n: number) => string) => {
      const el = stats.createDiv({ cls: "ql-vic-stat ql-vic-in" });
      stagger(el);
      setIcon(el.createDiv({ cls: "ql-vic-stat-icon" }), icon);
      this.countUp(el.createDiv({ cls: "ql-vic-stat-value ql-mono" }), value, fmt, 900 + seq * 90, 1000);
      el.createDiv({ cls: "ql-vic-stat-label", text: label });
    };
    tile("timer", t("day.focus"), s.minutes, fmtDuration);
    tile("check-circle-2", t("day.tasks"), s.tasks, String);
    if (s.habits) tile("repeat", t("day.habits"), s.habits, String);
    if (s.streak > 1) tile("flame", t("day.streak"), s.streak, String);

    // Quests
    const quests = s.quests.filter((q) => q.minutes > 0 || q.tasks > 0);
    if (quests.length) {
      const sec = this.section(c, t("day.quests"), stagger);
      const max = Math.max(1, ...quests.map((q) => q.minutes));
      for (const line of quests) {
        const q = store.quest(line.quest);
        const row = sec.createDiv({ cls: "ql-vic-quest ql-vic-in" });
        stagger(row);
        if (q) row.style.setProperty("--ql-color", q.color);
        const name = row.createDiv({ cls: "ql-vic-quest-name" });
        if (q) questIcon(name, q, "is-small");
        name.createSpan({ text: q ? questName(q) : line.quest });
        const meta = row.createDiv({ cls: "ql-vic-quest-meta ql-mono" });
        if (line.minutes) meta.createSpan({ text: fmtDuration(line.minutes) });
        if (line.tasks) {
          const tk = meta.createSpan({ cls: "ql-vic-quest-tasks" });
          setIcon(tk, "check");
          tk.createSpan({ text: String(line.tasks) });
        }
        const bar = row.createDiv({ cls: "ql-vic-bar" }).createDiv({ cls: "ql-vic-bar-fill" });
        bar.style.setProperty("--w", `${Math.max(line.minutes ? 4 : 0, (line.minutes / max) * 100)}%`);
      }
    }

    // Trophies
    if (s.trophies.length) {
      const sec = this.section(c, t("day.trophies"), stagger);
      const grid = sec.createDiv({ cls: "ql-vic-trophies" });
      for (const tr of s.trophies) this.trophy(grid, tr, stagger);
    }

    // Loot
    if (done.length) {
      const sec = this.section(c, t("day.loot"), stagger);
      const ul = sec.createEl("ul", { cls: "ql-vic-loot" });
      for (const x of done.slice(0, LOOT_MAX)) {
        const li = ul.createEl("li", { cls: "ql-vic-in" });
        stagger(li);
        const q = store.questOf(x);
        if (q) li.style.setProperty("--ql-color", q.color);
        setIcon(li.createSpan({ cls: "ql-vic-loot-check" }), "check");
        li.createSpan({ cls: "ql-vic-loot-text", text: x.text });
      }
      if (done.length > LOOT_MAX) ul.createEl("li", { cls: "ql-vic-loot-more ql-vic-in", text: t("day.more", { n: done.length - LOOT_MAX }) });
    }

    const line = store.days.get(this.day)?.closingLine.trim();
    if (line) stagger(c.createEl("blockquote", { cls: "ql-vic-line ql-vic-in", text: line }));

    this.actions(c);
    if (!this.calm) this.confetti(s, quests.map((l) => store.quest(l.quest)).filter((q): q is Quest => !!q));
  }

  onClose(): void {
    const win = this.modalEl.win;
    if (this.frame) win.cancelAnimationFrame(this.frame);
    for (const id of this.timers) win.clearTimeout(id);
    this.timers = [];
    this.contentEl.empty();
  }

  private section(parent: HTMLElement, title: string, stagger: (el: HTMLElement) => void): HTMLElement {
    const sec = parent.createDiv({ cls: "ql-vic-section" });
    const h = sec.createDiv({ cls: "ql-vic-section-title ql-vic-in", text: title });
    stagger(h);
    return sec;
  }

  private trophy(parent: HTMLElement, tr: Trophy, stagger: (el: HTMLElement) => void): void {
    const el = parent.createDiv({ cls: `ql-vic-trophy ql-vic-pop is-${tr.id}` });
    stagger(el);
    setIcon(el.createDiv({ cls: "ql-vic-trophy-icon" }), TROPHY_ICON[tr.id]);
    const text = el.createDiv({ cls: "ql-vic-trophy-text" });
    text.createDiv({ cls: "ql-vic-trophy-name", text: t(`trophy.${tr.id}` as Key) });
    text.createDiv({ cls: "ql-vic-trophy-desc", text: t(`trophy.${tr.id}Desc` as Key, { n: tr.n, time: fmtDuration(tr.n) }) });
  }

  private actions(parent: HTMLElement): void {
    const row = parent.createDiv({ cls: "ql-vic-actions" });
    const b = row.createEl("button", { cls: "mod-cta ql-vic-continue", text: t("day.continue") });
    b.onclick = () => this.close();
    this.timers.push(this.modalEl.win.setTimeout(() => b.focus(), 50));
  }

  /** Count from 0 to `to` after `delay` ms, easing out over `ms`. */
  private countUp(el: HTMLElement, to: number, fmt: (n: number) => string, delay: number, ms: number): void {
    if (this.calm || to <= 0) {
      el.setText(fmt(to));
      return;
    }
    const win = el.win;
    el.setText(fmt(0));
    this.timers.push(
      win.setTimeout(() => {
        const t0 = win.performance.now();
        const step = (now: number) => {
          const p = Math.min(1, (now - t0) / ms);
          const eased = 1 - Math.pow(1 - p, 3);
          el.setText(fmt(Math.round(to * eased)));
          if (p < 1) win.requestAnimationFrame(step);
          else el.addClass("is-landed");
        };
        win.requestAnimationFrame(step);
      }, delay),
    );
  }

  /** A burst of confetti in the quest colours; a second one for an S rank or a record. */
  private confetti(s: DaySummary, quests: Quest[]): void {
    const win = this.modalEl.win;
    const canvas = this.modalEl.createEl("canvas", { cls: "ql-vic-confetti", attr: { "aria-hidden": "true" } });
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const css = win.getComputedStyle(this.modalEl);
    const pick = (v: string, fb: string) => css.getPropertyValue(v).trim() || fb;
    const colors = [
      ...quests.map((q) => q.color),
      pick("--ql-rank", "#f5c542"),
      pick("--interactive-accent", "#7c5cff"),
      pick("--color-yellow", "#f5c542"),
      pick("--color-pink", "#ff6fae"),
      pick("--color-cyan", "#34d3e0"),
    ];
    const dpr = win.devicePixelRatio || 1;
    let w = 0;
    let h = 0;
    const size = () => {
      w = this.modalEl.clientWidth;
      h = this.modalEl.clientHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    size();

    interface P { x: number; y: number; vx: number; vy: number; r: number; vr: number; s: number; c: string; round: boolean; life: number }
    const parts: P[] = [];
    const burst = (n: number, x: number, y: number, power: number) => {
      for (let k = 0; k < n; k++) {
        const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 0.9;
        const v = power * (0.45 + Math.random() * 0.75);
        parts.push({
          x,
          y,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v,
          r: Math.random() * Math.PI,
          vr: (Math.random() - 0.5) * 0.3,
          s: 5 + Math.random() * 6,
          c: colors[Math.floor(Math.random() * colors.length)]!,
          round: Math.random() < 0.3,
          life: 1,
        });
      }
    };
    // First burst lands with the rank badge.
    this.timers.push(win.setTimeout(() => burst(s.rank === "C" ? 60 : 120, w / 2, 150, 13), 450));
    if (s.rank === "S" || s.trophies.some((x) => x.id === "record")) {
      this.timers.push(
        win.setTimeout(() => {
          burst(70, w * 0.15, h * 0.35, 12);
          burst(70, w * 0.85, h * 0.35, 12);
        }, 1300),
      );
    }

    const started = win.performance.now();
    const tick = (now: number) => {
      if (w !== this.modalEl.clientWidth) size();
      ctx.clearRect(0, 0, w, h);
      for (const p of parts) {
        p.vy += 0.32;
        p.vx *= 0.985;
        p.vy *= 0.985;
        p.x += p.vx;
        p.y += p.vy;
        p.r += p.vr;
        if (p.vy > 0) p.life -= 0.006;
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.r);
        ctx.fillStyle = p.c;
        if (p.round) {
          ctx.beginPath();
          ctx.arc(0, 0, p.s / 2.4, 0, Math.PI * 2);
          ctx.fill();
        } else ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
        ctx.restore();
      }
      for (let k = parts.length - 1; k >= 0; k--) if (parts[k]!.life <= 0 || parts[k]!.y > h + 40) parts.splice(k, 1);
      if (parts.length || now - started < 2000) this.frame = win.requestAnimationFrame(tick);
      else canvas.remove();
    };
    this.frame = win.requestAnimationFrame(tick);
  }
}
