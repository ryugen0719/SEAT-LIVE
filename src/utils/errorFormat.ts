/**
 * Translates raw Firebase / Firestore / internal errors into calm, actionable Japanese messages
 * so students and teachers never see raw JSON dumps or cryptic permission stack traces
 * during a live 40-student classroom run.
 */
export function formatUserErrorMessage(error: unknown, fallback = '操作に失敗しました。もう一度お試しください。'): string {
  if (!error) return fallback;

  let rawMessage = '';
  let code = '';

  if (error instanceof Error) {
    rawMessage = error.message ?? '';
    const maybeCode = (error as { code?: unknown }).code;
    if (typeof maybeCode === 'string') {
      code = maybeCode;
    }
  } else if (typeof error === 'string') {
    rawMessage = error;
  } else if (typeof error === 'object' && error !== null && 'message' in error) {
    rawMessage = String((error as { message?: unknown }).message ?? '');
  }

  // Unwrap JSON-encoded FirestoreErrorInfo produced by handleFirestoreError()
  const trimmed = rawMessage.trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as { error?: unknown; operationType?: unknown };
      if (typeof parsed.error === 'string' && parsed.error.trim().length > 0) {
        rawMessage = parsed.error.trim();
      }
    } catch {
      // Keep original message if not valid JSON
    }
  }

  const lower = `${code} ${rawMessage}`.toLowerCase();

  if (
    lower.includes('permission-denied') ||
    lower.includes('missing or insufficient permissions') ||
    lower.includes('permission_denied')
  ) {
    return '受付状況が切り替わったか、操作権限がありません。画面の表示を確認してからもう一度お試しください。';
  }

  if (
    lower.includes('unavailable') ||
    lower.includes('network-request-failed') ||
    lower.includes('failed to get document because the client is offline') ||
    lower.includes('offline')
  ) {
    return '通信が一時的に不安定です。電波状況を確認し、少し待ってからもう一度お試しください。';
  }

  if (
    lower.includes('aborted') ||
    lower.includes('failed-precondition') ||
    lower.includes('contention')
  ) {
    return '同時にアクセスが集中しました。1〜2秒ほど待ってからもう一度お試しください。';
  }

  if (lower.includes('already-exists')) {
    return 'すでに同じ番号または回答が登録されています。画面を確認してください。';
  }

  if (lower.includes('deadline-exceeded') || lower.includes('timeout')) {
    return '通信がタイムアウトしました。もう一度お試しください。';
  }

  if (lower.includes('resource-exhausted') || lower.includes('quota')) {
    return 'アクセス上限に達しました。少し時間をおいてから再度お試しください。';
  }

  if (lower.includes('unauthenticated') || lower.includes('auth/')) {
    return '接続セッションが切れています。ページを再読み込みしてからもう一度お試しください。';
  }

  // If the message is already a clean Japanese sentence (no raw JSON / stack trace), display it directly
  if (
    rawMessage.length > 0 &&
    rawMessage.length <= 160 &&
    !rawMessage.startsWith('{') &&
    !/[a-z_]+\/[a-z-]+/i.test(rawMessage) &&
    /[\u3040-\u30ff\u4e00-\u9faf]/.test(rawMessage)
  ) {
    return rawMessage;
  }

  return fallback;
}
