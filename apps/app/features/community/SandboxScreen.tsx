// Sandbox: free build on the shared canvas with every building kind, four test scenarios, then Save to gallery.
// Opened with ?from=<design id> it starts from a saved design (your own, or a remix of a shared one).
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import type { GraphSpec } from '@stackopolis/sim-engine';
import { LazyBuildCanvas as BuildCanvas } from '../canvas/LazyBuildCanvas';
import type { Engine } from '../engine/load';
import { Btn, StarRow, Txt } from '../ui/kit';
import { C } from '../ui/theme';
import { community } from './client';
import { attempt, type FailureView } from './failure';
import { SaveDesign } from './SaveDesign';
import { SANDBOX_PALETTE, SCENARIOS, defaultTitle, graphToSpec, runSandbox, scenarioChoice, starterFor, withCrowd, type ScenarioId } from './sandbox';
import { CommunityFrame, FailureCard } from './ui';
import { t } from '../i18n';

interface Opened {
  spec: GraphSpec;
  title: string;
}

export function SandboxScreen() {
  const { from } = useLocalSearchParams<{ from?: string }>();
  const [scenario, setScenario] = useState<ScenarioId>('spike');
  const [opened, setOpened] = useState<Opened | null | 'loading'>(from ? 'loading' : null);
  const [failure, setFailure] = useState<FailureView | null>(null);

  useEffect(() => {
    if (!from) return;
    let live = true;
    void attempt(community.blueprints.get(from)).then((r) => {
      if (!live) return;
      if (r.ok) setOpened({ spec: withCrowd(graphToSpec(r.data.graph)), title: r.data.title });
      else {
        setFailure(r.failure);
        setOpened(null);
      }
    });
    return () => {
      live = false;
    };
  }, [from]);

  const execute = useCallback((engine: Engine, spec: GraphSpec) => runSandbox(engine, spec, scenario), [scenario]);

  if (opened === 'loading') {
    return (
      <CommunityFrame title={t('community.sandboxScreen.sandbox')} testID="sandbox">
        <Txt testID="sandbox-loading" style={{ color: C.sub }}>{t('community.sandboxScreen.openingYourDesign')}</Txt>
      </CommunityFrame>
    );
  }
  const seed = opened?.spec;
  const choice = scenarioChoice(scenario);
  const prompt = opened
    ? `Opened "${opened.title}". Change it, pick a test and press Run rush hour.`
    : 'Build anything you like. Pick a test below, then press Run rush hour. Save the good ones to your gallery.';

  return (
    <CommunityFrame title={opened ? t('community.sandboxScreen.yourDesign') : t('community.sandboxScreen.sandbox')} testID="sandbox" scroll={false}>
      {failure && (
        <View style={{ paddingHorizontal: 16 }}>
          <FailureCard failure={failure} testID="sandbox-open-failure" />
        </View>
      )}
      <View style={{ paddingHorizontal: 16, paddingBottom: 6, gap: 6 }}>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }} accessibilityRole="radiogroup">
          {SCENARIOS.map((s) => (
            <Btn key={s.id} testID={`scenario-${s.id}`} small tone={scenario === s.id ? 'dark' : 'sand'} selected={scenario === s.id} label={s.label} onPress={() => setScenario(s.id)} />
          ))}
        </View>
        <Txt testID="scenario-blurb" style={{ fontSize: 13, color: C.sub }}>{choice.blurb}</Txt>
      </View>
      <BuildCanvas
        key={`${from ?? 'free'}`}
        starter={seed ? starterFor(seed) : starterFor({ nodes: [], edges: [] })}
        {...(seed ? { seed } : {})}
        palette={SANDBOX_PALETTE}
        prompt={prompt}
        execute={execute}
        allowHard={false}
        renderResultActions={(run, tryAgain) => (
          <View style={{ gap: 8, width: '100%' }}>
            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <StarRow stars={run.evaluation.stars} size={22} testID="sandbox-stars" />
              <Txt testID="sandbox-summary" style={{ fontSize: 14 }}>
                {t('community.sandboxScreen.perMonthSlowestOrdersMs', { v1: Math.round(run.result.summary.costPerMonth), v2: Math.round(run.result.summary.p99Ms), v3: (run.result.summary.errorRate * 100).toFixed(1) })}
              </Txt>
            </View>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'flex-start' }}>
              <SaveDesign run={run} defaultTitle={opened ? `${opened.title} (my version)`.slice(0, 80) : defaultTitle(scenario, 0)} openLabel={t('community.sandboxScreen.saveToGallery')} testIDPrefix="save-design" />
              <Btn testID="run-again" small tone="sand" label={t('community.sandboxScreen.adjustAndRunAgain')} onPress={tryAgain} />
            </View>
          </View>
        )}
      />
    </CommunityFrame>
  );
}
