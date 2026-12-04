// The community chunk: every screen in one lazily loaded bundle. Import this only through ./lazy (dynamic import).
// Metro hoists modules that two async chunks share into the first-paint bundle, so nothing outside this folder may
// import these files statically; eager code goes through ./lazy instead.
export { CommunityHub } from './CommunityHub';
export { SandboxScreen } from './SandboxScreen';
export { GalleryScreen } from './GalleryScreen';
export { SharedScreen } from './SharedScreen';
export { EventsScreen } from './EventsScreen';
export { EventPlayScreen } from './EventPlayScreen';
export { PlansScreen } from './PlansScreen';
export { FriendsScreen } from './FriendsScreen';
export { GuildScreen } from './GuildScreen';
export { ReviewsScreen } from './ReviewsScreen';
export { TeamsScreen } from './TeamsScreen';
export { TeamScreen } from './TeamScreen';
export { TeamInviteScreen } from './TeamInviteScreen';
export { YourDataScreen } from './YourDataScreen';
export { SaveDesign } from './SaveDesign';
// Engagement screens ride in this chunk: Daily Incident shares code with the events screens.
export { DailyScreen } from '../engagement/DailyScreen';
export { AchievementsScreen } from '../engagement/AchievementsScreen';
export { ShopScreen } from '../engagement/ShopScreen';
export { LeaguesScreen } from '../engagement/LeaguesScreen';
export { LeaguePreview } from '../engagement/LeaguePreview';
export { ShareCard } from '../engagement/ShareCard';
import '../../generated/i18n/ns/community';
