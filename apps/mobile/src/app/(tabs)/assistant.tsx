import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { assistantApi } from '@/api/assistant';
import { streamAssistantMessage } from '@/api/assistant-stream';
import { notesApi } from '@/api/notes';
import { IconMoreVertical, IconPaperclip, IconSend } from '@/components/icon';
import { showActionSheet } from '@/components/ui/action-sheet';
import { ChatActionChip, ChatBubble, ChatFileChip } from '@/components/ui/chat-bubble';
import { showDialog } from '@/components/ui/dialog';
import { IconButton } from '@/components/ui/icon-button';
import { Colors, Fonts, Radii, Spacing } from '@/constants/theme';
import { formatBytes } from '@/lib/format';
import { alertProblem, pickDocument, useUploadMutation } from '@/features/upload';
import { useControls } from '@/stores/controls';
import type { MessageRecordT } from '@workspace/shared/schema';

type LiveMessage = MessageRecordT & { streaming?: boolean; failed?: boolean };

export default function AssistantScreen() {
  const qc = useQueryClient();
  const assistantOn = useControls((s) => s.assistantOn);

  const conversations = useQuery({ queryKey: ['assistant', 'conversations'], queryFn: assistantApi.listConversations });
  const [conversationId, setConversationId] = useState<string | null>(null);

  const [startError, setStartError] = useState(false);

  // Opens on the most recent conversation, creating one on first ever open.
  useEffect(() => {
    if (conversationId || !conversations.data || startError) return;
    if (conversations.data.length > 0) {
      setConversationId(conversations.data[0].id);
      return;
    }
    assistantApi
      .createConversation()
      .then((c) => {
        setConversationId(c.id);
        qc.invalidateQueries({ queryKey: ['assistant', 'conversations'] });
      })
      .catch(() => setStartError(true));
  }, [conversations.data, conversationId, qc, startError]);

  const messagesQuery = useQuery({
    queryKey: ['assistant', 'messages', conversationId],
    queryFn: () => assistantApi.listMessages(conversationId!),
    enabled: Boolean(conversationId),
  });

  const [liveMessages, setLiveMessages] = useState<LiveMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [pendingAttachment, setPendingAttachment] = useState<{ id: string; name: string; size: number } | null>(null);
  const upload = useUploadMutation();
  // Files sent earlier in this chat, so follow-up questions can still be about them.
  const chatFiles = useRef<string[]>([]);
  const sendingRef = useRef(false);
  const scrollRef = useRef<ScrollView>(null);

  useEffect(() => {
    // A reload that lands mid-reply would wipe the answer being written.
    if (messagesQuery.data && !sendingRef.current) setLiveMessages(messagesQuery.data);
  }, [messagesQuery.data]);

  function openConversation(id: string) {
    if (id === conversationId) return;
    setLiveMessages(qc.getQueryData<LiveMessage[]>(['assistant', 'messages', id]) ?? []);
    setPendingAttachment(null);
    chatFiles.current = [];
    setConversationId(id);
  }

  async function newChat() {
    if (messagesQuery.isSuccess && liveMessages.length === 0) return; // already on an empty one
    try {
      const c = await assistantApi.createConversation();
      qc.invalidateQueries({ queryKey: ['assistant', 'conversations'] });
      openConversation(c.id);
    } catch (e) {
      showDialog('Couldn’t start a chat', e instanceof Error ? e.message : 'Try again.');
    }
  }

  const recent = (conversations.data ?? []).filter((c) => c.id !== conversationId).slice(0, 8);

  function openMenu() {
    if (sending) return;
    showActionSheet('Chats', [
      ...(assistantOn ? [{ label: 'New chat', onPress: newChat }] : []),
      ...recent.map((c) => ({
        label: c.title ?? `Chat from ${new Date(c.updatedAt).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`,
        onPress: () => openConversation(c.id),
      })),
    ]);
  }

  function retryStart() {
    setStartError(false);
    if (conversations.isError) conversations.refetch();
    if (messagesQuery.isError) messagesQuery.refetch();
  }

  const loadFailed = conversations.isError || startError || messagesQuery.isError;

  async function send() {
    const text = input.trim();
    if (!text || !conversationId || sending) return;

    const userMsg: LiveMessage = {
      id: `local-${Date.now()}`,
      conversationId,
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
    };
    if (pendingAttachment) chatFiles.current = [...chatFiles.current, pendingAttachment.id];
    const attachments = chatFiles.current.length ? chatFiles.current : undefined;
    setInput('');
    setPendingAttachment(null);
    setLiveMessages((m) => [...m, userMsg]);
    setSending(true);
    sendingRef.current = true;

    const assistantMsgId = `local-${Date.now() + 1}`;
    setLiveMessages((m) => [
      ...m,
      { id: assistantMsgId, conversationId, role: 'assistant', content: '', createdAt: new Date().toISOString(), streaming: true },
    ]);

    try {
      let full = '';
      await streamAssistantMessage(conversationId, text, attachments, (token) => {
        full += token;
        setLiveMessages((m) => m.map((msg) => (msg.id === assistantMsgId ? { ...msg, content: full } : msg)));
      });
      if (!full) throw new Error('The assistant didn’t answer. Try again.');
      setLiveMessages((m) => m.map((msg) => (msg.id === assistantMsgId ? { ...msg, streaming: false } : msg)));
      sendingRef.current = false;
      // Only after a full reply: refetching after a failure would wipe the error off the screen.
      qc.invalidateQueries({ queryKey: ['assistant'] });
      qc.invalidateQueries({ queryKey: ['analytics'] });
      qc.invalidateQueries({ queryKey: ['activity'] });
    } catch (e) {
      setLiveMessages((m) =>
        m.map((msg) =>
          msg.id === assistantMsgId
            ? { ...msg, streaming: false, failed: true, content: e instanceof Error ? e.message : 'The assistant couldn’t answer. Try again.' }
            : msg,
        ),
      );
      // Put the question back, so trying again is one tap.
      setInput(text);
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  async function attachFile() {
    if (upload.isPending) return;
    try {
      const asset = await pickDocument();
      if (asset) setPendingAttachment(await upload.mutateAsync({ asset }));
    } catch (e) {
      alertProblem('Couldn’t attach the file', e);
    }
  }

  async function copyResponse(text: string) {
    await Clipboard.setStringAsync(text);
    showDialog('Copied', 'Response copied to clipboard.');
  }

  async function saveAsNote(text: string) {
    try {
      await notesApi.create({ title: 'From Assistant', content: text });
      qc.invalidateQueries({ queryKey: ['notes'] });
      qc.invalidateQueries({ queryKey: ['analytics'] });
      qc.invalidateQueries({ queryKey: ['activity'] });
      showDialog('Saved', 'Added to your notes.');
    } catch (e) {
      showDialog('Could not save', e instanceof Error ? e.message : 'Try again');
    }
  }

  async function exportResponse(text: string) {
    try {
      const path = `${FileSystem.cacheDirectory}assistant-response-${Date.now()}.txt`;
      await FileSystem.writeAsStringAsync(path, text);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(path);
      } else {
        showDialog('Export unavailable', 'This device can’t open the share sheet.');
      }
    } catch (e) {
      showDialog('Export failed', e instanceof Error ? e.message : 'Try again');
    }
  }

  // Replies that failed before their first word are stored empty.
  const shown = liveMessages.filter((m) => m.content || m.streaming);
  // The actions sit under the last message, so they only appear when that is a finished reply, never an error.
  const last = shown[shown.length - 1];
  const finishedReply = last?.role === 'assistant' && !last.streaming && !last.failed ? last : undefined;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Assistant</Text>
        {(assistantOn || recent.length > 0) && (
          <IconButton onPress={openMenu} accessibilityLabel="New chat and past chats">
            <IconMoreVertical size={18} color={Colors.text} />
          </IconButton>
        )}
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        {loadFailed && liveMessages.length === 0 ? (
          <View style={[styles.flex, styles.center]}>
            <Text style={styles.failText}>Couldn’t load your chats.</Text>
            <Pressable onPress={retryStart} hitSlop={12} accessibilityRole="button">
              <Text style={styles.retryText}>Try again</Text>
            </Pressable>
          </View>
        ) : messagesQuery.isLoading || !conversationId ? (
          <View style={[styles.flex, styles.center]}>
            <ActivityIndicator color={Colors.lime} />
          </View>
        ) : (
          <ScrollView
            ref={scrollRef}
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}>
            {liveMessages.length === 0 && assistantOn && (
              <Text style={styles.emptyText}>Ask about your files, or attach one and ask a question.</Text>
            )}
            {shown.map((m) => (
              <ChatBubble key={m.id} from={m.role === 'assistant' ? 'ai' : 'me'}>
                {m.content || 'Thinking…'}
              </ChatBubble>
            ))}
            {finishedReply && !sending && (
              <View style={styles.actionRow}>
                <ChatActionChip label="Save as note" accent onPress={() => saveAsNote(finishedReply.content ?? '')} />
                <ChatActionChip label="Export" onPress={() => exportResponse(finishedReply.content ?? '')} />
                <ChatActionChip label="Copy" onPress={() => copyResponse(finishedReply.content ?? '')} />
              </View>
            )}
          </ScrollView>
        )}

        {upload.status && <Text style={styles.attachingText}>{upload.status}</Text>}
        {pendingAttachment && (
          <View style={styles.attachmentRow}>
            <ChatFileChip name={pendingAttachment.name} size={formatBytes(pendingAttachment.size)} onRemove={() => setPendingAttachment(null)} />
          </View>
        )}

        {!assistantOn && <Text style={styles.offText}>The assistant is turned off right now. You can still read your chats.</Text>}
        <View style={[styles.composer, !assistantOn && styles.hidden]}>
          <IconButton onPress={attachFile} disabled={upload.isPending} style={styles.composerBtn} accessibilityLabel="Attach a file">
            <IconPaperclip size={18} />
          </IconButton>
          <TextInput
            style={styles.input}
            placeholder="Ask about your files"
            multiline
            // Browsers start a multiline box at two rows; phones already start at one.
            {...(Platform.OS === 'web' ? { rows: 1 } : null)}
            placeholderTextColor={Colors.textGhost}
            cursorColor={Colors.lime}
            selectionHandleColor={Colors.lime}
            value={input}
            onChangeText={setInput}
            editable={!sending}
          />
          <IconButton
            accent
            onPress={send}
            // Sent during an upload, the question would leave without its file.
            disabled={sending || upload.isPending || !input.trim() || !conversationId}
            style={styles.composerBtn}
            accessibilityLabel="Send">
            <IconSend size={18} />
          </IconButton>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: Colors.ink,
  },
  flex: {
    flex: 1,
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: Spacing.four - 6,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.three - 2,
  },
  headerTitle: {
    flex: 1,
    fontFamily: Fonts.extraBold,
    fontSize: 25,
    letterSpacing: -0.5,
    color: Colors.text,
  },
  failText: {
    fontFamily: Fonts.medium,
    fontSize: 15,
    color: Colors.textMuted,
    marginBottom: 10,
  },
  retryText: {
    fontFamily: Fonts.semiBold,
    fontSize: 15,
    color: Colors.lime,
  },
  attachingText: {
    fontFamily: Fonts.medium,
    fontSize: 13,
    color: Colors.lime,
    textAlign: 'right',
    paddingHorizontal: Spacing.four - 6,
    paddingBottom: 6,
  },
  composerBtn: {
    width: 48,
    height: 48,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: Spacing.four - 6,
    gap: 10,
    paddingBottom: Spacing.three,
  },
  emptyText: {
    fontFamily: Fonts.medium,
    fontSize: 14,
    color: Colors.textMuted,
    textAlign: 'center',
    marginTop: Spacing.six,
    lineHeight: 21,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 7,
    flexWrap: 'wrap',
    alignSelf: 'flex-start',
  },
  attachmentRow: {
    paddingHorizontal: Spacing.four - 6,
    paddingBottom: 6,
  },
  // Hidden rather than removed, so a half-written question is still there when the assistant is back.
  hidden: {
    display: 'none',
  },
  offText: {
    fontFamily: Fonts.medium,
    fontSize: 14,
    lineHeight: 20,
    color: Colors.textMuted,
    paddingHorizontal: Spacing.four - 6,
    paddingVertical: Spacing.three,
  },
  composer: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'flex-end',
    paddingHorizontal: Spacing.four - 6,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.three,
  },
  input: {
    flex: 1,
    minHeight: 48,
    maxHeight: 130,
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderRadius: Radii.lg - 1,
    backgroundColor: Colors.panel,
    borderWidth: 1,
    borderColor: Colors.fieldBorder,
    color: Colors.text,
    fontFamily: Fonts.regular,
    fontSize: 14.5,
  },
});
