// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from "vitest";
import { embeddedPsramMB, orderByPsram } from "../src/install/psram.js";

describe("embedded PSRAM from esptool's features", () => {
  it("reads the size esptool and esptool-js report", () => {
    expect(embeddedPsramMB("Wi-Fi, BT 5 (LE), Dual Core + LP Core, 240MHz, Embedded Flash 8MB (GD), Embedded PSRAM 8MB (AP_3v3)")).toBe(8);
    expect(embeddedPsramMB(["Wi-Fi", "BLE", "Embedded PSRAM 2MB (AP_3v3)"])).toBe(2);
  });

  it("is 0 when the features name no PSRAM (the Heltec V3's ESP32-S3FN8)", () => {
    expect(embeddedPsramMB("Wi-Fi, BT 5 (LE), Dual Core + LP Core, 240MHz, Embedded Flash 8MB (GD)")).toBe(0);
    expect(embeddedPsramMB(["Wi-Fi", "BLE", "Embedded Flash 8MB (GD)"])).toBe(0);
  });

  it("is unknown with no features, or a size esptool-js couldn't name", () => {
    expect(embeddedPsramMB(undefined)).toBeNull();
    expect(embeddedPsramMB(null)).toBeNull();
    expect(embeddedPsramMB("")).toBeNull();
    expect(embeddedPsramMB(["Wi-Fi", "Unknown Embedded PSRAM (AP_3v3)"])).toBeNull();
  });
});

describe("ordering builds by PSRAM", () => {
  const builds = [{ id: "oct", psramMB: 8 }, { id: "a" }, { id: "b", psramMB: null }];
  const ids = (mb: number | null) => orderByPsram(builds, mb).map((b) => b.id);

  it("leaves the order alone when the PSRAM is unknown", () => {
    expect(ids(null)).toEqual(["oct", "a", "b"]);
  });

  it("puts a build the chip fits first, and one it doesn't last, keeping the rest in order", () => {
    expect(ids(8)).toEqual(["oct", "a", "b"]);
    expect(ids(16)).toEqual(["oct", "a", "b"]);
    expect(ids(0)).toEqual(["a", "b", "oct"]);
    expect(ids(2)).toEqual(["a", "b", "oct"]);
  });
});
