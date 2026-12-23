import type { Metadata } from 'next';

import { DatabaseProblem } from '@/components/admin/problem';
import { getDatabase, load, projectRef } from '@/lib/admin/data';
import { requireAdmin } from '@/lib/admin/session';
import { formatBytes } from '@/lib/format';

export const metadata: Metadata = { title: 'Database' };

const WHAT: Record<string, string> = {
  activity_logs: 'What people did and when',
  admin_log: 'Changes made in this dashboard',
  ai_conversations: 'Chats with the assistant',
  ai_messages: 'Questions and answers',
  app_settings: 'What you set in App control',
  auth_sessions: 'Phones that are signed in',
  email_verifications: 'Sign-in codes that were sent',
  files: 'Files people uploaded',
  folders: 'Folders',
  notes: 'Notes',
  ocr_results: 'Text from scanned papers',
  profiles: 'Users',
};

export default async function DatabasePage() {
  await requireAdmin();
  const { data, problem } = await load(getDatabase);
  const ref = projectRef();
  const project = ref && `https://supabase.com/dashboard/project/${ref}`;
  const used = data?.tables.filter((t) => WHAT[t.name]);
  const others = data?.tables.filter((t) => !WHAT[t.name]);

  return (
    <>
      <h1>Database</h1>
      {problem ? (
        <DatabaseProblem problem={problem} />
      ) : (
        <p className="under">Connected. The tables take up {formatBytes(data.bytes)}, without the uploaded files.</p>
      )}
      {project && (
        <p className="links">
          <a className="btn" href={project} target="_blank" rel="noreferrer">
            Open in Supabase
          </a>
          <a className="btn" href={`${project}/editor`} target="_blank" rel="noreferrer">
            Tables
          </a>
          <a className="btn" href={`${project}/storage/buckets/files`} target="_blank" rel="noreferrer">
            Uploaded files
          </a>
        </p>
      )}
      {used && others && (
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
              {[...used, ...others].map((t) => (
                <tr key={t.name}>
                  <th scope="row">
                    {t.name}
                    <span className="narrow">{WHAT[t.name] ?? 'Not used by the app yet'}</span>
                  </th>
                  <td className="wide">{WHAT[t.name] ?? 'Not used by the app yet'}</td>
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
