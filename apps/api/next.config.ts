import { statSync } from 'node:fs';
import path from 'node:path';
import type { NextConfig } from 'next';

// The app the website offers. Its size is read here because a hosted server
// can't look inside public/ while it runs.
const apk = statSync(path.join(__dirname, 'public/khairibo.apk'), { throwIfNoEntry: false });

const nextConfig: NextConfig = {
  env: { APK_BYTES: apk ? String(apk.size) : '' },
  // Next's own badge covers "Sign out" in the dashboard.
  devIndicators: false,
  // Pin the workspace root: a stray package-lock.json elsewhere on this
  // machine otherwise makes Next.js guess wrong.
  outputFileTracingRoot: path.join(__dirname, '../..'),
  // TODO: allow the mobile dev origin once CORS rules land in middleware.ts
};

export default nextConfig;
