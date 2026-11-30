import { Stack } from 'expo-router';
import { AppServices } from '../features/telemetry/Bridge';
import { C, FONT } from '../features/ui/theme';

export default function RootLayout() {
  return (
    <>
    <AppServices />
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
      <Stack.Screen name="map" options={{ title: 'Map' }} />
      <Stack.Screen name="dev/pip" options={{ title: 'Pip (dev)' }} />
    </Stack>
    </>
  );
}
