import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { appNow } from '../progress/clock';
import { engagementApi } from '../services/loader';
import { Btn, Mono, Panel, Txt } from '../ui/kit';
import { LeagueTable } from './LeagueTable';
import { C } from '../ui/theme';
import { loadLeagueView, setOptAndLoad, type LeagueView } from './leagueView';
import { ScreenFrame } from './ScreenFrame';
import { t } from '../i18n';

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
        <Panel testID={`leagues-${view.kind}`} style={{ padding: 18, gap: 10 }}>
          <Txt style={{ fontWeight: '600', fontSize: 18 }}>{view.kind === 'opt-in' ? t('community.leaguesScreen.joinALeague') : view.kind === 'guest' ? t('community.leaguesScreen.signInFirst') : view.kind === 'offline' ? t('community.leaguesScreen.youAreOffline') : t('community.leaguesScreen.leagues')}</Txt>
          <Txt testID="leagues-message" style={{ color: C.sub, lineHeight: 22 }}>{view.message}</Txt>
          {view.kind === 'opt-in' && <Btn testID="league-join" label={t('community.leaguesScreen.joinALeague')} disabled={busy} onPress={() => void setOpt(true)} />}
          {view.kind === 'guest' && <Btn testID="league-go-profile" label={t('community.leaguesScreen.goToProfileToSign')} tone="secondary" small onPress={() => router.push('/profile')} />}
          {(view.kind === 'offline' || view.kind === 'error') && <Btn testID="league-retry" label={t('community.leaguesScreen.tryAgain')} tone="secondary" small onPress={() => void load()} />}
        </Panel>
      )}

      {view?.kind === 'standings' && (
        <>
          <Panel testID="leagues-standings" title={t('community.leaguesScreen.thisWeek')} style={{ padding: 18, gap: 10 }}>
            <Txt testID="league-tier" style={{ fontSize: 26, fontWeight: '600', letterSpacing: -0.5 }}>{t('community.leaguesScreen.league', { tierName: view.tierName })}</Txt>
            <Txt testID="league-summary" style={{ lineHeight: 22 }}>{view.summary}</Txt>
            <View style={{ flexDirection: 'row', gap: 16, flexWrap: 'wrap' }}>
              <Mono testID="league-my-rank" style={{ fontSize: 14 }}>{view.myRank ? t('community.leaguesScreen.rank', { myRank: view.myRank }) : t('community.leaguesScreen.notRankedYet')}</Mono>
              <Mono testID="league-my-xp" style={{ fontSize: 14 }}>{t('community.leaguesScreen.xpThisWeek', { myXp: view.myXp })}</Mono>
              <Txt testID="league-time-left" style={{ color: C.muted, fontSize: 14 }}>{view.timeLeft}</Txt>
            </View>
          </Panel>

          <LeagueTable rows={view.rows} promoteCount={view.promoteCount} testID="league-table" rowTestIDPrefix="league-row" />
          <Txt testID="league-explainer" style={{ fontSize: 12, color: C.muted, lineHeight: 18 }}>{view.explainer}</Txt>
          <Btn testID="league-leave" small tone="secondary" label={t('community.leaguesScreen.leaveLeagues')} disabled={busy} onPress={() => void setOpt(false)} style={{ alignSelf: 'flex-start' }} />
        </>
      )}
    </ScreenFrame>
  );
}
