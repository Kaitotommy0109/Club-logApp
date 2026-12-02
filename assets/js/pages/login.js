import { db } from "../supabase.js";
import { getUser } from "../auth.js";
import { el, renderHeader, setMessage } from "../ui.js";

renderHeader(null);

// ログイン後の戻り先(同じサイト内のページ名だけを許可)
function nextUrl() {
  const n = new URLSearchParams(location.search).get("next") || "";
  return /^[a-z0-9_-]+\.html(\?[\w=&%.-]*)?$/i.test(n) ? n : "index.html";
}

if (await getUser()) location.replace(nextUrl());
else buildForm();

function buildForm() {
  const email = el("input", { class: "input", type: "email", placeholder: "メールアドレス", autocomplete: "email", required: "" });
  const pass = el("input", { class: "input", type: "password", placeholder: "パスワード(8文字以上)", autocomplete: "current-password", required: "" });
  const msg = el("p", { class: "msg", role: "alert" });
  const loginBtn = el("button", { class: "btn btn-primary", type: "submit" }, "ログイン");
  const signupBtn = el("button", { class: "btn btn-outline", type: "button" }, "新規登録");
  const form = el("form", { class: "stack" }, email, pass, loginBtn, signupBtn, msg);

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    setMessage(msg, "");
    const { error } = await db.auth.signInWithPassword({ email: email.value.trim(), password: pass.value });
    if (error) setMessage(msg, "ログインできませんでした。メールアドレスとパスワードを確認してください。");
    else location.replace(nextUrl());
  });

  signupBtn.addEventListener("click", async () => {
    setMessage(msg, "");
    const { data, error } = await db.auth.signUp({
      email: email.value.trim(),
      password: pass.value,
      options: { emailRedirectTo: new URL("index.html", location.href).href } // 確認メールのリンクの戻り先
    });
    if (error) setMessage(msg, "登録できませんでした:" + error.message);
    else if (!data.session) setMessage(msg, "確認メールを送りました。メール内のリンクを開いてから、ログインしてください。", "ok");
    else location.replace(nextUrl());
  });

  document.getElementById("login-box").replaceChildren(form);
}
