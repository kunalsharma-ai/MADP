import { redirect } from 'next/navigation';

/** The old address, kept for bookmarks. */
export default function AdminsPage() {
  redirect('/users');
}
