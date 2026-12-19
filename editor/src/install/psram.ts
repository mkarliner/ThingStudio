// Which build to offer first, from the PSRAM in the chip's own package (Mike, 2026-12-19: a Heltec V3, ESP32-S3FN8
// with no PSRAM, was offered the octal-PSRAM image first because it came first in the catalogue). esptool and
// esptool-js both report embedded PSRAM in the chip's features ("Embedded PSRAM 8MB (AP_3v3)"); PSRAM on a module
// beside the chip (a classic ESP32 WROVER) isn't reported, so for those the catalogue order stands.

/** MB of PSRAM in the chip's package, from esptool's features: 0 when the features name none, null when there are
 * no features to read or the size is unknown. */
export function embeddedPsramMB(features: string | readonly string[] | null | undefined): number | null {
  if (features == null) return null;
  const text = typeof features === "string" ? features : features.join(", ");
  if (!text.trim()) return null;
  if (/unknown embedded psram/i.test(text)) return null;
  const match = /embedded psram\s+(\d+)\s*mb/i.exec(text);
  return match ? Number(match[1]) : 0;
}

/** The builds in a stable order: those made for the chip's PSRAM first, then those made for any chip, then those
 * made for more PSRAM than the chip has. With the PSRAM unknown, the order is unchanged. */
export function orderByPsram<T extends { readonly psramMB?: number | null }>(builds: readonly T[], chipPsramMB: number | null): T[] {
  if (chipPsramMB === null) return [...builds];
  const rank = (build: T): number => {
    if (build.psramMB == null) return 1;
    return chipPsramMB >= build.psramMB ? 0 : 2;
  };
  return builds.map((build, index) => ({ build, index })).sort((a, b) => rank(a.build) - rank(b.build) || a.index - b.index).map((x) => x.build);
}
