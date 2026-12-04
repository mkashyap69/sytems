// Web twin of svg.tsx: the same props (width, height, viewBox, stroke, fill, ...) rendered as DOM SVG elements.
import { createElement, type ReactNode } from 'react';
import type { SvgProps, PathProps, RectProps, CircleProps, LineProps, GProps } from 'react-native-svg';

const tag = (name: string) => (props: Record<string, unknown> & { children?: ReactNode }) => createElement(name, props);

export const Svg = tag('svg') as unknown as (p: SvgProps) => ReactNode;
export const Path = tag('path') as unknown as (p: PathProps) => ReactNode;
export const Rect = tag('rect') as unknown as (p: RectProps) => ReactNode;
export const Circle = tag('circle') as unknown as (p: CircleProps) => ReactNode;
export const Line = tag('line') as unknown as (p: LineProps) => ReactNode;
export const G = tag('g') as unknown as (p: GProps) => ReactNode;
