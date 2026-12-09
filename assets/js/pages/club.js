import { db } from "../supabase.js";
import { loadClubContext } from "../club-context.js";
import { el, renderHeader, setMessage } from "../ui.js";
import { loadNames, nameOf } from "../profiles.js";

// ---------- 状態(先に宣言しておく) ----------
const heroBox = document.getElementById("hero");
const adminBox = document.getElementById("admin-box");
const formBox = document.getElementById("event-form-box");
const listBox = document.getElementById("event-list");
const pastBox = document.getElementById("past-box");

let ctx = null;
let events = [];
let names = new Map();                 // ユーザーid -> 表示名
let members = [];                      // この団体の部員 [{user_id, display_name, role}]
let attendanceReady = false;           // 出欠の仕組み(SQL)が使えるか
const attendance = new Map();          // 予定id -> (ユーザーid -> {status, comment})
const openAtt = new Set();             // 出欠の一覧を開いている予定のid
let editingId = null;
let pastOpen = false;
let fDate, fStart, fEnd, fTitle, fPlace, fNote, saveBtn, cancelBtn, formMsg, formDetails, formSummary;

const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];
const pad = n => String(n).padStart(2, "0");

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function fmtDate(s) {
  const [y, m, d] = s.split("-").map(Number);
  return `${y}年${m}月${d}日(${WEEKDAYS[new Date(y, m - 1, d).getDay()]})`;
}

// ---------- サムネイル ----------
function renderHero() {
  heroBox.replaceChildren();
  heroBox.className = "";
  const url = ctx.club.thumbnail_url;
  if (!url) return;
  const img = el("img", { src: url, alt: "" });
  img.addEventListener("error", () => { heroBox.replaceChildren(); heroBox.className = ""; });
  heroBox.className = "hero";
  heroBox.append(img);
}

// 管理者だけに出る、サムネイルの設定欄
function buildThumbnailForm() {
  const input = el("input", { class: "input", type: "url", placeholder: "https://… 画像のURL", value: ctx.club.thumbnail_url || "" });
  const msg = el("p", { class: "msg", role: "alert" });
  const saveBtn = el("button", { class: "btn btn-primary btn-small", type: "submit" }, "保存");
  const clearBtn = el("button", { class: "btn btn-outline btn-small", type: "button" }, "画像を外す");
  const form = el("form", { class: "fold-body" },
    el("p", { class: "muted", style: "margin:0;font-size:0.85rem;" }, "https:// から始まる画像のURLを貼ってください。リポジトリの assets/images/ に画像を置いた場合は、公開後のURLを使えます。"),
    input,
    el("div", { class: "row" }, saveBtn, clearBtn),
    msg
  );

  async function update(url) {
    setMessage(msg, "");
    const { data, error } = await db.from("clubs").update({ thumbnail_url: url }).eq("id", ctx.clubId).select("id");
    if (error || !data || !data.length) { setMessage(msg, "保存できませんでした。URLが https:// から始まっているか確認してください。"); return; }
    ctx.club.thumbnail_url = url;
    input.value = url || "";
    renderHero();
    setMessage(msg, url ? "保存しました。" : "画像を外しました。", "ok");
  }
  form.addEventListener("submit", (e) => { e.preventDefault(); const v = input.value.trim(); if (v) update(v); });
  clearBtn.addEventListener("click", () => update(null));

  adminBox.replaceChildren(el("details", { class: "fold fold-outline" },
    el("summary", {}, "サムネイルを設定(管理者)"), form));
}

