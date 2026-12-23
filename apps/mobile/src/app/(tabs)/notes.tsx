import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { notesApi } from '@/api/notes';
import { IconPin, IconPlus, IconSearch } from '@/components/icon';
import { showDialog } from '@/components/ui/dialog';
import { FilterChip } from '@/components/ui/filter-chip';
import { IconButton } from '@/components/ui/icon-button';
import { Colors, Fonts, Radii, Spacing } from '@/constants/theme';
import { formatDay } from '@/lib/format';
import type { NoteRecordT } from '@workspace/shared/schema';

const FILTERS = ['All', 'Pinned'];

function editedLabel(iso: string) {
  const day = formatDay(iso);
  if (day === 'Today') return `Edited ${new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  return `Edited ${day === 'Yesterday' ? 'yesterday' : day}`;
}

export default function NotesScreen() {
  const router = useRouter();
  const qc = useQueryClient();
  const [filter, setFilter] = useState('All');
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState('');

  const [refreshing, setRefreshing] = useState(false);

  const notes = useInfiniteQuery({
    queryKey: ['notes'],
    queryFn: ({ pageParam }) => notesApi.list(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const all = useMemo(() => notes.data?.pages.flatMap((p) => p.data) ?? [], [notes.data]);

  // Search and Pinned look at notes already on the phone, so load the rest first.
  const needsAll = Boolean(search.trim()) || filter === 'Pinned';
  const { hasNextPage, isFetchingNextPage, fetchNextPage, isFetchNextPageError } = notes;
  useEffect(() => {
    if (needsAll && hasNextPage && !isFetchingNextPage && !isFetchNextPageError) void fetchNextPage();
  }, [needsAll, hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);

  const createNote = useMutation({
    mutationFn: () => notesApi.create({ title: 'Untitled Note' }),
    onSuccess: (note) => {
      qc.setQueryData(['notes', note.id], note);
      qc.invalidateQueries({ queryKey: ['notes'], exact: true });
      qc.invalidateQueries({ queryKey: ['activity'] });
      qc.invalidateQueries({ queryKey: ['analytics'] });
      router.push({ pathname: '/notes/[id]', params: { id: note.id } });
    },
    onError: (e) => showDialog('Couldn’t create a note', e.message),
  });

  const visible = useMemo(() => {
    let list = all;
    if (filter === 'Pinned') list = list.filter((n) => n.isPinned);
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter((n) => n.title.toLowerCase().includes(q) || n.content?.toLowerCase().includes(q));
    }
    // Pinned first; the sort is stable, so each group stays newest-first.
    return [...list].sort((a, b) => Number(b.isPinned) - Number(a.isPinned));
  }, [all, filter, search]);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Notes</Text>
          <Text style={styles.subtitle}>{notes.data ? `${all.length}${hasNextPage ? '+' : ''} ${all.length === 1 ? 'note' : 'notes'}` : ' '}</Text>
        </View>
        <View style={styles.headerActions}>
          <IconButton
            onPress={() => {
              if (searchOpen) setSearch('');
              setSearchOpen(!searchOpen);
            }}
            accessibilityLabel={searchOpen ? 'Close search' : 'Search notes'}>
            <IconSearch size={18} />
          </IconButton>
          <IconButton accent onPress={() => createNote.mutate()} disabled={createNote.isPending} accessibilityLabel="New note">
            <IconPlus size={18} />
          </IconButton>
        </View>
      </View>

      {searchOpen && (
        <View style={styles.searchWrap}>
          <TextInput
            style={styles.searchInput}
            value={search}
            onChangeText={setSearch}
            placeholder="Search notes"
            placeholderTextColor={Colors.textGhost}
            cursorColor={Colors.lime}
            selectionHandleColor={Colors.lime}
            autoFocus
          />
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
              await notes.refetch();
              setRefreshing(false);
            }}
            tintColor={Colors.lime}
            colors={[Colors.limeText]}
            progressBackgroundColor={Colors.lime}
          />
        }>
        <View style={styles.chips}>
          {FILTERS.map((f) => (
            <FilterChip key={f} label={f} active={f === filter} onPress={() => setFilter(f)} />
          ))}
        </View>

        <View>
          {notes.isLoading ? (
            <ActivityIndicator color={Colors.lime} />
          ) : notes.isError ? (
            <View>
              <Text style={styles.emptyText}>{notes.error.message}</Text>
              <Pressable onPress={() => notes.refetch()}>
                <Text style={styles.retryText}>Try again</Text>
              </Pressable>
            </View>
          ) : visible.length ? (
            <View style={styles.list}>
              {visible.map((n: NoteRecordT) => (
                <Pressable
                  key={n.id}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
                  onPress={() => router.push({ pathname: '/notes/[id]', params: { id: n.id } })}>
                  <View style={styles.cardTop}>
                    <Text style={styles.cardTitle} numberOfLines={1}>
                      {n.title}
                    </Text>
                    {n.isPinned && <IconPin size={16} color={Colors.lime} />}
                  </View>
                  <Text style={styles.cardSnippet} numberOfLines={2}>
                    {n.content || 'Empty note'}
                  </Text>
                  <Text style={styles.cardMeta}>
                    {editedLabel(n.updatedAt)}
                  </Text>
                </Pressable>
              ))}
              {hasNextPage && !needsAll && (
                <Pressable onPress={() => fetchNextPage()} disabled={isFetchingNextPage} style={styles.more} accessibilityRole="button">
                  <Text style={styles.moreText}>{isFetchingNextPage ? 'Loading…' : 'Show more'}</Text>
                </Pressable>
              )}
            </View>
          ) : (
            <Text style={styles.emptyText}>{isFetchingNextPage
                ? 'Searching…'
                : search
                  ? `No notes match “${search}”.`
                  : filter === 'Pinned'
                    ? 'No pinned notes. Open a note’s menu to pin it.'
                    : 'No notes yet. Tap + to write one.'}</Text>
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
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: Spacing.four - 6,
    gap: 18,
    paddingBottom: Spacing.four,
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
  cardPressed: {
    backgroundColor: '#282828',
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
  card: {
    backgroundColor: Colors.panel,
    borderWidth: 1,
    borderColor: Colors.panelBorderSoft,
    borderRadius: Radii.xl,
    padding: 15,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  cardTitle: {
    flex: 1,
    fontFamily: Fonts.bold,
    fontSize: 16,
    color: Colors.text,
  },
  cardSnippet: {
    fontFamily: Fonts.regular,
    fontSize: 13.5,
    lineHeight: 20,
    color: Colors.textMuted,
  },
  cardMeta: {
    fontFamily: Fonts.medium,
    fontSize: 12.5,
    color: Colors.textFaint,
    marginTop: 8,
  },
});
