import { useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Check, Gamepad2, Play, Shuffle, Swords } from 'lucide-react';
import { MiniGameType } from '../engine/types';
import {
  playCloseLossSound,
  playConfirmSound,
  playRevealSound,
  playTapSound,
  playWinSound,
} from '../utils/sound';

type PreviewSeatStatus = 'open' | 'ok' | 'mine' | 'battle';

interface PreviewSeat {
  coord: string;
  occupantId: string;
  status: PreviewSeatStatus;
  name?: string;
  rivalName?: string;
}

interface InteractiveHeroSeatPreviewProps {
  onOpenPractice: (gameType?: MiniGameType) => void;
}

const SEAT_COORDS = [
  '1-1', '2-1', '3-1', '4-1',
  '1-2', '2-2', '3-2', '4-2',
  '1-3', '2-3', '3-3', '4-3',
] as const;

const CLASSMATE_NAMES = ['佐藤', '高橋', '伊藤', '渡辺', '山本', '中村'] as const;
const RIVAL_POOL = ['鈴木', '田中', '小林', '加藤', '吉田'] as const;

const SUGGESTED_GAMES: ReadonlyArray<{ type: MiniGameType; label: string }> = [
  { type: MiniGameType.CHICKEN_STOP, label: 'チキン止め' },
  { type: MiniGameType.UNIQUE_CARD, label: '数字勝負' },
  { type: MiniGameType.TIMER_STOP, label: '時間止め' },
  { type: MiniGameType.QUICK_DRAW, label: '早押し' },
  { type: MiniGameType.ODD_ONE_OUT, label: '違い探し' },
];

function createInitialSeats(): PreviewSeat[] {
  return [
    { coord: '1-1', occupantId: 'stu-sato', status: 'ok', name: '佐藤' },
    { coord: '2-1', occupantId: 'open-1', status: 'open' },
    { coord: '3-1', occupantId: 'stu-takahashi', status: 'ok', name: '高橋' },
    { coord: '4-1', occupantId: 'open-2', status: 'open' },
    { coord: '1-2', occupantId: 'open-3', status: 'open' },
    { coord: '2-2', occupantId: 'you', status: 'mine', name: 'あなた' },
    { coord: '3-2', occupantId: 'open-4', status: 'open' },
    { coord: '4-2', occupantId: 'stu-ito', status: 'ok', name: '伊藤' },
    { coord: '1-3', occupantId: 'stu-watanabe', status: 'ok', name: '渡辺' },
    { coord: '2-3', occupantId: 'open-5', status: 'open' },
    { coord: '3-3', occupantId: 'stu-yamamoto', status: 'ok', name: '山本' },
    { coord: '4-3', occupantId: 'open-6', status: 'open' },
  ];
}

