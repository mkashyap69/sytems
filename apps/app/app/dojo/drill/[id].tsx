import { useLocalSearchParams } from 'expo-router';
import { LazyDrillScreen } from '../../../features/practice/lazy';

export default function Route() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <LazyDrillScreen id={String(id)} />;
}
