import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Check, Copy, X, Users, ArrowRight } from 'lucide-react';
import { EVENT_STATUS_LABELS, EventStatus, RegistrationMode } from '../../engine/types';

interface Props {
  title: string;
  className: string;
  joinCode: string;
  joinUrl: string;
  status: EventStatus;
  registrationMode?: RegistrationMode;
  availableSeatCount?: number;
  joinedCount: number;
  presentCount: number;
  onClose: () => void;
  primaryActionLabel?: string;
  onPrimaryAction?: () => void;
  primaryActionDisabled?: boolean;
}

export function QrSpotlightModal({
  title,
  className,
  joinCode,
  joinUrl,
  status,
  registrationMode = RegistrationMode.PRE_REGISTERED,
  availableSeatCount = 0,
  joinedCount,
  presentCount,
  onClose,
  primaryActionLabel,
  onPrimaryAction,
  primaryActionDisabled,
}: Props) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const isSelfEntryCheckIn =
    registrationMode === RegistrationMode.SELF_ENTRY &&
    (status === EventStatus.SETUP || status === EventStatus.CHECK_IN);
  const progressDenominator = isSelfEntryCheckIn ? availableSeatCount : presentCount;
  const joinPercent =
    progressDenominator > 0
      ? Math.min(100, Math.round((joinedCount / progressDenominator) * 100))
      : 0;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard restriction
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] bg-[#0F241D]/95 backdrop-blur-xs flex flex-col p-4 sm:p-6 lg:p-8 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="生徒参加用 大型QRコード表示"
      data-testid="qr-spotlight-modal"
    >
      {/* Top Bar */}
      <div className="max-w-6xl w-full mx-auto flex items-center justify-between gap-4 text-white pb-4 border-b border-white/15">
        <div className="min-w-0">
          <div className="text-xs sm:text-sm text-white/75">
            {className} · {EVENT_STATUS_LABELS[status]}
          </div>
          <h2 className="text-lg sm:text-2xl font-extrabold tracking-tight truncate">
            {title} — 生徒参加用QRコード
          </h2>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          <X className="w-4 h-4" />
          閉じる
        </button>
      </div>

      {/* Main Centered Stage */}
      <div className="flex-1 flex items-center justify-center py-6">
        <div className="max-w-5xl w-full bg-white rounded-3xl p-6 sm:p-10 shadow-2xl grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          {/* Left: Giant Crisp QR Code */}
          <div className="lg:col-span-6 flex flex-col items-center justify-center">
            <div className="p-6 sm:p-8 bg-white border-2 border-slate-200 rounded-3xl shadow-xs">
              <QRCodeSVG
                value={joinUrl}
                size={320}
                level="M"
                className="w-[240px] h-[240px] sm:w-[300px] sm:h-[300px] lg:w-[330px] lg:h-[330px]"
              />
            </div>
            <p className="mt-3 text-xs sm:text-sm text-slate-500 text-center">
              スマートフォンの標準カメラで読み取ってください
            </p>
          </div>

          {/* Right: Giant Join Code + Live Check-in Progress + Steps */}
          <div className="lg:col-span-6 flex flex-col justify-between space-y-6">
            <div className="space-y-2 text-center lg:text-left">
              <div className="text-sm font-bold text-[#143B2E]">
                コード入力で参加する場合
              </div>
              <div
                className="inline-block w-full bg-[#F6F8F7] border-2 border-[#143B2E]/20 rounded-2xl py-4 px-5 text-center"
                data-testid="qr-spotlight-code"
              >
                <div className="text-xs font-semibold text-slate-500 mb-1">6桁の参加コード</div>
                <div className="text-4xl sm:text-6xl font-extrabold font-mono tracking-[0.22em] text-slate-900 tabular-nums pl-[0.22em]">
                  {joinCode}
                </div>
              </div>
            </div>

            {/* Live Attendance Progress */}
            <div className="bg-[#EDF5F1] border border-[#143B2E]/20 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-sm font-bold text-[#143B2E]">
                  <Users className="w-4 h-4" />
                  {isSelfEntryCheckIn ? '登録済み人数' : '参加状況'}
                </span>
                <span className="font-mono tabular-nums text-2xl sm:text-3xl font-extrabold text-[#143B2E]">
                  {joinedCount}
                  <span className="text-base font-semibold text-slate-600">
                    {isSelfEntryCheckIn
                      ? ` 名（最大 ${availableSeatCount}席）`
                      : ` / ${presentCount} 名（${joinPercent}%）`}
                  </span>
                </span>
              </div>
              <div className="h-3.5 w-full bg-white rounded-full overflow-hidden border border-[#143B2E]/15">
                <div
                  className="h-full bg-[#143B2E] transition-all duration-300 rounded-full"
                  style={{ width: `${joinPercent}%` }}
                />
              </div>
            </div>

            {/* Concise 3-step student instructions */}
            <ol className="space-y-2 text-sm text-slate-700">
              <li className="flex items-start gap-2.5">
                <span className="font-mono font-bold text-[#143B2E] shrink-0">1.</span>
                <span>カメラでQRコードを読み取る（または参加コードを入力）</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="font-mono font-bold text-[#143B2E] shrink-0">2.</span>
                <span>
                  {registrationMode === RegistrationMode.SELF_ENTRY
                    ? '自分の出席番号と氏名を入力して参加'
                    : '一覧から自分の出席番号・氏名を選択して参加'}
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="font-mono font-bold text-[#143B2E] shrink-0">3.</span>
                <span>画面を閉じずに先生の合図をお待ちください</span>
              </li>
            </ol>

            {/* Utility + Primary Action */}
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={handleCopy}
                className="min-h-[46px] px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-800 hover:bg-slate-50 inline-flex items-center gap-2 whitespace-nowrap"
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4 text-[#143B2E]" />
                    URLをコピーしました
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    参加URLをコピー
                  </>
                )}
              </button>

              {primaryActionLabel && onPrimaryAction && (
                <button
                  type="button"
                  disabled={primaryActionDisabled}
                  onClick={onPrimaryAction}
                  className="flex-1 min-h-[46px] px-5 py-2.5 rounded-xl bg-[#143B2E] text-white text-sm font-bold hover:bg-[#1B4F3E] disabled:opacity-40 inline-flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <span>{primaryActionLabel}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
