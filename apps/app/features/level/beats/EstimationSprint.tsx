// Estimation Sprint: back-of-envelope sums with a log slider or a typed number. Feedback is in plain words ("too high by about 4x").
import type { EstimationSprintBeat } from '@stackopolis/content-schema';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { EstimateField } from '../../estimate/EstimateField';
import { Btn, Card, Txt } from '../../ui/kit';
import { C } from '../../ui/theme';
import { canCheck, gradeSprint, scaleOf, type Guesses } from './estimationSprint';
import { t } from '../../i18n';

interface Props {
  beat: EstimationSprintBeat;
  onAdvance: () => void;
  onAnswer?: (correct: boolean) => void;
}

export function EstimationSprint({ beat, onAdvance, onAnswer }: Props) {
  const [guesses, setGuesses] = useState<Guesses>({});
  const [checked, setChecked] = useState(false);
  const grade = checked ? gradeSprint(beat, guesses) : null;
  const check = () => {
    const g = gradeSprint(beat, guesses);
    setChecked(true);
    for (const ok of g.answers) onAnswer?.(ok);
  };
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
        <Txt style={{ fontSize: 13, fontWeight: '800', color: C.sub }}>{t('level.estimationSprint.estimationSprint')}</Txt>
        <Card>
          <Txt testID="es-scenario" style={{ fontSize: 17, lineHeight: 25 }}>{beat.scenario}</Txt>
          {beat.givens.map((g, i) => (
            <Txt key={i} style={{ color: C.sub }}>{`${g.label}: ${g.value}`}</Txt>
          ))}
        </Card>
        <Txt style={{ fontSize: 20, fontWeight: '700', lineHeight: 28 }}>{beat.prompt}</Txt>
        {beat.quantities.map((q) => {
          const s = grade?.perQuantity[q.id];
          return (
            <Card key={q.id} testID={`es-${q.id}`}>
              <Txt style={{ fontWeight: '800', fontSize: 17 }}>{q.plainLabel}</Txt>
              <Txt style={{ color: C.sub, fontSize: 13 }}>{t('level.estimationSprint.realTerm', { label: q.label })}</Txt>
              <EstimateField id={q.id} scale={scaleOf(q)} unit={q.unit} value={guesses[q.id] ?? null} disabled={checked} onChange={(v) => setGuesses((g) => ({ ...g, [q.id]: v }))} />
              {s && (
                <View testID={`es-${q.id}-feedback`} style={{ gap: 4, marginTop: 4 }}>
                  <Txt style={{ fontWeight: '800', color: s.credit >= 1 ? C.goodDark : C.badDark }}>{s.credit >= 1 ? t('level.estimationSprint.fullCredit') : s.credit > 0 ? t('level.estimationSprint.partlyThere') : t('level.estimationSprint.offTarget')}</Txt>
                  <Txt style={{ lineHeight: 22 }}>{s.feedback}</Txt>
                  {q.steps.map((st, i) => (
                    <Txt key={i} style={{ color: C.sub }}>{`${i + 1}. ${st}`}</Txt>
                  ))}
                </View>
              )}
            </Card>
          );
        })}
        {grade && beat.rememberThis && (
          <Card style={{ backgroundColor: '#FFF1C2' }}>
            <Txt style={{ fontWeight: '800', color: C.amberInk }}>{t('level.estimationSprint.numbersToRemember')}</Txt>
            <Txt testID="es-remember" style={{ lineHeight: 22 }}>{beat.rememberThis}</Txt>
          </Card>
        )}
        {grade && <Txt testID="es-score" style={{ fontWeight: '700' }}>{t('level.estimationSprint.ofInTheRightRange', { fullCredit: grade.fullCredit, length: beat.quantities.length })}</Txt>}
      </ScrollView>
      <View style={{ padding: 16, alignItems: 'center' }}>
        {!checked ? <Btn testID="es-check" label={t('level.estimationSprint.checkMyEstimates')} disabled={!canCheck(beat, guesses)} onPress={check} /> : <Btn testID="advance" label={t('level.estimationSprint.continue')} onPress={onAdvance} />}
      </View>
    </View>
  );
}
