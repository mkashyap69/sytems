// Web only: an in-app banner for the day's reminder (no web push yet). Renders nothing on native.
import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { Btn, Card, Txt } from '../ui/kit';
import { C } from '../ui/theme';
import { useReminderBanner } from './runtime';
import { t } from '../i18n';

export function ReminderBanner() {
  const router = useRouter();
  const { banner, dismiss } = useReminderBanner();
  if (!banner) return null;
  return (
    <Card testID="reminder-banner">
      <Txt accessibilityLiveRegion="polite" style={{ fontWeight: '800' }}>{banner.title}</Txt>
      <Txt style={{ fontSize: 14, color: C.sub }}>{banner.body}</Txt>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Btn testID="reminder-dismiss" small tone="sand" label={t('services.reminderBanner.notNow')} onPress={dismiss} />
        {banner.kind === 'review-due' && <Btn testID="reminder-go" small label={t('services.reminderBanner.review')} onPress={() => router.replace('/review')} />}
      </View>
    </Card>
  );
}
