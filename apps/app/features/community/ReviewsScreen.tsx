// Community reviews: ask for a review of a shared design, browse open requests and review them (four scores plus words),
// and read the reviews on my own designs. Links and rude words are refused by the server; its message is shown as is.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import type { OpenReviewRequest } from '@stackopolis/api-client';
import { Btn, Card, Txt } from '../ui/kit';
import { C } from '../ui/theme';
import { community } from './client';
import { attempt, type FailureView } from './failure';
import { ReportButton } from './Report';
import { CRITERIA, REVIEW_TEXT, draftProblem, myRequestView, openRequestRow, readyReview, type Draft } from './reviews';
import { CommunityFrame, FailureCard, Field, Loader, Message, Row, useLoad } from './ui';
import { t } from '../i18n';

export function ReviewsScreen() {
  const { ask } = useLocalSearchParams<{ ask?: string }>();
  const mine = useLoad(() => attempt(community.reviews.mine()), []);
  const open = useLoad(() => attempt(community.reviews.open()), []);
  const designs = useLoad(() => attempt(community.blueprints.list()), []);
  const refresh = () => {
    mine.reload();
    open.reload();
    designs.reload();
  };

  return (
    <CommunityFrame title={t('community.reviewsScreen.designReviews')} testID="reviews">
      <Txt style={{ color: C.sub }}>{t('community.reviewsScreen.shareADesignAskFor')}</Txt>

      <Card testID="ask-card">
        <Txt style={{ fontWeight: '800' }}>{t('community.reviewsScreen.askForAReview')}</Txt>
        <Loader state={designs.state} onRetry={designs.reload} testID="ask-loading">
          {(list) => {
            const sharable = list.filter((b) => b.shared && !b.hidden);
            if (sharable.length === 0) return <Txt testID="ask-none" style={{ color: C.sub }}>{t('community.reviewsScreen.shareOneOfYourDesigns')}</Txt>;
            return sharable.map((b) => <AskRow key={b.id} id={b.id} title={b.title} startOpen={ask === b.id} onAsked={refresh} />);
          }}
        </Loader>
      </Card>

      <Card testID="open-card">
        <Txt style={{ fontWeight: '800' }}>{t('community.reviewsScreen.designsWaitingForAReview')}</Txt>
        <Loader state={open.state} onRetry={open.reload} testID="open-loading">
          {(list) => (list.length === 0 ? <Txt testID="open-empty" style={{ color: C.sub }}>{t('community.reviewsScreen.nothingIsWaitingRightNow')}</Txt> : list.map((r) => <OpenRow key={r.id} req={r} onDone={refresh} />))}
        </Loader>
      </Card>

      <Card testID="mine-card">
        <Txt style={{ fontWeight: '800' }}>{t('community.reviewsScreen.reviewsOnMyDesigns')}</Txt>
        <Loader state={mine.state} onRetry={mine.reload} testID="mine-loading">
          {(list) =>
            list.length === 0 ? (
              <Txt testID="mine-empty" style={{ color: C.sub }}>{t('community.reviewsScreen.noRequestsYet')}</Txt>
            ) : (
              list.map((r) => {
                const v = myRequestView(r);
                return (
                  <View key={v.id} testID={`mine-${v.id}`} style={{ gap: 4, borderTopWidth: 1, borderTopColor: C.line, paddingTop: 8 }}>
                    <Txt style={{ fontWeight: '800' }}>{v.title}</Txt>
                    <Txt style={{ fontSize: 13, color: C.sub }}>{`${v.status}, ${v.count}`}</Txt>
                    {v.reviews.length > 0 && <Txt style={{ fontSize: 13 }}>{t('community.reviewsScreen.averages', { v1: v.averages.map((a) => `${a.label} ${a.value}`).join(', ') })}</Txt>}
                    {v.reviews.map((x) => (
                      <View key={x.id} testID={`review-${x.id}`} style={{ gap: 2, backgroundColor: C.bg, borderRadius: 10, padding: 8 }}>
                        <Txt style={{ fontWeight: '700' }}>{`${x.reviewer}: ${x.scores}`}</Txt>
                        <Txt testID={`review-text-${x.id}`}>{x.text}</Txt>
                        <ReportButton testID={`review-report-${x.id}`} target={{ targetType: 'review', targetId: x.id }} />
                      </View>
                    ))}
                    {v.open && <CloseRow id={v.id} onDone={refresh} />}
                  </View>
                );
              })
            )
          }
        </Loader>
      </Card>
    </CommunityFrame>
  );
}

function CloseRow({ id, onDone }: { id: string; onDone: () => void }) {
  const [failure, setFailure] = useState<FailureView | null>(null);
  return (
    <>
      <Btn
        testID={`close-${id}`}
        small
        tone="sand"
        label={t('community.reviewsScreen.closeThisRequest')}
        onPress={() =>
          void attempt(community.reviews.close(id)).then((r) => (r.ok ? onDone() : setFailure(r.failure)))
        }
      />
      {failure && <FailureCard failure={failure} testID={`close-failure-${id}`} />}
    </>
  );
}

