// "Save this design": stores a finished run in the Blueprint Gallery. Used by the Sandbox and after a level's Build beat.
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Btn, Txt } from '../ui/kit';
import { C } from '../ui/theme';
import { community } from './client';
import { attempt, type FailureView } from './failure';
import { levelSave, sandboxSave, type SandboxRun } from './sandbox';
import { FailureCard, Field, Message } from './ui';
import { t } from '../i18n';

type RunLike = Pick<SandboxRun, 'graph' | 'result' | 'evaluation'>;

interface Props {
  run: RunLike;
  /** Level builds are saved with their level; sandbox ones without. */
  levelId?: string;
  defaultTitle: string;
  openLabel?: string;
  testIDPrefix?: string;
}

export function SaveDesign({ run, levelId, defaultTitle, openLabel = 'Save this design', testIDPrefix = 'save-design' }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(defaultTitle);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [failure, setFailure] = useState<FailureView | null>(null);

  const save = async () => {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    const req = levelId ? levelSave(title, levelId, run) : sandboxSave(title, run as SandboxRun);
    const res = await attempt(community.blueprints.save(req));
    setBusy(false);
    if (res.ok) setSaved(true);
    else setFailure(res.failure);
  };

  if (saved) {
    return (
      <View style={{ gap: 6 }}>
        <Message testID={`${testIDPrefix}-done`} tone="good" text={t('community.saveDesign.savedToYourGallery')} />
        <Btn testID={`${testIDPrefix}-gallery`} small tone="sand" label={t('community.saveDesign.openMyGallery')} onPress={() => router.push('/gallery')} />
      </View>
    );
  }
  if (!open) return <Btn testID={`${testIDPrefix}-open`} small tone="sand" label={openLabel} onPress={() => setOpen(true)} />;
  return (
    <View style={{ gap: 8, width: '100%', maxWidth: 420 }}>
      <Field testID={`${testIDPrefix}-title`} label={t('community.saveDesign.nameThisDesign')} value={title} onChangeText={setTitle} maxLength={80} />
      <Txt style={{ fontSize: 12, color: C.sub }}>{t('community.saveDesign.onlyYouCanSeeIt')}</Txt>
      <Btn testID={`${testIDPrefix}-submit`} small tone="good" label={busy ? t('community.saveDesign.saving') : t('community.saveDesign.saveToGallery')} disabled={busy || title.trim().length === 0} onPress={() => void save()} />
      {failure && <FailureCard failure={failure} testID={`${testIDPrefix}-failure`} />}
    </View>
  );
}
