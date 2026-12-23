import * as Sharing from 'expo-sharing';
// /legacy has the functions of before the File class, such as downloadAsync.
import * as FileSystem from 'expo-file-system/legacy';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { filesApi } from '@/api/files';
import { showActionSheet } from '@/components/ui/action-sheet';
import { showDialog } from '@/components/ui/dialog';
import type { FileRecordT } from '@workspace/shared/schema';

export async function shareFile(file: FileRecordT) {
  try {
    const { url } = await filesApi.signedUrl(file.id);
    const canShare = await Sharing.isAvailableAsync();
    if (!canShare) {
      showDialog('Sharing unavailable', 'This device can’t open the share sheet.');
      return;
    }
    const localPath = `${FileSystem.cacheDirectory}${encodeURIComponent(file.name.replace(/[/\\:*?"<>|]/g, '_'))}`;
    const { uri } = await FileSystem.downloadAsync(url, localPath);
    await Sharing.shareAsync(uri, { mimeType: file.mimeType });
  } catch (e) {
    showDialog('Share failed', e instanceof Error ? e.message : 'Could not share this file');
  }
}

/**
 * Favorite/share/delete, shared by the Files list (long-press) and the
 * file viewer screen (kebab button) — one real implementation instead of
 * two copies that could drift.
 */
export function useFileActions(onDeleted?: () => void) {
  const qc = useQueryClient();

  const toggleFavorite = useMutation({
    mutationFn: ({ id, isFavorite }: { id: string; isFavorite: boolean }) => filesApi.update(id, { isFavorite }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['files'] }),
    onError: (e) => showDialog('Couldn’t update the file', e.message),
  });

  const deleteFile = useMutation({
    mutationFn: (id: string) => filesApi.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['files'] });
      qc.invalidateQueries({ queryKey: ['analytics'] });
      qc.invalidateQueries({ queryKey: ['activity'] });
      onDeleted?.();
    },
    onError: (e) => showDialog('Couldn’t delete the file', e.message),
  });

  function openActions(file: FileRecordT) {
    showActionSheet(file.name, [
      {
        label: file.isFavorite ? 'Remove from favorites' : 'Add to favorites',
        onPress: () => toggleFavorite.mutate({ id: file.id, isFavorite: !file.isFavorite }),
      },
      { label: 'Share', onPress: () => shareFile(file) },
      {
        label: 'Delete',
        destructive: true,
        onPress: () =>
          showDialog('Delete file?', `“${file.name}” will be deleted. This can’t be undone.`, [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Delete', style: 'destructive', onPress: () => deleteFile.mutate(file.id) },
          ]),
      },
    ]);
  }

  return { openActions, toggleFavorite, deleteFile };
}
