import Link from 'next/link';
import { QuestionMark } from 'trazo-stickers';
import StateScreen from '@/components/StateScreen';

export const metadata = { title: 'Page not found | SkinFast' };

export default function NotFound() {
  return (
    <StateScreen
      sticker={<QuestionMark size={96} />}
      title="Page not found"
      actions={
        <>
          <Link href="/" className="primary-action">Search skins</Link>
          <Link href="/tradeups" className="secondary-action">See best trade ups</Link>
        </>
      }
    >
      Nothing lives at this address. It may have moved, or the link may be missing a piece.
    </StateScreen>
  );
}
