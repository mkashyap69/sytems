import { useRouter, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { dueCards } from '@stackopolis/game-core/core';
import { usePlayer } from '../progress';
import { Txt } from './kit';
import { Svg, Path, Rect, Circle } from './svg';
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

/** Thin line icons from the Studio mockups (20px, 1.5 stroke). Active is light, inactive is grey. */
function TabIcon({ id, color }: { id: TabId; color: string }) {
  const p = { stroke: color, strokeWidth: 1.5, fill: 'none' } as const;
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={20} height={20} viewBox="0 0 20 20">
        {id === 'home' && <Path d="M3 9 L10 3 L17 9 V17 H3 Z" {...p} />}
        {id === 'town' && (
          <>
            <Rect x={3} y={8} width={5} height={9} {...p} />
            <Rect x={10} y={3} width={7} height={14} {...p} />
          </>
        )}
        {id === 'path' && (
          <>
            <Circle cx={5} cy={15} r={2} {...p} />
            <Circle cx={15} cy={5} r={2} {...p} />
            <Path d="M7 15 H12 C15 15 15 10 12 10 H8 C5 10 5 5 8 5 H13" {...p} />
          </>
        )}
        {id === 'review' && (
          <>
            <Rect x={3} y={6} width={11} height={10} rx={1} {...p} />
            <Path d="M6 6 V4 H17 V13 H14" {...p} />
          </>
        )}
        {id === 'profile' && (
          <>
            <Circle cx={10} cy={7} r={3.5} {...p} />
            <Path d="M3.5 17 C4.5 13 15.5 13 16.5 17" {...p} />
          </>
        )}
      </Svg>
    </View>
  );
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
          <TabIcon id={tab.id} color={tab.id === active ? C.ink : C.inactive} />
          <Txt style={{ fontSize: 11, fontWeight: tab.id === active ? '600' : '400', color: tab.id === active ? C.ink : C.muted }}>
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
  content: { alignItems: 'center', padding: 20, paddingTop: 24, paddingBottom: 28 },
  column: { width: '100%', maxWidth: 560, gap: 20 },
  bar: { flexDirection: 'row', backgroundColor: C.bg, borderTopWidth: 1, borderTopColor: C.line, paddingTop: 6, paddingBottom: 8 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 4, minHeight: 52 },
});
