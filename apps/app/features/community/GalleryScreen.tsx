// Blueprint Gallery: my saved designs. Open and run, share (copy a link) and stop sharing, delete.
// A design cannot be renamed; save a new copy instead.
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Btn, Card, Txt } from '../ui/kit';
import { C } from '../ui/theme';
import { getLevelTitle } from '../level/content';
import type { BlueprintSummary } from '@stackopolis/api-client';
import { community } from './client';
import { attempt, type FailureView } from './failure';
import { designCard, shareLink } from './sandbox';
import { CommunityFrame, FailureCard, Loader, Message, Row, appOrigin, copyOrShare, useLoad } from './ui';

export function GalleryScreen() {
  const router = useRouter();
  const { state, reload } = useLoad(() => attempt(community.blueprints.list()), []);
  return (
    <CommunityFrame title="Blueprint Gallery" testID="gallery">
      <Txt style={{ color: C.sub }}>Your saved designs. Only you see them until you share one with a link.</Txt>
      <Row>
        <Btn testID="gallery-new" small label="Build in the Sandbox" onPress={() => router.push('/sandbox')} />
      </Row>
      <Loader state={state} onRetry={reload} testID="gallery-loading">
        {(list) =>
          list.length === 0 ? (
            <Card testID="gallery-empty">
              <Txt style={{ fontWeight: '700' }}>No designs yet.</Txt>
              <Txt style={{ color: C.sub }}>Build something in the Sandbox, or save a design after a level, and it shows up here.</Txt>
            </Card>
          ) : (
            list.map((b) => <DesignRow key={b.id} b={b} onChanged={reload} />)
          )
        }
      </Loader>
    </CommunityFrame>
  );
}

function DesignRow({ b, onChanged }: { b: BlueprintSummary; onChanged: () => void }) {
  const router = useRouter();
  const card = designCard(b, getLevelTitle);
  const [link, setLink] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [failure, setFailure] = useState<FailureView | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const share = async () => {
    setFailure(null);
    const r = await attempt(community.blueprints.share(b.id));
    if (!r.ok) return setFailure(r.failure);
    setLink(shareLink(r.data.sharePath, appOrigin()));
    setMessage('Link ready. Anyone who has it can open this design.');
    onChanged();
  };
  const unshare = async () => {
    setFailure(null);
    const r = await attempt(community.blueprints.unshare(b.id));
    if (!r.ok) return setFailure(r.failure);
    setLink(null);
    setMessage('Sharing stopped. The old link no longer works.');
    onChanged();
  };
  const remove = async () => {
    setFailure(null);
    const r = await attempt(community.blueprints.remove(b.id));
    if (!r.ok) return setFailure(r.failure);
    onChanged();
  };
  const copy = async () => {
    if (!link) return;
    const how = await copyOrShare(link, card.title);
    setMessage(how === 'copied' ? 'Link copied.' : how === 'shared' ? 'Shared.' : 'Could not copy. Select the link and copy it.');
  };

  return (
    <Card testID={`design-${b.id}`}>
      <Txt testID={`design-title-${b.id}`} style={{ fontSize: 18, fontWeight: '800' }}>{card.title}</Txt>
      <Txt style={{ fontSize: 13, color: C.sub }}>{card.origin}</Txt>
      {card.stats && <Txt style={{ fontSize: 14 }}>{card.stats}</Txt>}
      {card.remixedFrom && <Txt style={{ fontSize: 13, color: C.sub }}>{`Remixed from ${card.remixedFrom}`}</Txt>}
      <Txt testID={`design-status-${b.id}`} style={{ fontSize: 13, fontWeight: '700' }}>{card.status}</Txt>
      <Row>
        <Btn testID={`design-open-${b.id}`} small label="Open and run" onPress={() => router.push(`/sandbox?from=${b.id}`)} />
        {b.shared ? (
          <>
            <Btn testID={`design-link-${b.id}`} small tone="sand" label="Get link" onPress={() => void share()} />
            <Btn testID={`design-unshare-${b.id}`} small tone="sand" label="Stop sharing" onPress={() => void unshare()} />
            <Btn testID={`design-review-${b.id}`} small tone="sand" label="Ask for a review" onPress={() => router.push(`/reviews?ask=${b.id}`)} />
          </>
        ) : (
          <Btn testID={`design-share-${b.id}`} small tone="sand" label="Share" disabled={b.hidden} onPress={() => void share()} />
        )}
        {confirmDelete ? (
          <>
            <Btn testID={`design-delete-yes-${b.id}`} small tone="dark" label="Yes, delete it" onPress={() => void remove()} />
            <Btn testID={`design-delete-no-${b.id}`} small tone="sand" label="Keep it" onPress={() => setConfirmDelete(false)} />
          </>
        ) : (
          <Btn testID={`design-delete-${b.id}`} small tone="sand" label="Delete" onPress={() => setConfirmDelete(true)} />
        )}
      </Row>
      {confirmDelete && <Txt style={{ fontSize: 13, color: C.sub }}>Deleting removes its share link and any review requests on it. This cannot be undone.</Txt>}
      {link && (
        <Row>
          <Txt testID={`design-link-text-${b.id}`} selectable style={{ fontSize: 13, flexShrink: 1 }}>{link}</Txt>
          <Btn testID={`design-copy-${b.id}`} small tone="good" label="Copy link" onPress={() => void copy()} />
        </Row>
      )}
      <Message testID={`design-message-${b.id}`} text={message} tone="good" />
      {failure && <FailureCard failure={failure} testID={`design-failure-${b.id}`} />}
    </Card>
  );
}
