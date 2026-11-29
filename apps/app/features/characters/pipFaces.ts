// Pip's clips and faces. Names and atlas layout must match tools/asset-pipeline (see its README).
export const PIP_CLIPS = ['idle', 'fly', 'celebrate'] as const;
export type PipClip = (typeof PIP_CLIPS)[number];

/** Atlas cells, left to right. */
export const PIP_FACES = ['happy', 'worried', 'focused', 'sleepy'] as const;
export type PipFace = (typeof PIP_FACES)[number];

/** U offset of a face cell in the one-row atlas (texture.repeat.x is 1 / cell count). */
export function faceOffsetU(face: PipFace): number {
  return PIP_FACES.indexOf(face) / PIP_FACES.length;
}

export const FACE_REPEAT_U = 1 / PIP_FACES.length;

/** What the Build beat tells Pip about the rush hour. */
export type PipMood = 'idle' | 'running' | 'pass' | 'fail';

export function moodToPose(mood: PipMood): { clip: PipClip; face: PipFace } {
  switch (mood) {
    case 'running':
      return { clip: 'fly', face: 'focused' };
    case 'pass':
      return { clip: 'celebrate', face: 'happy' };
    case 'fail':
      return { clip: 'idle', face: 'worried' };
    default:
      return { clip: 'idle', face: 'happy' };
  }
}
