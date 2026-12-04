// Profile: sync status, "Save your progress" (guest to account), sign in/out. Plain words first.
import { useEffect, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { account, useAccount, useSyncStatus } from '../sync/runtime';
import { syncLabel } from '../sync/status';
import { telemetry } from '../telemetry';
import { Btn, Card, Txt } from '../ui/kit';
import { C } from '../ui/theme';
import { t } from '../i18n';

function useNow(ms = 30_000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const h = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(h);
  }, [ms]);
  return now;
}

const Field = (p: React.ComponentProps<typeof TextInput> & { testID: string; label: string }) => (
  <TextInput
    {...p}
    accessibilityLabel={p.label}
    placeholder={p.label}
    placeholderTextColor={C.sub}
    autoCapitalize="none"
    autoCorrect={false}
    style={styles.input}
  />
);

export function AccountSection() {
  const acc = useAccount();
  const sync = useSyncStatus();
  const now = useNow();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'save' | 'signin'>('save');
  const busy = acc.busy;
  const label = syncLabel(sync, Math.max(now, sync.lastSyncedAt ?? 0));

  return (
    <>
      <Card>
        <Txt style={{ fontWeight: '800' }}>{t('services.accountSection.sync')}</Txt>
        <Txt testID="sync-status" accessibilityLiveRegion="polite" style={styles.sub}>{label}</Txt>
        {acc.status === 'off' && <Txt style={styles.sub}>{t('services.accountSection.yourProgressIsSavedOn')}</Txt>}
        {acc.status === 'unavailable' && <Txt style={styles.sub}>{t('services.accountSection.couldNotReachTheAccount')}</Txt>}
      </Card>

      {(acc.status === 'guest' || acc.status === 'link-pending') && (
        <Card testID="save-progress">
          <Txt style={{ fontWeight: '800' }}>{t('services.accountSection.saveYourProgress')}</Txt>
          <Txt style={styles.sub}>{t('services.accountSection.addAnEmailSoYou')}</Txt>
          {acc.status === 'link-pending' ? (
            <Txt testID="link-pending" style={{ fontWeight: '700', color: C.goodDark }}>
              {t('services.accountSection.checkYourInboxForThe', { v1: acc.email ?? 'your email' })}
            </Txt>
          ) : null}
          {mode === 'signin' ? (
            <>
              <Txt style={styles.sub}>{t('services.accountSection.signingInShowsThatAccount')}</Txt>
              <Field testID="signin-email" label={t('services.accountSection.email')} value={email} onChangeText={setEmail} keyboardType="email-address" textContentType="emailAddress" autoComplete="email" />
              <Field testID="signin-password" label={t('services.accountSection.passwordLeaveEmptyForAn')} value={password} onChangeText={setPassword} secureTextEntry textContentType="password" autoComplete="current-password" />
              {acc.error && <Txt testID="account-error" style={styles.err}>{acc.error}</Txt>}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <Btn testID="signin-go" small label={t('services.accountSection.signIn')} disabled={busy} onPress={() => void account.signIn(email.trim(), password || undefined)} />
                <Btn testID="back-to-save" small tone="sand" label={t('services.accountSection.back')} onPress={() => setMode('save')} />
              </View>
            </>
          ) : (
            <>
              <Field testID="account-email" label={t('services.accountSection.email')} value={email} onChangeText={setEmail} keyboardType="email-address" textContentType="emailAddress" autoComplete="email" />
              <Field testID="account-password" label={t('services.accountSection.password8OrMoreCharacters')} value={password} onChangeText={setPassword} secureTextEntry textContentType="newPassword" autoComplete="new-password" />
              {acc.error && <Txt testID="account-error" style={styles.err}>{acc.error}</Txt>}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <Btn
                  testID="save-password"
                  small
                  label={t('services.accountSection.saveWithPassword')}
                  disabled={busy}
                  onPress={() => {
                    telemetry.track('account_upgrade_started', { method: 'password' });
                    void account.saveWithPassword(email.trim(), password);
                  }}
                />
                <Btn
                  testID="save-link"
                  small
                  tone="sand"
                  label={t('services.accountSection.emailMeALinkInstead')}
                  disabled={busy}
                  onPress={() => {
                    telemetry.track('account_upgrade_started', { method: 'link' });
                    void account.saveWithMagicLink(email.trim());
                  }}
                />
              </View>
              <Btn testID="show-signin" small tone="sand" label={t('services.accountSection.iAlreadyHaveAnAccount')} disabled={busy} onPress={() => setMode('signin')} />
            </>
          )}
        </Card>
      )}

      {acc.status === 'member' && (
        <Card testID="account-card">
          <Txt style={{ fontWeight: '800' }}>{t('services.accountSection.yourAccount')}</Txt>
          <Txt testID="account-email-shown" style={styles.sub}>{acc.email ?? t('services.accountSection.signedIn')}</Txt>
          <Txt style={styles.sub}>{t('services.accountSection.signingOutKeepsYourProgress')}</Txt>
          {acc.error && <Txt style={styles.err}>{acc.error}</Txt>}
          <Btn testID="sign-out" small tone="sand" label={t('services.accountSection.signOut')} disabled={busy} onPress={() => void account.signOut()} />
        </Card>
      )}

      {acc.status === 'signed-out' && (
        <Card testID="signed-out-card">
          <Txt style={{ fontWeight: '800' }}>{t('services.accountSection.signedOut')}</Txt>
          <Txt style={styles.sub}>{t('services.accountSection.yourProgressIsStillOn')}</Txt>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Btn small tone={mode === 'signin' ? 'primary' : 'sand'} label={t('services.accountSection.signIn')} selected={mode === 'signin'} onPress={() => setMode('signin')} />
          </View>
          {mode === 'signin' && (
            <>
              <Field testID="signin-email" label={t('services.accountSection.email')} value={email} onChangeText={setEmail} keyboardType="email-address" textContentType="emailAddress" autoComplete="email" />
              <Field testID="signin-password" label={t('services.accountSection.passwordLeaveEmptyForAn')} value={password} onChangeText={setPassword} secureTextEntry textContentType="password" autoComplete="current-password" />
              {acc.error && <Txt style={styles.err}>{acc.error}</Txt>}
              <Btn testID="signin-go" small label={t('services.accountSection.signIn')} disabled={busy} onPress={() => void account.signIn(email.trim(), password || undefined)} />
            </>
          )}
          <Btn testID="continue-guest" small tone="sand" label={t('services.accountSection.continueAsAGuest')} disabled={busy} onPress={() => void account.continueAsGuest()} />
        </Card>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  sub: { fontSize: 14, color: C.sub },
  err: { fontSize: 14, fontWeight: '700', color: C.badDark },
  input: { borderWidth: 2, borderColor: C.borderStrong, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: C.ink, backgroundColor: C.raised },
});
