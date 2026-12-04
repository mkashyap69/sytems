// Community: one place that links to everything social and shared, plus Plans and Your data.
import { useRouter, type Href } from 'expo-router';
import { Pressable, View } from 'react-native';
import { LineIcon, SectionLabel, Txt } from '../ui/kit';
import { C } from '../ui/theme';
import { CommunityFrame } from './ui';
import { t } from '../i18n';

interface Entry {
  id: string;
  title: string;
  plain: string;
  href: Href;
}

const SECTIONS: { heading: string; entries: Entry[] }[] = [
  {
    heading: 'Build and share',
    entries: [
      { id: 'sandbox', title: 'Sandbox', plain: 'Build anything with every building, then test it against a steady day, a spike, a crash or a zone outage.', href: '/sandbox' },
      { id: 'gallery', title: 'Blueprint Gallery', plain: 'Your saved designs. Open, run, share a link or delete.', href: '/gallery' },
      { id: 'reviews', title: 'Design reviews', plain: 'Ask for feedback on a shared design, or review someone else\'s.', href: '/reviews' },
      { id: 'events', title: 'Seasonal events', plain: 'Limited-time puzzles with a leaderboard and a reward.', href: '/events' },
    ],
  },
  {
    heading: 'People',
    entries: [
      { id: 'friends', title: 'Friends', plain: 'Trade friend codes and see each other\'s week.', href: '/friends' },
      { id: 'guild', title: 'Guild', plain: 'A small group with a shared weekly XP board.', href: '/guild' },
      { id: 'teams', title: 'Teams', plain: 'For a company or study group: invites and a progress dashboard for admins.', href: '/teams' },
    ],
  },
  {
    heading: 'Your account',
    entries: [
      { id: 'plans', title: 'Plans', plain: 'What is free, what Pro adds, and your current plan.', href: '/plans' },
      { id: 'your-data', title: 'Your data', plain: 'Download everything we hold about you, or delete your account.', href: '/your-data' },
    ],
  },
];

export function CommunityHub() {
  const router = useRouter();
  return (
    <CommunityFrame title={t('community.communityHub.community')} testID="community">
      <Txt style={{ color: C.sub }}>{t('community.communityHub.everythingHereNeedsAConnection')}</Txt>
      {SECTIONS.map((s) => (
        <View key={s.heading} testID={`community-${s.heading.toLowerCase().replace(/[^a-z]+/g, '-')}`}>
          <SectionLabel style={{ paddingBottom: 4 }}>{s.heading}</SectionLabel>
          {s.entries.map((e, i) => (
            <Pressable
              key={e.id}
              testID={`community-open-${e.id}`}
              accessibilityRole="button"
              accessibilityLabel={e.title}
              accessibilityHint={e.plain}
              onPress={() => router.push(e.href)}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 12, borderBottomWidth: i === s.entries.length - 1 ? 0 : 1, borderBottomColor: C.line, opacity: pressed ? 0.7 : 1 })}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Txt style={{ fontSize: 15, fontWeight: '500' }}>{e.title}</Txt>
                <Txt style={{ fontSize: 13, lineHeight: 19, color: C.muted }}>{e.plain}</Txt>
              </View>
              <LineIcon name="chevron" size={14} color={C.inactive} />
            </Pressable>
          ))}
        </View>
      ))}
    </CommunityFrame>
  );
}
