import type { Beat } from '@stackopolis/content-schema';
import { Pressable, ScrollView, View } from 'react-native';
import { BlockFace, Btn, Card, Txt } from '../../ui/kit';
import { C } from '../../ui/theme';
import { t } from '../../i18n';

type StoryBeat = Extract<Beat, { type: 'story' }>;

export function Story({ beat, step, onAdvance }: { beat: StoryBeat; step: number; onAdvance: () => void }) {
  const last = step >= beat.lines.length - 1;
  return (
    <Pressable testID="tap-area" style={{ flex: 1 }} onPress={onAdvance} accessibilityRole="button" accessibilityLabel={t('level.story.tapToContinue')}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
        {beat.lines.slice(0, step + 1).map((l, i) => (
          <View key={i} style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start', opacity: i === step ? 1 : 0.6 }}>
            <BlockFace name={l.speaker} />
            <Card style={{ flex: 1 }}>
              <Txt style={{ fontWeight: '700', color: C.sub, fontSize: 13 }}>{l.speaker}</Txt>
              <Txt style={{ fontSize: 18, lineHeight: 26 }}>{l.text}</Txt>
            </Card>
          </View>
        ))}
      </ScrollView>
      <View style={{ padding: 16, alignItems: 'center' }}>
        <Btn testID="advance" label={last ? t('level.story.continue') : t('level.story.tapToContinue')} onPress={onAdvance} />
      </View>
    </Pressable>
  );
}
