'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const PAGES = [
  { href: '/admin', label: 'Overview' },
  { href: '/admin/users', label: 'Users' },
  { href: '/admin/app', label: 'App control' },
  { href: '/admin/database', label: 'Database' },
  { href: '/admin/history', label: 'History' },
];

export function Nav() {
  const path = usePathname();
  return (
    <nav aria-label="Dashboard">
      {PAGES.map(({ href, label }) => {
        const here = href === '/admin' ? path === href : path.startsWith(href);
        return (
          <Link key={href} href={href} aria-current={here ? 'page' : undefined}>
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
