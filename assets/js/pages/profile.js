import { db } from "../supabase.js";
import { requireUser } from "../auth.js";
import { el, renderHeader, setMessage } from "../ui.js";

// 保存したあとの戻り先(同じサイト内のページ名だけを許可)
function nextUrl() {
  const n = new URLSearchParams(location.search).get("next") || "";
  return /^[a-z0-9_-]+\.html(\?[\w=&%.-]*)?$/i.test(n) ? n : "";
}

// 表示名が未設定でも、この画面には入れる(needProfile: false)
const user = await requireUser({ needProfile: false });
if (user) {
  renderHeader(user);
  buildForm();
}

function buildForm() {
  const input = el("input", {
    class: "input", type: "text", maxlength: "20", required: "",
    placeholder: "例:2年 田中",
    value: user.profile ? user.profile.display_name : ""
  });
  const msg = el("p", { class: "msg", role: "alert" });
  const btn = el("button", { class: "btn btn-primary", type: "submit" }, "保存する");

  const form = el("form", { class: "stack" },
    el("p", { style: "margin:0;font-size:0.9rem;" }, "ログイン用のメールアドレス:" + user.email),
    el("label", { class: "field" }, el("span", {}, "表示名(20文字まで)"), input),
    btn, msg
  );

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    setMessage(msg, "");
    const name = input.value.trim();
    if (!name) { setMessage(msg, "表示名を入力してください。"); return; }

    btn.disabled = true;
    const { error } = await db.from("profiles").upsert({
      user_id: user.id,
      display_name: name,
      updated_at: new Date().toISOString()
    });
    btn.disabled = false;
    if (error) { setMessage(msg, "保存できませんでした。db/05_profiles.sql を実行しましたか?"); return; }

    user.profile = { display_name: name };
    renderHeader(user);
    const next = nextUrl();
    if (next) location.replace(next);
    else setMessage(msg, "保存しました。", "ok");
  });

  document.getElementById("profile-box").replaceChildren(form);
}
