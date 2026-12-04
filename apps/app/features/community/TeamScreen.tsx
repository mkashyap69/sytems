// One team: members and roles, invites (the one-time link is shown because there is no mailer yet), and for admins the
// progress dashboard.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View, type TextStyle } from 'react-native';
import { Btn, Card, Txt } from '../ui/kit';
import { ProgressBar } from '../ui/ProgressBar';
import { C, MONO } from '../ui/theme';
import { community } from './client';
import { attempt, type FailureView } from './failure';
import { dashboardView, inviteLink, memberLine, teamCard } from './teams';
import { CommunityFrame, FailureCard, Field, Loader, Message, Row, appOrigin, copyOrShare, useLoad } from './ui';
import { t } from '../i18n';

export function TeamScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const teamId = String(id);
  const teams = useLoad(() => attempt(community.teams.mine()), [teamId]);
  return (
    <CommunityFrame title={t('community.teamScreen.team')} testID="team">
      <Loader state={teams.state} onRetry={teams.reload} testID="team-loading">
        {(list) => {
          const team = list.find((x) => x.id === teamId);
          if (!team) {
            return (
              <Card testID="team-missing">
                <Txt style={{ fontWeight: '700' }}>{t('community.teamScreen.weCouldNotFindThat')}</Txt>
              </Card>
            );
          }
          const c = teamCard(team);
          return (
            <>
              <Card>
                <Txt testID="team-title" style={{ fontSize: 22, fontWeight: '800' }}>{c.name}</Txt>
                <Txt style={{ color: C.sub }}>{`${c.role}, ${c.line}`}</Txt>
                <Txt style={{ fontSize: 13, color: C.sub }}>{c.plan}</Txt>
              </Card>
              {c.isAdmin && <Dashboard teamId={teamId} />}
              {c.isAdmin && <Invites teamId={teamId} />}
              <Members teamId={teamId} isAdmin={c.isAdmin} onLeft={teams.reload} />
            </>
          );
        }}
      </Loader>
    </CommunityFrame>
  );
}

