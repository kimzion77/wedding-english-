/**
 * 텔레그램 알림 — 게스트스냅 업로드 등 이벤트를 신랑·신부에게 푸시.
 * TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID 가 없으면 조용히 아무것도 안 한다.
 * 알림 실패가 본 요청(업로드)을 실패시키지 않도록 모든 오류를 삼킨다.
 */
function creds() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  return token && chatId ? { token, chatId } : null;
}

export async function notifyTelegram(text: string): Promise<void> {
  const c = creds();
  if (!c) return;
  try {
    await fetch(`https://api.telegram.org/bot${c.token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: c.chatId, text }),
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    /* 알림은 best-effort */
  }
}

// 텔레그램 봇 API 업로드 한도: sendPhoto 10MB, sendVideo/sendDocument 50MB
const PHOTO_MAX = 10 * 1024 * 1024;
const FILE_MAX = 50 * 1024 * 1024;

/**
 * 업로드된 사진·영상 파일 자체를 텔레그램으로 전송.
 * 사진 ≤10MB → sendPhoto, 그보다 크면 sendDocument(원본 화질),
 * 영상 ≤50MB → sendVideo, 한도 초과나 전송 실패 시 링크가 담긴 텍스트로 대체.
 */
export async function notifyTelegramMedia(opts: {
  buffer: Buffer | null;
  mediaType: "image" | "video";
  contentType?: string | null;
  filename?: string;
  caption: string;
  fallbackUrl?: string;
}): Promise<void> {
  const c = creds();
  if (!c) return;
  const { buffer, mediaType, caption, fallbackUrl } = opts;
  const fallbackText = fallbackUrl ? `${caption}\n${fallbackUrl}` : caption;

  if (!buffer || buffer.length > FILE_MAX) {
    await notifyTelegram(fallbackText);
    return;
  }

  const name = opts.filename || (mediaType === "video" ? "guestsnap.mp4" : "guestsnap.jpg");
  const ext = (name.split(".").pop() || "").toLowerCase();
  const byExt: Record<string, string> = {
    jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp",
    heic: "image/heic", heif: "image/heif", gif: "image/gif",
    mp4: "video/mp4", mov: "video/quicktime", m4v: "video/x-m4v", webm: "video/webm",
  };
  const type = opts.contentType || byExt[ext] || (mediaType === "video" ? "video/mp4" : "image/jpeg");

  // sendPhoto 는 JPG/PNG/WebP 만 받는다 — 아이폰 HEIC 등은 문서(원본)로 보낸다
  const photoOk = ["jpg", "jpeg", "png", "webp"].includes(ext);
  let method: string;
  let field: string;
  if (mediaType === "video") {
    method = "sendVideo";
    field = "video";
  } else if (photoOk && buffer.length <= PHOTO_MAX) {
    method = "sendPhoto";
    field = "photo";
  } else {
    method = "sendDocument";
    field = "document";
  }

  try {
    const form = new FormData();
    form.append("chat_id", c.chatId);
    form.append("caption", caption);
    if (method === "sendVideo") form.append("supports_streaming", "true");
    form.append(field, new Blob([new Uint8Array(buffer)], { type }), name);

    const r = await fetch(`https://api.telegram.org/bot${c.token}/${method}`, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(45000),
    });
    const j = (await r.json().catch(() => ({}))) as { ok?: boolean };
    if (!j.ok) await notifyTelegram(fallbackText);
  } catch {
    await notifyTelegram(fallbackText);
  }
}
