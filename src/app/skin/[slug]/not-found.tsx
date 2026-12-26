import Link from 'next/link';
import { QuestionMark } from 'trazo-stickers';
import StateScreen from '@/components/StateScreen';

export const metadata = { title: 'Skin not found | SkinFast' };

export default function SkinNotFound() {
  return (
    <StateScreen
      sticker={<QuestionMark size={96} />}
      title="Skin not found"
      actions={
        <>
          <Link href="/" className="primary-action">Search skins</Link>
          <Link href="/tradeups" className="secondary-action">See best trade ups</Link>
        </>
      }
    >
      This link doesn’t match any skin. Search by weapon or finish to find the one you’re after.
    </StateScreen>
  );
}
