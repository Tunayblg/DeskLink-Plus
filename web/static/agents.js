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
      scan: "daily scan", on: "on", off: "off", last: "last"
    },
    tr: {
      title: "Ajanlar", online: "Ajan şirketi bağlı", offline: "Ajan şirketi çevrimdışı",
      offlineHint: "PC'de başlat (python ana.py).", spend: "Bugün", feed: "Hareketler",
      placeholder: "Ajanlara komut…", send: "Gönder", sleeping: "uyuyor", working: "çalışıyor",
      soon: "henüz hazır değil", runs: "bugün koşu", cost: "maliyet", limit: "sınır", model: "model",
      noEvents: "Henüz bir şey yok. Boştaki ajan harcamaz.", started: "başladı", done: "bitti",
      failed: "hata", limitHit: "limit doldu", cmd: "komut", unavailable: "Ajanlara ulaşılamadı.",
      timeout: "Henüz cevap yok. Sonra tekrar bak.", tokens: "token", close: "Kapat", queue: "kuyrukta",
      scan: "günlük tarama", on: "açık", off: "kapalı", last: "son"
    }
  };
  var lang = String((typeof navigator !== "undefined" && navigator.language) || "en").slice(0, 2) === "tr" ? "tr" : "en";
  function t(k) { return (STR[lang] && STR[lang][k]) || STR.en[k] || k; }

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

  function drawOffice(ctx, o, now, slot) {
    var floorA = o.color[0], floorB = o.color[1], gx = o.gx, gy = o.gy;
    // the slab and the checkered floor
    box(ctx, gx, gy, -SLAB, o.w, o.d, SLAB, "#1b1f2e");
    for (var i = 0; i < o.w; i++) {
      for (var j = 0; j < o.d; j++) {
        poly(ctx, [iso(gx + i, gy + j, 0), iso(gx + i + 1, gy + j, 0), iso(gx + i + 1, gy + j + 1, 0), iso(gx + i, gy + j + 1, 0)],
          (i + j) % 2 ? floorA : floorB);
      }
    }
    // the two back walls
    box(ctx, gx, gy - 0.12, 0, o.w, 0.12, 46, "#262b3d");
    box(ctx, gx - 0.12, gy, 0, 0.12, o.d, 46, "#2c3247");
    var items = [];
    o.members.forEach(function (a, k) { items.push({ a: a, k: k, dx: 0.7 + k * DESK_STEP }); });
    items.forEach(function (it) { drawDesk(ctx, o, it, now, slot); });
  }

  function drawDesk(ctx, o, it, now, slot) {
    var a = it.a, gx = o.gx + it.dx, gy = o.gy + 1.0, st = agentState(a, now), tm = now / 1000;
    var color = PALETTE[slot.n % PALETTE.length];
    slot.n++;
    var working = st === "work";
    // chair and desk
    box(ctx, gx + 0.55, gy + 1.35, 0, 0.55, 0.55, 9, "#2b2f42");
    box(ctx, gx, gy, 0, 1.5, 0.9, 14, st === "soon" ? "#4a4d5a" : "#8a6b4a");
    // keyboard
    box(ctx, gx + 0.35, gy + 0.55, 14, 0.7, 0.22, 1.6, "#cfd3de");
    // monitor: stand, frame, screen
    box(ctx, gx + 0.62, gy + 0.2, 14, 0.26, 0.2, 5, "#20232f");
    box(ctx, gx + 0.3, gy + 0.18, 19, 0.9, 0.1, 17, "#1a1c26");
    var s0 = iso(gx + 0.36, gy + 0.28, 21), s1 = iso(gx + 1.02, gy + 0.28, 21), s2 = iso(gx + 1.02, gy + 0.28, 34), s3 = iso(gx + 0.36, gy + 0.28, 34);
    poly(ctx, [s0, s1, s2, s3], working ? "#0b3a52" : (st === "fail" ? "#3a1620" : "#11141d"));
    if (working) {
      for (var l = 0; l < 4; l++) {
        var ph = (tm * 1.4 + l * 0.37) % 1, wl = 0.25 + 0.55 * ((Math.sin(tm * 2 + l * 1.7) + 1) / 2);
        var lz = 23 + l * 2.7, u0 = 0.4, u1 = u0 + wl * 0.55;
        poly(ctx, [iso(gx + u0, gy + 0.27, lz), iso(gx + u1, gy + 0.27, lz), iso(gx + u1, gy + 0.27, lz + 1.3), iso(gx + u0, gy + 0.27, lz + 1.3)],
          ph < 0.5 ? "#7dd3fc" : "#38bdf8");
      }
      var gp = iso(gx + 0.69, gy + 0.28, 28), glow = ctx.createRadialGradient(gp.x, gp.y, 2, gp.x, gp.y, 46);
      glow.addColorStop(0, "rgba(56,189,248,.34)"); glow.addColorStop(1, "rgba(56,189,248,0)");
      ctx.fillStyle = glow; ctx.fillRect(gp.x - 50, gp.y - 50, 100, 100);
    } else if (st === "fail") {
      var fp = iso(gx + 0.69, gy + 0.27, 28);
      ctx.fillStyle = "#f43f5e"; ctx.font = "bold 12px sans-serif"; ctx.textAlign = "center"; ctx.fillText("!", fp.x, fp.y + 4);
    } else if (st !== "soon") {
      var sp = iso(gx + 1.0, gy + 0.27, 22.5);
      ctx.fillStyle = (Math.floor(tm) % 2) ? "#2a3347" : "#46526f"; ctx.fillRect(sp.x - 1, sp.y - 1, 2.4, 2.4);
    }
    // the person
    var P = iso(gx + 0.82, gy + 1.62, 0), bob = working ? Math.sin(tm * 9) * 1.1 : (st === "sleep" ? Math.sin(tm * 1.4) * 0.9 : 0);
    if (ST.reduced) bob = 0;
    var dim = st === "soon" ? 0.45 : 1;
    ctx.globalAlpha = dim;
    ctx.fillStyle = "rgba(0,0,0,.28)"; ctx.beginPath(); ctx.ellipse(P.x, P.y + 1, 13, 5.5, 0, 0, 6.283); ctx.fill();
    // body
    round(ctx, P.x - 8, P.y - 25 + bob, 16, 22, 6); ctx.fillStyle = color; ctx.fill();
    // arms
    ctx.fillStyle = shade(color, 0.8);
    if (working) {
      var ax = Math.sin(tm * 14) * 2.2;
      round(ctx, P.x + 3, P.y - 21 + bob + ax * 0.3, 9, 5, 2.5); ctx.fill();
      round(ctx, P.x + 5, P.y - 16 + bob - ax * 0.3, 9, 5, 2.5); ctx.fill();
    } else {
      round(ctx, P.x + 4, P.y - 17 + bob, 8, 5, 2.5); ctx.fill();
    }
    // head
    var hy = P.y - 34 + bob + (st === "sleep" ? 3.5 : 0), hx = P.x + (st === "sleep" ? 2.2 : 0);
    ctx.fillStyle = "#f1c9a5"; ctx.beginPath(); ctx.arc(hx, hy, 9, 0, 6.283); ctx.fill();
    ctx.fillStyle = shade(color, 0.6); ctx.beginPath(); ctx.arc(hx, hy - 2.5, 9, 3.3, 6.12); ctx.fill();   // hair
    ctx.strokeStyle = "#2a2a35"; ctx.fillStyle = "#2a2a35"; ctx.lineWidth = 1.4; ctx.lineCap = "round";
    if (st === "sleep") {
      ctx.beginPath(); ctx.moveTo(hx - 5, hy + 1); ctx.lineTo(hx - 1.5, hy + 1); ctx.moveTo(hx + 1.5, hy + 1); ctx.lineTo(hx + 5, hy + 1); ctx.stroke();
    } else if (st === "fail") {
      ctx.beginPath(); ctx.moveTo(hx - 5, hy - 1); ctx.lineTo(hx - 2, hy + 2); ctx.moveTo(hx - 2, hy - 1); ctx.lineTo(hx - 5, hy + 2);
      ctx.moveTo(hx + 2, hy - 1); ctx.lineTo(hx + 5, hy + 2); ctx.moveTo(hx + 5, hy - 1); ctx.lineTo(hx + 2, hy + 2); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.arc(hx - 3, hy + 0.5, 1.5, 0, 6.283); ctx.arc(hx + 3, hy + 0.5, 1.5, 0, 6.283); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // sleeping z's, working dots
    if (st === "sleep" && !ST.reduced) {
      for (var z = 0; z < 3; z++) {
        var zp = (tm * 0.45 + z / 3) % 1;
        ctx.globalAlpha = Math.sin(zp * 3.14159) * 0.85;
        ctx.fillStyle = "#cbd5ff"; ctx.font = "bold " + (8 + zp * 6).toFixed(1) + "px sans-serif"; ctx.textAlign = "center";
        ctx.fillText("z", hx + 10 + zp * 10, hy - 8 - zp * 22);
      }
      ctx.globalAlpha = 1;
    }
    if (working) {
      var bx = hx + 4, by = hy - 24;
      round(ctx, bx - 14, by - 7, 28, 13, 6); ctx.fillStyle = "rgba(255,255,255,.92)"; ctx.fill();
      for (var d = 0; d < 3; d++) {
        ctx.fillStyle = "#38bdf8"; ctx.globalAlpha = 0.4 + 0.6 * Math.max(0, Math.sin(tm * 6 - d * 0.9));
        ctx.beginPath(); ctx.arc(bx - 7 + d * 7, by, 2.2, 0, 6.283); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    // selection ring
    if (ST.selected === a.id) {
      ctx.strokeStyle = "#38bdf8"; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(P.x, P.y + 1, 19, 8, 0, 0, 6.283); ctx.stroke();
    }
    // remember for hit testing and the screen-space labels (world -> screen)
    var cx = P.x * ST.scale + ST.ox, cy = (P.y - 18) * ST.scale + ST.oy;
    ST.hits.push({ id: a.id, x: cx - 46 * ST.scale, y: cy - 40 * ST.scale, w: 92 * ST.scale, h: 78 * ST.scale });
    slot.labels.push({ a: a, st: st, wx: iso(gx + 0.75, gy + 2.45, 0).x, wy: iso(gx + 0.75, gy + 2.45, 0).y, color: color });
  }

  function drawLabels(ctx, labels, offices) {
    ctx.save();
    ctx.setTransform(ST.dpr, 0, 0, ST.dpr, 0, 0);
    ctx.textAlign = "center";
    var small = ST.w < 520;
    offices.forEach(function (o) {
      var p = iso(o.gx + o.w / 2, o.gy, 46), sx = p.x * ST.scale + ST.ox, sy = p.y * ST.scale + ST.oy - 12;
      ctx.font = "600 " + (small ? 10 : 11) + "px -apple-system, Segoe UI, sans-serif";
      var tw = ctx.measureText(o.name).width + 16;
      round(ctx, sx - tw / 2, sy - 9, tw, 18, 9); ctx.fillStyle = "rgba(255,255,255,.1)"; ctx.fill();
      ctx.fillStyle = "#dbe2f5"; ctx.fillText(o.name, sx, sy + 4);
    });
    labels.forEach(function (L) {
      var sx = L.wx * ST.scale + ST.ox, sy = L.wy * ST.scale + ST.oy + 6, a = L.a;
      ctx.font = "600 " + (small ? 10 : 11) + "px -apple-system, Segoe UI, sans-serif";
      ctx.fillStyle = L.st === "soon" ? "#7d8496" : "#eef1f7"; ctx.fillText(a.ad, sx, sy);
      var limit = Number(a.sinir_usd) || 0, spent = Number((a.bugun || {}).maliyet_usd) || 0, frac = limit > 0 ? Math.min(1, spent / limit) : 0;
      var bw = 44;
      round(ctx, sx - bw / 2, sy + 5, bw, 4, 2); ctx.fillStyle = "rgba(255,255,255,.12)"; ctx.fill();
      if (frac > 0) { round(ctx, sx - bw / 2, sy + 5, Math.max(4, bw * frac), 4, 2); ctx.fillStyle = frac > 0.8 ? "#f43f5e" : (frac > 0.5 ? "#fbbf24" : "#34d399"); ctx.fill(); }
      ctx.font = "500 " + (small ? 8.5 : 9.5) + "px -apple-system, Segoe UI, sans-serif";
      ctx.fillStyle = "#7d8496";
      ctx.fillText(L.st === "soon" ? t("soon") : (a.model + " · " + money(spent)), sx, sy + 20);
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
