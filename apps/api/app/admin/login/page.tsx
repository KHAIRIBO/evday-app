import type { Metadata } from 'next';
import Image from 'next/image';
import { redirect } from 'next/navigation';

import icon from '@/app/icon.png';
import { DatabaseProblem, SettingsMissing } from '@/components/admin/problem';
import { checkDatabase, load } from '@/lib/admin/data';
import { currentAdmin, missingSettings } from '@/lib/admin/session';

import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Sign in' };
export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  if (await currentAdmin()) redirect('/admin');
  const missing = missingSettings();
  // The code is kept in the database, so without one there's no way in.
  const { problem } = missing.length ? {} : await load(checkDatabase);

  return (
    <main className="login">
      <Image src={icon} alt="" width={56} height={56} />
      <h1>khairibo dashboard</h1>
      {missing.length ? (
        <SettingsMissing names={missing} />
      ) : problem ? (
        <DatabaseProblem problem={problem} />
      ) : (
        <LoginForm />
      )}
    </main>
  );
}
