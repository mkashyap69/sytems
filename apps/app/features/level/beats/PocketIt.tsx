import type { Beat } from '@stackopolis/content-schema';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Btn, Card, Txt } from '../../ui/kit';
import { C } from '../../ui/theme';

export function PocketIt({ beat, onAdvance }: { beat: Extract<Beat, { type: 'pocketIt' }>; onAdvance: () => void }) {
  const [shown, setShown] = useState(false);
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
        <Txt style={{ fontSize: 22, fontWeight: '800' }}>Pocket it</Txt>
        <Card>
          <Txt style={{ fontWeight: '700', color: C.sub, fontSize: 13 }}>THREE THINGS TO KEEP</Txt>
          {beat.recap.map((r, i) => (
            <Txt key={i} style={{ fontSize: 17, lineHeight: 25 }}>{`${i + 1}. ${r}`}</Txt>
          ))}
        </Card>
        <Card>
          <Txt style={{ fontWeight: '700', color: C.sub, fontSize: 13 }}>INTERVIEW CARD</Txt>
          <Txt style={{ fontSize: 17, fontWeight: '700' }}>{beat.interviewCard.question}</Txt>
          {shown ? <Txt style={{ lineHeight: 23 }}>{beat.interviewCard.answer}</Txt> : <Btn small tone="sand" label="Show the answer" onPress={() => setShown(true)} />}
        </Card>
        <Card>
          <Txt style={{ fontWeight: '700', color: C.sub, fontSize: 13 }}>SAY IT LIKE A PRO</Txt>
          <Txt style={{ fontSize: 17, lineHeight: 25 }}>{beat.sayItLikeAPro}</Txt>
        </Card>
        {beat.cliffhanger && <Txt style={{ fontStyle: 'italic', color: C.sub, textAlign: 'center' }}>{beat.cliffhanger}</Txt>}
      </ScrollView>
      <View style={{ padding: 16, alignItems: 'center' }}>
        <Btn testID="advance" label="Finish level" tone="good" onPress={onAdvance} />
      </View>
    </View>
  );
}
