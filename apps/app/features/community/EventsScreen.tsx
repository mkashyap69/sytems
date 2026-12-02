// Seasonal events: what is open now, join, play, and the leaderboard.
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import type { SeasonalEvent } from '@stackopolis/api-client';
import { Btn, Card, Txt } from '../ui/kit';
import { C } from '../ui/theme';
import { community } from './client';
import { boardView, eventCard } from './events';
import { attempt, type FailureView } from './failure';
import { CommunityFrame, FailureCard, Loader, Message, Row, useLoad } from './ui';
import { t } from '../i18n';

export function EventsScreen() {
  const { state, reload } = useLoad(() => attempt(community.events.active()), []);
  return (
    <CommunityFrame title={t('community.eventsScreen.seasonalEvents')} testID="events">
      <Txt style={{ color: C.sub }}>{t('community.eventsScreen.limitedTimePuzzlesEveryoneGets')}</Txt>
      <Loader state={state} onRetry={reload} testID="events-loading">
        {(events) =>
          events.length === 0 ? (
            <Card testID="events-empty">
              <Txt style={{ fontWeight: '700' }}>{t('community.eventsScreen.noEventIsOpenRight')}</Txt>
              <Txt style={{ color: C.sub }}>{t('community.eventsScreen.checkBackSoonTheDaily')}</Txt>
            </Card>
          ) : (
            events.map((e) => <EventRow key={e.id} ev={e} onChanged={reload} />)
          )
        }
      </Loader>
    </CommunityFrame>
  );
}

function EventRow({ ev, onChanged }: { ev: SeasonalEvent; onChanged: () => void }) {
  const router = useRouter();
  const card = eventCard(ev, Date.now());
  const [failure, setFailure] = useState<FailureView | null>(null);
  const [board, setBoard] = useState<ReturnType<typeof boardView> | null>(null);
  const [message, setMessage] = useState('');

  const join = async () => {
    setFailure(null);
    const r = await attempt(community.events.join(ev.id));
    if (!r.ok) return setFailure(r.failure);
    setMessage('You are in. Press Play when you are ready.');
    onChanged();
  };
  const showBoard = async () => {
    setFailure(null);
    if (board) return setBoard(null);
    const r = await attempt(community.events.leaderboard(ev.id));
    if (!r.ok) return setFailure(r.failure);
    setBoard(boardView(r.data, card.minStars));
  };

  return (
    <Card testID={`event-${ev.id}`}>
      <Txt style={{ fontSize: 12, fontWeight: '800', color: C.sub }}>{card.left.toUpperCase()}</Txt>
      <Txt testID={`event-name-${ev.id}`} style={{ fontSize: 20, fontWeight: '800' }}>{card.name}</Txt>
      {card.brief !== '' && <Txt>{card.brief}</Txt>}
      <Txt style={{ fontSize: 14 }}>{t('community.eventsScreen.rewardForOrMore', { reward: card.reward, minStars: card.minStars })}</Txt>
      {card.mine && <Txt testID={`event-mine-${ev.id}`} style={{ fontSize: 14, fontWeight: '700' }}>{t('community.eventsScreen.yourBest', { mine: card.mine })}</Txt>}
      <Row>
        {!card.joined && <Btn testID={`event-join-${ev.id}`} small tone="sand" label={t('community.eventsScreen.join')} onPress={() => void join()} />}
        {card.playable && <Btn testID={`event-play-${ev.id}`} small label={card.joined ? t('community.eventsScreen.play') : t('community.eventsScreen.joinAndPlay')} tone="good" onPress={() => router.push(`/event/${ev.id}`)} />}
        <Btn testID={`event-board-${ev.id}`} small tone="sand" label={board ? t('community.eventsScreen.hideLeaderboard') : t('community.eventsScreen.leaderboard')} onPress={() => void showBoard()} />
      </Row>
      <Message testID={`event-message-${ev.id}`} tone="good" text={message} />
      {failure && <FailureCard failure={failure} testID={`event-failure-${ev.id}`} />}
      {board && <Board view={board} idPrefix={`event-${ev.id}`} />}
    </Card>
  );
}

export function Board({ view, idPrefix }: { view: ReturnType<typeof boardView>; idPrefix: string }) {
  return (
    <View testID={`${idPrefix}-leaderboard`} style={{ gap: 4 }}>
      <Txt style={{ fontWeight: '800' }}>{t('community.eventsScreen.leaderboard')}</Txt>
      <Txt testID={`${idPrefix}-reward-line`} style={{ fontSize: 13, color: C.sub }}>{view.rewardLine}</Txt>
      {view.empty && <Txt style={{ color: C.sub }}>{t('community.eventsScreen.nobodyHasPostedYet')}</Txt>}
      {view.rows.map((r) => (
        <View key={r.rank} testID={`${idPrefix}-row-${r.rank}`} style={{ flexDirection: 'row', gap: 8, backgroundColor: r.isMe ? '#EAF1FF' : 'transparent', borderRadius: 8, padding: 6 }}>
          <Txt style={{ width: 28, fontWeight: '800' }}>{String(r.rank)}</Txt>
          <Txt style={{ flex: 1, fontWeight: r.isMe ? '800' : '500' }}>{r.name}</Txt>
          <Txt style={{ fontSize: 13 }}>{t('community.eventsScreen.of3Stars', { stars: r.stars, cost: r.cost, p99: r.p99 })}</Txt>
        </View>
      ))}
      {view.me && (
        <View testID={`${idPrefix}-row-me`} style={{ flexDirection: 'row', gap: 8, backgroundColor: '#EAF1FF', borderRadius: 8, padding: 6 }}>
          <Txt style={{ width: 28, fontWeight: '800' }}>{String(view.me.rank)}</Txt>
          <Txt style={{ flex: 1, fontWeight: '800' }}>{t('community.eventsScreen.you')}</Txt>
          <Txt style={{ fontSize: 13 }}>{t('community.eventsScreen.of3Stars', { stars: view.me.stars, cost: view.me.cost, p99: view.me.p99 })}</Txt>
        </View>
      )}
    </View>
  );
}
