import { steamImage, steamSrcSet } from '@/lib/steam-image';

// Item art comes straight from Steam, at the size it is shown, rather than
// through next/image, whose optimizer is billed per source image.
export default function SkinImage({ src, alt = '', width, height, eager = false, main = false, className = '' }: {
  src: string | null;
  // Leave empty when the name is written next to the picture, unless it is the
  // main picture of a page about that item.
  alt?: string;
  width: number;
  height: number;
  eager?: boolean;
  // The largest thing on the page, so it is fetched before anything else.
  main?: boolean;
  className?: string;
}) {
  // Keep the space so names in a list stay lined up.
  if (!src) return <span aria-hidden className={`shrink-0 ${className}`} style={{ width, height }} />;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={steamImage(src, width, height)}
      srcSet={steamSrcSet(src, width, height)}
      alt={alt}
      width={width}
      height={height}
      loading={eager || main ? 'eager' : 'lazy'}
      fetchPriority={main ? 'high' : undefined}
      decoding="async"
      // Not every picture has these proportions; without this, rows grow as they load.
      style={{ aspectRatio: `${width} / ${height}` }}
      className={`shrink-0 object-contain ${className}`}
    />
  );
}
