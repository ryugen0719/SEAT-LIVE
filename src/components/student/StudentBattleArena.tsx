import { useRef } from 'react';
import {
  BattleChoice,
  BattleChoicePayload,
  MiniGameType,
  SeatBattle,
} from '../../engine/types';
import { formatUserErrorMessage } from '../../utils/errorFormat';
import { StudentChickenStopBattle } from './StudentChickenStopBattle';
import { StudentMemoryGridBattle } from './StudentMemoryGridBattle';
import { StudentNumberCardBattle } from './StudentNumberCardBattle';
import { StudentOddOneOutBattle } from './StudentOddOneOutBattle';
import { StudentQuickDrawBattle } from './StudentQuickDrawBattle';
import { StudentRpsBattle } from './StudentRpsBattle';
import { StudentTimerStopBattle } from './StudentTimerStopBattle';
import { StudentUniqueCardBattle } from './StudentUniqueCardBattle';

interface Props {
  battle: SeatBattle;
  myStudentId: string;
  myChoices: BattleChoice[];
  participantNames?: Record<string, string>;
  onSubmitChoice: (
    matchId: string,
    subRound: number,
    payload: BattleChoicePayload,
  ) => Promise<void>;
}

export function StudentBattleArena({
  battle,
  myStudentId,
  myChoices,
  participantNames,
  onSubmitChoice,
}: Props) {
  const gameType = battle.gameType ?? MiniGameType.UNIQUE_CARD;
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

  if (gameType === MiniGameType.CHICKEN_STOP) {
    return (
      <StudentChickenStopBattle
        battle={battle}
        myStudentId={myStudentId}
        myChoices={myChoices}
        participantNames={participantNames}
        onSubmitChicken={(matchId, subRound, chickenTenths) =>
          safeSubmit(matchId, subRound, { chickenTenths })
        }
      />
    );
  }

  if (gameType === MiniGameType.UNIQUE_CARD) {
    return (
      <StudentUniqueCardBattle
        battle={battle}
        myStudentId={myStudentId}
        myChoices={myChoices}
        participantNames={participantNames}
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
        participantNames={participantNames}
        onSubmitTime={(matchId, subRound, elapsedMs) =>
          safeSubmit(matchId, subRound, { elapsedMs })
        }
      />
    );
  }

  if (gameType === MiniGameType.QUICK_DRAW) {
    return (
      <StudentQuickDrawBattle
        battle={battle}
        myStudentId={myStudentId}
        myChoices={myChoices}
        participantNames={participantNames}
        onSubmitReaction={(matchId, subRound, elapsedMs) =>
          safeSubmit(matchId, subRound, { elapsedMs })
        }
      />
    );
  }

  if (gameType === MiniGameType.ODD_ONE_OUT) {
    return (
      <StudentOddOneOutBattle
        battle={battle}
        myStudentId={myStudentId}
        myChoices={myChoices}
        participantNames={participantNames}
        onSubmitOddOneOut={(matchId, subRound, memoryScore, elapsedMs) =>
          safeSubmit(matchId, subRound, { memoryScore, elapsedMs })
        }
      />
    );
  }

  // Legacy mini-game fallbacks for viewing historical events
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
