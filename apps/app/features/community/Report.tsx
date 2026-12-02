// Report button: pick a reason, send. Enough reports from different players hide a post until a moderator decides.
import type { ReportReason, ReportTarget } from '@stackopolis/api-client';
import { useState } from 'react';
import { View } from 'react-native';
import { Btn } from '../ui/kit';
import { community } from './client';
import { attempt, type FailureView } from './failure';
import { FailureCard, Message, Row } from './ui';
import { t } from '../i18n';

export const REPORT_REASONS: readonly { id: ReportReason; label: string }[] = [
  { id: 'spam', label: 'Spam' },
  { id: 'abuse', label: 'Abuse' },
  { id: 'offensive', label: 'Offensive' },
  { id: 'other', label: 'Something else' },
];

export function ReportButton({ target, testID }: { target: ReportTarget; testID: string }) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [failure, setFailure] = useState<FailureView | null>(null);

  const send = async (reason: ReportReason) => {
    setFailure(null);
    const r = await attempt(community.report(target, reason));
    setOpen(false);
    if (!r.ok) return setFailure(r.failure);
    setMessage(r.data.status === 'already_reported' ? 'You already reported this. Thank you.' : 'Thank you. We will take a look.');
  };

  return (
    <View style={{ gap: 6 }}>
      {message ? (
        <Message testID={`${testID}-done`} tone="good" text={message} />
      ) : open ? (
        <Row testID={`${testID}-reasons`}>
          {REPORT_REASONS.map((r) => (
            <Btn key={r.id} testID={`${testID}-${r.id}`} small tone="sand" label={r.label} onPress={() => void send(r.id)} />
          ))}
          <Btn testID={`${testID}-cancel`} small tone="sand" label={t('community.report.cancel')} onPress={() => setOpen(false)} />
        </Row>
      ) : (
        <Btn testID={testID} small tone="sand" label={t('community.report.report')} accessibilityHint={t('community.report.tellUsThisPostBreaks')} onPress={() => setOpen(true)} />
      )}
      {failure && <FailureCard failure={failure} testID={`${testID}-failure`} />}
    </View>
  );
}
