import Link from 'next/link';

export default function SkinNotFound() {
  return (
    <div className="flex flex-col flex-1 items-center justify-center px-4 py-12 gap-4 text-center">
      <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">Skin Not Found</h1>
      <p className="text-zinc-400">The skin you&apos;re looking for doesn&apos;t exist in our database.</p>
      <Link
        href="/"
        className="mt-2 secondary-action"
      >
        Back to Search
      </Link>
    </div>
  );
}
