import { useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Check, Copy, X, Users, ArrowRight, Link2 } from 'lucide-react';
import { EVENT_STATUS_LABELS, EventStatus, RegistrationMode } from '../../engine/types';
import { copyTextToClipboard } from '../../utils/clipboard';
import { playTapSound } from '../../utils/sound';
import { useModalDialog } from '../../hooks/useModalDialog';
import { MorphStateLabel } from '../MotionPrimitives';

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
  const dialogRef = useRef<HTMLDivElement>(null);

  useModalDialog({
    open: true,
    onClose,
    containerRef: dialogRef,
  });

  const isSelfEntryCheckIn =
    registrationMode === RegistrationMode.SELF_ENTRY &&
    (status === EventStatus.SETUP || status === EventStatus.CHECK_IN);
  const progressDenominator = isSelfEntryCheckIn ? availableSeatCount : presentCount;
  const joinPercent =
    progressDenominator > 0
      ? Math.min(100, Math.round((joinedCount / progressDenominator) * 100))
      : 0;

  const handleCopy = async () => {
    const ok = await copyTextToClipboard(joinUrl);
    if (ok) {
      playTapSound();
      setCopied(true);
      setTimeout(() => setCopied(false), 2400);
    }
  };

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      className="modal-backdrop-enter fixed inset-0 z-[60] bg-[#007D63]/95 backdrop-blur-xs flex flex-col pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] px-[max(1rem,env(safe-area-inset-left))] sm:p-6 lg:p-8 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-spotlight-title"
      data-testid="qr-spotlight-modal"
    >
      {/* Top Bar */}
      <div className="max-w-6xl w-full mx-auto flex items-center justify-between gap-4 text-white pb-4">
        <div className="min-w-0">
          <div className="text-xs sm:text-sm text-white/85">
            {className} · {EVENT_STATUS_LABELS[status]}
          </div>
          <h2 id="qr-spotlight-title" className="font-display text-lg sm:text-2xl font-bold tracking-tight truncate">
            {title} — 生徒参加用QRコード
          </h2>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="pressable inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl bg-white/15 hover:bg-white/25 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          <X className="w-4 h-4" />
          閉じる
        </button>
      </div>

      {/* Main Centered Stage */}
      <div className="flex-1 flex items-center justify-center py-4">
        <div className="modal-panel-enter max-w-5xl w-full bg-white rounded-3xl p-6 sm:p-10 shadow-2xl grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          {/* Left: Giant Crisp QR Code */}
          <div className="lg:col-span-6 flex flex-col items-center justify-center">
            <div className="p-6 sm:p-8 bg-[#FAFDFE] rounded-3xl">
              <div className="p-4 bg-white rounded-2xl">
                <QRCodeSVG
                  value={joinUrl}
                  size={320}
                  level="M"
                  className="w-[230px] h-[230px] sm:w-[290px] sm:h-[290px] lg:w-[320px] lg:h-[320px]"
                />
              </div>
            </div>
            <p className="mt-3 text-xs sm:text-sm text-[#576E85] text-center">
              スマートフォンの標準カメラで読み取ってください
            </p>
          </div>

          {/* Right: Giant Join Code + Live Check-in Progress + Steps */}
          <div className="lg:col-span-6 flex flex-col justify-between space-y-6">
            <div className="space-y-2 text-center lg:text-left">
              <div className="text-sm font-bold text-[#007D63]">
                コード入力で参加する場合
              </div>
              <div
                className="inline-block w-full bg-[#FAFDFE] rounded-2xl py-4 px-5 text-center"
                data-testid="qr-spotlight-code"
              >
                <div className="text-xs font-semibold text-[#576E85] mb-1">6桁の参加コード</div>
                <div className="text-4xl sm:text-6xl font-extrabold font-mono tracking-[0.22em] text-[#10243E] tabular-nums pl-[0.22em]">
                  {joinCode}
                </div>
              </div>
            </div>

            {/* Live Attendance Progress */}
            <div className="surface-notice rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-sm font-bold text-[#006B56]">
                  <Users className="w-4 h-4" />
                  {isSelfEntryCheckIn ? '登録済み人数' : '参加状況'}
                </span>
                <span className="font-mono tabular-nums text-2xl sm:text-3xl font-extrabold text-[#006B56]">
                  {joinedCount}
                  <span className="text-base font-semibold text-[#4A627A]">
                    {isSelfEntryCheckIn
                      ? ` 名（最大 ${availableSeatCount}席）`
                      : ` / ${presentCount} 名（${joinPercent}%）`}
                  </span>
                </span>
              </div>
              <div className="h-3.5 w-full bg-white rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#007D63] transition-[width] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] rounded-full"
                  style={{ width: `${joinPercent}%` }}
                />
              </div>
            </div>

            {/* Concise 3-step student instructions */}
            <ol className="space-y-2 text-sm text-[#4A627A]">
              <li className="flex items-start gap-2.5">
                <span className="font-mono font-bold text-[#007D63] shrink-0">1.</span>
                <span>カメラでQRコードを読み取る（または参加コードを入力）</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="font-mono font-bold text-[#007D63] shrink-0">2.</span>
                <span>
                  {registrationMode === RegistrationMode.SELF_ENTRY
                    ? '自分の出席番号と氏名を入力して参加'
                    : '一覧から自分の出席番号・氏名を選択して参加'}
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="font-mono font-bold text-[#007D63] shrink-0">3.</span>
                <span>画面を閉じずに先生の合図をお待ちください</span>
              </li>
            </ol>

            {/* Direct URL Preview + One-Tap LINE Copy + Primary Action */}
            <div className="space-y-3 pt-1">
              <div className="rounded-xl bg-[#E9F3FA] px-3 py-2 flex items-center gap-2">
                <Link2 className="w-4 h-4 text-[#10243E] shrink-0" aria-hidden="true" />
                <input
                  type="text"
                  readOnly
                  value={joinUrl}
                  aria-label="生徒参加用URL"
                  onFocus={(e) => e.currentTarget.select()}
                  className="w-full bg-transparent text-xs font-mono text-[#4A627A] focus:outline-none truncate"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleCopy}
                  aria-live="polite"
                  className={`pressable min-h-[46px] px-4 py-2.5 rounded-xl text-sm font-bold transition-colors inline-flex items-center justify-center whitespace-nowrap ${
                    copied
                      ? 'bg-[#D2FAEE] text-[#006B56]'
                      : 'bg-[#EAF7FF] text-[#10243E] hover:bg-[#D6F0FF]'
                  }`}
                >
                  <MorphStateLabel stateKey={copied ? 'copied' : 'copy'}>
                    {copied ? (
                      <>
                        <Check className="w-4 h-4 text-[#007D63]" aria-hidden="true" />
                        <span>コピー完了！LINEに貼れます</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4 text-[#10243E]" aria-hidden="true" />
                        <span>参加URLをコピー（LINE用）</span>
                      </>
                    )}
                  </MorphStateLabel>
                </button>

                {primaryActionLabel && onPrimaryAction && (
                  <button
                    type="button"
                    disabled={primaryActionDisabled}
                    onClick={onPrimaryAction}
                    className="pressable flex-1 min-h-[46px] px-5 py-2.5 rounded-xl bg-[#007D63] text-white text-sm font-bold hover:bg-[#006852] disabled:opacity-40 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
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
    </div>
  );
}
