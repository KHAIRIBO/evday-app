import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { ApiError } from '@/api/client';
import { weatherApi } from '@/api/weather';
import { secureStorage } from '@/lib/secure-storage';
import type { WeatherDetailT } from '@workspace/shared/schema';

import { getWeatherLocation, setManualCity, type WeatherLocation } from './location';

const CACHE_KEY = 'khairibo.weatherCache';
// Shared, so a city changed on the details screen changes on Home too.
const LOCATION_QUERY = ['weather-location'];
// Matches the server's own cache TTL (apps/api/app/api/weather/route.ts) —
// no point re-fetching more often than the server would return fresh data.
const STALE_MS = 10 * 60 * 1000;

interface CachedWeather {
  data: WeatherDetailT;
  cachedAt: string;
}

async function readCache(): Promise<CachedWeather | null> {
  const raw = await secureStorage.getItem(CACHE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as CachedWeather;
  } catch {
    return null;
  }
}

async function writeCache(data: WeatherDetailT) {
  await secureStorage.setItem(CACHE_KEY, JSON.stringify({ data, cachedAt: new Date().toISOString() }));
}

/**
 * Real offline support: on fetch failure, falls back to the last
 * successful response persisted across app restarts (not just React
 * Query's in-memory cache) — "no fake current weather", per spec.
 */
export function useWeather() {
  const qc = useQueryClient();
  const place = useQuery({ queryKey: LOCATION_QUERY, queryFn: () => getWeatherLocation(), staleTime: Infinity });
  const location = place.data; // undefined = still resolving
  const [cached, setCached] = useState<CachedWeather | null | undefined>(undefined);

  useEffect(() => {
    readCache().then(setCached);
  }, []);

  const query = useQuery({
    queryKey: ['weather', location],
    queryFn: () => weatherApi.get(location!),
    enabled: Boolean(location),
    staleTime: STALE_MS,
    // The details screen swaps a spinner for WeatherCard when this fails. If showing the
    // card fetched again, the two would replace each other forever.
    retryOnMount: false,
  });

  useEffect(() => {
    if (query.data) writeCache(query.data).then(() => setCached({ data: query.data, cachedAt: new Date().toISOString() }));
  }, [query.data]);

  /** Asks for the phone's own location. Null when it can't be used. */
  async function locate() {
    const found = await getWeatherLocation(true);
    qc.setQueryData(LOCATION_QUERY, found);
    return found;
  }

  async function setCity(city: string) {
    await setManualCity(city);
    qc.setQueryData(LOCATION_QUERY, { type: 'city', city: city.trim() } satisfies WeatherLocation);
  }

  const resolvingLocation = location === undefined || cached === undefined;
  // A mistyped city isn't a connection problem: the last saved weather would only hide it.
  const cityNotFound = query.error instanceof ApiError && query.error.code === 'LOCATION_NOT_FOUND';
  const failed = query.isError && !cityNotFound;
  const data = query.data ?? (failed ? cached?.data : undefined);
  const isOffline = Boolean(failed && cached?.data);

  return {
    data,
    isLoading: resolvingLocation || (query.isFetching && !data),
    isError: failed && !cached?.data,
    isOffline,
    updatedAt: query.data ? new Date().toISOString() : cached?.cachedAt,
    needsLocation: !resolvingLocation && location === null,
    cityNotFound,
    /** The city the user typed, when that's what the weather is for. */
    city: location?.type === 'city' ? location.city : undefined,
    refresh: () => query.refetch(),
    locate,
    setCity,
  };
}
