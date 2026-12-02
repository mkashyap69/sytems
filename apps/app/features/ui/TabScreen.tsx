import { useRouter, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { dueCards } from '@stackopolis/game-core/core';
import { usePlayer } from '../progress';
import { Txt } from './kit';
import { C } from './theme';
import { k, t } from '../i18n';

export type TabId = 'home' | 'town' | 'path' | 'review' | 'profile';
const TABS: { id: TabId; label: string; href: Href }[] = [
  { id: 'home', label: k('common.tabScreen.tab.home'), href: '/' },
  { id: 'town', label: k('common.tabScreen.tab.town'), href: '/town' },
  { id: 'path', label: k('common.tabScreen.tab.path'), href: '/path' },
  { id: 'review', label: k('common.tabScreen.tab.review'), href: '/review' },
  { id: 'profile', label: k('common.tabScreen.tab.profile'), href: '/profile' },
];

/** A square block with a simple mark per tab, so the bar reads without color. */
function TabBlock({ active }: { active: boolean }) {
  return <View style={[styles.block, { backgroundColor: active ? C.primary : C.sandDark, borderBottomColor: active ? C.primaryDark : '#A99F88' }]} />;
}

export function TabBar({ active }: { active: TabId }) {
  const router = useRouter();
  const { state, now } = usePlayer();
  const due = dueCards(state, now).length;
  return (
    <View style={styles.bar} accessibilityRole="tablist">
      {TABS.map((tab) => (
        <Pressable
          key={tab.id}
          testID={`tab-${tab.id}`}
          accessibilityRole="tab"
          accessibilityState={{ selected: tab.id === active }}
          accessibilityLabel={tab.id === 'review' && due > 0 ? t('common.tabScreen.reviewDue', { due }) : t(tab.label)}
          onPress={() => (tab.id === active ? undefined : router.replace(tab.href))}
          style={styles.tab}
        >
          <TabBlock active={tab.id === active} />
          <Txt style={{ fontSize: 12, fontWeight: tab.id === active ? '800' : '500', color: tab.id === active ? C.ink : C.sub }}>
            {tab.id === 'review' && due > 0 ? t('common.tabScreen.review', { due }) : t(tab.label)}
          </Txt>
        </Pressable>
      ))}
    </View>
  );
}

/** Page shell for the four main screens: scrolling content plus the bottom bar. */
export function TabScreen({ active, children, testID }: { active: TabId; children: ReactNode; testID?: string }) {
  return (
    <SafeAreaView style={styles.root} testID={testID}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.column}>{children}</View>
      </ScrollView>
      <TabBar active={active} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  content: { alignItems: 'center', padding: 20, paddingBottom: 28 },
  column: { width: '100%', maxWidth: 560, gap: 14 },
  bar: { flexDirection: 'row', backgroundColor: C.card, borderTopWidth: 1, borderTopColor: C.line, paddingVertical: 6 },
  tab: { flex: 1, alignItems: 'center', gap: 3, paddingVertical: 4, minHeight: 48 },
  block: { width: 22, height: 18, borderRadius: 5, borderBottomWidth: 4 },
});
