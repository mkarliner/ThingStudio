// SPDX-License-Identifier: Apache-2.0
// editor/src/install/main.ts
//
// Set up a board (setup.html, served at /setup; online build only): puts MicroPython, or ThingStudio's own image, on a board from
// the browser. ESP32 chips are written over Web Serial with esptool-js; UF2 boards (Pico, nRF52) get their file to
// drag onto the drive their bootloader shows. Plan: docs/working-notes/online-editor-webserial-briefing.md,
// sections C and D. Then Install runtime (runtime.ts) puts the ThingStudio runtime on any board running MicroPython.
//
// One deterministic path per kind of board, as the installed editor's dialog has (AGENTS.md, fault handling):
// connect -> the chip says what it is -> pick an image -> confirm the erase -> download and check it -> write ->
// reset. Each failure says which step, what came back, and what to do; nothing is retried on the user's behalf.

import { embeddedPsramMB } from "./psram.js";
import { ESPLoader, Transport, type IEspLoaderTerminal } from "esptool-js";
import { installRuntimeOn } from "./runtime.js";
import { catalogue, mirrored } from "virtual:firmware-catalogue";
import { BUILTIN_DEFINITION_FILES } from "../definitions/builtin.js";
import { buildDefinitionSet } from "../definitions/definitions.js";
import {
  buildsForFamily,
  connectFailureLine,
  isRomUsbBootloader,
  familyForChipName,
  hashMismatchLine,
  installBuilds,
  installFamilies,
  nextStepLine,
  pickerFailureLine,
  writeFailureLine,
  type InstallBuild,
} from "./catalogue.js";
import type { DocLink } from "../app/board-diagnosis.js";

/** esptool-js talks to the ROM at 115200, then switches up for the write. 460800 is what the installed editor's
 * esptool uses for the same chips (processor descriptors' flash recipes, 2026-10-25). */
const ROM_BAUD = 115200;
const FLASH_BAUD = 460800;

const definitions = buildDefinitionSet(BUILTIN_DEFINITION_FILES, []);
const families = installFamilies(definitions);
const builds = installBuilds(catalogue, families, new Set(mirrored));

const el = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const node = document.getElementById(id);
  if (!node) throw new Error(`setup.html has no #${id}`);
  return node as T;
};

const status = el("status");
const next = el("next");

function say(text: string, cls: "" | "ok" | "err" | "warn" = ""): void {
  // Also in DevTools' console, timestamped, so a report can show the whole sequence, not just the last line.
  if (text) console.info(`[install] ${new Date().toISOString().slice(11, 23)} ${text}`);
  status.textContent = text;
  status.className = cls;
}

function showNext(text: string): void {
  next.textContent = text;
  next.hidden = false;
}

/** A first-ten-minutes failure: the status line and the console get it, and a dismissable dialog says it where it
 * can't be missed (decisions/first-ten-minutes-boards.md, 2026-12-08). */
const failDialog = el<HTMLDialogElement>("failDialog");
el("failDialogClose").addEventListener("click", () => failDialog.close());

function fail(title: string, text: string, doc?: DocLink, raw?: string): void {
  say(`${title}. ${text}${raw ? ` (${raw})` : ""}${doc ? ` See “${doc.label}” in the docs.` : ""}`, "err");
  el("failDialogTitle").textContent = title;
  el("failDialogText").textContent = text;
  const docLine = el("failDialogDoc");
  docLine.hidden = !doc;
  if (doc) {
    const a = document.createElement("a");
    a.href = `https://docs.thingstudio.net/${doc.path}`;
    a.target = "_blank";
    a.rel = "noopener";
    a.textContent = doc.label;
    docLine.replaceChildren("Help: ", a);
  }
  if (nextDialog.open) nextDialog.close();
  if (!failDialog.open) failDialog.showModal();
}

/** A progress bar with its figure beside it: at 115200 a write moves slowly enough to look stalled (Mike,
 * 2026-12-08). */