function AskRow({ id, title, startOpen, onAsked }: { id: string; title: string; startOpen: boolean; onAsked: () => void }) {
  const [open, setOpen] = useState(startOpen);
  const [note, setNote] = useState('');
  const [failure, setFailure] = useState<FailureView | null>(null);
  const [message, setMessage] = useState('');

  const send = async () => {
    setFailure(null);
    const r = await attempt(community.reviews.request(id, note.trim()));
    if (!r.ok) return setFailure(r.failure);
    setOpen(false);
    setMessage('Asked. Other players can review it now.');
    onAsked();
  };

  return (
    <View testID={`ask-${id}`} style={{ gap: 6 }}>
      <Row>
        <Txt style={{ flex: 1, minWidth: 140, fontWeight: '700' }}>{title}</Txt>
        {!open && <Btn testID={`ask-open-${id}`} small label={t('community.reviewsScreen.askForAReview')} onPress={() => setOpen(true)} />}
      </Row>
      {open && (
        <>
          <Field testID={`ask-note-${id}`} label={t('community.reviewsScreen.whatShouldReviewersLookAt')} value={note} onChangeText={setNote} multiline maxLength={300} />
          <Btn testID={`ask-send-${id}`} small tone="good" label={t('community.reviewsScreen.sendRequest')} onPress={() => void send()} />
        </>
      )}
      <Message testID={`ask-message-${id}`} tone="good" text={message} />
      {failure && <FailureCard failure={failure} testID={`ask-failure-${id}`} />}
    </View>
  );
}

function OpenRow({ req, onDone }: { req: OpenReviewRequest; onDone: () => void }) {
  const router = useRouter();
  const row = openRequestRow(req);
  const [writing, setWriting] = useState(false);
  return (
    <View testID={`open-${row.id}`} style={{ gap: 6, borderTopWidth: 1, borderTopColor: C.line, paddingTop: 8 }}>
      <Txt style={{ fontWeight: '800' }}>{row.title}</Txt>
      <Txt style={{ fontSize: 13, color: C.sub }}>{`${row.by}, ${row.count}`}</Txt>
      {row.note !== '' && <Txt style={{ fontSize: 14 }}>{t('community.reviewsScreen.note', { note: row.note })}</Txt>}
      <Row>
        <Btn testID={`open-view-${row.id}`} small tone="sand" label={t('community.reviewsScreen.viewTheDesign')} onPress={() => router.push(`/shared/${row.token}`)} />
        {row.canReview && !writing && <Btn testID={`open-review-${row.id}`} small label={t('community.reviewsScreen.writeAReview')} onPress={() => setWriting(true)} />}
        {row.reviewedByMe && <Txt style={{ fontSize: 13, fontWeight: '700', color: C.goodDark }}>{t('community.reviewsScreen.youReviewedThis')}</Txt>}
      </Row>
      {writing && <ReviewForm requestId={row.id} onDone={() => { setWriting(false); onDone(); }} />}
      <ReportButton testID={`open-report-${row.id}`} target={{ targetType: 'review_request', targetId: row.id }} />
    </View>
  );
}

function ReviewForm({ requestId, onDone }: { requestId: string; onDone: () => void }) {
  const [draft, setDraft] = useState<Draft>({ ratings: {}, text: '' });
  const [problem, setProblem] = useState('');
  const [failure, setFailure] = useState<FailureView | null>(null);
  const [busy, setBusy] = useState(false);

  const send = async () => {
    const ready = readyReview(draft);
    if (!ready) return setProblem(draftProblem(draft) ?? '');
    setProblem('');
    setFailure(null);
    setBusy(true);
    const r = await attempt(community.reviews.leave(requestId, ready));
    setBusy(false);
    if (!r.ok) return setFailure(r.failure);
    onDone();
  };

  return (
    <View testID={`review-form-${requestId}`} style={{ gap: 8, backgroundColor: C.bg, borderRadius: 12, padding: 10 }}>
      {CRITERIA.map((c) => (
        <View key={c.id} style={{ gap: 4 }}>
          <Txt style={{ fontWeight: '700' }}>{`${c.label}: ${c.plain}`}</Txt>
          <Row>
            {[1, 2, 3, 4, 5].map((n) => (
              <Btn
                key={n}
                testID={`rate-${c.id}-${n}`}
                small
                tone={draft.ratings[c.id] === n ? 'dark' : 'sand'}
                selected={draft.ratings[c.id] === n}
                label={String(n)}
                accessibilityHint={t('community.reviewsScreen.scoreOf5', { label: c.label, n })}
                onPress={() => setDraft((d) => ({ ...d, ratings: { ...d.ratings, [c.id]: n } }))}
              />
            ))}
          </Row>
        </View>
      ))}
      <Field
        testID="review-text"
        label={t('community.reviewsScreen.yourReviewToCharacters', { min: REVIEW_TEXT.min, max: REVIEW_TEXT.max })}
        value={draft.text}
        onChangeText={(text) => setDraft((d) => ({ ...d, text }))}
        multiline
        maxLength={REVIEW_TEXT.max + 50}
      />
      <Message testID="review-problem" tone="bad" text={problem} />
      {failure && <FailureCard failure={failure} testID="review-failure" />}
      <Btn testID="review-submit" small tone="good" label={busy ? t('community.reviewsScreen.sending') : t('community.reviewsScreen.sendReview')} disabled={busy} onPress={() => void send()} />
    </View>
  );
}
