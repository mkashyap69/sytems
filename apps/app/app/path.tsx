import { CityScreen } from '../features/town/CityScreen';

// The Path list lives under the City tab (segmented control). The /path address still opens it directly.
export default function Path() {
  return <CityScreen initial="path" />;
}
