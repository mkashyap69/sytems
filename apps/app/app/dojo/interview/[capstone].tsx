import { useLocalSearchParams } from 'expo-router';
import { LazyInterviewScreen } from '../../../features/practice/lazy';

export default function Route() {
  const { capstone } = useLocalSearchParams<{ capstone: string }>();
  return <LazyInterviewScreen capstone={String(capstone)} />;
}
