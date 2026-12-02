// List mode: the town as rows, edited with plain buttons. Works without WebGL and with a screen reader.
// It edits the same CanvasModel as the City and the Map; nothing here is a copy of the graph.
import type { EdgeSpec as Edge, NodeSpec } from '@stackopolis/sim-engine';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Btn, Txt } from '../ui/kit';
import { C } from '../ui/theme';
import { KIND_REGISTRY, kindDef } from './kinds';
import { MAX_PER_KIND } from './model';
import { t } from '../i18n';

interface Props {
  nodes: readonly NodeSpec[];
  edges: readonly Edge[];
  palette: readonly string[];
  /** Ids and roads that came with the level (cannot be removed). */
  lockedNodes: ReadonlySet<string>;
  lockedEdges: ReadonlySet<string>;
  /** False once a run has started: rows stay, controls go. */
  editable: boolean;
  onAdd: (kind: string) => void;
  onRemove: (id: string) => void;
  onConnect: (from: string, to: string) => void;
  onCut: (from: string, to: string) => void;
}

const Heading = ({ children }: { children: string }) => (
  <Txt accessibilityRole="header" style={{ fontSize: 12, fontWeight: '700', color: C.sub, marginTop: 6 }}>{children}</Txt>
);

export function ListBuilder({ nodes, edges, palette, lockedNodes, lockedEdges, editable, onAdd, onRemove, onConnect, onCut }: Props) {
  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);
  const name = (id: string) => nodes.find((n) => n.id === id)?.plainName ?? id;
  const countOf = (kind: string) => nodes.filter((n) => n.kind === kind).length;
  const nodeRows = [...nodes].sort((a, b) => kindDef(a.kind).tier - kindDef(b.kind).tier);

  return (
    <ScrollView testID="list-view" contentContainerStyle={{ padding: 12, paddingTop: 12, gap: 8 }} style={{ backgroundColor: C.bg }}>
      <Heading>{t('canvas.listBuilder.buildings')}</Heading>
      {nodeRows.map((n) => (
        <View key={n.id} testID={`list-node-${n.id}`} accessible={false} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.card, borderRadius: 12, padding: 8, borderWidth: 1, borderColor: C.line }}>
          <View style={{ flex: 1 }}>
            <Txt style={{ fontWeight: '700', fontSize: 15 }}>{n.plainName}</Txt>
            <Txt style={{ fontSize: 12, color: C.sub }}>{`${(KIND_REGISTRY[n.kind]?.real ?? n.realName).toLowerCase()} · ${lockedNodes.has(n.id) ? 'came with the level' : 'built by you'}`}</Txt>
          </View>
          {editable && !lockedNodes.has(n.id) && <Btn small tone="sand" testID={`list-remove-${n.id}`} label={t('canvas.listBuilder.remove', { plainName: n.plainName })} onPress={() => onRemove(n.id)} />}
        </View>
      ))}

      {editable && (
        <>
          <Heading>{t('canvas.listBuilder.addABuilding')}</Heading>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {palette.map((k) => (
              <Btn
                key={k}
                small
                tone="sand"
                testID={`list-add-${k}`}
                disabled={countOf(k) >= MAX_PER_KIND}
                label={t('canvas.listBuilder.add', { plain: kindDef(k).plain, v2: kindDef(k).real.toLowerCase() })}
                onPress={() => onAdd(k)}
              />
            ))}
          </View>
        </>
      )}

      <Heading>{t('canvas.listBuilder.roads')}</Heading>
      {edges.length === 0 && <Txt style={{ fontSize: 14, color: C.sub }}>{t('canvas.listBuilder.noRoadsYet')}</Txt>}
      {edges.map((e) => {
        const locked = lockedEdges.has(`${e.from}>${e.to}`);
        return (
          <View key={`${e.from}>${e.to}`} testID={`list-edge-${e.from}-${e.to}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.card, borderRadius: 12, padding: 8, borderWidth: 1, borderColor: C.line }}>
            <Txt style={{ flex: 1, fontSize: 14 }}>{`${name(e.from)} to ${name(e.to)}${locked ? ' (came with the level)' : ''}`}</Txt>
            {editable && !locked && <Btn small tone="sand" testID={`list-cut-${e.from}-${e.to}`} label={t('canvas.listBuilder.cutRoadTo', { v1: name(e.from), v2: name(e.to) })} onPress={() => onCut(e.from, e.to)} />}
          </View>
        );
      })}

      {editable && (
        <>
          <Heading>{t('canvas.listBuilder.buildARoad')}</Heading>
          <Txt style={{ fontSize: 13, color: C.sub }}>{t('canvas.listBuilder.ordersTravelForwardFromThe')}</Txt>
          <Txt style={{ fontSize: 13, fontWeight: '700' }}>{t('canvas.listBuilder.from', { v1: from ? name(from) : 'pick one' })}</Txt>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {nodeRows.map((n) => (
              <Btn key={n.id} small tone={from === n.id ? 'primary' : 'sand'} selected={from === n.id} testID={`list-from-${n.id}`} label={n.plainName} accessibilityHint={t('canvas.listBuilder.startTheRoadHere')} onPress={() => setFrom(n.id)} />
            ))}
          </View>
          <Txt style={{ fontSize: 13, fontWeight: '700' }}>{`To: ${to ? name(to) : 'pick one'}`}</Txt>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {nodeRows.map((n) => (
              <Btn key={n.id} small tone={to === n.id ? 'primary' : 'sand'} selected={to === n.id} testID={`list-to-${n.id}`} label={n.plainName} accessibilityHint={t('canvas.listBuilder.endTheRoadHere')} onPress={() => setTo(n.id)} />
            ))}
          </View>
          <Btn
            testID="list-connect"
            tone="good"
            label={t('canvas.listBuilder.buildTheRoad')}
            disabled={!from || !to}
            onPress={() => {
              if (from && to) onConnect(from, to);
            }}
          />
        </>
      )}
    </ScrollView>
  );
}
