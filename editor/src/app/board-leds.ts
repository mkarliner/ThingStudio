// SPDX-License-Identifier: Apache-2.0
// editor/src/app/board-leds.ts
//
// One console line naming the board's LED pins, from its definition (Mike, 2026-11-18: "which gpio to use for
// the blink" was the hurdle once the board ran). Says what the definition says and nothing more: the editor never
// changes a flow's pin itself. A pin counts as an LED when its name has LED in it (LED, LED_RED, RGB_LED, CHG_LED).
// One the definition lists as `addressable` (a WS2812) is pointed at neopixel: gpio out can't light it (2026-12-09).

import { pinLabel, type BoardDef, type ProcessorDef } from "../definitions/definitions.js";

/** "LEDs: LED_RED = GPIO 4, LED_GREEN = GPIO 16", a hint when only the processor is known, or null. */
export function ledPinsLine(target: { readonly board: BoardDef | null; readonly processor: ProcessorDef } | null): string | null {
  if (!target) return null;
  if (!target.board) {
    return `No board picked, so no LED pin is known for this ${target.processor.name}. Pick your board in the Board menu to see its LED pins.`;
  }
  const leds = [...target.board.pins].filter(([name]) => /LED/i.test(name));
  if (leds.length === 0) return `${target.board.name}: its definition names no LED pin.`;
  const addressable = target.board.addressable;
  const list = leds.map(([name, pin]) => `${name} = ${pinLabel(pin)}${addressable.has(name) ? " (addressable)" : ""}`).join(", ");
  const plain = leds.some(([name]) => !addressable.has(name));
  const pixel = leds.some(([name]) => addressable.has(name));
  const how = plain && pixel
    ? "Use gpio out to blink a plain one, neopixel for an addressable one."
    : pixel
      ? "It's addressable: use neopixel to light it, not gpio out."
      : "Use one in gpio out to blink it.";
  return `${target.board.name} LEDs: ${list}. ${how}`;
}
