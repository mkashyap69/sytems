import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { appNow } from '../progress/clock';
import { engagementApi } from '../services/loader';
import { Btn, Card, Txt } from '../ui/kit';
import { C } from '../ui/theme';
import { loadLeagueView, setOptAndLoad, type LeagueView } from './leagueView';
import { ScreenFrame } from './ScreenFrame';
import { t } from '../i18n';

const ZONE_COLOR = { promote: C.good, safe: C.sandDark, demote: C.bad } as const;

export function LeaguesScreen() {
  const router = useRouter();
  const [view, setView] = useState<LeagueView | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setView(await loadLeagueView(engagementApi, appNow()));
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const setOpt = async (optIn: boolean) => {
    setBusy(true);
    setView(await setOptAndLoad(engagementApi, optIn, appNow()));
    setBusy(false);
  };

  return (
    <ScreenFrame title={t('community.leaguesScreen.leagues')} testID="leagues">
      {!view && <Txt testID="leagues-loading" style={{ color: C.sub }}>{t('community.leaguesScreen.askingTheTownHall')}</Txt>}

      {view && view.kind !== 'standings' && (
        <Card testID={`leagues-${view.kind}`}>
          <Txt style={{ fontWeight: '800', fontSize: 18 }}>{view.kind === 'opt-in' ? t('community.leaguesScreen.joinALeague') : view.kind === 'guest' ? t('community.leaguesScreen.signInFirst') : view.kind === 'offline' ? t('community.leaguesScreen.youAreOffline') : t('community.leaguesScreen.leagues')}</Txt>
          <Txt testID="leagues-message" style={{ color: C.sub }}>{view.message}</Txt>
          {view.kind === 'opt-in' && <Btn testID="league-join" label={t('community.leaguesScreen.joinALeague')} tone="good" disabled={busy} onPress={() => void setOpt(true)} />}
          {view.kind === 'guest' && <Btn testID="league-go-profile" label={t('community.leaguesScreen.goToProfileToSign')} tone="sand" small onPress={() => router.push('/profile')} />}
          {(view.kind === 'offline' || view.kind === 'error') && <Btn testID="league-retry" label={t('community.leaguesScreen.tryAgain')} tone="sand" small onPress={() => void load()} />}
        </Card>
      )}

      {view?.kind === 'standings' && (
        <>
          <Card testID="leagues-standings">
            <Txt style={{ fontSize: 12, fontWeight: '800', color: C.sub }}>{t('community.leaguesScreen.thisWeek')}</Txt>
            <Txt testID="league-tier" style={{ fontSize: 26, fontWeight: '800' }}>{t('community.leaguesScreen.league', { tierName: view.tierName })}</Txt>
            <Txt testID="league-summary">{view.summary}</Txt>
            <View style={{ flexDirection: 'row', gap: 16, flexWrap: 'wrap' }}>
              <Txt testID="league-my-rank" style={{ fontWeight: '700' }}>{view.myRank ? t('community.leaguesScreen.rank', { myRank: view.myRank }) : t('community.leaguesScreen.notRankedYet')}</Txt>
              <Txt testID="league-my-xp" style={{ fontWeight: '700' }}>{t('community.leaguesScreen.xpThisWeek', { myXp: view.myXp })}</Txt>
              <Txt testID="league-time-left" style={{ color: C.sub }}>{view.timeLeft}</Txt>
            </View>
            <Txt testID="league-explainer" style={{ fontSize: 13, color: C.sub }}>{view.explainer}</Txt>
          </Card>

          <View style={{ gap: 6 }} testID="league-table" accessibilityRole="list">
            {view.rows.map((r) => (
              <View
                key={r.rank}
                testID={`league-row-${r.rank}`}
                accessible
                accessibilityLabel={t('community.leaguesScreen.rankXp', { rank: r.rank, name: r.name, weeklyXp: r.weeklyXp, zoneLabel: r.zoneLabel })}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: r.isMe ? '#EAF1FF' : C.card, borderRadius: 12, padding: 10, borderLeftWidth: 6, borderLeftColor: ZONE_COLOR[r.zone], borderWidth: r.isMe ? 2 : 0, borderColor: C.primary }}
              >
                <Txt style={{ width: 30, fontWeight: '800' }}>{String(r.rank)}</Txt>
                <Txt style={{ flex: 1, fontWeight: r.isMe ? '800' : '500' }}>{r.name}</Txt>
                <View style={{ alignItems: 'flex-end' }}>
                  <Txt style={{ fontWeight: '700' }}>{`${r.weeklyXp} XP`}</Txt>
                  <Txt style={{ fontSize: 12, color: C.sub }}>{r.zoneLabel}</Txt>
                </View>
              </View>
            ))}
          </View>
          <Btn testID="league-leave" small tone="sand" label={t('community.leaguesScreen.leaveLeagues')} disabled={busy} onPress={() => void setOpt(false)} />
        </>
      )}
    </ScreenFrame>
  );
}