function setProgress(bar: HTMLProgressElement, pct: HTMLElement, value: number): void {
  bar.value = value;
  pct.textContent = `${value}%`;
}

/** After an ESP image is written, the runtime is the step people miss: the next-step line sits at the foot of the
 * page (Mike, 2026-11-30). So say it in a dialog whose button starts Install runtime: its click is the user gesture
 * the port picker needs. Not for UF2 boards: the page can't see when the drag onto the drive finishes. */
const nextDialog = el<HTMLDialogElement>("nextDialog");
el("nextDialogLater").addEventListener("click", () => nextDialog.close());
el("nextDialogGo").addEventListener("click", () => {
  nextDialog.close();
  el("runtime").scrollIntoView({ behavior: "smooth", block: "center" });
  el<HTMLButtonElement>("btnRuntime").click();
});

const doneDialog = el<HTMLDialogElement>("doneDialog");
el("doneDialogLater").addEventListener("click", () => doneDialog.close());
el("doneDialogGo").addEventListener("click", () => {
  doneDialog.close();
  location.href = "/";
});

function offerRuntime(text: string): void {
  el("nextDialogText").textContent = text;
  if (!nextDialog.open) nextDialog.showModal();
}

/** The next step with a link in it. Same tab: the board is set up, so this page's job is done. */
function showNextLink(before: string, label: string, href: string, after: string): void {
  const a = document.createElement("a");
  a.href = href;
  a.textContent = label;
  next.replaceChildren(before, a, after);
  next.hidden = false;
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function optionLabel(build: InstallBuild, withFamily: boolean): string {
  const who = build.supplier === "thingstudio" ? "ThingStudio" : "MicroPython";
  const what = withFamily ? `${build.family.label}: ${build.label}` : build.label;
  return `${what} — ${who} ${build.version}${build.available ? "" : " (not on this site)"}`;
}

function fillSelect(select: HTMLSelectElement, list: readonly InstallBuild[], withFamily: boolean): void {
  select.replaceChildren(
    ...list.map((build) => {
      const opt = document.createElement("option");
      opt.value = build.id;
      opt.textContent = optionLabel(build, withFamily);
      opt.disabled = !build.available;
      return opt;
    }),
  );
  // The first build that can be written; if none can, still show the first, so the list says why rather than
  // showing nothing.
  const first = list.find((b) => b.available) ?? list[0];
  if (first) select.value = first.id;
}

function selected(select: HTMLSelectElement): InstallBuild | undefined {
  return builds.find((b) => b.id === select.value);
}

/** Downloads the build's image from this site and checks it against the catalogue's sha256 before anything uses it. */
async function fetchImage(build: InstallBuild): Promise<Uint8Array> {
  let res: Response;
  try {
    res = await fetch(build.path, { cache: "no-cache" });
  } catch (err) {
    throw new Error(`Couldn't download the image (${errorText(err)}). Check the connection and try again.`);
  }
  if (!res.ok) throw new Error(`The image for ${build.label} isn't on this site (HTTP ${res.status}). Please report it.`);
  const data = new Uint8Array(await res.arrayBuffer());
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  const hex = [...digest].map((b) => b.toString(16).padStart(2, "0")).join("");
  if (hex !== build.sha256) throw new Error(hashMismatchLine(build, hex));
  return data;
}

// --- Which kind of board -------------------------------------------------------------------------------------

const hasSerial = "serial" in navigator;
el("noSerial").hidden = hasSerial;
el<HTMLButtonElement>("kindEsp").disabled = !hasSerial;

function choose(kind: "esp" | "uf2"): void {
  el("esp").hidden = kind !== "esp";
  el("uf2").hidden = kind !== "uf2";
  el("kindEsp").classList.toggle("primary", kind === "esp");
  el("kindUf2").classList.toggle("primary", kind === "uf2");
  next.hidden = true;
  say("");
}
el("kindEsp").addEventListener("click", () => choose("esp"));
el("kindUf2").addEventListener("click", () => choose("uf2"));
// Anything else that runs MicroPython (STM32, SAMD, ...): this page can't write it, so say where to get MicroPython
// and to come back for the runtime, instead of leaving the user to find a line at the foot of the page (Mike,
// 2026-12-09). Install runtime below works on any MicroPython board.
const otherDialog = el<HTMLDialogElement>("otherDialog");
el("otherDialogClose").addEventListener("click", () => {
  otherDialog.close();
  el("runtime").scrollIntoView({ behavior: "smooth", block: "center" });
});
el("kindOther").addEventListener("click", () => otherDialog.showModal());

// --- ESP32: Web Serial and esptool-js -------------------------------------------------------------------------

interface Session {
  transport: Transport;
  loader: ESPLoader;
}
let session: Session | null = null;
let busy = false;

const espBuild = el<HTMLSelectElement>("espBuild");
const espConfirm = el<HTMLInputElement>("espConfirm");
const btnWrite = el<HTMLButtonElement>("btnWrite");
const btnConnect = el<HTMLButtonElement>("btnConnect");
const espProgress = el<HTMLProgressElement>("espProgress");
const espPct = el("espPct");

/** esptool-js writes its own log here. Kept for the console, so a bug report can carry it; the page shows one line. */
const terminal: IEspLoaderTerminal = {
  clean: () => undefined,
  writeLine: (line) => console.info(`[esptool] ${line}`),
  write: (text) => console.info(`[esptool] ${text}`),
};

function updateWriteButton(): void {
  const build = selected(espBuild);
  btnWrite.disabled = busy || !session || !build?.available || !espConfirm.checked;
  el("espNote").textContent = build?.note ?? "";
}
espBuild.addEventListener("change", updateWriteButton);
espConfirm.addEventListener("change", updateWriteButton);

async function closeSession(): Promise<void> {
  const s = session;
  session = null;
  if (!s) return;
  await s.transport.disconnect().catch(() => undefined);
  // esptool-js's disconnect can leave the port open after a hard reset; Install runtime then couldn't open it
  // (Mike, CYD, 2026-11-18). Closing an already-closed port just fails, which is fine here.
  await s.transport.device.close().catch(() => undefined);
}

btnConnect.addEventListener("click", async () => {
  if (busy) return;
  busy = true;
  btnConnect.disabled = true;
  next.hidden = true;
  el("espChosen").hidden = true;
  await closeSession();
  try {
    let port: ConstructorParameters<typeof Transport>[0];
    try {
      port = await (navigator as unknown as { serial: { requestPort(): Promise<typeof port> } }).serial.requestPort();
    } catch (err) {
      const line = pickerFailureLine(err, "Connect");
      if (line.failed) fail("Couldn't open the port list", line.text);
      else say(line.text, "warn");
      return;
    }
    say("Talking to the chip's bootloader…");
    const transport = new Transport(port, false);
    // /setup?debug: esptool-js logs every reset step and sync attempt to the console, for a board that won't
    // connect (2026-11-18, the Tidal badge).
    const debug = new URLSearchParams(location.search).has("debug");
    const loader = new ESPLoader({ transport, baudrate: FLASH_BAUD, romBaudrate: ROM_BAUD, terminal, debugLogging: debug, enableTracing: debug });
    if (debug) {
      const ids = (port as { getInfo?(): { usbVendorId?: number; usbProductId?: number } }).getInfo?.() ?? {};
      console.info(`[install] port usbVendorId=0x${(ids.usbVendorId ?? 0).toString(16)} usbProductId=0x${(ids.usbProductId ?? 0).toString(16)}`);
    }
    let description: string;
    try {
      description = await loader.main();
    } catch (err) {
      await transport.disconnect().catch(() => undefined);
      const ids = (port as { getInfo?(): { usbVendorId?: number; usbProductId?: number } }).getInfo?.() ?? {};
      fail("No bootloader", connectFailureLine(ids, errorText(err)));
      return;
    }
    const family = familyForChipName(loader.chip.CHIP_NAME, families);
    if (!family) {
      await transport.disconnect().catch(() => undefined);
      say(
        `Found ${description}. ThingStudio has no image for this chip yet: get one from micropython.org/download and write it with Espressif's own tools.`,
        "warn",
      );
      return;
    }
    session = { transport, loader };
    let features: string[] | null = null;
    try {
      features = await loader.chip.getChipFeatures(loader);
    } catch {
      features = null;
    }
    const list = buildsForFamily(builds, family.id, embeddedPsramMB(features));
    fillSelect(espBuild, list, false);
    el("chipLine").textContent = `Found ${description}.`;
    el("espChosen").hidden = false;
    espConfirm.checked = false;
    say(list.some((b) => b.available) ? "Pick an image, tick the box, then Write it." : "No image for this chip is on this site.", "");
  } finally {
    busy = false;
    btnConnect.disabled = false;
    updateWriteButton();
  }
});

btnWrite.addEventListener("click", async () => {
  const build = selected(espBuild);
  const s = session;
  if (busy || !s || !build || !espConfirm.checked) return;
  busy = true;
  btnConnect.disabled = true;
  updateWriteButton();
  el("espBar").hidden = false;
  setProgress(espProgress, espPct, 0);
  try {
    say(`Downloading ${build.label} ${build.version}…`);
    let data: Uint8Array;
    try {
      data = await fetchImage(build);
    } catch (err) {
      say(errorText(err), "err");
      return;
    }
    say(`Erasing and writing ${build.label} ${build.version} (${Math.round(data.length / 1024)} KB). Don't unplug the board.`);
    try {
      await s.loader.writeFlash({
        fileArray: [{ data, address: build.address }],
        flashMode: "keep",
        flashFreq: "keep",
        flashSize: "keep",
        eraseAll: true,
        compress: true,
        reportProgress: (_file, written, total) => {
          setProgress(espProgress, espPct, total > 0 ? Math.round((written / total) * 100) : 0);
        },
      });
    } catch (err) {
      const connected = (s.transport.device as { connected?: boolean }).connected;
      fail("Write failed", writeFailureLine(espProgress.value, errorText(err), connected));
      await closeSession();
      el("espChosen").hidden = true;
      return;
    }
    setProgress(espProgress, espPct, 100);
    try {
      await s.loader.after("hard_reset");
    } catch {
      // A board on native USB drops off the bus as it resets; that is the reset working, not a failure.
    }
    await closeSession();
    el("espChosen").hidden = true;
    const romUsb = isRomUsbBootloader((s.transport.device as { getInfo?(): { usbVendorId?: number; usbProductId?: number } }).getInfo?.() ?? {});
    const written = romUsb
      ? `Written: ${build.label} ${build.version}. Press the board's RESET button now. It comes back as a new port: pick that one for Install runtime.`
      : `Written: ${build.label} ${build.version}. If the board doesn't restart by itself, press its RESET button.`;
    say(written, "ok");
    const nextLine = nextStepLine(build);
    showNext(nextLine);
    if (build.supplier === "thingstudio" || build.runtime === "install") {
      offerRuntime(`${written} ThingStudio also needs its runtime on the board. Click Install runtime and pick the board's port.`);
    }
  } finally {
    busy = false;
    btnConnect.disabled = false;
    updateWriteButton();
  }
});

// --- UF2: a file to drag onto the board's drive ---------------------------------------------------------------

const uf2Build = el<HTMLSelectElement>("uf2Build");
const uf2Builds = builds.filter((b) => b.family.tool === "uf2");
fillSelect(uf2Build, uf2Builds, true);

function uf2Steps(build: InstallBuild | undefined): void {
  const steps = el("uf2Steps");
  if (!build) {
    steps.replaceChildren();
    return;
  }
  const lines =
    build.family.id === "nrf52840"
      ? ["Download the file.", "Plug the board in, then double-tap its reset button. A new drive appears.", "Drag the file onto that drive. The board restarts by itself when it's done."]
      : [
          "Download the file.",
          "Unplug the board. Hold its BOOTSEL button while you plug it back in, then let go. A drive called RPI-RP2 (RP2350 on a Pico 2) appears.",
          "Drag the file onto that drive. The board restarts by itself when it's done, and the drive disappears.",
        ];
  steps.replaceChildren(
    ...lines.map((line) => {
      const li = document.createElement("li");
      li.textContent = line;
      return li;
    }),
  );
  el("uf2Note").textContent = build.available ? build.note : "This image isn't on this site.";
  el<HTMLButtonElement>("btnDownload").disabled = !build.available;
}
uf2Build.addEventListener("change", () => uf2Steps(selected(uf2Build)));
uf2Steps(selected(uf2Build));

el("btnDownload").addEventListener("click", async () => {
  const build = selected(uf2Build);
  if (!build || !build.available) return;
  say(`Downloading ${build.label} ${build.version}…`);
  try {
    const data = await fetchImage(build);
    const url = URL.createObjectURL(new Blob([data as BlobPart], { type: "application/octet-stream" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = build.fileName;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    say(`Saved ${build.fileName} to your downloads. Now steps 2 and 3.`, "ok");
    showNext(nextStepLine(build));
  } catch (err) {
    say(errorText(err), "err");
  }
});

// --- Install runtime: any board running MicroPython -----------------------------------------------------------

const btnRuntime = el<HTMLButtonElement>("btnRuntime");
const rtProgress = el<HTMLProgressElement>("rtProgress");
const rtPct = el("rtPct");
btnRuntime.disabled = !hasSerial;

btnRuntime.addEventListener("click", async () => {
  if (busy) return;
  busy = true;
  btnRuntime.disabled = true;
  btnConnect.disabled = true;
  next.hidden = true;
  try {
    // Asked for before anything else, while the click still counts as the user's gesture.
    let port: ConstructorParameters<typeof Transport>[0];
    try {
      port = await (navigator as unknown as { serial: { requestPort(): Promise<typeof port> } }).serial.requestPort();
    } catch (err) {
      const line = pickerFailureLine(err, "Install runtime");
      if (line.failed) fail("Couldn't open the port list", line.text);
      else say(line.text, "warn");
      return;
    }
    await closeSession();
    el("espChosen").hidden = true;
    el("rtBar").hidden = false;
    setProgress(rtProgress, rtPct, 0);
    say("Stopping the board…");
    const result = await installRuntimeOn(port, (text) => say(text), (pct) => setProgress(rtProgress, rtPct, pct));
    if (!result.ok) {
      fail("Install runtime failed", result.advice?.text ?? "Unknown failure.", result.advice?.doc, result.advice?.raw);
      return;
    }
    // One plain line either way (Mike, 2026-11-18: "Runtime ready" read as ambiguous). How it was done goes second.
    say(
      result.frozen
        ? `Done: runtime installed on ${result.machine}. The board restarts by itself; nothing more to do here. (This image already carried the runtime, so only its boot file was written.)`
        : `Done: runtime installed on ${result.machine}. The board restarts by itself; nothing more to do here.`,
      "ok",
    );
    showNextLink("Next: ", "open the editor", "/", " and click Connect.");
    // The last step of this page, said where it can't be missed (Mike, 2026-12-09: "make open editor a popup
    // after the runtime message"), as the firmware write's own next step already is.
    el("doneDialogText").textContent = result.machine ? `The board (${result.machine}) restarts by itself.` : "The board restarts by itself.";
    if (!doneDialog.open) doneDialog.showModal();
  } finally {
    busy = false;
    btnRuntime.disabled = !hasSerial;
    btnConnect.disabled = false;
    updateWriteButton();
  }
});

// --- Start ---------------------------------------------------------------------------------------------------

el("version").textContent = __EDITOR_BUILD__.version ? `ThingStudio ${__EDITOR_BUILD__.version}.` : "";
choose(hasSerial ? "esp" : "uf2");
