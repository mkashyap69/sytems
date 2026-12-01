// Mounted once by the root layout after first paint: starts sync, then runs the telemetry bridge, reminder scheduling
// and achievement toasts.
import { AchievementToasts } from '../engagement/AchievementToasts';
import { AppServices } from '../telemetry/Bridge';

export function ServicesHost() {
  return (
    <>
      <AppServices />
      <AchievementToasts />
    </>
  );
}
