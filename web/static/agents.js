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
      placeholder: "Command for the agents…", send: "Send", sleeping: "asleep", working: "working",
      soon: "not ready yet", runs: "runs today", cost: "cost", limit: "limit", model: "model",
      noEvents: "Nothing yet. Idle agents cost nothing.", started: "started", done: "done",
      failed: "failed", limitHit: "limit reached", cmd: "command", unavailable: "Could not reach the agents.",
      timeout: "No answer yet. Check again later.", tokens: "tokens", close: "Close", queue: "queued",
      scan: "daily scan", on: "on", off: "off", last: "last", doing: "Now"
    },
    tr: {
      title: "Ajanlar", online: "Ajan şirketi bağlı", offline: "Ajan şirketi çevrimdışı",
      offlineHint: "PC'de başlat (python ana.py).", spend: "Bugün", feed: "Hareketler",
      placeholder: "Ajanlara komut…", send: "Gönder", sleeping: "uyuyor", working: "çalışıyor",
      soon: "henüz hazır değil", runs: "bugün koşu", cost: "maliyet", limit: "sınır", model: "model",
      noEvents: "Henüz bir şey yok. Boştaki ajan harcamaz.", started: "başladı", done: "bitti",
      failed: "hata", limitHit: "limit doldu", cmd: "komut", unavailable: "Ajanlara ulaşılamadı.",
      timeout: "Henüz cevap yok. Sonra tekrar bak.", tokens: "token", close: "Kapat", queue: "kuyrukta",
      scan: "günlük tarama", on: "açık", off: "kapalı", last: "son", doing: "Şimdi"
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
  function buildLayout(ov) {
    var offices = (ov.ofisler || []).map(function (o, i) {
      var members = (ov.ajanlar || []).filter(function (a) { return a.ofis === o.id; });
      var w = Math.max(3, Math.ceil(0.7 + members.length * DESK_STEP + 0.3));
      return { id: o.id, name: o.ad || o.id, members: members, w: w, d: 4, color: FLOORS[i % FLOORS.length], gx: 0, gy: 0,
        sw: (w + 4) * TW / 2, sh: (w + 4) * TH / 2, cx: 0, cy: 0 };
    }).filter(function (o) { return o.members.length > 0; });
    if (!offices.length) return { offices: [], box: null };
    var rows = [[offices[0]]], rest = offices.slice(1);
    while (rest.length) rows.push(rest.splice(0, 3));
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
  function layoutKey(ov) {
    return (ov.ofisler || []).map(function (o) { return o.id; }).join(",") + "|" +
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

  function drawOffice(ctx, o, now, slot) {
    var floorA = o.color[0], floorB = o.color[1], gx = o.gx, gy = o.gy, tm = now / 1000, hour = new Date(now).getHours();
    // the slab and the checkered floor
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
    onWallY(ctx, gx, gy, function () {
      rect(ctx, 0, 0, o.w * 32, 3, "rgba(0,0,0,.28)");
      var n = Math.max(1, Math.floor((o.w - 1) / 2.4));
      for (var k = 0; k < n; k++) drawWindow(ctx, 20 + k * 78, hour, tm);
      drawClock(ctx, o.w * 32 - 22, now);
    });
    onWallX(ctx, gx, gy, function () {
      rect(ctx, 0, 0, o.d * 32, 3, "rgba(0,0,0,.28)");
      drawShelf(ctx, 14, o.members.length * 7 + o.w);
      ctx.fillStyle = "#e9c46a"; ctx.fillRect(80, 16, 22, 28); ctx.fillStyle = "#264653"; ctx.fillRect(83, 19, 16, 22);
      ctx.fillStyle = "#f4a261"; ctx.beginPath(); ctx.arc(91, 30, 5, 0, 6.283); ctx.fill();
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
    yardimci: { hair: "#8a4b2a", style: "pony" }
  };
  function traitsFor(a, n) {
    return TRAITS[a.id] || { hair: ["#2b1f18", "#8a4b2a", "#c9a227", "#1f1a16"][n % 4], style: ["short", "pony", "bun", "short"][n % 4] };
  }

  function drawPerson(ctx, P, a, color, st, tm, n) {
    var tr = traitsFor(a, n), skin = SKIN[n % SKIN.length], working = st === "work", asleep = st === "sleep" || st === "soon", fail = st === "fail";
    var bob = ST.reduced ? 0 : (working ? Math.sin(tm * 9) * 1.1 : (asleep ? Math.sin(tm * 1.4) * 0.9 : 0));
    // shadow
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
    var cx = P.x * ST.scale + ST.ox, cy = (P.y - 20) * ST.scale + ST.oy;
    ST.hits.push({ id: a.id, x: cx - 48 * ST.scale, y: cy - 44 * ST.scale, w: 96 * ST.scale, h: 86 * ST.scale });
    var lab = iso(gx + 0.75, gy + 2.5, 0);
    slot.labels.push({ a: a, st: st, wx: lab.x, wy: lab.y, color: color });
  }

  function pill(ctx, cx, y, w, h, fill) { round(ctx, cx - w / 2, y, w, h, h / 2); ctx.fillStyle = fill; ctx.fill(); }

  function drawLabels(ctx, labels, offices) {
    ctx.save();
    ctx.setTransform(ST.dpr, 0, 0, ST.dpr, 0, 0);
    ctx.textAlign = "center";
    var small = ST.w < 520, fs = small ? 11 : 12.5, fs2 = small ? 9.5 : 10.5;
    offices.forEach(function (o, idx) {
      var p = iso(o.gx + o.w / 2, o.gy, 46), sx = p.x * ST.scale + ST.ox, sy = p.y * ST.scale + ST.oy - 14;
      ctx.font = "700 " + fs + "px -apple-system, Segoe UI, sans-serif";
      var tw = ctx.measureText(o.name).width + 26;
      pill(ctx, sx, sy - 10, tw, 21, "rgba(14,17,28,.82)");
      ctx.fillStyle = o.color[0].replace("#", "#"); ctx.beginPath(); ctx.arc(sx - tw / 2 + 11, sy + 0.5, 3.4, 0, 6.283); ctx.fill();
      ctx.fillStyle = "#f1f4fc"; ctx.textAlign = "left"; ctx.fillText(o.name, sx - tw / 2 + 19, sy + 4); ctx.textAlign = "center";
    });
    labels.forEach(function (L) {
      var sx = L.wx * ST.scale + ST.ox, sy = L.wy * ST.scale + ST.oy, a = L.a;
      ctx.font = "700 " + fs + "px -apple-system, Segoe UI, sans-serif";
      var line2 = L.st === "soon" ? t("soon") : (a.model + " · " + money((a.bugun || {}).maliyet_usd));
      ctx.font = "700 " + fs + "px -apple-system, Segoe UI, sans-serif";
      var w1 = ctx.measureText(a.ad).width;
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
    var every = ST.reduced ? 500 : (working ? 45 : 110);
    if (ts - ST.lastDraw >= every) { ST.lastDraw = ts; draw(Date.now()); }
    schedule();
  }
  function schedule() { if (!ST.raf && ST.active) ST.raf = requestAnimationFrame(frame); }

  function resize() {
    var c = ST.canvas, r = c.parentNode.getBoundingClientRect();
    var w = Math.max(10, Math.round(r.width)), h = Math.max(10, Math.round(r.height)), dpr = Math.min(2.5, window.devicePixelRatio || 1);
    if (w === ST.w && h === ST.h && dpr === ST.dpr) return;
    ST.w = w; ST.h = h; ST.dpr = dpr;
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
    if (key !== ST.layoutKey || !ST.layout) { ST.layout = buildLayout(snap.ov); ST.layoutKey = key; }
    var L = ST.layout;
    if (!L.box) { drawOffline(ctx, snap); return; }
    var bw = L.box.maxX - L.box.minX, bh = L.box.maxY - L.box.minY;
    ST.scale = Math.min(w / bw, h / bh, 1.7);
    ST.ox = (w - bw * ST.scale) / 2 - L.box.minX * ST.scale;
    ST.oy = (h - bh * ST.scale) / 2 - L.box.minY * ST.scale;
    // index agents by id so the freshest state is drawn
    var byId = {};
    (snap.ov.ajanlar || []).forEach(function (a) { byId[a.id] = a; });
    ST.hits = [];
    ctx.setTransform(ST.dpr * ST.scale, 0, 0, ST.dpr * ST.scale, ST.dpr * ST.ox, ST.dpr * ST.oy);
    var slot = { n: 0, labels: [] };
    L.offices.slice().sort(function (a, b) { return (a.gx + a.gy) - (b.gx + b.gy); }).forEach(function (o) {
      o.members = o.members.map(function (m) { return byId[m.id] || m; });
      drawOffice(ctx, o, now, slot);
    });
    drawLabels(ctx, slot.labels, L.offices);
  }

  function drawOffline(ctx, snap) {
    ctx.save();
    ctx.setTransform(ST.dpr, 0, 0, ST.dpr, 0, 0);
    ctx.textAlign = "center"; ctx.fillStyle = "#7d8496";
    ctx.font = "600 15px -apple-system, Segoe UI, sans-serif";
    ctx.fillText(t("offline"), ST.w / 2, ST.h / 2 - 6);
    ctx.font = "12px -apple-system, Segoe UI, sans-serif";
    ctx.fillText(t("offlineHint"), ST.w / 2, ST.h / 2 + 14);
    ctx.restore();
    ST.hits = [];
  }

  // ---- the panel around the picture --------------------------------------
  function evText(e, names) {
    var who = names[e.ajan] || e.ajan || "", tur = e.tur;
    if (tur === "basladi") return who + " " + t("started");
    if (tur === "bitti") return who + " " + t("done") + " · " + (e.sure_sn || 0) + "s · " + money(e.maliyet_usd);
    if (tur === "hata") return who + " " + t("failed");
    if (tur === "limit") return who + " " + t("limitHit");
    if (tur === "komut") return t("cmd") + (who ? " → " + who : "") + " (" + (e.kaynak || "") + ")";
    if (tur === "ilerledi") return who + " ▸ " + actLong(e.arac) + (e.hedef ? " · " + e.hedef : "");
    return tur || "";
  }
  function hhmm(ts) {
    if (!ts) return "";
    var d = new Date(ts * 1000);
    return ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
  }

  function renderPanel() {
    var R = ST.refs, snap = ST.snap, ok = !!(snap && snap.ok && snap.ov);
    R.dot.className = "ag-dot" + (ok ? " on" : "");
    R.status.textContent = ok ? t("online") : t("offline");
    if (!ok) { R.spend.textContent = ""; R.bar.firstChild.style.width = "0"; R.feed.textContent = ""; return; }
    var ov = snap.ov, tot = ov.toplam || {}, frac = tot.sinir_usd > 0 ? Math.min(1, tot.harcanan_usd / tot.sinir_usd) : 0;
    R.spend.textContent = t("spend") + " " + money(tot.harcanan_usd) + " / " + money(tot.sinir_usd);
    R.bar.firstChild.style.width = (frac * 100).toFixed(1) + "%";
    R.bar.firstChild.style.background = frac > 0.8 ? "#f43f5e" : (frac > 0.5 ? "#fbbf24" : "#34d399");
    R.meta.textContent = t("scan") + ": " + (ov.tarama_acik ? t("on") : t("off")) + " · " + t("queue") + ": " + (ov.kuyruk || 0);
    var names = {};
    (ov.ajanlar || []).forEach(function (a) { names[a.id] = a.ad; });
    var evs = (snap.ev || []).slice().reverse().slice(0, 7);
    R.feed.textContent = "";
    if (!evs.length) { R.feed.appendChild(el("li", "empty", t("noEvents"))); }
    evs.forEach(function (e) {
      var li = el("li", "k-" + (e.tur || ""));
      li.appendChild(el("time", "", hhmm(e.ts)));
      li.appendChild(el("span", "", evText(e, names)));
      R.feed.appendChild(li);
    });
    renderCard();
  }

  function renderCard() {
    var card = ST.refs.card, snap = ST.snap;
    if (!ST.selected || !snap || !snap.ok) { card.hidden = true; return; }
    var a = null;
    (snap.ov.ajanlar || []).forEach(function (x) { if (x.id === ST.selected) a = x; });
    if (!a) { card.hidden = true; return; }
    card.hidden = false;
    card.textContent = "";
    var head = el("div", "ag-card-head");
    head.appendChild(el("strong", "", a.ad));
    var st = agentState(a, Date.now());
    head.appendChild(el("span", "ag-chip " + st, st === "work" ? t("working") : (st === "soon" ? t("soon") : (st === "fail" ? t("failed") : t("sleeping")))));
    var x = el("button", "ag-x", "×"); x.type = "button"; x.setAttribute("aria-label", t("close"));
    x.addEventListener("click", function () { ST.selected = ""; renderCard(); });
    head.appendChild(x);
    card.appendChild(head);
    card.appendChild(el("p", "ag-desc", a.aciklama || ""));
    var b = a.bugun || {}, rows = [[t("model"), a.model], [t("runs"), String(b.kosu || 0)], [t("tokens"), (b.girdi || 0) + " / " + (b.cikti || 0)],
      [t("cost"), money(b.maliyet_usd) + " / " + money(a.sinir_usd)]];
    if (st === "work" && a.arac) rows.unshift([t("doing"), actLong(a.arac) + (a.hedef ? " · " + a.hedef : "")]);
    var dl = el("dl", "ag-stats");
    rows.forEach(function (r) { dl.appendChild(el("dt", "", r[0])); dl.appendChild(el("dd", "", r[1])); });
    card.appendChild(dl);
  }

  function logLine(cls, text) {
    var log = ST.refs.log, p = el("div", "ag-line " + cls, text);
    log.appendChild(p);
    while (log.childNodes.length > 40) log.removeChild(log.firstChild);
    log.scrollTop = log.scrollHeight;
    return p;
  }

  function submit(text) {
    text = String(text || "").replace(/[\u0000-\u001f]+/g, " ").trim();
    if (!text) return;
    if (!ST.transport || !ST.transport.send(text)) { logLine("err", t("unavailable")); return; }
    logLine("me", "› " + text);
    ST.refs.input.value = "";
  }

  // ---- public API --------------------------------------------------------
  function mount(root, transport) {
    if (ST.root) return;
    ST.root = root; ST.transport = transport;
    ST.reduced = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    root.textContent = "";
    var wrap = el("div", "ag"), stage = el("div", "ag-stage"), canvas = el("canvas", "ag-canvas"), card = el("div", "ag-card");
    card.hidden = true;
    stage.appendChild(canvas); stage.appendChild(card);
    var side = el("aside", "ag-side"), top = el("div", "ag-top"), dot = el("i", "ag-dot"), status = el("span", "ag-status", t("offline"));
    top.appendChild(dot); top.appendChild(status);
    var spend = el("div", "ag-spend"), bar = el("div", "ag-bar"), meta = el("div", "ag-meta");
    bar.appendChild(el("i"));
    var feedHead = el("h3", "", t("feed")), feed = el("ul", "ag-feed"), log = el("div", "ag-log");
    var chips = el("div", "ag-chips");
    ["/maliyet", "/ajanlar", "/analiz", "/tarama"].forEach(function (c) {
      var b = el("button", "ag-chip-btn", c); b.type = "button";
      b.addEventListener("click", function () { submit(c); });
      chips.appendChild(b);
    });
    var form = el("form", "ag-cmd"), input = el("input"), send = el("button", "", t("send"));
    input.type = "text"; input.maxLength = 2000; input.placeholder = t("placeholder"); input.autocomplete = "off";
    input.setAttribute("autocapitalize", "off"); input.setAttribute("autocorrect", "off"); input.spellcheck = false;
    send.type = "submit";
    form.appendChild(input); form.appendChild(send);
    form.addEventListener("submit", function (e) { e.preventDefault(); submit(input.value); });
    [top, spend, bar, meta, feedHead, feed, log, chips, form].forEach(function (n) { side.appendChild(n); });
    wrap.appendChild(stage); wrap.appendChild(side); root.appendChild(wrap);
    ST.canvas = canvas; ST.ctx = canvas.getContext("2d");
    ST.refs = { dot: dot, status: status, spend: spend, bar: bar, meta: meta, feed: feed, log: log, card: card, input: input };
    canvas.addEventListener("click", function (e) {
      var r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, hit = "";
      for (var i = ST.hits.length - 1; i >= 0; i--) {
        var h = ST.hits[i];
        if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) { hit = h.id; break; }
      }
      ST.selected = hit === ST.selected ? "" : hit;
      renderCard(); draw(Date.now());
    });
    if (window.ResizeObserver) new ResizeObserver(resize).observe(stage);
    window.addEventListener("resize", resize);
    resize();
    renderPanel();
  }

  function update(snap) {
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
  }

  function setActive(on) {
    ST.active = !!on;
    if (ST.active) { resize(); draw(Date.now()); schedule(); } else if (ST.raf) { cancelAnimationFrame(ST.raf); ST.raf = 0; }
  }
  function setLang(l) { lang = l === "tr" ? "tr" : "en"; }

  window.DeskAgents = { mount: mount, update: update, reply: reply, setActive: setActive, setLang: setLang };
})();
