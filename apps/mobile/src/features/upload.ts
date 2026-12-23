import { useMutation, useQueryClient } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Linking, Platform } from 'react-native';

import { uploadFile } from '@/api/files';
import { showDialog } from '@/components/ui/dialog';

export interface PickedAsset {
  uri: string;
  name: string;
  mimeType: string;
}

function extensionFor(mimeType: string): string {
  const sub = mimeType.split('/')[1];
  return sub ? sub.split('+')[0] : 'dat';
}

/** "Photo 2026-12-23 14.05.32.jpeg": something a person can find again in a list. */
export function datedName(kind: string, mimeType: string): string {
  const now = new Date();
  const two = (n: number) => String(n).padStart(2, '0');
  const date = [now.getFullYear(), two(now.getMonth() + 1), two(now.getDate())].join('-');
  const time = [two(now.getHours()), two(now.getMinutes()), two(now.getSeconds())].join('.');
  return `${kind} ${date} ${time}.${extensionFor(mimeType)}`;
}

// The camera names its photos with a random id.
const RANDOM_NAME = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/i;

function fromAsset(asset: ImagePicker.ImagePickerAsset): PickedAsset {
  const isVideo = asset.type === 'video';
  const mimeType = asset.mimeType ?? (isVideo ? 'video/mp4' : 'image/jpeg');
  const name = asset.fileName && !RANDOM_NAME.test(asset.fileName) ? asset.fileName : datedName(isVideo ? 'Video' : 'Photo', mimeType);
  return { uri: asset.uri, name, mimeType };
}

class PermissionError extends Error {}

/**
 * False when the person has just said no: they know, so no message is needed.
 * Throws once the phone has stopped asking, because then only its settings can undo it.
 */
export function allowed(permission: { granted: boolean; canAskAgain: boolean }, what: string): boolean {
  if (permission.granted) return true;
  if (permission.canAskAgain) return false;
  throw new PermissionError(`Allow ${what} for this app in your phone’s settings.`);
}

/** Says what went wrong, with a way to the phone's settings when that's the only fix. */
export function alertProblem(title: string, error: unknown) {
  const message = error instanceof Error ? error.message : 'Try again.';
  if (!(error instanceof PermissionError)) {
    showDialog(title, message);
    return;
  }
  showDialog(title, message, [
    { text: 'Not now', style: 'cancel' },
    { text: 'Open settings', onPress: () => void Linking.openSettings() },
  ]);
}

/**
 * Saves a just-captured photo to the device's own camera roll, in addition
 * to it being uploaded into the app — "camera saves the photo" means both,
 * not just one. Best-effort: a denied permission or save failure shouldn't
 * block the upload the user actually asked for.
 *
 * Dynamic import, not a top-level one: expo-media-library's Asset class
 * extends a native binding that doesn't exist on web, so a static import
 * throws ("Class extends value undefined") the moment this module is
 * evaluated there — which broke Metro's route-tree scan for every
 * platform, not just web, since that scan loads every screen's imports
 * eagerly. Same reason login.tsx dynamic-imports expo-local-authentication.
 */
export async function saveToDeviceLibrary(uri: string, name = `photo-${Date.now()}.jpg`): Promise<boolean> {
  if (Platform.OS === 'web') {
    try {
      const link = document.createElement('a');
      link.href = uri;
      link.download = name;
      link.click();
      return true;
    } catch {
      return false;
    }
  }

  try {
    const MediaLibrary = await import('expo-media-library');
    // Positional boolean, not { writeOnly: true } — confirmed against the
    // installed package's own .d.ts, not just the docs summary.
    const { status } = await MediaLibrary.requestPermissionsAsync(true);
    if (status !== 'granted') return false;
    await MediaLibrary.Asset.create(uri);
    return true;
  } catch {
    return false;
  }
}

/** Camera quick action — real device camera, not a placeholder. */
export async function captureFromCamera(): Promise<PickedAsset | null> {
  if (Platform.OS === 'web') {
    return captureFromWebCamera();
  }

  if (!allowed(await ImagePicker.requestCameraPermissionsAsync(), 'the camera')) return null;

  const result = await ImagePicker.launchCameraAsync({ quality: 0.85 });
  return result.canceled || !result.assets[0] ? null : fromAsset(result.assets[0]);
}

/**
 * Android may close this app's screen while the camera is open, to free
 * memory. The photo then waits here until the screen is back and asks for it.
 * When Android ends the whole app instead, the photo is gone.
 */
export async function lostPhoto(): Promise<PickedAsset | null> {
  if (Platform.OS !== 'android') return null;
  const result = await ImagePicker.getPendingResultAsync();
  return result && 'assets' in result && result.assets?.[0] ? fromAsset(result.assets[0]) : null;
}

function captureFromWebCamera(): Promise<PickedAsset | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.capture = 'environment';
    input.style.display = 'none';
    document.body.appendChild(input);

    const cleanup = () => {
      input.remove();
      input.removeEventListener('change', onChange);
      input.removeEventListener('cancel', onCancel);
    };
    const onCancel = () => {
      cleanup();
      resolve(null);
    };
    const onChange = () => {
      const file = input.files?.[0];
      cleanup();
      if (!file) {
        resolve(null);
        return;
      }

      resolve({
        uri: URL.createObjectURL(file),
        name: file.name || datedName('Photo', 'image/jpeg'),
        mimeType: file.type || 'image/jpeg',
      });
    };

    input.addEventListener('change', onChange, { once: true });
    input.addEventListener('cancel', onCancel, { once: true });
    input.click();
  });
}

/** Photos/Media quick action — real device photo library, images and videos, not just the camera. */
export async function pickFromLibrary(): Promise<PickedAsset | null> {
  // Android's picker needs no permission; iOS wants one to read original videos.
  if (Platform.OS === 'ios' && !allowed(await ImagePicker.requestMediaLibraryPermissionsAsync(), 'photos')) return null;

  // mediaTypes takes an array of MediaType strings as of this SDK — the
  // old MediaTypeOptions enum is deprecated (see AGENTS.md: verify against
  // the versioned docs, not stale training knowledge).
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], quality: 0.85 });
  return result.canceled || !result.assets[0] ? null : fromAsset(result.assets[0]);
}

/** Upload quick action — real system file/photo picker. */
export async function pickDocument(): Promise<PickedAsset | null> {
  const result = await DocumentPicker.getDocumentAsync({ multiple: false, copyToCacheDirectory: true });
  if (result.canceled || !result.assets[0]) return null;

  const asset = result.assets[0];
  return {
    uri: asset.uri,
    name: asset.name,
    mimeType: asset.mimeType ?? 'application/octet-stream',
  };
}

/** Shared mutation: upload one picked asset, invalidate every screen that shows the result. */
export function useUploadMutation() {
  const qc = useQueryClient();
  const [percent, setPercent] = useState(0);
  const upload = useMutation({
    mutationFn: ({ asset, folderId }: { asset: PickedAsset; folderId?: string | null }) => {
      setPercent(0);
      return uploadFile(asset.uri, asset.name, asset.mimeType, folderId ?? null, (sent) => setPercent(Math.round(sent * 100)));
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['files'] });
      qc.invalidateQueries({ queryKey: ['analytics'] });
      qc.invalidateQueries({ queryKey: ['activity'] });
    },
  });
  return { ...upload, status: upload.isPending ? `Uploading…${percent ? ` ${percent}%` : ''}` : null };
}
