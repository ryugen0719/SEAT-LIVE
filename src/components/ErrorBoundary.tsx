import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    let display = error.message || '予期しないエラーが発生しました。';
    try {
      const parsed = JSON.parse(error.message);
      if (parsed && typeof parsed.error === 'string') {
        if (parsed.error.includes('Quota exceeded')) {
          display =
            'Firestore の無料枠の上限に達しました。上限は太平洋時間の翌日0時にリセットされます。';
        } else if (parsed.error.includes('Missing or insufficient permissions')) {
          display = `アクセス権限エラーが発生しました（操作: ${parsed.operationType ?? '不明'}）。ログイン状態や参加権限をご確認ください。`;
        } else {
          display = parsed.error;
        }
      }
    } catch {
      // keep raw message
    }
    return { hasError: true, message: display };
  }

  componentDidCatch(error: Error) {
    console.error('SEAT LIVE ErrorBoundary:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F6F8F7] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-slate-200 rounded-2xl p-8">
            <h1 className="text-xl font-bold text-slate-900">通信または処理エラーが発生しました</h1>
            <p className="mt-3 text-sm text-slate-600 leading-relaxed">{this.state.message}</p>
            <p className="mt-2 text-xs text-slate-500">
              確定済みの座席データは保護されています。再読み込みして状態を復元してください。
            </p>
            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-5 py-2.5 rounded-lg bg-[#143B2E] text-white text-sm font-medium hover:bg-[#1B4F3E] transition-colors"
              >
                画面を再読み込み
              </button>
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: '' })}
                className="px-4 py-2.5 rounded-lg border border-slate-300 text-slate-700 text-sm font-medium hover:bg-slate-50 transition-colors"
              >
                戻る
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
