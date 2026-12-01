// A shared design, opened from its link. Works signed out. Remix copies it into my gallery and opens it in the Sandbox.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Btn, Card, Txt } from '../ui/kit';
import { C } from '../ui/theme';
import { community } from './client';
import { attempt, type FailureView } from './failure';
import { ReportButton } from './Report';
import { sharedSummary } from './sandbox';
import { CommunityFrame, FailureCard, Loader, Message, Row, useLoad } from './ui';

export function SharedScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const router = useRouter();
  const { state, reload } = useLoad(() => attempt(community.blueprints.shared(String(token))), [token]);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<FailureView | null>(null);
  const [message, setMessage] = useState('');

  const remix = async () => {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    const r = await attempt(community.blueprints.remix(String(token)));
    setBusy(false);
    if (!r.ok) return setFailure(r.failure);
    router.replace(`/sandbox?from=${r.data.id}`);
  };
  const block = async () => {
    const r = await attempt(community.blocks.add({ shareToken: String(token) }));
    if (!r.ok) return setFailure(r.failure);
    setMessage('Blocked. You will not see their designs or reviews. You can undo this in Friends.');
  };

  return (
    <CommunityFrame title="Shared design" testID="shared">
      <Loader state={state} onRetry={reload} testID="shared-loading">
        {(s) => {
          const sum = sharedSummary(s);
          const names = s.graph.nodes.map((n) => (typeof n.plainName === 'string' ? n.plainName : String(n.kind)));
          return (
            <>
              <Card testID="shared-card">
                <Txt testID="shared-title" style={{ fontSize: 22, fontWeight: '800' }}>{sum.title}</Txt>
                <Txt testID="shared-byline" style={{ color: C.sub }}>{sum.byline}</Txt>
                <Txt>{sum.counts}</Txt>
                {sum.stats && <Txt testID="shared-stats">{sum.stats}</Txt>}
                <Txt testID="shared-buildings" style={{ fontSize: 14, color: C.sub }}>{`Buildings: ${names.join(', ')}`}</Txt>
              </Card>
              <Txt style={{ color: C.sub }}>Remix puts a copy in your gallery with a credit to the author, and opens it so you can change it and run it.</Txt>
              <Row>
                <Btn testID="shared-remix" label={busy ? 'Remixing...' : 'Remix this design'} tone="good" disabled={busy} onPress={() => void remix()} />
                <Btn testID="shared-block" small tone="sand" label="Block this author" onPress={() => void block()} />
              </Row>
              <ReportButton testID="shared-report" target={{ targetType: 'blueprint', targetId: String(token) }} />
              <Message testID="shared-message" tone="good" text={message} />
              {failure && <FailureCard failure={failure} testID="shared-failure" />}
            </>
          );
        }}
      </Loader>
      <Btn testID="shared-home" small tone="sand" label="Back to town" onPress={() => router.dismissTo('/')} />
    </CommunityFrame>
  );
}
