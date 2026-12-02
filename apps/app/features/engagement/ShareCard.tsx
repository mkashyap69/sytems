// A share card rendered from game-core's buildSharePayload, plus a Share button.
// No names, ids or e-mail: the payload has none. Daily Incident cells carry a label as well as a color.
import { useState } from 'react';
import { Platform, Share, View } from 'react-native';
import { buildSharePayload, type ShareInput } from '@stackopolis/game-core/share';
import { Btn, StarRow, Txt } from '../ui/kit';
import { C } from '../ui/theme';
import { outcomeMessage, shareCard, type ShareEnv } from './share';
import { t } from '../i18n';

const CELL_STYLE = {
  pass: { bg: '#DCF5E3', edge: C.good, word: 'Pass' },
  near: { bg: '#FFF1C2', edge: C.amber, word: 'Near' },
  fail: { bg: '#FDE4E1', edge: C.bad, word: 'Fail' },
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
        style={{ backgroundColor: '#FFFDF7', borderRadius: 18, borderWidth: 2, borderColor: C.ink, borderBottomWidth: 6, padding: 16, gap: 8 }}
      >
        <Txt style={{ fontSize: 12, fontWeight: '800', color: C.sub, letterSpacing: 1 }}>{t('community.shareCard.stackopolis')}</Txt>
        <Txt testID={`${testID}-title`} style={{ fontSize: 22, fontWeight: '800' }}>{payload.title}</Txt>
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
                  style={{ backgroundColor: s.bg, borderColor: s.edge, borderWidth: 2, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, minWidth: 92 }}
                >
                  <Txt style={{ fontSize: 12, fontWeight: '800' }}>{s.word}</Txt>
                  <Txt style={{ fontSize: 13 }}>{c.label}</Txt>
                </View>
              );
            })}
          </View>
        )}
        <View style={{ gap: 2, marginTop: 4 }}>
          {payload.stats.map((s) => (
            <Txt key={s.label} style={{ fontSize: 14 }}>{`${s.label}: ${s.value}`}</Txt>
          ))}
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <Btn testID={`${testID}-share`} small tone="sand" label={t('community.shareCard.share')} onPress={() => void onShare()} />
        {message !== '' && <Txt testID={`${testID}-message`} accessibilityLiveRegion="polite" style={{ fontSize: 14, color: C.sub, flex: 1 }}>{message}</Txt>}
      </View>
    </View>
  );
}
