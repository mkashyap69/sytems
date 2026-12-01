// Accept a team invite from its link (/team-invite/<token>). The player confirms first; nothing joins on open.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Btn, Card, Txt } from '../ui/kit';
import { community } from './client';
import { attempt, type FailureView } from './failure';
import { CommunityFrame, FailureCard } from './ui';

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
    <CommunityFrame title="Team invite" testID="team-invite">
      {joined ? (
        <Card testID="invite-joined">
          <Txt testID="invite-joined-name" style={{ fontSize: 20, fontWeight: '800' }}>{`You joined ${joined.name}.`}</Txt>
          <Txt>Team admins can see your level progress and interview readiness. They cannot see your email or your designs.</Txt>
          <Btn testID="invite-open-team" small label="Open the team" onPress={() => router.replace(`/team/${joined.id}`)} />
        </Card>
      ) : (
        <Card testID="invite-card">
          <Txt style={{ fontSize: 20, fontWeight: '800' }}>You were invited to a team.</Txt>
          <Txt>If you join, the team's admins can see how many levels you have finished, your interview readiness score and when you were last active.</Txt>
          <Btn testID="invite-accept" label={busy ? 'Joining...' : 'Join the team'} tone="good" disabled={busy} onPress={() => void accept()} />
          {failure && <FailureCard failure={failure} testID="invite-failure" />}
        </Card>
      )}
    </CommunityFrame>
  );
}
