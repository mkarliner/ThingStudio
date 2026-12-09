// SPDX-License-Identifier: Apache-2.0
// editor/test/usb-connections.test.ts
//
// DTR/RTS after open, by connection kind (src/definitions/usb-connections.ts), from the table the backend shares.
import { describe, expect, it } from "vitest";
import { connectionKind, signalsAfterOpen } from "../src/definitions/usb-connections.js";

describe("USB connection kinds", () => {
  it.each([0x1a86, 0x10c4, 0x0403, 0x067b])("a bridge (vid %s) gets both lines low", (vid) => {
    expect(connectionKind({ usbVendorId: vid })).toBe("bridge");
    expect(signalsAfterOpen({ usbVendorId: vid })).toEqual({ dataTerminalReady: false, requestToSend: false });
  });

  it.each([0x303a, 0x2e8a, 0x1234, undefined])("anything else (vid %s) gets RTS low and DTR high", (vid) => {
    expect(connectionKind({ usbVendorId: vid })).toBe("native");
    expect(signalsAfterOpen({ usbVendorId: vid })).toEqual({ dataTerminalReady: true, requestToSend: false });
  });
});
