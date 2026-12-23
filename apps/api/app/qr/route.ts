import { createSocket } from 'node:dgram';

import type { NextRequest } from 'next/server';
import qrcode from 'qrcode-generator';

export const dynamic = 'force-dynamic';

/**
 * The address of this computer on the network it's using. A phone can't open
 * "localhost". Connecting a UDP socket sends nothing: it only makes the system
 * choose between its networks (Wi-Fi, cable, a hotspot, virtual ones).
 */
function networkAddress() {
  return new Promise<string | null>((resolve) => {
    const socket = createSocket('udp4');
    const finish = (address: string | null) => {
      socket.close();
      resolve(address);
    };
    socket.once('error', () => finish(null));
    socket.connect(53, '1.1.1.1', () => finish(socket.address().address));
  });
}

/** A QR code with the address of this website, so a computer's visitor can open it on their phone. */
export async function GET(req: NextRequest) {
  const url = new URL('/', `${req.headers.get('x-forwarded-proto') ?? 'http'}://${req.headers.get('x-forwarded-host') ?? req.headers.get('host')}`);
  if (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) url.hostname = (await networkAddress()) ?? url.hostname;

  const code = qrcode(0, 'M');
  code.addData(url.href);
  code.make();
  const size = code.getModuleCount();
  let path = '';
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) if (code.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`;
  }

  return new Response(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><path fill="#131313" d="${path}"/></svg>`,
    { headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' } },
  );
}
