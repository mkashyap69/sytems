// Profile > Your data: download everything we hold as JSON, or delete the account with a typed confirmation.
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Platform, Share } from 'react-native';
import { Btn, Card, Txt } from '../ui/kit';
import { C } from '../ui/theme';
import { signOutLocal } from '../services/loader';
import { community } from './client';
import { attempt, type FailureView } from './failure';
import { CONFIRM_PHRASE, DELETE_BLOCKED_HINT, WHAT_IS_REMOVED, WHAT_STAYS, canDelete, exportFileName, exportText } from './privacy';
import { CommunityFrame, FailureCard, Field, Message } from './ui';

/** Web: a file download. Phone: the share sheet with the JSON as text (save it to Files, mail it to yourself). */
async function deliver(name: string, text: string): Promise<'downloaded' | 'shared' | 'unavailable'> {
  try {
    if (Platform.OS === 'web') {
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return 'downloaded';
    }
    await Share.share({ title: name, message: text });
    return 'shared';
  } catch {
    return 'unavailable';
  }
}

export function YourDataScreen() {
  const router = useRouter();
  const [exportMsg, setExportMsg] = useState('');
  const [exportFailure, setExportFailure] = useState<FailureView | null>(null);
  const [busy, setBusy] = useState(false);
  const [typed, setTyped] = useState('');
  const [deleteFailure, setDeleteFailure] = useState<FailureView | null>(null);
  const [deleted, setDeleted] = useState(false);

  const doExport = async () => {
    setBusy(true);
    setExportFailure(null);
    setExportMsg('');
    const r = await attempt(community.privacy.export());
    setBusy(false);
    if (!r.ok) return setExportFailure(r.failure);
    const how = await deliver(exportFileName(Date.now()), exportText(r.data));
    setExportMsg(how === 'downloaded' ? 'Your data was downloaded as a JSON file.' : how === 'shared' ? 'Your data is ready in the share sheet.' : 'Could not hand over the file. Try again.');
  };

  const doDelete = async () => {
    if (!canDelete(typed) || busy) return;
    setBusy(true);
    setDeleteFailure(null);
    const r = await attempt(community.privacy.deleteAccount());
    setBusy(false);
    if (!r.ok) return setDeleteFailure(r.failure);
    await signOutLocal().catch(() => {});
    setDeleted(true);
  };

  if (deleted) {
    return (
      <CommunityFrame title="Your data" testID="your-data">
        <Card testID="deleted">
          <Txt style={{ fontSize: 20, fontWeight: '800' }}>Your account was deleted.</Txt>
          <Txt>Everything listed on the previous screen was removed from our servers. Your progress on this device is still here, and you can keep playing as a guest.</Txt>
          <Btn testID="deleted-home" label="Back to town" onPress={() => router.dismissTo('/')} />
        </Card>
      </CommunityFrame>
    );
  }

  return (
    <CommunityFrame title="Your data" testID="your-data">
      <Card testID="export-card">
        <Txt style={{ fontWeight: '800', fontSize: 18 }}>Download your data</Txt>
        <Txt style={{ color: C.sub }}>Everything we hold about you as one JSON file: your progress, designs, reviews, friendships, guild and team seats. Other people appear by display name only.</Txt>
        <Btn testID="export-data" label={busy ? 'Working...' : Platform.OS === 'web' ? 'Download my data' : 'Share my data'} disabled={busy} onPress={() => void doExport()} />
        <Message testID="export-message" tone="good" text={exportMsg} />
        {exportFailure && <FailureCard failure={exportFailure} testID="export-failure" />}
      </Card>

      <Card testID="delete-card">
        <Txt style={{ fontWeight: '800', fontSize: 18 }}>Delete my account</Txt>
        <Txt style={{ fontWeight: '700' }}>This cannot be undone. It removes:</Txt>
        {WHAT_IS_REMOVED.map((t) => (
          <Txt key={t} style={{ fontSize: 14 }}>{`- ${t}`}</Txt>
        ))}
        <Txt style={{ fontWeight: '700', marginTop: 6 }}>What stays:</Txt>
        {WHAT_STAYS.map((t) => (
          <Txt key={t} style={{ fontSize: 14 }}>{`- ${t}`}</Txt>
        ))}
        <Txt style={{ fontSize: 13, color: C.sub }}>{DELETE_BLOCKED_HINT}</Txt>
        <Field testID="delete-confirm-input" label={`Type ${CONFIRM_PHRASE} to confirm`} value={typed} onChangeText={setTyped} autoCapitalize="characters" autoCorrect={false} />
        <Btn testID="delete-account" tone="dark" label={busy ? 'Deleting...' : 'Delete my account'} disabled={!canDelete(typed) || busy} onPress={() => void doDelete()} />
        {deleteFailure && <FailureCard failure={deleteFailure} testID="delete-failure" />}
      </Card>
    </CommunityFrame>
  );
}
