(function () {
  "use strict";
  var GROUP_ORDER = ["platform", "converters", "formats", "entry points", "libraries", "infrastructure", "other"];
  var GROUP_TITLE = {
    platform: "Platform: core, manager, CLI, launcher, distribution, devkit",
    converters: "Converter modules", formats: "Format modules", "entry points": "Entry points",
    libraries: "Libraries", infrastructure: "Infrastructure", other: "Other"
  };
  var STATE_TEXT = { ok: "passing", warning: "warning", failing: "failing", running: "running", none: "no runs" };
  var data = null, filter = "all", query = "";

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function link(href, text, cls) {
    var a = el("a", cls, text);
    a.href = href;
    return a;
  }
  function ago(iso) {
    if (!iso) return "";
    var s = (Date.now() - new Date(iso).getTime()) / 1000;
    if (s < 90) return "just now";
    if (s < 3600) return Math.round(s / 60) + " min ago";
    if (s < 86400) return Math.round(s / 3600) + " h ago";
    if (s < 86400 * 60) return Math.round(s / 86400) + " d ago";
    return new Date(iso).toISOString().slice(0, 10);
  }

  function card(r) {
    var c = el("article", "repo " + (r.overall || "none"));
    var head = el("div", "repo-head");
    var name = link(r.url, "", "name");
    if (!r.in_org) name.appendChild(el("span", "owner", r.owner + "/"));
    name.appendChild(document.createTextNode(r.name));
    head.appendChild(name);
    var rel = el("span", "rel");
    if (r.release) rel.appendChild(link(r.release.url, r.release.tag));
    else rel.appendChild(el("span", "muted", r.latest_tag ? "tag " + r.latest_tag : "no release"));
    if (r.prerelease) {
      rel.appendChild(document.createTextNode(" · "));
      rel.appendChild(link(r.prerelease.url, r.prerelease.tag + " (beta)"));
    }
    head.appendChild(rel);
    c.appendChild(head);
    if (r.description) c.appendChild(el("p", "desc", r.description));

    var chips = el("div", "chips");
    (r.modules || []).forEach(function (m) {
      chips.appendChild(el("span", "chip mod", m.id + (m.registry_version ? " " + m.registry_version : "")));
      if (m.default) chips.appendChild(el("span", "chip", "default"));
      if (m.deprecated) chips.appendChild(el("span", "chip warn", "deprecated"));
      if (m.stale) chips.appendChild(el("span", "chip warn", "registry data stale"));
      if (r.release && m.registry_version && "v" + m.registry_version !== r.release.tag)
        chips.appendChild(el("span", "chip warn", "registry not updated yet"));
    });
    if (r.archived) chips.appendChild(el("span", "chip warn", "archived"));
    if (r.stale) chips.appendChild(el("span", "chip warn", "data from an earlier refresh"));
    if (r.language) chips.appendChild(el("span", "chip", r.language));
    if (r.license && r.license !== "NOASSERTION") chips.appendChild(el("span", "chip", r.license));
    if (chips.firstChild) c.appendChild(chips);

    var wf = el("div", "wf");
    (r.workflows || []).forEach(function (w) {
      var href = w.run ? w.run.url : w.url;
      var a = link(href, "", w.advisory ? "advisory" : "");
      a.title = w.name + ": " + STATE_TEXT[w.state] +
        (w.run ? " · " + (w.run.event || "") + " on " + (w.run.branch || "") + " · " + ago(w.run.created_at) : "") +
        (w.advisory ? " · advisory (failures are warnings)" : "");
      a.appendChild(el("span", "dot " + w.state));
      a.appendChild(document.createTextNode(w.name));
      wf.appendChild(a);
    });
    if (!wf.firstChild) wf.appendChild(el("span", "muted", "no workflows"));
    c.appendChild(wf);

    var meta = el("div", "meta");
    // a repo that couldn't be read on the first refresh has no counts (stale placeholder)
    meta.appendChild(link(r.url + "/issues", (r.open_issues || 0) + " issue" + (r.open_issues === 1 ? "" : "s")));
    meta.appendChild(link(r.url + "/pulls", (r.open_pulls || 0) + " PR" + (r.open_pulls === 1 ? "" : "s")));
    meta.appendChild(link(r.url + "/releases", (r.releases_count || 0) + " release" + (r.releases_count === 1 ? "" : "s")));
    meta.appendChild(link(r.url + "/actions", "Actions"));
    if (r.homepage) meta.appendChild(link(r.homepage, "Site"));
    c.appendChild(meta);
    if (r.commit) {
      var cm = el("div", "meta commit");
      var a = link(r.commit.url, r.commit.sha);
      cm.appendChild(a);
      cm.appendChild(document.createTextNode(" " + r.commit.message + " · " + ago(r.commit.date)));
      cm.title = r.commit.message + " (" + r.commit.author + ")";
      c.appendChild(cm);
    }
    return c;
  }

  function matches(r) {
    if (filter === "attention" && !(r.overall === "failing" || r.overall === "warning" || r.open_pulls || r.stale)) return false;
    if (filter === "modules" && !(r.modules && r.modules.length)) return false;
    if (!query) return true;
    var hay = [r.full_name, r.description, (r.topics || []).join(" ")]
      .concat((r.modules || []).map(function (m) { return m.id + " " + m.kind; })).join(" ").toLowerCase();
    return hay.indexOf(query) !== -1;
  }

  function summary() {
    var box = document.getElementById("summary");
    box.textContent = "";
    var repos = data.repos;
    var count = function (f) { return repos.filter(f).length; };
    [
      ["", repos.length, "repositories"],
      ["", count(function (r) { return r.modules && r.modules.length; }), "with registry modules"],
      [count(function (r) { return r.overall === "failing"; }) ? "failing" : "", count(function (r) { return r.overall === "failing"; }), "failing CI"],
      [count(function (r) { return r.overall === "warning"; }) ? "warning" : "", count(function (r) { return r.overall === "warning"; }), "with warnings"],
      ["", repos.reduce(function (n, r) { return n + (r.open_issues || 0); }, 0), "open issues"],
      ["", repos.reduce(function (n, r) { return n + (r.open_pulls || 0); }, 0), "open pull requests"]
    ].forEach(function (s) {
      var d = el("div", s[0]);
      d.appendChild(el("strong", null, String(s[1])));
      d.appendChild(el("span", null, s[2]));
      box.appendChild(d);
    });
  }

  function render() {
    var root = document.getElementById("groups");
    root.textContent = "";
    var shown = 0;
    GROUP_ORDER.forEach(function (g) {
      var repos = data.repos.filter(function (r) { return r.group === g && matches(r); });
      if (!repos.length) return;
      shown += repos.length;
      root.appendChild(el("h2", "group", GROUP_TITLE[g] || g));
      var cards = el("div", "cards");
      repos.forEach(function (r) { cards.appendChild(card(r)); });
      root.appendChild(cards);
    });
    if (!shown) root.appendChild(el("p", "muted", "Nothing matches."));
  }

  document.getElementById("search").addEventListener("input", function (e) {
    query = e.target.value.trim().toLowerCase();
    if (data) render();
  });
  document.querySelectorAll(".seg button").forEach(function (b) {
    b.addEventListener("click", function () {
      filter = b.dataset.filter;
      document.querySelectorAll(".seg button").forEach(function (x) {
        x.setAttribute("aria-pressed", String(x === b));
      });
      if (data) render();
    });
  });

  fetch("status.json", { cache: "no-cache" })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (d) {
      data = d;
      document.getElementById("generated").textContent = "Updated " + ago(d.generated_at) + ".";
      summary();
      render();
    })
    .catch(function (e) {
      document.getElementById("groups").textContent = "The status data couldn't be loaded (" + e.message + ").";
    });
})();
