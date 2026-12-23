import Image from 'next/image';
import Link from 'next/link';

import { signOut } from '@/app/admin/actions';
import icon from '@/app/icon.png';
import { Nav } from '@/components/admin/nav';
import { requireAdmin } from '@/lib/admin/session';

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const me = await requireAdmin();
  return (
    <div className="shell">
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="side">
        <Link href="/admin" className="brand">
          <Image src={icon} alt="" width={32} height={32} />
          <span>
            evday <small>by khairibo</small>
          </span>
        </Link>
        <Nav />
        <form action={signOut} className="me">
          <span title={me}>{me}</span>
          <button className="linkish">Sign out</button>
        </form>
      </header>
      <main id="main">{children}</main>
    </div>
  );
}
