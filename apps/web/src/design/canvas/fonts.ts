/** A font a design uses. `source` is a CSS src value, e.g. `url(/fonts/inter.woff2)`. */
export interface DesignFontFace {
  readonly family: string;
  readonly source: string;
  readonly descriptors?: FontFaceDescriptors;
}

const registered = new Set<string>();

/**
 * Registers design fonts on the document, where shadow roots see them. Chrome ignores
 * `@font-face` inside a shadow root (ADR 0007). Nothing supplies fonts yet in step 0.
 */
export function registerDesignFonts(fonts: ReadonlyArray<DesignFontFace>): void {
  for (const font of fonts) {
    const key = JSON.stringify([font.family, font.source, font.descriptors ?? null]);
    if (registered.has(key)) continue;
    registered.add(key);
    document.fonts.add(new FontFace(font.family, font.source, font.descriptors));
  }
}
