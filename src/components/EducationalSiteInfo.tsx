import { useState } from 'react';
import { ChevronDown, ShieldCheck, Monitor, Lock, GraduationCap } from 'lucide-react';

const FLOW_STEPS = [
  {
    num: '01',
    title: 'クラス名簿と出欠を設定',
    desc: '教員が教室の縦横レイアウト・使用不可席・当日の出席者を確認し、受付を開始します。開始後は出欠情報が固定されます。',
  },
  {
    num: '02',
    title: '大型QRコードをプロジェクター投影',
    desc: '教室前方のスクリーンに大型QRコードと6桁の参加コードを投影。生徒はアカウント登録不要で自分の端末から参加します。',
  },
  {
    num: '03',
    title: '希望席の提出と公正な抽選',
    desc: '単独希望は即確定し、重複した席だけを独立したじゃんけんトーナメントで決定。進行状況はプロジェクター画面で全員と共有できます。',
  },
  {
    num: '04',
    title: '整合性チェック後に座席表を確定',
    desc: '全員への1席割り当て・重複なし・欠席者除外を自動検証して確定。完成した座席表をそのまま大きく投影・CSV保存できます。',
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
    <div className="space-y-16">
      {/* Classroom Workflow Section */}
      <section id="about" className="pt-10 border-t border-slate-200 space-y-8">
        <div className="max-w-2xl space-y-2">
          <div className="text-xs font-semibold text-[#143B2E] tracking-wide">
            プロジェクター投影 × 生徒端末参加の進行フロー
          </div>
          <h2 className="text-2xl font-extrabold text-slate-900 tracking-tight [text-wrap:balance]">
            教卓の画面をそのまま投影して、クラス全員で迷わず進められます。
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            SEAT LIVEは、ホームルームや特別活動の限られた時間内で安全かつ公平に席替えを完了させるための学校・学級運営向けWebアプリケーションです。
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {FLOW_STEPS.map((step) => (
            <div
              key={step.num}
              className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2.5"
            >
              <div className="font-mono text-xs font-bold text-[#143B2E] tabular-nums">
                STEP {step.num}
              </div>
              <h3 className="text-sm font-bold text-slate-900 leading-snug">{step.title}</h3>
              <p className="text-xs text-slate-600 leading-relaxed">{step.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* School & Corporate Filtering / Safety Disclosure Section */}
      <section
        id="safety"
        aria-labelledby="safety-heading"
        className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6"
      >
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-slate-100">
          <div className="space-y-1.5 max-w-2xl">
            <div className="text-xs font-semibold text-[#143B2E]">
              学校・教育機関・情報管理ご担当者様へ
            </div>
            <h2
              id="safety-heading"
              className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight"
            >
              教育現場で安心して利用できる設計と安全性について
            </h2>
          </div>
          <div className="text-xs text-slate-500 whitespace-nowrap">
            用途区分：教育・学級運営支援ツール · 広告・課金なし
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-sm font-bold text-slate-900">
              <GraduationCap className="w-4 h-4 text-[#143B2E] shrink-0" />
              教育・学級運営専用
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              中学校・高等学校・大学・研修などの座席編成を目的とした実用ツールです。一般向けのオンラインゲームや娯楽サイトとは異なり、教員の進行管理下でのみ動作します。
            </p>
          </div>

          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-sm font-bold text-slate-900">
              <Lock className="w-4 h-4 text-[#143B2E] shrink-0" />
              生徒アカウント・SNSなし
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              生徒のメールアドレス登録やパスワード設定は不要です。広告配信・アプリ内課金・チャット機能・外部SNSへの投稿機能は一切含まれていません。
            </p>
          </div>

          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-sm font-bold text-slate-900">
              <ShieldCheck className="w-4 h-4 text-[#143B2E] shrink-0" />
              プライバシーと欠席者保護
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              欠席者の氏名・欠席状況は生徒端末から読み取れないようデータベースのアクセス制御ルールで保護されており、プロジェクター表示にも露出しません。
            </p>
          </div>

          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-sm font-bold text-slate-900">
              <Monitor className="w-4 h-4 text-[#143B2E] shrink-0" />
              標準ブラウザ・HTTPS通信
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              iOS・Android・Chromebook・Windows・macOSの標準ブラウザで動作します。通信はすべてHTTPSで暗号化され、端末へのアプリ導入は不要です。
            </p>
          </div>
        </div>

        {/* Concise Operational Spec Summary for IT/Filter Reviewers */}
        <div className="pt-5 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs text-slate-600">
          <div>
            <span className="font-semibold text-slate-900">想定対象：</span>
            中学校・高校・高専・大学・研修クラス（1クラス30〜40名規模）
          </div>
          <div>
            <span className="font-semibold text-slate-900">教員ログイン：</span>
            Googleアカウント認証（クラス管理・進行操作用）
          </div>
          <div>
            <span className="font-semibold text-slate-900">データ管理：</span>
            教員のクラス単位で分離管理・終了後は読み取り専用ロック
          </div>
        </div>
      </section>

      {/* FAQ Section */}
      <section id="faq" className="space-y-6">
        <div className="space-y-1">
          <div className="text-xs font-semibold text-[#143B2E]">よくある質問</div>
          <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">
            導入・教室投影・ネットワーク環境について
          </h2>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-200 overflow-hidden">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openFaqIdx === idx;
            return (
              <div key={item.q}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                  className="w-full text-left px-5 py-4 flex items-center justify-between gap-4 hover:bg-slate-50 transition-colors"
                >
                  <span className="text-sm font-bold text-slate-900">{item.q}</span>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-500 shrink-0 transition-transform duration-200 ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="px-5 pb-4 text-sm text-slate-600 leading-relaxed">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
