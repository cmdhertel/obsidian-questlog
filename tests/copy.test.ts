import { afterEach, describe, expect, it, vi } from "vitest";
import en from "../src/i18n/en";
import de from "../src/i18n/de";
import { clockText } from "../src/data/dates";

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("copy", () => {
  it("has no exclamation marks: Questlog never cheers or shouts", () => {
    for (const [lang, dict] of [["en", en], ["de", de]] as const) {
      const loud = Object.entries(dict).filter(([, v]) => v.includes("!"));
      expect(loud, lang).toEqual([]);
    }
  });

  it("uses the same placeholders in en and de", () => {
    const off = Object.keys(en).filter((k) => {
      const key = k as keyof typeof en;
      return placeholders(en[key]).join() !== placeholders(de[key]).join();
    });
    expect(off).toEqual([]);
  });

  it("has no empty or padded strings", () => {
    for (const dict of [en, de]) {
      const bad = Object.entries(dict).filter(([, v]) => !v.trim() || v !== v.trim());
      expect(bad).toEqual([]);
    }
  });
});

describe("clockText", () => {
  afterEach(() => vi.useRealTimers());

  it("counts up without a time box and down with one", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 28, 9, 0, 0));
    const start = Date.now() - 90_000;
    expect(clockText(start, 0)).toBe("01:30");
    expect(clockText(start, 25)).toBe("23:30");
  });

  it("shows the overrun with a plus once the box is used up", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 28, 9, 0, 0));
    expect(clockText(Date.now() - 26 * 60_000, 25)).toBe("+01:00");
  });

  it("is never blank at the start", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 28, 9, 0, 0));
    expect(clockText(Date.now(), 25)).toBe("25:00");
    expect(clockText(Date.now(), 0)).toBe("00:00");
  });
});
