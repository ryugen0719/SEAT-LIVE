import { useState } from 'react';
import { ChevronDown } from 'lucide-react';

const FLOW_STEPS = [
  {
    num: '01',
    title: 'クラス名簿と出欠を設定',
    desc: '教員が教室の縦横レイアウト・使用不可席・当日の出席者を確認し、受付を開始します。開始後は出欠情報が固定されます。',
  },
  {
    num: '02',
    title: '大型QRをプロジェクター投影',
    desc: '教室前方のスクリーンに大型QRコードと6桁の参加コードを投影。生徒はアカウント登録不要で自分の端末から参加します。',
  },
  {
    num: '03',
    title: '希望席の提出とミニゲーム争奪戦',
    desc: '単独希望は即確定し、重複した席だけを5種のミニゲームで決定。進行状況はプロジェクター画面で全員と共有できます。',
  },
  {
    num: '04',
    title: '整合性チェック後に座席表を確定',
    desc: '全員への1席割り当て・重複なし・欠席者除外を自動検証して確定。完成した座席表をそのまま大きく投影・CSV保存できます。',
  },
];

const SAFETY_POINTS = [
  {
    title: '教育・学級運営専用',
    desc: '中学校・高等学校・大学・研修などの座席編成を目的とした実用ツールです。一般向けのオンラインゲームや娯楽サイトとは異なり、教員の進行管理下でのみ動作します。',
  },
  {
    title: '生徒アカウント・SNSなし',
    desc: '生徒のメールアドレス登録やパスワード設定は不要です。広告配信・アプリ内課金・チャット機能・外部SNSへの投稿機能は一切含まれていません。',
  },
  {
    title: 'プライバシーと欠席者保護',
    desc: '欠席者の氏名・欠席状況は生徒端末から読み取れないようデータベースのアクセス制御ルールで保護されており、プロジェクター表示にも露出しません。',
  },
  {
    title: '標準ブラウザ・HTTPS通信',
    desc: 'iOS・Android・Chromebook・Windows・macOSの標準ブラウザで動作します。通信はすべてHTTPSで暗号化され、端末へのアプリ導入は不要です。',
  },
];

const FAQ_ITEMS = [
  {
    q: 'どのような目的・区分のWebサイトですか？（学校・企業ネットワーク管理者様向け）',
    a: 'SEAT LIVEは、中学校・高等学校・大学・研修などのホームルームや学級運営において、教員の管理のもとで席替え（座席編成）を行うための教育支援Webツールです。エンタメ系ゲームサイトやSNSではなく、学級事務・ICT授業支援を目的としています。',
  },
  {
    q: '生徒の個人情報登録・広告表示・外部SNS連携はありますか？',
    a: '生徒側のアカウント登録やメールアドレス入力は一切不要です。広告配信、課金機能、不特定多数とのチャット、外部SNS共有機能も搭載していません。',
  },
  {
    q: 'プロジェクターで教室に映しても、欠席者や提出途中の希望が見えませんか？',
    a: 'はい。プロジェクター表示モードでは、欠席者の氏名を表示せず、希望受付中の未公開データも非表示にできる設計です。教室全体に見せてよい進行状況・大型QRコード・確定結果のみを分かりやすく投影します。',
  },
  {
    q: '学校のChromebook・iPad・生徒のスマートフォンからそのまま使えますか？',
    a: '専用アプリのインストールは不要で、標準のWebブラウザ（HTTPS通信）のみで動作します。途中で画面を閉じたり再読み込みしたりしても、自動で元の参加状態に復帰できます。',
  },
];