function Dashboard({ teamId }: { teamId: string }) {
  const { state, reload } = useLoad(() => attempt(community.teams.progress(teamId)), [teamId]);
  return (
    <Card testID="dashboard">
      <Txt style={{ fontWeight: '800', fontSize: 18 }}>{t('community.teamScreen.teamProgress')}</Txt>
      <Loader state={state} onRetry={reload} testID="dashboard-loading">
        {(p) => {
          const v = dashboardView(p, Date.now());
          return (
            <>
              <View style={{ gap: 2 }}>
                {v.summary.map((s) => (
                  <Txt key={s.label} testID={`dash-${s.label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}>{`${s.label}: ${s.value}`}</Txt>
                ))}
              </View>
              {v.rows.map((m) => (
                <View key={m.id} testID={`dash-member-${m.id}`} style={{ gap: 4, borderTopWidth: 1, borderTopColor: C.line, paddingTop: 8 }}>
                  <Txt style={{ fontWeight: '800' }}>{`${m.name} (${m.role})`}</Txt>
                  <Txt style={{ fontSize: 14 }}>{`${m.levels}. ${m.active}.`}</Txt>
                  <ProgressBar fraction={m.readiness / 100} color={C.primary} label={m.readinessText} />
                  <Txt style={{ fontSize: 13, color: C.sub }}>{m.readinessText}</Txt>
                </View>
              ))}
            </>
          );
        }}
      </Loader>
    </Card>
  );
}

function Invites({ teamId }: { teamId: string }) {
  const invites = useLoad(() => attempt(community.teams.invites(teamId)), [teamId]);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'member' | 'admin'>('member');
  const [link, setLink] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [failure, setFailure] = useState<FailureView | null>(null);

  const send = async () => {
    setFailure(null);
    setLink(null);
    const r = await attempt(community.teams.invite(teamId, email.trim(), role));
    if (!r.ok) return setFailure(r.failure);
    setEmail('');
    if (r.data.token) {
      setLink(inviteLink(r.data.token, appOrigin()));
      setMessage('Invite made. We cannot send email yet, so copy this link and send it yourself. It is shown only once and works for 7 days.');
    } else setMessage('Invite sent by email. It works for 7 days.');
    invites.reload();
  };
  const copy = async () => {
    if (!link) return;
    const h = await copyOrShare(link, 'Join my Stackopolis team');
    setMessage(h === 'copied' ? 'Link copied.' : h === 'shared' ? 'Shared.' : 'Could not copy. Select the link and copy it.');
  };

  return (
    <Card testID="invites">
      <Txt style={{ fontWeight: '800', fontSize: 18 }}>{t('community.teamScreen.inviteSomeone')}</Txt>
      <Field testID="invite-email" label={t('community.teamScreen.theirEmailAddress')} value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" />
      <Row>
        <Btn testID="invite-role-member" small tone={role === 'member' ? 'dark' : 'sand'} selected={role === 'member'} label={t('community.teamScreen.asMember')} onPress={() => setRole('member')} />
        <Btn testID="invite-role-admin" small tone={role === 'admin' ? 'dark' : 'sand'} selected={role === 'admin'} label={t('community.teamScreen.asAdmin')} onPress={() => setRole('admin')} />
      </Row>
      <Btn testID="invite-send" small tone="good" label={t('community.teamScreen.createInvite')} disabled={email.trim() === ''} onPress={() => void send()} />
      <Message testID="invite-message" tone="good" text={message} />
      {link && (
        <Row>
          <Txt testID="invite-link" selectable style={{ fontSize: 12, flexShrink: 1, fontFamily: MONO, wordBreak: 'break-all' } as TextStyle}>{link}</Txt>
          <Btn testID="invite-copy" small tone="sand" label={t('community.teamScreen.copyLink')} onPress={() => void copy()} />
        </Row>
      )}
      {failure && <FailureCard failure={failure} testID="invite-failure" />}
      <Loader state={invites.state} onRetry={invites.reload} testID="invites-loading">
        {(list) =>
          list.length > 0 ? (
            <View style={{ gap: 6 }}>
              <Txt style={{ fontWeight: '700' }}>{t('community.teamScreen.waitingToBeAccepted')}</Txt>
              {list.map((i) => (
                <Row key={i.id} testID={`pending-${i.id}`}>
                  <Txt style={{ flex: 1, fontSize: 14 }}>{t('community.teamScreen.inviteEnds', { v1: i.role === 'admin' ? 'Admin' : 'Member', v2: i.expiresAt.slice(0, 10) })}</Txt>
                  <Btn testID={`revoke-${i.id}`} small tone="sand" label={t('community.teamScreen.cancelInvite')} onPress={() => void attempt(community.teams.revokeInvite(teamId, i.id)).then((r) => (r.ok ? invites.reload() : setFailure(r.failure)))} />
                </Row>
              ))}
            </View>
          ) : null
        }
      </Loader>
    </Card>
  );
}

function Members({ teamId, isAdmin, onLeft }: { teamId: string; isAdmin: boolean; onLeft: () => void }) {
  const router = useRouter();
  // The member list is for admins; the server answers anyone else with not-found, so members are not asked.
  const { state, reload } = useLoad(() => (isAdmin ? attempt(community.teams.members(teamId)) : Promise.resolve({ ok: true as const, data: [] })), [teamId, isAdmin]);
  const [failure, setFailure] = useState<FailureView | null>(null);
  const run = async (call: Promise<import('@stackopolis/api-client').CallResult<unknown>>, after: () => void) => {
    setFailure(null);
    const r = await attempt(call);
    if (!r.ok) return setFailure(r.failure);
    after();
  };
  return (
    <Card testID="members">
      <Txt style={{ fontWeight: '800', fontSize: 18 }}>{t('community.teamScreen.members')}</Txt>
      {!isAdmin && <Txt testID="members-admin-only" style={{ color: C.sub }}>{t('community.teamScreen.teamAdminsSeeTheMember')}</Txt>}
      <Loader state={state} onRetry={reload} testID="members-loading">
        {(list) =>
          list.map((m) => (
            <Row key={m.memberId} testID={`member-${m.memberId}`}>
              <Txt style={{ flex: 1, minWidth: 140 }}>{memberLine(m)}</Txt>
              {isAdmin && !m.isMe && (
                <>
                  <Btn testID={`member-role-${m.memberId}`} small tone="sand" label={m.role === 'admin' ? t('community.teamScreen.makeMember') : t('community.teamScreen.makeAdmin')} onPress={() => void run(community.teams.setRole(teamId, m.memberId, m.role === 'admin' ? 'member' : 'admin'), reload)} />
                  <Btn testID={`member-remove-${m.memberId}`} small tone="sand" label={t('community.teamScreen.remove')} onPress={() => void run(community.teams.removeMember(teamId, m.memberId), reload)} />
                </>
              )}
            </Row>
          ))
        }
      </Loader>
      <Btn testID="team-leave" small tone="sand" label={t('community.teamScreen.leaveThisTeam')} onPress={() => void run(community.teams.leave(teamId), () => { onLeft(); router.replace('/teams'); })} />
      {failure && <FailureCard failure={failure} testID="members-failure" />}
    </Card>
  );
}
