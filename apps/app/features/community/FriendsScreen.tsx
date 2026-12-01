// Friends: my friend code, add by code, requests, the friends list (weekly XP and streak), block and unblock.
import { useState } from 'react';
import { Btn, Card, Txt } from '../ui/kit';
import { C } from '../ui/theme';
import { community } from './client';
import { attempt, type FailureView } from './failure';
import { codeProblem, friendRows, normaliseCode } from './social';
import { CommunityFrame, FailureCard, Field, Loader, Message, Row, copyOrShare, useLoad } from './ui';

export function FriendsScreen() {
  const code = useLoad(() => attempt(community.friends.code()), []);
  const requests = useLoad(() => attempt(community.friends.requests()), []);
  const friends = useLoad(() => attempt(community.friends.list()), []);
  const blocks = useLoad(() => attempt(community.blocks.list()), []);
  const [typed, setTyped] = useState('');
  const [message, setMessage] = useState('');
  const [failure, setFailure] = useState<FailureView | null>(null);

  const refresh = () => {
    requests.reload();
    friends.reload();
    blocks.reload();
  };
  const act = async <T,>(call: Promise<import('@stackopolis/api-client').CallResult<T>>, done: string) => {
    setFailure(null);
    const r = await attempt(call);
    if (!r.ok) return setFailure(r.failure);
    setMessage(done);
    refresh();
  };

  const add = async () => {
    const problem = codeProblem(typed);
    if (problem) return setMessage(problem);
    setFailure(null);
    const r = await attempt(community.friends.request(normaliseCode(typed)));
    if (!r.ok) return setFailure(r.failure);
    setTyped('');
    setMessage(r.data.status === 'accepted' ? 'You are now friends.' : 'Request sent. They will see it in their list.');
    refresh();
  };

  return (
    <CommunityFrame title="Friends" testID="friends">
      <Card testID="friend-code-card">
        <Txt style={{ fontWeight: '800' }}>Your friend code</Txt>
        <Loader state={code.state} onRetry={code.reload} testID="friend-code-loading">
          {(c) => (
            <>
              <Txt testID="friend-code" selectable style={{ fontSize: 28, fontWeight: '800', letterSpacing: 2 }}>{c.code}</Txt>
              <Txt style={{ fontSize: 13, color: C.sub }}>Share it with someone you know. They type it below to send you a request. It shows only your display name.</Txt>
              <Row>
                <Btn testID="friend-code-copy" small tone="sand" label="Copy code" onPress={() => void copyOrShare(c.code, 'My Stackopolis friend code').then((h) => setMessage(h === 'copied' ? 'Code copied.' : h === 'shared' ? 'Shared.' : 'Could not copy. Select the code and copy it.'))} />
              </Row>
            </>
          )}
        </Loader>
      </Card>

      <Card>
        <Txt style={{ fontWeight: '800' }}>Add a friend</Txt>
        <Field testID="friend-add-input" label="Their friend code" value={typed} onChangeText={setTyped} autoCapitalize="characters" autoCorrect={false} maxLength={12} />
        <Btn testID="friend-add" small label="Send request" onPress={() => void add()} />
        <Message testID="friends-message" tone="good" text={message} />
        {failure && <FailureCard failure={failure} testID="friends-failure" />}
      </Card>

      <Loader state={requests.state} onRetry={requests.reload} testID="requests-loading">
        {(r) =>
          r.incoming.length > 0 || r.outgoingCount > 0 ? (
            <Card testID="friend-requests">
              <Txt style={{ fontWeight: '800' }}>Requests</Txt>
              {r.incoming.map((q) => (
                <Row key={q.id} testID={`request-${q.id}`}>
                  <Txt style={{ flex: 1, minWidth: 120 }}>{`${q.displayName} wants to be friends`}</Txt>
                  <Btn testID={`request-accept-${q.id}`} small tone="good" label="Accept" onPress={() => void act(community.friends.accept(q.id), 'You are now friends.')} />
                  <Btn testID={`request-decline-${q.id}`} small tone="sand" label="Decline" onPress={() => void act(community.friends.decline(q.id), 'Request declined.')} />
                </Row>
              ))}
              {r.outgoingCount > 0 && <Txt style={{ fontSize: 13, color: C.sub }}>{`${r.outgoingCount} sent, waiting for an answer.`}</Txt>}
            </Card>
          ) : null
        }
      </Loader>

      <Card testID="friend-list">
        <Txt style={{ fontWeight: '800' }}>Friends</Txt>
        <Loader state={friends.state} onRetry={friends.reload} testID="friends-loading">
          {(list) =>
            list.length === 0 ? (
              <Txt testID="friends-empty" style={{ color: C.sub }}>No friends yet. Trade codes with someone to start.</Txt>
            ) : (
              friendRows(list).map((f) => (
                <Row key={f.id} testID={`friend-${f.id}`}>
                  <Txt style={{ flex: 1, minWidth: 140 }}>
                    <Txt style={{ fontWeight: '800' }}>{f.name}</Txt>
                    {`  ${f.line}`}
                  </Txt>
                  <Btn testID={`friend-remove-${f.id}`} small tone="sand" label="Remove" onPress={() => void act(community.friends.remove(f.id), 'Friend removed.')} />
                  <Btn testID={`friend-block-${f.id}`} small tone="sand" label="Block" accessibilityHint="Hides them from you and removes the friendship" onPress={() => void act(community.blocks.add({ friendshipId: f.id }), 'Blocked. You can undo this below.')} />
                </Row>
              ))
            )
          }
        </Loader>
      </Card>

      <Loader state={blocks.state} onRetry={blocks.reload} testID="blocks-loading">
        {(list) =>
          list.length > 0 ? (
            <Card testID="block-list">
              <Txt style={{ fontWeight: '800' }}>Blocked</Txt>
              {list.map((b) => (
                <Row key={b.id} testID={`block-${b.id}`}>
                  <Txt style={{ flex: 1 }}>{b.displayName}</Txt>
                  <Btn testID={`unblock-${b.id}`} small tone="sand" label="Unblock" onPress={() => void act(community.blocks.remove(b.id), 'Unblocked.')} />
                </Row>
              ))}
            </Card>
          ) : null
        }
      </Loader>
    </CommunityFrame>
  );
}
