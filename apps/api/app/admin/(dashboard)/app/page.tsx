import type { Metadata } from 'next';

import { DatabaseProblem } from '@/components/admin/problem';
import { SettingsForm } from '@/components/admin/settings-form';
import { load } from '@/lib/admin/data';
import { requireAdmin } from '@/lib/admin/session';
import { newestApk, readSettings } from '@/lib/controls';

export const metadata: Metadata = { title: 'App control' };

export default async function AppControlPage() {
  await requireAdmin();
  const { data: settings, problem } = await load(readSettings);
  return (
    <>
      <h1>App control</h1>
      <p className="under">What you save here changes the app on every phone. No new version is needed.</p>
      {problem ? <DatabaseProblem problem={problem} /> : <SettingsForm settings={settings} version={newestApk?.version ?? null} />}
    </>
  );
}
