import { logout } from "./auth.js";
import { APP_NAME } from "./config.js";

// 要素を作る小さな関数。文字は append(文字列) で入れるので、悪意あるHTMLは無効化されます
export function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") e.className = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  kids.forEach(c => e.append(c));
  return e;
}

// 全ページ共通のヘッダー(<header id="site-header"> に差し込む)
export function renderHeader(user) {
  const header = document.getElementById("site-header");
  header.replaceChildren(el("a", { class: "brand", href: "index.html" }, APP_NAME));
  if (user) {
    header.append(el("div", { class: "user" },
      el("a", { href: "profile.html", title: "表示名を変更する" }, (user.profile && user.profile.display_name) || user.email),
      el("button", { class: "btn btn-ghost btn-small", type: "button", onclick: () => logout() }, "ログアウト")
    ));
  }
}

export function setMessage(node, text, kind = "error") {
  node.textContent = text;
  node.className = "msg" + (text ? " " + kind : "");
}
