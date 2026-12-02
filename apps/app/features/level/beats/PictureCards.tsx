import type { Beat } from '@stackopolis/content-schema';
import { ScrollView, View } from 'react-native';
import { Btn, Card, Txt } from '../../ui/kit';
import { C } from '../../ui/theme';
import { getTerm } from '../content';
import { t } from '../../i18n';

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
              <Txt style={{ fontSize: 12, fontWeight: '700', color: C.sub }}>{t('level.pictureCards.cardOf', { v1: i + 1, length: beat.cards.length })}</Txt>
              <Txt style={{ fontSize: 19, lineHeight: 27 }}>{c.plain}</Txt>
              {c.reveal && (
                <View style={{ marginTop: 8, gap: 8, padding: 12, borderRadius: 12, backgroundColor: '#EEF3FF' }} testID="reveal">
                  <Txt style={{ fontSize: 12, fontWeight: '700', color: C.sub }}>{t('level.pictureCards.thePlainName')}</Txt>
                  <Txt style={{ fontSize: 22, fontWeight: '800' }}>{term?.plain ?? c.reveal.term}</Txt>
                  <Txt style={{ fontSize: 12, fontWeight: '700', color: C.sub }}>{t('level.pictureCards.theRealTerm')}</Txt>
                  <Txt style={{ fontSize: 22, fontWeight: '800', color: C.primary }}>{term?.real ?? c.reveal.term}</Txt>
                  <Txt style={{ fontSize: 16, lineHeight: 23 }}>{c.reveal.definition}</Txt>
                </View>
              )}
            </Card>
          );
        })}
      </ScrollView>
      <View style={{ padding: 16, alignItems: 'center' }}>
        <Btn testID="advance" label={last ? t('level.pictureCards.continue') : t('level.pictureCards.nextCard')} onPress={onAdvance} />
      </View>
    </View>
  );
}
