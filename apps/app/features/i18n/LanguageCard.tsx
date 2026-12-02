// Profile's language setting: the device language, or one of the shipped locales. The pseudo-locale is for testing layouts, so
// it only shows in development builds (or with EXPO_PUBLIC_SHOW_PSEUDO=1).
import { View } from 'react-native';
import { Btn, Card, Txt } from '../ui/kit';
import { C } from '../ui/theme';
import { LOCALES, setLocaleChoice, t, useLocale } from './index';

const SHOW_TEST = (typeof __DEV__ !== 'undefined' && __DEV__) || process.env.EXPO_PUBLIC_SHOW_PSEUDO === '1';

export function LanguageCard() {
  const { choice, locale } = useLocale();
  const active = LOCALES.find((l) => l.code === locale);
  return (
    <Card testID="language-card">
      <Txt style={{ fontWeight: '800' }}>{t('profile.language.title')}</Txt>
      <Txt style={{ fontSize: 14, color: C.sub }}>{t('profile.language.help')}</Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Btn testID="language-system" small tone={choice === 'system' ? 'primary' : 'sand'} selected={choice === 'system'} label={t('profile.language.system')} onPress={() => void setLocaleChoice('system')} />
        {LOCALES.filter((l) => !l.test || SHOW_TEST).map((l) => (
          <Btn key={l.code} testID={`language-${l.code}`} small tone={choice === l.code ? 'primary' : 'sand'} selected={choice === l.code} label={l.name} onPress={() => void setLocaleChoice(l.code)} />
        ))}
      </View>
      {active?.needsReview && <Txt testID="language-needs-review" style={{ fontSize: 13, color: C.sub }}>{t('profile.language.needsReview')}</Txt>}
    </Card>
  );
}
