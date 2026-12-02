import { db } from "../supabase.js";
import { requireUser } from "../auth.js";
import { renderHeader } from "../ui.js";

// 団体ごとのトップ画面(仮)。ここから、動画一覧や予定表へつなげていきます。
const user = await requireUser();
if (user) {
  renderHeader(user);
  const clubId = new URLSearchParams(location.search).get("club");
  if (!clubId) location.replace("index.html");

  const { data, error } = await db
    .from("members")
    .select("role, clubs(name)")
    .eq("user_id", user.id)
    .eq("club_id", clubId)
    .limit(1);

  // 所属していない団体のIDだった場合は、ホームへ戻す
  if (error || !data || !data.length || !data[0].clubs) location.replace("index.html");
  else document.getElementById("club-name").textContent = data[0].clubs.name;
}
