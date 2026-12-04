// Plans: free versus Pro, and what the player has now. Upgrade is a stub: on the web it opens the checkout page from
// EXPO_PUBLIC_CHECKOUT_URL; on phones it says purchases are coming (TODO: RevenueCat). The server webhook sets the
// entitlement, so nothing here grants Pro.
import { useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import { Btn, Mono, Panel, Txt } from '../ui/kit';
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

  const isPro = plan.kind === 'pro';
  return (
    <CommunityFrame title={t('community.plansScreen.plans')} testID="plans">
      <View testID="plan-current" style={{ gap: 6 }}>
        <Txt testID="plan-headline" accessibilityRole="header" style={{ fontSize: 22, fontWeight: '600', letterSpacing: -0.4 }}>{state.status === 'loading' ? t('community.plansScreen.checkingYourPlan') : plan.headline}</Txt>
        <Txt testID="plan-detail" style={{ color: C.sub, lineHeight: 22 }}>{plan.detail}</Txt>
        {state.status === 'ok' && state.data.plan === 'free' && (
          <Txt testID="plan-free-note" style={{ fontSize: 13, color: C.muted }}>{t('community.plansScreen.freezeLimit', { limit: state.data.limits.maxFreezes ?? t('community.plansScreen.noLimit') })}</Txt>
        )}
      </View>
      {state.status === 'failed' && <FailureCard failure={state.failure} onRetry={reload} testID="plan-failure" />}

      <View testID="plan-table" style={{ gap: 12 }}>
        <Panel title={t('community.plansScreen.free')} style={{ padding: 18, gap: 0 }}>
          {PLAN_ROWS.map((r, i) => (
            <View key={r.title} testID={`plan-row-${r.title.toLowerCase().replace(/[^a-z]+/g, '-')}`} style={{ gap: 2, paddingVertical: 10, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: C.line }}>
              <Txt style={{ fontWeight: '500', fontSize: 15 }}>{r.title}</Txt>
              <Txt style={{ fontSize: 12, color: C.muted, lineHeight: 18 }}>{r.plain}</Txt>
              <Mono style={{ fontSize: 13, color: C.sub, marginTop: 2 }}>{r.free}</Mono>
            </View>
          ))}
        </Panel>
        <Panel title={t('community.plansScreen.pro')} style={{ padding: 18, gap: 0, borderColor: C.borderStrong }}>
          {PLAN_ROWS.map((r, i) => (
            <View key={r.title} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 10, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: C.line }}>
              <Txt style={{ flex: 1, fontSize: 14 }}>{r.title}</Txt>
              <Mono style={{ flex: 1, fontSize: 13, textAlign: 'right' }}>{r.pro}</Mono>
            </View>
          ))}
          {!isPro && <Btn testID="upgrade-pro" label={t('community.plansScreen.upgradeToPro')} onPress={upgrade} style={{ marginTop: 14 }} />}
        </Panel>
      </View>
      {!isPro && <Txt style={{ fontSize: 12, color: C.muted }}>{t('community.plansScreen.theCorePathStaysFree')}</Txt>}
      <Message testID="upgrade-message" text={message} />
    </CommunityFrame>
  );
}
