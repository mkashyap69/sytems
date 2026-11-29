import type { Beat } from '@stackopolis/content-schema';
import { ScrollView, View } from 'react-native';
import { Btn, Card, Txt } from '../../ui/kit';
import { C } from '../../ui/theme';
import { getTerm } from '../content';

type CardsBeat = Extract<Beat, { type: 'pictureCards' }>;

export function PictureCards({ beat, step, onAdvance }: { beat: CardsBeat; step: number; onAdvance: () => void }) {
  const last = step >= beat.cards.length - 1;
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
        {beat.cards.slice(0, step + 1).map((c, i) => {
          const term = c.reveal ? getTerm(c.reveal.term) : undefined;
          return (
            <Card key={i} style={{ opacity: i === step ? 1 : 0.65 }}>
              <Txt style={{ fontSize: 12, fontWeight: '700', color: C.sub }}>{`Card ${i + 1} of ${beat.cards.length}`}</Txt>
              <Txt style={{ fontSize: 19, lineHeight: 27 }}>{c.plain}</Txt>
              {c.reveal && (
                <View style={{ marginTop: 8, gap: 8, padding: 12, borderRadius: 12, backgroundColor: '#EEF3FF' }} testID="reveal">
                  <Txt style={{ fontSize: 12, fontWeight: '700', color: C.sub }}>THE PLAIN NAME</Txt>
                  <Txt style={{ fontSize: 22, fontWeight: '800' }}>{term?.plain ?? c.reveal.term}</Txt>
                  <Txt style={{ fontSize: 12, fontWeight: '700', color: C.sub }}>THE REAL TERM</Txt>
                  <Txt style={{ fontSize: 22, fontWeight: '800', color: C.primary }}>{term?.real ?? c.reveal.term}</Txt>
                  <Txt style={{ fontSize: 16, lineHeight: 23 }}>{c.reveal.definition}</Txt>
                </View>
              )}
            </Card>
          );
        })}
      </ScrollView>
      <View style={{ padding: 16, alignItems: 'center' }}>
        <Btn testID="advance" label={last ? 'Continue' : 'Next card'} onPress={onAdvance} />
      </View>
    </View>
  );
}
