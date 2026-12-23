'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';

const PAGES = [
  { href: '/admin', label: 'Overview' },
  { href: '/admin/users', label: 'Users' },
  { href: '/admin/app', label: 'App control' },
  { href: '/admin/database', label: 'Database' },
  { href: '/admin/history', label: 'History' },
];

export function Nav() {
  const path = usePathname();
  const nav = useRef<HTMLElement>(null);

  // On a phone the menu is a row that scrolls sideways; bring the current page into it.
  useEffect(() => {
    const here = nav.current?.querySelector<HTMLElement>('[aria-current]');
    if (nav.current && here) nav.current.scrollLeft = here.offsetLeft - (nav.current.clientWidth - here.offsetWidth) / 2;
  }, [path]);

  return (
    <nav aria-label="Dashboard" ref={nav}>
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
