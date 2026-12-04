// A boss level opens as a mock interview: a quiet header from Wren above the same build canvas, in the Studio look.
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Txt } from '../ui/kit';
import { C } from '../ui/theme';
import { WrenBubble } from './ui';
import { t } from '../i18n';

export function BossFrame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} testID="boss-board">
      <View style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12, gap: 8, borderBottomWidth: 1, borderBottomColor: C.line }} testID="boss-banner">
        <Txt style={{ fontSize: 11, letterSpacing: 0.8, color: C.muted, fontWeight: '500' }}>{t('practice.bossFrame.bossInterviewYourResultCounts').toUpperCase()}</Txt>
        <WrenBubble text={t('practice.bossFrame.wrenIsAtTheBoard', { title })} />
      </View>
      {children}
    </SafeAreaView>
  );
}
