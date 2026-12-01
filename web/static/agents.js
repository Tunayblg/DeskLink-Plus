/* The agents' office: a 2D isometric picture of the agent company.
 *
 * One file serves the phone panel and the PC dashboard. It draws from a snapshot
 * {ok, ov: overview, ev: events} and sends short text commands through a transport:
 *   transport.send(text) -> true when the command left.
 * All dynamic text goes in with textContent / canvas fillText, never innerHTML.
 * ES5 style on purpose: old phones (iOS 15) must run it too.
 */
(function () {
  "use strict";

  var STR = {
    en: {
      title: "Agents", online: "Agent company online", offline: "Agent company offline",
      offlineHint: "Start it on the PC (python ana.py).", spend: "Today", feed: "Activity",
      devOffice: "Code", devDesc: "The coding assistant on this PC (read from its own session logs).", devTokens: "tokens today", devReplies: "replies (5 h)", powerOn: "Start", powerOff: "Stop", stopAgent: "Stop this agent", stopShort: "Stop", powerWait: "…", offlineHintPower: "Tap Start to wake the agents.",
      placeholder: "Command for the agents…", send: "Send", sleeping: "asleep", working: "working",
      soon: "not ready yet", runs: "runs today", cost: "cost", limit: "limit", model: "model",
      noEvents: "Nothing yet. Idle agents cost nothing.", started: "started", done: "done",
      failed: "failed", limitHit: "limit reached", cmd: "command", unavailable: "Could not reach the agents.",
      timeout: "No answer yet. Check again later.", tokens: "tokens", close: "Close", queue: "queued",
      scan: "daily scan", on: "on", off: "off", last: "last", doing: "Now", overview: "Overview",
      justNow: "just now", secShort: "s", minShort: " min", tabAgents: "Agents", tabFeed: "Activity", tabConsole: "Console",
      consoleSub: "Send commands to your agents",
      agentsWord: "agents", activeWord: "working", planWord: "plan", dryRun: "preview",
      hintConsole: "Type a command for your agents, or pick a shortcut below.",
      chipCost: "Cost", chipAgents: "Agents", chipReport: "Report", chipAnalyze: "Analyze", chipScan: "Scan", chipPlan: "Plan"
    },
    tr: {
      title: "Ajanlar", online: "Ajan şirketi bağlı", offline: "Ajan şirketi çevrimdışı",
      offlineHint: "PC'de başlat (python ana.py).", spend: "Bugün", feed: "Hareketler",
      devOffice: "Kod", devDesc: "Bu bilgisayardaki kodlama asistanı (kendi oturum kayıtlarından okunur).", devTokens: "bugünkü token", devReplies: "cevap (5 sa)", powerOn: "Başlat", powerOff: "Kapat", stopAgent: "Ajanı durdur", stopShort: "Durdur", powerWait: "…", offlineHintPower: "Ajanları uyandırmak için Başlat'a dokun.",
      placeholder: "Ajanlara komut…", send: "Gönder", sleeping: "uyuyor", working: "çalışıyor",
      soon: "henüz hazır değil", runs: "bugün koşu", cost: "maliyet", limit: "sınır", model: "model",
      noEvents: "Henüz bir şey yok. Boştaki ajan harcamaz.", started: "başladı", done: "bitti",
      failed: "hata", limitHit: "limit doldu", cmd: "komut", unavailable: "Ajanlara ulaşılamadı.",
      timeout: "Henüz cevap yok. Sonra tekrar bak.", tokens: "token", close: "Kapat", queue: "kuyrukta",
      scan: "günlük tarama", on: "açık", off: "kapalı", last: "son", doing: "Şimdi", overview: "Genel bakış",
      justNow: "az önce", secShort: " sn", minShort: " dk", tabAgents: "Ajanlar", tabFeed: "Akış", tabConsole: "Konsol",
      consoleSub: "Ajanlara komut gönder",
      agentsWord: "ajan", activeWord: "çalışıyor", planWord: "plan", dryRun: "kuru",
      hintConsole: "Ajanlara bir komut yaz ya da aşağıdan bir kısayol seç.",
      chipCost: "Maliyet", chipAgents: "Ajanlar", chipReport: "Rapor", chipAnalyze: "Analiz", chipScan: "Tarama", chipPlan: "Plan"
    }
  };
  var lang = String((typeof navigator !== "undefined" && navigator.language) || "en").slice(0, 2) === "tr" ? "tr" : "en";
  function t(k) { return (STR[lang] && STR[lang][k]) || STR.en[k] || k; }

  // What a working agent is doing, from the tool it uses (the agent company reports arac/hedef; unknown tools show their name).
  var ACT = {
    en: { WebSearch: ["searching", "searching the web"], WebFetch: ["fetching", "reading a web page"], Read: ["reading", "reading a file"],
          Grep: ["scanning", "scanning files"], Glob: ["scanning", "listing files"], Bash: ["command", "running a command"],
          Write: ["writing", "writing a file"], Edit: ["editing", "editing a file"] },
    tr: { WebSearch: ["arıyor", "web'de arıyor"], WebFetch: ["sayfa", "web sayfası okuyor"], Read: ["okuyor", "dosya okuyor"],
          Grep: ["tarıyor", "dosyaları tarıyor"], Glob: ["tarıyor", "dosyaları listeliyor"], Bash: ["komut", "komut çalıştırıyor"],
          Write: ["yazıyor", "dosya yazıyor"], Edit: ["düzenliyor", "dosya düzenliyor"] }
  };
  function actShort(arac) { var a = ACT[lang] && ACT[lang][arac]; return a ? a[0] : String(arac || "").slice(0, 12); }
  function actLong(arac) { var a = ACT[lang] && ACT[lang][arac]; return a ? a[1] : String(arac || ""); }

  var PALETTE = ["#f2a65a", "#7aa2f7", "#9ece6a", "#bb9af7", "#f7768e", "#7dcfff"];
  var FLOORS = [["#3a4a82", "#334275"], ["#6a4180", "#5d3872"], ["#2f6e60", "#295f53"], ["#7a5a2e", "#6b4f28"], ["#2f5f78", "#295469"], ["#7a3a4c", "#6a3243"]];
  var TW = 64, TH = 32, SLAB = 12, DESK_STEP = 2.5;
  var ST = { root: null, canvas: null, ctx: null, transport: null, snap: null, active: false, raf: 0, lastDraw: 0,
    layout: null, layoutKey: "", hits: [], selected: "", w: 0, h: 0, dpr: 1, scale: 1, ox: 0, oy: 0,
    cam: null, camT: 0, focusP: 0, focusOfis: "", animating: false,
    rows: {}, rosterKey: "", colors: {}, tab: "ajanlar", pendingN: 0, typingTimer: 0, consoleOpen: false,   // the side panel and the console layer   // the camera: eased towards the selected agent's office
    shown: {}, reduced: false };

  // ---- small helpers ---------------------------------------------------
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function iso(gx, gy, gz) { return { x: (gx - gy) * TW / 2, y: (gx + gy) * TH / 2 - (gz || 0) }; }
  function money(v) { v = Number(v) || 0; return "$" + (v >= 1 ? v.toFixed(2) : v.toFixed(4)); }
  function shade(hex, f) {
    var n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    function c(x) { return Math.max(0, Math.min(255, Math.round(x * f))); }
    return "rgb(" + c(r) + "," + c(g) + "," + c(b) + ")";
  }
  function hexA(hex, a) {
    var n = parseInt(String(hex).slice(1), 16);
    return "rgba(" + (n >> 16) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + a.toFixed(3) + ")";
  }
  function poly(ctx, pts, fill, stroke) {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke(); }
  }
  // An isometric box: base corner (gx,gy,gz), size w (x) by d (y), height h.
  function box(ctx, gx, gy, gz, w, d, h, color) {
    var A = iso(gx, gy, gz + h), B = iso(gx + w, gy, gz + h), C = iso(gx + w, gy + d, gz + h), D = iso(gx, gy + d, gz + h);
    var b2 = iso(gx + w, gy, gz), c2 = iso(gx + w, gy + d, gz), d2 = iso(gx, gy + d, gz);
    poly(ctx, [D, C, c2, d2], shade(color, 0.72));   // the side that faces left
    poly(ctx, [B, C, c2, b2], shade(color, 0.55));   // the side that faces right
    poly(ctx, [A, B, C, D], shade(color, 1));        // the top
  }
  function round(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  // ---- layout ----------------------------------------------------------
  // Offices are platforms; the first one sits on top, the others in a row below it.
  // The offices are placed in screen space (so they never overlap), then converted back to tiles:
  // the first office on top, the rest in rows of up to three below it.
  function buildLayout(ov, perRow) {
    var offices = (ov.ofisler || []).map(function (o, i) {
      var members = (ov.ajanlar || []).filter(function (a) { return a.ofis === o.id; });
      var w = Math.max(3, Math.ceil(0.7 + members.length * DESK_STEP + 0.3));
      return { id: o.id, name: o.ad || o.id, members: members, w: w, d: 4, color: FLOORS[i % FLOORS.length], gx: 0, gy: 0,
        sw: (w + 4) * TW / 2, sh: (w + 4) * TH / 2, cx: 0, cy: 0 };
    }).filter(function (o) { return o.members.length > 0; });
    if (!offices.length) return { offices: [], box: null };
    var rows = [[offices[0]]], rest = offices.slice(1);
    while (rest.length) rows.push(rest.splice(0, perRow || 3));
    var GAP = 28, WALL = 118, y = 0, prev = null;
    rows.forEach(function (row) {
      var total = row.reduce(function (s, o) { return s + o.sw; }, 0) + GAP * (row.length - 1), x = -total / 2;
      row.forEach(function (o) { o.cx = x + o.sw / 2; x += o.sw + GAP; });
      if (prev) {
        // the smallest vertical distance at which diamonds with these widths and offsets do not overlap
        var need = 0;
        prev.forEach(function (a) {
          row.forEach(function (b) {
            var half = (a.sw + b.sw) / 2, dx = Math.abs(a.cx - b.cx), f = Math.max(0, 1 - dx / half);
            need = Math.max(need, f * (a.sh + b.sh) / 2);
          });
        });
        y += need + WALL;
      }
      row.forEach(function (o) { o.cy = y; });
      prev = row;
    });
    var minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    offices.forEach(function (o) {
      // the platform's centre (cx, cy) -> its back corner in tiles
      var mx = o.cx / TW + o.cy / TH, my = o.cy / TH - o.cx / TW;
      o.gx = mx - o.w / 2; o.gy = my - o.d / 2;
      [[0, 0, 70], [o.w, 0, 70], [o.w, o.d, -SLAB - 4], [0, o.d, -SLAB - 4], [0, 0, -SLAB], [o.w, 0, -SLAB], [0, o.d, 0]].forEach(function (c) {
        var p = iso(o.gx + c[0], o.gy + c[1], c[2]);
        minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
      });
    });
    return { offices: offices, box: { minX: minX - 34, maxX: maxX + 34, minY: minY - 44, maxY: maxY + 62 } };
  }
  // A tall picture gets rows of two rooms (bigger rooms); a wide one rows of three.
  function perRowFor(ov) { return (ov.ofisler || []).length >= 4 && ST.w / Math.max(1, ST.h) < 0.95 ? 2 : 3; }
  function layoutKey(ov) {
    return perRowFor(ov) + "#" + (ov.ofisler || []).map(function (o) { return o.id; }).join(",") + "|" +
      (ov.ajanlar || []).map(function (a) { return a.id + ":" + a.ofis; }).join(",");
  }

  // ---- drawing ---------------------------------------------------------
  function agentState(a, now) {
    if (!a.hazir) return "soon";
    if (a.durum === "calisiyor") return "work";
    var recentFail = (a.son === "hata" || a.son === "limit") && a.durum_ts && (now / 1000 - a.durum_ts) < 600;
    return recentFail ? "fail" : "sleep";
  }

  // ---- the room: walls, windows, shelves, plants, rug --------------------
  // Flat pictures on a wall are drawn in the wall's own coordinates (1 unit = 1 px along the wall, z up).
  function onWallY(ctx, gx, gy, fn) { var p = iso(gx, gy, 0); ctx.save(); ctx.transform(1, 0.5, 0, -1, p.x, p.y); fn(); ctx.restore(); }
  function onWallX(ctx, gx, gy, fn) { var p = iso(gx, gy, 0); ctx.save(); ctx.transform(-1, 0.5, 0, -1, p.x, p.y); fn(); ctx.restore(); }
  function rect(ctx, x, y, w, h, fill) { ctx.fillStyle = fill; ctx.fillRect(x, y, w, h); }
  function seeded(n) { var x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

  function skyColors(hour) {
    if (hour >= 7 && hour < 17) return ["#6cb8f5", "#cfeaff", false];
    if ((hour >= 5 && hour < 7) || (hour >= 17 && hour < 20)) return ["#3b3f87", "#f2a173", false];
    return ["#070b1f", "#1a2a5e", true];
  }

  function drawWindow(ctx, u, hour, tm) {
    var sky = skyColors(hour), g = ctx.createLinearGradient(0, 40, 0, 16);
    g.addColorStop(0, sky[1]); g.addColorStop(1, sky[0]);
    rect(ctx, u, 16, 40, 24, "#cdd5ea");
    ctx.fillStyle = g; ctx.fillRect(u + 2, 18, 36, 20);
    if (sky[2]) {
      ctx.fillStyle = "#fff6c9"; ctx.beginPath(); ctx.arc(u + 28, 29, 3.6, 0, 6.283); ctx.fill();
      ctx.fillStyle = "#0e1740"; ctx.beginPath(); ctx.arc(u + 29.6, 28.2, 3.2, 0, 6.283); ctx.fill();
      for (var i = 0; i < 5; i++) { ctx.fillStyle = "rgba(255,255,255," + (0.4 + 0.5 * Math.abs(Math.sin(tm * 0.8 + i))).toFixed(2) + ")"; ctx.fillRect(u + 5 + seeded(i + u) * 18, 20 + seeded(i * 3 + u) * 14, 1.4, 1.4); }
    } else {
      ctx.fillStyle = "rgba(255,255,255,.85)"; ctx.beginPath(); ctx.arc(u + 12 + Math.sin(tm * 0.1) * 3, 30, 4, 0, 6.283); ctx.arc(u + 17 + Math.sin(tm * 0.1) * 3, 31, 5, 0, 6.283); ctx.arc(u + 22 + Math.sin(tm * 0.1) * 3, 30, 3.6, 0, 6.283); ctx.fill();
    }
    ctx.fillStyle = "#cdd5ea"; ctx.fillRect(u + 19, 18, 2, 20); ctx.fillRect(u + 2, 27, 36, 2);
    rect(ctx, u - 2, 14, 44, 3, "#aab3cc");
  }

  function drawClock(ctx, u, now) {
    var d = new Date(now), h = (d.getHours() % 12) + d.getMinutes() / 60, m = d.getMinutes() + d.getSeconds() / 60;
    ctx.fillStyle = "#e9edf7"; ctx.beginPath(); ctx.arc(u, 30, 8, 0, 6.283); ctx.fill();
    ctx.strokeStyle = "#3a4058"; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(u, 30); ctx.lineTo(u + Math.sin(h / 12 * 6.283) * 4.2, 30 - Math.cos(h / 12 * 6.283) * 4.2); ctx.lineWidth = 1.8; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(u, 30); ctx.lineTo(u + Math.sin(m / 60 * 6.283) * 6.2, 30 - Math.cos(m / 60 * 6.283) * 6.2); ctx.lineWidth = 1.2; ctx.stroke();
  }

  function drawShelf(ctx, u, seed) {
    rect(ctx, u, 6, 56, 38, "#5a4330");
    for (var row = 0; row < 3; row++) {
      var y = 9 + row * 11.5;
      rect(ctx, u + 2, y + 9, 52, 1.6, "#3b2c20");
      var x = u + 3;
      for (var k = 0; k < 9 && x < u + 50; k++) {
        var w = 3 + seeded(seed + row * 9 + k) * 3, h = 6 + seeded(seed + row * 5 + k * 2) * 3;
        ctx.fillStyle = PALETTE[Math.floor(seeded(seed + k + row * 13) * PALETTE.length)];
        ctx.fillRect(x, y + 9 - h, w, h); x += w + 0.8;
      }
    }
  }

  function drawPlant(ctx, gx, gy, tm) {
    box(ctx, gx, gy, 0, 0.42, 0.42, 9, "#8a5a3a");
    var P = iso(gx + 0.21, gy + 0.21, 9), sway = ST.reduced ? 0 : Math.sin(tm * 1.3) * 1.6;
    for (var i = 0; i < 6; i++) {
      var ang = -2.9 + i * 0.5 + sway * 0.03, len = 11 + (i % 3) * 3;
      ctx.fillStyle = i % 2 ? "#3f9b5b" : "#2f7d48";
      ctx.beginPath(); ctx.ellipse(P.x + Math.cos(ang) * 9 + sway * (i % 2 ? 1 : -1), P.y - 5 + Math.sin(ang) * len * 0.7, 6.4, len * 0.42, ang + 1.57, 0, 6.283); ctx.fill();
    }
  }

  // The still part of a room (slab, floor, rug, walls, shelf, poster) never changes, so it is painted once into an offscreen
  // picture and stamped on every frame: one drawImage instead of about a thousand path calls. Only what moves (windows with
  // the sky, the clock, the plant, the people) is drawn live.
  function drawOfficeStill(ctx, o) {
    var floorA = o.color[0], floorB = o.color[1], gx = o.gx, gy = o.gy;
    box(ctx, gx, gy, -SLAB, o.w, o.d, SLAB, "#1b1f2e");
    for (var i = 0; i < o.w; i++) {
      for (var j = 0; j < o.d; j++) {
        poly(ctx, [iso(gx + i, gy + j, 0), iso(gx + i + 1, gy + j, 0), iso(gx + i + 1, gy + j + 1, 0), iso(gx + i, gy + j + 1, 0)],
          (i + j) % 2 ? floorA : floorB);
      }
    }
    // a rug under the desks, in the room's colour
    poly(ctx, [iso(gx + 0.35, gy + 1.6, 0), iso(gx + o.w - 0.35, gy + 1.6, 0), iso(gx + o.w - 0.35, gy + 3.5, 0), iso(gx + 0.35, gy + 3.5, 0)], "rgba(255,255,255,.07)");
    // the two back walls with a skirting board
    box(ctx, gx, gy - 0.12, 0, o.w, 0.12, 46, "#2e3450");
    box(ctx, gx - 0.12, gy, 0, 0.12, o.d, 46, "#343b59");
    onWallY(ctx, gx, gy, function () { rect(ctx, 0, 0, o.w * 32, 3, "rgba(0,0,0,.28)"); });
    onWallX(ctx, gx, gy, function () {
      rect(ctx, 0, 0, o.d * 32, 3, "rgba(0,0,0,.28)");
      drawShelf(ctx, 14, o.members.length * 7 + o.w);
      ctx.fillStyle = "#e9c46a"; ctx.fillRect(80, 16, 22, 28); ctx.fillStyle = "#264653"; ctx.fillRect(83, 19, 16, 22);
      ctx.fillStyle = "#f4a261"; ctx.beginPath(); ctx.arc(91, 30, 5, 0, 6.283); ctx.fill();
    });
  }

  function officeStill(o) {
    var R = Math.min(4, Math.max(2, Math.ceil(ST.dpr * 2.5)));
    var key = [o.id, o.w, o.d, o.gx.toFixed(2), o.gy.toFixed(2), o.color[0], o.color[1], o.members.length, R].join("|");
    if (o._still && o._still.key === key) return o._still;
    var minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    [[0, 0, 70], [o.w, 0, 70], [o.w, o.d, -SLAB - 4], [0, o.d, -SLAB - 4], [0, 0, -SLAB], [o.w, 0, -SLAB], [0, o.d, 0], [o.w, o.d, 0]].forEach(function (c) {
      var p = iso(o.gx + c[0], o.gy + c[1], c[2]);
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    });
    minX -= 8; minY -= 8; maxX += 8; maxY += 8;
    var cv = document.createElement("canvas"), cw = Math.ceil((maxX - minX) * R), ch = Math.ceil((maxY - minY) * R);
    cv.width = cw; cv.height = ch;
    var cx = cv.getContext("2d");
    if (!cx) return null;
    cx.setTransform(R, 0, 0, R, -minX * R, -minY * R);
    drawOfficeStill(cx, o);
    o._still = { key: key, cv: cv, x: minX, y: minY, w: cw / R, h: ch / R };
    return o._still;
  }

  function drawOffice(ctx, o, now, slot) {
    var gx = o.gx, gy = o.gy, tm = now / 1000, hour = new Date(now).getHours();
    var st = officeStill(o);
    if (st) ctx.drawImage(st.cv, st.x, st.y, st.w, st.h); else drawOfficeStill(ctx, o);
    onWallY(ctx, gx, gy, function () {
      var n = Math.max(1, Math.floor((o.w - 1) / 2.4));
      for (var k = 0; k < n; k++) drawWindow(ctx, 20 + k * 78, hour, tm);
      drawClock(ctx, o.w * 32 - 22, now);
    });
    drawPlant(ctx, gx + 0.3, gy + o.d - 0.85, tm);
    o.members.forEach(function (a, k) { drawDesk(ctx, o, { a: a, k: k, dx: 0.7 + k * DESK_STEP }, now, slot); });
  }

  // ---- people ------------------------------------------------------------
  var SKIN = ["#f1c9a5", "#e0a97d", "#c68863", "#9a6a47"];
  var TRAITS = {
    yonetici: { hair: "#2b1f18", style: "short", tie: true },
    reels: { hair: "#c35bd1", style: "beanie", phones: true },
    analizci: { hair: "#1f1a16", style: "short", glasses: true },
    denetleyici: { hair: "#4a4a55", style: "cap", badge: true },
    yardimci: { hair: "#8a4b2a", style: "pony" },
    claude: { hair: "#d97757", style: "short", glasses: true },
    codex: { hair: "#10a37f", style: "cap", badge: true }
  };
  function traitsFor(a, n) {
    return TRAITS[a.id] || { hair: ["#2b1f18", "#8a4b2a", "#c9a227", "#1f1a16"][n % 4], style: ["short", "pony", "bun", "short"][n % 4] };
  }

  function drawPerson(ctx, P, a, color, st, tm, n) {
    var tr = traitsFor(a, n), skin = SKIN[n % SKIN.length], working = st === "work", asleep = st === "sleep" || st === "soon", fail = st === "fail";
    var bob = ST.reduced ? 0 : (working ? Math.sin(tm * 9) * 1.1 : (asleep ? Math.sin(tm * 1.4) * 0.9 : 0));
    // a soft glow in the agent's colour on the floor while it works; the shadow under everybody
    if (working) {
      var pulse = ST.reduced ? 0.5 : 0.5 + 0.5 * Math.sin(tm * 3);
      ctx.fillStyle = hexA(color, 0.10 + 0.07 * pulse); ctx.beginPath(); ctx.ellipse(P.x, P.y + 3, 30, 13, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = hexA(color, 0.16 + 0.08 * pulse); ctx.beginPath(); ctx.ellipse(P.x, P.y + 3, 20, 8.5, 0, 0, 6.283); ctx.fill();
    }
    ctx.fillStyle = "rgba(0,0,0,.3)"; ctx.beginPath(); ctx.ellipse(P.x, P.y + 2, 14, 6, 0, 0, 6.283); ctx.fill();
    // body and shoulders
    round(ctx, P.x - 9.5, P.y - 27 + bob, 19, 24, 7); ctx.fillStyle = color; ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.14)"; round(ctx, P.x - 8, P.y - 26 + bob, 6, 18, 3); ctx.fill();
    if (tr.tie) { ctx.fillStyle = "#e63946"; ctx.beginPath(); ctx.moveTo(P.x - 1.6, P.y - 26 + bob); ctx.lineTo(P.x + 1.6, P.y - 26 + bob); ctx.lineTo(P.x + 2.4, P.y - 15 + bob); ctx.lineTo(P.x, P.y - 12 + bob); ctx.lineTo(P.x - 2.4, P.y - 15 + bob); ctx.closePath(); ctx.fill(); }
    if (tr.badge) { ctx.fillStyle = "#fbbf24"; ctx.fillRect(P.x + 3, P.y - 20 + bob, 5, 3.4); }
    // arms: typing when working
    ctx.fillStyle = shade(color, 0.78);
    if (working) {
      var ax = ST.reduced ? 0 : Math.sin(tm * 14) * 2.4;
      round(ctx, P.x + 4, P.y - 22 + bob + ax * 0.3, 11, 5.5, 2.7); ctx.fill();
      round(ctx, P.x + 6, P.y - 16 + bob - ax * 0.3, 11, 5.5, 2.7); ctx.fill();
      ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(P.x + 16, P.y - 19 + bob + ax * 0.3, 2.6, 0, 6.283); ctx.arc(P.x + 17, P.y - 13 + bob - ax * 0.3, 2.6, 0, 6.283); ctx.fill();
    } else {
      round(ctx, P.x + 4, P.y - 18 + bob, 9, 5.5, 2.7); ctx.fill();
      ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(P.x + 13, P.y - 15 + bob, 2.6, 0, 6.283); ctx.fill();
    }
    // head
    var hx = P.x + (asleep ? 2.4 : 0), hy = P.y - 37 + bob + (asleep ? 3.6 : 0);
    ctx.fillStyle = skin; ctx.fillRect(hx - 2.6, hy + 6, 5.2, 6);               // neck
    ctx.beginPath(); ctx.arc(hx, hy, 10.5, 0, 6.283); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.12)"; ctx.beginPath(); ctx.arc(hx - 3, hy - 3, 5, 0, 6.283); ctx.fill();
    // hair
    ctx.fillStyle = tr.hair;
    if (tr.style === "beanie") {
      ctx.fillStyle = "#c35bd1"; ctx.beginPath(); ctx.arc(hx, hy - 1.5, 10.8, 3.2, 6.2); ctx.fill();
      ctx.fillStyle = "#e7a6ee"; ctx.fillRect(hx - 10.5, hy - 2.6, 21, 3); ctx.beginPath(); ctx.arc(hx, hy - 12, 2.3, 0, 6.283); ctx.fill();
    } else if (tr.style === "cap") {
      ctx.fillStyle = "#3a6ea5"; ctx.beginPath(); ctx.arc(hx, hy - 2, 10.8, 3.2, 6.2); ctx.fill();
      ctx.fillRect(hx + 1, hy - 3.5, 13, 3); // brim
    } else {
      ctx.beginPath(); ctx.arc(hx, hy - 2.4, 10.8, 3.3, 6.12); ctx.fill();
      if (tr.style === "pony") { ctx.beginPath(); ctx.ellipse(hx - 11, hy + 2 + (ST.reduced ? 0 : Math.sin(tm * 2) * 1.2), 3.2, 6.4, 0.3, 0, 6.283); ctx.fill(); }
      if (tr.style === "bun") { ctx.beginPath(); ctx.arc(hx, hy - 13, 4, 0, 6.283); ctx.fill(); }
    }
    if (tr.phones) { ctx.strokeStyle = "#1c1c28"; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.arc(hx, hy - 1, 11.6, 3.5, 6.0); ctx.stroke(); ctx.fillStyle = "#1c1c28"; ctx.fillRect(hx - 13, hy - 2, 4, 8); ctx.fillRect(hx + 9, hy - 2, 4, 8); }
    // face
    ctx.strokeStyle = "#2a2a35"; ctx.fillStyle = "#2a2a35"; ctx.lineWidth = 1.5; ctx.lineCap = "round";
    if (asleep) {
      ctx.beginPath(); ctx.moveTo(hx - 6, hy + 1.2); ctx.quadraticCurveTo(hx - 3.6, hy + 3, hx - 1.4, hy + 1.2); ctx.moveTo(hx + 1.4, hy + 1.2); ctx.quadraticCurveTo(hx + 3.6, hy + 3, hx + 6, hy + 1.2); ctx.stroke();
      ctx.beginPath(); ctx.arc(hx + 0.4, hy + 6.4, 1.4, 0, 6.283); ctx.fill();
    } else if (fail) {
      ctx.beginPath(); ctx.moveTo(hx - 6, hy - 1.4); ctx.lineTo(hx - 2.6, hy + 2); ctx.moveTo(hx - 2.6, hy - 1.4); ctx.lineTo(hx - 6, hy + 2);
      ctx.moveTo(hx + 2.6, hy - 1.4); ctx.lineTo(hx + 6, hy + 2); ctx.moveTo(hx + 6, hy - 1.4); ctx.lineTo(hx + 2.6, hy + 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(hx - 3, hy + 7); ctx.quadraticCurveTo(hx, hy + 4.8, hx + 3, hy + 7); ctx.stroke();
    } else {
      var blink = !ST.reduced && (Math.floor(tm * 1.7 + n) % 6 === 0) && (tm * 1.7 % 1) < 0.18;
      if (blink) { ctx.beginPath(); ctx.moveTo(hx - 5.4, hy + 0.8); ctx.lineTo(hx - 1.8, hy + 0.8); ctx.moveTo(hx + 1.8, hy + 0.8); ctx.lineTo(hx + 5.4, hy + 0.8); ctx.stroke(); }
      else {
        ctx.beginPath(); ctx.arc(hx - 3.6, hy + 0.8, 1.9, 0, 6.283); ctx.arc(hx + 3.6, hy + 0.8, 1.9, 0, 6.283); ctx.fill();
        ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(hx - 3, hy + 0.2, 0.7, 0, 6.283); ctx.arc(hx + 4.2, hy + 0.2, 0.7, 0, 6.283); ctx.fill();
      }
      ctx.strokeStyle = "#2a2a35"; ctx.beginPath(); ctx.moveTo(hx - 2.6, hy + 5.6); ctx.quadraticCurveTo(hx, hy + (working ? 8.2 : 7.2), hx + 2.6, hy + 5.6); ctx.stroke();
    }
    ctx.fillStyle = "rgba(244,114,182,.28)"; ctx.beginPath(); ctx.arc(hx - 6.6, hy + 4.4, 2.2, 0, 6.283); ctx.arc(hx + 6.6, hy + 4.4, 2.2, 0, 6.283); ctx.fill();
    if (tr.glasses) { ctx.strokeStyle = "#1c1c28"; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.arc(hx - 3.6, hy + 0.8, 3.4, 0, 6.283); ctx.moveTo(hx + 7, hy + 0.8); ctx.arc(hx + 3.6, hy + 0.8, 3.4, 0, 6.283); ctx.moveTo(hx - 0.2, hy + 0.6); ctx.lineTo(hx + 0.2, hy + 0.6); ctx.stroke(); }
    return { hx: hx, hy: hy };
  }

  function drawDesk(ctx, o, it, now, slot) {
    var a = it.a, gx = o.gx + it.dx, gy = o.gy + 1.0, st = agentState(a, now), tm = now / 1000;
    var n = slot.n, color = PALETTE[n % PALETTE.length];
    slot.n++;
    if (!slot.sessiz) ST.colors[a.id] = color;   // the roster uses the same colour as the person at the desk
    var working = st === "work", soon = st === "soon";
    // a pool of light under a working desk
    if (working) {
      var lp = iso(gx + 0.75, gy + 1.0, 0), lg = ctx.createRadialGradient(lp.x, lp.y, 4, lp.x, lp.y, 64);
      lg.addColorStop(0, "rgba(56,189,248,.22)"); lg.addColorStop(1, "rgba(56,189,248,0)");
      ctx.fillStyle = lg; ctx.beginPath(); ctx.ellipse(lp.x, lp.y, 66, 34, 0, 0, 6.283); ctx.fill();
    }
    // chair: base, seat and a back rest behind the person
    box(ctx, gx + 0.62, gy + 1.28, 0, 0.5, 0.08, 24, "#2a2e42");
    box(ctx, gx + 0.55, gy + 1.38, 0, 0.55, 0.55, 9, "#343a55");
    // desk with legs, drawer side and a desk mat
    box(ctx, gx, gy, 0, 1.5, 0.9, 14, soon ? "#4a4d5a" : "#9a7550");
    poly(ctx, [iso(gx + 0.25, gy + 0.2, 14), iso(gx + 1.25, gy + 0.2, 14), iso(gx + 1.25, gy + 0.78, 14), iso(gx + 0.25, gy + 0.78, 14)], "rgba(20,22,32,.5)");
    box(ctx, gx + 0.3, gy + 0.55, 14, 0.7, 0.2, 1.5, "#d6dae6");          // keyboard
    box(ctx, gx + 1.14, gy + 0.62, 14, 0.13, 0.13, 3.6, "#f1f5f9");       // mug
    box(ctx, gx + 0.06, gy + 0.55, 14, 0.18, 0.22, 2, "#f4e8b0");         // notes
    // desk lamp
    box(ctx, gx + 1.28, gy + 0.12, 14, 0.12, 0.12, 2, "#33384d");
    box(ctx, gx + 1.31, gy + 0.15, 16, 0.05, 0.05, 11, "#33384d");
    box(ctx, gx + 1.2, gy + 0.1, 27, 0.3, 0.2, 3, working ? "#ffd479" : "#8a8f9e");
    // monitor: stand, frame, screen
    box(ctx, gx + 0.62, gy + 0.2, 14, 0.26, 0.2, 5, "#20232f");
    box(ctx, gx + 0.3, gy + 0.18, 19, 0.9, 0.1, 17, "#1a1c26");
    var s0 = iso(gx + 0.36, gy + 0.28, 21), s1 = iso(gx + 1.02, gy + 0.28, 21), s2 = iso(gx + 1.02, gy + 0.28, 34), s3 = iso(gx + 0.36, gy + 0.28, 34);
    poly(ctx, [s0, s1, s2, s3], working ? "#0b3a52" : (st === "fail" ? "#3a1620" : (soon ? "#14161f" : "#161c2e")));
    var sc = iso(gx + 0.69, gy + 0.27, 27.5);
    if (working) {
      for (var l = 0; l < 4; l++) {
        var ph = (tm * 1.4 + l * 0.37) % 1, wl = 0.25 + 0.55 * ((Math.sin(tm * 2 + l * 1.7) + 1) / 2), lz = 23 + l * 2.7, u0 = 0.4, u1 = u0 + wl * 0.55;
        poly(ctx, [iso(gx + u0, gy + 0.27, lz), iso(gx + u1, gy + 0.27, lz), iso(gx + u1, gy + 0.27, lz + 1.3), iso(gx + u0, gy + 0.27, lz + 1.3)], ph < 0.5 ? "#7dd3fc" : "#38bdf8");
      }
      var glow = ctx.createRadialGradient(sc.x, sc.y, 2, sc.x, sc.y, 46);
      glow.addColorStop(0, "rgba(56,189,248,.34)"); glow.addColorStop(1, "rgba(56,189,248,0)");
      ctx.fillStyle = glow; ctx.fillRect(sc.x - 50, sc.y - 50, 100, 100);
      // steam from the mug
      if (!ST.reduced) {
        var mp = iso(gx + 1.2, gy + 0.68, 19);
        ctx.strokeStyle = "rgba(255,255,255,.5)"; ctx.lineWidth = 1.2;
        for (var s = 0; s < 2; s++) { var sp = (tm * 0.6 + s * 0.5) % 1; ctx.globalAlpha = 1 - sp; ctx.beginPath(); ctx.moveTo(mp.x + s * 3, mp.y - sp * 12); ctx.quadraticCurveTo(mp.x + s * 3 + 2.5, mp.y - sp * 12 - 3, mp.x + s * 3, mp.y - sp * 12 - 6); ctx.stroke(); }
        ctx.globalAlpha = 1;
      }
    } else if (st === "fail") {
      ctx.fillStyle = "#f43f5e"; ctx.font = "bold 13px sans-serif"; ctx.textAlign = "center"; ctx.fillText("!", sc.x, sc.y + 4.5);
    } else if (!soon) {
      // standby: a sleeping moon on the dark screen
      ctx.fillStyle = "#c7d2fe"; ctx.globalAlpha = 0.5 + 0.3 * Math.sin(tm * 1.2); ctx.beginPath(); ctx.arc(sc.x, sc.y, 3.2, 0, 6.283); ctx.fill();
      ctx.fillStyle = "#161c2e"; ctx.beginPath(); ctx.arc(sc.x + 1.7, sc.y - 0.7, 2.8, 0, 6.283); ctx.fill(); ctx.globalAlpha = 1;
    }
    // the person, a little greyed out when the agent is not ready yet
    var P = iso(gx + 0.82, gy + 1.62, 0);
    ctx.globalAlpha = soon ? 0.5 : 1;
    var head = drawPerson(ctx, P, a, color, st, tm, n);
    ctx.globalAlpha = 1;
    if (soon) {   // a small hourglass sign on the desk
      var hp = iso(gx + 0.2, gy + 0.5, 15.5);
      ctx.fillStyle = "#fbbf24"; ctx.beginPath(); ctx.moveTo(hp.x - 4, hp.y - 8); ctx.lineTo(hp.x + 4, hp.y - 8); ctx.lineTo(hp.x, hp.y - 3.5); ctx.lineTo(hp.x + 4, hp.y + 1); ctx.lineTo(hp.x - 4, hp.y + 1); ctx.lineTo(hp.x, hp.y - 3.5); ctx.closePath(); ctx.fill();
    }
    // sleeping z's and the working speech bubble
    var hx = head.hx, hy = head.hy;
    if (st === "sleep" && !ST.reduced) {
      for (var z = 0; z < 3; z++) {
        var zp = (tm * 0.45 + z / 3) % 1;
        ctx.globalAlpha = Math.sin(zp * 3.14159) * 0.9;
        ctx.fillStyle = "#cbd5ff"; ctx.font = "bold " + (9 + zp * 7).toFixed(1) + "px sans-serif"; ctx.textAlign = "center";
        ctx.fillText("z", hx + 12 + zp * 10, hy - 10 - zp * 22);
      }
      ctx.globalAlpha = 1;
    }
    if (working) {
      // the speech bubble says what the agent is doing right now (the tool it uses); dots while it only thinks
      var bx = hx + 6, by = hy - 26, etiket = a.arac ? actShort(a.arac) : "";
      ctx.font = "700 9px -apple-system, Segoe UI, sans-serif";
      var bw = etiket ? Math.max(34, ctx.measureText(etiket).width + 18) : 32;
      round(ctx, bx - bw / 2, by - 8, bw, 15, 7); ctx.fillStyle = "rgba(255,255,255,.95)"; ctx.fill();
      ctx.beginPath(); ctx.moveTo(bx - 6, by + 6); ctx.lineTo(bx - 10, by + 12); ctx.lineTo(bx - 1, by + 6); ctx.fill();
      if (etiket) {
        ctx.fillStyle = "#0369a1"; ctx.textAlign = "center"; ctx.fillText(etiket, bx, by + 3);
        ctx.fillStyle = "#0ea5e9"; ctx.globalAlpha = 0.5 + 0.5 * Math.sin(tm * 5);
        ctx.beginPath(); ctx.arc(bx - bw / 2 + 5, by - 0.5, 1.8, 0, 6.283); ctx.fill();
      } else {
        for (var d = 0; d < 3; d++) {
          ctx.fillStyle = "#0ea5e9"; ctx.globalAlpha = 0.4 + 0.6 * Math.max(0, Math.sin(tm * 6 - d * 0.9));
          ctx.beginPath(); ctx.arc(bx - 8 + d * 8, by, 2.4, 0, 6.283); ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    }
    if (ST.selected === a.id) {
      ctx.strokeStyle = "#38bdf8"; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.ellipse(P.x, P.y + 2, 21, 9, 0, 0, 6.283); ctx.stroke();
      ctx.strokeStyle = "rgba(56,189,248,.3)"; ctx.lineWidth = 5; ctx.stroke();
    }
    if (slot.sessiz) return;   // a second pass over the focused room only repaints it; hits and labels come from the first pass
    var cx = P.x * ST.scale + ST.ox, cy = (P.y - 20) * ST.scale + ST.oy;
    ST.hits.push({ id: a.id, x: cx - 48 * ST.scale, y: cy - 44 * ST.scale, w: 96 * ST.scale, h: 86 * ST.scale });
    var lab = iso(gx + 0.75, gy + 2.5, 0);
    slot.labels.push({ a: a, st: st, wx: lab.x, wy: lab.y, color: color, ofis: o.id });
  }

  function pill(ctx, cx, y, w, h, fill) { round(ctx, cx - w / 2, y, w, h, h / 2); ctx.fillStyle = fill; ctx.fill(); }

  function drawLabels(ctx, labels, offices, focusOfis, focusP) {
    ctx.save();
    ctx.setTransform(ST.dpr, 0, 0, ST.dpr, 0, 0);
    ctx.textAlign = "center";
    var small = ST.w < 520, fs = small ? 11 : 12.5, fs2 = small ? 9.5 : 10.5;
    // while the camera is on one office, the labels of the others fade with the rest of the scene
    function fade(ofis) { return focusOfis && ofis !== focusOfis ? 1 - 0.6 * focusP : 1; }
    // rough boxes of the agent labels, so a room-name pill never sits on top of one
    var names = ST.w < 420 && focusP < 0.5;   // narrow overview: names only
    var items = labels.map(function (L) {
      ctx.font = "700 " + fs + "px -apple-system, Segoe UI, sans-serif";
      var w1 = ctx.measureText(L.a.ad).width, bw = (names ? w1 : Math.max(w1, 48)) + 16, bh = names ? 21 : 38;
      return { L: L, x: L.wx * ST.scale + ST.ox, y: L.wy * ST.scale + ST.oy, bw: bw, bh: bh };
    });
    // labels of neighbouring rooms must not sit on top of each other: push overlapping ones apart sideways (a few relaxing passes)
    for (var pass = 0; pass < 4; pass++) {
      for (var a1 = 0; a1 < items.length; a1++) {
        for (var b1 = a1 + 1; b1 < items.length; b1++) {
          var A = items[a1], B = items[b1], ox = (A.bw + B.bw) / 2 + 4 - Math.abs(A.x - B.x), oy = (A.bh + B.bh) / 2 + 2 - Math.abs((A.y + A.bh / 2) - (B.y + B.bh / 2));
          if (ox > 0 && oy > 0) { var d = ox / 2 + 1, dir = A.x <= B.x ? -1 : 1; A.x += dir * d; B.x -= dir * d; }
        }
      }
    }
    items.forEach(function (it) { it.x = Math.max(it.bw / 2 + 4, Math.min(ST.w - it.bw / 2 - 4, it.x)); it.L._sx = it.x; });   // and never off the picture
    var boxes = items.map(function (it) { return { x0: it.x - it.bw / 2 - 3, x1: it.x + it.bw / 2 + 3, y0: it.y - 3, y1: it.y + it.bh + 3 }; });
    offices.forEach(function (o, idx) {
      ctx.globalAlpha = fade(o.id);
      var p = iso(o.gx + o.w / 2, o.gy, 46), sx = p.x * ST.scale + ST.ox, sy = p.y * ST.scale + ST.oy - 14;
      ctx.font = "700 " + fs + "px -apple-system, Segoe UI, sans-serif";
      var tw = ctx.measureText(o.name).width + 26;
      var hit = boxes.some(function (b) { return sx + tw / 2 > b.x0 && sx - tw / 2 < b.x1 && sy + 11 > b.y0 && sy - 10 < b.y1; });
      if (hit) return;
      pill(ctx, sx, sy - 10, tw, 21, "rgba(14,17,28,.82)");
      ctx.fillStyle = o.color[0].replace("#", "#"); ctx.beginPath(); ctx.arc(sx - tw / 2 + 11, sy + 0.5, 3.4, 0, 6.283); ctx.fill();
      ctx.fillStyle = "#f1f4fc"; ctx.textAlign = "left"; ctx.fillText(o.name, sx - tw / 2 + 19, sy + 4); ctx.textAlign = "center";
    });
    labels.forEach(function (L) {
      ctx.globalAlpha = fade(L.ofis);
      var sx = L._sx !== undefined ? L._sx : L.wx * ST.scale + ST.ox, sy = L.wy * ST.scale + ST.oy, a = L.a;
      ctx.font = "700 " + fs + "px -apple-system, Segoe UI, sans-serif";
      var line2 = L.st === "soon" ? t("soon") : (a.ext ? a.alt : a.model + " · " + money((a.bugun || {}).maliyet_usd));
      ctx.font = "700 " + fs + "px -apple-system, Segoe UI, sans-serif";
      var w1 = ctx.measureText(a.ad).width;
      if (ST.w < 420 && focusP < 0.5) {   // a narrow screen's overview: names only (the details are in the list); the zoomed office shows them all
        pill(ctx, sx, sy, w1 + 16, 21, "rgba(14,17,28,.8)");
        ctx.fillStyle = L.st === "soon" ? "#9aa3b8" : "#f4f6fc"; ctx.fillText(a.ad, sx, sy + 14);
        return;
      }
      ctx.font = "500 " + fs2 + "px -apple-system, Segoe UI, sans-serif";
      var w = Math.max(w1, ctx.measureText(line2).width, 48) + 16;
      pill(ctx, sx, sy, w, 38, "rgba(14,17,28,.78)");
      ctx.font = "700 " + fs + "px -apple-system, Segoe UI, sans-serif";
      ctx.fillStyle = L.st === "soon" ? "#9aa3b8" : "#f4f6fc"; ctx.fillText(a.ad, sx, sy + 13);
      var limit = Number(a.sinir_usd) || 0, spent = Number((a.bugun || {}).maliyet_usd) || 0, frac = limit > 0 ? Math.min(1, spent / limit) : 0, bw = Math.max(36, w - 22);
      round(ctx, sx - bw / 2, sy + 18, bw, 4, 2); ctx.fillStyle = "rgba(255,255,255,.14)"; ctx.fill();
      if (frac > 0) { round(ctx, sx - bw / 2, sy + 18, Math.max(4, bw * frac), 4, 2); ctx.fillStyle = frac > 0.8 ? "#f43f5e" : (frac > 0.5 ? "#fbbf24" : "#34d399"); ctx.fill(); }
      ctx.font = "500 " + fs2 + "px -apple-system, Segoe UI, sans-serif";
      ctx.fillStyle = L.st === "soon" ? "#fbbf24" : "#9aa7c4"; ctx.fillText(line2, sx, sy + 33);
    });
    ctx.restore();
  }

  function frame(ts) {
    ST.raf = 0;
    if (!ST.active) return;
    if (document.visibilityState !== "visible") { schedule(); return; }
    var snap = ST.snap, working = !!(snap && snap.ok && snap.ov && (snap.ov.ajanlar || []).some(function (a) { return a.durum === "calisiyor"; }));
    var every = ST.animating ? 0 : (ST.reduced ? 500 : (working ? 60 : 130));   // a camera move draws every frame
    if (ts - ST.lastDraw >= every) { ST.lastDraw = ts; draw(Date.now()); }
    schedule();
  }
  function schedule() { if (!ST.raf && ST.active) ST.raf = requestAnimationFrame(frame); }

  function resize() {
    var c = ST.canvas, r = c.parentNode.getBoundingClientRect();
    var w = Math.max(10, Math.round(r.width)), h = Math.max(10, Math.round(r.height)), dpr = Math.min(2.5, window.devicePixelRatio || 1);
    if (w === ST.w && h === ST.h && dpr === ST.dpr) return;
    ST.w = w; ST.h = h; ST.dpr = dpr; ST.cam = null;   // a new size: the camera snaps instead of easing from the old frame
    ST.compact = w < 560 || h < 420;                    // phones: the info card becomes a thin strip
    if (ST.root) { var stage = c.parentNode; stage.className = "ag-stage" + (ST.compact ? " ag-compact" : ""); renderCard(); }
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    c.style.width = w + "px"; c.style.height = h + "px";
    draw(Date.now());
  }

  function draw(now) {
    var ctx = ST.ctx, w = ST.w, h = ST.h;
    if (!ctx || !w) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, ST.canvas.width, ST.canvas.height);
    var snap = ST.snap;
    if (!snap || !snap.ok || !snap.ov) { drawOffline(ctx, snap); return; }
    var key = layoutKey(snap.ov);
    if (key !== ST.layoutKey || !ST.layout) { ST.layout = buildLayout(snap.ov, perRowFor(snap.ov)); ST.layoutKey = key; ST.cam = null; }
    var L = ST.layout;
    if (!L.box) { drawOffline(ctx, snap); return; }
    var bw = L.box.maxX - L.box.minX, bh = L.box.maxY - L.box.minY;
    var S0 = Math.min(w / bw, h / bh, 1.7), OX0 = (w - bw * S0) / 2 - L.box.minX * S0, OY0 = (h - bh * S0) / 2 - L.box.minY * S0;
    // index agents by id so the freshest state is drawn
    var byId = {};
    (snap.ov.ajanlar || []).forEach(function (a) { byId[a.id] = a; });

    // The camera. Tapping an agent flies in on that agent's office (eased, so it glides); tapping again, the back
    // button or Esc flies out. The target is the whole overview, or the focused office.
    var sel = ST.selected && byId[ST.selected], fo = null;
    if (sel) L.offices.forEach(function (o) { if (o.id === sel.ofis) fo = o; });
    ST.focusOfis = fo ? fo.id : "";
    var T = fo ? focusTarget(fo, w, h, S0) : { s: S0, ox: OX0, oy: OY0 }, Pt = fo ? 1 : 0;
    var dt = Math.min(0.1, Math.max(0, (now - ST.camT) / 1000)), k = ST.reduced ? 1 : 1 - Math.exp(-dt * 8);
    ST.camT = now;
    if (!ST.cam) { ST.cam = { s: T.s, ox: T.ox, oy: T.oy }; ST.focusP = Pt; }
    else {
      ST.cam.s += (T.s - ST.cam.s) * k; ST.cam.ox += (T.ox - ST.cam.ox) * k; ST.cam.oy += (T.oy - ST.cam.oy) * k;
      ST.focusP += (Pt - ST.focusP) * k;
    }
    ST.animating = Math.abs(ST.cam.s - T.s) > 0.002 || Math.abs(ST.cam.ox - T.ox) > 0.4 || Math.abs(ST.cam.oy - T.oy) > 0.4 || Math.abs(ST.focusP - Pt) > 0.01;
    if (!ST.animating) { ST.cam = { s: T.s, ox: T.ox, oy: T.oy }; ST.focusP = Pt; }
    ST.scale = ST.cam.s; ST.ox = ST.cam.ox; ST.oy = ST.cam.oy;

    ST.hits = [];
    ctx.setTransform(ST.dpr * ST.scale, 0, 0, ST.dpr * ST.scale, ST.dpr * ST.ox, ST.dpr * ST.oy);
    var slot = { n: 0, labels: [] };
    L.offices.slice().sort(function (a, b) { return (a.gx + a.gy) - (b.gx + b.gy); }).forEach(function (o) {
      o.members = o.members.map(function (m) { return byId[m.id] || m; });
      o._n0 = slot.n;   // remembered so the focused room can be repainted with the same people colours
      drawOffice(ctx, o, now, slot);
    });
    if (fo && ST.focusP > 0.01) {
      // spotlight: darken the whole scene towards the edges, then repaint the focused office on top so it stands out in front
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      var gx = T.cx * ST.dpr, gy = T.cy * ST.dpr, rad = Math.max(w, h) * 0.8 * ST.dpr, g = ctx.createRadialGradient(gx, gy, rad * 0.12, gx, gy, rad);
      g.addColorStop(0, "rgba(6,9,20," + (0.3 * ST.focusP).toFixed(3) + ")");
      g.addColorStop(1, "rgba(6,9,20," + (0.8 * ST.focusP).toFixed(3) + ")");
      ctx.fillStyle = g; ctx.fillRect(0, 0, ST.canvas.width, ST.canvas.height);
      ctx.restore();
      drawOffice(ctx, fo, now, { n: fo._n0, labels: [], sessiz: true });
    }
    drawLinks(ctx, snap, byId, now);
    drawLabels(ctx, slot.labels, L.offices, ST.focusOfis, ST.focusP);
  }

  // A link between two agents while one hands work to the other (a "devir" event: the General Manager gave the job to an
  // agent). It shows for a few seconds after the handover and for as long as the receiving agent is still working.
  var LINK_FRESH = 12, LINK_MAX = 150;   // seconds
  function activeLinks(snap, byId, now) {
    var evs = snap.ev || [], last = {}, out = [], t = now / 1000;
    evs.forEach(function (e) { if (e && e.tur === "devir" && e.kimden && e.kime && e.ts) last[e.kimden + ">" + e.kime] = e; });
    Object.keys(last).forEach(function (k) {
      var e = last[k], age = t - e.ts, to = byId[e.kime];
      if (age < 0 || age > LINK_MAX) return;
      var busy = to && to.durum === "calisiyor";
      if (age <= LINK_FRESH || busy) out.push({ from: e.kimden, to: e.kime, age: age, busy: busy });
    });
    return out;
  }
  function drawLinks(ctx, snap, byId, now) {
    var links = activeLinks(snap, byId, now);
    if (!links.length) return;
    var pos = {};
    ST.hits.forEach(function (h) { pos[h.id] = { x: h.x + h.w / 2, y: h.y + h.h * 0.22 }; });
    ctx.save();
    ctx.setTransform(ST.dpr, 0, 0, ST.dpr, 0, 0);
    var fade = ST.focusOfis ? 1 - 0.7 * ST.focusP : 1;
    links.forEach(function (L) {
      var a = pos[L.from], b = pos[L.to];
      if (!a || !b) return;
      var ca = ST.colors[L.from] || PALETTE[0], cb = ST.colors[L.to] || PALETTE[1];
      var mx = (a.x + b.x) / 2, my = Math.min(a.y, b.y) - 26 - Math.abs(a.x - b.x) * 0.12;   // an arc over the rooms
      var g = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
      g.addColorStop(0, ca); g.addColorStop(1, cb);
      var pulse = L.busy ? 0.75 : 0.5 + 0.5 * Math.max(0, 1 - L.age / LINK_FRESH);
      ctx.globalAlpha = pulse * fade;
      ctx.strokeStyle = g; ctx.lineCap = "round";
      ctx.lineWidth = 5; ctx.globalAlpha = 0.12 * fade; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(mx, my, b.x, b.y); ctx.stroke();   // soft glow
      ctx.globalAlpha = pulse * fade; ctx.lineWidth = 1.8;
      ctx.setLineDash([6, 6]); ctx.lineDashOffset = ST.reduced ? 0 : -((now / 45) % 12);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(mx, my, b.x, b.y); ctx.stroke();
      ctx.setLineDash([]);
      // a packet travelling from the giver to the receiver
      var u = ST.reduced ? 0.5 : (now / 1100) % 1, v = 1 - u;
      var px = v * v * a.x + 2 * v * u * mx + u * u * b.x, py = v * v * a.y + 2 * v * u * my + u * u * b.y;
      ctx.globalAlpha = fade; ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(px, py, 3.2, 0, 6.283); ctx.fill();
      ctx.globalAlpha = 0.35 * fade; ctx.fillStyle = cb; ctx.beginPath(); ctx.arc(px, py, 6.5, 0, 6.283); ctx.fill();
      // small end markers on both desks
      ctx.globalAlpha = 0.9 * fade;
      [[a, ca], [b, cb]].forEach(function (p) { ctx.fillStyle = p[1]; ctx.beginPath(); ctx.arc(p[0].x, p[0].y, 3, 0, 6.283); ctx.fill(); });
    });
    ctx.restore();
  }

  // Where the camera must be to show one office: it sits in the right part of a wide screen (the info card is on the
  // left) or in the upper part of a tall one (the card is at the bottom). Returns the scale, the offsets and the centre.
  function focusTarget(o, w, h, S0) {
    var minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    [[0, 0, 70], [o.w, 0, 70], [o.w, o.d, -SLAB - 4], [0, o.d, -SLAB - 4], [0, 0, -SLAB], [o.w, 0, -SLAB], [0, o.d, 0]].forEach(function (c) {
      var p = iso(o.gx + c[0], o.gy + c[1], c[2]);
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    });
    minX -= 30; maxX += 30; minY -= 44; maxY += 70;   // room around the office for its name and the desk labels
    var wide = w >= h * 1.25, cx, cy, fitW, fitH;
    if (ST.compact) { cx = w * 0.5; cy = h * 0.55; fitW = w * 0.96; fitH = h * 0.78; }   // card is a thin strip on top
    else { cx = wide ? w * 0.6 : w * 0.5; cy = wide ? h * 0.5 : h * 0.42; fitW = wide ? w * 0.62 : w * 0.94; fitH = wide ? h * 0.9 : h * 0.68; }
    var s = Math.max(S0 * 1.15, Math.min(fitW / (maxX - minX), fitH / (maxY - minY), 3.4));
    return { s: s, ox: cx - (minX + maxX) / 2 * s, oy: cy - (minY + maxY) / 2 * s, cx: cx, cy: cy };
  }

  function drawOffline(ctx, snap) {
    ctx.save();
    ctx.setTransform(ST.dpr, 0, 0, ST.dpr, 0, 0);
    ctx.textAlign = "center"; ctx.fillStyle = "#7d8496";
    ctx.font = "600 15px -apple-system, Segoe UI, sans-serif";
    ctx.fillText(t("offline"), ST.w / 2, ST.h / 2 - 6);
    ctx.font = "12px -apple-system, Segoe UI, sans-serif";
    ctx.fillText(t(ST.snap && ST.snap.power && ST.transport && ST.transport.power ? "offlineHintPower" : "offlineHint"), ST.w / 2, ST.h / 2 + 14);
    ctx.restore();
    ST.hits = [];
  }

  // ---- the panel beside the picture --------------------------------------
  // A header with the day's spending as a ring, then three tabs:
  //   Agents  - a live roster that mirrors the office (tap a row: the camera flies to that agent)
  //   Activity - a timeline of what the agents did
  //   Console - chat bubbles with a typing indicator, and quick actions
  var SVGNS = "http://www.w3.org/2000/svg";
  function svgEl(tag, attrs) {
    var n = document.createElementNS(SVGNS, tag);
    for (var k in attrs) { if (attrs.hasOwnProperty(k)) n.setAttribute(k, attrs[k]); }
    return n;
  }
  var ICONS = {
    users: [["circle", { cx: 9, cy: 8, r: 3 }], ["path", { d: "M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" }], ["path", { d: "M16 5a3 3 0 0 1 0 6M18 14c2 .7 3 2.5 3 5" }]],
    pulse: [["path", { d: "M3 12h4l2-6 4 12 2-6h6" }]],
    terminal: [["rect", { x: 3, y: 4, width: 18, height: 16, rx: 3 }], ["path", { d: "m7 10 3 2-3 2M12 15h5" }]],
    coin: [["circle", { cx: 12, cy: 12, r: 9 }], ["path", { d: "M14.5 9.2c-.4-.9-1.4-1.4-2.5-1.4-1.4 0-2.5.8-2.5 1.9 0 2.5 5 1.3 5 3.8 0 1.1-1.1 1.9-2.5 1.9-1.1 0-2.1-.5-2.5-1.4M12 6v1.8M12 16.2V18" }]],
    clipboard: [["rect", { x: 6, y: 4, width: 12, height: 17, rx: 2 }], ["path", { d: "M9 4h6v3H9zM9 12h6M9 16h4" }]],
    search: [["circle", { cx: 11, cy: 11, r: 6 }], ["path", { d: "m20 20-4.5-4.5" }]],
    radar: [["circle", { cx: 12, cy: 12, r: 9 }], ["path", { d: "M12 12 18 6M12 3v2M3 12h2" }]],
    send: [["path", { d: "M5 12 20 4l-4 16-4-6z" }], ["path", { d: "m12 14 8-10" }]],
    plan: [["path", { d: "M4 6h16M4 12h10M4 18h6" }]]
  };
  function icon(name, size) {
    var s = svgEl("svg", { viewBox: "0 0 24 24", width: size || 18, height: size || 18, fill: "none", stroke: "currentColor",
      "stroke-width": 1.9, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" });
    (ICONS[name] || []).forEach(function (p) { s.appendChild(svgEl(p[0], p[1])); });
    return s;
  }

  function evText(e, names) {
    var who = names[e.ajan] || e.ajan || "", tur = e.tur;
    if (tur === "basladi") return who + " " + t("started");
    if (tur === "bitti") return who + " " + t("done") + " · " + (e.sure_sn || 0) + "s · " + money(e.maliyet_usd);
    if (tur === "hata") return who + " " + t("failed");
    if (tur === "limit") return who + " " + t("limitHit");
    if (tur === "komut") return t("cmd") + (who ? " → " + who : "") + " (" + (e.kaynak || "") + ")";
    if (tur === "ilerledi") return who + " ▸ " + actLong(e.arac) + (e.hedef ? " · " + e.hedef : "");
    if (tur === "devir") return (names[e.kimden] || e.kimden || "") + " → " + (names[e.kime] || e.kime || "");
    if (tur === "plan") return t("planWord") + (e.atamalar && e.atamalar.length ? " · " + e.atamalar.length : "") + (e.kuru ? " (" + t("dryRun") + ")" : "");
    return tur || "";
  }
  function hhmm(ts) {
    if (!ts) return "";
    var d = new Date(ts * 1000);
    return ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
  }
  function relTime(ts) {
    if (!ts) return "";
    var s = Math.max(0, Date.now() / 1000 - ts);
    if (s < 10) return t("justNow");
    if (s < 60) return Math.floor(s) + t("secShort");
    if (s < 3600) return Math.floor(s / 60) + t("minShort");
    return hhmm(ts);
  }
  function tone(frac) { return frac > 0.8 ? "#f43f5e" : (frac > 0.5 ? "#fbbf24" : "#34d399"); }

  // the spending ring: a circle of circumference 100, so the dash length is the percentage
  function setRing(frac) {
    var R = ST.refs, pct = Math.max(0, Math.min(1, frac)) * 100;
    R.arc.setAttribute("stroke-dasharray", pct.toFixed(1) + " " + (100 - pct).toFixed(1));
    R.arc.setAttribute("stroke", tone(frac));
    R.pct.textContent = Math.round(pct) + "%";
  }

  // ---- the agents' faces: little handheld-console robots, one version per agent ------------------------
  // Original characters: a small console with a face on its screen, a D-pad and two buttons. Each agent has its own colour
  // (the same as the person at its desk), face and accessory; the expression follows its state.
  var BOTS = {
    yonetici: { mouth: "smile", acc: "tie" },
    reels: { mouth: "grin", acc: "phones" },
    analizci: { mouth: "small", acc: "glasses" },
    denetleyici: { mouth: "flat", acc: "cap" },
    yardimci: { mouth: "wide", acc: "flower" },
    claude: { mouth: "smile", acc: "spark" },
    codex: { mouth: "small", acc: "hex" }
  };
  var BOT_MOUTH = {
    smile: "M16.5 21.4q3.5 3.2 7 0", grin: "M15.5 21h9a4.5 3.6 0 0 1-9 0z", small: "M18 22.2q2 1.4 4 0",
    flat: "M17 22.4h6", wide: "M15.2 21.2q4.8 4.4 9.6 0"
  };
  var BOT_SCREEN = { work: "#d8f3ff", sleep: "#c9d3e2", fail: "#ffe0e3", soon: "#d1d5db" };
  function robot(id, st, color, size) {
    var cfg = BOTS[id] || { mouth: "smile", acc: "antenna" }, ink = "#1f2a37", dark = shade(color, 0.6);
    var svg = svgEl("svg", { viewBox: "0 0 40 40", width: size, height: size, "aria-hidden": "true", "class": "rb rb-" + st });
    function add(tag, attrs) { var n = svgEl(tag, attrs); svg.appendChild(n); return n; }
    function line(d, w, stroke) { return add("path", { d: d, fill: "none", stroke: stroke || ink, "stroke-width": w, "stroke-linecap": "round", "stroke-linejoin": "round" }); }
    // antenna (the headphone and cap robots wear something on top instead)
    if (cfg.acc !== "phones" && cfg.acc !== "cap") {
      line("M20 8V4", 1.6, dark);
      add("circle", { cx: 20, cy: 3.4, r: cfg.acc === "spark" || cfg.acc === "hex" ? 2.8 : 2.1,
        fill: cfg.acc === "flower" ? "#f472b6" : (cfg.acc === "spark" ? "#d97757" : (cfg.acc === "hex" ? "#10a37f" : "#fbbf24")) });
      if (cfg.acc === "flower") [[-2.6, 0], [2.6, 0], [0, -2.6]].forEach(function (p) { add("circle", { cx: 20 + p[0], cy: 3.4 + p[1], r: 1.3, fill: "#fbcfe8" }); });
    }
    add("rect", { x: 10, y: 34, width: 7, height: 3.4, rx: 1.6, fill: dark });   // feet
    add("rect", { x: 23, y: 34, width: 7, height: 3.4, rx: 1.6, fill: dark });
    add("rect", { x: 6, y: 8, width: 28, height: 26.5, rx: 6, fill: color, stroke: dark, "stroke-width": 1.3 });   // body
    add("rect", { x: 10, y: 12, width: 20, height: 13.5, rx: 3.2, fill: BOT_SCREEN[st] || "#e6f7ee", stroke: ink, "stroke-opacity": 0.35, "stroke-width": 0.6 });   // screen
    // eyes
    if (st === "sleep") { line("M14.2 17.8q1.8 1.8 3.6 0", 1.4); line("M22.2 17.8q1.8 1.8 3.6 0", 1.4); }
    else if (st === "fail") { line("M14.4 16.2l3.2 3.2M17.6 16.2l-3.2 3.2", 1.3, "#be123c"); line("M22.4 16.2l3.2 3.2M25.6 16.2l-3.2 3.2", 1.3, "#be123c"); }
    else { var er = st === "soon" ? 1.2 : 1.7; add("circle", { cx: 16, cy: 17.5, r: er, fill: ink }); add("circle", { cx: 24, cy: 17.5, r: er, fill: ink }); }
    // mouth
    if (st === "sleep") add("circle", { cx: 20, cy: 22.4, r: 1, fill: ink });
    else if (st === "fail") line("M16.5 23.4q3.5-3 7 0", 1.3, "#be123c");
    else if (st === "soon") line("M17 22.4h6", 1.3);
    else if (cfg.mouth === "grin") add("path", { d: BOT_MOUTH.grin, fill: ink });
    else line(BOT_MOUTH[cfg.mouth] || BOT_MOUTH.smile, 1.4);
    // D-pad and buttons
    line("M13 27.2v4.6M10.7 29.5h4.6", 1.5);
    add("circle", { cx: 25.5, cy: 29, r: 1.5, fill: "#fbbf24" });
    add("circle", { cx: 29, cy: 30.8, r: 1.5, fill: "#38bdf8" });
    // accessory
    if (cfg.acc === "tie") { add("path", { d: "M20 29.5l-3-1.8v3.6zM20 29.5l3-1.8v3.6z", fill: "#e63946" }); add("circle", { cx: 20, cy: 29.5, r: 1, fill: "#9b1c28" }); }
    if (cfg.acc === "glasses") { add("circle", { cx: 16, cy: 17.5, r: 3.3, fill: "none", stroke: ink, "stroke-width": 1.1 }); add("circle", { cx: 24, cy: 17.5, r: 3.3, fill: "none", stroke: ink, "stroke-width": 1.1 }); line("M19.3 17.5h1.4", 1.1); }
    if (cfg.acc === "cap") {
      add("path", { d: "M8.5 11.5Q20-.5 31.5 11.5z", fill: "#3a6ea5" });
      add("rect", { x: 20, y: 9.8, width: 13, height: 2.2, rx: 1.1, fill: "#2c5282" });
      add("rect", { x: 18.3, y: 5, width: 3.4, height: 2.6, rx: 0.6, fill: "#fbbf24" });
    }
    if (cfg.acc === "phones") {
      line("M6.5 19C6.5 4 33.5 4 33.5 19", 2);
      add("rect", { x: 3.2, y: 15.5, width: 4.2, height: 9, rx: 2, fill: "#2d3550" });
      add("rect", { x: 32.6, y: 15.5, width: 4.2, height: 9, rx: 2, fill: "#2d3550" });
    }
    // state marks
    if (st === "work") add("path", { d: "M31 3.4l.8 1.9 1.9.8-1.9.8-.8 1.9-.8-1.9-1.9-.8 1.9-.8z", fill: "#38bdf8" });
    if (st === "sleep") { var z = add("text", { x: 30.5, y: 9.5, "font-size": 8.5, "font-weight": 800, fill: "#cbd5ff", "font-family": "sans-serif" }); z.textContent = "z"; }
    if (st === "fail") { add("circle", { cx: 32, cy: 8, r: 3.8, fill: "#f43f5e" }); var ex = add("text", { x: 32, y: 10.6, "font-size": 7, "font-weight": 800, fill: "#fff", "text-anchor": "middle", "font-family": "sans-serif" }); ex.textContent = "!"; }
    return svg;
  }

  function makeRow(id) {
    var row = el("button", "rs-row"), av = el("span", "rs-av"), main = el("span", "rs-main"), name = el("strong"), sub = el("span", "rs-sub");
    var money_ = el("span", "rs-cost"), cost = el("em"), bar = el("span", "rs-bar"), fillBar = el("i");
    row.type = "button";
    main.appendChild(name); main.appendChild(sub); bar.appendChild(fillBar); money_.appendChild(cost); money_.appendChild(bar);
    row.appendChild(av); row.appendChild(main); row.appendChild(money_);
    row.addEventListener("click", function () { select(ST.selected === id ? "" : id); });
    return { el: row, av: av, name: name, sub: sub, cost: cost, fill: fillBar };
  }

  function renderRoster(ov) {
    var R = ST.refs, key = (ov.ofisler || []).map(function (o) { return o.id; }).join(",") + "|" +
      (ov.ajanlar || []).map(function (a) { return a.id + ":" + a.ofis; }).join(",");
    if (key !== ST.rosterKey) {
      ST.rosterKey = key; ST.rows = {}; R.roster.textContent = "";
      (ov.ofisler || []).forEach(function (o, oi) {
        var members = (ov.ajanlar || []).filter(function (a) { return a.ofis === o.id; });
        if (!members.length) return;
        var head = el("div", "rs-office"), dot = el("i");
        dot.style.background = FLOORS[oi % FLOORS.length][0];
        head.appendChild(dot); head.appendChild(el("span", "", o.ad || o.id));
        R.roster.appendChild(head);
        members.forEach(function (a) { var row = makeRow(a.id); ST.rows[a.id] = row; R.roster.appendChild(row.el); });
      });
    }
    var now = Date.now();
    (ov.ajanlar || []).forEach(function (a) {
      var r = ST.rows[a.id];
      if (!r) return;
      var st = agentState(a, now), b = a.bugun || {}, limit = Number(a.sinir_usd) || 0, spent = Number(b.maliyet_usd) || 0;
      var frac = limit > 0 ? Math.min(1, spent / limit) : 0;
      r.el.className = "rs-row " + st + (ST.selected === a.id ? " sel" : "");
      var col = ST.colors[a.id] || PALETTE[0], sig = st + "|" + col;
      if (r.sig !== sig) { r.sig = sig; r.av.textContent = ""; r.av.appendChild(robot(a.id, st, col, 34)); }   // redrawn only when its look changes
      r.name.textContent = a.ad;
      r.sub.textContent = st === "work" ? (a.arac ? actLong(a.arac) + (a.hedef ? " · " + a.hedef : "") : t("working")) :
        (st === "soon" ? t("soon") : (st === "fail" ? t("failed") : (a.ext ? t("sleeping") : a.model)));
      r.cost.textContent = a.ext ? a.alt : money(spent);
      r.fill.style.width = (frac * 100).toFixed(1) + "%";
      r.fill.style.background = tone(frac);
    });
  }
  function markRoster() {
    for (var id in ST.rows) { if (ST.rows.hasOwnProperty(id)) ST.rows[id].el.classList.toggle("sel", ST.selected === id); }
  }

  var TL_ICON = { basladi: "▶", ilerledi: "•", bitti: "✓", hata: "✕", limit: "!", komut: "›", plan: "◆" };
  function renderTimeline(snap, names) {
    var R = ST.refs, evs = (snap.ev || []).slice().reverse().slice(0, 10);
    R.timeline.textContent = "";
    if (!evs.length) { R.timeline.appendChild(el("li", "tl-empty", t("noEvents"))); return; }
    evs.forEach(function (e) {
      var li = el("li", "tl k-" + (e.tur || "")), body = el("div", "tl-body");
      li.appendChild(el("span", "tl-dot", TL_ICON[e.tur] || "•"));
      body.appendChild(el("span", "tl-text", evText(e, names)));
      body.appendChild(el("time", "", relTime(e.ts)));
      li.appendChild(body);
      R.timeline.appendChild(li);
    });
  }

  function renderPanel() {
    var R = ST.refs, snap = ST.snap, ok = !!(snap && snap.ok && snap.ov);
    R.dot.className = "ag-dot" + (ok ? " on" : "");
    R.status.textContent = ok ? t("online") : t("offline");
    var canPower = !!(snap && snap.power && ST.transport && ST.transport.power), waiting = Date.now() < (ST.powerUntil || 0);
    R.power.hidden = !canPower;
    R.power.className = "ps-power" + (ok ? " stop" : "");
    R.power.disabled = waiting;
    R.power.textContent = waiting ? t("powerWait") : t(ok ? "powerOff" : "powerOn");
    if (!ok) {
      R.sub.textContent = t(canPower ? "offlineHintPower" : "offlineHint"); setRing(0); R.spend.textContent = ""; R.limit.textContent = ""; R.meta.textContent = "";
      R.roster.textContent = ""; ST.rosterKey = ""; R.timeline.textContent = "";
      renderCard();
      return;
    }
    var ov = snap.ov, tot = ov.toplam || {}, ajanlar = ov.ajanlar || [];
    ajanlar = ajanlar.filter(function (a) { return !a.ext; });   // the coding assistant is not one of the company's agents
    var working = ajanlar.filter(function (a) { return a.durum === "calisiyor"; }).length;
    R.sub.textContent = ajanlar.length + " " + t("agentsWord") + (working ? " · " + working + " " + t("activeWord") : "");
    setRing(tot.sinir_usd > 0 ? tot.harcanan_usd / tot.sinir_usd : 0);
    R.spend.textContent = money(tot.harcanan_usd);
    R.limit.textContent = "/ " + money(tot.sinir_usd);
    R.meta.textContent = t("scan") + ": " + (ov.tarama_acik ? t("on") : t("off")) + " · " + t("queue") + ": " + (ov.kuyruk || 0);
    var names = {};
    ajanlar.forEach(function (a) { names[a.id] = a.ad; });
    renderRoster(ov);
    renderTimeline(snap, names);
    renderCard();
  }

  function renderCard() {
    var card = ST.refs.card, snap = ST.snap;
    ST.refs.back.hidden = !ST.selected;
    if (!ST.selected || !snap || !snap.ok) { card.hidden = true; return; }
    var a = null;
    (snap.ov.ajanlar || []).forEach(function (x) { if (x.id === ST.selected) a = x; });
    if (!a) { card.hidden = true; return; }
    card.hidden = false;
    card.textContent = "";
    var st0 = agentState(a, Date.now());
    card.className = "ag-card" + (ST.compact ? " compact" : "") + (st0 === "work" && ST.transport && ST.transport.send ? " has-stop" : "");
    var head = el("div", "ag-card-head"), st = agentState(a, Date.now()), rb = el("span", "ag-rb");
    rb.appendChild(robot(a.id, st, ST.colors[a.id] || PALETTE[0], 26));
    head.appendChild(rb);
    head.appendChild(el("strong", "", a.ad));
    head.appendChild(el("span", "ag-chip " + st, st === "work" ? t("working") : (st === "soon" ? t("soon") : (st === "fail" ? t("failed") : t("sleeping")))));
    var x = el("button", "ag-x", "×"); x.type = "button"; x.setAttribute("aria-label", t("close"));
    x.addEventListener("click", function () { deselect(); });
    var b = a.bugun || {};
    // a stuck or too-long run can be cut at any time (sends the /durdur command; the agent's process is killed)
    var stop = null;
    if (st === "work" && !a.ext && ST.transport && ST.transport.send) {
      stop = el("button", "ag-stop", t(ST.compact ? "stopShort" : "stopAgent")); stop.type = "button";
      stop.addEventListener("click", function () { stop.disabled = true; ST.transport.send("/durdur " + a.id); });
    }
    if (ST.compact) {
      // small screens: a slim one-line strip at the top, so the office keeps the whole screen
      card.appendChild(head);
      card.appendChild(el("span", "ag-brief", st === "work" && a.arac ? actLong(a.arac) + (a.hedef ? " · " + a.hedef : "") :
        a.ext ? a.alt : a.model + " · " + money(b.maliyet_usd) + " / " + money(a.sinir_usd)));
      if (stop) card.appendChild(stop);
      card.appendChild(x);
      return;
    }
    head.appendChild(x);
    card.appendChild(head);
    card.appendChild(el("p", "ag-desc", a.aciklama || ""));
    var rows = a.ext ? [[t("devReplies"), String(b.kosu || 0)], [t("devTokens"), String(b.girdi || 0)]] :
      [[t("model"), a.model], [t("runs"), String(b.kosu || 0)], [t("tokens"), (b.girdi || 0) + " / " + (b.cikti || 0)],
      [t("cost"), money(b.maliyet_usd) + " / " + money(a.sinir_usd)]];
    if (st === "work" && a.arac) rows.unshift([t("doing"), actLong(a.arac) + (a.hedef ? " · " + a.hedef : "")]);
    var dl = el("dl", "ag-stats");
    rows.forEach(function (r) { dl.appendChild(el("dt", "", r[0])); dl.appendChild(el("dd", "", r[1])); });
    card.appendChild(dl);
    if (stop) card.appendChild(stop);
  }

  // ---- the console -----------------------------------------------------------
  // **bold** is the only markup; everything else is text (never innerHTML)
  function fillText(node, text) {
    String(text).split(/(\*\*[^*\n]+\*\*)/).forEach(function (part) {
      var m = /^\*\*([^*\n]+)\*\*$/.exec(part);
      if (m) node.appendChild(el("strong", "", m[1]));
      else if (part) node.appendChild(document.createTextNode(part));
    });
  }
  function logLine(cls, text) {
    var R = ST.refs, log = R.log, m = el("div", "cs-msg " + cls);
    if (R.empty.parentNode) R.empty.parentNode.removeChild(R.empty);
    fillText(m, text);
    log.insertBefore(m, R.typing);
    while (log.firstChild !== R.typing && log.childNodes.length > 62) log.removeChild(log.firstChild);
    log.scrollTop = log.scrollHeight;
    return m;
  }
  function setTyping(on) {
    ST.refs.typing.hidden = !on;
    if (on) ST.refs.log.scrollTop = ST.refs.log.scrollHeight;
  }
  function submit(text) {
    text = String(text || "").replace(/[\u0000-\u001f]+/g, " ").trim();
    if (!text) return;
    if (!ST.transport || !ST.transport.send(text)) { logLine("err", t("unavailable")); return; }
    logLine("me", text);
    ST.refs.input.value = "";
    ST.pendingN++;
    setTyping(true);
    clearTimeout(ST.typingTimer);
    ST.typingTimer = setTimeout(function () { ST.pendingN = 0; setTyping(false); }, 180000);   // safety: never type forever
  }

  function setTab(name) {
    ST.tab = name === "akis" ? "akis" : "ajanlar";   // the console is not a tab: it opens as its own layer
    ["ajanlar", "akis"].forEach(function (k) {
      var T = ST.refs.tabs[k];
      T.btn.className = "ps-tab" + (k === ST.tab ? " on" : "");
      T.btn.setAttribute("aria-selected", k === ST.tab ? "true" : "false");
      T.pane.hidden = k !== ST.tab;
    });
  }

  // ---- the console as a layer ---------------------------------------------------
  // A separate layer over the whole screen: full screen on a phone, a card in the middle on a PC. On a phone the sheet is sized
  // to the *visible* viewport, so the on-screen keyboard shrinks it instead of pushing the page up.
  function phoneSheet() { return window.innerWidth < 720 || window.innerHeight < 480; }
  function fitConsole() {
    var R = ST.refs, ov = R.ov, fr = R.frame, vv = window.visualViewport, phone = phoneSheet();
    ov.className = "cs-overlay" + (phone ? " phone" : "");
    if (phone) {
      var top = vv ? vv.offsetTop : 0, left = vv ? vv.offsetLeft : 0, w = vv ? vv.width : window.innerWidth, h = vv ? vv.height : window.innerHeight;
      fr.style.top = top + "px"; fr.style.left = left + "px"; fr.style.width = w + "px"; fr.style.height = h + "px";
      if (vv && vv.height < window.innerHeight * 0.78) ov.className += " kb";   // keyboard is up: the header and the shortcuts make room
    } else { fr.style.top = fr.style.left = fr.style.width = fr.style.height = ""; }
    R.log.scrollTop = R.log.scrollHeight;
  }
  function openConsole() {
    var R = ST.refs;
    if (ST.consoleOpen) return;
    ST.consoleOpen = true;
    R.tabs.konsol.badge.hidden = true; R.ov.hidden = false; R.tabs.konsol.btn.classList.add("on");
    fitConsole();
    if (!("ontouchstart" in window)) R.input.focus();   // a phone keeps its keyboard down until you tap the field
  }
  function closeConsole() {
    var R = ST.refs;
    if (!ST.consoleOpen) return;
    ST.consoleOpen = false;
    R.input.blur(); R.ov.hidden = true; R.tabs.konsol.btn.classList.remove("on");
  }

  // ---- public API --------------------------------------------------------
  var CHIPS = [["coin", "chipCost", "/maliyet"], ["users", "chipAgents", "/ajanlar"], ["clipboard", "chipReport", "/rapor"],
    ["search", "chipAnalyze", "/analiz"], ["radar", "chipScan", "/tarama"], ["plan", "chipPlan", "/plan kuru ", true]];

  function mount(root, transport) {
    if (ST.root) return;
    ST.root = root; ST.transport = transport;
    ST.reduced = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    root.textContent = "";
    var wrap = el("div", "ag"), stage = el("div", "ag-stage"), canvas = el("canvas", "ag-canvas"), card = el("div", "ag-card");
    card.hidden = true;
    var back = el("button", "ag-back", "⤴ " + t("overview"));   // flies the camera back out to the whole office
    back.type = "button"; back.hidden = true;
    back.addEventListener("click", function () { deselect(); });
    stage.appendChild(canvas); stage.appendChild(back); stage.appendChild(card);

    // header: status + spending ring
    var side = el("aside", "ag-side"), head = el("div", "ps-head"), left = el("div", "ps-left"), top = el("div", "ps-status");
    var dot = el("i", "ag-dot"), status = el("strong", "", t("offline")), sub = el("span", "ps-sub", "");
    var spendRow = el("div", "ps-spend"), spend = el("b", "", ""), limit = el("small", "", ""), meta = el("div", "ps-meta", "");
    var who = el("div", "ps-who"); who.appendChild(status); who.appendChild(sub);
    var power = el("button", "ps-power", ""), tp = ST.transport;   // start / stop the agent company (only when the PC offers it)
    power.type = "button"; power.hidden = true;
    power.addEventListener("click", function () {
      var on = !(ST.snap && ST.snap.ok);
      if (!tp || !tp.power || Date.now() < (ST.powerUntil || 0)) return;
      ST.powerUntil = Date.now() + 9000; tp.power(on); renderPanel();
    });
    top.appendChild(dot); top.appendChild(who);
    spendRow.appendChild(spend); spendRow.appendChild(limit);
    left.appendChild(top); left.appendChild(spendRow); left.appendChild(meta); left.appendChild(power);
    var ringBox = el("div", "ps-ring"), ringSvg = svgEl("svg", { viewBox: "0 0 36 36" });
    ringSvg.appendChild(svgEl("circle", { cx: 18, cy: 18, r: 15.9155, fill: "none", stroke: "rgba(255,255,255,.1)", "stroke-width": 3.4 }));
    var arc = svgEl("circle", { cx: 18, cy: 18, r: 15.9155, fill: "none", stroke: "#34d399", "stroke-width": 3.4, "stroke-linecap": "round",
      "stroke-dasharray": "0 100", transform: "rotate(-90 18 18)", "class": "ps-arc" });
    ringSvg.appendChild(arc);
    var pct = el("b", "", "0%");
    ringBox.appendChild(ringSvg); ringBox.appendChild(pct);
    head.appendChild(left); head.appendChild(ringBox);

    // tabs
    var tabs = el("div", "ps-tabs"), panes = el("div", "ps-panes"), T = {};
    tabs.setAttribute("role", "tablist");
    [["ajanlar", "users", "tabAgents"], ["akis", "pulse", "tabFeed"], ["konsol", "terminal", "tabConsole"]].forEach(function (d) {
      var btn = el("button", "ps-tab"), badge = el("i", "ps-badge"), pane = d[0] === "konsol" ? null : el("div", "ps-pane");
      btn.type = "button"; btn.setAttribute("role", "tab");
      btn.appendChild(icon(d[1], 16)); btn.appendChild(el("span", "", t(d[2]))); btn.appendChild(badge);
      badge.hidden = true;
      btn.addEventListener("click", function () { if (d[0] === "konsol") openConsole(); else setTab(d[0]); });
      tabs.appendChild(btn);
      if (pane) panes.appendChild(pane);
      T[d[0]] = { btn: btn, pane: pane, badge: badge };
    });

    // pane 1: roster, pane 2: timeline
    var roster = el("div", "rs"), timeline = el("ul", "tl-list");
    T.ajanlar.pane.appendChild(roster);
    T.akis.pane.appendChild(timeline);

    // pane 3: console
    var log = el("div", "cs-log"), empty = el("div", "cs-empty"), typing = el("div", "cs-msg bot cs-typing"), chips = el("div", "cs-chips");
    empty.appendChild(icon("terminal", 26)); empty.appendChild(el("p", "", t("hintConsole")));
    typing.hidden = true; typing.appendChild(el("i")); typing.appendChild(el("i")); typing.appendChild(el("i"));
    log.appendChild(empty); log.appendChild(typing);
    var form = el("form", "cs-bar"), input = el("input"), send = el("button", "cs-send");
    input.type = "text"; input.maxLength = 2000; input.placeholder = t("placeholder"); input.autocomplete = "off";
    input.setAttribute("autocapitalize", "off"); input.setAttribute("autocorrect", "off"); input.spellcheck = false;
    send.type = "submit"; send.setAttribute("aria-label", t("send")); send.appendChild(icon("send", 18));
    CHIPS.forEach(function (c) {
      var b = el("button", "cs-chip"); b.type = "button";
      b.appendChild(icon(c[0], 14)); b.appendChild(el("span", "", t(c[1])));
      b.addEventListener("click", function () { if (c[3]) { input.value = c[2]; input.focus(); } else submit(c[2]); });
      chips.appendChild(b);
    });
    form.appendChild(input); form.appendChild(send);
    form.addEventListener("submit", function (e) { e.preventDefault(); submit(input.value); });
    // the console layer: header, log, shortcuts and the input, over the whole screen
    var ov = el("div", "cs-overlay"), backdrop = el("div", "cs-backdrop"), frame = el("section", "cs-frame"), chead = el("header", "cs-head");
    var cav = el("span", "cs-av"), ctitles = el("div", "cs-titles"), cclose = el("button", "cs-close", "×");
    cav.appendChild(robot("konsol", "work", "#38bdf8", 34));
    ctitles.appendChild(el("strong", "", t("tabConsole"))); ctitles.appendChild(el("small", "", t("consoleSub")));
    cclose.type = "button"; cclose.setAttribute("aria-label", t("close"));
    cclose.addEventListener("click", closeConsole);
    frame.setAttribute("role", "dialog"); frame.setAttribute("aria-label", t("tabConsole"));
    chead.appendChild(cav); chead.appendChild(ctitles); chead.appendChild(cclose);
    frame.appendChild(chead); frame.appendChild(log); frame.appendChild(chips); frame.appendChild(form);
    backdrop.addEventListener("click", closeConsole);
    ov.appendChild(backdrop); ov.appendChild(frame); ov.hidden = true;
    document.body.appendChild(ov);
    // iOS scrolls the page when the keyboard opens; the sheet follows the visible viewport instead
    function onViewport() { if (ST.consoleOpen) { fitConsole(); window.scrollTo(0, 0); } }
    if (window.visualViewport) { window.visualViewport.addEventListener("resize", onViewport); window.visualViewport.addEventListener("scroll", onViewport); }
    window.addEventListener("resize", onViewport);
    input.addEventListener("focus", function () { setTimeout(onViewport, 250); });

    side.appendChild(head); side.appendChild(tabs); side.appendChild(panes);
    wrap.appendChild(stage); wrap.appendChild(side); root.appendChild(wrap);
    ST.canvas = canvas; ST.ctx = canvas.getContext("2d");
    ST.refs = { power: power, dot: dot, status: status, sub: sub, spend: spend, limit: limit, meta: meta, arc: arc, pct: pct, roster: roster, timeline: timeline,
      log: log, empty: empty, typing: typing, tabs: T, card: card, input: input, back: back, ov: ov, frame: frame };
    setTab(ST.tab);
    canvas.addEventListener("click", function (e) {
      var r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, hit = "";
      for (var i = ST.hits.length - 1; i >= 0; i--) {
        var h = ST.hits[i];
        if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) { hit = h.id; break; }
      }
      select(hit === ST.selected ? "" : hit);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      if (ST.consoleOpen) closeConsole(); else if (ST.selected && ST.active) deselect();
    });
    if (window.ResizeObserver) new ResizeObserver(resize).observe(stage);
    window.addEventListener("resize", resize);
    resize();
    renderPanel();
  }

  // Selecting an agent starts the camera move; the clock is reset so the first step is gentle, not a jump.
  function select(id) {
    ST.selected = id || "";
    ST.camT = Date.now();
    markRoster(); renderCard(); draw(Date.now()); schedule();
  }
  function deselect() { select(""); }

  function shortNum(n) { n = Number(n) || 0; return n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : (n >= 1e3 ? Math.round(n / 1e3) + "k" : String(n)); }
  // The PC's own coding assistant (Claude Code / Codex) joins the office as one more desk in its own room, so you can see
  // what it is doing next to the agents. It has no cost or limit here: its row shows today's tokens instead.
  function withDev(snap) {
    if (!snap || !snap.ok || !snap.ov || !snap.dev) return snap;
    var d = snap.dev, ov = snap.ov, id = d.agent === "codex" ? "codex" : "claude", now = Date.now() / 1000;
    var working = d.state === "working";
    var agent = { id: id, ad: id === "codex" ? "Codex" : "Claude Code", ofis: "dev", model: "", aciklama: t("devDesc"), hazir: true, ext: true,
      durum: working ? "calisiyor" : "uyuyor", son: null, durum_ts: now - (d.state_s || 0), aktif_ts: now - (d.state_s || 0),
      arac: working && d.doing ? d.doing : null, hedef: null, sinir_usd: 0, alt: shortNum(d.today) + " tok",
      bugun: { kosu: d.replies || 0, girdi: d.today || 0, cikti: 0, maliyet_usd: 0 } };
    var out = {};
    for (var k in snap) { if (snap.hasOwnProperty(k)) out[k] = snap[k]; }
    out.ov = {};
    for (var j in ov) { if (ov.hasOwnProperty(j)) out.ov[j] = ov[j]; }
    out.ov.ofisler = (ov.ofisler || []).concat([{ id: "dev", ad: t("devOffice") }]);
    out.ov.ajanlar = (ov.ajanlar || []).concat([agent]);
    return out;
  }

  function update(snap) {
    snap = withDev(snap);
    var nowOk = !!(snap && snap.ok);
    if (nowOk !== !!ST.lastOk) ST.powerUntil = 0;   // the company really started or stopped: the button is free again
    ST.lastOk = nowOk;
    ST.snap = snap || null;
    if (!ST.root) return;
    renderPanel();
    if (ST.active) draw(Date.now());
  }

  // A reply to a command: replies is the full list so far; only the new ones are added.
  function reply(msg) {
    if (!ST.root || !msg) return;
    var key = msg.id || "-", n = ST.shown[key] || 0, list = msg.replies || [];
    for (var i = n; i < list.length; i++) logLine("bot", String(list[i]));
    ST.shown[key] = list.length;
    if (msg.error) logLine("err", msg.error === "timeout" ? t("timeout") : t("unavailable"));
    if (msg.done || msg.error) ST.pendingN = Math.max(0, ST.pendingN - 1);
    setTyping(ST.pendingN > 0);
    if ((list.length > n || msg.error) && !ST.consoleOpen) ST.refs.tabs.konsol.badge.hidden = false;   // an answer arrived while the console is closed
  }

  function setActive(on) {
    ST.active = !!on;
    if (!on) closeConsole();   // leaving the Agents screen closes the layer too
    if (ST.active) { resize(); draw(Date.now()); schedule(); } else if (ST.raf) { cancelAnimationFrame(ST.raf); ST.raf = 0; }
  }
  function setLang(l) { lang = l === "tr" ? "tr" : "en"; }

  window.DeskAgents = { mount: mount, update: update, reply: reply, setActive: setActive, setLang: setLang };
})();