// ---------- 予定表:追加・編集フォーム ----------
function buildEventForm() {
  fDate = el("input", { class: "input", type: "date", required: "" });
  fStart = el("input", { class: "input", type: "time" });
  fEnd = el("input", { class: "input", type: "time" });
  fTitle = el("input", { class: "input", type: "text", maxlength: "80", placeholder: "例:練習試合 vs 一宮南" });
  fPlace = el("input", { class: "input", type: "text", maxlength: "80", placeholder: "例:北体育館" });
  fNote = el("textarea", { class: "input", maxlength: "500", placeholder: "持ち物・集合時間など(任意)" });
  formMsg = el("p", { class: "msg", role: "alert" });
  saveBtn = el("button", { class: "btn btn-primary", type: "submit" }, "追加する");
  cancelBtn = el("button", { class: "btn btn-outline", type: "button", hidden: "" }, "編集をやめる");
  cancelBtn.addEventListener("click", resetForm);

  const field = (label, input) => el("label", { class: "field" }, el("span", {}, label), input);
  const form = el("form", { class: "fold-body" },
    field("日付", fDate),
    el("div", { class: "row" }, field("開始(任意)", fStart), field("終了(任意)", fEnd)),
    field("タイトル", fTitle),
    field("場所(任意)", fPlace),
    field("メモ(任意)", fNote),
    saveBtn, cancelBtn, formMsg
  );

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    setMessage(formMsg, "");
    const title = fTitle.value.trim();
    if (!fDate.value || !title) { setMessage(formMsg, "日付とタイトルを入力してください。"); return; }
    if (fStart.value && fEnd.value && fEnd.value < fStart.value) { setMessage(formMsg, "終了時刻が開始より前になっています。"); return; }

    const payload = {
      title,
      event_date: fDate.value,
      start_time: fStart.value || null,
      end_time: fEnd.value || null,
      place: fPlace.value.trim() || null,
      note: fNote.value.trim() || null
    };
    saveBtn.disabled = true;
    const result = editingId
      ? await db.from("events").update(payload).eq("id", editingId).select("id")
      : await db.from("events").insert({ ...payload, club_id: ctx.clubId, created_by: ctx.user.id }).select("id");
    saveBtn.disabled = false;

    if (result.error || !result.data || !result.data.length) {
      setMessage(formMsg, "保存できませんでした。" + (result.error ? result.error.message : "権限がありません。"));
      return;
    }
    const wasEdit = !!editingId;
    resetForm();
    setMessage(formMsg, wasEdit ? "更新しました。" : "追加しました。", "ok");
    await loadEvents();
  });

  formSummary = el("summary", {}, "＋ 予定を追加");
  formDetails = el("details", { class: "fold fold-primary" }, formSummary, form);
  formBox.replaceChildren(formDetails);
  resetForm();
}

function resetForm() {
  editingId = null;
  fDate.value = todayStr();
  fStart.value = ""; fEnd.value = ""; fTitle.value = ""; fPlace.value = ""; fNote.value = "";
  setMessage(formMsg, "");
  saveBtn.textContent = "追加する";
  cancelBtn.hidden = true;
  formSummary.textContent = "＋ 予定を追加";
}

function startEdit(ev) {
  editingId = ev.id;
  fDate.value = ev.event_date;
  fStart.value = ev.start_time ? ev.start_time.slice(0, 5) : "";
  fEnd.value = ev.end_time ? ev.end_time.slice(0, 5) : "";
  fTitle.value = ev.title;
  fPlace.value = ev.place || "";
  fNote.value = ev.note || "";
  setMessage(formMsg, "");
  saveBtn.textContent = "更新する";
  cancelBtn.hidden = false;
  formSummary.textContent = "予定を編集";
  formDetails.open = true;
  formDetails.scrollIntoView({ behavior: "smooth", block: "start" });
}

// ---------- 予定表:読み込みと表示 ----------
async function loadEvents() {
  const { data, error } = await db
    .from("events")
    .select("*")
    .eq("club_id", ctx.clubId)
    .order("event_date")
    .order("start_time", { nullsFirst: true });

  if (error) {
    listBox.replaceChildren(el("p", { class: "msg error" }, "予定を読み込めませんでした。db/04_club_home.sql を実行しましたか?"));
    return;
  }
  events = data;
  await loadAttendance();
  renderEvents();
}

