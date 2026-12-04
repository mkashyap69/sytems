// Friends: my friend code, add by code, requests, the friends list (weekly XP and streak), block and unblock.
import { useState } from 'react';
import { Btn, Card, Mono, PanelTitle, Txt } from '../ui/kit';
import { C } from '../ui/theme';
import { community } from './client';
import { attempt, type FailureView } from './failure';
import { codeProblem, friendRows, normaliseCode } from './social';
import { CommunityFrame, FailureCard, Field, Loader, Message, Row, copyOrShare, useLoad } from './ui';
import { t } from '../i18n';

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
    <CommunityFrame title={t('community.friendsScreen.friends')} testID="friends">
      <Card testID="friend-code-card">
        <PanelTitle>{t('community.friendsScreen.yourFriendCode')}</PanelTitle>
        <Loader state={code.state} onRetry={code.reload} testID="friend-code-loading">
          {(c) => (
            <>
              <Mono testID="friend-code" selectable style={{ fontSize: 28, letterSpacing: 3 }}>{c.code}</Mono>
              <Txt style={{ fontSize: 13, color: C.sub }}>{t('community.friendsScreen.shareItWithSomeoneYou')}</Txt>
              <Row>
                <Btn testID="friend-code-copy" small tone="sand" label={t('community.friendsScreen.copyCode')} onPress={() => void copyOrShare(c.code, 'My Stackopolis friend code').then((h) => setMessage(h === 'copied' ? 'Code copied.' : h === 'shared' ? 'Shared.' : 'Could not copy. Select the code and copy it.'))} />
              </Row>
            </>
          )}
        </Loader>
      </Card>

      <Card>
        <PanelTitle>{t('community.friendsScreen.addAFriend')}</PanelTitle>
        <Field testID="friend-add-input" label={t('community.friendsScreen.theirFriendCode')} value={typed} onChangeText={setTyped} autoCapitalize="characters" autoCorrect={false} maxLength={12} />
        <Btn testID="friend-add" small label={t('community.friendsScreen.sendRequest')} onPress={() => void add()} />
        <Message testID="friends-message" tone="good" text={message} />
        {failure && <FailureCard failure={failure} testID="friends-failure" />}
      </Card>

      <Loader state={requests.state} onRetry={requests.reload} testID="requests-loading">
        {(r) =>
          r.incoming.length > 0 || r.outgoingCount > 0 ? (
            <Card testID="friend-requests">
              <PanelTitle>{t('community.friendsScreen.requests')}</PanelTitle>
              {r.incoming.map((q) => (
                <Row key={q.id} testID={`request-${q.id}`}>
                  <Txt style={{ flex: 1, minWidth: 120 }}>{t('community.friendsScreen.wantsToBeFriends', { displayName: q.displayName })}</Txt>
                  <Btn testID={`request-accept-${q.id}`} small tone="good" label={t('community.friendsScreen.accept')} onPress={() => void act(community.friends.accept(q.id), 'You are now friends.')} />
                  <Btn testID={`request-decline-${q.id}`} small tone="sand" label={t('community.friendsScreen.decline')} onPress={() => void act(community.friends.decline(q.id), 'Request declined.')} />
                </Row>
              ))}
              {r.outgoingCount > 0 && <Txt style={{ fontSize: 13, color: C.sub }}>{t('community.friendsScreen.sentWaitingForAnAnswer', { outgoingCount: r.outgoingCount })}</Txt>}
            </Card>
          ) : null
        }
      </Loader>

      <Card testID="friend-list">
        <PanelTitle>{t('community.friendsScreen.friends')}</PanelTitle>
        <Loader state={friends.state} onRetry={friends.reload} testID="friends-loading">
          {(list) =>
            list.length === 0 ? (
              <Txt testID="friends-empty" style={{ color: C.sub }}>{t('community.friendsScreen.noFriendsYetTradeCodes')}</Txt>
            ) : (
              friendRows(list).map((f) => (
                <Row key={f.id} testID={`friend-${f.id}`}>
                  <Txt style={{ flex: 1, minWidth: 140 }}>
                    <Txt style={{ fontWeight: '800' }}>{f.name}</Txt>
                    {`  ${f.line}`}
                  </Txt>
                  <Btn testID={`friend-remove-${f.id}`} small tone="sand" label={t('community.friendsScreen.remove')} onPress={() => void act(community.friends.remove(f.id), 'Friend removed.')} />
                  <Btn testID={`friend-block-${f.id}`} small tone="sand" label={t('community.friendsScreen.block')} accessibilityHint={t('community.friendsScreen.hidesThemFromYouAnd')} onPress={() => void act(community.blocks.add({ friendshipId: f.id }), 'Blocked. You can undo this below.')} />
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
              <PanelTitle>{t('community.friendsScreen.blocked')}</PanelTitle>
              {list.map((b) => (
                <Row key={b.id} testID={`block-${b.id}`}>
                  <Txt style={{ flex: 1 }}>{b.displayName}</Txt>
                  <Btn testID={`unblock-${b.id}`} small tone="sand" label={t('community.friendsScreen.unblock')} onPress={() => void act(community.blocks.remove(b.id), 'Unblocked.')} />
                </Row>
              ))}
            </Card>
          ) : null
        }
      </Loader>
    </CommunityFrame>
  );
}
