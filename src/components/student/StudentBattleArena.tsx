import {
  BattleChoice,
  BattleChoicePayload,
  MiniGameType,
  SeatBattle,
} from '../../engine/types';
import { StudentMemoryGridBattle } from './StudentMemoryGridBattle';
import { StudentNumberCardBattle } from './StudentNumberCardBattle';
import { StudentRpsBattle } from './StudentRpsBattle';
import { StudentTimerStopBattle } from './StudentTimerStopBattle';

interface Props {
  battle: SeatBattle;
  myStudentId: string;
  myChoices: BattleChoice[];
  onSubmitChoice: (
    matchId: string,
    subRound: number,
    payload: BattleChoicePayload,
  ) => Promise<void>;
}

export function StudentBattleArena({ battle, myStudentId, myChoices, onSubmitChoice }: Props) {
  const gameType = battle.gameType ?? MiniGameType.RPS;

  if (gameType === MiniGameType.NUMBER_CARD) {
    return (
      <StudentNumberCardBattle
        battle={battle}
        myStudentId={myStudentId}
        myChoices={myChoices}
        onSubmitCard={(matchId, subRound, cardNumber) =>
          onSubmitChoice(matchId, subRound, { cardNumber })
        }
      />
    );
  }

  if (gameType === MiniGameType.TIMER_STOP) {
    return (
      <StudentTimerStopBattle
        battle={battle}
        myStudentId={myStudentId}
        myChoices={myChoices}
        onSubmitTime={(matchId, subRound, elapsedMs) =>
          onSubmitChoice(matchId, subRound, { elapsedMs })
        }
      />
    );
  }

  if (gameType === MiniGameType.MEMORY_GRID) {
    return (
      <StudentMemoryGridBattle
        battle={battle}
        myStudentId={myStudentId}
        myChoices={myChoices}
        onSubmitMemoryResult={(matchId, subRound, memoryScore, elapsedMs) =>
          onSubmitChoice(matchId, subRound, { memoryScore, elapsedMs })
        }
      />
    );
  }

  return (
    <StudentRpsBattle
      battle={battle}
      myStudentId={myStudentId}
      myChoices={myChoices}
      onSubmitHand={(matchId, subRound, hand) => onSubmitChoice(matchId, subRound, { hand })}
    />
  );
}