function renderEvents() {
  const today = todayStr();
  const upcoming = events.filter(e => e.event_date >= today);
  const past = events.filter(e => e.event_date < today).reverse(); // 新しい順

  listBox.replaceChildren(...(upcoming.length
    ? groupByDate(upcoming, today)
    : [el("p", { class: "muted" }, "これからの予定はありません。")]));

  pastBox.replaceChildren();
  if (past.length) {
    const details = el("details", { class: "fold fold-outline" },
      el("summary", {}, `過去の予定(${past.length}件)`),
      el("div", { class: "fold-body" }, ...groupByDate(past, today)));
    details.open = pastOpen;
    details.addEventListener("toggle", () => { pastOpen = details.open; });
    pastBox.append(details);
  }
}

function groupByDate(list, today) {
  const nodes = [];
  let current = null;
  for (const ev of list) {
    if (ev.event_date !== current) {
      current = ev.event_date;
      nodes.push(el("h3", { class: "event-date" }, fmtDate(current), current === today ? el("span", { class: "badge" }, "今日") : ""));
    }
    nodes.push(eventCard(ev));
  }
  return nodes;
}

function eventCard(ev) {
  const time = ev.start_time
    ? ev.start_time.slice(0, 5) + (ev.end_time ? "–" + ev.end_time.slice(0, 5) : "〜")
    : "時間未定";
  const card = el("div", { class: "event" },
    el("span", { class: "event-time" }, time),
    el("span", { class: "event-title" }, ev.title)
  );
  if (ev.place) card.append(el("span", { class: "event-meta" }, "場所:" + ev.place));
  if (ev.note) card.append(el("p", { class: "event-note" }, ev.note));
  card.append(el("span", { class: "event-meta" }, "登録:" + nameOf(names, ev.created_by)));

  const att = attendanceBlock(ev);
  if (att) card.append(att);

  if (ev.created_by === ctx.user.id || ctx.isAdmin) {
    card.append(el("div", { class: "event-actions" },
      el("button", { class: "btn btn-outline btn-small", type: "button", onclick: () => startEdit(ev) }, "編集"),
      el("button", { class: "btn btn-outline btn-small", type: "button", onclick: async () => {
        if (!confirm(`「${ev.title}」を削除しますか?`)) return;
        const { data, error } = await db.from("events").delete().eq("id", ev.id).select("id");
        if (error || !data || !data.length) { alert("削除できませんでした。"); return; }
        if (editingId === ev.id) resetForm();
        await loadEvents();
      } }, "削除")
    ));
  }
  return card;
}

// ---------- 出欠確認 ----------
const STATUS = [
  { key: "yes", label: "参加", mark: "○" },
  { key: "maybe", label: "未定", mark: "△" },
  { key: "no", label: "不参加", mark: "×" }
];

async function loadMembers() {
  const { data, error } = await db.rpc("club_members", { cid: ctx.clubId });
  if (error) { console.warn("部員の一覧を読み込めません(db/06_attendance.sql を実行しましたか?)", error); return null; }
  return data;
}

// これからの予定の出欠だけを読み込む
async function loadAttendance() {
  attendance.clear();
  attendanceReady = false;
  if (!members) return;
  const today = todayStr();
  const ids = events.filter(e => e.event_date >= today).map(e => e.id).slice(0, 100);
  if (!ids.length) { attendanceReady = true; return; }

  const { data, error } = await db.from("attendance").select("event_id, user_id, status, comment").in("event_id", ids);
  if (error) { console.warn("出欠を読み込めません(db/06_attendance.sql を実行しましたか?)", error); return; }
  attendanceReady = true;
  data.forEach(a => {
    if (!attendance.has(a.event_id)) attendance.set(a.event_id, new Map());
    attendance.get(a.event_id).set(a.user_id, a);
  });
}

