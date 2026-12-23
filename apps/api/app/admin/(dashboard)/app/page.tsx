import type { Metadata } from 'next';

import { DatabaseProblem } from '@/components/admin/problem';
import { SettingsForm } from '@/components/admin/settings-form';
import { getOverview, load } from '@/lib/admin/data';
import { requireAdmin } from '@/lib/admin/session';
import { forgetControls, getSettings } from '@/lib/controls';

export const metadata: Metadata = { title: 'App control' };

export default async function AppControlPage() {
  await requireAdmin();
  const { data: settings, problem } = await load(async () => {
    // Someone may have changed them from another server or in Supabase: show what's really stored.
    forgetControls();
    // Without the dashboard's tables getSettings() falls back to defaults that can't be saved, so ask for those too.
    const [current] = await Promise.all([getSettings(), getOverview()]);
    return current;
  });
  return (
    <>
      <h1>App control</h1>
      <p className="under">What you save here changes the app on every phone. No new version is needed.</p>
      {problem ? <DatabaseProblem problem={problem} /> : <SettingsForm settings={settings} />}
    </>
  );
}
