import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { filesApi } from '@/api/files';
import { foldersApi } from '@/api/folders';
import {
  IconArrowLeft,
  IconCheck,
  IconFileText,
  IconFolder,
  IconImage,
  IconMusic,
  IconPlus,
  IconSearch,
  IconSpreadsheet,
  IconVideo,
  IconX,
} from '@/components/icon';
import { showActionSheet } from '@/components/ui/action-sheet';
import { showDialog } from '@/components/ui/dialog';
import { FilterChip } from '@/components/ui/filter-chip';
import { IconButton } from '@/components/ui/icon-button';
import { ListItem } from '@/components/ui/list-item';
import { SectionHeader } from '@/components/ui/section-header';
import { Colors, Fonts, Radii, Spacing } from '@/constants/theme';
import { useFileActions } from '@/features/file-actions';
import { alertProblem, captureFromCamera, pickDocument, pickFromLibrary, useUploadMutation, type PickedAsset } from '@/features/upload';
import { formatBytes, formatDay } from '@/lib/format';
import type { FileRecordT } from '@workspace/shared/schema';

const FILTERS = [
  { label: 'All', value: undefined },
  { label: 'Images', value: 'image' },
  { label: 'Videos', value: 'video' },
  { label: 'Docs', value: 'document' },
  { label: 'Scans', value: 'scan' },
  { label: 'Favorites', value: 'favorite' },
] as const;

function iconForFile(file: FileRecordT) {
  if (file.mimeType.startsWith('image/')) return IconImage;
  if (file.mimeType.startsWith('video/')) return IconVideo;
  if (file.mimeType.startsWith('audio/')) return IconMusic;
  if (file.mimeType.includes('spreadsheet') || file.mimeType.includes('csv')) return IconSpreadsheet;
  return IconFileText;
}

