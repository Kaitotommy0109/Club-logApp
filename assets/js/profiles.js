import { db } from "./supabase.js";

// 自分と同じ団体の人の表示名を、まとめて取得する(ユーザーid -> 表示名)
export async function loadNames() {
  const map = new Map();
  const { data, error } = await db.from("profiles").select("user_id, display_name");
  if (error) console.warn("表示名を読み込めません(db/05_profiles.sql を実行しましたか?)", error);
  else data.forEach(p => map.set(p.user_id, p.display_name));
  return map;
}

export function nameOf(map, userId) {
  return map.get(userId) || "名前未設定";
}
