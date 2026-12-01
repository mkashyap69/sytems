import type { Beat } from '@stackopolis/content-schema';
import type { Stars } from './reducer';
import { Build } from './beats/Build';
import { ConfigPuzzle } from './beats/ConfigPuzzle';
import { LazyEstimationSprint } from '../practice/lazy';
import { FollowPip } from './beats/FollowPip';
import { PictureCards } from './beats/PictureCards';
import { PocketIt } from './beats/PocketIt';
import { Gremlin, Quiz, SequenceIt, SortIt, Tradeoff } from './beats/Quizzes';
import { SpeedRound } from './beats/SpeedRound';
import { SpotTheFlaw } from './beats/SpotTheFlaw';
import { Story } from './beats/Story';

interface Props {
  beat: Beat;
  step: number;
  /** The level this beat belongs to (the Build beat offers to save the design under it). */
  levelId?: string;
  onAdvance: () => void;
  onBuildResult: (passed: boolean, stars: Stars, hard: boolean) => void;
  /** One scored answer. `conceptId` names the concept when the item knows its own (speed round items). */
  onAnswer: (correct: boolean, conceptId?: string) => void;
}

export function BeatView({ beat, step, levelId, onAdvance, onBuildResult, onAnswer }: Props) {
  switch (beat.type) {
    case 'story':
      return <Story beat={beat} step={step} onAdvance={onAdvance} />;
    case 'pictureCards':
      return <PictureCards beat={beat} step={step} onAdvance={onAdvance} />;
    case 'build':
      return <Build beat={beat} {...(levelId ? { levelId } : {})} onResult={onBuildResult} onAdvance={onAdvance} />;
    case 'gremlinAttack':
      return <Gremlin beat={beat} onAdvance={onAdvance} />;
    case 'tradeoffDuel':
      return <Tradeoff beat={beat} onAdvance={onAdvance} />;
    case 'pocketIt':
      return <PocketIt beat={beat} onAdvance={onAdvance} />;
    case 'quiz':
      return <Quiz beat={beat} onAdvance={onAdvance} onAnswer={onAnswer} />;
    case 'sortIt':
      return <SortIt beat={beat} onAdvance={onAdvance} onAnswer={onAnswer} />;
    case 'sequenceIt':
      return <SequenceIt beat={beat} onAdvance={onAdvance} onAnswer={onAnswer} />;
    case 'followPip':
      return <FollowPip beat={beat} onAdvance={onAdvance} onAnswer={onAnswer} />;
    case 'spotTheFlaw':
      return <SpotTheFlaw beat={beat} onAdvance={onAdvance} onAnswer={onAnswer} />;
    case 'configPuzzle':
      return <ConfigPuzzle beat={beat} onAdvance={onAdvance} onAnswer={onAnswer} />;
    case 'estimationSprint':
      return <LazyEstimationSprint beat={beat} onAdvance={onAdvance} onAnswer={onAnswer} />;
    case 'speedRound':
      return <SpeedRound beat={beat} onAdvance={onAdvance} onAnswer={onAnswer} />;
  }
}

export const BEAT_LABEL: Record<string, string> = {
  hook: 'The story',
  picture: 'Picture it',
  nameIt: 'Name it',
  play: 'Build it',
  breakIt: 'Break it',
  choose: 'Choose',
  pocketIt: 'Pocket it',
};
