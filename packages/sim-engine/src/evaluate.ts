import { readPathIncludes, singlePointsOfFailure } from './graph';
import type { Evaluation, Goal, GoalResult, Graph, SimResult } from './types';

const SURVIVE_ERROR_LIMIT = 0.05;

function checkGoal(graph: Graph, result: SimResult, goal: Goal): GoalResult {
  switch (goal.type) {
    case 'p99LatencyMs': {
      const actual = result.summary.p99Ms;
      return { goal, passed: actual <= goal.max, actual };
    }
    case 'errorRate': {
      const actual = result.summary.errorRate;
      return { goal, passed: actual <= goal.max, actual };
    }
    case 'availability': {
      const actual = 1 - result.summary.errorRate;
      return { goal, passed: actual >= goal.min, actual };
    }
    case 'readPathIncludes': {
      const actual = readPathIncludes(graph, goal.kind);
      return { goal, passed: actual, actual };
    }
    case 'noSinglePointOfFailure': {
      const actual = singlePointsOfFailure(graph).length;
      return { goal, passed: actual === 0, actual };
    }
    case 'survives': {
      const times = result.scenario.events.filter((e) => e.type === goal.eventType).map((e) => e.atSec);
      if (!times.length) return { goal, passed: true, actual: 0 };
      const from = Math.min(...times);
      let worst = 0;
      for (const tk of result.ticks) if (tk.tSec >= from) worst = Math.max(worst, tk.global.errorRate);
      return { goal, passed: worst <= SURVIVE_ERROR_LIMIT, actual: worst };
    }
    case 'budget': {
      const actual = result.summary.costPerMonth;
      return { goal, passed: actual <= goal.maxCost, actual };
    }
    case 'monthlyCost': {
      const actual = result.summary.costPerMonth;
      return { goal, passed: actual <= goal.max, actual };
    }
    case 'queueLagSec': {
      const actual = result.summary.peakQueueLagSec;
      return { goal, passed: actual <= goal.max, actual };
    }
    case 'staleReadRate': {
      const actual = result.summary.staleReadRate;
      return { goal, passed: actual <= goal.max, actual };
    }
  }
}

export function evaluate(graph: Graph, result: SimResult, goals: Goal[]): Evaluation {
  const results = goals.map((g) => checkGoal(graph, result, g));
  const passed = results.every((r) => r.passed);
  let stars = 0;
  if (passed) {
    stars = 1;
    const p99 = goals.find((g) => g.type === 'p99LatencyMs');
    if (!p99 || result.summary.p99Ms < 0.7 * p99.max) stars++;
    const budget = goals.find((g) => g.type === 'budget' || g.type === 'monthlyCost');
    if (budget) {
      const cap = budget.type === 'budget' ? budget.maxCost : budget.type === 'monthlyCost' ? budget.max : 0;
      if (result.summary.costPerMonth <= cap) stars++;
    } else {
      const kinds = new Map(graph.nodes.map((n) => [n.id, n.kind]));
      const hot = Object.entries(result.summary.perNode).some(([id, s]) => {
        const k = kinds.get(id);
        return k !== 'client' && k !== 'rateLimiter' && k !== 'queue' && s.peakUtilization > 0.8;
      });
      if (!hot) stars++;
    }
  }
  return { passed, stars: stars as Evaluation['stars'], results };
}
