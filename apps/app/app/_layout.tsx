import { Stack } from 'expo-router';
import { StudioStatusBar } from '../features/ui/StudioStatusBar';
import { Fragment, useEffect, useState } from 'react';
import { ServicesHost } from '../features/services/lazy';
import { initLocale, t, useLocale } from '../features/i18n';
import { applyDirection } from '../features/i18n/direction';
import { reloadContentForLocale, useContentIndexReady } from '../features/level/content';
import { useStudioFonts } from '../features/ui/fonts';
import { C, fontFor } from '../features/ui/theme';

/** The Phase 3-4 community screens (features/community); all draw their own header. */
const COMMUNITY_ROUTES = ['community', 'sandbox', 'gallery', 'shared/[token]', 'events', 'event/[id]', 'plans', 'friends', 'guild', 'reviews', 'teams', 'team/[id]', 'team-invite/[token]', 'your-data'];

export default function RootLayout() {
  // Sync, telemetry bridge, reminders and achievement toasts live in one lazy chunk (features/services) that starts
  // after first paint, so the first screen never waits for it.
  // The saved language loads at start-up; changing it remounts the screens (key) so every t() call reads the new catalog.
  const { locale } = useLocale();
  const [services, setServices] = useState(false);
  const fontsReady = useStudioFonts();
  const indexReady = useContentIndexReady();
  useEffect(() => {
    void initLocale();
  }, []);
  useEffect(() => {
    applyDirection(locale);
    reloadContentForLocale();
  }, [locale]);
  useEffect(() => {
    const h = setTimeout(() => setServices(true), 0);
    return () => clearTimeout(h);
  }, []);
  if (!fontsReady || !indexReady) return null;
  return (
    <Fragment>
    <StudioStatusBar />
    {services && <ServicesHost />}
    <Stack
      key={locale}
      screenOptions={{
        headerStyle: { backgroundColor: C.bg },
        headerTintColor: C.ink,
        headerTitleStyle: { fontFamily: fontFor('600'), fontSize: 15 },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: C.bg },
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="onboarding" options={{ headerShown: false, gestureEnabled: false }} />
      <Stack.Screen name="town" options={{ headerShown: false }} />
      <Stack.Screen name="path" options={{ headerShown: false }} />
      <Stack.Screen name="review" options={{ headerShown: false }} />
      <Stack.Screen name="profile" options={{ headerShown: false }} />
      <Stack.Screen name="level/[id]" options={{ headerShown: false }} />
      <Stack.Screen name="achievements" options={{ headerShown: false }} />
      <Stack.Screen name="shop" options={{ headerShown: false }} />
      <Stack.Screen name="leagues" options={{ headerShown: false }} />
      <Stack.Screen name="daily" options={{ headerShown: false }} />
      <Stack.Screen name="dojo" options={{ headerShown: false }} />
      <Stack.Screen name="sprint" options={{ headerShown: false }} />
      <Stack.Screen name="gate/[id]" options={{ headerShown: false }} />
      {COMMUNITY_ROUTES.map((name) => (
        <Stack.Screen key={name} name={name} options={{ headerShown: false }} />
      ))}
      <Stack.Screen name="map" options={{ title: t('common.layout.map') }} />
      <Stack.Screen name="dev/pip" options={{ title: 'Pip (dev)' }} />
    </Stack>
    </Fragment>
  );
}
