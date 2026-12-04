// A share card rendered from game-core's buildSharePayload, plus a Share button.
// No names, ids or e-mail: the payload has none. Daily Incident cells carry a label as well as a color.
import { useState } from 'react';
import { Platform, Share, View } from 'react-native';
import { buildSharePayload, type ShareInput } from '@stackopolis/game-core/share';
import { Btn, Mono, PipMark, StarRow, Txt } from '../ui/kit';
import { C } from '../ui/theme';
import { outcomeMessage, shareCard, type ShareEnv } from './share';
import { t } from '../i18n';

const CELL_STYLE = {
  pass: { color: C.goodText, word: 'Pass' },
  near: { color: C.warnText, word: 'Near' },
  fail: { color: C.badText, word: 'Fail' },
} as const;

function platformEnv(): ShareEnv {
  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator) : undefined;
  const env: ShareEnv = {};
  if (Platform.OS !== 'web') {
    env.share = async ({ title, message }) => {
      const r = await Share.share({ title, message });
      return r.action === Share.dismissedAction ? 'dismissed' : 'shared';
    };
  } else if (nav && typeof nav.share === 'function') {
    env.share = async ({ title, message }) => {
      try {
        await nav.share({ title, text: message });
        return 'shared';
      } catch (e) {
        if ((e as { name?: string }).name === 'AbortError') return 'dismissed';
        throw e;
      }
    };
  }
  if (nav?.clipboard && typeof nav.clipboard.writeText === 'function') env.copy = (t) => nav.clipboard.writeText(t);
  return env;
}

export function ShareCard({ input, testID = 'share-card' }: { input: ShareInput; testID?: string }) {
  const payload = buildSharePayload(input);
  const [message, setMessage] = useState('');
  const onShare = async () => {
    setMessage(outcomeMessage(await shareCard(payload, platformEnv())));
  };
  return (
    <View style={{ gap: 10 }}>
      <View
        testID={testID}
        accessible
        accessibilityLabel={payload.text.replace(/\n/g, '. ')}
        style={{ backgroundColor: C.card, borderRadius: 18, borderWidth: 1, borderColor: C.border, padding: 18, gap: 10 }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <PipMark size={28} />
          <Txt style={{ fontSize: 12, color: C.muted, letterSpacing: 0.8 }}>{t('community.shareCard.stackopolis').toUpperCase()}</Txt>
        </View>
        <Txt testID={`${testID}-title`} accessibilityRole="header" style={{ fontSize: 22, fontWeight: '600', letterSpacing: -0.4 }}>{payload.title}</Txt>
        <Txt style={{ fontSize: 15, color: C.sub }}>{payload.line}</Txt>
        {payload.stars !== null && <StarRow stars={payload.stars} size={30} />}
        {payload.cells && payload.cells.length > 0 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }} testID={`${testID}-cells`}>
            {payload.cells.map((c, i) => {
              const s = CELL_STYLE[c.result];
              return (
                <View
                  key={i}
                  testID={`${testID}-cell-${c.result}`}
                  style={{ backgroundColor: C.bg, borderColor: C.border, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, minWidth: 92 }}
                >
                  <Txt style={{ fontSize: 12, fontWeight: '600', color: s.color }}>{s.word}</Txt>
                  <Txt style={{ fontSize: 13 }}>{c.label}</Txt>
                </View>
              );
            })}
          </View>
        )}
        <View style={{ gap: 2, marginTop: 4 }}>
          {payload.stats.map((s) => (
            <Mono key={s.label} style={{ fontSize: 13 }}>{`${s.label}: ${s.value}`}</Mono>
          ))}
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <Btn testID={`${testID}-share`} small tone="secondary" label={t('community.shareCard.share')} onPress={() => void onShare()} />
        {message !== '' && <Txt testID={`${testID}-message`} accessibilityLiveRegion="polite" style={{ fontSize: 14, color: C.sub, flex: 1 }}>{message}</Txt>}
      </View>
    </View>
  );
}
