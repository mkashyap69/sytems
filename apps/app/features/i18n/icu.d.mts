export type Params = Readonly<Record<string, string | number | null | undefined>>;
export function formatMessage(message: string, params: Params | undefined, locale: string): string;
export function formatNumber(n: number, locale: string, opts?: Intl.NumberFormatOptions): string;
export function pluralCategory(locale: string, n: number): string;
export function argNames(message: string): Set<string>;
export function validateMessage(message: string): string | null;
