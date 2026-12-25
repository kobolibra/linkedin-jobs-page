/* Public feedback dialog. Its ordinary link remains useful before JS loads. */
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
  const css = `@layer components {
  @keyframes gbFadeUp { from { opacity:0; transform:translateY(6px);} to { opacity:1; transform:none;} }
  @keyframes gbPop { 0%{transform:scale(1)} 40%{transform:scale(1.4)} 100%{transform:scale(1)} }
  [data-open-guestbook][data-unread]::after{content:attr(data-unread);font:650 .7rem var(--mono);color:var(--nj-accent);margin-inline-start:.4rem}
  .gb-modal button:focus-visible{outline:2px solid var(--nj-accent);outline-offset:3px}
  .gb-notice{padding:12px 14px;margin:0 0 16px;background:var(--surface-2);border-inline-start:3px solid var(--nj-accent);color:var(--h-body);font:400 13px/1.55 var(--sans)}
  .gb-notice strong,.gb-label{display:block;color:var(--h-ink);font:650 13px/1.5 var(--sans);margin-bottom:4px}
  .gb-label{margin:10px 0 5px}
  .gb-overlay { position:fixed; inset:0; z-index:200; display:flex; align-items:center; justify-content:center; padding:20px; background:rgba(8,16,28,.46); backdrop-filter:blur(4px); opacity:0; pointer-events:none; transition:opacity .25s; }
  .gb-overlay.open { opacity:1; pointer-events:auto; }
  .gb-modal { position:relative; width:100%; max-width:480px; max-height:min(680px,84vh); max-height:min(680px,84dvh); display:flex; flex-direction:column; background:var(--surface); border:1px solid var(--line); border-radius:12px; box-shadow:0 16px 64px rgba(0,0,0,.24); transform:translateY(6px); transition:transform .18s ease-out; overflow:hidden; }
  .gb-overlay.open .gb-modal { transform:none; }
  .gb-head { display:flex; align-items:flex-start; gap:12px; padding:20px 22px 16px; border-bottom:1px solid var(--line); }
  .gb-head h2 { font-family:var(--h-serif); font-size:25px; font-weight:400; letter-spacing:-.02em; color:var(--h-ink); margin:0; user-select:none; }
  .gb-sub { display:block; font:400 13px/1.5 var(--sans); color:var(--h-muted); margin-top:4px; }
  .gb-close { margin-left:auto; flex:none; width:30px; height:30px; display:grid; place-items:center; border:1px solid var(--line); border-radius:8px; background:var(--surface-2); color:var(--ink-soft); font-size:17px; line-height:1; cursor:pointer; transition:background .15s,color .15s; }
  .gb-close:hover { background:var(--line); color:var(--ink); }
  .gb-body { flex:0 1 auto; min-height:0; padding:18px 22px 22px; overflow-y:auto; scrollbar-gutter:stable; overscroll-behavior:contain; overflow-anchor:none; }
  .gb-form { margin-bottom:20px; }
  .gb-name { width:100%; display:block; padding:9px 12px; border:1px solid var(--line-strong); border-radius:9px; background:var(--surface-2); font-size:14px; color:var(--ink); font-family:var(--sans); margin-bottom:10px; }
  .gb-text { width:100%; min-height:80px; resize:vertical; display:block; padding:10px 12px; border:1px solid var(--line-strong); border-radius:9px; background:var(--surface-2); font-size:14px; color:var(--ink); font-family:var(--sans); line-height:1.55; }
  .gb-name:focus, .gb-text:focus { outline:none; border-color:var(--gold); box-shadow:0 0 0 3px color-mix(in srgb,var(--gold) 18%,transparent); }
  .gb-modal .gb-close { width:40px; height:40px; border:none; background:transparent; color:var(--h-body); font-size:21px; }
  .gb-modal .gb-close:hover { background:var(--h-control); }
  .gb-modal :is(.gb-name,.gb-text)::placeholder { color:var(--h-muted); opacity:1; }
  .gb-modal :is(.gb-name,.gb-text):focus-visible { outline:2px solid var(--nj-accent); outline-offset:1px; box-shadow:none; }
  .gb-actions { display:flex; flex-wrap:wrap; align-items:center; gap:14px; margin-top:10px; }
  .gb-count { font-family:var(--mono); font-size:11px; color:var(--ink-faint); margin-right:auto; font-variant-numeric:tabular-nums; }
  .gb-err { flex-basis:100%; color:var(--h-down); font-size:12px; margin-right:auto; }
  .gb-submit { font-family:var(--sans); font-size:13px; font-weight:650; color:var(--nj-on-action); background:var(--nj-action); border:0; border-radius:6px; padding:10px 18px; cursor:pointer; transition:opacity .15s; }
  .gb-modal .gb-submit { min-height:42px; }
  .gb-submit:hover { opacity:.9; }
  .gb-submit:disabled { opacity:.5; cursor:default; transform:none; }
  .gb-list { display:flex; flex-direction:column; }
  .gb-msg { position:relative; padding:14px 2px; border-bottom:1px solid var(--line); }
  .gb-msg:last-child { border-bottom:0; }
  .gb-pin { display:inline-block; font-family:var(--mono); font-size:10px; letter-spacing:.08em; color:var(--gold-deep,#806238); background:var(--accent-soft); border-radius:5px; padding:2px 7px; margin-bottom:6px; }
  .gb-meta { display:flex; flex-wrap:wrap; align-items:baseline; gap:10px; }
  .gb-mname { overflow-wrap:anywhere; font-size:14px; font-weight:650; color:var(--ink); }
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
  .gb-replies .gb-replies { margin-left:0; padding-left:8px; }
  .gb-replies .gb-replies .gb-replies { padding-left:0; border:none; }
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
  .gb-state { text-align:center; padding:14px 0; color:var(--h-muted); font-size:13px; }
  .gb-toast { position:absolute; left:50%; bottom:16px; transform:translateX(-50%); background:var(--navy); color:var(--surface); font-size:12.5px; padding:8px 16px; border-radius:8px; box-shadow:var(--shadow-strong,0 10px 28px rgba(0,0,0,.2)); opacity:0; transition:opacity .25s; pointer-events:none; z-index:5; width:max-content; max-width:calc(100% - 24px); overflow-wrap:anywhere; }
  .gb-toast.show { opacity:1; }
  @media (max-width:480px){
    .gb-overlay { padding:0; align-items:flex-end; }
    .gb-modal {max-width:none;max-height:92dvh;border-radius:16px 16px 0 0;padding-bottom:env(safe-area-inset-bottom)}
    .gb-modal::before{content:"";display:block;flex:none;margin:8px auto 0;width:36px;height:3px;background:var(--line-strong);border-radius:2px}
    .gb-head { padding:16px; }
    .gb-body { padding:14px 16px 16px; scrollbar-gutter:auto; }
    .gb-form { margin-bottom:12px; }
    .gb-modal :is(input,textarea) { font-size:16px; }
    .gb-modal :is(input,textarea)::placeholder { font-size:13px; }
    .gb-close { width:36px; height:36px; }
    .gb-replies { margin-left:4px; padding-left:8px; }
  }
  /* Scene 30, original approved form geometry: 510 × 542 desktop;
     mobile full-width sheet, naturally scrollable for real message lists. */
  .gb-overlay{
    --gb-paper:#fff;--gb-ink:#132944;--gb-muted:#516176;
    --gb-line:#c7cdd2;--gb-accent:#334eac;--gb-tint:#e9eef9;
    --gb-on-accent:#fff; background:rgba(29,43,64,.32);backdrop-filter:blur(3px)
  }
  [data-theme="dark"] .gb-overlay{
    --gb-paper:#1a2b3a;--gb-ink:#f0f4f8;--gb-muted:#afbdce;
    --gb-line:#516579;--gb-accent:#bad6eb;--gb-tint:#263b53;--gb-on-accent:#132333
  }
  .gb-modal{max-width:510px;border:0;background:var(--gb-paper);color:var(--gb-ink);box-shadow:none;border-radius:12px}
  .gb-head{padding:25px 30px 17px;border:0;align-items:center}
  .gb-head h2:focus{outline:none}
  .gb-head h2{font:400 29px/1.25 var(--h-serif,var(--serif));color:var(--gb-ink);letter-spacing:-.035em}
  .gb-modal .gb-close{height:36px;width:36px;color:var(--gb-ink);margin-right:-8px;border-radius:6px;font-size:25px;font-weight:300}
  .gb-modal button:focus-visible{outline-color:var(--gb-accent)}
  .gb-body{padding:0 30px 28px;scrollbar-gutter:auto}
  .gb-notice{background:var(--gb-tint);border:0;border-radius:6px;margin:0 0 21px;padding:18px 17px;color:var(--gb-muted);font:400 13px/1.55 var(--sans)}
  .gb-notice strong{color:var(--gb-ink);font:650 14px/1.4 var(--sans);margin-bottom:6px}
  .gb-label{margin:0 0 7px;color:var(--gb-ink);font:600 13px/1.35 var(--sans)}
  .gb-name,.gb-text{border-color:var(--gb-line);background:var(--gb-paper);border-radius:5px;color:var(--gb-ink);font:400 13px/1.5 var(--sans);padding:11px 12px}
  .gb-name{height:44px;margin-bottom:20px}
  .gb-text{min-height:74px;height:74px;resize:vertical;padding-top:25px}
  .gb-modal :is(.gb-name,.gb-text)::placeholder{color:var(--gb-muted)}
  .gb-modal :is(.gb-name,.gb-text):focus-visible{outline-color:var(--gb-accent)}
  .gb-actions{margin-top:20px}
  .gb-count{font:400 13px/1.5 var(--sans);color:var(--gb-muted)}
  .gb-modal .gb-submit{min-height:44px;padding:0 17px;background:var(--gb-accent);color:var(--gb-on-accent);font-weight:550}
  .gb-form{margin-bottom:20px}
  .gb-list{border-top:1px solid var(--gb-line);padding-top:7px}
  .gb-state{text-align:left;padding:14px 0 0;color:var(--gb-muted);font-size:13px}
  @media(max-width:480px){
    .gb-overlay{padding:0}
    .gb-modal{max-width:none;border-radius:20px 20px 0 0;max-height:94dvh}
    .gb-modal::before{width:42px;height:4px;margin:12px auto 0;background:var(--gb-line)}
    .gb-head{padding:14px 20px 16px}
    .gb-head h2{font-size:26px}
    .gb-body{padding:0 20px 26px}
    .gb-notice{padding:17.5px 17px;margin:0 0 17px}
    .gb-name,.gb-text{font-size:16px}
    .gb-name{margin-bottom:17px}
    .gb-actions{margin-top:17px}
    .gb-modal .gb-submit{min-height:46px}
    .gb-form{margin-bottom:17px}
    .gb-state{padding:10px 0 0}
  }
  @media (prefers-reduced-motion:reduce){
    .gb-overlay,.gb-modal,.gb-toast { transition:none; }
    .gb-like.pop svg { animation:none; }
  }
  [data-theme="dark"] .gb-toast { background:var(--gold); color:var(--navy); }
  }
  @layer utilities { .gb-modal #gbTitle[tabindex="-1"]:focus-visible { outline:none; } }
  `;
  const style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);

  const HEART = '<svg viewBox="0 0 24 24"><path d="M12 20.3l-1.45-1.32C5.4 14.24 2 11.15 2 7.4 2 4.9 3.98 3 6.5 3c1.74 0 3.41.81 4.5 2.09C12.09 3.81 13.76 3 15.5 3 18.02 3 20 4.9 20 7.4c0 3.75-3.4 6.84-8.55 11.58L12 20.3z"/></svg>';

  // ===== 弹窗 =====
  const overlay = document.createElement("div");
  overlay.className = "gb-overlay";
  overlay.inert = true;
  overlay.innerHTML =
    '<div class="gb-modal" role="dialog" aria-modal="true" aria-labelledby="gbTitle" aria-describedby="gbNotice">' +
      '<div class="gb-head"><div><h2 id="gbTitle" tabindex="-1">Public feedback</h2></div>' +
        '<button class="gb-close" id="gbClose" type="button" aria-label="关闭">&times;</button></div>' +
      '<div class="gb-body">' +
        '<div class="gb-notice" id="gbNotice"><span>Everyone can read these messages. Leave out contact details and other personal information.</span></div>' +
        '<form class="gb-form" id="gbForm">' +
          '<label for="gbName" class="gb-label">Name · optional</label><input class="gb-name" id="gbName" type="text" aria-label="留言昵称" placeholder="Anonymous" maxlength="40" autocomplete="off" />' +
          '<label for="gbText" class="gb-label">Message</label><textarea class="gb-text" id="gbText" aria-label="留言内容" placeholder="Write your feedback" maxlength="500"></textarea>' +
          '<div class="gb-actions"><span class="gb-count" id="gbCount">0 / 500</span><button type="submit" class="gb-submit" id="gbSubmit">Post publicly</button></div>' +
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
  let opener = null;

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
    const count = ownerAlertsEnabled && hasSeenBaseline && !overlay.classList.contains("open")
      ? messageTimes(messages).filter(time => time > seenAt).length : 0;
    for (const trigger of document.querySelectorAll('[data-open-guestbook]')) {
      trigger.setAttribute('aria-haspopup','dialog');
      if (count) {
        trigger.dataset.unread = count > 99 ? '99+' : String(count);
        trigger.setAttribute("aria-label", "留言，有 " + count + " 条新留言");
      } else {
        delete trigger.dataset.unread;
        trigger.removeAttribute('aria-label');
      }
    }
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
      '<div class="gb-ractions"><button type="button" class="gb-rcancel">取消</button><button type="submit" class="gb-rsubmit">Reply publicly</button></div>' +
      '</form>';
  }
  function replyNodeHTML(r) {
    const liked = likedSet.has(r.id);
    const replies = Array.isArray(r.replies) ? r.replies : [];
    let inner = replies.map(replyNodeHTML).join("");
    if (replyOpen === r.id) inner += replyFormHTML(r.id);
    return '<div class="gb-reply" data-id="' + esc(r.id) + '">' +
      '<span class="gb-mname"' + (r.name ? " data-author" : "") + '>' + esc(r.name || "匿名") + '</span> ' +
      '<span class="gb-mtime">' + esc(fmtTime(r.time)) + '</span>' +
      '<div class="gb-mtext">' + esc(r.text) + '</div>' +
      '<div class="gb-tools">' +
        '<button class="gb-act gb-small gb-like' + (liked ? ' liked' : '') + '" data-act="like" aria-pressed="' + liked + '" aria-label="点赞" data-id="' + esc(r.id) + '">' + HEART + '<span class="gb-likenum">' + (Math.max(0,Number(r.likes)||0)) + '</span></button>' +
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
      '<div class="gb-meta"><span class="gb-mname"' + (m.name ? " data-author" : "") + '>' + esc(m.name || "匿名") + '</span><span class="gb-mtime">' + esc(fmtTime(m.time)) + '</span></div>' +
      '<div class="gb-mtext">' + esc(m.text) + '</div>' +
      '<div class="gb-tools">' +
        '<button class="gb-act gb-like' + (liked ? ' liked' : '') + '" data-act="like" aria-pressed="' + liked + '" aria-label="点赞" data-id="' + esc(m.id) + '">' + HEART + '<span class="gb-likenum">' + (Math.max(0,Number(m.likes)||0)) + '</span></button>' +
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
    if (!list.length) { listEl.innerHTML = '<div class="gb-state">还没有留言</div>'; return; }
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
        else listEl.innerHTML = '<div class="gb-state">留言加载失败，请重试。<br><button type="button" class="gb-act" data-act="retry">重新加载留言</button></div>';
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
    document.documentElement.style.scrollbarGutter = "auto";
    overlay.inert = false;
    overlay.classList.add("open");
    window.NJLayers?.track(overlay,opener,closeModal);
    document.body.style.overflow = "hidden";
    if (loaded) { if (renderedMessages !== JSON.stringify(messages) && !replyOpen) render({ preserveFocus:true }); markSeen(); }
    else listEl.innerHTML = '<div class="gb-state">留言加载中…</div>';
    load({ markSeen: true });
    titleEl.focus({ preventScroll:true });
  }
  function closeModal() {
    if(!overlay.classList.contains("open"))return;
    overlay.inert = true; overlay.classList.remove("open");
    window.NJLayers?.dismissNode(overlay);
    document.body.style.overflow = previousOverflow;
    document.documentElement.style.scrollbarGutter = previousGutter;
    const link = opener?.isConnected ? opener : document.querySelector('[data-open-guestbook]');
    const focusTarget = link?.getClientRects().length ? link : link?.closest('details')?.querySelector('summary');
    (focusTarget || document.querySelector('.nj-brand, .nj-about-link'))?.focus({preventScroll:true});
    opener = null;
  }
  document.addEventListener('click', event => {
    const target = event.target.closest?.('[data-open-guestbook]');
    if (!target || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault(); opener = target;
    const menu = target.closest('details'); if (menu) menu.open = false;
    openModal();
  });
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
    if (ownerAlertsEnabled && jobsSettled && !document.hidden && !overlay.classList.contains("open")) load({ render: false });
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
    if (e.shiftKey && (document.activeElement === first || document.activeElement === titleEl)) { e.preventDefault(); last.focus(); }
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
      .finally(() => { submitEl.disabled = false; submitEl.textContent = "Post publicly"; });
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
      .catch(() => { sub.disabled = false; sub.textContent = "Reply publicly"; toast("回复失败，后台可能没连通～"); });
  });

  function doLike(id, btn) {
    const liked = likedSet.has(id);
    const m = findNode(messages, id);
    if (m) m.likes = Math.max(0, (Math.max(0,Number(m.likes)||0)) + (liked ? -1 : 1));
    if (liked) likedSet.delete(id); else likedSet.add(id);
    storeSet(LS_LIKES, JSON.stringify([...likedSet]));
    if (btn) {
      btn.classList.toggle("liked", !liked);
      btn.setAttribute("aria-pressed", String(!liked));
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
          btn.setAttribute("aria-pressed", String(liked));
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
    if (!confirm(window.translateUI?.("确定删除吗？子回复也会一并删除。") ?? "确定删除吗？子回复也会一并删除。")) return;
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
    if (isAdmin) { if (confirm(window.translateUI?.("退出管理员模式？") ?? "退出管理员模式？")) { isAdmin = false; adminKey = ""; storeRemove(LS_ADMIN); render(); toast("已退出管理员模式"); } return; }
    const key = prompt(window.translateUI?.("请输入管理员密码：") ?? "请输入管理员密码："); if (!key) return;
    fetch(API + "/verify", { method: "POST", headers: { "Content-Type": "application/json", "X-Admin-Key": key }, body: "{}" })
      .then(r => r.json())
      .then(res => { if (res && res.ok) { adminKey = key; isAdmin = true; storeSet(LS_ADMIN,key,true); render(); toast("已进入管理员模式"); } else { toast("密码错误"); } })
      .catch(() => toast("验证失败，后台可能没连通～"));
  }
  function adminFail() { isAdmin = false; adminKey = ""; storeRemove(LS_ADMIN); render(); toast("管理员身份已失效，请重新解锁"); }

})();
