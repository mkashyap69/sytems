// The Interview Dojo: Seven Doors drills, the Estimation Gym, and mock interviews with Wren, on the whiteboard.
import { useRouter } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { BAND_LABELS } from '@stackopolis/dojo/sevenDoors';
import { contentIndex, useContent } from '../level/content';
import { usePlayer } from '../progress';
import { BoardBtn, BoardCard, BoardScreen, Marker } from '../ui/board';
import { bestScore, pct, readinessView } from './readiness';
import { capstoneOfDrill, DOOR_NAMES } from './interviewFlow';

const CONCEPT_IDS = Object.keys(contentIndex.concept);
const DRILLS = Object.values(contentIndex.drill ?? {});

export function DojoHome() {
  const router = useRouter();
  const full = useContent();
  const { state, events } = usePlayer();
  const ready = readinessView(state, events, CONCEPT_IDS, DRILLS);
  const drills = full ? Object.values(full.dojoDrill) : [];
  const gyms = full ? Object.values(full.estimationDrill) : [];
  return (
    <BoardScreen testID="dojo-home">
      <ScrollView contentContainerStyle={{ padding: 18, gap: 14 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Marker style={{ fontSize: 30, fontWeight: '800', lineHeight: 38 }}>Interview Dojo</Marker>
          <BoardBtn testID="dojo-back" small pen="ink" label="Back to town" onPress={() => router.dismissTo('/')} />
        </View>
        <Marker style={{ color: '#4B5160' }}>
          A real interview happens on a whiteboard, so this is one. Practice the seven doors, drill your estimates, or sit a mock interview with Wren.
        </Marker>
        <BoardCard title="YOUR READINESS" pen="write" testID="dojo-readiness">
          <Marker testID="dojo-readiness-overall" style={{ fontSize: 22, fontWeight: '800' }}>{`${pct(ready.overall.readiness)}: ${BAND_LABELS[ready.overall.band]}`}</Marker>
          <Marker style={{ fontSize: 14, color: '#4B5160' }}>Counts what you know, your interviews and your drills. Interview-ready starts at 80%.</Marker>
        </BoardCard>

        <BoardCard title="THE SEVEN DOORS" pen="ink">
          <Marker>{DOOR_NAMES.map((d, i) => `${i + 1}. ${d}`).join('   ')}</Marker>
          <Marker style={{ fontSize: 14, color: '#4B5160' }}>Every system design interview walks through the same seven doors, in order. Each drill below does too.</Marker>
        </BoardCard>

        {!full && <Marker testID="dojo-loading">Setting up the board...</Marker>}

        {drills.length > 0 && <Marker style={{ fontWeight: '800', fontSize: 20 }}>Seven Doors drills</Marker>}
        {drills.map((d) => {
          const score = readyOf(ready, d.id);
          return (
            <BoardCard key={d.id} pen="read" title="DRILL" testID={`dojo-drill-card-${d.id}`}>
              <Marker style={{ fontWeight: '800', fontSize: 19 }}>{d.system}</Marker>
              <Marker style={{ fontSize: 15 }}>{d.plainSystem}</Marker>
              {(() => {
                const drillBest = bestScore(events, 'drill', d.id);
                const aiBest = bestScore(events, 'ai', capstoneOfDrill(d.id));
                return (
                  <Marker testID={`dojo-best-${d.id}`} style={{ fontSize: 14, color: '#4B5160' }}>
                    {[drillBest !== null ? `Best drill: ${pct(drillBest)}.` : null, aiBest !== null ? `Best mock interview: ${pct(aiBest)}.` : null].filter(Boolean).join(' ') || 'Not tried yet.'}
                  </Marker>
                );
              })()}
              {score !== null && <Marker style={{ fontSize: 14, color: '#4B5160' }}>{`Your readiness on this system: ${pct(score)} (what you know, interviews and drills together).`}</Marker>}
              <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
                <BoardBtn testID={`dojo-drill-${d.id}`} pen="read" label="Start the drill" onPress={() => router.push(`/dojo/drill/${d.id}`)} />
                <BoardBtn testID={`dojo-ai-${capstoneOfDrill(d.id)}`} pen="write" label="Mock interview with Wren" onPress={() => router.push(`/dojo/interview/${capstoneOfDrill(d.id)}`)} />
              </View>
            </BoardCard>
          );
        })}

        {gyms.length > 0 && <Marker style={{ fontWeight: '800', fontSize: 20 }}>Estimation Gym</Marker>}
        {gyms.map((g) => (
          <BoardCard key={g.id} pen="queue" title="GYM" testID={`dojo-gym-card-${g.id}`}>
            <Marker style={{ fontWeight: '800', fontSize: 19 }}>{g.title}</Marker>
            <Marker style={{ fontSize: 15 }}>{`${g.plainTitle}. ${g.items.length} quick sums, graded on order of magnitude.`}</Marker>
            <BoardBtn testID={`dojo-gym-${g.id}`} pen="queue" label="Open the gym" onPress={() => router.push(`/dojo/gym/${g.id}`)} />
          </BoardCard>
        ))}
      </ScrollView>
    </BoardScreen>
  );
}

const readyOf = (r: ReturnType<typeof readinessView>, id: string): number | null => {
  const s = r.systems.find((x) => x.id === id);
  return s && (s.readiness.parts.interviews !== undefined || s.readiness.parts.drills !== undefined) ? s.readiness.readiness : null;
};
