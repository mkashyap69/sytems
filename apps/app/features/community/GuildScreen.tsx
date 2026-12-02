// Guild: create or join by code, the members board (weekly XP), leave. The owner can remove members.
import { useState } from 'react';
import { View } from 'react-native';
import type { Guild } from '@stackopolis/api-client';
import { Btn, Card, Txt } from '../ui/kit';
import { C } from '../ui/theme';
import { community } from './client';
import { attempt, type FailureView } from './failure';
import { codeProblem, guildView, leaveWarning, normaliseCode } from './social';
import { CommunityFrame, FailureCard, Field, Loader, Message, Row, copyOrShare, useLoad } from './ui';
import { t } from '../i18n';

export function GuildScreen() {
  const { state, reload } = useLoad(() => attempt(community.guilds.mine()), []);
  return (
    <CommunityFrame title={t('community.guildScreen.guild')} testID="guild">
      <Loader state={state} onRetry={reload} testID="guild-loading">{(g) => (g ? <Mine guild={g} onChanged={reload} /> : <NoGuild onChanged={reload} />)}</Loader>
    </CommunityFrame>
  );
}

function NoGuild({ onChanged }: { onChanged: () => void }) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [failure, setFailure] = useState<FailureView | null>(null);
  const [message, setMessage] = useState('');

  const create = async () => {
    setFailure(null);
    const r = await attempt(community.guilds.create(name));
    if (!r.ok) return setFailure(r.failure);
    onChanged();
  };
  const join = async () => {
    const problem = codeProblem(code);
    if (problem) return setMessage(problem);
    setFailure(null);
    const r = await attempt(community.guilds.join(normaliseCode(code)));
    if (!r.ok) return setFailure(r.failure);
    onChanged();
  };

  return (
    <>
      <Txt style={{ color: C.sub }}>{t('community.guildScreen.aGuildIsASmall')}</Txt>
      <Card testID="guild-join-card">
        <Txt style={{ fontWeight: '800' }}>{t('community.guildScreen.joinWithACode')}</Txt>
        <Field testID="guild-join-code" label={t('community.guildScreen.guildCode')} value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} maxLength={12} />
        <Btn testID="guild-join" small label={t('community.guildScreen.joinGuild')} onPress={() => void join()} />
      </Card>
      <Card testID="guild-create-card">
        <Txt style={{ fontWeight: '800' }}>{t('community.guildScreen.startAGuild')}</Txt>
        <Field testID="guild-create-name" label={t('community.guildScreen.guildName3To30')} value={name} onChangeText={setName} maxLength={30} />
        <Btn testID="guild-create" small tone="good" label={t('community.guildScreen.createGuild')} onPress={() => void create()} />
      </Card>
      <Message testID="guild-message" text={message} />
      {failure && <FailureCard failure={failure} testID="guild-failure" />}
    </>
  );
}

function Mine({ guild, onChanged }: { guild: Guild; onChanged: () => void }) {
  const v = guildView(guild);
  const [confirm, setConfirm] = useState(false);
  const [failure, setFailure] = useState<FailureView | null>(null);
  const [message, setMessage] = useState('');

  const leave = async () => {
    setFailure(null);
    const r = await attempt(community.guilds.leave());
    if (!r.ok) return setFailure(r.failure);
    onChanged();
  };
  const kick = async (id: string) => {
    setFailure(null);
    const r = await attempt(community.guilds.kick(id));
    if (!r.ok) return setFailure(r.failure);
    setMessage('Member removed.');
    onChanged();
  };

  return (
    <>
      <Card testID="guild-card">
        <Txt testID="guild-name" style={{ fontSize: 22, fontWeight: '800' }}>{v.name}</Txt>
        <Txt testID="guild-size">{v.size}</Txt>
        <Txt testID="guild-total" style={{ color: C.sub }}>{v.total}</Txt>
        <Txt style={{ fontSize: 13, color: C.sub }}>{t('community.guildScreen.guildCodeShareItSo')}</Txt>
        <Row>
          <Txt testID="guild-code" selectable style={{ fontSize: 22, fontWeight: '800', letterSpacing: 2 }}>{v.code}</Txt>
          <Btn testID="guild-code-copy" small tone="sand" label={t('community.guildScreen.copyCode')} onPress={() => void copyOrShare(v.code, `Join my Stackopolis guild: ${v.name}`).then((h) => setMessage(h === 'copied' ? 'Code copied.' : h === 'shared' ? 'Shared.' : 'Could not copy.'))} />
        </Row>
      </Card>
      <Card testID="guild-board">
        <Txt style={{ fontWeight: '800' }}>{t('community.guildScreen.thisWeek')}</Txt>
        {v.rows.map((r) => (
          <View key={r.memberId} testID={`guild-row-${r.rank}`} style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap', backgroundColor: r.isMe ? '#EAF1FF' : 'transparent', borderRadius: 8, padding: 6 }}>
            <Txt style={{ width: 28, fontWeight: '800' }}>{String(r.rank)}</Txt>
            <Txt style={{ flex: 1, fontWeight: r.isMe ? '800' : '500', minWidth: 100 }}>{r.name}</Txt>
            <Txt style={{ fontSize: 13, color: C.sub }}>{r.role}</Txt>
            <Txt style={{ fontSize: 14, fontWeight: '700' }}>{r.xp}</Txt>
            {v.isOwner && !r.isMe && <Btn testID={`guild-kick-${r.rank}`} small tone="sand" label={t('community.guildScreen.remove')} onPress={() => void kick(r.memberId)} />}
          </View>
        ))}
      </Card>
      <Message testID="guild-message" tone="good" text={message} />
      {confirm ? (
        <Card testID="guild-leave-confirm">
          <Txt>{leaveWarning(guild)}</Txt>
          <Row>
            <Btn testID="guild-leave-yes" small tone="dark" label={t('community.guildScreen.leaveGuild')} onPress={() => void leave()} />
            <Btn testID="guild-leave-no" small tone="sand" label={t('community.guildScreen.stay')} onPress={() => setConfirm(false)} />
          </Row>
        </Card>
      ) : (
        <Btn testID="guild-leave" small tone="sand" label={t('community.guildScreen.leaveGuild')} onPress={() => setConfirm(true)} />
      )}
      {failure && <FailureCard failure={failure} testID="guild-failure" />}
    </>
  );
}
