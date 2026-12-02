// A one-line notice on Home and Profile while a member's progress is being downloaded.
import { Card, Txt } from '../ui/kit';
import { C } from '../ui/theme';
import { useHydration } from './runtime';
import { t } from '../i18n';

export function RestoringBanner() {
  const { status } = useHydration();
  if (status === 'idle') return null;
  return (
    <Card testID="restoring">
      <Txt accessibilityLiveRegion="polite" style={{ fontWeight: '700' }}>{status === 'running' ? t('services.restoringBanner.restoringYourProgress') : t('services.restoringBanner.restoringYourProgressIsTaking')}</Txt>
      {status === 'failed' && <Txt style={{ fontSize: 14, color: C.sub }}>{t('services.restoringBanner.youCanKeepPlayingWe')}</Txt>}
    </Card>
  );
}
