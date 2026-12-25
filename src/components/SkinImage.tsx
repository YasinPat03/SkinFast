// Item art comes from public CDNs at one size. It is shown as is rather than
// through next/image, whose optimizer is billed per source image.
export default function SkinImage({ src, alt = '', width, height, eager = false, className = '' }: {
  src: string | null;
  // Leave empty when the name is written next to the picture.
  alt?: string;
  width: number;
  height: number;
  eager?: boolean;
  className?: string;
}) {
  // Keep the space so names in a list stay lined up.
  if (!src) return <span aria-hidden className={`shrink-0 ${className}`} style={{ width, height }} />;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      width={width}
      height={height}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      // Not every picture has these proportions; without this, rows grow as they load.
      style={{ aspectRatio: `${width} / ${height}` }}
      className={`shrink-0 object-contain ${className}`}
    />
  );
}
