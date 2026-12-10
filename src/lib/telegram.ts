/**
 * 텔레그램 알림 — 게스트스냅 업로드 등 이벤트를 신랑·신부에게 푸시.
 * TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID 가 없으면 조용히 아무것도 안 한다.
 * 알림 실패가 본 요청(업로드)을 실패시키지 않도록 모든 오류를 삼킨다.
 */
export async function notifyTelegram(text: string): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 3000);
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text }),
      signal: ctrl.signal,
    });
    clearTimeout(t);
  } catch {
    /* 알림은 best-effort */
  }
}
