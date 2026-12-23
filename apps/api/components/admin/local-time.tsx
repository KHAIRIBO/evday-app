'use client';

import { useEffect, useState } from 'react';

/** The reader's own date and time: the server may run in another time zone. */
export function LocalTime({ iso }: { iso: string }) {
  const [text, setText] = useState(iso.slice(0, 10));
  useEffect(() => setText(new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })), [iso]);
  return <time dateTime={iso}>{text}</time>;
}
