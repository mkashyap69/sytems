// Seasonal events: what is open now, join, play, and the leaderboard.
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import type { SeasonalEvent } from '@stackopolis/api-client';
import { Btn, Card, Mono, PanelTitle, Txt } from '../ui/kit';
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
      <Mono style={{ fontSize: 11, letterSpacing: 0.8, color: C.muted }}>{card.left.toUpperCase()}</Mono>
      <Txt testID={`event-name-${ev.id}`} style={{ fontSize: 20, fontWeight: '600', letterSpacing: -0.3 }}>{card.name}</Txt>
      {card.brief !== '' && <Txt>{card.brief}</Txt>}
      <Txt style={{ fontSize: 14 }}>{t('community.eventsScreen.rewardForOrMore', { reward: card.reward, minStars: card.minStars })}</Txt>
      {card.mine && <Txt testID={`event-mine-${ev.id}`} style={{ fontSize: 14, fontWeight: '700' }}>{t('community.eventsScreen.yourBest', { mine: card.mine })}</Txt>}
      <Row>
        {!card.joined && <Btn testID={`event-join-${ev.id}`} small tone="sand" label={t('community.eventsScreen.join')} onPress={() => void join()} />}
        {card.playable && <Btn testID={`event-play-${ev.id}`} small label={card.joined ? t('community.eventsScreen.play') : t('community.eventsScreen.joinAndPlay')} onPress={() => router.push(`/event/${ev.id}`)} />}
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
      <PanelTitle>{t('community.eventsScreen.leaderboard')}</PanelTitle>
      <Txt testID={`${idPrefix}-reward-line`} style={{ fontSize: 13, color: C.sub }}>{view.rewardLine}</Txt>
      {view.empty && <Txt style={{ color: C.sub }}>{t('community.eventsScreen.nobodyHasPostedYet')}</Txt>}
      {view.rows.map((r) => (
        <View key={r.rank} testID={`${idPrefix}-row-${r.rank}`} style={{ flexDirection: 'row', gap: 8, backgroundColor: r.isMe ? '#16181D' : 'transparent', borderRadius: 8, paddingVertical: 10, paddingHorizontal: 8, minHeight: 44, alignItems: 'center' }}>
          <Mono style={{ width: 28, color: r.isMe ? C.ink : C.muted }}>{String(r.rank)}</Mono>
          <Txt style={{ flex: 1, fontWeight: r.isMe ? '600' : '400' }}>{r.name}</Txt>
          <Mono style={{ fontSize: 12, color: C.sub }}>{t('community.eventsScreen.of3Stars', { stars: r.stars, cost: r.cost, p99: r.p99 })}</Mono>
        </View>
      ))}
      {view.me && (
        <View testID={`${idPrefix}-row-me`} style={{ flexDirection: 'row', gap: 8, backgroundColor: '#16181D', borderRadius: 8, paddingVertical: 10, paddingHorizontal: 8, minHeight: 44, alignItems: 'center' }}>
          <Mono style={{ width: 28 }}>{String(view.me.rank)}</Mono>
          <Txt style={{ flex: 1, fontWeight: '600' }}>{t('community.eventsScreen.you')}</Txt>
          <Mono style={{ fontSize: 12, color: C.sub }}>{t('community.eventsScreen.of3Stars', { stars: view.me.stars, cost: view.me.cost, p99: view.me.p99 })}</Mono>
        </View>
      )}
    </View>
  );
}
