import type { AmbientPalette } from '../types/audio';
import { extractPaletteFromPixels } from './harmonicMix';

const paletteCache = new Map<string, AmbientPalette>();

export async function extractAmbientPalette(
  imageUrl: string,
  fallback: AmbientPalette
): Promise<AmbientPalette> {
  if (!imageUrl) return fallback;
  const cached = paletteCache.get(imageUrl);
  if (cached) return cached;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        const size = 24;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(fallback);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);
        const palette = extractPaletteFromPixels(data, fallback);
        paletteCache.set(imageUrl, palette);
        resolve(palette);
      } catch {
        resolve(fallback);
      }
    };
    img.onerror = () => resolve(fallback);
    img.src = imageUrl;
  });
}
