import { getServerSupabase, GUEST_SNAP_BUCKET } from "@/lib/supabase";
import { isR2Configured, r2SignedGetUrl } from "@/lib/r2";

export const runtime = "nodejs";

/**
 * 게스트스냅 ID를 기존대로 검증하고 비공개 R2 파일의 임시 URL로 연결한다.
 * 원본의 전송은 R2가 처리하며, 버킷 및 자격증명은 공개하지 않는다.
 */
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return new Response("Bad Request", { status: 400 });

  const supabase = getServerSupabase();
  if (!supabase) return new Response("Not configured", { status: 503 });

  const { data: row } = await supabase
    .from("guestsnap")
    .select("file_path, media_type")
    .eq("id", id)
    .maybeSingle();

  if (!row) return new Response("Not found", { status: 404 });

  const fallbackType =
    row.media_type === "video" ? "video/mp4" : "image/jpeg";

  if (isR2Configured()) {
    try {
      const signedUrl = await r2SignedGetUrl(row.file_path, 15 * 60);
      return new Response(null, {
        status: 307,
        headers: {
          Location: signedUrl,
          "Cache-Control": "private, no-store",
          "Referrer-Policy": "no-referrer",
        },
      });
    } catch {
      return new Response("Media unavailable", { status: 502 });
    }
  }

  // R2 미설정 시 Supabase Storage 폴백
  const { data: blob } = await supabase.storage
    .from(GUEST_SNAP_BUCKET)
    .download(row.file_path);
  if (!blob) return new Response("Not found", { status: 404 });
  return new Response(blob.stream(), {
    headers: {
      "Content-Type": blob.type || fallbackType,
      "Cache-Control": "private, max-age=3600",
    },
  });
}
