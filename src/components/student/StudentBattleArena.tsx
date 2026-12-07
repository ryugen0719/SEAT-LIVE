import { useRef } from 'react';
import {
  BattleChoice,
  BattleChoicePayload,
  MiniGameType,
  SeatBattle,
} from '../../engine/types';
import { formatUserErrorMessage } from '../../utils/errorFormat';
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
  const submittedKeysRef = useRef<Set<string>>(new Set());

  const safeSubmit = async (matchId: string, subRound: number, payload: BattleChoicePayload) => {
    const key = `${battle.battleId}_${matchId}_${subRound}`;
    if (submittedKeysRef.current.has(key)) return;
    submittedKeysRef.current.add(key);
    try {
      await onSubmitChoice(matchId, subRound, payload);
    } catch (err) {
      submittedKeysRef.current.delete(key);
      throw new Error(
        formatUserErrorMessage(err, '回答の送信に失敗しました。もう一度お試しください。'),
      );
    }
  };

  if (gameType === MiniGameType.NUMBER_CARD) {
    return (
      <StudentNumberCardBattle
        battle={battle}
        myStudentId={myStudentId}
        myChoices={myChoices}
        onSubmitCard={(matchId, subRound, cardNumber) =>
          safeSubmit(matchId, subRound, { cardNumber })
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
          safeSubmit(matchId, subRound, { elapsedMs })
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
          safeSubmit(matchId, subRound, { memoryScore, elapsedMs })
        }
      />
    );
  }

  return (
    <StudentRpsBattle
      battle={battle}
      myStudentId={myStudentId}
      myChoices={myChoices}
      onSubmitHand={(matchId, subRound, hand) => safeSubmit(matchId, subRound, { hand })}
    />
  );
}
