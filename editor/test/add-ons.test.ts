// SPDX-License-Identifier: Apache-2.0
// editor/test/add-ons.test.ts
//
// The decisions behind Tools → Add-ons… (src/app/add-ons.ts, interfaces/package-index/SPEC.md §3.4, §4.3, §5.3, §8),
// and the three backend calls it makes. What the window looks like isn't tested here.

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  actionFor, addOnLines, boardFromAddOn, canRetry, compareVersions, defaultVersion, indexLine, installedLine, refusedLines,
  removalWarning, usableVersions, withInstalled,
} from "../src/app/add-ons.js";
import { buildDefinitionSet, type DefinitionSet } from "../src/definitions/definitions.js";
import {
  installAddOn, listAddOns, removeAddOn, type AddOnIndex, type AddOnPackage, type AddOnVersion, type InstalledAddOn,
} from "../src/flow-file/admin-api-client.js";

const TOO_NEW = { code: "spec-too-new", message: "tof 2.0.0 needs node-descriptor 2.1; this App has 2.0." };

function version(v: string, over: Partial<AddOnVersion> = {}): AddOnVersion {
  return { version: v, contains: ["custom-nodes", "examples"], hasCode: true, size: 10, problem: null, ...over };
}
function has(v: string | null, over: Partial<InstalledAddOn> = {}): InstalledAddOn {
  return { version: v, contains: ["custom-nodes", "examples"], hasCode: true, problem: null, ...over };
}
function pkg(over: Partial<AddOnPackage> = {}): AddOnPackage {
  return {
    id: "tof", name: "ToF sensor", summary: "", docs: "", standing: "listed", problem: null, offered: "1.10.0",
    versions: [version("1.10.0"), version("1.9.0")], installed: null, updateAvailable: false, ...over,
  };
}
function index(over: Partial<AddOnIndex> = {}): AddOnIndex {
  return { id: "x", name: "Extras", source: "fetched", serial: 7, refusal: null, packages: [pkg()], refused: [], ...over };
}
const texts = (p: AddOnPackage, why: string[] = []): string[] => addOnLines(p, why).map((l) => l.text);

describe("versions", () => {
  it("compares as numbers", () => {
    expect(compareVersions("1.10.0", "1.9.3")).toBeGreaterThan(0);
    expect(compareVersions("1.0.0", "1.0.0")).toBe(0);
  });

  it("offers only what this App can use, newest first", () => {
    const p = pkg({ offered: "1.10.0", versions: [version("1.9.0"), version("2.0.0", { problem: TOO_NEW }), version("1.10.0")] });
    expect(usableVersions(p)).toEqual(["1.10.0", "1.9.0"]);
    expect(actionFor(p, "2.0.0")).toBeNull();
  });
});

describe("the button", () => {
  it("installs, updates, goes back, or isn't there", () => {
    expect(actionFor(pkg(), "1.10.0")?.label).toBe("Install");
    const old = pkg({ installed: has("1.9.0"), updateAvailable: true });
    expect(defaultVersion(old)).toBe("1.10.0");
    expect(actionFor(old, "1.10.0")?.label).toBe("Update");
    const current = pkg({ installed: has("1.10.0") });
    expect(actionFor(current, defaultVersion(current))).toBeNull();
    expect(actionFor(current, "1.9.0")?.label).toBe("Go back to 1.9.0");
    expect(actionFor(pkg({ offered: null, versions: [] }), null)).toBeNull();
  });

  it("repairs an install whose package.json can't be read", () => {
    const broken = pkg({ installed: has(null, { hasCode: null, problem: { code: "no-manifest", message: "broken" } }) });
    expect(actionFor(broken, defaultVersion(broken))).toEqual({ label: "Install again", version: "1.10.0", warnCode: true });
  });

  it("warns about code before the first install, and before an update that brings some", () => {
    expect(actionFor(pkg(), "1.10.0")?.warnCode).toBe(true);
    expect(actionFor(pkg({ installed: has("1.9.0") }), "1.10.0")?.warnCode).toBe(false);
    expect(actionFor(pkg({ installed: has("1.9.0", { hasCode: false }) }), "1.10.0")?.warnCode).toBe(true);
    expect(actionFor(pkg({ versions: [version("1.10.0", { hasCode: false })] }), "1.10.0")?.warnCode).toBe(false);
  });
});

describe("the lines about an add-on", () => {
  it("has nothing to add when all is well", () => {
    expect(texts(pkg())).toEqual([]);
    expect(texts(pkg({ installed: has("1.10.0") }))).toEqual([]);
  });

  it("shows a newer version that can't be used, with why", () => {
    expect(texts(pkg({ versions: [version("2.0.0", { problem: TOO_NEW }), version("1.10.0")] }))).toEqual([TOO_NEW.message]);
  });

  it("says why nothing is offered, once", () => {
    expect(texts(pkg({ offered: null, problem: TOO_NEW, versions: [version("2.0.0", { problem: TOO_NEW })] }))).toEqual([TOO_NEW.message]);
  });

  it("says when the add-on, or the installed version, is no longer listed", () => {
    expect(texts(pkg({ standing: "unlisted", offered: null, versions: [], installed: has("1.0.0") }))[0]).toMatch(/^No longer listed/);
    expect(texts(pkg({ installed: has("1.0.0") }))[0]).toContain("Version 1.0.0 is no longer listed");
    expect(texts(pkg({ standing: "unknown", offered: null, versions: [], installed: has("1.0.0") }))).toEqual([]);
  });

  it("says a hand-copied bundle is used instead, and what to delete", () => {
    const [line] = addOnLines(pkg({ installed: has("1.10.0") }), ["package tof is already loaded from ~/.thingstudio/custom-nodes/tof"]);
    expect(line?.bad).toBe(true);
    expect(line?.text).toContain("Delete that copy to use the add-on's.");
    const other = texts(pkg({ installed: has("1.10.0") }), ["package tof is already loaded from ~/.thingstudio/packages/x/other/custom-nodes/tof"]);
    expect(other[0]).not.toContain("Delete that copy");
  });
});