function attendanceBlock(ev) {
  if (!attendanceReady || ev.event_date < todayStr()) return null;
  const rec = attendance.get(ev.id) || new Map();
  const mine = rec.get(ctx.user.id);
  const box = el("div", { class: "att" });

  // 自分の出欠ボタン(もう一度押すと取り消し)
  const buttons = el("div", { class: "att-buttons" });
  STATUS.forEach(s => {
    const on = !!mine && mine.status === s.key;
    buttons.append(el("button", {
      type: "button",
      class: "att-btn" + (on ? " on on-" + s.key : ""),
      "aria-pressed": on ? "true" : "false",
      onclick: () => setStatus(ev, s.key)
    }, `${s.mark} ${s.label}`));
  });
  box.append(buttons);

  const note = el("input", {
    class: "input att-note", type: "text", maxlength: "60",
    placeholder: mine ? "ひとこと(遅れる理由など・任意)" : "先に出欠を選んでください",
    value: mine && mine.comment ? mine.comment : ""
  });
  note.disabled = !mine;
  note.addEventListener("change", () => saveComment(ev, note.value.trim()));
  box.append(note);

  // 人数と、名前の一覧
  const groups = { yes: [], maybe: [], no: [] };
  rec.forEach(a => { if (groups[a.status]) groups[a.status].push(a); });
  const none = members.filter(m => !rec.has(m.user_id));

  const detail = el("details", { class: "att-detail" },
    el("summary", {}, `○ ${groups.yes.length}人 / △ ${groups.maybe.length}人 / × ${groups.no.length}人 / 未回答 ${none.length}人`));
  detail.open = openAtt.has(ev.id);
  detail.addEventListener("toggle", () => { if (detail.open) openAtt.add(ev.id); else openAtt.delete(ev.id); });

  const line = (title, list) => el("p", { class: "att-line" },
    el("strong", {}, `${title}(${list.length})`),
    list.length ? ":" + list.map(a => nameOf(names, a.user_id) + (a.comment ? `(${a.comment})` : "")).join("、") : ":なし");
  detail.append(
    line("参加", groups.yes),
    line("未定", groups.maybe),
    line("不参加", groups.no),
    el("p", { class: "att-line" },
      el("strong", {}, `未回答(${none.length})`),
      none.length ? ":" + none.map(m => m.display_name || "名前未設定").join("、") : ":なし")
  );
  box.append(detail);
  return box;
}

async function setStatus(ev, key) {
  const rec = attendance.get(ev.id) || new Map();
  const mine = rec.get(ctx.user.id);
  let error;
  if (mine && mine.status === key) {
    ({ error } = await db.from("attendance").delete().eq("event_id", ev.id).eq("user_id", ctx.user.id));
    if (!error) rec.delete(ctx.user.id);
  } else {
    const row = { event_id: ev.id, user_id: ctx.user.id, status: key, comment: mine ? mine.comment : null, updated_at: new Date().toISOString() };
    ({ error } = await db.from("attendance").upsert(row));
    if (!error) rec.set(ctx.user.id, row);
  }
  if (error) { alert("出欠を保存できませんでした。"); return; }
  attendance.set(ev.id, rec);
  renderEvents();
}

async function saveComment(ev, text) {
  const rec = attendance.get(ev.id);
  const mine = rec && rec.get(ctx.user.id);
  if (!mine) return;
  const row = { ...mine, comment: text || null, updated_at: new Date().toISOString() };
  const { error } = await db.from("attendance").upsert(row);
  if (error) { alert("ひとことを保存できませんでした。"); return; }
  rec.set(ctx.user.id, row);
  renderEvents();
}

// ---------- 起動 ----------
ctx = await loadClubContext();
if (ctx) {
  renderHeader(ctx.user);
  document.title = ctx.club.name;
  document.getElementById("club-name").textContent = ctx.club.name;
  document.getElementById("videos-link").href = "videos.html?club=" + encodeURIComponent(ctx.clubId);
  renderHero();
  if (ctx.isAdmin) buildThumbnailForm();
  buildEventForm();
  names = await loadNames();
  members = await loadMembers();
  await loadEvents();
}
