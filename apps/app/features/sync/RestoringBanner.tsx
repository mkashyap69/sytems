// A one-line notice on Home and Profile while a member's progress is being downloaded.
import { Card, Txt } from '../ui/kit';
import { C } from '../ui/theme';
import { useHydration } from './runtime';

export function RestoringBanner() {
  const { status } = useHydration();
  if (status === 'idle') return null;
  return (
    <Card testID="restoring">
      <Txt accessibilityLiveRegion="polite" style={{ fontWeight: '700' }}>{status === 'running' ? 'Restoring your progress...' : 'Restoring your progress is taking a while.'}</Txt>
      {status === 'failed' && <Txt style={{ fontSize: 14, color: C.sub }}>You can keep playing. We will try again soon.</Txt>}
    </Card>
  );
}
