import { File, FileMode } from 'expo-file-system';
import { Platform } from 'react-native';

import type { CreateFileInputT, FileRecordT, StartUploadInputT, UpdateFileInputT } from '@workspace/shared/schema';

import { getServerUrl } from '@/lib/server';

import { ApiError, request, requestPage } from './client';

export const filesApi = {
  list: (opts: { cursor?: string; folderId?: string; favorite?: boolean; type?: string; search?: string } = {}) => {
    const params = new URLSearchParams();
    if (opts.cursor) params.set('cursor', opts.cursor);
    if (opts.folderId) params.set('folderId', opts.folderId);
    if (opts.favorite) params.set('favorite', 'true');
    if (opts.type) params.set('type', opts.type);
    if (opts.search) params.set('search', opts.search);
    const qs = params.toString();
    return requestPage<FileRecordT>(`/api/files${qs ? `?${qs}` : ''}`);
  },
  get: (id: string) => request<FileRecordT>(`/api/files/${id}`),
  update: (id: string, patch: UpdateFileInputT) =>
    request<FileRecordT>(`/api/files/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  remove: (id: string) => request<void>(`/api/files/${id}`, { method: 'DELETE' }),
  /** An address that an image, a player or a download can open for an hour. */
  signedUrl: async (id: string) => {
    const { url } = await request<{ url: string }>(`/api/files/${id}/signed-url`);
    return { url: getServerUrl() + url };
  },
};

// Enough for one part of 2 MB on a slow mobile connection.
const PART_TIMEOUT_MS = 120_000;
const TRIES = 4;

/** A phone often loses its connection for a moment, so a request that got no answer is sent again. */
async function untilAnswered<T>(send: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await send();
    } catch (error) {
      const noAnswer = error instanceof ApiError && error.status === 0;
      if (!noAnswer || attempt === TRIES) throw error;
      await new Promise((resolve) => setTimeout(resolve, attempt * 2000));
    }
  }
}

interface Source {
  size: number;
  read: (start: number, length: number) => Blob | Uint8Array<ArrayBuffer>;
  close: () => void;
}

/** Reads a file piece by piece, so a long video never has to fit in memory. */
async function openSource(uri: string): Promise<Source> {
  if (Platform.OS === 'web') {
    const blob = await fetch(uri).then((response) => response.blob());
    return { size: blob.size, read: (start, length) => blob.slice(start, start + length), close: () => {} };
  }
  const handle = new File(uri).open(FileMode.ReadOnly);
  return {
    size: handle.size ?? 0,
    read: (start, length) => {
      handle.offset = start;
      return handle.readBytes(length);
    },
    close: () => handle.close(),
  };
}

/** Sends a file to the server in parts (see StartUploadInput in the shared schema). `onProgress` gets 0..1. */
export async function uploadFile(
  uri: string,
  name: string,
  mimeType: string,
  folderId: string | null,
  onProgress?: (progress: number) => void,
): Promise<FileRecordT> {
  const source = await openSource(uri);
  const { size } = source;
  try {
    const start: StartUploadInputT = { name, mimeType, size };
    const { id: uploadId, partSize } = await request<{ id: string; partSize: number }>('/api/files/uploads', {
      method: 'POST',
      body: JSON.stringify(start),
    });
    try {
      for (let sent = 0; sent < size; sent += partSize) {
        const body = source.read(sent, Math.min(partSize, size - sent));
        const part = { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body };
        await untilAnswered(() => request<void>(`/api/files/uploads/${uploadId}/${sent / partSize}`, part, PART_TIMEOUT_MS));
        onProgress?.(Math.min(1, (sent + partSize) / size));
      }
      const file: CreateFileInputT = { uploadId, folderId };
      return await untilAnswered(() => request<FileRecordT>('/api/files', { method: 'POST', body: JSON.stringify(file) }));
    } catch (error) {
      // Frees the space at once; without this the server does it after an hour.
      request<void>(`/api/files/uploads/${uploadId}`, { method: 'DELETE' }).catch(() => {});
      throw error;
    }
  } finally {
    source.close();
  }
}
