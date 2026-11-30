// Pure: is this level a capstone? The content schema has no capstone flag, so it is read from where authors mark it:
// the chapter title ("Capstone: the typeahead"), the chapter ids that hold the W2 capstones, and the W0/W1 capstone levels.
const CAPSTONE_CHAPTERS: ReadonlySet<string> = new Set(['typeahead', 'infinite-feed']);
const CAPSTONE_LEVELS: ReadonlySet<string> = new Set(['lemonade-online', 'press-enter']);

/** Ids may carry a world prefix ("w0.lemonade-online"); the plain id is what counts. */
const plain = (id: string) => id.slice(id.lastIndexOf('.') + 1);

export function isCapstoneLevel(levelId: string, chapterId?: string, chapterTitle?: string): boolean {
  if (CAPSTONE_LEVELS.has(plain(levelId))) return true;
  if (chapterId !== undefined && CAPSTONE_CHAPTERS.has(plain(chapterId))) return true;
  return chapterTitle !== undefined && /\bcapstone\b/i.test(chapterTitle);
}
