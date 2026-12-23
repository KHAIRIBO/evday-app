import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { IconCheck, IconDroplet, IconMapPin, IconWind, IconX } from '@/components/icon';
import { Colors, Fonts, Radii } from '@/constants/theme';
import { useWeather } from '@/features/use-weather';
import { WeatherIcon } from '@/features/weather-icon';

import { IconButton } from './ui/icon-button';
import { Panel } from './ui/panel';

function minutesAgo(iso?: string) {
  if (!iso) return null;
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (mins < 1) return 'just now';
  return `${mins} min ago`;
}

export function CityForm({ initial = '', onSave, onClose }: { initial?: string; onSave: (city: string) => Promise<void>; onClose: () => void }) {
  const [city, setCity] = useState(initial);

  async function save() {
    if (!city.trim()) return;
    await onSave(city);
    onClose();
  }

  return (
    <View style={styles.cityRow}>
      <TextInput
        style={styles.locationInput}
        value={city}
        onChangeText={setCity}
        placeholder="Enter your city (e.g. Tunis)"
        placeholderTextColor={Colors.textGhost}
        cursorColor={Colors.lime}
        selectionHandleColor={Colors.lime}
        autoFocus
        returnKeyType="done"
        onSubmitEditing={save}
      />
      <IconButton accessibilityLabel="Save city" onPress={save} disabled={!city.trim()} accent>
        <IconCheck size={16} color={Colors.limeText} />
      </IconButton>
      <IconButton accessibilityLabel="Cancel" onPress={onClose}>
        <IconX size={16} />
      </IconButton>
    </View>
  );
}

export function WeatherCard() {
  const router = useRouter();
  const weather = useWeather();
  const [editingCity, setEditingCity] = useState(false);
  const [locating, setLocating] = useState(false);

  // The phone's own location first; typing a city is for when that can't be used.
  async function chooseLocation() {
    setLocating(true);
    const found = await weather.locate();
    setLocating(false);
    if (!found) setEditingCity(true);
  }

  if (weather.isLoading) return <WeatherCardSkeleton />;

  if (editingCity) {
    return (
      <Panel style={styles.card}>
        <CityForm initial={weather.city} onSave={weather.setCity} onClose={() => setEditingCity(false)} />
      </Panel>
    );
  }

  if (weather.needsLocation || weather.cityNotFound) {
    return (
      <Panel style={styles.card}>
        <Pressable
          style={styles.promptRow}
          onPress={weather.cityNotFound ? () => setEditingCity(true) : chooseLocation}
          disabled={locating}
          accessibilityRole="button">
          <IconMapPin size={18} color={Colors.textFaint} />
          <Text style={styles.promptText}>
            {weather.cityNotFound
              ? `Couldn’t find “${weather.city}”. Tap to change the city.`
              : locating
                ? 'Finding your location…'
                : 'Set your location to see the weather'}
          </Text>
        </Pressable>
      </Panel>
    );
  }

  if (weather.isError || !weather.data) {
    return (
      <Pressable onPress={() => weather.refresh()}>
        <Panel style={styles.card}>
          <Text style={styles.errorText}>Couldn’t load the weather. Tap to try again.</Text>
        </Panel>
      </Pressable>
    );
  }

  const w = weather.data;
  const ago = weather.isOffline ? minutesAgo(weather.updatedAt) : null;

  return (
    <Pressable onPress={() => router.push('/weather')}>
      <Panel style={styles.card}>
        <View style={styles.row}>
          <View style={styles.left}>
            <WeatherIcon condition={w.condition} size={30} color={Colors.lime} strokeWidth={1.7} />
            <View style={styles.leftText}>
              <View style={styles.tempRow}>
                <Text style={styles.temp}>{w.tempC}°</Text>
                <Text style={styles.condition}>{w.condition}</Text>
              </View>
              <Text style={styles.meta}>
                {w.city}, {w.lowC}° to {w.highC}°
              </Text>
            </View>
          </View>
          <View style={styles.right}>
            <View style={styles.statRow}>
              <IconDroplet size={12} color={Colors.textFaint} />
              <Text style={styles.statText}>{w.humidity}%</Text>
            </View>
            <View style={styles.statRow}>
              <IconWind size={12} color={Colors.textFaint} />
              <Text style={styles.statText}>{w.windKph} km/h</Text>
            </View>
          </View>
        </View>
        {ago && <Text style={styles.offlineText}>Updated {ago}</Text>}
      </Panel>
    </Pressable>
  );
}

export function WeatherCardSkeleton() {
  return (
    <Panel style={styles.card}>
      <View style={styles.row}>
        <View style={styles.left}>
          <View style={[styles.skeletonBlock, { width: 30, height: 30, borderRadius: 15 }]} />
          <View style={styles.leftText}>
            <View style={[styles.skeletonBlock, { width: 70, height: 16, marginBottom: 6 }]} />
            <View style={[styles.skeletonBlock, { width: 120, height: 11 }]} />
          </View>
        </View>
        <View style={styles.right}>
          <View style={[styles.skeletonBlock, { width: 40, height: 11, marginBottom: 6 }]} />
          <View style={[styles.skeletonBlock, { width: 50, height: 11 }]} />
        </View>
      </View>
    </Panel>
  );
}

const styles = StyleSheet.create({
  card: {
    paddingVertical: 13,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  left: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flexShrink: 1,
  },
  leftText: {
    flexShrink: 1,
  },
  tempRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
  },
  temp: {
    fontFamily: Fonts.extraBold,
    fontSize: 18,
    color: Colors.text,
    letterSpacing: -0.3,
  },
  condition: {
    fontFamily: Fonts.semiBold,
    fontSize: 14,
    color: 'rgba(255,255,255,0.7)',
  },
  meta: {
    fontFamily: Fonts.medium,
    fontSize: 12.5,
    color: Colors.textFaint,
    marginTop: 2,
  },
  right: {
    alignItems: 'flex-end',
    gap: 5,
  },
  statRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  statText: {
    fontFamily: Fonts.semiBold,
    fontSize: 13,
    color: 'rgba(255,255,255,0.65)',
  },
  offlineText: {
    fontFamily: Fonts.medium,
    fontSize: 12,
    color: Colors.textGhost,
    marginTop: 8,
  },
  promptRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  promptText: {
    flexShrink: 1,
    fontFamily: Fonts.medium,
    fontSize: 14,
    color: Colors.textMuted,
  },
  cityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  locationInput: {
    flex: 1,
    height: 42,
    borderRadius: Radii.md,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: Colors.fieldBorder,
    color: Colors.text,
    paddingHorizontal: 12,
    paddingVertical: 0,
    fontFamily: Fonts.medium,
    fontSize: 14.5,
  },
  errorText: {
    fontFamily: Fonts.medium,
    fontSize: 14,
    color: Colors.textMuted,
    textAlign: 'center',
  },
  skeletonBlock: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 4,
  },
});
