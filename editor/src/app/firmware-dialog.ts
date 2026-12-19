// SPDX-License-Identifier: Apache-2.0
// editor/src/app/firmware-dialog.ts
//
// The logic behind Tools → Install firmware… (decisions/firmware-catalogue.md, 2026-10-25: Thonny's shape — the
// chip family owns the knowledge, a build is a variant inside a family, a board only points at one). No DOM
// here: main.ts owns the elements, this module decides what a choice means and runs one deterministic flash
// (upload → start → poll), so both halves can be tested without a browser.
//
// The transport is the user's choice, never inferred: it comes from the radio buttons, and a family whose tool
// does not match it is refused before anything runs. A build with no board involved is a complete choice; a
// local file is too, once its family is known.

import { orderByPsram } from "../install/psram.js";
import type { FirmwareFamily, FirmwareBuild, FirmwareCatalogueSource, FirmwareFlashRequest, FirmwareJobState } from "../flow-file/admin-api-client.js";

export interface FirmwareFile {
  readonly name: string;
  readonly body: Blob;
}

export interface FirmwareChoice {
  readonly transport: "serial" | "volume";
  /** The picked or typed port or mounted volume; "" when there was nothing. */
  readonly target: string;
  /** The chip family id; required over a serial port, because it is what says which chip and address. */
  readonly family: string;
  /** The catalogue build and version, or "" when a local file is used instead. */
  readonly build: string;
  readonly version: string;
  /** A file the user chose; it replaces the build. `imagePath` is the same file already uploaded (the editor
   * uploads on pick, to read the chip family out of the image). Either one means "write this file". */
  readonly file: FirmwareFile | null;
  readonly imagePath?: string;
  /** Where the image goes, in bytes, or null to use the family's own address. */
  readonly address: number | null;
  readonly baud: number | null;
  readonly noStub: boolean;
  /** Erase the whole flash before writing (the default: a stale partition table is the "flashed but won't boot"). */
  readonly erase: boolean;
}

const TRANSPORT_WORDS: Record<FirmwareChoice["transport"], string> = {
  serial: "serial port",
  volume: "mounted drive",
};

/** Why this choice cannot be flashed, or null when it can. Every refusal names the thing to change. */
export function choiceProblem(
  choice: FirmwareChoice,
  families: readonly FirmwareFamily[],
  builds: readonly FirmwareBuild[],
): string | null {
  if (!choice.target) {
    return choice.transport === "serial"
      ? "Pick a serial port, or type its path. If the board isn't listed, put it in download mode (hold BOOT, tap RESET) and refresh."
      : "Pick a mounted drive, or type its path. If it isn't listed, hold BOOTSEL while plugging the board in and refresh.";
  }
  const family = choice.family ? families.find((item) => item.id === choice.family) : undefined;
  if (choice.family && !family) return `The chip family "${choice.family}" is not in this build's catalogue.`;
  if (family && (family.tool === "uf2" ? "volume" : "serial") !== choice.transport) {
    return `${family.label} is written over a ${family.tool === "uf2" ? "mounted drive" : "serial port"}, not a ${TRANSPORT_WORDS[choice.transport]}.`;
  }
  const hasImage = Boolean(choice.file || choice.imagePath);
  if (!hasImage && !choice.build) return "Pick a build from the list, or choose an image file.";
  if (hasImage && !family && choice.transport === "serial") {
    return "Pick the chip family for this file, so esptool knows which chip and address to use.";
  }
  const imageName = choice.file?.name ?? choice.imagePath?.split("/").pop() ?? "";
  if (hasImage && imageName) {
    if (choice.transport === "volume" && !imageName.toLowerCase().endsWith(".uf2")) {
      return `${imageName} is not a .uf2 — a mounted drive only takes a .uf2 from micropython.org/download.`;
    }
    if (choice.transport === "serial" && imageName.toLowerCase().endsWith(".uf2")) {
      return `${imageName} is a .uf2 — a serial port takes the .bin MicroPython publishes for the chip.`;
    }
  }
  if (choice.build && !choice.version) return `Pick a version of ${choice.build}.`;
  if (choice.build && !builds.some((item) => item.id === choice.build)) {
    return `The build "${choice.build}" is not in this build's catalogue.`;
  }
  return null;
}

export interface FlashDeps {
  uploadImage(name: string, body: Blob): Promise<{ path: string; family: string | null }>;
  startFlash(request: FirmwareFlashRequest): Promise<string>;
  getJob(id: string): Promise<FirmwareJobState>;
  /** A line for the dialog while a step has no job state yet (e.g. the upload). */
  onStatus(line: string): void;
  onProgress(job: FirmwareJobState): void;
  sleep?(ms: number): Promise<void>;
  pollMs?: number;
  maxPolls?: number;
}

/** Upload when needed, start one job, poll it to the end. Returns the finished job; throws with the backend's
 * own failure line, so the dialog says what happened once rather than retrying. */
