const oneDecimal = (n: number) => n.toFixed(1).replace(/\.0$/, '');

/** The same text as the phone shows for the same size (apps/mobile/src/lib/format.ts). */
export function formatBytes(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${oneDecimal(bytes / 1024 ** 3)} GB`;
  if (bytes >= 1024 ** 2) return `${oneDecimal(bytes / 1024 ** 2)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${bytes} B`;
}