export function InteractiveHeroSeatPreview({
  onOpenPractice,
}: InteractiveHeroSeatPreviewProps) {
  const prefersReducedMotion = useReducedMotion();
  const [seats, setSeats] = useState<PreviewSeat[]>(createInitialSeats);
  const [tapStep, setTapStep] = useState(0);
  const [battleRound, setBattleRound] = useState(0);
  const [shuffleCount, setShuffleCount] = useState(0);
  const [commentary, setCommentary] = useState(
    '白い空席をタップすると、席確定や争奪戦の動きを体験できます。',
  );

  const activeBattleSeat = useMemo(
    () => seats.find((s) => s.status === 'battle') ?? null,
    [seats],
  );

  const counts = useMemo(() => {
    let confirmed = 0;
    let open = 0;
    let battle = 0;
    for (const s of seats) {
      if (s.status === 'ok' || s.status === 'mine') confirmed += 1;
      else if (s.status === 'open') open += 1;
      else if (s.status === 'battle') battle += 1;
    }
    return { confirmed, open, battle };
  }, [seats]);

  const suggestedGame = SUGGESTED_GAMES[battleRound % SUGGESTED_GAMES.length];

  const resolveActiveBattle = (targetCoord?: string) => {
    const battleSeat = targetCoord
      ? seats.find((s) => s.coord === targetCoord && s.status === 'battle')
      : activeBattleSeat;
    if (!battleSeat) return;

    // First battle always wins for delight; subsequent battles alternate win/rival-win realistically
    const userWins = battleRound % 3 !== 1;
    const rival = battleSeat.rivalName ?? '鈴木';

    setSeats((prev) =>
      prev.map((seat) => {
        if (seat.coord !== battleSeat.coord) return seat;
        if (userWins) {
          return {
            coord: seat.coord,
            occupantId: 'you',
            status: 'mine',
            name: 'あなた',
          };
        }
        return {
          coord: seat.coord,
          occupantId: `stu-rival-${battleRound}`,
          status: 'ok',
          name: rival,
        };
      }),
    );

    setBattleRound((n) => n + 1);

    if (userWins) {
      playWinSound();
      setCommentary(
        `勝利！${battleSeat.coord}の争奪戦（${suggestedGame.label}）を制してあなたの席に確定しました！`,
      );
    } else {
      playCloseLossSound();
      setCommentary(
        `惜しい！${battleSeat.coord}は${rival}さんが獲得。別の白い空席で第2希望を出してみよう！`,
      );
    }
  };

  const handleSeatTap = (seat: PreviewSeat) => {
    if (seat.status === 'battle') {
      resolveActiveBattle(seat.coord);
      return;
    }

    if (seat.status === 'mine') {
      playTapSound();
      setCommentary(
        `${seat.coord}はあなたの確定席です。他の白い空席をタップすると希望を移動できます。`,
      );
      return;
    }

    if (seat.status === 'ok') {
      playTapSound();
      setCommentary(
        `${seat.coord}（${seat.name}さん）は確定済みです。白い空席をタップしてみよう！`,
      );
      return;
    }

    // Open seat tapped: alternate contention battle & instant solo confirmation so users feel both
    const shouldBattle = tapStep % 2 === 0;
    const rivalName = RIVAL_POOL[tapStep % RIVAL_POOL.length];
    const nextStep = tapStep + 1;
    setTapStep(nextStep);

    setSeats((prev) =>
      prev.map((item, idx) => {
        if (item.coord === seat.coord) {
          if (shouldBattle) {
            return {
              coord: item.coord,
              occupantId: 'you',
              status: 'battle',
              name: 'あなた',
              rivalName,
            };
          }
          return {
            coord: item.coord,
            occupantId: 'you',
            status: 'mine',
            name: 'あなた',
          };
        }
        // Release user's previous seat cleanly so zero duplicates exist
        if (item.status === 'mine' || item.status === 'battle') {
          return {
            coord: item.coord,
            occupantId: `open-released-${nextStep}-${idx}`,
            status: 'open',
          };
        }
        return item;
      }),
    );

    if (shouldBattle) {
      playRevealSound();
      setCommentary(
        `${seat.coord}で${rivalName}さんと希望が重複！ミニゲーム争奪戦がはじまります。`,
      );
    } else {
      playConfirmSound();
      setCommentary(
        `希望重複なし！${seat.coord}がそのままあなたの席に確定しました。`,
      );
    }
  };

  const handleShuffle = () => {
    playTapSound();
    const nextShuffle = shuffleCount + 1;
    setShuffleCount(nextShuffle);

    // Build a fresh permutation of 5 classmates + you + 6 open seats
    const occupants: Array<Omit<PreviewSeat, 'coord'>> = [
      { occupantId: 'you', status: 'mine', name: 'あなた' },
      ...CLASSMATE_NAMES.slice(0, 5).map((name, i) => ({
        occupantId: `stu-class-${i}`,
        status: 'ok' as const,
        name,
      })),
      ...Array.from({ length: 6 }, (_, i) => ({
        occupantId: `open-slot-${i}`,
        status: 'open' as const,
      })),
    ];

    // Fisher-Yates shuffle
    for (let i = occupants.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [occupants[i], occupants[j]] = [occupants[j], occupants[i]];
    }

    const nextSeats: PreviewSeat[] = SEAT_COORDS.map((coord, index) => ({
      coord,
      ...occupants[index],
    }));

    const mySeat = nextSeats.find((s) => s.status === 'mine');
    setSeats(nextSeats);
    setCommentary(
      `座席をシャッフルしました！あなたは${mySeat?.coord ?? '2-2'}に移動。白い席をタップして希望を出してみよう。`,
    );
  };

  return (
    <div className="surface-card rounded-3xl p-4 sm:p-6 h-full flex flex-col justify-between gap-4">
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="text-[11px] font-bold text-[#006B56]">
            タップして体験
          </div>
          <h2 className="font-display text-[15px] sm:text-base font-bold text-[#10243E] whitespace-nowrap">
            2年3組 ライブ座席表
          </h2>
        </div>

        <button
          type="button"
          onClick={handleShuffle}
          className="pressable min-h-[40px] px-3 rounded-xl bg-[#E9F3FA] hover:bg-[#D6F0FF] text-xs font-bold text-[#10243E] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
        >
          <Shuffle className="w-3.5 h-3.5 text-[#10243E]" aria-hidden="true" />
          <span>シャッフル</span>
        </button>
      </div>

      {/* Unboxed Live Counter Metadata */}
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-bold tabular-nums">
        <span className="text-[#006B56]">確定 {counts.confirmed}席</span>
        <span className="text-[#576E85]" aria-hidden="true">·</span>
        <span className="text-[#4A627A]">選択可 {counts.open}席</span>
        <span className="text-[#576E85]" aria-hidden="true">·</span>
        <span className={counts.battle > 0 ? 'text-[#9A3D00]' : 'text-[#576E85]'}>
          争奪戦 {counts.battle}席
        </span>
      </div>

      {/* Interactive Classroom Well (Harmonized with SEAT LIVE Sky · Berry · Gold) */}
      <div className="rounded-3xl bg-white p-1.5 border-2 border-[#CBE1F6] shadow-[0_6px_18px_rgba(0,112,201,0.06)]">
        <div className="seat-board-dots rounded-[18px] p-3 sm:p-4 space-y-3 border border-[#DEECF9]">
          <div className="w-2/3 max-w-[200px] mx-auto rounded-xl bg-[#0070C9] text-white overflow-hidden shadow-[0_2px_0_#00559E]">
            <div className="text-xs font-bold tracking-[0.28em] text-center py-1.5">
              黒 板
            </div>
            <div className="h-[3px] w-full bg-[#7CD4FD]" aria-hidden="true" />
          </div>

          <div
            className="grid grid-cols-4 gap-2"
            role="group"
            aria-label="体験用ライブ座席表（12席）"
          >
            {seats.map((seat) => {
              const isMine = seat.status === 'mine';
              const isBattle = seat.status === 'battle';
              const isOk = seat.status === 'ok';

              const tileStyle = isMine
                ? 'bg-[#D1204E] text-white border-[1.5px] border-[#A8173D] shadow-[0_2px_0_#911233]'
                : isBattle
                  ? 'bg-[#FFE875] text-[#9A3D00] border-[1.5px] border-[#F0B90B] shadow-[0_2px_0_#DDA400] hover:bg-[#FFE052]'
                  : isOk
                    ? 'bg-[#DEF0FF] text-[#10243E] border-[1.5px] border-[#92C8F8] shadow-[0_2px_0_#92C8F8] hover:bg-[#CEE7FC]'
                    : 'bg-white text-[#284766] border-[1.5px] border-[#CCE0F5] shadow-[0_2px_0_#CCE0F5] hover:bg-[#F7FBFF] hover:border-[#6EB5F2]';

              const ariaState = isMine
                ? 'あなたの確定席'
                : isBattle
                  ? `${seat.rivalName}さんと2名争奪戦中、タップで決着`
                  : isOk
                    ? `${seat.name}さんで確定済み`
                    : '選択可、タップで希望を出す';

              return (
                <motion.button
                  key={seat.coord}
                  type="button"
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
                  onClick={() => handleSeatTap(seat)}
                  aria-label={`席${seat.coord}：${ariaState}`}
                  className={`seat-tile-press min-h-[60px] sm:min-h-[66px] rounded-xl px-1 py-2 flex flex-col items-center justify-center text-center cursor-pointer ${tileStyle}`}
                >
                  <motion.div
                    key={`${seat.occupantId}-${seat.status}-${shuffleCount}`}
                    initial={
                      prefersReducedMotion
                        ? false
                        : { opacity: 0.55, transform: 'scale(0.94) translateY(3px)' }
                    }
                    animate={{ opacity: 1, transform: 'scale(1) translateY(0px)' }}
                    transition={
                      prefersReducedMotion
                        ? { duration: 0 }
                        : isMine || isBattle
                          ? { type: 'spring', duration: 0.42, bounce: 0.22 }
                          : { duration: 0.2, ease: [0.23, 1, 0.32, 1] }
                    }
                    className="flex flex-col items-center justify-center w-full"
                  >
                    <span
                      className={`font-mono tabular-nums ${
                        seat.status === 'open'
                          ? 'text-xs font-extrabold text-[#284766]'
                          : isMine
                            ? 'text-[11px] text-white/85'
                            : isOk
                              ? 'text-[11px] font-bold text-[#0068BD]/80'
                              : 'text-[11px] font-bold text-[#9A3D00]/80'
                      }`}
                    >
                      {seat.coord}
                    </span>

                    {seat.status !== 'open' && (
                      <span className="mt-0.5 text-[11px] font-bold inline-flex items-center justify-center gap-0.5 whitespace-nowrap">
                        {isMine && (
                          <>
                            <Check className="w-3 h-3 text-[#FFD000] shrink-0" aria-hidden="true" />
                            <span>あなた</span>
                          </>
                        )}
                        {isBattle && (
                          <>
                            <Swords className="w-3 h-3 shrink-0" aria-hidden="true" />
                            <span>争奪戦</span>
                          </>
                        )}
                        {isOk && <span>{seat.name}</span>}
                      </span>
                    )}
                  </motion.div>
                </motion.button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Live Commentary / Active Battle Action Panel */}
      <div aria-live="polite" className="space-y-2.5">
        <AnimatePresence mode="wait" initial={false}>
          {activeBattleSeat ? (
            <motion.div
              key={`battle-${activeBattleSeat.coord}`}
              initial={
                prefersReducedMotion
                  ? { opacity: 0 }
                  : { opacity: 0, transform: 'scale(0.97) translateY(4px)' }
              }
              animate={{ opacity: 1, transform: 'scale(1) translateY(0px)' }}
              exit={
                prefersReducedMotion
                  ? { opacity: 0 }
                  : { opacity: 0, transform: 'scale(0.98)' }
              }
              transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
              className="rounded-2xl bg-[#FFF4BF] p-3.5 space-y-2.5"
            >
              <div className="flex items-start gap-2 text-xs font-bold text-[#9A3D00] leading-relaxed">
                <Swords className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  {activeBattleSeat.coord}で{activeBattleSeat.rivalName}さんと争奪戦！
                  （おすすめ種目：{suggestedGame.label}）
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => resolveActiveBattle(activeBattleSeat.coord)}
                  className="toy-btn-orange min-h-[44px] px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>ミニ決着を見る</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenPractice(suggestedGame.type)}
                  className="pressable min-h-[44px] px-3 rounded-xl bg-white hover:bg-[#FFE985] text-[#10243E] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shadow-[0_2px_6px_rgba(16,36,62,0.06)]"
                >
                  <Gamepad2 className="w-3.5 h-3.5 text-[#10243E] shrink-0" aria-hidden="true" />
                  <span>本番ゲームで勝負</span>
                </button>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="commentary"
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, transform: 'translateY(3px)' }}
              animate={{ opacity: 1, transform: 'translateY(0px)' }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
              className="rounded-2xl bg-[#F3F8FC] px-3.5 py-3 text-xs text-[#10243E] font-medium leading-relaxed"
            >
              {commentary}
            </motion.div>
          )}
        </AnimatePresence>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#576E85] px-0.5">
          <span>第1希望 → 争奪戦 → 第2希望 → 確定</span>
          <span className="font-mono text-[#007D63] font-bold whitespace-nowrap">重複割り当て 0件保証</span>
        </div>
      </div>
    </div>
  );
}
