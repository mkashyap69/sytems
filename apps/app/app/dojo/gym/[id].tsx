import { useLocalSearchParams } from 'expo-router';
import { LazyGymScreen } from '../../../features/practice/lazy';

export default function Route() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <LazyGymScreen id={String(id)} />;
}
