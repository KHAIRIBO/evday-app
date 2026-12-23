import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import type { NextConfig } from 'next';

// The app the website offers. Its size is read here because a hosted server
// can't look inside public/ while it runs.
const apk = statSync(path.join(__dirname, 'public/khairibo.apk'), { throwIfNoEntry: false });
// Which version that APK is. Phones with a lower build get told about it.
const info = path.join(__dirname, 'public/khairibo.json');
const newest: { version: string; build: number } | null = apk && existsSync(info) ? JSON.parse(readFileSync(info, 'utf8')) : null;

const nextConfig: NextConfig = {
  env: {
    APK_BYTES: apk ? String(apk.size) : '',
    APK_VERSION: newest?.version ?? '',
    APK_BUILD: newest ? String(newest.build) : '',
  },
  // Next's own badge covers "Sign out" in the dashboard.
  devIndicators: false,
  // Pin the workspace root: a stray package-lock.json elsewhere on this
  // machine otherwise makes Next.js guess wrong.
  outputFileTracingRoot: path.join(__dirname, '../..'),
  // TODO: allow the mobile dev origin once CORS rules land in middleware.ts
};

export default nextConfig;
