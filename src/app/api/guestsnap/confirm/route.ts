import { NextResponse, after } from "next/server";
import { getServerSupabase } from "@/lib/supabase";
import { r2GetBuffer } from "@/lib/r2";
import { notifyTelegramMedia } from "@/lib/telegram";

export const runtime = "nodejs";
// 응답 후(after) 텔레그램으로 원본을 보내는 동안 함수가 살아 있어야 한다
export const maxDuration = 60;

/**
 * R2 직접 업로드 완료 후 메타데이터를 Supabase `guestsnap` 테이블에 기록.
 */
export async function POST(req: Request) {
  const supabase = getServerSupabase();
  if (!supabase) {
    return NextResponse.json(
      { error: "서버에 Supabase가 설정되지 않았습니다." },
      { status: 503 }
    );
  }

  let body: {
    key?: string;
    media_type?: string;
    size?: number;
    uploader_name?: string;
    album_id?: string;
  } | null = null;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "잘못된 요청입니다." }, { status: 400 });
  }

  const key = body?.key?.trim();
  if (!key) {
    return NextResponse.json({ error: "key가 없습니다." }, { status: 400 });
  }

  const mediaType = body?.media_type === "video" ? "video" : "image";
  const { data: row, error } = await supabase
    .from("guestsnap")
    .insert({
      file_path: key,
      media_type: mediaType,
      size: typeof body?.size === "number" ? body.size : null,
      uploader_name: (body?.uploader_name || "").trim() || null,
      album_id: body?.album_id || null,
    })
    .select("id")
    .single();

  if (error) {
    return NextResponse.json({ error: "기록에 실패했습니다." }, { status: 500 });
  }

  // 하객 응답을 지연시키지 않도록 텔레그램 전송은 응답 이후에 처리
  const who = (body?.uploader_name || "").trim() || "이름 없는 하객";
  const origin = new URL(req.url).origin;
  after(async () => {
    const buffer = await r2GetBuffer(key).catch(() => null);
    await notifyTelegramMedia({
      buffer,
      mediaType,
      filename: key.split("/").pop(),
      caption: `${mediaType === "video" ? "🎬" : "📸"} ${who} 님이 게스트스냅에 ${mediaType === "video" ? "영상" : "사진"}을 올렸어요`,
      fallbackUrl: row?.id ? `${origin}/api/guestsnap/file?id=${row.id}` : undefined,
    });
  });
  return NextResponse.json({ ok: true });
}
