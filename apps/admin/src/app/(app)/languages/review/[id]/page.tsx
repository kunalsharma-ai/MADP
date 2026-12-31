import type { Metadata } from 'next';
import { EntryScreen } from '../../entry-screen';

export const metadata: Metadata = { title: 'Check an entry' };

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return <EntryScreen path="/languages/review" params={params} />;
}
