import type { Metadata, Viewport } from 'next';
import Image, { type StaticImageData } from 'next/image';

import type { AppSettings } from '@/lib/controls';
import { formatBytes } from '@/lib/format';

import icon from './icon.png';
import assistant from './shots/assistant.webp';
import calculator from './shots/calculator.webp';
import files from './shots/files.webp';
import home from './shots/home.webp';
import lock from './shots/lock.webp';
import notes from './shots/notes.webp';
import scan from './shots/scan.webp';
import './site.css';

export const metadata: Metadata = {
  title: 'evday by khairibo: files, notes and an assistant for Android',
  description: 'Keep your files and notes in one Android app, scan papers into text, and ask an assistant about any of them.',
};

export const viewport: Viewport = { themeColor: '#d8f34a' };

// What the owner sets in the dashboard shows up here within a minute.
export const revalidate = 60;

/** Null when the database can't be reached: the page and the download have to work without it. */
async function ownerSettings(): Promise<AppSettings | null> {
  try {
    const { getSettings } = await import('@/lib/controls');
    return await Promise.race([getSettings(), new Promise<null>((done) => setTimeout(done, 3000, null))]);
  } catch {
    return null;
  }
}

function Download({ bytes }: { bytes: number }) {
  if (!bytes) return <p className="none">The app isn’t here to download yet. Come back soon.</p>;
  return (
    <div className="get">
      <a className="button" href="/evday.apk" download>
        Download for Android
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 4v11m0 0 5-5m-5 5-5-5M5 20h14" />
        </svg>
      </a>
      <p>{formatBytes(bytes)}, for Android 7 or newer</p>
    </div>
  );
}

/** `from`: which part of the tall screenshot shows, from 0% (its top) to 100% (its bottom). */
const FEATURES: { shot: StaticImageData; alt: string; name: string; text: string; from?: string }[] = [
  { shot: files, alt: 'The Files screen with documents, photos and recordings', name: 'Files', text: 'Keep papers, photos, videos and recordings together. Sort them into folders and find them by name.' },
  { shot: scan, alt: 'The text of a photographed letter, ready to save', name: 'Scan', text: 'Take a photo of a paper and get its text. Save it as a note with one tap.', from: '50%' },
  { shot: assistant, alt: 'A question about a contract and the assistant’s answer', name: 'Assistant', text: 'Attach a file and ask about it. Copy the answer or keep it as a note.' },
  { shot: notes, alt: 'The Notes screen with a pinned note on top', name: 'Notes', text: 'Write, and it saves by itself. Pin the notes you need most.' },
  { shot: calculator, alt: 'The calculator with a sum on the display', name: 'Calculator', text: 'Quick sums without leaving the app. Tap the clock to see the last ones.', from: '58%' },
  { shot: lock, alt: 'The lock screen with a number pad', name: 'Lock', text: 'Open the app with a 4-digit passcode, your fingerprint or your face.', from: '100%' },
];

export default async function HomePage() {
  const settings = await ownerSettings();
  const bytes = Number(process.env.APK_BYTES);
  const contact = settings?.supportEmail;

  return (
    <div className="site">
      {settings?.maintenanceOn && (
        <p className="notice">
          The app is closed for maintenance right now. {settings.maintenanceMessage ?? 'It will be back soon.'}
        </p>
      )}

      <header className="wrap top">
        <span className="brand">
          <Image src={icon} alt="" width={40} height={40} priority />
          <span>
            evday <small>by khairibo</small>
          </span>
        </span>
        <a href="#install">How to install</a>
      </header>

      <main>
        <section className="wrap hero">
          <h1>
            <span className="files">Your files,</span> <span className="notes">your notes and</span>{' '}
            <span className="reads">
              <span>an assistant</span> <span>that reads them.</span>
            </span>
          </h1>
          <div className="intro">
            <p>evday keeps them in one app on your phone. Sign in with your email. There is no password to remember.</p>
            <Download bytes={bytes} />
            {settings && !settings.signupsOpen && <p>New sign-ups are closed right now. If you have an account, you can still log in.</p>}
          </div>
          {bytes > 0 && (
            <div className="scan">
              {/* eslint-disable-next-line @next/next/no-img-element -- drawn by /qr for the address the visitor is on */}
              <img src="/qr" alt="QR code with the address of this page" width={132} height={132} loading="lazy" />
              <p>On a computer? Point your phone’s camera here to open this page on it.</p>
            </div>
          )}
          <div className="phone">
            <Image src={home} alt="The Home screen with the weather, quick actions and storage" priority unoptimized />
          </div>
        </section>

        <section className="wrap inside">
          <h2>What’s in the app</h2>
          <ul>
            {FEATURES.map((f) => (
              <li key={f.name}>
                <Image src={f.shot} alt={f.alt} style={{ objectPosition: `50% ${f.from ?? '0%'}` }} unoptimized />
                <h3>{f.name}</h3>
                <p>{f.text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="dark" id="install">
          <div className="wrap">
            <h2>Put it on your phone</h2>
            <ol>
              <li>
                <h3>Download it</h3>
                <p>Open this page on your phone and tap Download for Android.</p>
              </li>
              <li>
                <h3>Allow it</h3>
                <p>
                  Open the downloaded file. Android asks first, because the app comes from this page and not from the Play Store. Tap Settings and turn on “Allow from
                  this source”.
                </p>
              </li>
              <li>
                <h3>Sign in</h3>
                <p>Go back, tap Install and open evday. Type your email, then the 6-digit code you get.</p>
              </li>
            </ol>
            <Download bytes={bytes} />

            <div className="facts">
              <h2>What happens to your files</h2>
              <div>
                <p>Files and notes are stored on evday’s server under your account, so they are still there when you change phones. Other users can’t open them.</p>
                <p>Questions for the assistant, the files you attach to them and the papers you scan are sent to an AI service, which reads them to answer you.</p>
                {contact && (
                  <p>
                    For help, or to have your account and everything in it deleted, write to <a href={`mailto:${contact}`}>{contact}</a>.
                  </p>
                )}
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
