import type { Metadata } from 'next';

import { DatabaseProblem } from '@/components/admin/problem';
import { getDatabase, isAtAiven, load } from '@/lib/admin/data';
import { requireAdmin } from '@/lib/admin/session';
import { formatBytes } from '@/lib/format';

export const metadata: Metadata = { title: 'Database' };

const WHAT: Record<string, string> = {
  users: 'Users',
  files: 'Names and sizes of uploaded files',
  file_parts: 'What is in the uploaded files, in parts of 2 MB',
  folders: 'Folders',
  notes: 'Notes',
  conversations: 'Chats with the assistant',
  messages: 'Questions and answers',
  activity: 'What people did and when',
  sessions: 'Phones that are or were signed in',
  codes: 'Sign-in codes that were sent',
  app_settings: 'What you set in App control',
  admin_log: 'Changes made in this dashboard',
};

export default async function DatabasePage() {
  await requireAdmin();
  const { data, problem } = await load(getDatabase);

  return (
    <>
      <h1>Database</h1>
      {problem ? (
        <DatabaseProblem problem={problem} />
      ) : (
        <p className="under">Connected. The database takes up {formatBytes(data.bytes)}, with the uploaded files.</p>
      )}
      {isAtAiven() && (
        <p className="links">
          <a className="btn" href="https://console.aiven.io" target="_blank" rel="noreferrer">
            Open Aiven
          </a>
        </p>
      )}
      {data && (
        <div className="scroll">
          <table className="tables">
            <thead>
              <tr>
                <th scope="col">Table</th>
                <th scope="col" className="wide">
                  What’s in it
                </th>
                <th scope="col" className="r">
                  Rows
                </th>
                <th scope="col" className="r">
                  Size
                </th>
              </tr>
            </thead>
            <tbody>
              {data.tables.map((t) => (
                <tr key={t.name}>
                  <th scope="row">
                    {t.name}
                    <span className="narrow">{WHAT[t.name]}</span>
                  </th>
                  <td className="wide">{WHAT[t.name]}</td>
                  <td className="r">{t.rows.toLocaleString('en')}</td>
                  <td className="r">{formatBytes(t.bytes)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