export async function flashBoard(choice: FirmwareChoice, deps: FlashDeps): Promise<FirmwareJobState> {
  let imagePath: string | undefined = choice.imagePath;
  if (choice.file) {
    deps.onStatus(`uploading ${choice.file.name}`);
    imagePath = (await deps.uploadImage(choice.file.name, choice.file.body)).path;
  }
  deps.onStatus("starting the flash");
  const request: FirmwareFlashRequest = {
    target: { kind: choice.transport, value: choice.target },
  };
  if (imagePath) request.imagePath = imagePath;
  else {
    request.build = choice.build;
    request.version = choice.version;
  }
  if (choice.family) request.family = choice.family;
  if (choice.address !== null) request.address = choice.address;
  if (choice.baud !== null) request.baud = choice.baud;
  if (choice.noStub) request.noStub = true;
  request.erase = choice.erase;
  const id = await deps.startFlash(request);
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const pollMs = deps.pollMs ?? 250;
  const maxPolls = deps.maxPolls ?? 1200; // 5 minutes at 250 ms: a stuck tool is reported, not waited on forever
  for (let poll = 0; poll < maxPolls; poll += 1) {
    const job = await deps.getJob(id);
    deps.onProgress(job);
    if (job.state === "done") return job;
    if (job.state === "failed") throw new Error(job.error || `the flash failed at ${job.step || "an unknown step"}`);
    await sleep(pollMs);
  }
  throw new Error(`the flash did not finish within ${Math.round((maxPolls * pollMs) / 1000)}s — close this and check the board`);
}

/** The line under the dialog's progress label: what is happening and how far. */
export function jobLine(job: FirmwareJobState): string {
  if (job.state === "done") return "Flashed.";
  if (job.state === "failed") return job.error;
  const where = job.step === "download" ? "preparing the image" : `${job.tool} on ${job.target}`;
  return `${job.progress}% — ${job.line || where}`;
}

/** What to tell the user after a successful flash. The flash writing the image is not the board being ready: a
 * stock MicroPython build has no runtime at all, and a Thingstudio image carries one but still has no boot script,
 * so both need Install runtime -- and saying which is which stops the wrong message being the confident one. Order
 * matters: Connect comes first, because Install runtime talks to a connected board. */
export function doneLine(build: FirmwareBuild | undefined, fileName?: string): string {
  if ((build?.runtime === "install" && build.supplier === "thingstudio") || (!build && isThingstudioImageName(fileName))) {
    return "Flashed. Connect, then Tools → Install runtime… -- it writes only the boot script, main.py: the runtime is already in this image.";
  }
  if (build?.runtime === "install") {
    return "Flashed. The image has no ThingStudio runtime: Connect, then Tools → Install runtime….";
  }
  return "Flashed. Click Connect to start using the board.";
}

/** A local file named the way firmware/build.sh names its images (thingstudio-<target>-<version>-<sha>.bin): a
 * Thingstudio image, which needs Install runtime for its boot script just like the catalogue's copy. */
export function isThingstudioImageName(fileName: string | undefined): boolean {
  return fileName !== undefined && /^thingstudio-.+\.bin$/i.test(fileName);
}

/** Whether the flash leaves a step the board can't run without: Install runtime. Shown as a popup, not only the
 * dialog's last line, because that line was easy to miss (Mike, 2026-11-29). */
export function needsRuntimeInstall(build: FirmwareBuild | undefined, fileName?: string): boolean {
  return build?.runtime === "install" || (!build && isThingstudioImageName(fileName));
}

/** One line under the build lists: where they came from, and why the docs site's copy wasn't used if it wasn't
 *  (backend catalogue_source.py; decisions/firmware-catalogue.md, 2026-11-06). A refused catalogue is a fact the
 *  user should see, not a log entry: it means the site served something this install would not trust. */
export function catalogueLine(source: FirmwareCatalogueSource | undefined): string {
  if (source === undefined) return "";
  const where = {
    site: "Builds from docs.thingstudio.net",
    saved: "Builds saved from docs.thingstudio.net",
    bundled: "Builds that came with this install",
  }[source.source];
  const serial = source.serial > 0 ? ` (catalog ${source.serial})` : "";
  return `${where}${serial}.${source.note ? ` ${source.note}` : ""}`;
}

/** The chip family a UF2 bootloader drive belongs to, from its own Board-ID (INFO_UF2.TXT) against each family's
 * `uf2BoardIds` (processor definitions, case-insensitive prefix), or null when no family claims it. A Pico silently
 * ignores an image for another chip (2026-12-09), so the dialog offers only the matching family's images. */
export function uf2FamilyForBoard(families: readonly FirmwareFamily[], boardId: string | null | undefined): string | null {
  if (!boardId) return null;
  const id = boardId.toLowerCase();
  const family = families.find((f) => f.tool === "uf2" && (f.uf2BoardIds ?? []).some((prefix) => id.startsWith(prefix.toLowerCase())));
  return family?.id ?? null;
}

/** One entry in the simple Install firmware dialog's image list: a build at its newest version. */
export interface ImageChoice {
  readonly value: string;
  readonly label: string;
  readonly build: FirmwareBuild;
  readonly version: string;
}

/** The images the simple dialog offers for a chip family, as the install page lists them (install/catalogue.ts):
 * each build once, at its newest version, ThingStudio's own image first. The advanced dialog keeps every version. */
export function imageChoices(builds: readonly FirmwareBuild[], familyId: string, chipPsramMB: number | null = null): ImageChoice[] {
  return orderByPsram(builds.filter((build) => build.family === familyId && build.versions.length > 0), chipPsramMB)
    .sort((a, b) => Number(b.supplier === "thingstudio") - Number(a.supplier === "thingstudio"))
    .map((build) => {
      const version = build.versions[0]!.version;
      const who = build.supplier === "thingstudio" ? "ThingStudio" : "MicroPython";
      return { value: `${build.id}@${version}`, label: `${build.label} — ${who} ${version}`, build, version };
    });
}
