import type { Metadata } from 'next';
import { EntryScreen } from '../../entry-screen';

export const metadata: Metadata = { title: 'Entry' };

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return <EntryScreen path="/languages/content" params={params} />;
}
