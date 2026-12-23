'use client';

import { saveSettings } from '@/app/admin/actions';
import type { AppSettings } from '@/lib/controls';

import { useSubmit } from './use-submit';

function Switch({ name, on, label, hint }: { name: string; on: boolean; label: string; hint: string }) {
  return (
    <label className="switch">
      <span>
        <b>{label}</b>
        <small>{hint}</small>
      </span>
      <input type="checkbox" role="switch" name={name} defaultChecked={on} />
    </label>
  );
}

type FieldProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value'> & { name: string; value: string | number | null; label: string; hint: string; unit?: string };

function Field({ name, value, label, hint, unit, ...input }: FieldProps) {
  return (
    <label className="field">
      <span>{label}</span>
      <span className="pair">
        <input name={name} defaultValue={value ?? ''} aria-describedby={`${name}-hint`} autoComplete="off" {...input} />
        {unit && <span className="unit">{unit}</span>}
      </span>
      <small id={`${name}-hint`}>{hint}</small>
    </label>
  );
}

const inMB = (bytes: number) => +(bytes / 1024 ** 2).toFixed(2);

export function SettingsForm({ settings: s, version }: { settings: AppSettings; version: string | null }) {
  const { state, onSubmit, pending } = useSubmit(saveSettings, {});
  return (
    <form className="settings" onSubmit={onSubmit}>
      <section>
        <h2>Who can get in</h2>
        <Switch name="signupsOpen" on={s.signupsOpen} label="Sign-ups" hint="New people can create an account. When this is off, only the users you already have can sign in." />
        <Switch name="maintenanceOn" on={s.maintenanceOn} label="Maintenance mode" hint="Closes the app for everyone. They see the message below instead. Nothing is deleted." />
        <Field name="maintenanceMessage" value={s.maintenanceMessage} label="Maintenance message" hint="Leave it empty for the standard text: “We’re working on khairibo and will be back soon.”" maxLength={300} />
      </section>

      <section>
        <h2>Features</h2>
        <Switch name="assistantOn" on={s.assistantOn} label="AI assistant" hint="People can ask questions about their files. Turning it off also stops what the AI costs you." />
        <Switch name="scanOn" on={s.scanOn} label="Scan" hint="People can turn a photo of a paper into text. This uses the AI too." />
      </section>

      <section>
        <h2>App update</h2>
        <Switch name="updateOn" on={s.updateOn} label="Tell people to update" hint={version ? `The website has version ${version}. Anyone with an older one sees “New version ready” with a download button.` : 'The website has no app to download yet, so nobody sees anything.'} />
        <Switch name="updateRequired" on={s.updateRequired} label="Update is required" hint="People with an older version can’t use the app until they update. Use this only when the old version no longer works." />
        <Field name="updateNotes" value={s.updateNotes} label="What’s new" hint="Shown with the update, for example “New design and faster sign-in.” Leave it empty to show none." maxLength={300} />
      </section>

      <section>
        <h2>Message to everyone</h2>
        <Field name="announcement" value={s.announcement} label="Announcement" hint="Shown at the top of Home in the app. Leave it empty to show nothing." maxLength={200} />
        <Field name="announcementUrl" value={s.announcementUrl} label="Link" hint="Opens when someone taps the announcement, for example the page with a new version." inputMode="url" placeholder="https://" maxLength={500} />
      </section>

      <section>
        <h2>Limits</h2>
        <Field name="defaultStorageQuota" value={inMB(s.defaultStorageQuota)} unit="MB" label="Storage for new users" hint="People who already have an account keep their own limit. You can change that on their page." inputMode="decimal" className="short" />
        <Field name="totalStorage" value={s.totalStorage === null ? null : inMB(s.totalStorage)} unit="MB" label="Storage for everyone together" hint="When all files together reach this, nobody can add more. Keep it well under the size of your database plan. Leave it empty for no limit." inputMode="decimal" className="short" />
        <Field name="aiDailyLimit" value={s.aiDailyLimit} unit="questions" label="AI questions per user in 24 hours" hint="Leave it empty for no limit." inputMode="numeric" className="short" />
      </section>

      <section>
        <h2>Contact</h2>
        <Field name="supportEmail" value={s.supportEmail} label="Contact email" hint="Everyone can see this: it’s on the website and shown to people you block. Leave it empty to show none." inputMode="email" maxLength={200} />
      </section>

      <div className="save">
        <button className="btn primary" disabled={pending}>
          {pending ? 'Saving…' : 'Save changes'}
        </button>
        <p className={state.error ? 'wrong' : 'said'} role={state.error ? 'alert' : 'status'}>
          {state.error ?? state.ok}
        </p>
      </div>
    </form>
  );
}
