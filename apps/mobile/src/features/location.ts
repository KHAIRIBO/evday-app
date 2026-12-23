import * as Location from 'expo-location';

import { secureStorage } from '@/lib/secure-storage';

const MANUAL_LOCATION_KEY = 'khairibo.manualLocationCity';

export type WeatherLocation = { type: 'coords'; lat: number; lon: number } | { type: 'city'; city: string };

/**
 * Device GPS when permission is available; the user's saved manual city
 * otherwise. Returns null only when neither is available — the caller
 * (WeatherCard) shows a "set your location" prompt in that case, never a
 * hardcoded default city.
 *
 * Asks for permission by itself only the first time, so a "no" isn't
 * questioned at every start. `askAgain` is for when the user taps the card.
 */
export async function getWeatherLocation(askAgain = false): Promise<WeatherLocation | null> {
  try {
    let { status } = await Location.getForegroundPermissionsAsync();
    if (status === 'undetermined' || (askAgain && status !== 'granted')) {
      ({ status } = await Location.requestForegroundPermissionsAsync());
    }
    if (status === 'granted') {
      // A recent fix is plenty for weather. A fresh one can hang forever indoors, so cap the wait.
      const pos =
        (await Location.getLastKnownPositionAsync({ maxAge: 60 * 60 * 1000 }).catch(() => null)) ??
        (await Promise.race([
          Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low }),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error('location timeout')), 10_000)),
        ]));
      return { type: 'coords', lat: pos.coords.latitude, lon: pos.coords.longitude };
    }
  } catch {
    // GPS unavailable/timed out (simulator, indoors, etc.) — fall through to manual.
  }

  const city = await secureStorage.getItem(MANUAL_LOCATION_KEY);
  return city ? { type: 'city', city } : null;
}

export async function getSavedManualCity(): Promise<string | null> {
  return secureStorage.getItem(MANUAL_LOCATION_KEY);
}

export async function setManualCity(city: string): Promise<void> {
  await secureStorage.setItem(MANUAL_LOCATION_KEY, city.trim());
}
