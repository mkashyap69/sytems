// The second half of a Grand Expedition: after the Seven Doors, the incidents arrive one by one as Gremlin questions
// (same look as the Gremlin attack beat in a level), then the scorecard follows.
import type { Expedition } from '@stackopolis/content-schema';
import { useState } from 'react';
import { View } from 'react-native';
import { Btn, Panel, Txt } from '../ui/kit';
import { C } from '../ui/theme';
import { t } from '../i18n';
import { incidentCorrect } from './unlock';

export function ExpeditionIncidents({ expedition, onDone }: { expedition: Expedition; onDone: (picks: Record<string, number>) => void }) {
  const [at, setAt] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [picks, setPicks] = useState<Record<string, number>>({});
  const inc = expedition.incidents[at]!;
  const last = at + 1 >= expedition.incidents.length;
  const ok = picked !== null && incidentCorrect(inc, picked);
  const choose = (i: number) => {
    setPicked(i);
    setPicks((p) => ({ ...p, [inc.id]: i }));
  };
  const next = () => {
    if (last) return onDone(picks);
    setAt(at + 1);
    setPicked(null);
  };
  return (
    <View testID="expedition-incidents" style={{ gap: 16 }}>
      <Txt testID="expedition-incident-count" style={{ fontSize: 12, color: C.muted }}>{t('practice.expedition.incidentOf', { n: at + 1, total: expedition.incidents.length })}</Txt>
      <Panel title={t('practice.expedition.gremlinAttack')}>
        <Txt testID="expedition-event" style={{ fontSize: 18, lineHeight: 26 }}>{inc.event}</Txt>
      </Panel>
      <Txt style={{ fontSize: 20, fontWeight: '600', lineHeight: 28 }}>{inc.question}</Txt>
      {inc.options.map((o, i) => (
        <Btn
          key={i}
          testID={`expedition-option-${i}`}
          label={o.text}
          tone="secondary"
          {...(picked === i ? { verdict: o.correct ? ('right' as const) : ('wrong' as const) } : {})}
          disabled={picked !== null}
          onPress={() => choose(i)}
        />
      ))}
      {picked !== null && (
        <Panel testID="expedition-feedback" style={{ backgroundColor: ok ? C.goodBg : C.badBg }}>
          <Txt style={{ fontWeight: '600', color: ok ? C.goodText : C.badText }}>{ok ? t('practice.expedition.right') : t('practice.expedition.notQuite')}</Txt>
          <Txt style={{ lineHeight: 23 }}>{inc.explanation}</Txt>
        </Panel>
      )}
      {picked !== null && <Btn testID="expedition-next" label={last ? t('practice.expedition.seeMyScorecard') : t('practice.expedition.nextIncident')} onPress={next} />}
    </View>
  );
}
