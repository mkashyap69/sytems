import { Stack } from 'expo-router';

export default function DojoLayout() {
  return <Stack screenOptions={{ headerShown: false, animation: 'none' }} />;
}
