// Accept a team invite from its link (/team-invite/<token>). The player confirms first; nothing joins on open.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Btn, Card, Txt } from '../ui/kit';
import { community } from './client';
import { attempt, type FailureView } from './failure';
import { CommunityFrame, FailureCard } from './ui';
import { t } from '../i18n';

export function TeamInviteScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<FailureView | null>(null);
  const [joined, setJoined] = useState<{ id: string; name: string } | null>(null);

  const accept = async () => {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    const r = await attempt(community.teams.acceptInvite(String(token)));
    setBusy(false);
    if (!r.ok) return setFailure(r.failure);
    setJoined(r.data);
  };

  return (
    <CommunityFrame title={t('community.teamInviteScreen.teamInvite')} testID="team-invite">
      {joined ? (
        <Card testID="invite-joined">
          <Txt testID="invite-joined-name" style={{ fontSize: 20, fontWeight: '800' }}>{t('community.teamInviteScreen.youJoined', { name: joined.name })}</Txt>
          <Txt>{t('community.teamInviteScreen.teamAdminsCanSeeYour')}</Txt>
          <Btn testID="invite-open-team" small label={t('community.teamInviteScreen.openTheTeam')} onPress={() => router.replace(`/team/${joined.id}`)} />
        </Card>
      ) : (
        <Card testID="invite-card">
          <Txt style={{ fontSize: 20, fontWeight: '800' }}>{t('community.teamInviteScreen.youWereInvitedToA')}</Txt>
          <Txt>{t('community.teamInviteScreen.ifYouJoinTheTeam')}</Txt>
          <Btn testID="invite-accept" label={busy ? t('community.teamInviteScreen.joining') : t('community.teamInviteScreen.joinTheTeam')} tone="good" disabled={busy} onPress={() => void accept()} />
          {failure && <FailureCard failure={failure} testID="invite-failure" />}
        </Card>
      )}
    </CommunityFrame>
  );
}
