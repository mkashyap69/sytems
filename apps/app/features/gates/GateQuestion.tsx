// One gate or placement question: quiz, true or false, or an estimate. Calls onAnswer once with the pick.
import type { GateQuestion as Q } from '@stackopolis/content-schema';
import type { GateAnswer } from '@stackopolis/dojo/gate';
import { useState } from 'react';
import { View } from 'react-native';
import { EstimateField } from '../estimate/EstimateField';
import { scaleFor } from '../estimate/logScale';
import { Btn, Card, Txt } from '../ui/kit';
import { t } from '../i18n';

interface Props {
  q: Q;
  onAnswer: (a: GateAnswer) => void;
}

export function GateQuestionView({ q, onAnswer }: Props) {
  const [guess, setGuess] = useState<number | null>(null);
  if (q.kind === 'quiz')
    return (
      <View style={{ gap: 10 }}>
        <Txt testID="gq-prompt" style={{ fontSize: 20, fontWeight: '600', lineHeight: 28, letterSpacing: -0.2 }}>{q.prompt}</Txt>
        {q.choices.map((c, i) => (
          <Btn key={i} testID={`gq-choice-${i}`} tone="secondary" label={c} onPress={() => onAnswer(i)} />
        ))}
      </View>
    );
  if (q.kind === 'trueFalse')
    return (
      <View style={{ gap: 10 }}>
        <Txt testID="gq-prompt" style={{ fontSize: 20, fontWeight: '600', lineHeight: 28, letterSpacing: -0.2 }}>{q.statement}</Txt>
        <Btn testID="gq-true" tone="secondary" label={t('practice.gateQuestion.true')} onPress={() => onAnswer(true)} />
        <Btn testID="gq-false" tone="secondary" label={t('practice.gateQuestion.false')} onPress={() => onAnswer(false)} />
      </View>
    );
  return (
    <View style={{ gap: 10 }}>
      <Txt testID="gq-prompt" style={{ fontSize: 20, fontWeight: '600', lineHeight: 28, letterSpacing: -0.2 }}>{q.prompt}</Txt>
      <Card>
        <EstimateField id={`gq-${q.id}`} scale={scaleFor({ accepted: q.accepted })} unit={q.unit} value={guess} onChange={setGuess} />
      </Card>
      <Btn testID="gq-answer" label={t('practice.gateQuestion.answer')} disabled={guess === null} onPress={() => guess !== null && onAnswer(guess)} />
    </View>
  );
}
