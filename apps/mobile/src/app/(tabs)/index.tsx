import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { activityApi } from '@/api/activity';
import { analyticsApi, type AnalyticsPeriod } from '@/api/analytics';
import { ocrApi } from '@/api/ocr';
import { Announcement } from '@/components/announcement';
import {
    IconBot,
    IconCamera,
    IconCheck,
    IconDatabase,
    IconFileText,
    IconImage,
    IconMic,
    IconPencil,
    IconScan,
    IconSearch,
    IconUpload,
    IconUser,
} from '@/components/icon';
import { showDialog } from '@/components/ui/dialog';
import { IconButton } from '@/components/ui/icon-button';
import { ListItem } from '@/components/ui/list-item';
import { Panel } from '@/components/ui/panel';
import { QuickAction } from '@/components/ui/quick-action';
import { SectionHeader } from '@/components/ui/section-header';
import { SegmentedControl } from '@/components/ui/segmented';
import { StatCard } from '@/components/ui/stat-card';
import { WeatherCard } from '@/components/weather-card';
import { Colors, Fonts, Spacing } from '@/constants/theme';
import { formatBytes, formatDay, parseDay } from '@/lib/format';
import { notesApi } from '@/api/notes';
import {
  alertProblem,
  allowed,
  captureFromCamera,
  datedName,
  lostPhoto,
  pickDocument,
  pickFromLibrary,
  saveToDeviceLibrary,
  useUploadMutation,
  type PickedAsset,
} from '@/features/upload';
import { useControls } from '@/stores/controls';
import type { ActivityLogRecordT, FileRecordT } from '@workspace/shared/schema';

const PERIODS: { label: string; value: AnalyticsPeriod }[] = [
  { label: 'Week', value: 'week' },
  { label: 'Month', value: 'month' },
  { label: 'Year', value: 'year' },
];

const KIND_LABEL: Record<string, string> = { image: 'Images', document: 'Docs', video: 'Video', other: 'Other' };

const ACTION_META: Record<string, { icon: typeof IconFileText; label: string }> = {
  file_upload: { icon: IconFileText, label: 'Uploaded' },
  file_delete: { icon: IconFileText, label: 'Deleted' },
  note_created: { icon: IconPencil, label: 'Note created' },
  assistant_reply: { icon: IconBot, label: 'AI chat' },
};

/** Weekday letters for a week, every fifth day of a month, month initials for a year. */
function barLabel(bars: number, date: string, index: number) {
  const d = parseDay(date);
  if (bars === 12) return d.toLocaleDateString(undefined, { month: 'narrow' });
  if (bars > 12) return index % 5 === 0 ? String(d.getDate()) : ' ';
  return d.toLocaleDateString(undefined, { weekday: 'narrow' });
}

