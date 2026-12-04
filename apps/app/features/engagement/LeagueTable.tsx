// The league table in the A-Profile style: rank and XP in mono, a dashed line under the promotion zone, and "You" on #16181D.
// Used by the Leagues screen (everyone) and by Profile (the top five). Zone words stay visible; colour is never the only cue.
import { View } from 'react-native';
import { Mono, Txt } from '../ui/kit';
import { C } from '../ui/theme';
import type { LeagueRowView } from './leagueView';
import { t } from '../i18n';

export function LeagueTable({ rows, promoteCount, testID, rowTestIDPrefix }: { rows: LeagueRowView[]; promoteCount: number; testID: string; rowTestIDPrefix: string }) {
  return (
    <View testID={testID} accessibilityRole="list" style={{ borderRadius: 14, borderWidth: 1, borderColor: C.line, overflow: 'hidden' }}>
      {rows.map((r, i) => {
        const last = i === rows.length - 1;
        const promoLine = r.rank === promoteCount && !last;
        return (
          <View
            key={r.rank}
            testID={`${rowTestIDPrefix}-${r.rank}`}
            accessible
            accessibilityLabel={t('community.leaguesScreen.rankXp', { rank: r.rank, name: r.name, weeklyXp: r.weeklyXp, zoneLabel: r.zoneLabel })}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              minHeight: 48,
              paddingHorizontal: 14,
              paddingVertical: 10,
              backgroundColor: r.isMe ? '#16181D' : 'transparent',
              borderBottomWidth: last ? 0 : 1,
              borderBottomColor: promoLine ? C.sandDark : C.line,
              borderStyle: promoLine ? 'dashed' : 'solid',
            }}
          >
            <Mono style={{ width: 28, fontSize: 14, color: r.isMe ? C.ink : C.muted }}>{String(r.rank)}</Mono>
            <Txt style={{ flex: 1, fontSize: 14, fontWeight: r.isMe ? '600' : '400' }}>{r.name}</Txt>
            <View style={{ alignItems: 'flex-end' }}>
              <Mono style={{ fontSize: 14 }}>{`${r.weeklyXp} XP`}</Mono>
              <Txt style={{ fontSize: 11, color: C.muted }}>{r.zoneLabel}</Txt>
            </View>
          </View>
        );
      })}
    </View>
  );
}
