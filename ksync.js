/* Kiné : synchro de la progression entre le Mac et le téléphone (espace en ligne privé Supabase) */
(function(){
  /* iPhone / téléphone : classe kphone sur <html> (jamais dans l'app Mac) */
  try { if (location.protocol !== "kine:" && window.KSYNC_TEST_ELECTRON !== true && (matchMedia("(max-width:820px)").matches || /iPhone|iPod/.test(navigator.userAgent))) document.documentElement.classList.add("kphone"); } catch(e){}
  if (window.KSYNC) return;
  var U = "https://exhwkkucnkdwsqbrblln.supabase.co", K = "sb_publishable_HxGfOrJfSR1eGoBXJqFdaQ_Lb7D2Xmv", EMAIL = "srousseau2006@gmail.com";
  var LS; try { LS = window.localStorage; } catch (e) { return; }
  if (!LS) return;
  var P = Storage.prototype, oSet = P.setItem, oRem = P.removeItem, oGet = P.getItem;
  var SKEY = "kine.sync.session", MKEY = "kine.sync.meta", QKEY = "kine.sync.queue", LKEY = "kine.sync.last", UKEY = "kine.sync.up";
  var ELECTRON = location.protocol === "kine:" || window.KSYNC_TEST_ELECTRON === true;
  function g(k){ try { return oGet.call(LS, k); } catch (e) { return null; } }
  function s(k, v){ try { oSet.call(LS, k, v); } catch (e) {} }
  function rm(k){ try { oRem.call(LS, k); } catch (e) {} }
  function J(k, d){ try { return JSON.parse(g(k)) || d; } catch (e) { return d; } }
  function skip(k){ return !k || /^kine\.sync\./.test(k) || /^sb-/.test(k) || /(api|clé|cle_|key|token|secret|password)/i.test(k); }

  /* ---- session ---- */
  function sess(){ return J(SKEY, null); }
  function setSess(o){
    if (!o || !o.access_token) return null;
    var x = { a: o.access_token, r: o.refresh_token, e: Date.now() + (o.expires_in || 3600) * 1000, m: (o.user && o.user.email) || EMAIL };
    s(SKEY, JSON.stringify(x)); tellSW(x); return x;
  }
  function tellSW(x){
    try {
      if (ELECTRON || !window.isSecureContext || !window.caches) return;
      var ctl = navigator.serviceWorker && navigator.serviceWorker.controller, base = ctl ? ctl.scriptURL.replace(/sw\.js.*$/, "") : new URL("./", location.href).href;
      caches.open("kine-auth").then(function(c){ return c.put(new Request(base + "__tok"), new Response(JSON.stringify({ a: x.a, e: x.e }))); }).catch(function(){});
      if (navigator.serviceWorker && navigator.serviceWorker.controller) navigator.serviceWorker.controller.postMessage({ tok: x.a });
    } catch (e) {}
  }
  function api(path, opt){
    opt = opt || {};
    opt.headers = Object.assign({ apikey: K, "Content-Type": "application/json" }, opt.headers || {});
    return fetch(U + path, opt);
  }
  var refreshing = null;
  function tok(){
    var x = sess(); if (!x) return Promise.resolve(null);
    if (Date.now() < x.e - 60000) return Promise.resolve(x);
    if (refreshing) return refreshing;
    refreshing = api("/auth/v1/token?grant_type=refresh_token", { method: "POST", body: JSON.stringify({ refresh_token: x.r }) })
      .then(function(res){
        if (!res.ok) { if (res.status === 400 || res.status === 401) { rm(SKEY); fire(); } return null; }
        return res.json().then(setSess);
      })
      .catch(function(){ return null; })
      .then(function(v){ refreshing = null; return v; });
    return refreshing;
  }
  function errMsg(j){
    var m = String(j.msg || j.error_description || j.message || j.error || "Erreur inconnue");
    if (/invalid login|invalid_grant|invalid credentials/i.test(m)) return "E-mail ou mot de passe incorrect.";
    if (/not confirmed/i.test(m)) return "Confirme d'abord ton adresse : clique sur le lien reçu par e-mail, puis reviens ici.";
    if (/already registered|already exists/i.test(m)) return "Ce compte existe déjà : utilise « Se connecter ».";
    if (/at least|password should/i.test(m)) return "Mot de passe trop court : au moins 6 caractères.";
    if (/rate limit|too many/i.test(m)) return "Trop d'essais d'affilée : attends quelques minutes.";
    return m;
  }
  function login(email, pw){
    return api("/auth/v1/token?grant_type=password", { method: "POST", body: JSON.stringify({ email: email, password: pw }) })
      .then(function(res){ return res.json().catch(function(){ return {}; }).then(function(j){ if (!res.ok) throw new Error(errMsg(j)); setSess(j); return firstSync(); }); });
  }
  function signup(email, pw){
    return api("/auth/v1/signup", { method: "POST", body: JSON.stringify({ email: email, password: pw }) })
      .then(function(res){ return res.json().catch(function(){ return {}; }).then(function(j){
        if (!res.ok) throw new Error(errMsg(j));
        if (j.access_token) { setSess(j); return firstSync().then(function(){ return "ok"; }); }
        return "mail";
      }); });
  }
  function logout(){ rm(SKEY); fire(); }

  /* ---- suivi des changements ---- */
  function mark(k){
    var q = J(QKEY, {}); q[k] = Date.now();
    s(QKEY, JSON.stringify(q)); sched();
  }
  P.setItem = function(k, v){ var mine = this === LS && !skip(k), old = mine ? oGet.call(this, k) : null; oSet.call(this, k, v); if (mine && old !== String(v)) mark(k); };
  P.removeItem = function(k){ var mine = this === LS && !skip(k), old = mine ? oGet.call(this, k) : null; oRem.call(this, k); if (mine && old !== null) mark(k); };
  /* fusion de deux progressions : on garde le meilleur des deux (scores max, cases cochées des deux côtés) */
  function isObj(o){ return o && typeof o === "object" && !Array.isArray(o); }
  function merge(a, b){
    if (isObj(a) && isObj(b)) { var o = {}, k; for (k in a) o[k] = a[k]; for (k in b) o[k] = (k in a) ? merge(a[k], b[k]) : b[k]; return o; }
    if (Array.isArray(a) && Array.isArray(b)) { var seen = {}, out = []; a.concat(b).forEach(function(x){ var j = JSON.stringify(x); if (!seen[j]) { seen[j] = 1; out.push(x); } }); return out; }
    if (typeof a === "number" && typeof b === "number") return Math.max(a, b);
    if (typeof a === "boolean" && typeof b === "boolean") return a || b;
    return b === undefined || b === null ? a : b;
  }

  var tmr = null;
  function sched(){ clearTimeout(tmr); tmr = setTimeout(push, 1500); }
  var pushing = false;
  function push(){
    if (pushing) { sched(); return Promise.resolve(); }
    var q = J(QKEY, {}), ks = Object.keys(q);
    if (!ks.length) return Promise.resolve();
    pushing = true;
    return tok().then(function(x){
      if (!x) return;
      var rows = ks.map(function(k){ return { k: k, v: g(k), t: q[k] }; });
      return api("/rest/v1/kv?on_conflict=user_id,k", { method: "POST", headers: { Authorization: "Bearer " + x.a, Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(rows) })
        .then(function(res){
          if (!res.ok) return;
          var q2 = J(QKEY, {}), m2 = J(MKEY, {}); ks.forEach(function(k){ if (q2[k] === q[k]) delete q2[k]; m2[k] = Math.max(m2[k] || 0, q[k]); });
          s(QKEY, JSON.stringify(q2)); s(MKEY, JSON.stringify(m2)); s(LKEY, String(Date.now())); fire();
        });
    }).catch(function(){}).then(function(){ pushing = false; });
  }
  function pull(){
    return tok().then(function(x){
      if (!x) return 0;
      return api("/rest/v1/kv?select=k,v,t", { headers: { Authorization: "Bearer " + x.a } }).then(function(res){
        if (!res.ok) return 0;
        return res.json().then(function(rows){
          var m = J(MKEY, {}), q = J(QKEY, {}), ch = 0;
          rows.forEach(function(o){
            if (skip(o.k)) return;
            if (m[o.k] && m[o.k] >= o.t) return;
            var cur = g(o.k);
            if (q[o.k]) {
              /* changé des deux côtés : on fusionne si ce sont des données JSON, sinon le changement local gagne */
              try { var A = JSON.parse(o.v), B = JSON.parse(cur); if (A && B && typeof A === "object" && typeof B === "object") { var mg = JSON.stringify(merge(A, B)); if (mg !== cur) { s(o.k, mg); ch++; } } } catch (e) {}
              m[o.k] = o.t; q[o.k] = Math.max(Date.now(), o.t + 1); s(QKEY, JSON.stringify(q)); return;
            }
            if (o.v == null) { if (cur != null) { rm(o.k); ch++; } }
            else if (cur !== o.v) { s(o.k, o.v); ch++; }
            m[o.k] = o.t;
          });
          s(MKEY, JSON.stringify(m)); s(LKEY, String(Date.now())); fire();
          return ch;
        });
      });
    }).catch(function(){ return 0; });
  }
  function firstSync(){
    return tok().then(function(x){
      if (!x) return;
      return api("/rest/v1/kv?select=k", { headers: { Authorization: "Bearer " + x.a } }).then(function(res){ return res.ok ? res.json() : []; }).then(function(rows){
        var have = {}; rows.forEach(function(o){ have[o.k] = 1; });
        return pull().then(function(){
          var q = J(QKEY, {}), now = Date.now();
          for (var i = 0; i < LS.length; i++) { var k = LS.key(i); if (!skip(k) && !have[k] && !q[k]) q[k] = now; }
          s(QKEY, JSON.stringify(q));
          return push();
        });
      });
    }).then(function(){ fire(); });
  }

  /* ---- envoi des cours (depuis l'app Mac seulement) ---- */
  function key(p){ return p.split("/").map(function(seg){ return seg.replace(/[^A-Za-z0-9_.\-]/g, function(c){ return "~" + c.codePointAt(0).toString(16) + "~"; }); }).join("/"); }
  var upState = null;
  function uploadAll(onProg){
    if (!ELECTRON) return Promise.reject(new Error("À faire depuis l'app Kiné du Mac."));
    if (upState) return upState;
    upState = fetch("/kine-files.json", { cache: "no-store" }).then(function(r){ if (!r.ok) throw new Error("Liste des fichiers introuvable : installe la dernière mise à jour."); return r.json(); }).then(function(list){
      var up = J(UKEY, {}), todo = list.filter(function(f){ return up[f.p] !== f.h; }), done = 0, fail = 0, total = todo.length, bytes = 0;
      var apps = {}; list.forEach(function(f){ var mm = /^([^/]+)\/index\.html$/.exec(f.p); if (mm) apps[mm[1]] = 1; });
      function one(f){
        return tok().then(function(x){
          if (!x) throw new Error("Session expirée : reconnecte-toi.");
          return fetch("/" + f.p).then(function(r){ if (!r.ok) throw 0; return r.blob(); }).then(function(b){
            return fetch(U + "/storage/v1/object/kine/" + key(f.p), { method: "POST", headers: { Authorization: "Bearer " + x.a, apikey: K, "x-upsert": "true", "Content-Type": b.type || "application/octet-stream" }, body: b })
              .then(function(res){ if (!res.ok) throw 0; up[f.p] = f.h; bytes += f.s; if (done % 10 === 0) s(UKEY, JSON.stringify(up)); });
          });
        }).catch(function(e){ fail++; if (e && e.message) throw e; }).then(function(){ done++; if (onProg) onProg(done, total, fail, bytes); });
      }
      var i = 0;
      function worker(){ if (i >= todo.length) return Promise.resolve(); var f = todo[i++]; return one(f).then(worker); }
      var ws = []; for (var w = 0; w < 4; w++) ws.push(worker());
      return Promise.all(ws).then(function(){
        s(UKEY, JSON.stringify(up));
        return tok().then(function(x){
          var appsBlob = new Blob([JSON.stringify(Object.keys(apps))], { type: "application/json" });
          return fetch(U + "/storage/v1/object/kine/_apps.json", { method: "POST", headers: { Authorization: "Bearer " + x.a, apikey: K, "x-upsert": "true", "Content-Type": "application/json" }, body: appsBlob });
        }).then(function(){ return { total: total, fail: fail }; });
      });
    }).then(function(v){ upState = null; return v; }, function(e){ upState = null; throw e; });
    return upState;
  }
  function pendingUploads(){
    if (!ELECTRON) return Promise.resolve(0);
    return fetch("/kine-files.json", { cache: "no-store" }).then(function(r){ if (!r.ok) throw 0; return r.json(); }).then(function(list){ var up = J(UKEY, {}); return list.filter(function(f){ return up[f.p] !== f.h; }).length; }).catch(function(){ return -1; });
  }

  /* ---- interface ---- */
  var subs = [];
  function fire(){ subs.forEach(function(f){ try { f(); } catch (e) {} }); }
  function ago(t){ if (!t) return "jamais"; var m = Math.round((Date.now() - t) / 60000); if (m < 1) return "à l'instant"; if (m < 60) return "il y a " + m + " min"; var h = Math.round(m / 60); if (h < 24) return "il y a " + h + " h"; return "il y a " + Math.round(h / 24) + " j"; }
  function esc(t){ return String(t).replace(/[&<>"]/g, function(c){ return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  var CSS = ".ksy-chip{position:fixed;left:14px;bottom:14px;z-index:9000;border:1px solid var(--line,#8884);background:var(--card,#fff);color:var(--ink,#111);border-radius:999px;padding:7px 12px;font:600 13px/1 system-ui,-apple-system,sans-serif;cursor:pointer;box-shadow:0 4px 18px #0002}"
    + ".ksy-ov{position:fixed;inset:0;z-index:9100;background:#0007;display:flex;align-items:center;justify-content:center;padding:16px}"
    + ".ksy-box{background:var(--card,#fff);color:var(--ink,#111);border-radius:16px;max-width:420px;width:100%;padding:22px;font:15px/1.45 system-ui,-apple-system,sans-serif;box-shadow:0 20px 60px #0005}"
    + ".ksy-box h3{margin:0 0 6px;font-size:19px}.ksy-box p{margin:6px 0;opacity:.85}.ksy-box label{display:block;margin:12px 0 4px;font-weight:600;font-size:13px}"
    + ".ksy-box input{width:100%;box-sizing:border-box;padding:11px 12px;border-radius:10px;border:1px solid #8886;background:transparent;color:inherit;font-size:16px}"
    + ".ksy-row{display:flex;gap:8px;flex-wrap:wrap;margin-top:16px}.ksy-row button{flex:1;min-width:140px;padding:11px 12px;border-radius:10px;border:0;font:600 14px system-ui,-apple-system,sans-serif;cursor:pointer;background:#8882;color:inherit}"
    + ".ksy-row button.p{background:var(--kcol,#3E63DD);color:#fff}.ksy-err{color:#E5484D;font-weight:600;min-height:1.2em}.ksy-bar{height:8px;border-radius:9px;background:#8883;overflow:hidden;margin-top:10px}.ksy-bar i{display:block;height:100%;background:var(--kcol,#3E63DD);width:0}";
  function style(){ if (document.getElementById("ksy-css")) return; var st = document.createElement("style"); st.id = "ksy-css"; st.textContent = CSS; document.head.appendChild(st); }
  function open(){
    style();
    var ov = document.createElement("div"); ov.className = "ksy-ov";
    ov.innerHTML = '<div class="ksy-box" role="dialog" aria-label="Synchronisation"></div>';
    var box = ov.firstChild;
    function close(){ ov.remove(); }
    ov.addEventListener("click", function(e){ if (e.target === ov) close(); });
    function render(){
      var x = sess();
      if (!x) {
        box.innerHTML = '<h3>☁︎ Synchroniser Kiné</h3><p>Connecte-toi pour retrouver ta progression sur le Mac et sur le téléphone.</p>'
          + '<label>E-mail</label><input type="email" autocomplete="username" value="' + esc(EMAIL) + '" data-e>'
          + '<label>Mot de passe</label><input type="password" autocomplete="current-password" placeholder="au moins 6 caractères" data-p>'
          + '<p class="ksy-err" data-err></p>'
          + '<div class="ksy-row"><button class="p" data-in>Se connecter</button><button data-up>Créer mon compte (1re fois)</button></div>'
          + '<div class="ksy-row"><button data-x>Fermer</button></div>';
        var E = box.querySelector("[data-e]"), Pw = box.querySelector("[data-p]"), err = box.querySelector("[data-err]");
        function go(fn){
          err.textContent = "";
          if (!E.value || !Pw.value) { err.textContent = "Remplis l'e-mail et le mot de passe."; return; }
          box.querySelectorAll("button").forEach(function(b){ b.disabled = true; });
          fn(E.value.trim(), Pw.value).then(function(r){
            if (r === "mail") { box.innerHTML = '<h3>📩 Vérifie ta boîte mail</h3><p>Un e-mail de confirmation vient d\'être envoyé à <b>' + esc(E.value) + '</b>. Clique sur le lien qu\'il contient (la page qui s\'ouvre ensuite peut afficher une erreur, ce n\'est pas grave), puis reviens ici et clique sur « Se connecter ».</p><div class="ksy-row"><button class="p" data-back>J\'ai confirmé, me connecter</button></div>'; box.querySelector("[data-back]").onclick = render; return; }
            render(); if (window.KSYNC.onLogin) window.KSYNC.onLogin();
          }).catch(function(e){ err.textContent = e.message || String(e); box.querySelectorAll("button").forEach(function(b){ b.disabled = false; }); });
        }
        box.querySelector("[data-in]").onclick = function(){ go(login); };
        box.querySelector("[data-up]").onclick = function(){ go(signup); };
        Pw.addEventListener("keydown", function(e){ if (e.key === "Enter") go(login); });
        box.querySelector("[data-x]").onclick = close;
        return;
      }
      box.innerHTML = '<h3>☁︎ Synchro activée</h3><p>Connecté : <b>' + esc(x.m) + '</b><br>Dernière synchro : <span data-l>' + ago(+g(LKEY)) + '</span></p>'
        + (ELECTRON ? '<p data-upinfo>Cours en ligne pour le téléphone : vérification…</p><div class="ksy-bar" hidden data-bar><i></i></div>' : '')
        + '<p class="ksy-err" data-err></p>'
        + '<div class="ksy-row"><button class="p" data-sync>Synchroniser maintenant</button>' + (ELECTRON ? '<button data-send hidden>Envoyer les cours en ligne</button>' : '') + '</div>'
        + '<div class="ksy-row"><button data-out>Se déconnecter</button><button data-x>Fermer</button></div>';
      var err = box.querySelector("[data-err]");
      box.querySelector("[data-x]").onclick = close;
      box.querySelector("[data-out]").onclick = function(){ logout(); render(); };
      box.querySelector("[data-sync]").onclick = function(){ var b = this; b.disabled = true; pull().then(function(ch){ return push().then(function(){ return ch; }); }).then(function(ch){ b.disabled = false; box.querySelector("[data-l]").textContent = ago(+g(LKEY)); if (ch) toast(ch); }); };
      if (ELECTRON) {
        var info = box.querySelector("[data-upinfo]"), send = box.querySelector("[data-send]"), bar = box.querySelector("[data-bar]");
        pendingUploads().then(function(n){
          if (!info.isConnected) return;
          if (n < 0) { info.textContent = "Cours en ligne : installe d'abord la dernière mise à jour de Kiné."; return; }
          if (!n) { info.textContent = "Cours en ligne pour le téléphone : ✓ tout est envoyé."; return; }
          info.textContent = "Cours à envoyer pour le téléphone : " + n + " fichiers (à faire une fois, puis après chaque mise à jour). Laisse Kiné ouverte pendant l'envoi."; send.hidden = false;
        });
        send.onclick = function(){
          send.disabled = true; bar.hidden = false;
          uploadAll(function(d, t, f, b){ info.textContent = "Envoi : " + d + " / " + t + " fichiers (" + Math.round(b / 1048576) + " Mo)" + (f ? " · " + f + " échec(s)" : ""); bar.firstChild.style.width = (t ? 100 * d / t : 100) + "%"; })
            .then(function(r){ info.textContent = r.fail ? "Terminé avec " + r.fail + " échec(s) : clique encore sur « Envoyer » pour réessayer." : "✓ Tous tes cours sont en ligne. Tu peux ouvrir Kiné sur ton téléphone."; send.disabled = false; send.hidden = !r.fail; })
            .catch(function(e){ err.textContent = e.message || "L'envoi a échoué : vérifie ta connexion et réessaie."; send.disabled = false; });
        };
      }
    }
    render(); document.body.appendChild(ov);
  }
  function toast(n){
    style();
    var t = document.createElement("div"); t.className = "ksy-chip"; t.style.left = "50%"; t.style.transform = "translateX(-50%)"; t.style.bottom = "70px";
    t.textContent = "☁︎ Progression mise à jour depuis ton autre appareil · Recharger";
    t.onclick = function(){ location.reload(); }; document.body.appendChild(t); setTimeout(function(){ t.remove(); }, 12000);
  }
  function chip(){
    var path = location.pathname.replace(/\/+$/, "/");
    var home = /\/(index\.html)?$/.test(path) && !/\/(vitalis|osteon|kytos|kinetix|histo|psyche|salus|pgk|vecta|haptos|motio|mnemon|intro)\//.test(path);
    var tab = /\/tableau\//.test(path);
    if ((!home && !tab) || document.querySelector("[data-nochip]") || window !== window.top || document.documentElement.classList.contains("kphone")) return;
    style();
    var c = document.createElement("button"); c.type = "button"; c.className = "ksy-chip";
    function upd(){ var x = sess(); c.textContent = x ? "☁︎ Synchro ✓ " + ago(+g(LKEY)) : "☁︎ Synchroniser mon téléphone"; }
    upd(); subs.push(upd); setInterval(upd, 60000); c.onclick = open; document.body.appendChild(c);
  }

  window.KSYNC = { login: login, signup: signup, logout: logout, pull: pull, push: push, open: open, session: sess, tok: tok, uploadAll: uploadAll, on: function(f){ subs.push(f); } };

  /* ---- au chargement ---- */
  function boot(){
    chip();
    if (!sess()) return;
    tok().then(function(x){ if (x) tellSW(x); });
    pull().then(function(ch){ push(); return ch; }).then(function(ch){
      var flag = "kine.sync.reloaded";
      if (ch && !sessionStorage.getItem(flag)) { sessionStorage.setItem(flag, "1"); location.reload(); }
      else sessionStorage.removeItem(flag);
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
  window.addEventListener("online", function(){ push(); });
  document.addEventListener("visibilitychange", function(){
    if (document.visibilityState === "hidden") push();
    else if (sess()) pull().then(function(ch){ if (ch) toast(ch); });
  });
})();

/* ===== iPhone : images de diapos lisibles (visionneuse plein écran avec zoom) ===== */
(function(){
  var H=document.documentElement;
  if(!H.classList.contains("kphone"))return;
  var css=document.createElement("style");
  css.textContent=
   "html.kphone,html.kphone body{overscroll-behavior-y:none}"+
   "html.kphone .schimg,html.kphone .schimg.zoom{width:100%!important}"+
   "html.kphone .schwrap{max-height:none!important;overflow:visible!important}"+
   "html.kphone .schimg img,html.kphone figure img,html.kphone .course img,html.kphone .fig img{cursor:zoom-in}"+
   ".kzv{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;position:fixed;inset:0;z-index:2147483000;background:rgba(5,6,11,.96);touch-action:none;overflow:hidden;animation:kzvIn .18s ease}"+
   "@keyframes kzvIn{from{opacity:0}}"+
   ".kzv .kzs{position:absolute;left:0;top:0;transform-origin:0 0;will-change:transform}"+
   ".kzv .kzs img{display:block;width:100%;height:auto;background:#fff;border-radius:6px}"+
   ".kzv .kzx{position:absolute;top:calc(10px + env(safe-area-inset-top));right:12px;width:44px;height:44px;border-radius:50%;border:0;background:rgba(255,255,255,.14);color:#fff;font:600 22px system-ui;z-index:2}"+
   ".kzv .kzh{position:absolute;bottom:calc(14px + env(safe-area-inset-bottom));left:0;right:0;text-align:center;color:#AEB3D6;font:600 12.5px system-ui;z-index:2;pointer-events:none}";
  (document.head||H).appendChild(css);
  function open(src){
    var W=innerWidth,Hh=innerHeight;
    var v=document.createElement("div");v.className="kzv";
    var s=document.createElement("div");s.className="kzs";
    var node=src.closest(".schimg")||src;var c=node.cloneNode(true);
    if(c.tagName!=="IMG"){c.style.width="100%";c.style.margin="0";}
    s.style.width=W+"px";s.appendChild(c);v.appendChild(s);
    v.insertAdjacentHTML("beforeend",'<button class="kzx" aria-label="Fermer">✕</button><div class="kzh">Pince pour zoomer · double-touche · ✕ pour fermer</div>');
    document.body.appendChild(v);
    var sc=1,tx=0,ty=0,h0=0;
    function fit(){h0=s.offsetHeight||W*.75;sc=1;tx=0;ty=Math.max(0,(Hh-h0)/2);ap();}
    function clamp(){var w=W*sc,h=h0*sc;tx=w<=W?(W-w)/2:Math.min(0,Math.max(W-w,tx));ty=h<=Hh?(Hh-h)/2:Math.min(0,Math.max(Hh-h,ty));}
    function ap(){clamp();s.style.transform="translate("+tx+"px,"+ty+"px) scale("+sc+")";}
    var im=s.querySelector("img");if(im&&!im.complete)im.onload=fit;setTimeout(fit,30);
    var P=new Map(),last=null,d0=0,s0=1,m0=null,tap=0;
    function zoomAt(x,y,ns){ns=Math.max(1,Math.min(6,ns));tx=x-(x-tx)*ns/sc;ty=y-(y-ty)*ns/sc;sc=ns;ap();}
    v.addEventListener("pointerdown",function(e){if(e.target.closest(".kzx"))return;v.setPointerCapture(e.pointerId);P.set(e.pointerId,{x:e.clientX,y:e.clientY});
      if(P.size===2){var a=Array.from(P.values());d0=Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y);s0=sc;m0={x:(a[0].x+a[1].x)/2,y:(a[0].y+a[1].y)/2};}
      else{var n=Date.now();if(n-tap<300){zoomAt(e.clientX,e.clientY,sc>1.2?1:2.5);tap=0;}else tap=n;last={x:e.clientX,y:e.clientY};}});
    v.addEventListener("pointermove",function(e){if(!P.has(e.pointerId))return;P.set(e.pointerId,{x:e.clientX,y:e.clientY});
      if(P.size===2){var a=Array.from(P.values());var d=Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y);if(d0)zoomAt(m0.x,m0.y,s0*d/d0);}
      else if(last){tx+=e.clientX-last.x;ty+=e.clientY-last.y;last={x:e.clientX,y:e.clientY};ap();}});
    function up(e){P.delete(e.pointerId);if(P.size<2)d0=0;if(P.size===1){var a=Array.from(P.values())[0];last={x:a.x,y:a.y};}else last=null;}
    v.addEventListener("pointerup",up);v.addEventListener("pointercancel",up);
    function close(){v.remove();removeEventListener("resize",rz);}
    function rz(){W=innerWidth;Hh=innerHeight;s.style.width=W+"px";fit();}
    addEventListener("resize",rz);
    v.querySelector(".kzx").onclick=close;
  }
  document.addEventListener("click",function(e){
    var t=e.target;if(!t||!t.closest)return;if(t.closest(".schm[data-k],input,button,a,label,#schMasks"))return;
    var img=t.tagName==="IMG"?t:(t.closest(".schimg")?t.closest(".schimg").querySelector("img"):null);
    if(!img||img.closest(".kzv")||img.closest("button,a,.schcard,.thumb,nav,header"))return;
    if(!(img.closest(".schimg")||img.closest("figure")||img.closest(".course")||img.closest(".fig")||img.naturalWidth>=600))return;
    e.preventDefault();e.stopPropagation();open(img);
  },true);
})();
