import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, KeyboardAvoidingView, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { notesApi } from '@/api/notes';
import { ApiError } from '@/api/client';
import { IconArrowLeft, IconMoreVertical } from '@/components/icon';
import { showActionSheet } from '@/components/ui/action-sheet';
import { showDialog } from '@/components/ui/dialog';
import { IconButton } from '@/components/ui/icon-button';
import { Colors, Fonts, Spacing } from '@/constants/theme';
import type { NoteRecordT } from '@workspace/shared/schema';

type SaveStatus = 'saved' | 'saving' | 'error' | 'offline';

const AUTOSAVE_DELAY_MS = 800;
// Stored for notes without a title. Shown as a hint, never as text to delete first.
const DEFAULT_TITLE = 'Untitled Note';

export default function NoteEditorScreen() {
  const router = useRouter();
  const qc = useQueryClient();
  const { id } = useLocalSearchParams<{ id: string }>();

  const note = useQuery({ queryKey: ['notes', id], queryFn: () => notesApi.get(id), enabled: Boolean(id) });

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [status, setStatus] = useState<SaveStatus>('saved');
  const loaded = useRef(false);
  const deleted = useRef(false);
  // What's on screen vs. what the server last accepted.
  const draft = useRef({ title: '', content: '' });
  const saved = useRef({ title: '', content: '' });
  // Saves run one after another, so an older one can't land on top of a newer one.
  const queue = useRef<Promise<void>>(Promise.resolve());

  // Seed local state once, when the note first loads — after that, local
  // state is the source of truth (never overwritten by refetches), so
  // typing is never clobbered mid-edit.
  useEffect(() => {
    if (note.data && !loaded.current) {
      const initial = { title: note.data.title === DEFAULT_TITLE ? '' : note.data.title, content: note.data.content ?? '' };
      draft.current = initial;
      saved.current = initial;
      setTitle(initial.title);
      setContent(initial.content);
      loaded.current = true;
    }
  }, [note.data]);

  const save = useCallback(() => {
    queue.current = queue.current.then(async () => {
      const next = draft.current;
      if (!loaded.current || deleted.current) return;
      if (next.title === saved.current.title && next.content === saved.current.content) {
        setStatus('saved');
        return;
      }
      // Keep the cached copy current, so reopening the note never starts from old text.
      qc.setQueryData<NoteRecordT>(['notes', id], (n) => (n ? { ...n, ...next } : n));
      try {
        await notesApi.update(id, { title: next.title.trim() || DEFAULT_TITLE, content: next.content });
        saved.current = next;
        if (draft.current === next) setStatus('saved');
        qc.invalidateQueries({ queryKey: ['notes'], exact: true });
      } catch (e) {
        setStatus(e instanceof ApiError && e.status !== 0 ? 'error' : 'offline');
      }
    });
    return queue.current;
  }, [id, qc]);

  function edit(patch: Partial<{ title: string; content: string }>) {
    draft.current = { ...draft.current, ...patch };
    if (patch.title !== undefined) setTitle(patch.title);
    if (patch.content !== undefined) setContent(patch.content);
    setStatus('saving');
  }

  useEffect(() => {
    if (!loaded.current) return;
    const t = setTimeout(save, AUTOSAVE_DELAY_MS);
    return () => clearTimeout(t);
  }, [title, content, save]);

  // Leaving the screen or the app inside the autosave delay must not lose the last words typed.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') void save();
    });
    return () => {
      sub.remove();
      void save();
    };
  }, [save]);

  async function togglePin() {
    const isPinned = !note.data?.isPinned;
    try {
      await notesApi.update(id, { isPinned });
      qc.setQueryData<NoteRecordT>(['notes', id], (n) => (n ? { ...n, isPinned } : n));
      qc.invalidateQueries({ queryKey: ['notes'], exact: true });
    } catch (e) {
      showDialog('Couldn’t update the note', e instanceof Error ? e.message : 'Try again.');
    }
  }

  function confirmDelete() {
    showDialog('Delete note?', 'This can’t be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          deleted.current = true;
          try {
            await notesApi.remove(id);
            qc.invalidateQueries({ queryKey: ['notes'], exact: true });
            router.back();
          } catch (e) {
            deleted.current = false;
            showDialog('Couldn’t delete the note', e instanceof Error ? e.message : 'Try again.');
          }
        },
      },
    ]);
  }

  function openMenu() {
    showActionSheet(title.trim() || DEFAULT_TITLE, [
      { label: note.data?.isPinned ? 'Unpin' : 'Pin to top', onPress: togglePin },
      { label: 'Delete', destructive: true, onPress: confirmDelete },
    ]);
  }

  const statusLabel: Record<SaveStatus, string> = {
    saved: 'Saved',
    saving: 'Saving…',
    error: 'Not saved. Tap to retry',
    offline: 'Can’t reach the server. Tap to retry',
  };

  if (note.isLoading) {
    return (
      <SafeAreaView style={[styles.safe, styles.center]}>
        <ActivityIndicator color={Colors.lime} />
      </SafeAreaView>
    );
  }

  if (note.isError) {
    return (
      <SafeAreaView style={[styles.safe, styles.center]}>
        <Text style={styles.errorText}>Couldn’t load this note.</Text>
        <Pressable onPress={() => note.refetch()} hitSlop={10} accessibilityRole="button">
          <Text style={styles.link}>Try again</Text>
        </Pressable>
        <Pressable onPress={() => router.back()} hitSlop={10} accessibilityRole="button">
          <Text style={styles.link}>Go back</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <IconButton onPress={() => router.back()} accessibilityLabel="Back">
          <IconArrowLeft size={19} />
        </IconButton>
        <Pressable
          onPress={() => {
            setStatus('saving');
            void save();
          }}
          disabled={status === 'saved' || status === 'saving'}
          hitSlop={10}>
          <Text style={[styles.statusText, (status === 'error' || status === 'offline') && styles.statusFailed]}>{statusLabel[status]}</Text>
        </Pressable>
        <IconButton onPress={openMenu} accessibilityLabel="Note menu">
          <IconMoreVertical size={18} color={Colors.text} />
        </IconButton>
      </View>

      <KeyboardAvoidingView style={styles.body} behavior="padding">
        <TextInput
          style={styles.titleInput}
          value={title}
          onChangeText={(t) => edit({ title: t })}
          maxLength={255}
          accessibilityLabel="Title"
          placeholder={DEFAULT_TITLE}
          placeholderTextColor={Colors.textGhost}
          cursorColor={Colors.lime}
          selectionHandleColor={Colors.lime}
        />
        <TextInput
          style={styles.contentInput}
          value={content}
          onChangeText={(t) => edit({ content: t })}
          accessibilityLabel="Note"
          placeholder="Start writing"
          placeholderTextColor={Colors.textGhost}
          cursorColor={Colors.lime}
          selectionHandleColor={Colors.lime}
          multiline
          textAlignVertical="top"
        />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: Colors.ink,
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorText: {
    fontFamily: Fonts.medium,
    fontSize: 15,
    color: Colors.textMuted,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.four - 6,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.three - 2,
  },
  statusText: {
    fontFamily: Fonts.medium,
    fontSize: 13,
    color: Colors.textFaint,
  },
  statusFailed: {
    color: Colors.danger,
  },
  link: {
    fontFamily: Fonts.semiBold,
    fontSize: 15,
    color: Colors.lime,
    marginTop: 14,
  },
  body: {
    flex: 1,
    paddingHorizontal: Spacing.four - 6,
    gap: Spacing.two,
  },
  titleInput: {
    fontFamily: Fonts.extraBold,
    fontSize: 26,
    color: Colors.text,
    paddingVertical: 4,
  },
  contentInput: {
    flex: 1,
    fontFamily: Fonts.regular,
    fontSize: 16,
    lineHeight: 24,
    color: Colors.text,
    paddingBottom: Spacing.four,
  },
});
