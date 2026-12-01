// Components that live in the services chunk, wrapped so eager code can render them. Each shows nothing until the chunk
// has loaded (these are banners and a settings section, never the main content).
import { lazy, Suspense, type ComponentType } from 'react';
import { loadServices, type Services } from './loader';

function fromServices<P extends object>(pick: (s: Services) => ComponentType<P>): (props: P) => React.JSX.Element {
  const Inner = lazy(() => loadServices().then((s) => ({ default: pick(s) })));
  return function FromServices(props: P) {
    return (
      <Suspense fallback={null}>
        <Inner {...(props as React.JSX.IntrinsicAttributes & P)} />
      </Suspense>
    );
  };
}

export const RestoringBanner = fromServices((s) => s.RestoringBanner);
export const ReminderBanner = fromServices((s) => s.ReminderBanner);
export const AccountSection = fromServices((s) => s.AccountSection);
export const ServicesHost = fromServices((s) => s.ServicesHost);
