import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';

import './globals.css';

// Archivo, the app's typeface, as one variable file: every weight and width.
const archivo = localFont({
  src: './fonts/archivo-latin.woff2',
  weight: '100 900',
  declarations: [{ prop: 'font-stretch', value: '62% 125%' }],
  variable: '--font-archivo',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'evday by khairibo',
  description: 'Files, notes and an assistant that reads them, in one app for Android.',
};

export const viewport: Viewport = { themeColor: '#121212' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={archivo.variable}>
      <body>{children}</body>
    </html>
  );
}
