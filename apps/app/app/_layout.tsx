import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { ServicesHost } from '../features/services/lazy';
import { C, FONT } from '../features/ui/theme';

/** The Phase 3-4 community screens (features/community); all draw their own header. */
const COMMUNITY_ROUTES = ['community', 'sandbox', 'gallery', 'shared/[token]', 'events', 'event/[id]', 'plans', 'friends', 'guild', 'reviews', 'teams', 'team/[id]', 'team-invite/[token]', 'your-data'];

export default function RootLayout() {
  // Sync, telemetry bridge, reminders and achievement toasts live in one lazy chunk (features/services) that starts
  // after first paint, so the first screen never waits for it.
  const [services, setServices] = useState(false);
  useEffect(() => {
    const h = setTimeout(() => setServices(true), 0);
    return () => clearTimeout(h);
  }, []);
  return (
    <>
    {services && <ServicesHost />}
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: C.bg },
        headerTintColor: C.ink,
        headerTitleStyle: { fontFamily: FONT },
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
      <Stack.Screen name="gate/[id]" options={{ headerShown: false }} />
      {COMMUNITY_ROUTES.map((name) => (
        <Stack.Screen key={name} name={name} options={{ headerShown: false }} />
      ))}
      <Stack.Screen name="map" options={{ title: 'Map' }} />
      <Stack.Screen name="dev/pip" options={{ title: 'Pip (dev)' }} />
    </Stack>
    </>
  );
}