describe("the lines about an index", () => {
  it("every state says what to do, or that there's nothing to do", () => {
    const refused = (code: string): AddOnIndex => index({ source: null, serial: null, packages: [], refusal: { code, message: "Extras: no." } });
    expect(indexLine(index()).text).toContain("serial 7");
    expect(indexLine(refused("fetch-failed")).text).toBe("Extras: no. Check your internet connection, or try again later.");
    expect(indexLine(refused("signature-invalid")).text).toContain("Report a problem");
    expect(indexLine(refused("format-major")).text).toContain("Update ThingStudio");
    expect(indexLine(refused("no-keys"))).toEqual({ text: "Extras: no.", bad: false });
    expect([index(), refused("no-keys"), refused("fetch-failed")].map(canRetry)).toEqual([false, false, true]);
  });

  it("lists refused entries, but not twice for one that is installed", () => {
    const twice = { code: "duplicate-id", message: "Extras lists tof twice; skipped." };
    const bad = { code: "entry-invalid", message: "Extras: entry 2 isn't valid (id); skipped." };
    const i = index({ packages: [pkg({ standing: "refused", problem: twice, installed: has("1.0.0") })], refused: [{ entry: "tof", ...twice }, { entry: 2, ...bad }] });
    expect(refusedLines(i)).toEqual([bad.message]);
  });
});

describe("removing", () => {
  const none = { nodes: [], board: null };

  it("goes straight ahead when nothing uses it and it can be installed again", () => {
    expect(removalWarning(index(), pkg({ installed: has("1.10.0") }), none)).toBeNull();
  });

  it("names the open flow's nodes and board", () => {
    const warning = removalWarning(index(), pkg(), { nodes: ["tof", "tof", "tof reset"], board: "My board" });
    expect(warning).toContain("tof (2), tof reset");
    expect(warning).toContain("My board");
  });

  it("says when it can't be put back", () => {
    expect(removalWarning(index({ source: null }), pkg({ versions: [] }), none)).toContain("may not be able to install it again");
  });

  it("knows a board or processor that came with the add-on", () => {
    const label = "Extras cyd 1.0.0";
    const files = new Map([["board:cyd", { addOn: { label } }], ["processor:p1", {}]]);
    const set = { ...buildDefinitionSet([], []), files } as unknown as DefinitionSet;
    const target = { board: { id: "cyd", name: "CYD" }, processor: { id: "p1", name: "P1" } };
    expect(boardFromAddOn(set, target, label)).toBe("CYD");
    expect(boardFromAddOn(set, target, "Extras cyd 2.0.0")).toBeNull();
    expect(boardFromAddOn(set, null, label)).toBeNull();
  });
});

describe("after a change", () => {
  it("shows the new state without asking the index", () => {
    const [i] = withInstalled([index()], "x", "tof", has("1.9.0"));
    expect(i?.packages[0]).toMatchObject({ installed: { version: "1.9.0" }, updateAvailable: true });
    expect(withInstalled([i!], "x", "tof", null)[0]?.packages[0]).toMatchObject({ installed: null, updateAvailable: false });
  });

  it("drops a removed add-on that isn't listed", () => {
    const gone = index({ packages: [pkg({ standing: "unlisted", installed: has("1.0.0") })] });
    expect(withInstalled([gone], "x", "tof", null)[0]?.packages).toEqual([]);
  });

  it("says where to look, and doesn't promise nodes that didn't load", () => {
    const p = pkg({ installed: has("1.10.0") });
    expect(installedLine(p, [])).toBe("Installed ToF sensor 1.10.0: its nodes are in the palette and its examples are in File → Examples.");
    expect(installedLine(p, ["why"])).toBe("Installed ToF sensor 1.10.0: its examples are in File → Examples.");
  });
});

describe("the backend calls", () => {
  const WS = "ws://127.0.0.1:8765/ws";
  afterEach(() => void vi.unstubAllGlobals());
  const answer = (body: unknown, status = 200) => {
    const fake = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(body), { status }));
    vi.stubGlobal("fetch", fake);
    return fake;
  };

  it("list, install and remove", async () => {
    answer({ indexes: [index()] });
    expect((await listAddOns(WS))[0]?.serial).toBe(7);
    const put = answer({ installed: has("1.9.0") });
    expect((await installAddOn(WS, "x", "tof", "1.9.0")).version).toBe("1.9.0");
    expect(put.mock.calls[0]?.[0]).toBe("http://127.0.0.1:8765/api/packages/x/tof");
    expect(put.mock.calls[0]?.[1]).toMatchObject({ method: "PUT", body: '{"version":"1.9.0"}' });
    const del = answer({ ok: true });
    await removeAddOn(WS, "x", "tof");
    expect(del.mock.calls[0]?.[1]).toMatchObject({ method: "DELETE" });
  });

  it("show a refusal's message as it is", async () => {
    answer({ error: "tof 1.9.0: the download doesn't match the index. Nothing was installed.", code: "hash-mismatch" }, 409);
    await expect(installAddOn(WS, "x", "tof", "1.9.0")).rejects.toThrow(/^tof 1\.9\.0: the download/);
  });
});
