/* Shared header and footer of every XFileConverter site. Pages include
     <link rel="stylesheet" href="https://xfileconverter.github.io/assets/xfc-site.css">
     <div id="xfc-site-header"></div> … <div id="xfc-site-footer"></div>
     <script src="https://xfileconverter.github.io/assets/xfc-site.js" defer></script>
   This file is the only place the site-wide links are defined. */
(function () {
  "use strict";
  var BASE = "https://xfileconverter.github.io";
  var ORG = "https://github.com/XFileConverter";
  var NAV = [
    { label: "Home", href: BASE + "/", match: /^\/(index\.html)?$/ },
    { label: "Install", href: BASE + "/xfc-distribution/", match: /^\/xfc-distribution\// },
    { label: "Docs", href: BASE + "/xfc-docs/", match: /^\/xfc-docs\/(?!making-modules|reference)/ },
    { label: "Make a module", href: BASE + "/xfc-docs/making-modules/", match: /^\/xfc-docs\/(making-modules|reference)/ },
    { label: "Registry", href: BASE + "/xfc-registry/", match: /^\/xfc-registry\// },
    { label: "Repos", href: BASE + "/repos/", match: /^\/repos\// }
  ];
  var FOOTER = [
    { title: "Use", links: [
      ["Install", BASE + "/xfc-distribution/"],
      ["Managing modules", BASE + "/xfc-docs/modules/"],
      ["Find a converter", BASE + "/xfc-registry/"],
      ["Releases", ORG + "/xfc-distribution/releases"]
    ] },
    { title: "Develop", links: [
      ["Making a module", BASE + "/xfc-docs/making-modules/"],
      ["Module reference", BASE + "/xfc-docs/reference/"],
      ["Architecture", BASE + "/xfc-docs/architecture/"],
      ["Repository status", BASE + "/repos/"]
    ] },
    { title: "Project", links: [
      ["GitHub", ORG],
      ["Register a module", ORG + "/xfc-registry/issues/new?template=register-module.yml"],
      ["Report a problem", ORG + "/xfc-cli/issues"],
      ["Edit these pages", ORG + "/xfileconverter.github.io"]
    ] }
  ];
  var LOGO =
    '<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="2" y="2" width="28" height="28" rx="7" fill="#3d5afe"/>' +
    '<path d="M9 10l14 12M23 10L9 22" stroke="#fff" stroke-width="3" stroke-linecap="round"/>' +
    '<circle cx="24" cy="24" r="4" fill="#8c9eff" stroke="#1b2240" stroke-width="1.5"/></svg>';
  var GH =
    '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>';

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  function header() {
    var path = location.hostname === "xfileconverter.github.io" ? location.pathname : null;
    var links = NAV.map(function (n) {
      var current = path !== null && n.match.test(path) ? ' aria-current="page"' : "";
      return '<a href="' + n.href + '"' + current + ">" + esc(n.label) + "</a>";
    }).join("");
    return (
      '<div class="xfc-site xfc-bar"><div class="xfc-bar-inner">' +
      '<a class="xfc-brand" href="' + BASE + '/">' + LOGO + "<span>XFileConverter</span></a>" +
      '<nav class="xfc-nav" aria-label="XFileConverter sites">' + links +
      '<a class="xfc-gh" href="' + ORG + '">' + GH + "<span>GitHub</span></a></nav></div></div>"
    );
  }

  function footer() {
    var cols = FOOTER.map(function (col) {
      return (
        "<div><h2>" + esc(col.title) + "</h2><ul>" +
        col.links.map(function (l) {
          return '<li><a href="' + l[1] + '">' + esc(l[0]) + "</a></li>";
        }).join("") +
        "</ul></div>"
      );
    }).join("");
    return (
      '<footer class="xfc-site xfc-footer"><div class="xfc-footer-inner">' +
      '<div class="xfc-about"><a class="xfc-brand" href="' + BASE + '/">' + LOGO +
      "<span>XFileConverter</span></a><p>A universal file converter made of independent, " +
      "self-updating modules. Open source; every module lives in its own repository.</p></div>" +
      cols + "</div>" +
      '<div class="xfc-footer-bottom"><span>XFileConverter contributors</span>' +
      '<a href="' + ORG + '">github.com/XFileConverter</a></div></footer>'
    );
  }

  function mount() {
    var h = document.getElementById("xfc-site-header");
    if (h && !h.firstChild) h.innerHTML = header();
    var f = document.getElementById("xfc-site-footer");
    if (f && !f.firstChild) f.innerHTML = footer();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
  else mount();
  // the docs swap pages without reloading (instant navigation): re-mark the current link and
  // refill the footer, whose placeholder sits in the swapped .md-container and arrives empty
  if (window.document$ && window.document$.subscribe) {
    window.document$.subscribe(function () {
      var h = document.getElementById("xfc-site-header");
      if (h) h.innerHTML = header();
      mount();
    });
  }
})();
