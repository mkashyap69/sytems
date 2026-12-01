import { useLocalSearchParams } from 'expo-router';
import { LazyGateScreen } from '../../features/practice/lazy';

export default function Route() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <LazyGateScreen id={String(id)} />;
}
