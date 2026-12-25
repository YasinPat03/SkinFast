import Link from 'next/link';

export default function SkinNotFound() {
  return (
    <div className="flex flex-col flex-1 items-center justify-center px-page py-region text-center">
      <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">Skin Not Found</h1>
      <Link
        href="/"
        className="mt-section secondary-action"
      >
        Back to Search
      </Link>
    </div>
  );
}
