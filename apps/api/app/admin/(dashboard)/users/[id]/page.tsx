import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { blockUser, deleteUser, signOutUser, unblockUser } from '@/app/admin/actions';
import { ActionButton } from '@/components/admin/action-button';
import { ago, plural, StorageMeter } from '@/components/admin/bits';
import { LocalTime } from '@/components/admin/local-time';
import { DatabaseProblem } from '@/components/admin/problem';
import { StorageForm } from '@/components/admin/storage-form';
import { getUser, getUserActivity, load } from '@/lib/admin/data';
import { requireAdmin } from '@/lib/admin/session';

export const metadata: Metadata = { title: 'User' };

const ACTION_LABEL: Record<string, string> = {
  file_upload: 'Added a file',
  file_delete: 'Deleted a file',
  note_created: 'Created a note',
  assistant_reply: 'Asked the assistant',
};

export default async function UserPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const { data, problem } = await load(async () => {
    const user = await getUser(id);
    return user && { user, activity: await getUserActivity(user.id) };
  });
  if (problem) return <DatabaseProblem problem={problem} />;
  if (!data) notFound();

  const { user, activity } = data;
  return (
    <>
      <Link href="/admin/users" className="back">
        All users
      </Link>
      <h1>
        {user.displayName || user.email} {user.blockedAt && <span className="tag">Blocked</span>}
      </h1>
      <p className="under">
        {user.displayName && <>{user.email}. </>}
        Joined {ago(user.createdAt)}. {user.lastSeenAt ? `Last seen ${ago(user.lastSeenAt)}.` : 'Not seen yet.'}
      </p>

      <dl className="figures">
        <div>
          <dt>Files</dt>
          <dd>{user.files.toLocaleString('en')}</dd>
        </div>
        <div>
          <dt>Notes</dt>
          <dd>{user.notes.toLocaleString('en')}</dd>
        </div>
        <div>
          <dt>AI questions</dt>
          <dd>{user.questions.toLocaleString('en')}</dd>
        </div>
        <div>
          <dt>Phones signed in</dt>
          <dd>{activity.sessions.length}</dd>
        </div>
      </dl>

      <div className="split">
        <section className="panel">
          <h2>Storage</h2>
          <StorageMeter used={user.storageUsed} limit={user.storageQuota} />
          <StorageForm id={user.id} limit={user.storageQuota} />
        </section>

        <section className="panel">
          <h2>Access</h2>
          <div className="act">
            <p>Signs this person out on every phone. They can sign in again with a new code.</p>
            <ActionButton id={user.id} action={signOutUser} label="Sign out everywhere" title={`Sign out ${user.email}?`} text="Every phone they use goes back to the sign-in screen. Their files and notes stay." />
          </div>
          {user.blockedAt ? (
            <div className="act">
              <p>Blocked {ago(user.blockedAt)}. Their files and notes are still here.</p>
              <ActionButton key="unblock" id={user.id} action={unblockUser} label="Unblock" title={`Unblock ${user.email}?`} text="They can sign in and use the app again, with everything they had." />
            </div>
          ) : (
            <div className="act">
              <p>Signs them out and stops them from signing in. Their files and notes stay, and you can undo it.</p>
              <ActionButton key="block" id={user.id} action={blockUser} label="Block" danger title={`Block ${user.email}?`} text="They are signed out now and can’t sign in until you unblock them. The app tells them the account is blocked." />
            </div>
          )}
          <div className="act">
            <p>Deletes the account with all its files, notes and chats. This can’t be undone.</p>
            <ActionButton
              id={user.id}
              action={deleteUser}
              label="Delete account"
              danger
              title={`Delete ${user.email}?`}
              text={`This removes ${plural(user.files, 'file')}, ${plural(user.notes, 'note')} and every chat for good. Nobody can bring them back.`}
              typed={user.email}
            />
          </div>
        </section>
      </div>

      <section>
        <h2>Last things they did</h2>
        {activity.actions.length ? (
          <ul className="lines">
            {activity.actions.map((a) => (
              <li key={a.id}>
                <b>{ACTION_LABEL[a.action] ?? a.action}</b>
                <LocalTime iso={a.createdAt.toISOString()} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty">Nothing yet.</p>
        )}
        <p className="note">You see what kind of thing happened and when. The names and contents of files, notes and chats stay private.</p>
      </section>
    </>
  );
}
