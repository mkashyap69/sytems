// A shared design, opened from its link. Works signed out. Remix copies it into my gallery and opens it in the Sandbox.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Btn, Card, Mono, Txt } from '../ui/kit';
import { C } from '../ui/theme';
import { community } from './client';
import { attempt, type FailureView } from './failure';
import { ReportButton } from './Report';
import { sharedSummary } from './sandbox';
import { CommunityFrame, FailureCard, Loader, Message, Row, useLoad } from './ui';
import { t } from '../i18n';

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
    <CommunityFrame title={t('community.sharedScreen.sharedDesign')} testID="shared">
      <Loader state={state} onRetry={reload} testID="shared-loading">
        {(s) => {
          const sum = sharedSummary(s);
          const names = s.graph.nodes.map((n) => (typeof n.plainName === 'string' ? n.plainName : String(n.kind)));
          return (
            <>
              <Card testID="shared-card">
                <Txt testID="shared-title" style={{ fontSize: 22, fontWeight: '800' }}>{sum.title}</Txt>
                <Txt testID="shared-byline" style={{ color: C.sub }}>{sum.byline}</Txt>
                <Mono style={{ fontSize: 13 }}>{sum.counts}</Mono>
                {sum.stats && <Mono testID="shared-stats" style={{ fontSize: 13 }}>{sum.stats}</Mono>}
                <Txt testID="shared-buildings" style={{ fontSize: 14, color: C.sub }}>{t('community.sharedScreen.buildings', { v1: names.join(', ') })}</Txt>
              </Card>
              <Txt style={{ color: C.sub }}>{t('community.sharedScreen.remixPutsACopyIn')}</Txt>
              <Row>
                <Btn testID="shared-remix" label={busy ? t('community.sharedScreen.remixing') : t('community.sharedScreen.remixThisDesign')} disabled={busy} onPress={() => void remix()} />
                <Btn testID="shared-block" small tone="secondary" label={t('community.sharedScreen.blockThisAuthor')} onPress={() => void block()} />
              </Row>
              <ReportButton testID="shared-report" target={{ targetType: 'blueprint', targetId: String(token) }} />
              <Message testID="shared-message" tone="good" text={message} />
              {failure && <FailureCard failure={failure} testID="shared-failure" />}
            </>
          );
        }}
      </Loader>
      <Btn testID="shared-home" small tone="sand" label={t('community.sharedScreen.backToTown')} onPress={() => router.dismissTo('/')} />
    </CommunityFrame>
  );
}
