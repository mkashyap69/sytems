// Stands in front of a Grand Expedition drill: worlds not finished, or no Pro plan, show a panel instead of the drill.
import type { DojoDrill } from '@stackopolis/content-schema';
import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { contentIndex } from '../level/content';
import { curriculum, usePlayer } from '../progress';
import { Btn, Panel, Txt } from '../ui/kit';
import { C } from '../ui/theme';
import { t } from '../i18n';
import { DojoShell } from './ui';
import { expeditionRows } from './unlock';
import { useExpeditionAccess } from './useExpeditionAccess';

export const worldNames = (ids: readonly string[]): string => ids.map((id) => contentIndex.world[id]?.title ?? id.toUpperCase()).join(', ');

export function ExpeditionGuard({ drill, children }: { drill: DojoDrill; children: ReactNode }) {
  const router = useRouter();
  const { state } = usePlayer();
  const row = expeditionRows([drill], curriculum, state)[0];
  const worldsOpen = !!row && row.unlocked;
  const access = useExpeditionAccess(worldsOpen);
  const leave = () => router.dismissTo('/dojo');
  if (!row || !worldsOpen)
    return (
      <DojoShell testID="expedition-locked">
        <Panel title={t('practice.expedition.locked')}>
          <Txt style={{ fontSize: 15, lineHeight: 22 }}>{t('practice.expedition.opensAfter', { worlds: worldNames(row?.missing ?? []) })}</Txt>
          <Btn testID="expedition-back" tone="secondary" label={t('practice.drillScreen.backToTheDojo')} onPress={leave} style={{ alignSelf: 'flex-start' }} />
        </Panel>
      </DojoShell>
    );
  if (access === 'allowed') return <>{children}</>;
  if (access === 'checking') return <DojoShell testID="expedition-checking"><Txt style={{ color: C.sub }}>{t('practice.expedition.checking')}</Txt></DojoShell>;
  return (
    <DojoShell testID="expedition-pro">
      <Panel title={t('practice.expedition.proTitle')}>
        <Txt style={{ fontSize: 15, lineHeight: 22 }}>{access === 'sign-in' ? t('practice.expedition.signIn') : access === 'offline' ? t('practice.expedition.offline') : t('practice.expedition.proBody')}</Txt>
        <Btn testID="expedition-see-plans" label={access === 'sign-in' ? t('sprint.goToProfile') : t('sprint.seePlans')} onPress={() => router.push(access === 'sign-in' ? '/profile' : '/plans')} style={{ alignSelf: 'flex-start' }} />
        <Btn testID="expedition-back" tone="secondary" label={t('practice.drillScreen.backToTheDojo')} onPress={leave} style={{ alignSelf: 'flex-start' }} />
      </Panel>
    </DojoShell>
  );
}
