// Loads PickleManage for this page, using config.js. Don't edit per client.
// <script src="boot.js" data-page="booking|display">  our template (or the client's own page, if config.js names one)
// <script src="../boot.js" data-page="custom">        a client's own page: use pmReady.then((PM) => ...)
(function () {
  var C = window.PM_CONFIG, page = document.currentScript.dataset.page, base = C && C.sdk && C.sdk.replace(/\/+$/, "");
  var resolve, reject;
  window.pmReady = new Promise(function (a, b) { resolve = a; reject = b; });

  function fail(text) {
    reject(new Error(text));
    window.pmReady.catch(function () {});
    function show() {
      var p = document.createElement("p");
      p.setAttribute("role", "alert");
      p.style.cssText = "margin:0;padding:48px 24px;font:500 20px/1.5 system-ui,sans-serif;text-align:center";
      p.textContent = text;
      document.body.prepend(p);
    }
    if (document.body) show(); else addEventListener("DOMContentLoaded", show);
  }
  if (!base) return fail("This page isn't set up yet. Check config.js.");

  var own = page !== "custom" && C.pages && C.pages[page];
  if (own && own !== "template") return location.replace(own);

  var name = page === "custom" ? "pm-sdk" : "pm-ui";
  function load() {
    if (page !== "custom") {
      var css = document.createElement("link");
      css.rel = "stylesheet"; css.href = base + "/pm-ui.css";
      document.head.append(css);
    }
    var bad = false;
    function onError(e) { if (e.filename && e.filename.indexOf(base) === 0) bad = true; }
    addEventListener("error", onError);
    var s = document.createElement("script");
    s.src = base + "/" + name + ".js";
    s.onload = function () {
      removeEventListener("error", onError);
      if (bad || (page === "custom" && !window.PM)) fail("This page couldn't start. Check config.js.");
      else resolve(window.PM);
    };
    s.onerror = function () {
      // a TV may start before its Wi-Fi does: keep trying
      fail("Can't connect. Trying again…");
      setTimeout(function () { location.reload(); }, 15000);
    };
    document.head.append(s);
  }
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", load); else load();
})();
