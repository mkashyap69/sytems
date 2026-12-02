// Teams: my teams, create one, or join with an invite link someone gave me.
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Btn, Card, Txt } from '../ui/kit';
import { C } from '../ui/theme';
import { community } from './client';
import { attempt, type FailureView } from './failure';
import { teamCard, tokenFromInput } from './teams';
import { CommunityFrame, FailureCard, Field, Loader, useLoad } from './ui';
import { t } from '../i18n';

export function TeamsScreen() {
  const router = useRouter();
  const { state, reload } = useLoad(() => attempt(community.teams.mine()), []);
  const [name, setName] = useState('');
  const [pasted, setPasted] = useState('');
  const [failure, setFailure] = useState<FailureView | null>(null);

  const create = async () => {
    setFailure(null);
    const r = await attempt(community.teams.create(name));
    if (!r.ok) return setFailure(r.failure);
    setName('');
    router.push(`/team/${r.data.id}`);
  };

  return (
    <CommunityFrame title={t('community.teamsScreen.teams')} testID="teams">
      <Txt style={{ color: C.sub }}>{t('community.teamsScreen.forACompanyOrStudy')}</Txt>
      <Loader state={state} onRetry={reload} testID="teams-loading">
        {(teams) =>
          teams.length === 0 ? (
            <Card testID="teams-empty">
              <Txt style={{ color: C.sub }}>{t('community.teamsScreen.youAreNotInA')}</Txt>
            </Card>
          ) : (
            teams.map((team) => {
              const c = teamCard(team);
              return (
                <Card key={c.id} testID={`team-${c.id}`}>
                  <Txt testID={`team-name-${c.id}`} style={{ fontSize: 20, fontWeight: '800' }}>{c.name}</Txt>
                  <Txt style={{ color: C.sub }}>{`${c.role}, ${c.line}`}</Txt>
                  <Txt style={{ fontSize: 13, color: C.sub }}>{c.plan}</Txt>
                  <Btn testID={`team-open-${c.id}`} small label={c.isAdmin ? t('community.teamsScreen.openTeamAndDashboard') : t('community.teamsScreen.openTeam')} onPress={() => router.push(`/team/${c.id}`)} />
                </Card>
              );
            })
          )
        }
      </Loader>
      <Card testID="team-create-card">
        <Txt style={{ fontWeight: '800' }}>{t('community.teamsScreen.createATeam')}</Txt>
        <Field testID="team-create-name" label={t('community.teamsScreen.teamName')} value={name} onChangeText={setName} maxLength={60} />
        <Btn testID="team-create" small tone="good" label={t('community.teamsScreen.createTeam')} onPress={() => void create()} />
        {failure && <FailureCard failure={failure} testID="team-create-failure" />}
      </Card>
      <Card testID="team-join-card">
        <Txt style={{ fontWeight: '800' }}>{t('community.teamsScreen.joinWithAnInvite')}</Txt>
        <Field testID="team-join-input" label={t('community.teamsScreen.pasteTheInviteLink')} value={pasted} onChangeText={setPasted} autoCapitalize="none" autoCorrect={false} />
        <Btn testID="team-join" small label={t('community.teamsScreen.openInvite')} disabled={pasted.trim() === ''} onPress={() => router.push(`/team-invite/${encodeURIComponent(tokenFromInput(pasted))}`)} />
      </Card>
    </CommunityFrame>
  );
}
