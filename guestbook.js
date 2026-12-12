/* 留言板 Guestbook + 左侧滚动定位条 —— 浮动按钮 + 弹窗；点赞/多层回复开放，置顶/删除需管理员密码 */
(function () {
  function storeGet(key,session=false){try{return (session?sessionStorage:localStorage).getItem(key);}catch{return null;}}
  function storeSet(key,value,session=false){try{(session?sessionStorage:localStorage).setItem(key,value);}catch{}}
  function storeRemove(key){try{sessionStorage.removeItem(key);}catch{}}
  function likedIds(){try{const list=JSON.parse(storeGet(LS_LIKES)||"[]");return Array.isArray(list)?list:[];}catch{return [];}}
  // ===== 配置 =====
  const API = "https://guestbook-api.claudecowork.workers.dev";
  const LS_LIKES = "gbLikes";
  const LS_ADMIN = "gbAdminKey";
  const LS_SEEN_AT = "gbSeenAt";
  // The unread badge is an owner-only local feature. It is deliberately
  // opt-in: public visitors may read and post messages, but their browsers
  // must never show the owner's new-message reminder by default.
  const LS_OWNER_ALERTS = "gbOwnerAlertsEnabled";

  // ===== 样式 =====
  const css = `
  @keyframes gbFadeUp { from { opacity:0; transform:translateY(6px);} to { opacity:1; transform:none;} }
  @keyframes gbPop { 0%{transform:scale(1)} 40%{transform:scale(1.4)} 100%{transform:scale(1)} }
  .gb-fab { position:fixed; left:22px; bottom:22px; height:42px; z-index:120; display:inline-flex; align-items:center; gap:8px; padding:0 18px 0 15px; border:1px solid var(--line-strong); border-radius:999px; background:linear-gradient(180deg,var(--navy-2),var(--navy)); color:var(--surface); font-family:var(--sans); font-size:13px; font-weight:650; cursor:pointer; box-shadow:var(--shadow-strong,0 10px 28px rgba(0,0,0,.18)); transition:transform .18s, box-shadow .2s; }
  .gb-unread { display:none; position:absolute; top:-5px; right:-5px; min-width:18px; height:18px; padding:0 5px; align-items:center; justify-content:center; border:2px solid var(--surface); border-radius:999px; background:#d94f63; color:#fff; font-family:var(--mono); font-size:10px; line-height:1; font-weight:700; font-variant-numeric:tabular-nums; box-shadow:0 3px 10px rgba(0,0,0,.22); }
  .gb-unread.show { display:inline-flex; }
  .gb-fab:hover { transform:translateY(-2px); box-shadow:0 14px 32px rgba(0,0,0,.22); }
  .gb-fab svg { width:17px; height:17px; }
  [data-theme="dark"] .gb-fab { color:var(--navy); background:linear-gradient(180deg,var(--gold-hi),var(--gold)); }
  @media (min-width:721px){
    .gb-fab { left:var(--corner-action-inset,20px); bottom:var(--corner-action-inset,20px); height:var(--corner-action-size,36px); gap:7px; padding:0 14px 0 12px; font-size:12px; box-shadow:0 6px 18px rgba(0,0,0,.16); }
    .gb-fab svg { width:15px; height:15px; }
    .gb-fab:hover { transform:none; box-shadow:0 9px 22px rgba(0,0,0,.2); }
  }
  @media (max-width:720px){
    .gb-fab { left:16px; bottom:max(16px,env(safe-area-inset-bottom)); width:40px; height:40px; justify-content:center; padding:0; border-color:color-mix(in srgb,var(--line-strong) 72%,transparent); }
    .gb-fab svg { width:16px; height:16px; }
    .gb-fab span { position:absolute; width:1px; height:1px; overflow:hidden; clip:rect(0 0 0 0); white-space:nowrap; }
    .gb-fab .gb-unread { position:absolute; width:auto; height:18px; clip:auto; overflow:visible; white-space:nowrap; }
  }
  .gb-overlay { position:fixed; inset:0; z-index:200; display:flex; align-items:center; justify-content:center; padding:20px; background:rgba(8,16,28,.46); backdrop-filter:blur(4px); opacity:0; pointer-events:none; transition:opacity .25s; }
  .gb-overlay.open { opacity:1; pointer-events:auto; }
  .gb-modal { position:relative; width:100%; max-width:480px; height:min(680px,84vh); max-height:84vh; display:flex; flex-direction:column; background:var(--surface); border:1px solid var(--line-strong); border-radius:16px; box-shadow:0 30px 80px rgba(0,0,0,.4); transform:translateY(14px) scale(.98); transition:transform .28s cubic-bezier(.34,1.4,.5,1); overflow:hidden; }
  .gb-overlay.open .gb-modal { transform:none; }
  .gb-head { display:flex; align-items:flex-start; gap:12px; padding:20px 22px 16px; border-bottom:1px solid var(--line); }
  .gb-head h2 { font-family:var(--serif); font-size:21px; font-weight:650; letter-spacing:-.02em; color:var(--navy); margin:0; user-select:none; }
  .gb-sub { display:block; font-family:var(--mono); font-size:11px; letter-spacing:.06em; color:var(--ink-faint); margin-top:5px; }
  .gb-close { margin-left:auto; flex:none; width:30px; height:30px; display:grid; place-items:center; border:1px solid var(--line); border-radius:8px; background:var(--surface-2); color:var(--ink-soft); font-size:17px; line-height:1; cursor:pointer; transition:background .15s,color .15s; }
  .gb-close:hover { background:var(--line); color:var(--ink); }
  .gb-body { flex:1; min-height:0; padding:18px 22px 22px; overflow-y:auto; scrollbar-gutter:stable; overscroll-behavior:contain; overflow-anchor:none; }
  .gb-form { margin-bottom:20px; }
  .gb-name { width:100%; max-width:260px; display:block; padding:9px 12px; border:1px solid var(--line-strong); border-radius:9px; background:var(--surface-2); font-size:14px; color:var(--ink); font-family:var(--sans); margin-bottom:10px; }
  .gb-text { width:100%; min-height:80px; resize:vertical; display:block; padding:10px 12px; border:1px solid var(--line-strong); border-radius:9px; background:var(--surface-2); font-size:14px; color:var(--ink); font-family:var(--sans); line-height:1.55; }
  .gb-name:focus, .gb-text:focus { outline:none; border-color:var(--gold); box-shadow:0 0 0 3px color-mix(in srgb,var(--gold) 18%,transparent); }
  .gb-actions { display:flex; align-items:center; gap:14px; margin-top:10px; }
  .gb-count { font-family:var(--mono); font-size:11px; color:var(--ink-faint); margin-right:auto; font-variant-numeric:tabular-nums; }
  .gb-err { color:#b4534b; font-size:12px; margin-right:auto; }
  .gb-submit { font-family:var(--sans); font-size:13px; font-weight:650; color:var(--surface); background:linear-gradient(180deg,var(--navy-2),var(--navy)); border:0; border-radius:9px; padding:10px 22px; cursor:pointer; transition:transform .15s, box-shadow .2s, opacity .2s; box-shadow:var(--shadow,0 6px 18px rgba(0,0,0,.12)); }
  .gb-submit:hover { transform:translateY(-1px); }
  .gb-submit:disabled { opacity:.5; cursor:default; transform:none; }
  [data-theme="dark"] .gb-submit { color:var(--navy); background:linear-gradient(180deg,var(--gold-hi),var(--gold)); }
  .gb-list { display:flex; flex-direction:column; }
  .gb-msg { position:relative; padding:14px 2px; border-bottom:1px solid var(--line); }
  .gb-msg:last-child { border-bottom:0; }
  .gb-pin { display:inline-block; font-family:var(--mono); font-size:10px; letter-spacing:.08em; color:var(--gold-deep,#806238); background:var(--accent-soft); border-radius:5px; padding:2px 7px; margin-bottom:6px; }
  .gb-meta { display:flex; align-items:baseline; gap:10px; }
  .gb-mname { font-size:14px; font-weight:650; color:var(--ink); }
  .gb-mtime { font-family:var(--mono); font-size:11px; color:var(--ink-faint); font-variant-numeric:tabular-nums; }
  .gb-mtext { font-size:14px; color:var(--ink-soft); line-height:1.65; margin-top:4px; white-space:pre-wrap; word-break:break-word; }
  .gb-tools { display:flex; align-items:center; gap:8px; margin-top:9px; flex-wrap:wrap; }
  .gb-act { display:inline-flex; align-items:center; gap:5px; font-family:var(--sans); font-size:12px; color:var(--ink-faint); background:none; border:1px solid var(--line); border-radius:7px; padding:4px 10px; cursor:pointer; transition:color .15s,border-color .15s; }
  .gb-act:hover { color:var(--ink); border-color:var(--line-strong); }
  .gb-small { font-size:11px; padding:3px 8px; }
  .gb-like svg { width:14px; height:14px; fill:none; stroke:currentColor; stroke-width:2; transition:fill .15s, stroke .15s; }
  .gb-like.liked { color:#e0526b; border-color:color-mix(in srgb,#e0526b 40%,transparent); }
  .gb-like.liked svg { fill:#e0526b; stroke:#e0526b; }
  .gb-like.pop svg { animation:gbPop .3s ease; }
  .gb-likenum { font-variant-numeric:tabular-nums; }
  .gb-admin { color:var(--navy-2); }
  .gb-del:hover { color:#b4534b; border-color:color-mix(in srgb,#b4534b 40%,transparent); }
  .gb-replies { margin:10px 0 0 14px; padding-left:14px; border-left:2px solid var(--line); display:flex; flex-direction:column; gap:10px; }
  .gb-reply { font-size:13px; }
  .gb-reply .gb-mname { font-size:13px; }
  .gb-reply .gb-mtext { margin-top:2px; font-size:13px; }
  .gb-reply .gb-tools { margin-top:6px; }
  .gb-rform { margin-top:10px; background:var(--surface-2); border:1px solid var(--line); border-radius:9px; padding:10px; }
  .gb-rname { width:100%; max-width:200px; display:block; padding:7px 10px; border:1px solid var(--line-strong); border-radius:7px; background:var(--surface); font-size:13px; color:var(--ink); font-family:var(--sans); margin-bottom:8px; }
  .gb-rtext { width:100%; min-height:54px; resize:vertical; display:block; padding:8px 10px; border:1px solid var(--line-strong); border-radius:7px; background:var(--surface); font-size:13px; color:var(--ink); font-family:var(--sans); line-height:1.5; }
  .gb-ractions { display:flex; justify-content:flex-end; gap:8px; margin-top:8px; }
  .gb-rcancel { font-size:12px; color:var(--ink-faint); background:none; border:0; cursor:pointer; }
  .gb-rsubmit { font-size:12px; font-weight:650; color:var(--surface); background:var(--navy); border:0; border-radius:7px; padding:6px 16px; cursor:pointer; }
  [data-theme="dark"] .gb-rsubmit { color:var(--navy); background:var(--gold); }
  .gb-state { text-align:center; padding:36px 20px; color:var(--ink-faint); font-size:14px; }
  .gb-state .gb-big { font-family:var(--serif); font-size:17px; color:var(--ink-soft); margin-bottom:6px; }
  .gb-toast { position:absolute; left:50%; bottom:16px; transform:translateX(-50%); background:var(--navy); color:var(--surface); font-size:12.5px; padding:8px 16px; border-radius:8px; box-shadow:var(--shadow-strong,0 10px 28px rgba(0,0,0,.2)); opacity:0; transition:opacity .25s; pointer-events:none; z-index:5; white-space:nowrap; }
  .gb-toast.show { opacity:1; }
  [data-theme="dark"] .gb-toast { background:var(--gold); color:var(--navy); }
  .gb-scrollnav { position:fixed; left:11px; top:50%; width:24px; height:min(720px,calc(100vh - 48px)); transform:translateY(-50%); z-index:90; display:block; }
  .gb-scrollnav:not(.ready) { display:none; }
  .gb-tick { position:absolute; left:0; width:12px; height:2px; padding:0; border:0; border-radius:2px; background:var(--line-strong); opacity:.45; transform:translateY(-50%); cursor:pointer; transition:width .18s ease-out,background .18s ease-out,opacity .18s ease-out; }
  .gb-tick:hover { width:12px; opacity:.72; }
  .gb-tick.on { background:var(--gold); opacity:.9; }
  .gb-tick.cur { width:12px; background:var(--gold-deep); opacity:1; }
  [data-theme="dark"] .gb-tick.cur { background:var(--gold-hi); }
  .gb-ticklabel { display:none; }
  @media (max-width:720px){ .gb-scrollnav { display:none; } }
  `;
  const style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);

  const BUBBLE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>';
  const HEART = '<svg viewBox="0 0 24 24"><path d="M12 20.3l-1.45-1.32C5.4 14.24 2 11.15 2 7.4 2 4.9 3.98 3 6.5 3c1.74 0 3.41.81 4.5 2.09C12.09 3.81 13.76 3 15.5 3 18.02 3 20 4.9 20 7.4c0 3.75-3.4 6.84-8.55 11.58L12 20.3z"/></svg>';

  // ===== 浮动按钮 =====
  const fab = document.createElement("button");
  fab.className = "gb-fab";
  fab.type = "button";
  fab.setAttribute("aria-label", "留言");
  fab.innerHTML = BUBBLE + "<span>留言</span><b class=\"gb-unread\" id=\"gbUnread\" aria-label=\"新留言\"></b>";
  document.body.appendChild(fab);

  // Keep the real controls and their event handlers. While the sticky list
  // toolbar is visible, neither corner may cover a title, region or action.
  const dock = document.querySelector("#roles .desk-actions");
  const backToTop = document.getElementById("totop");
  if (dock && backToTop && window.IntersectionObserver) {
    const phone = matchMedia("(max-width:720px) and (min-height:541px)");
    const bar = document.getElementById("roles");
    let inView = false;
    const placeActions = () => {
      const destination = phone.matches && inView ? dock : document.body;
      if (fab.parentNode === destination) return;
      const focused = document.activeElement;
      destination.append(fab, backToTop);
      if (focused === fab || focused === backToTop) focused.focus({preventScroll:true});
    };
    const barVisibility = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      placeActions();
    });
    barVisibility.observe(bar);
    phone.addEventListener("change", placeActions);
  }

  // ===== 弹窗 =====
  const overlay = document.createElement("div");
  overlay.className = "gb-overlay";
  overlay.innerHTML =
    '<div class="gb-modal" role="dialog" aria-modal="true" aria-label="留言板">' +
      '<div class="gb-head"><div><h2 id="gbTitle">留言板</h2><span class="gb-sub">if you would like to leave a message</span></div>' +
        '<button class="gb-close" id="gbClose" type="button" aria-label="关闭">&times;</button></div>' +
      '<div class="gb-body">' +
        '<form class="gb-form" id="gbForm">' +
          '<input class="gb-name" id="gbName" type="text" aria-label="留言昵称" placeholder="昵称（可留空，默认匿名）" maxlength="40" autocomplete="off" />' +
          '<textarea class="gb-text" id="gbText" aria-label="留言内容" placeholder="写点什么…（最多 500 字）" maxlength="500"></textarea>' +
          '<div class="gb-actions"><span class="gb-count" id="gbCount">0 / 500</span><button type="submit" class="gb-submit" id="gbSubmit">发布留言</button></div>' +
        '</form>' +
        '<div class="gb-list" id="gbList" role="log" aria-live="polite"><div class="gb-state">留言加载中…</div></div>' +
      '</div>' +
      '<div class="gb-toast" id="gbToast" role="status" aria-live="polite"></div>' +
    '</div>';
  document.body.appendChild(overlay);

  const titleEl = overlay.querySelector("#gbTitle");
  const closeEl = overlay.querySelector("#gbClose");
  const listEl = overlay.querySelector("#gbList");
  const formEl = overlay.querySelector("#gbForm");
  const nameEl = overlay.querySelector("#gbName");
  const textEl = overlay.querySelector("#gbText");
  const countEl = overlay.querySelector("#gbCount");
  const submitEl = overlay.querySelector("#gbSubmit");
  const actionsEl = formEl.querySelector(".gb-actions");
  const toastEl = overlay.querySelector("#gbToast");
  const unreadEl = fab.querySelector("#gbUnread");

  // ===== 状态 =====
  let messages = [];
  let replyOpen = null;
  let loaded = false;
  const ownerAlertsEnabled = storeGet(LS_OWNER_ALERTS) === "1";
  let hasSeenBaseline = storeGet(LS_SEEN_AT)!==null && Number.isFinite(Number(storeGet(LS_SEEN_AT)));
  let seenAt = Number(storeGet(LS_SEEN_AT)) || 0;
  const likedSet = new Set(likedIds());
  // 管理员密钥改用 sessionStorage：仅在当前标签页会话内有效，关闭标签页后自动失效，降低长期明文留存的风险。
  let adminKey = storeGet(LS_ADMIN,true) || "";
  let isAdmin = !!adminKey;

  // ===== 工具 =====
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  function fmtTime(iso) {
    const d = new Date(iso); if (isNaN(d)) return "";
    const diff = (Date.now() - d.getTime()) / 1000;
    if (diff < 60) return "刚刚";
    if (diff < 3600) return Math.floor(diff / 60) + " 分钟前";
    if (diff < 86400) return Math.floor(diff / 3600) + " 小时前";
    return window.JobDates.formatStamp(iso,{compact:true});
  }
  let toastTimer;
  function toast(msg) {
    toastEl.textContent = msg; toastEl.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2600);
  }
  function authHeaders() { return (isAdmin && adminKey) ? { "X-Admin-Key": adminKey } : {}; }
  function post(path, body, admin) {
    return fetch(API + path, {
      method: "POST",
      headers: Object.assign({ "Content-Type": "application/json" }, admin ? authHeaders() : {}),
      body: JSON.stringify(body || {})
    }).then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json(); });
  }
  function sortMsgs(list) {
    return list.slice().sort((a, b) => {
      const pa = a.pinned ? 1 : 0, pb = b.pinned ? 1 : 0;
      if (pa !== pb) return pb - pa;
      return new Date(b.time) - new Date(a.time);
    });
  }
  function findNode(list, id) {
    for (const n of list) {
      if (n.id === id) return n;
      if (Array.isArray(n.replies)) { const f = findNode(n.replies, id); if (f) return f; }
    }
    return null;
  }
  function removeNode(list, id) {
    return list.filter(n => n.id !== id).map(n => {
      if (Array.isArray(n.replies) && n.replies.length) n.replies = removeNode(n.replies, id);
      return n;
    });
  }
  function messageTimes(list) {
    const times = [];
    (list || []).forEach(m => {
      const time = Date.parse(m.time || "");
      if (Number.isFinite(time)) times.push(time);
      if (Array.isArray(m.replies)) times.push(...messageTimes(m.replies));
    });
    return times;
  }
  function latestMessageTime(list) {
    return Math.max(0, ...messageTimes(list));
  }
  function updateUnread() {
    if (!ownerAlertsEnabled) {
      unreadEl.textContent = "";
      unreadEl.classList.remove("show");
      fab.setAttribute("aria-label", "留言");
      return;
    }
    const unread = hasSeenBaseline ? messageTimes(messages).filter(time => time > seenAt).length : 0;
    unreadEl.textContent = unread > 99 ? "99+" : String(unread);
    unreadEl.classList.toggle("show", unread > 0 && !overlay.classList.contains("open"));
    fab.setAttribute("aria-label", unread > 0 ? "留言，有 " + unread + " 条新留言" : "留言");
  }
  function markSeen() {
    const latest = latestMessageTime(messages);
    if (latest > 0) { seenAt = latest; storeSet(LS_SEEN_AT, String(seenAt)); }
    hasSeenBaseline = true;
    updateUnread();
  }

  // ===== 渲染 =====
  function replyFormHTML(id) {
    return '<form class="gb-rform" data-id="' + esc(id) + '">' +
      '<input class="gb-rname" type="text" aria-label="回复昵称" placeholder="昵称（可空）" maxlength="40" autocomplete="off" />' +
      '<textarea class="gb-rtext" aria-label="回复内容" placeholder="回复…（最多 500 字）" maxlength="500"></textarea>' +
      '<div class="gb-ractions"><button type="button" class="gb-rcancel">取消</button><button type="submit" class="gb-rsubmit">回复</button></div>' +
      '</form>';
  }
  function replyNodeHTML(r) {
    const liked = likedSet.has(r.id);
    const replies = Array.isArray(r.replies) ? r.replies : [];
    let inner = replies.map(replyNodeHTML).join("");
    if (replyOpen === r.id) inner += replyFormHTML(r.id);
    return '<div class="gb-reply" data-id="' + esc(r.id) + '">' +
      '<span class="gb-mname">' + esc(r.name || "匿名") + '</span> ' +
      '<span class="gb-mtime">' + esc(fmtTime(r.time)) + '</span>' +
      '<div class="gb-mtext">' + esc(r.text) + '</div>' +
      '<div class="gb-tools">' +
        '<button class="gb-act gb-small gb-like' + (liked ? ' liked' : '') + '" data-act="like" data-id="' + esc(r.id) + '">' + HEART + '<span class="gb-likenum">' + (Math.max(0,Number(r.likes)||0)) + '</span></button>' +
        '<button class="gb-act gb-small" data-act="reply" data-id="' + esc(r.id) + '">回复' + (replies.length ? ' · ' + replies.length : '') + '</button>' +
        (isAdmin ? '<button class="gb-act gb-small gb-del" data-act="del" data-id="' + esc(r.id) + '">删除</button>' : '') +
      '</div>' +
      (inner ? '<div class="gb-replies">' + inner + '</div>' : '') +
      '</div>';
  }
  function msgHTML(m) {
    const liked = likedSet.has(m.id);
    const replies = Array.isArray(m.replies) ? m.replies : [];
    let inner = replies.map(replyNodeHTML).join("");
    if (replyOpen === m.id) inner += replyFormHTML(m.id);
    return '<div class="gb-msg" data-id="' + esc(m.id) + '">' +
      (m.pinned ? '<span class="gb-pin">📌 置顶</span>' : '') +
      '<div class="gb-meta"><span class="gb-mname">' + esc(m.name || "匿名") + '</span><span class="gb-mtime">' + esc(fmtTime(m.time)) + '</span></div>' +
      '<div class="gb-mtext">' + esc(m.text) + '</div>' +
      '<div class="gb-tools">' +
        '<button class="gb-act gb-like' + (liked ? ' liked' : '') + '" data-act="like" data-id="' + esc(m.id) + '">' + HEART + '<span class="gb-likenum">' + (Math.max(0,Number(m.likes)||0)) + '</span></button>' +
        '<button class="gb-act" data-act="reply" data-id="' + esc(m.id) + '">回复' + (replies.length ? ' · ' + replies.length : '') + '</button>' +
        (isAdmin ? '<button class="gb-act gb-admin" data-act="pin" data-id="' + esc(m.id) + '">' + (m.pinned ? '取消置顶' : '置顶') + '</button><button class="gb-act gb-admin gb-del" data-act="del" data-id="' + esc(m.id) + '">删除</button>' : '') +
      '</div>' +
      (inner ? '<div class="gb-replies">' + inner + '</div>' : '') +
      '</div>';
  }
  let renderedMessages = "";
  function render({ preserveFocus = false } = {}) {
    renderedMessages = JSON.stringify(messages);
    const body = overlay.querySelector(".gb-body");
    const scrollTop = body.scrollTop;
    const list = sortMsgs(messages);
    if (!list.length) { listEl.innerHTML = '<div class="gb-state"><div class="gb-big">还没有留言</div>来抢个沙发吧 🛋️</div>'; return; }
    listEl.innerHTML = list.map(msgHTML).join("");
    body.scrollTop = scrollTop;
    if (replyOpen && !preserveFocus) { const t = listEl.querySelector('.gb-rform[data-id="' + replyOpen + '"] .gb-rtext'); if (t) t.focus({ preventScroll:true }); }
  }

  // ===== 加载 =====
  let loadRequest = null;
  async function fetchMessages() {
    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      let retryable = true;
      try {
        const response = await fetch(API, { method: "GET", cache: "no-store", priority: "low", signal: controller.signal });
        retryable = response.status === 408 || response.status === 429 || response.status >= 500;
        if (!response.ok) throw new Error("guestbook_http_" + response.status);
        retryable = true;
        const data = await response.json();
        if (!Array.isArray(data)) throw new Error("guestbook_invalid_response");
        return data;
      } catch (error) {
        if (!retryable || attempt === 1) throw error;
      } finally { clearTimeout(timer); }
      await new Promise(resolve => setTimeout(resolve, 500));
    }
  }
  function load(options = {}) {
    if (!loadRequest) {
      loadRequest = fetchMessages().finally(() => { loadRequest = null; });
    }
    return loadRequest.then(next => {
      const newest = latestMessageTime(next);
      if (!hasSeenBaseline) {
        seenAt = newest; hasSeenBaseline = true;
        if (newest > 0) storeSet(LS_SEEN_AT, String(newest));
      }
      const changed = renderedMessages !== JSON.stringify(next);
      messages = next;
      loaded = true;
      if (options.render !== false && changed && !replyOpen) render({ preserveFocus:true });
      if (options.markSeen) markSeen(); else updateUnread();
      return true;
    }).catch(() => {
      // A failed background check must not replace a working conversation.
      if (options.render !== false) {
        if (loaded) toast("暂时无法更新，已保留当前留言");
        else listEl.innerHTML = '<div class="gb-state">留言加载失败，请重试。<br><button type="button" class="gb-act" data-act="retry">重新加载</button></div>';
      }
      return false;
    });
  }

  // ===== 开关 =====
  let previousOverflow = "", previousGutter = "";
  function openModal() {
    if (overlay.classList.contains("open")) return;
    previousOverflow = document.body.style.overflow;
    previousGutter = document.documentElement.style.scrollbarGutter;
    document.documentElement.style.scrollbarGutter = "stable";
    overlay.classList.add("open");
    document.body.style.overflow = "hidden";
    if (loaded) { if (renderedMessages !== JSON.stringify(messages) && !replyOpen) render({ preserveFocus:true }); markSeen(); }
    else listEl.innerHTML = '<div class="gb-state">留言加载中…</div>';
    load({ markSeen: true });
    closeEl.focus({ preventScroll:true });
  }
  function closeModal() { overlay.classList.remove("open"); document.body.style.overflow = previousOverflow; document.documentElement.style.scrollbarGutter = previousGutter; fab.focus({ preventScroll:true }); }
  fab.addEventListener("click", openModal);
  // Explicit About-page deep link: open the existing guestbook after navigation.
  // Remove the query flag so refresh does not reopen the dialog unexpectedly.
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.get("guestbook") === "1") {
      url.searchParams.delete("guestbook");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
      openModal();
    }
  } catch {}

  closeEl.addEventListener("click", closeModal);
  overlay.addEventListener("click", e => { if (e.target === overlay) closeModal(); });
  let jobsSettled = !window.__jobsDataPromise;
  function refreshUnread() {
    if (jobsSettled && !document.hidden && !overlay.classList.contains("open")) load({ render: false });
  }
  if (window.__jobsDataPromise) {
    const ready = () => { jobsSettled = true; setTimeout(refreshUnread, 1800); };
    window.__jobsDataPromise.then(ready, ready);
  } else setTimeout(refreshUnread, 1800);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshUnread(); });
  overlay.addEventListener("keydown", e => {
    if (e.key !== "Tab" || !overlay.classList.contains("open")) return;
    const focusable = Array.from(overlay.querySelectorAll('button:not(:disabled), input:not(:disabled), textarea:not(:disabled), a[href]')).filter(el => el.getClientRects().length);
    if (!focusable.length) return;
    const first = focusable[0], last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && overlay.classList.contains("open")) closeModal(); });

  textEl.addEventListener("input", () => { countEl.textContent = textEl.value.length + " / 500"; });

  // ===== 发布新留言 =====
  formEl.addEventListener("submit", e => {
    e.preventDefault();
    const oldErr = actionsEl.querySelector(".gb-err"); if (oldErr) oldErr.remove();
    const text = textEl.value.trim();
    const name = nameEl.value.trim();
    if (!text) { textEl.focus(); return; }
    submitEl.disabled = true; submitEl.textContent = "发布中…";
    post("/", { name: name, text: text })
      .then(msg => {
        messages.unshift(msg); replyOpen = null; render();
        textEl.value = ""; nameEl.value = ""; countEl.textContent = "0 / 500";
      })
      .catch(() => {
        const err = document.createElement("span");
        err.className = "gb-err"; err.textContent = "发布失败，后台可能还没连通～";
        actionsEl.insertBefore(err, countEl);
      })
      .finally(() => { submitEl.disabled = false; submitEl.textContent = "发布留言"; });
  });

  window.addEventListener("online", () => { if (overlay.classList.contains("open")) load({ markSeen: true }); });

  // ===== 列表交互（事件委托）=====
  listEl.addEventListener("click", e => {
    const cancel = e.target.closest(".gb-rcancel");
    if (cancel) { replyOpen = null; render(); return; }
    const btn = e.target.closest("[data-act]");
    if (!btn) return;
    const act = btn.dataset.act, id = btn.dataset.id;
    if (act === "retry") { listEl.innerHTML = '<div class="gb-state">留言加载中…</div>'; load({ markSeen: true }); }
    else if (act === "like") doLike(id, btn);
    else if (act === "reply") { replyOpen = (replyOpen === id ? null : id); render(); }
    else if (act === "pin") doPin(id);
    else if (act === "del") doDelete(id);
  });
  listEl.addEventListener("submit", e => {
    const form = e.target.closest(".gb-rform");
    if (!form) return;
    e.preventDefault();
    const id = form.dataset.id;
    const text = form.querySelector(".gb-rtext").value.trim();
    const name = form.querySelector(".gb-rname").value.trim();
    if (!text) return;
    const sub = form.querySelector(".gb-rsubmit"); sub.disabled = true; sub.textContent = "…";
    post("/reply", { id: id, name: name, text: text })
      .then(res => {
        const m = findNode(messages, id);
        if (m) { if (!Array.isArray(m.replies)) m.replies = []; m.replies.push(res.reply); }
        replyOpen = null; render();
      })
      .catch(() => { sub.disabled = false; sub.textContent = "回复"; toast("回复失败，后台可能没连通～"); });
  });

  function doLike(id, btn) {
    const liked = likedSet.has(id);
    const m = findNode(messages, id);
    if (m) m.likes = Math.max(0, (Math.max(0,Number(m.likes)||0)) + (liked ? -1 : 1));
    if (liked) likedSet.delete(id); else likedSet.add(id);
    storeSet(LS_LIKES, JSON.stringify([...likedSet]));
    if (btn) {
      btn.classList.toggle("liked", !liked);
      const num = btn.querySelector(".gb-likenum"); if (num && m) num.textContent = m.likes;
      btn.classList.remove("pop"); void btn.offsetWidth; btn.classList.add("pop");
    }
    post("/like", { id: id, unlike: liked })
      .then(res => { if (m) { m.likes = res.likes; const n = listEl.querySelector('.gb-like[data-id="' + id + '"] .gb-likenum'); if (n) n.textContent = res.likes; } })
      .catch(() => {
        if (m) m.likes = Math.max(0, (Math.max(0,Number(m.likes)||0)) + (liked ? 1 : -1));
        if (liked) likedSet.add(id); else likedSet.delete(id);
        storeSet(LS_LIKES, JSON.stringify([...likedSet]));
        if (btn) {
          btn.classList.toggle("liked", liked);
          const num = btn.querySelector(".gb-likenum"); if (num && m) num.textContent = m.likes;
        }
        toast("点赞暂时没有同步，请稍后再试～");
      });
  }
  function doPin(id) {
    const m = findNode(messages, id); if (!m) return;
    post("/pin", { id: id, pinned: !m.pinned }, true)
      .then(res => { m.pinned = res.pinned; render(); })
      .catch(err => { if (String(err.message) === "401") adminFail(); else toast("操作失败～"); });
  }
  function doDelete(id) {
    if (!confirm("确定删除吗？子回复也会一并删除。")) return;
    post("/delete", { id: id }, true)
      .then(() => { messages = removeNode(messages, id); render(); })
      .catch(err => { if (String(err.message) === "401") adminFail(); else toast("删除失败～"); });
  }

  // ===== 管理员解锁（连点标题 3 次）=====
  let clicks = 0, clickTimer;
  titleEl.addEventListener("click", () => {
    clicks++; clearTimeout(clickTimer); clickTimer = setTimeout(() => clicks = 0, 600);
    if (clicks >= 3) { clicks = 0; adminPrompt(); }
  });
  function adminPrompt() {
    if (isAdmin) { if (confirm("退出管理员模式？")) { isAdmin = false; adminKey = ""; storeRemove(LS_ADMIN); render(); toast("已退出管理员模式"); } return; }
    const key = prompt("请输入管理员密码："); if (!key) return;
    fetch(API + "/verify", { method: "POST", headers: { "Content-Type": "application/json", "X-Admin-Key": key }, body: "{}" })
      .then(r => r.json())
      .then(res => { if (res && res.ok) { adminKey = key; isAdmin = true; storeSet(LS_ADMIN,key,true); render(); toast("已进入管理员模式"); } else { toast("密码错误"); } })
      .catch(() => toast("验证失败，后台可能没连通～"));
  }
  function adminFail() { isAdmin = false; adminKey = ""; storeRemove(LS_ADMIN); render(); toast("管理员身份已失效，请重新解锁"); }

  // ===== 左侧滚动定位条（第一根=顶部，之后每根对应一天）=====
  (function () {
    const jobsEl = document.getElementById("jobs");
    const nav = document.createElement("div");
    nav.className = "gb-scrollnav";
    nav.setAttribute("aria-hidden", "true");
    document.body.appendChild(nav);

    const desktopNav=matchMedia("(min-width:721px)");
    let targets = [];
    function toolbarH() { const t = document.querySelector(".toolbar"); return t ? t.getBoundingClientRect().height : 0; }
    function offset() { return toolbarH() + 14; }
    function scrollTop() { return document.scrollingElement ? document.scrollingElement.scrollTop : window.scrollY; }
    function scrollableBottom() { return window.innerHeight + scrollTop() >= document.documentElement.scrollHeight - 2; }
    function fitHeight(count) {
      const viewportMax = Math.max(44, window.innerHeight - 48);
      const desired = Math.max(44, (Math.max(1, count) - 1) * 12 + 24);
      nav.style.height = Math.min(720, viewportMax, desired) + "px";
    }

    function build() {
      if(!desktopNav.matches){targets=[];nav.classList.remove("ready");return;}
      const seenDays = new Set();
      const days = jobsEl ? Array.prototype.slice.call(jobsEl.querySelectorAll(".day")).filter(d => {
        if (d.style.display === "none" || seenDays.has(d.dataset.dayKey)) return false;
        seenDays.add(d.dataset.dayKey); return true;
      }) : [];
      if (!days.length) {
        targets = [];
        nav.innerHTML = "";
        nav.classList.remove("ready");
        return;
      }
      targets = [{ el: null, label: "顶部·总览" }].concat(days.map(d => {
        const dd = d.querySelector(".day-date");
        return { el: d, label: dd ? dd.textContent.trim() : "" };
      }));
      fitHeight(targets.length);
      const n = targets.length;
      nav.innerHTML = targets.map((t, i) => {
        const f = n > 1 ? i / (n - 1) : 0;
        const pos = (6 + f * 88).toFixed(2);
        return '<button class="gb-tick" type="button" tabindex="-1" data-i="' + i + '" style="top:' + pos + '%"><span class="gb-ticklabel">' + esc(t.label) + '</span></button>';
      }).join("");
      nav.classList.toggle("ready", targets.length > 1);
      update();
    }

    function buildPreview(data) {
      if (!desktopNav.matches || targets.length || !Array.isArray(data)) return;
      const keys = [...new Set(data.map(j => j && (j.firstSeen)).filter(Boolean).map(v => {
        return window.JobDates.key(v);
      }).filter(Boolean))].sort().reverse();
      if (!keys.length) return;
      targets = [{ el: null, label: "顶部·总览" }].concat(keys.map(key => ({ el: null, label: window.JobDates.fullDay(key,{weekday:true}) })));
      fitHeight(targets.length);
      const n = targets.length;
      nav.innerHTML = targets.map((t, i) => {
        const f = n > 1 ? i / (n - 1) : 0;
        const pos = (3 + f * 94).toFixed(2);
        return '<button class="gb-tick" type="button" tabindex="-1" data-i="' + i + '" style="top:' + pos + '%"><span class="gb-ticklabel">' + esc(t.label) + '</span></button>';
      }).join("");
      nav.classList.add("ready");
    }

    function update() {
      if (!desktopNav.matches || !targets.length) return;
      const off = offset();
      let active = 0;
      const view=jobsEl?._jobView;
      if(view){const key=view.activeDay();active=Math.max(0,targets.findIndex(t=>t.el?.dataset.dayKey===key));}
      for (let i = 1; !view && i < targets.length; i++) {
        const el = targets[i].el || (targets[i].label && jobsEl && jobsEl.querySelector('.day[data-day-key="' + targets[i].label + '"]'));
        if (el) targets[i].el = el;
        if (!el) continue;
        if (el.getBoundingClientRect().top - off <= 1) active = i; else break;
      }
      if (scrollableBottom()) active = targets.length - 1;
      const ticks = nav.children;
      for (let i = 0; i < ticks.length; i++) {
        ticks[i].classList.toggle("on", i <= active);
        ticks[i].classList.toggle("cur", i === active);
      }
    }

    nav.addEventListener("click", e => {
      const t = e.target.closest(".gb-tick"); if (!t) return;
      const i = +t.dataset.i;
      const tgt = targets[i];
      const el = tgt && (tgt.el || (tgt.label && jobsEl && jobsEl.querySelector('.day[data-day-key="' + tgt.label + '"]')));
      if (el) tgt.el = el;
      if (!tgt || (!el && i === 0)) { window.scrollTo({ top: 0, behavior: "smooth" }); return; }
      if (!el) return;
      if(jobsEl?._jobView){jobsEl._jobView.scrollToDay(el.dataset.dayKey);return;}
      const y = scrollTop() + el.getBoundingClientRect().top - offset();
      window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
    });

    let raf = 0;
    function scheduleUpdate() {
      if (!desktopNav.matches || raf) return;
      raf = requestAnimationFrame(() => { raf = 0; update(); });
    }
    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    document.addEventListener("scroll", scheduleUpdate, { passive: true, capture: true });
    document.scrollingElement?.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate);
    window.addEventListener("load", scheduleUpdate, { once: true });
    // Filtering can run several times while the user is typing. Rebuilding
    // the scroll navigation synchronously on every keystroke adds a second
    // full DOM pass on top of the job-card filter. Coalesce it into one frame.
    let buildRaf = 0;
    const scheduleBuild = () => {
      if (buildRaf) return;
      buildRaf = requestAnimationFrame(() => { buildRaf = 0; build(); });
    };
    desktopNav.addEventListener("change",scheduleBuild);
    document.addEventListener("jobsfilterchange", scheduleBuild);
    if (window.__jobsDataPromise) window.__jobsDataPromise.then(buildPreview).catch(() => {});

    build();
    scheduleUpdate();
  })();
})();
