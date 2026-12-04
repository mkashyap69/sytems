import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Txt } from '../ui/kit';
import { Path, Svg } from '../ui/svg';
import { C } from '../ui/theme';
import { t } from '../i18n';

/** Page shell for the engagement screens (Achievements, Shop, Leagues, Daily Incident): a Back link, a title, scrolling content. */
export function ScreenFrame({ title, testID, children, scroll = true }: { title: string; testID: string; children: ReactNode; scroll?: boolean }) {
  const router = useRouter();
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} testID={testID}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: C.line }}>
        <Pressable
          testID="screen-back"
          accessibilityRole="button"
          accessibilityLabel={t('community.screenFrame.back')}
          onPress={back}
          hitSlop={8}
          style={{ width: 36, height: 36, borderRadius: 10, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' }}
        >
          <Svg width={14} height={14} viewBox="0 0 14 14">
            <Path d="M9 2.5 L4.5 7 L9 11.5" stroke={C.ink} strokeWidth={1.6} fill="none" />
          </Svg>
        </Pressable>
        <Txt accessibilityRole="header" style={{ fontSize: 17, fontWeight: '600', flex: 1, letterSpacing: -0.2 }}>{title}</Txt>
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
