// Sharing a card as text. Pure of React; the platform pieces are injected so it can be tested.
// There is no personal data in a payload (see game-core share.ts); this file only moves the text.
import type { SharePayload } from '@stackopolis/game-core/share';

export interface ShareEnv {
  /** The system share sheet (phones, and browsers that have navigator.share). Missing when unavailable. */
  share?: (data: { title: string; message: string }) => Promise<'shared' | 'dismissed'>;
  /** Copy to the clipboard. Missing when unavailable. */
  copy?: (text: string) => Promise<void>;
}

export type ShareOutcome = 'shared' | 'copied' | 'dismissed' | 'unavailable';

/** Tries the share sheet first, then the clipboard. "dismissed" means the player closed the sheet: do nothing more. */
export async function shareCard(payload: SharePayload, env: ShareEnv): Promise<ShareOutcome> {
  if (env.share) {
    try {
      return await env.share({ title: payload.title, message: payload.text });
    } catch {
      // Fall through to copying.
    }
  }
  if (env.copy) {
    try {
      await env.copy(payload.text);
      return 'copied';
    } catch {
      // Fall through.
    }
  }
  return 'unavailable';
}

export function outcomeMessage(o: ShareOutcome): string {
  switch (o) {
    case 'shared':
      return 'Shared.';
    case 'copied':
      return 'Copied. Paste it wherever you like.';
    case 'dismissed':
      return '';
    case 'unavailable':
      return 'Sharing is not available here. Select the text on the card and copy it.';
  }
}
