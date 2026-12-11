// SPDX-License-Identifier: Apache-2.0
// editor/test/welcome.test.ts
//
// ThingStudio Web's welcome dialog (src/app/welcome.ts): when it shows on load, and how "Don't show this again"
// is kept. The dialog itself is checked in a browser (the demo build's Playwright check opens the page).

import { describe, expect, it } from "vitest";
import { rememberWelcomeChoice, showWelcomeIfFirstVisit, WELCOME_DISMISSED_KEY, welcomeDismissed, type KeyValueStore } from "../src/app/welcome.js";

function memory(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
}

const broken: KeyValueStore = {
  getItem: () => {
    throw new Error("blocked");
  },
  setItem: () => {
    throw new Error("blocked");
  },
  removeItem: () => {
    throw new Error("blocked");
  },
};

describe("welcome dialog", () => {
  it("shows on a first visit, and not after Don't show this again", () => {
    const store = memory();
    let shown = 0;
    showWelcomeIfFirstVisit(() => shown++, store);
    expect(shown).toBe(1);
    rememberWelcomeChoice(store, true);
    expect(store.data.get(WELCOME_DISMISSED_KEY)).toBe("1");
    showWelcomeIfFirstVisit(() => shown++, store);
    expect(shown).toBe(1);
  });

  it("closing without the tick keeps it for next time, and unticking brings it back", () => {
    const store = memory();
    rememberWelcomeChoice(store, false);
    expect(welcomeDismissed(store)).toBe(false);
    rememberWelcomeChoice(store, true);
    rememberWelcomeChoice(store, false);
    expect(welcomeDismissed(store)).toBe(false);
    expect(store.data.has(WELCOME_DISMISSED_KEY)).toBe(false);
  });

  it("shows, and doesn't throw, when storage is missing or blocked", () => {
    expect(welcomeDismissed(null)).toBe(false);
    expect(welcomeDismissed(broken)).toBe(false);
    expect(() => rememberWelcomeChoice(broken, true)).not.toThrow();
    let shown = 0;
    showWelcomeIfFirstVisit(() => shown++, broken);
    expect(shown).toBe(1);
  });
});
