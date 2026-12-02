// The practice chunk: the Interview Dojo, Fast-Track Gates, the Estimation Sprint beat, adaptive placement and the boss whiteboard
// frame. Everything here loads on demand through ./lazy (one dynamic import), so none of it is part of the first download and no
// module is shared between two lazy chunks (Metro would hoist a shared module into the initial bundle). Do not import this file
// statically from anywhere but ./lazy.
export { DojoHome } from '../dojo/DojoHome';
export { DrillScreen } from '../dojo/DrillScreen';
export { GymScreen } from '../dojo/GymScreen';
export { InterviewScreen } from '../dojo/InterviewScreen';
export { GateScreen } from '../gates/GateScreen';
export { EstimationSprint } from '../level/beats/EstimationSprint';
export { default as AdaptivePlacement } from '../onboarding/AdaptivePlacement';
export { BossFrame } from '../dojo/BossFrame';
export { ReadinessCard } from '../dojo/ReadinessCard';
export { SprintScreen } from '../sprint/SprintScreen';
import '../../generated/i18n/ns/practice';
