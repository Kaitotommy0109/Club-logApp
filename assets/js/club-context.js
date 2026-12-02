import { db } from "./supabase.js";
import { requireUser } from "./auth.js";

// 団体ごとのページの入り口で使う共通処理。
// URLの ?club=... を読み、「その団体の部員か」を確認して、団体の情報と自分の権限を返します。
// 所属していない団体なら、ホームへ戻します。
export async function loadClubContext() {
  const user = await requireUser();
  if (!user) return null;

  const clubId = new URLSearchParams(location.search).get("club");
  if (!clubId) { location.replace("index.html"); return null; }

  const { data, error } = await db
    .from("members")
    .select("role, clubs(id, name, thumbnail_url)")
    .eq("user_id", user.id)
    .eq("club_id", clubId)
    .limit(1);

  if (error) {
    const p = document.createElement("p");
    p.className = "msg error";
    p.textContent = "団体の情報を読み込めませんでした。db/04_club_home.sql を実行しましたか?";
    (document.querySelector("main") || document.body).prepend(p);
    return null;
  }
  if (!data.length || !data[0].clubs) { location.replace("index.html"); return null; }

  return {
    user,
    clubId,
    club: data[0].clubs,
    role: data[0].role,
    isAdmin: data[0].role === "admin"
  };
}