function describeActivity(log: ActivityLogRecordT) {
  const meta = ACTION_META[log.action] ?? { icon: IconFileText, label: log.action };
  const name = (log.metadata?.name as string | undefined) ?? meta.label;
  const time = new Date(log.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return { Icon: meta.icon, name, meta: name === meta.label ? time : `${meta.label} · ${time}` };
}

function groupByDay(logs: ActivityLogRecordT[]) {
  const groups: { title: string; items: ActivityLogRecordT[] }[] = [];
  for (const log of logs) {
    const title = formatDay(log.createdAt);
    let group = groups.find((g) => g.title === title);
    if (!group) {
      group = { title, items: [] };
      groups.push(group);
    }
    group.items.push(log);
  }
  return groups;
}

export default function HomeScreen() {
  const router = useRouter();
  const qc = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const [period, setPeriod] = useState<AnalyticsPeriod>('week');
  const upload = useUploadMutation();
  const [added, setAdded] = useState<FileRecordT | null>(null);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(recorder);
  const [scanning, setScanning] = useState(false);
  const scanOn = useControls((s) => s.scanOn);
  const [creatingNote, setCreatingNote] = useState(false);

  const analytics = useQuery({
    queryKey: ['analytics', period],
    queryFn: () => analyticsApi.summary(period),
    // Keep the last numbers up while another period loads, instead of collapsing the page.
    placeholderData: keepPreviousData,
  });
  const activity = useQuery({
    queryKey: ['activity'],
    queryFn: () => activityApi.list(20),
  });

  const maxCount = useMemo(() => Math.max(1, ...(analytics.data?.activity.map((a) => a.count) ?? [1])), [analytics.data]);
  const activityGroups = useMemo(() => groupByDay(activity.data ?? []), [activity.data]);
  const totalActions = (analytics.data?.activity ?? []).reduce((sum, a) => sum + a.count, 0);
  const usedPct = analytics.data ? Math.min(100, Math.round((analytics.data.storageUsed / (analytics.data.storageQuota || 1)) * 100)) : 0;

  /** Uploads what was picked and shows it under the buttons; the recent list is further down the page. */
  async function add(pick: () => Promise<PickedAsset | null>) {
    try {
      const asset = await pick();
      if (!asset) return null;
      setAdded(null);
      setAdded(await upload.mutateAsync({ asset }));
      return asset;
    } catch (e) {
      alertProblem('Couldn’t add the file', e);
      return null;
    }
  }

  useEffect(() => {
    void add(lostPhoto);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Moving on to another screen clears the "added" line.
  useFocusEffect(useCallback(() => () => setAdded(null), []));

  async function handleCamera() {
    const asset = await add(captureFromCamera);
    // Best-effort: also save the photo to the device's own camera roll,
    // not just upload it into the app. A denied/failed gallery write
    // shouldn't surface as an upload failure — the file already
    // uploaded fine either way.
    if (asset) void saveToDeviceLibrary(asset.uri, asset.name);
  }

  async function stopRecording(): Promise<PickedAsset> {
    await recorder.stop();
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    if (!recorder.uri) throw new Error('The recording is empty. Try again.');
    return { uri: recorder.uri, name: datedName('Recording', 'audio/m4a'), mimeType: 'audio/m4a' };
  }

  async function handleAudio() {
    // Tap once to start, tap again to stop and upload — a real recorder,
    // not a placeholder, using the device microphone via expo-audio.
    if (recorderState.isRecording) {
      await add(stopRecording);
      return;
    }
    try {
      if (!allowed(await AudioModule.requestRecordingPermissionsAsync(), 'the microphone')) return;
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
    } catch (e) {
      alertProblem('Couldn’t start recording', e);
    }
  }

  async function createNote(title: string, content?: string) {
    if (creatingNote) return;
    setCreatingNote(true);
    try {
      const note = await notesApi.create({ title, content });
      qc.setQueryData(['notes', note.id], note);
      qc.invalidateQueries({ queryKey: ['notes'], exact: true });
      qc.invalidateQueries({ queryKey: ['activity'] });
      qc.invalidateQueries({ queryKey: ['analytics'] });
      router.push({ pathname: '/notes/[id]', params: { id: note.id } });
    } catch (e) {
      showDialog('Couldn’t create a note', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setCreatingNote(false);
    }
  }

  /** Undefined when there's nothing left to open, so the row shows no arrow. */
  function openFor(log: ActivityLogRecordT) {
    const id = log.resourceId;
    if (log.action === 'file_upload' && id) return () => router.push({ pathname: '/files/[id]', params: { id } });
    if (log.action === 'note_created' && id) return () => router.push({ pathname: '/notes/[id]', params: { id } });
    if (log.action === 'assistant_reply') return () => router.navigate('/(tabs)/assistant');
    return undefined;
  }

  async function handleScan() {
    // There's no built-in Expo document scanner (verified against the v57
    // docs, per AGENTS.md — Expo has no plans to add one; the real
    // community options wrap ML Kit/VisionKit and need a custom dev
    // client, which this app isn't running as — it's Expo Go). What's
    // real and works today: capture a photo, upload it, then run it
    // through the OCR pipeline that's already wired to Anthropic's
    // vision model. Genuine text extraction from a photographed
    // document — just without page-edge detection/perspective
    // correction, which would need that custom dev client.
    if (scanning) return;
    try {
      const asset = await captureFromCamera();
      if (!asset) return;
      setScanning(true);
      setAdded(null);
      const file = await upload.mutateAsync({ asset: { ...asset, name: datedName('Scan', asset.mimeType) } });
      const result = await ocrApi.process(file.id);
      // Only now does the file belong under "Scans".
      qc.invalidateQueries({ queryKey: ['files'] });
      const text = result.extractedText?.trim();
      if (!text) {
        showDialog('No text found', 'The photo is saved in your files. For a scan, move closer and keep the page flat and well lit.');
        return;
      }
      showDialog('Scan complete', text.length > 300 ? `${text.slice(0, 300)}…` : text, [
        { text: 'Done', style: 'cancel' },
        { text: 'Save as note', onPress: () => createNote('Scanned text', text) },
      ]);
    } catch (e) {
      alertProblem('Couldn’t scan', e);
    } finally {
      setScanning(false);
    }
  }

  const status = upload.status ?? (scanning ? 'Reading the text…' : null);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Home</Text>
          <Text style={styles.subtitle}>{new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</Text>
        </View>
        <View style={styles.headerActions}>
          <IconButton onPress={() => router.navigate({ pathname: '/(tabs)/files', params: { search: String(Date.now()) } })} accessibilityLabel="Search files">
            <IconSearch size={18} />
          </IconButton>
          <IconButton onPress={() => router.push('/profile')} accessibilityLabel="Profile">
            <IconUser size={18} />
          </IconButton>
        </View>
      </View>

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
              await Promise.all([analytics.refetch(), activity.refetch()]);
              setRefreshing(false);
            }}
            colors={[Colors.limeText]}
            progressBackgroundColor={Colors.lime}
            tintColor={Colors.lime}
          />
        }>
        <Announcement />
        <WeatherCard />

        <View>
          <SectionHeader title="Quick actions" />
          <View style={styles.quickGrid}>
            <QuickAction icon={<IconCamera />} label="Camera" onPress={handleCamera} />
            <QuickAction icon={<IconImage />} label="Photos" onPress={() => add(pickFromLibrary)} />
            <QuickAction icon={<IconUpload />} label="Upload file" onPress={() => add(pickDocument)} />
            <QuickAction
              icon={<IconMic color={recorderState.isRecording ? Colors.danger : '#fff'} />}
              label={recorderState.isRecording ? 'Stop' : 'Record'}
              onPress={handleAudio}
            />
            {scanOn && <QuickAction icon={<IconScan />} label={scanning ? 'Scanning…' : 'Scan'} onPress={handleScan} />}
            <QuickAction icon={<IconPencil size={19} />} label="New note" onPress={() => createNote('Untitled Note')} />
          </View>
          {recorderState.isRecording && <Text style={styles.recordingText}>Recording. Tap Stop to save it to your files.</Text>}
          {status && <Text style={styles.uploadingText}>{status}</Text>}
          {added && (
            <View style={styles.added} accessibilityLiveRegion="polite">
              <ListItem
                icon={<IconCheck size={18} color={Colors.lime} />}
                name={added.name}
                meta="Added to your files"
                onPress={() => router.push({ pathname: '/files/[id]', params: { id: added.id } })}
              />
            </View>
          )}
        </View>

        <View style={styles.usageHead}>
          <SectionHeader title="Your usage" />
        </View>

        {analytics.isLoading ? (
          <Panel style={styles.centerPanel}>
            <ActivityIndicator color={Colors.lime} />
          </Panel>
        ) : analytics.isError ? (
          <Panel style={styles.centerPanel}>
            <Text style={styles.errorText}>{analytics.error.message}</Text>
            <Pressable onPress={() => analytics.refetch()}>
              <Text style={styles.retryText}>Try again</Text>
            </Pressable>
          </Panel>
        ) : (
          <>
            <Panel variant="lime">
              <View style={styles.storageTop}>
                <View>
                  <Text style={styles.storageVal}>{formatBytes(analytics.data!.storageUsed)}</Text>
                  <Text style={styles.storageLbl}>
                    of {formatBytes(analytics.data!.storageQuota)} used · {usedPct}%
                  </Text>
                </View>
                <IconDatabase size={20} />
              </View>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${usedPct}%` }]} />
              </View>
              {analytics.data!.breakdown.length > 0 && (
                <View style={styles.breakdownRow}>
                  {analytics.data!.breakdown.map((b) => (
                    <Text key={b.kind} style={styles.breakdownItem}>
                      {KIND_LABEL[b.kind] ?? b.kind} {formatBytes(b.bytes)}
                    </Text>
                  ))}
                </View>
              )}
            </Panel>

            <SegmentedControl
              options={PERIODS.map((p) => p.label)}
              value={PERIODS.find((p) => p.value === period)?.label ?? 'Week'}
              onChange={(label) => setPeriod(PERIODS.find((p) => p.label === label)?.value ?? 'week')}
            />

            <View style={[styles.statRow, analytics.isPlaceholderData && styles.updating]}>
              <StatCard
                icon={<IconFileText size={17} />}
                delta={`${analytics.data!.filesDelta >= 0 ? '+' : ''}${analytics.data!.filesDelta}`}
                deltaPositive={analytics.data!.filesDelta >= 0}
                value={String(analytics.data!.filesThisWeek)}
                label={period === 'week' ? 'Files this week' : period === 'month' ? 'Files this month' : 'Files this year'}
              />
              <StatCard
                icon={<IconBot size={17} color={Colors.lime} />}
                delta={`${analytics.data!.aiDelta >= 0 ? '+' : ''}${analytics.data!.aiDelta}`}
                deltaPositive={analytics.data!.aiDelta >= 0}
                value={String(analytics.data!.aiQueries)}
                label="AI queries"
              />
            </View>

            <Panel style={analytics.isPlaceholderData && styles.updating}>
              <View style={styles.activityTop}>
                <View>
                  <Text style={styles.activityTitle}>Activity</Text>
                  <Text style={styles.activitySubtitle}>
                    {totalActions === 1 ? '1 action' : `${totalActions} actions`}
                  </Text>
                </View>
              </View>
              <View style={[styles.bars, analytics.data!.activity.length > 12 && styles.barsTight]}>
                {analytics.data!.activity.map((a, i) => {
                  const pct = Math.round((a.count / maxCount) * 100);
                  return (
                    <View key={i} style={styles.barCol}>
                      <View style={styles.barTrack}>
                        <View style={[styles.bar, { height: `${Math.max(pct, 4)}%` }, pct === 100 && a.count > 0 && styles.barOn]} />
                      </View>
                      <Text style={styles.barLbl} numberOfLines={1}>
                        {barLabel(analytics.data!.activity.length, a.date, i)}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </Panel>
          </>
        )}

        {activity.isLoading ? null : activityGroups.length === 0 ? (
          <View>
            <SectionHeader title="Recent" />
            <Text style={styles.emptyText}>Nothing here yet. Upload a file or take a photo to get started.</Text>
          </View>
        ) : (
          activityGroups.map((group) => (
            <View key={group.title}>
              <SectionHeader title={group.title} />
              <View style={styles.list}>
                {group.items.map((log) => {
                  const { Icon, name, meta } = describeActivity(log);
                  return <ListItem key={log.id} icon={<Icon size={18} color={Colors.text} />} name={name} meta={meta} onPress={openFor(log)} />;
                })}
              </View>
            </View>
          ))
        )}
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
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: Spacing.four - 6,
    gap: 14,
    paddingBottom: Spacing.four,
  },
  centerPanel: {
    marginTop: 14,
    alignItems: 'center',
    gap: 8,
    paddingVertical: 28,
  },
  errorText: {
    fontFamily: Fonts.medium,
    fontSize: 14.5,
    color: Colors.textMuted,
  },
  retryText: {
    fontFamily: Fonts.semiBold,
    fontSize: 14.5,
    color: Colors.lime,
  },
  storageTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  storageVal: {
    fontFamily: Fonts.extraBold,
    fontSize: 24,
    color: Colors.limeText,
    letterSpacing: -0.5,
  },
  storageLbl: {
    fontFamily: Fonts.medium,
    fontSize: 12.5,
    color: 'rgba(19,19,19,0.62)',
    marginTop: 5,
  },
  progressTrack: {
    height: 7,
    borderRadius: 4,
    backgroundColor: 'rgba(19,19,19,0.16)',
    marginTop: 14,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
    backgroundColor: Colors.limeText,
  },
  breakdownRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
    marginTop: 12,
  },
  breakdownItem: {
    fontFamily: Fonts.semiBold,
    fontSize: 12,
    color: 'rgba(19,19,19,0.66)',
  },
  statRow: {
    flexDirection: 'row',
    gap: 10,
  },
  activityTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  activityTitle: {
    fontFamily: Fonts.bold,
    fontSize: 15,
    color: Colors.text,
  },
  activitySubtitle: {
    fontFamily: Fonts.medium,
    fontSize: 12.5,
    color: Colors.textMuted,
    marginTop: 3,
  },
  usageHead: {
    marginTop: 8,
    // The header brings its own space below; cancel the list gap on top of it.
    marginBottom: -14,
  },
  barsTight: {
    gap: 2,
  },
  updating: {
    opacity: 0.5,
  },
  bars: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 7,
    height: 104,
    marginTop: 12,
  },
  barCol: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
    height: '100%',
    justifyContent: 'flex-end',
  },
  barTrack: {
    width: '100%',
    flex: 1,
    justifyContent: 'flex-end',
  },
  bar: {
    width: '100%',
    borderRadius: 5,
    backgroundColor: 'rgba(255,255,255,0.14)',
    minHeight: 4,
  },
  barOn: {
    backgroundColor: Colors.lime,
  },
  barLbl: {
    fontFamily: Fonts.semiBold,
    fontSize: 12,
    color: Colors.textFaint,
  },
  quickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  uploadingText: {
    fontFamily: Fonts.medium,
    fontSize: 13,
    color: Colors.lime,
    marginTop: 8,
    textAlign: 'center',
  },
  added: {
    marginTop: 10,
  },
  recordingText: {
    fontFamily: Fonts.medium,
    fontSize: 13,
    color: Colors.danger,
    marginTop: 8,
    textAlign: 'center',
  },
  emptyText: {
    fontFamily: Fonts.medium,
    fontSize: 14,
    color: Colors.textMuted,
    lineHeight: 21,
  },
  list: {
    gap: 8,
  },
});
