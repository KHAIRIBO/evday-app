import type { Metadata } from 'next';
import Image from 'next/image';
import { redirect } from 'next/navigation';

import icon from '@/app/icon.png';
import { DatabaseProblem } from '@/components/admin/problem';
import { getOverview, load } from '@/lib/admin/data';
import { adminEmails, currentAdmin } from '@/lib/admin/session';

import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Sign in' };
export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  if (await currentAdmin()) redirect('/admin');
  const { problem } = await load(getOverview); // the code is kept in the database, so without one there's no way in

  return (
    <main className="login">
      <Image src={icon} alt="" width={56} height={56} />
      <h1>khairibo dashboard</h1>
      {!adminEmails().length ? (
        <section className="problem">
          <h2>Nobody is the admin yet</h2>
          <p>
            Stop the server and run <code>pnpm db:setup</code> in the project folder. It connects the database and asks for your email address. Then start the server
            again.
          </p>
          <p>
            Or add it yourself, in <code>apps/api/.env</code>: <code>ADMIN_EMAILS=you@example.com</code>
          </p>
        </section>
      ) : problem ? (
        <DatabaseProblem problem={problem} />
      ) : (
        <LoginForm />
      )}
    </main>
  );
}
