import type { ReactNode } from 'react';

// A page with nothing on it but what happened and where to go next.
export default function StateScreen({ sticker, title, children, actions }: {
  sticker: ReactNode;
  title: string;
  children: ReactNode;
  actions: ReactNode;
}) {
  return (
    <div className="flex flex-1 items-center justify-center p-page">
      <div className="panel flex w-full max-w-lg flex-col items-center p-panel text-center">
        {sticker}
        <h1 className="mt-group font-pixel text-pixel-1 text-white">{title}</h1>
        <p className="mt-related max-w-prose text-base text-balance text-zinc-300">{children}</p>
        <div className="mt-section flex flex-wrap justify-center gap-sibling">{actions}</div>
      </div>
    </div>
  );
}
