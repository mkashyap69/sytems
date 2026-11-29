import type { Beat } from '@stackopolis/content-schema';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Btn, Card, Txt } from '../../ui/kit';
import { C } from '../../ui/theme';

type Of<T extends Beat['type']> = Extract<Beat, { type: T }>;
interface Props<T extends Beat['type']> {
  beat: Of<T>;
  onAdvance: () => void;
}

const Shell = ({ children, footer }: { children: React.ReactNode; footer: React.ReactNode }) => (
  <View style={{ flex: 1 }}>
    <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>{children}</ScrollView>
    <View style={{ padding: 16, alignItems: 'center' }}>{footer}</View>
  </View>
);

function Feedback({ ok, text }: { ok: boolean; text: string }) {
  return (
    <Card style={{ backgroundColor: ok ? '#E6F6EC' : '#FDE4E1' }}>
      <Txt style={{ fontWeight: '800', color: ok ? C.goodDark : C.badDark }}>{ok ? 'Right' : 'Not quite'}</Txt>
      <Txt style={{ lineHeight: 23 }}>{text}</Txt>
    </Card>
  );
}

/** Gremlin attack: a town problem, pick the cause. */
export function Gremlin({ beat, onAdvance }: Props<'gremlinAttack'>) {
  const [picked, setPicked] = useState<number | null>(null);
  const ok = picked !== null && beat.options[picked]!.correct;
  return (
    <Shell footer={picked !== null && <Btn testID="advance" label="Continue" onPress={onAdvance} />}>
      <Card style={{ borderBottomColor: C.bad }}>
        <Txt style={{ fontWeight: '800', color: C.badDark, fontSize: 13 }}>GREMLIN ATTACK</Txt>
        <Txt style={{ fontSize: 18, lineHeight: 26 }}>{beat.event}</Txt>
      </Card>
      <Txt style={{ fontSize: 20, fontWeight: '700' }}>{beat.question}</Txt>
      {beat.options.map((o, i) => (
        <Btn
          key={i}
          testID={`option-${i}`}
          label={o.text}
          tone={picked === i ? (o.correct ? 'good' : 'dark') : 'sand'}
          disabled={picked !== null}
          onPress={() => setPicked(i)}
        />
      ))}
      {picked !== null && <Feedback ok={ok} text={beat.explanation} />}
    </Shell>
  );
}

/** Tradeoff duel: two options with pros and cons. */
export function Tradeoff({ beat, onAdvance }: Props<'tradeoffDuel'>) {
  const [picked, setPicked] = useState<number | null>(null);
  return (
    <Shell footer={picked !== null && <Btn testID="advance" label="Continue" onPress={onAdvance} />}>
      <Txt style={{ fontSize: 20, fontWeight: '700', lineHeight: 28 }}>{beat.prompt}</Txt>
      {beat.options.map((o, i) => (
        <Card key={i} style={picked === i ? { borderBottomColor: C.primary } : undefined}>
          <Txt style={{ fontSize: 18, fontWeight: '800' }}>{o.label}</Txt>
          {o.pros.map((p, j) => (
            <Txt key={`p${j}`} style={{ color: C.goodDark }}>{`Pro: ${p}`}</Txt>
          ))}
          {o.cons.map((p, j) => (
            <Txt key={`c${j}`} style={{ color: C.badDark }}>{`Con: ${p}`}</Txt>
          ))}
          <Btn testID={`duel-${i}`} small label={picked === i ? 'Chosen' : 'Choose this'} tone={picked === i ? 'primary' : 'sand'} disabled={picked !== null} onPress={() => setPicked(i)} />
        </Card>
      ))}
      {picked !== null && <Feedback ok={picked === beat.bestOption} text={`Best here: ${beat.options[beat.bestOption]!.label}. ${beat.explanation}`} />}
    </Shell>
  );
}

/** Simple fallback: multiple choice. */
export function Quiz({ beat, onAdvance }: Props<'quiz'>) {
  const [picked, setPicked] = useState<number | null>(null);
  return (
    <Shell footer={picked !== null && <Btn testID="advance" label="Continue" onPress={onAdvance} />}>
      <Txt style={{ fontSize: 20, fontWeight: '700', lineHeight: 28 }}>{beat.question}</Txt>
      {beat.choices.map((c, i) => (
        <Btn key={i} label={c} tone={picked === i ? (i === beat.answerIndex ? 'good' : 'dark') : 'sand'} disabled={picked !== null} onPress={() => setPicked(i)} />
      ))}
      {picked !== null && <Feedback ok={picked === beat.answerIndex} text={beat.explanation} />}
    </Shell>
  );
}

/** Simple fallback: put each item in a bucket, then check. */
export function SortIt({ beat, onAdvance }: Props<'sortIt'>) {
  const [choice, setChoice] = useState<Record<number, string>>({});
  const [checked, setChecked] = useState(false);
  const done = beat.items.every((_, i) => choice[i] !== undefined);
  const right = beat.items.filter((it, i) => choice[i] === it.bucket).length;
  return (
    <Shell footer={checked ? <Btn testID="advance" label="Continue" onPress={onAdvance} /> : <Btn label="Check" disabled={!done} onPress={() => setChecked(true)} />}>
      <Txt style={{ fontSize: 20, fontWeight: '700' }}>{beat.prompt}</Txt>
      {beat.items.map((it, i) => (
        <Card key={i}>
          <Txt style={{ fontWeight: '700' }}>{it.text}</Txt>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {beat.buckets.map((b) => (
              <Btn key={b} small label={b} tone={choice[i] === b ? 'primary' : 'sand'} disabled={checked} onPress={() => setChoice((c) => ({ ...c, [i]: b }))} />
            ))}
          </View>
          {checked && <Txt style={{ color: choice[i] === it.bucket ? C.goodDark : C.badDark }}>{choice[i] === it.bucket ? 'Right' : `Not quite: it belongs in ${it.bucket}`}</Txt>}
        </Card>
      ))}
      {checked && <Txt style={{ fontWeight: '700' }}>{`${right} of ${beat.items.length} right`}</Txt>}
    </Shell>
  );
}

/** Simple fallback: tap the steps in order. */
export function SequenceIt({ beat, onAdvance }: Props<'sequenceIt'>) {
  const [taken, setTaken] = useState<number[]>([]);
  const [miss, setMiss] = useState(false);
  // Fixed shuffle: reverse the steps so the order is not given away.
  const order = beat.steps.map((_, i) => i).reverse();
  const done = taken.length === beat.steps.length;
  return (
    <Shell footer={done && <Btn testID="advance" label="Continue" onPress={onAdvance} />}>
      <Txt style={{ fontSize: 20, fontWeight: '700' }}>{beat.prompt}</Txt>
      {order.map((i) => (
        <Btn
          key={i}
          testID={`step-${i}`}
          label={taken.includes(i) ? `${taken.indexOf(i) + 1}. ${beat.steps[i]}` : beat.steps[i]!}
          tone={taken.includes(i) ? 'good' : 'sand'}
          disabled={taken.includes(i)}
          onPress={() => {
            if (i === taken.length) {
              setTaken([...taken, i]);
              setMiss(false);
            } else setMiss(true);
          }}
        />
      ))}
      {miss && <Txt style={{ color: C.badDark, fontWeight: '700' }}>Not that one yet. Which step comes next?</Txt>}
    </Shell>
  );
}
