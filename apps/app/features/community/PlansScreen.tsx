// Plans: free versus Pro, and what the player has now. Upgrade is a stub: on the web it opens the checkout page from
// EXPO_PUBLIC_CHECKOUT_URL; on phones it says purchases are coming (TODO: RevenueCat). The server webhook sets the
// entitlement, so nothing here grants Pro.
import { useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import { Btn, Card, Txt } from '../ui/kit';
import { C } from '../ui/theme';
import { community } from './client';
import { attempt } from './failure';
import { PLAN_ROWS, checkoutUrl, planView, upgradeAction } from './plans';
import { CommunityFrame, FailureCard, Message, useLoad } from './ui';
import { t } from '../i18n';

// Written out in full so Expo inlines it at build time.
const CHECKOUT = checkoutUrl(process.env.EXPO_PUBLIC_CHECKOUT_URL);

export function PlansScreen() {
  const { state, reload } = useLoad(() => attempt(community.getEntitlements()), []);
  const [message, setMessage] = useState('');
  const plan = planView(state.status === 'ok' ? state.data : null, Date.now());

  const upgrade = () => {
    const a = upgradeAction(Platform.OS === 'web' ? 'web' : Platform.OS === 'ios' ? 'ios' : 'android', CHECKOUT);
    if (a.kind === 'open-web') {
      setMessage('Opening the checkout page in a new tab.');
      if (typeof window !== 'undefined' && typeof window.open === 'function') window.open(a.url, '_blank', 'noopener');
      else void Linking.openURL(a.url);
    } else setMessage(a.message);
  };

  return (
    <CommunityFrame title={t('community.plansScreen.plans')} testID="plans">
      <Card testID="plan-current">
        <Txt testID="plan-headline" style={{ fontSize: 20, fontWeight: '800' }}>{state.status === 'loading' ? t('community.plansScreen.checkingYourPlan') : plan.headline}</Txt>
        <Txt testID="plan-detail" style={{ color: C.sub }}>{plan.detail}</Txt>
        {state.status === 'ok' && state.data.plan === 'free' && (
          <Txt testID="plan-free-note" style={{ fontSize: 13, color: C.sub }}>{t('community.plansScreen.freezeLimit', { limit: state.data.limits.maxFreezes ?? t('community.plansScreen.noLimit') })}</Txt>
        )}
      </Card>
      {state.status === 'failed' && <FailureCard failure={state.failure} onRetry={reload} testID="plan-failure" />}

      <Card testID="plan-table">
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Txt style={{ flex: 2, fontSize: 12, fontWeight: '800', color: C.sub }}>{t('community.plansScreen.what')}</Txt>
          <Txt style={{ flex: 1.3, fontSize: 12, fontWeight: '800', color: C.sub }}>{t('community.plansScreen.free')}</Txt>
          <Txt style={{ flex: 1.3, fontSize: 12, fontWeight: '800', color: C.sub }}>{t('community.plansScreen.pro')}</Txt>
        </View>
        {PLAN_ROWS.map((r) => (
          <View key={r.title} testID={`plan-row-${r.title.toLowerCase().replace(/[^a-z]+/g, '-')}`} style={{ flexDirection: 'row', gap: 8, borderTopWidth: 1, borderTopColor: C.line, paddingTop: 8 }}>
            <View style={{ flex: 2, gap: 2 }}>
              <Txt style={{ fontWeight: '800', fontSize: 15 }}>{r.title}</Txt>
              <Txt style={{ fontSize: 12, color: C.sub }}>{r.plain}</Txt>
            </View>
            <Txt style={{ flex: 1.3, fontSize: 14 }}>{r.free}</Txt>
            <Txt style={{ flex: 1.3, fontSize: 14, fontWeight: '700' }}>{r.pro}</Txt>
          </View>
        ))}
      </Card>

      {plan.kind !== 'pro' && (
        <View style={{ gap: 8 }}>
          <Btn testID="upgrade-pro" label={t('community.plansScreen.upgradeToPro')} onPress={upgrade} />
          <Txt style={{ fontSize: 12, color: C.sub }}>{t('community.plansScreen.theCorePathStaysFree')}</Txt>
        </View>
      )}
      <Message testID="upgrade-message" text={message} />
    </CommunityFrame>
  );
}
