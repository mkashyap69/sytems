// Native: react-native-svg. The web build uses svg.web.tsx (plain DOM <svg>) so the Home route does not pull
// react-native-svg into its first chunk; the Map view still uses the library lazily.
export { default as Svg, Path, Rect, Circle, Line, G } from 'react-native-svg';