export function EducationalSiteInfo() {
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  return (
    <div className="space-y-16 sm:space-y-20">
      {/* Classroom Workflow Section */}
      <section id="about" className="space-y-7">
        <div className="max-w-2xl space-y-2">
          <div className="text-xs font-bold text-[#007D63] tracking-wide">
            プロジェクター投影 × 生徒端末参加の進行フロー
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-[#10243E] tracking-tight leading-snug">
            <span className="inline-block">教卓の画面をそのまま投影して、</span>
            <span className="inline-block">クラス全員で迷わず進められます。</span>
          </h2>
          <p className="text-sm text-[#4A627A] leading-[1.75]">
            SEAT LIVEは、ホームルームや特別活動の限られた時間内で安全かつ公平に席替えを完了させるための学校・学級運営向けWebアプリケーションです。
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
          {FLOW_STEPS.map((step) => (
            <div
              key={step.num}
              className="surface-card rounded-3xl p-5 sm:p-6 space-y-3"
            >
              <div className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-[#10243E] font-mono text-xs font-bold text-white tabular-nums">
                {step.num}
              </div>
              <h3 className="font-display text-sm sm:text-[15px] font-bold text-[#10243E] leading-snug">
                {step.title}
              </h3>
              <p className="text-xs text-[#4A627A] leading-[1.7]">{step.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* School & Corporate Filtering / Safety Disclosure Section */}
      <section
        id="safety"
        aria-labelledby="safety-heading"
        className="surface-card rounded-3xl p-5 sm:p-8 space-y-6"
      >
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
          <div className="space-y-1.5 max-w-2xl">
            <div className="text-xs font-bold text-[#007D63]">
              学校・教育機関・情報管理ご担当者様へ
            </div>
            <h2
              id="safety-heading"
              className="font-display text-lg sm:text-2xl font-bold text-[#10243E] tracking-tight leading-snug"
            >
              <span className="inline-block">教育現場で安心して利用できる</span>
              <span className="inline-block">設計と安全性について</span>
            </h2>
          </div>
          <div className="text-xs text-[#576E85] whitespace-nowrap">
            用途区分：教育・学級運営支援ツール · 広告・課金なし
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {SAFETY_POINTS.map((point) => (
            <div key={point.title} className="space-y-2 border-t-2 border-[#007D63]/20 pt-3.5">
              <h3 className="font-display text-sm font-bold text-[#10243E] leading-snug">
                {point.title}
              </h3>
              <p className="text-xs text-[#4A627A] leading-[1.7]">{point.desc}</p>
            </div>
          ))}
        </div>

        {/* Concise Operational Spec Summary for IT/Filter Reviewers */}
        <div className="rounded-2xl bg-[#F3F8FC] p-5 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs text-[#4A627A] leading-relaxed">
          <div>
            <span className="font-bold text-[#10243E]">想定対象：</span>
            中学校・高校・高専・大学・研修クラス（1クラス30〜40名規模）
          </div>
          <div>
            <span className="font-bold text-[#10243E]">教員ログイン：</span>
            Googleアカウント認証（クラス管理・進行操作用）
          </div>
          <div>
            <span className="font-bold text-[#10243E]">データ管理：</span>
            教員のクラス単位で分離管理・終了後は読み取り専用ロック
          </div>
        </div>
      </section>

      {/* FAQ Section */}
      <section id="faq" className="space-y-6">
        <div className="space-y-1">
          <div className="text-xs font-bold text-[#007D63]">よくある質問</div>
          <h2 className="font-display text-xl font-bold text-[#10243E] tracking-tight leading-snug">
            <span className="inline-block">導入・教室投影・</span>
            <span className="inline-block">ネットワーク環境について</span>
          </h2>
        </div>

        <div className="space-y-3">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openFaqIdx === idx;
            const panelId = `faq-panel-${idx}`;
            return (
              <div key={item.q} className="surface-card rounded-2xl overflow-hidden">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                  className="w-full min-h-[52px] text-left px-5 sm:px-6 py-4 flex items-center justify-between gap-4 hover:bg-[#F3F8FC]/70 transition-colors cursor-pointer"
                >
                  <span className="text-sm font-bold text-[#10243E] leading-snug">{item.q}</span>
                  <ChevronDown
                    aria-hidden="true"
                    className={`w-4 h-4 text-[#10243E] shrink-0 transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                <div
                  id={panelId}
                  className="accordion-panel"
                  data-open={isOpen ? 'true' : 'false'}
                >
                  <div>
                    <div className="px-5 sm:px-6 pb-5 text-sm text-[#4A627A] leading-[1.75]">
                      {item.a}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
