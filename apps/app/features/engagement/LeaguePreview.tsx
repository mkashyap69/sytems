// Profile's league card: the top five of the player's league when signed in and opted in, otherwise one line and a link.
// The standings come from the same lazy engagement call the Leagues screen uses, so nothing heavy joins the first download.
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { appNow } from '../progress/clock';
import { engagementApi } from '../services/loader';
import { Btn, Panel, Txt } from '../ui/kit';
import { C } from '../ui/theme';
import { LeagueTable } from './LeagueTable';
import { loadLeagueView, type LeagueView } from './leagueView';
import { t } from '../i18n';

const PREVIEW_ROWS = 5;

export function LeaguePreview() {
  const router = useRouter();
  const [view, setView] = useState<LeagueView | null>(null);
  useEffect(() => {
    let live = true;
    void loadLeagueView(engagementApi, appNow()).then(
      (v) => live && setView(v),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, []);

  if (view?.kind === 'standings') {
    const top = view.rows.filter((r) => r.rank <= PREVIEW_ROWS);
    const me = view.rows.find((r) => r.isMe && r.rank > PREVIEW_ROWS);
    const rows = me ? [...top, me] : top;
    return (
      <View testID="profile-leagues" style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <Txt testID="profile-league-tier" style={{ fontSize: 13, fontWeight: '600' }}>{t('community.leaguesScreen.league', { tierName: view.tierName })}</Txt>
          <Txt style={{ fontSize: 13, color: C.muted }}>{view.timeLeft}</Txt>
        </View>
        <LeagueTable rows={rows} promoteCount={view.promoteCount} testID="profile-league-table" rowTestIDPrefix="profile-league-row" />
        <Txt style={{ fontSize: 12, color: C.muted, lineHeight: 18 }}>{view.explainer}</Txt>
        <Btn testID="open-leagues-profile" small tone="secondary" label={t('profile.leaguePreview.seeAll')} onPress={() => router.push('/leagues')} style={{ alignSelf: 'flex-start' }} />
      </View>
    );
  }
  return (
    <Panel testID="profile-leagues" title={t('profile.leaguePreview.title')}>
      <Txt style={{ fontSize: 14, color: C.sub, lineHeight: 21 }}>{t('profile.leaguePreview.line')}</Txt>
      <Btn testID="open-leagues-profile" small tone="secondary" label={t('profile.leaguePreview.open')} onPress={() => router.push('/leagues')} style={{ alignSelf: 'flex-start' }} />
    </Panel>
  );
}
