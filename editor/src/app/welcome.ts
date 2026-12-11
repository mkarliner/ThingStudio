// SPDX-License-Identifier: Apache-2.0
// editor/src/app/welcome.ts
//
// ThingStudio Web's welcome dialog (outstanding-items.md, "Welcome dialog in ThingStudio Web, first visit",
// Mike 2026-12-11). The landing page's "Run in your browser" lands a newcomer in the editor with no next step,
// so the first visit opens a dialog: got a board (Tools → Install firmware…, then Install runtime), no board yet
// (an example or a new flow, compiled), stuck (the user guide, Discussions). Wording Mike's, 2026-12-11. "Don't show
// this again" is kept in this browser's localStorage and nothing is sent; Esc or ✕ closes it for this visit only;
// Help → Welcome… shows it again. Demo only: demo.ts calls showWelcomeIfFirstVisit(). The installed App has its own
// first run.

/** The localStorage key. "1" means don't show the dialog on load. */
export const WELCOME_DISMISSED_KEY = "thingstudio.welcomeDismissed";

/** The part of Storage this needs, so tests can pass a plain object. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** True when the visitor asked not to see the dialog again. Storage can be missing or throw (a private window,
 * blocked cookies): then the dialog shows, and nothing breaks. */
export function welcomeDismissed(store: KeyValueStore | null | undefined): boolean {
  try {
    return store?.getItem(WELCOME_DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
}

/** Saves the tick box's state when the dialog closes: ticked keeps it closed on later visits, unticked (say, after
 * Help → Welcome…) lets it show again. A storage error is ignored: the dialog then shows next time. */
export function rememberWelcomeChoice(store: KeyValueStore | null | undefined, dontShowAgain: boolean): void {
  try {
    if (dontShowAgain) store?.setItem(WELCOME_DISMISSED_KEY, "1");
    else store?.removeItem(WELCOME_DISMISSED_KEY);
  } catch {
    // nothing to do: the choice just isn't kept
  }
}

function browserStore(): KeyValueStore | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** What the dialog's buttons do, from demo.ts. */
export interface WelcomeHooks {
  /** Opens the Examples menu. */
  openExamples(): void;
  /** Starts a new, empty flow (File → New flow). */
  newFlow(): void;
  /** Opens Set up a board (Tools → Install firmware…). */
  installFirmware(): void;
}

/** Wires the dialog (index.html's #welcomeDialog) and Help → Welcome… once. Returns the function that shows it. */
export function setupWelcome(hooks: WelcomeHooks, store: KeyValueStore | null = browserStore()): () => void {
  const dialog = document.getElementById("welcomeDialog") as HTMLDialogElement;
  const dontShow = document.getElementById("welcomeDontShow") as HTMLInputElement;
  const show = (): void => {
    dontShow.checked = welcomeDismissed(store);
    if (!dialog.open) dialog.showModal();
  };
  // Saved as soon as the box changes, not only on close: someone who ticks it and then reloads or leaves the page
  // never closes the dialog (the release check caught this, 2026-12-11).
  dontShow.addEventListener("change", () => rememberWelcomeChoice(store, dontShow.checked));
  dialog.addEventListener("close", () => rememberWelcomeChoice(store, dontShow.checked));
  document.getElementById("welcomeExamples")?.addEventListener("click", () => {
    dialog.close();
    hooks.openExamples();
  });
  document.getElementById("welcomeNewFlow")?.addEventListener("click", () => {
    dialog.close();
    hooks.newFlow();
  });
  document.getElementById("welcomeSetup")?.addEventListener("click", () => {
    dialog.close();
    hooks.installFirmware();
  });
  document.getElementById("btnWelcome")?.addEventListener("click", show);
  return show;
}

/** Shows the dialog unless the visitor ticked "Don't show this again" on an earlier visit. */
export function showWelcomeIfFirstVisit(show: () => void, store: KeyValueStore | null = browserStore()): void {
  if (!welcomeDismissed(store)) show();
}
