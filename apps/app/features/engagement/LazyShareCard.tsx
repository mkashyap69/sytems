// Loaded on demand (when a player opens a share card), through the community chunk so the share code is not shared between
// two async chunks (Metro would hoist it into the first-paint bundle).
import { ShareCard } from '../community/lazy';

export const LazyShareCard = ShareCard;
