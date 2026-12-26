// Steam draws its item pictures at any size up to 512×384 when the address asks
// for one, which makes a small picture four to thirty times lighter.

const STEAM_ART = /^https:\/\/community\.[a-z]+\.steamstatic\.com\/economy\/image\/[^/]+$/;
const FULL_WIDTH = 512;

export function steamImage(src: string, width: number, height: number): string {
  if (width >= FULL_WIDTH || !STEAM_ART.test(src)) return src;
  return `${src}/${Math.round(width)}fx${Math.round(height)}f`;
}

// The same picture for normal and for high-density screens.
export function steamSrcSet(src: string, width: number, height: number): string | undefined {
  if (!STEAM_ART.test(src)) return undefined;
  return `${steamImage(src, width, height)} 1x, ${steamImage(src, width * 2, height * 2)} 2x`;
}