export default function FilesScreen() {
  const qc = useQueryClient();
  const router = useRouter();
  const { openActions } = useFileActions();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['value']>(undefined);
  const [selectedFolder, setSelectedFolder] = useState<{ id: string; name: string } | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const params = useLocalSearchParams<{ search?: string }>();

  // Home's search button lands here with a fresh value each time.
  useEffect(() => {
    if (params.search) setSearchOpen(true);
  }, [params.search]);

  // Ask the server once typing pauses, not on every letter.
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  function toggleSearch() {
    if (searchOpen) setSearchInput('');
    setSearchOpen(!searchOpen);
  }
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  const folders = useQuery({ queryKey: ['folders', 'root'], queryFn: () => foldersApi.list(null) });
  const files = useInfiniteQuery({
    queryKey: ['files', 'list', { filter, folder: selectedFolder?.id, search }],
    queryFn: ({ pageParam }) =>
      filesApi.list({
        cursor: pageParam,
        type: filter === 'favorite' ? undefined : filter,
        favorite: filter === 'favorite',
        folderId: selectedFolder?.id,
        search: search || undefined,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });

  const upload = useUploadMutation();

  const createFolder = useMutation({
    mutationFn: (name: string) => foldersApi.create({ name }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['folders'] });
      closeFolderBox();
    },
    onError: (e) => showDialog('Couldn’t create the folder', e.message),
  });

  const items = files.data?.pages.flatMap((p) => p.data) ?? [];
  const summary = files.data
    ? `${items.length}${files.hasNextPage ? '+' : ''} ${items.length === 1 ? 'file' : 'files'}, ${formatBytes(items.reduce((sum, f) => sum + f.size, 0))}`
    : ' ';

  async function add(pick: () => Promise<PickedAsset | null>) {
    try {
      const asset = await pick();
      if (asset) await upload.mutateAsync({ asset, folderId: selectedFolder?.id ?? null });
    } catch (e) {
      alertProblem('Couldn’t add the file', e);
    }
  }

  function openAddMenu() {
    showActionSheet(selectedFolder ? `Add to ${selectedFolder.name}` : 'Add', [
      { label: 'Upload a file', onPress: () => add(pickDocument) },
      { label: 'Choose a photo or video', onPress: () => add(pickFromLibrary) },
      { label: 'Take a photo', onPress: () => add(captureFromCamera) },
      // Folders live at the top level only, so don't offer one inside another.
      ...(selectedFolder ? [] : [{ label: 'New folder', onPress: () => setCreatingFolder(true) }]),
    ]);
  }

  function closeFolderBox() {
    setCreatingFolder(false);
    setNewFolderName('');
  }

  function submitFolder() {
    const name = newFolderName.trim();
    if (name) createFolder.mutate(name);
    else closeFolderBox();
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Files</Text>
          <Text style={styles.subtitle}>
            {upload.status ?? summary}
          </Text>
        </View>
        <View style={styles.headerActions}>
          <IconButton onPress={toggleSearch} accessibilityLabel={searchOpen ? 'Close search' : 'Search files'}>
            <IconSearch size={18} />
          </IconButton>
          <IconButton accent onPress={openAddMenu} disabled={upload.isPending} accessibilityLabel="Add">
            <IconPlus size={18} />
          </IconButton>
        </View>
      </View>

      {searchOpen && (
        <View style={styles.searchWrap}>
          <TextInput
            style={styles.searchInput}
            value={searchInput}
            onChangeText={setSearchInput}
            placeholder="Search files"
            placeholderTextColor={Colors.textGhost}
            cursorColor={Colors.lime}
            selectionHandleColor={Colors.lime}
            autoFocus
          />
        </View>
      )}

      {creatingFolder && (
        <View style={[styles.searchWrap, styles.folderRow]}>
          <TextInput
            style={[styles.searchInput, styles.folderInput]}
            value={newFolderName}
            onChangeText={setNewFolderName}
            placeholder="Folder name"
            placeholderTextColor={Colors.textGhost}
            cursorColor={Colors.lime}
            selectionHandleColor={Colors.lime}
            autoFocus
            onSubmitEditing={submitFolder}
            returnKeyType="done"
          />
          <IconButton accent onPress={submitFolder} disabled={!newFolderName.trim() || createFolder.isPending} accessibilityLabel="Create folder">
            <IconCheck size={16} color={Colors.limeText} />
          </IconButton>
          <IconButton onPress={closeFolderBox} accessibilityLabel="Cancel">
            <IconX size={16} />
          </IconButton>
        </View>
      )}

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await Promise.all([files.refetch(), folders.refetch()]);
              setRefreshing(false);
            }}
            tintColor={Colors.lime}
            colors={[Colors.limeText]}
            progressBackgroundColor={Colors.lime}
          />
        }>
        <View style={styles.chips}>
          {FILTERS.map((f) => (
            <FilterChip key={f.label} label={f.label} active={filter === f.value} onPress={() => setFilter(f.value)} />
          ))}
        </View>

        {selectedFolder && (
          <Pressable style={styles.crumb} onPress={() => setSelectedFolder(null)} hitSlop={8} accessibilityRole="button">
            <IconArrowLeft size={16} color={Colors.lime} />
            <Text style={styles.crumbText}>All files</Text>
          </Pressable>
        )}

        {!selectedFolder && !search && !filter && (
          <View>
            <SectionHeader title="Folders" />
            {folders.isLoading ? (
              <ActivityIndicator color={Colors.lime} />
            ) : folders.data?.length ? (
              <View style={styles.list}>
                {folders.data.map((f) => (
                  <ListItem
                    key={f.id}
                    icon={<IconFolder size={18} />}
                    name={f.name}
                    meta="Folder"
                    onPress={() => setSelectedFolder({ id: f.id, name: f.name })}
                  />
                ))}
              </View>
            ) : (
              <Text style={styles.emptyText}>{folders.isError ? 'Couldn’t load your folders.' : 'No folders yet. Tap + to make one.'}</Text>
            )}
          </View>
        )}

        <View>
          <SectionHeader title={selectedFolder ? selectedFolder.name : 'Files'} />
          {files.isLoading ? (
            <ActivityIndicator color={Colors.lime} />
          ) : files.isError ? (
            <View>
              <Text style={styles.emptyText}>{files.error.message}</Text>
              <Pressable onPress={() => files.refetch()}>
                <Text style={styles.retryText}>Try again</Text>
              </Pressable>
            </View>
          ) : items.length ? (
            <View style={styles.list}>
              {items.map((f) => {
                const Icon = iconForFile(f);
                return (
                  <ListItem
                    key={f.id}
                    icon={<Icon size={18} color={f.isFavorite ? Colors.limeText : Colors.text} />}
                    solid={f.isFavorite}
                    name={f.name}
                    meta={`${formatBytes(f.size)} · ${formatDay(f.createdAt)}`}
                    trailing="kebab"
                    onPress={() => router.push({ pathname: '/files/[id]', params: { id: f.id } })}
                    onLongPress={() => openActions(f)}
                    onKebabPress={() => openActions(f)}
                  />
                );
              })}
              {files.hasNextPage && (
                <Pressable onPress={() => files.fetchNextPage()} disabled={files.isFetchingNextPage} style={styles.more} accessibilityRole="button">
                  <Text style={styles.moreText}>{files.isFetchingNextPage ? 'Loading…' : 'Show more'}</Text>
                </Pressable>
              )}
            </View>
          ) : (
            <Text style={styles.emptyText}>
              {search ? `No files match “${search}”.` : filter ? 'No files of this kind yet.' : 'No files yet. Tap + to add one.'}
            </Text>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: Colors.ink,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.four - 6,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.three - 2,
  },
  title: {
    fontFamily: Fonts.extraBold,
    fontSize: 25,
    letterSpacing: -0.5,
    color: Colors.text,
  },
  subtitle: {
    fontFamily: Fonts.medium,
    fontSize: 13,
    color: Colors.textMuted,
    marginTop: 3,
  },
  headerActions: {
    flexDirection: 'row',
    gap: 8,
  },
  searchWrap: {
    paddingHorizontal: Spacing.four - 6,
    paddingBottom: Spacing.two,
  },
  searchInput: {
    height: 44,
    borderRadius: Radii.lg,
    backgroundColor: Colors.panel,
    borderWidth: 1,
    borderColor: Colors.fieldBorder,
    color: Colors.text,
    paddingHorizontal: 14,
    paddingVertical: 0,
    fontFamily: Fonts.medium,
    fontSize: 15,
  },
  folderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  folderInput: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: Spacing.four - 6,
    gap: 18,
    paddingBottom: Spacing.four,
  },
  crumb: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  crumbText: {
    fontFamily: Fonts.semiBold,
    fontSize: 15,
    color: Colors.lime,
  },
  more: {
    alignItems: 'center',
    paddingVertical: 14,
  },
  moreText: {
    fontFamily: Fonts.semiBold,
    fontSize: 15,
    color: Colors.lime,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  list: {
    gap: 8,
  },
  emptyText: {
    fontFamily: Fonts.medium,
    fontSize: 14,
    color: Colors.textMuted,
    lineHeight: 21,
  },
  retryText: {
    fontFamily: Fonts.semiBold,
    fontSize: 14.5,
    color: Colors.lime,
    marginTop: 8,
  },
});
