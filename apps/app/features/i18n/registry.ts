// The English catalog, filled one namespace at a time by generated/i18n/ns/<ns>.ts. Kept apart from index.ts so those
// generated modules do not import the module that imports them.
export const english: Record<string, string> = {};

export function registerEnglish(messages: Readonly<Record<string, string>>): void {
  Object.assign(english, messages);
}
