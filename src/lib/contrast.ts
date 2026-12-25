/** WCAG relative luminance of a `#rrggbb` string. */
function relativeLuminance(hex: string): number {
  const n = hex.replace('#', '');
  const [R, G, B] = [0, 2, 4]
    .map(i => parseInt(n.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * R + 0.7152 * G + 0.0722 * B;
}

/** WCAG contrast ratio between two `#rrggbb` colours. */
export function contrastRatio(a: string, b: string): number {
  const [light, dark] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

const HEX = /^#[0-9a-f]{6}$/i;

/**
 * The text colour for a solid fill: the brand colour when it can be read there
 * (4.5:1), otherwise white or near-black, whichever reads better.
 *
 * A mid-tone fill needs the near-black: on an orange, white and the darker
 * orange of the brand both stop below 3:1. A fill that is not `#rrggbb` cannot
 * be measured, so it keeps the brand colour.
 */
export function textOn(fill: string, brand: string): string {
  if (!HEX.test(fill) || !HEX.test(brand) || contrastRatio(brand, fill) >= 4.5) return brand;
  return contrastRatio('#ffffff', fill) >= contrastRatio('#111111', fill) ? '#ffffff' : '#111111';
}
