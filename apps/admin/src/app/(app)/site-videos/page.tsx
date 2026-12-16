import type { Metadata } from 'next';
import type { SiteVideosView } from '@madp/contracts';
import { api } from '@/lib/api';
import { withPanel } from '@/lib/panel';
import { PageHeader } from '@/components/ui';
import { SiteVideosEditor } from './editor';

export const metadata: Metadata = { title: 'Site videos' };

export default async function SiteVideosPage() {
  return (
    <>
      <PageHeader
        eyebrow="Content"
        title="Site videos"
        description="The YouTube video on each page of the brand's website (the “Watch our videos” button and the video band), and its channel link. Every box starts with the video the website plays today. A page with no link keeps the website's own video, so nothing ever shows a broken player."
      />
      {await withPanel(async (brand) => {
        const view = await api<SiteVideosView>('/panel/site-videos');
        return <SiteVideosEditor key={`${brand}:${view.page?.version ?? 0}`} brand={brand} view={view} />;
      })}
    </>
  );
}
