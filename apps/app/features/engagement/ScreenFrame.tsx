import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Txt } from '../ui/kit';
import { C } from '../ui/theme';
import { t } from '../i18n';

/** Page shell for the engagement screens (Achievements, Shop, Leagues, Daily Incident): a Back link, a title, scrolling content. */
export function ScreenFrame({ title, testID, children, scroll = true }: { title: string; testID: string; children: ReactNode; scroll?: boolean }) {
  const router = useRouter();
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} testID={testID}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 6 }}>
        <Pressable testID="screen-back" accessibilityRole="button" accessibilityLabel={t('community.screenFrame.back')} onPress={back} hitSlop={10} style={{ minHeight: 44, minWidth: 44, justifyContent: 'center' }}>
          <Txt style={{ fontSize: 16, fontWeight: '800', color: C.primary }}>{t('community.screenFrame.back')}</Txt>
        </Pressable>
        <Txt accessibilityRole="header" style={{ fontSize: 22, fontWeight: '800', flex: 1 }}>{title}</Txt>
      </View>
      {scroll ? (
        <ScrollView contentContainerStyle={{ alignItems: 'center', padding: 16, paddingBottom: 32 }}>
          <View style={{ width: '100%', maxWidth: 560, gap: 14 }}>{children}</View>
        </ScrollView>
      ) : (
        <View style={{ flex: 1 }}>{children}</View>
      )}
    </SafeAreaView>
  );
}
