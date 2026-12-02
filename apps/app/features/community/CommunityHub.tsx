// Community: one place that links to everything social and shared, plus Plans and Your data.
import { useRouter, type Href } from 'expo-router';
import { View } from 'react-native';
import { Btn, Card, Txt } from '../ui/kit';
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
        <Card key={s.heading} testID={`community-${s.heading.toLowerCase().replace(/[^a-z]+/g, '-')}`}>
          <Txt style={{ fontWeight: '800', fontSize: 18 }}>{s.heading}</Txt>
          {s.entries.map((e) => (
            <View key={e.id} style={{ gap: 4 }}>
              <Btn testID={`community-open-${e.id}`} small tone="sand" label={e.title} accessibilityHint={e.plain} onPress={() => router.push(e.href)} />
              <Txt style={{ fontSize: 13, color: C.sub }}>{e.plain}</Txt>
            </View>
          ))}
        </Card>
      ))}
    </CommunityFrame>
  );
}
