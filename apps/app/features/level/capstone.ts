// Pure: is this level a capstone or a boss? The level's own `capstone` / `boss` flags win. Levels that carry no flag fall back to
// where authors marked it before the flags existed: the chapter title ("Capstone: the typeahead"), the chapter ids that hold the W2
// capstones, and the W0/W1 capstone levels.
const CAPSTONE_CHAPTERS: ReadonlySet<string> = new Set(['typeahead', 'infinite-feed']);
const CAPSTONE_LEVELS: ReadonlySet<string> = new Set(['lemonade-online', 'press-enter']);

/** Ids may carry a world prefix ("w0.lemonade-online"); the plain id is what counts. */
const plain = (id: string) => id.slice(id.lastIndexOf('.') + 1);

export interface CapstoneFlags {
  capstone?: boolean | undefined;
  boss?: boolean | undefined;
}

export function isCapstoneLevel(levelId: string, chapterId?: string, chapterTitle?: string, flags?: CapstoneFlags): boolean {
  // A flag that is set (true or false) is the author's answer. Only levels without one use the old guesses.
  if (flags?.capstone !== undefined) return flags.capstone || flags.boss === true;
  if (flags?.boss) return true;
  if (CAPSTONE_LEVELS.has(plain(levelId))) return true;
  if (chapterId !== undefined && CAPSTONE_CHAPTERS.has(plain(chapterId))) return true;
  return chapterTitle !== undefined && /\bcapstone\b/i.test(chapterTitle);
}

/** Boss levels open in the whiteboard style (docs/01: the Board view is for the Dojo and boss interviews). */
export const isBossLevel = (flags?: CapstoneFlags): boolean => flags?.boss === true;
