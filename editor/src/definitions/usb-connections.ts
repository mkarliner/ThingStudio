// SPDX-License-Identifier: Apache-2.0
// editor/src/definitions/usb-connections.ts
//
// The kind of a USB serial connection, from its USB ids, and the DTR/RTS state to set right after opening it.
// The table is usb-connections.json, shared with the backend (usb_connections.py), so both transports decide the
// same way. Generic by connection kind, never by board (decisions/first-ten-minutes-boards.md).

import table from "./usb-connections.json";

export type ConnectionKind = "bridge" | "native";

/** Web Serial's setSignals() argument. */
export interface SerialSignals {
  dataTerminalReady: boolean;
  requestToSend: boolean;
}

const BRIDGE_VIDS: ReadonlySet<number> = new Set(table.kinds.bridge.vendorIds.map((v) => parseInt(v, 16)));

export function connectionKind(ids: { usbVendorId?: number }): ConnectionKind {
  return ids.usbVendorId !== undefined && BRIDGE_VIDS.has(ids.usbVendorId) ? "bridge" : "native";
}

/** What to set right after the port opens. Browsers raise RTS (and DTR) on open; on a bridge whose RTS drives EN
 * that holds the chip in reset until something lowers it (2026-12-08, ESP32-C5 with a CH340E). */
export function signalsAfterOpen(ids: { usbVendorId?: number }): SerialSignals {
  const s = table.kinds[connectionKind(ids)].afterOpen;
  return { dataTerminalReady: s.dtr, requestToSend: s.rts };
}
