// The one async entry for the simulation engine (simulate, evaluate, explain, graph building). Every runtime use of
// @stackopolis/sim-engine goes through here via loadEngine(), so Metro keeps the engine in a single lazy chunk instead
// of hoisting it into the initial __common chunk (it is shared by the level and onboarding routes).
// Do not value-import @stackopolis/sim-engine from app code; use `import type`, or the engine from useEngine().
export * from '@stackopolis/sim-engine';
