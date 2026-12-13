(function () {
  "use strict";
  // install command tabs: pick the visitor's system first
  var isWin = /Windows/i.test(navigator.userAgent);
  function select(os) {
    document.querySelectorAll(".tab").forEach(function (t) {
      t.setAttribute("aria-selected", String(t.dataset.os === os));
    });
    document.querySelectorAll(".cmd, .os-note").forEach(function (c) { c.hidden = c.dataset.os !== os; });
  }
  document.querySelectorAll(".tab").forEach(function (t) {
    t.addEventListener("click", function () { select(t.dataset.os); });
  });
  if (isWin) select("win");
  document.querySelectorAll(".copy").forEach(function (b) {
    b.addEventListener("click", function () {
      var text = b.parentElement.querySelector("code").textContent;
      navigator.clipboard.writeText(text).then(function () {
        b.textContent = "Copied";
        setTimeout(function () { b.textContent = "Copy"; }, 1500);
      });
    });
  });

  function ago(iso) {
    var s = (Date.now() - new Date(iso).getTime()) / 1000;
    if (s < 3600) return Math.max(1, Math.round(s / 60)) + " min ago";
    if (s < 86400) return Math.round(s / 3600) + " h ago";
    return Math.round(s / 86400) + " days ago";
  }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // MAJOR.MINOR.PATCH + optional a|b|rcN as a sortable array; unparsable versions sort first
  function versionKey(v) {
    var m = /^(\d+)\.(\d+)\.(\d+)(?:(a|b|rc)(\d+))?$/.exec(String(v));
    if (!m) return [-1, 0, 0, 0, 0];
    return [+m[1], +m[2], +m[3], m[4] ? { a: 0, b: 1, rc: 2 }[m[4]] : 3, +(m[5] || 0)];
  }
  function newer(a, b) {
    var x = versionKey(a.version), y = versionKey(b.version);
    for (var i = 0; i < 5; i++) if (x[i] !== y[i]) return x[i] > y[i];
    return false;
  }
  // the highest stable version (else the highest pre-release), not the newest by date
  function latestRelease(rels) {
    var stable = rels.filter(function (r) { return !r.prerelease; });
    return (stable.length ? stable : rels).reduce(function (best, r) {
      return !best || newer(r, best) ? r : best;
    }, null);
  }

  fetch("/xfc-registry/index.json", { cache: "no-cache" })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (idx) {
      var ids = Object.keys(idx.modules).sort();
      var pairs = 0;
      (idx.conversions || []).forEach(function (c) { pairs += c.from.length * c.to.length; });
      var formats = Object.keys(idx.formats).filter(function (f) { return !idx.formats[f].internal; });
      document.getElementById("stat-modules").textContent = ids.length;
      document.getElementById("stat-formats").textContent = formats.length;
      document.getElementById("stat-pairs").textContent = pairs;
      document.getElementById("stat-updated").textContent = ago(idx.generated_at);
      var box = document.getElementById("module-cards");
      box.textContent = "";
      var order = { converter: 0, format: 1, entrypoint: 2, library: 3, core: 4, manager: 5 };
      function rank(kind) { return Object.prototype.hasOwnProperty.call(order, kind) ? order[kind] : 9; }
      ids.sort(function (a, b) {
        return (rank(idx.modules[a].kind) - rank(idx.modules[b].kind)) || a.localeCompare(b);
      });
      ids.forEach(function (id) {
        var m = idx.modules[id];
        var a = el("a", "card");
        a.href = "https://github.com/" + m.repo;
        var latest = latestRelease(m.releases || []);
        a.appendChild(el("span", "ver", latest ? latest.version : "no release"));
        a.appendChild(el("span", "id", id));
        a.appendChild(el("p", null, m.description));
        a.appendChild(el("span", "kind", m.kind + (m.default ? " · installed by default" : "")));
        box.appendChild(a);
      });
    })
    .catch(function () {
      document.getElementById("module-cards").textContent = "The registry couldn't be loaded.";
    });
})();
