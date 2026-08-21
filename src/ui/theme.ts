/**
 * Design tokens.
 *
 * Constrained deliberately by the target device and user (master
 * specification section 33): a low-cost Android phone, often used one-handed,
 * outdoors, by someone who is busy and not technical.
 *
 * That drives every value here:
 *
 *   * TAP.min is 48 — the Android accessibility minimum, applied to every
 *     interactive element, not just the primary button;
 *   * body text starts at 16 and never goes below 14, because 12pt grey text
 *     is unreadable in sunlight on a cheap screen;
 *   * colours are high-contrast solids rather than gradients or translucency,
 *     which are the first things to look broken on a low-end GPU;
 *   * status colours are paired with words everywhere they are used, so the
 *     meaning survives colour blindness and a washed-out display.
 */

export const COLORS = {
  bg: "#F7F8F7",
  surface: "#FFFFFF",
  border: "#DCE0DD",

  text: "#14201A",
  textMuted: "#5C6B63",
  textInverse: "#FFFFFF",

  primary: "#0F5132",
  primaryPressed: "#0A3A24",
  primarySoft: "#E4EFE9",

  // Status. Each is used only alongside a word, never on its own.
  ready: "#0F5132",
  progress: "#1B5E8C",
  attention: "#8A4B08",
  unknown: "#5C6B63",
  danger: "#8C1D18",
  dangerSoft: "#FBE9E7",
  infoSoft: "#E8F0F6",
  warnSoft: "#FDF1E3",
} as const;

export const SPACE = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
} as const;

export const TYPE = {
  display: { fontSize: 26, lineHeight: 32, fontWeight: "700" },
  title: { fontSize: 20, lineHeight: 26, fontWeight: "700" },
  subtitle: { fontSize: 17, lineHeight: 24, fontWeight: "600" },
  body: { fontSize: 16, lineHeight: 24, fontWeight: "400" },
  label: { fontSize: 14, lineHeight: 20, fontWeight: "600" },
  caption: { fontSize: 14, lineHeight: 20, fontWeight: "400" },
} as const;

export const RADIUS = { sm: 8, md: 12, lg: 16 } as const;

/** Minimum interactive size in dp. Not negotiable per element. */
export const TAP = { min: 48 } as const;
