(function () {
  var root = document.documentElement;
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var safe = function (fn) { try { return fn(); } catch (e) { return null; } };

  // In-page links: scroll with a loop that re-reads the target every frame, so late layout
  // changes (fonts, media) can never leave the page short of or past the section.
  var bar = document.querySelector(".bar");
  var easeOut = function (t) { return 1 - Math.pow(1 - t, 3); };
  document.querySelectorAll('a[href^="#"]').forEach(function (a) {
    a.addEventListener("click", function (e) {
      var id = a.getAttribute("href").slice(1);
      var el = id ? document.getElementById(id) : document.body;
      if (!el) return;
      e.preventDefault();
      var offset = bar && getComputedStyle(bar).position === "sticky" ? bar.offsetHeight : 0;
      var top = function () { return id ? el.getBoundingClientRect().top + window.scrollY - offset : 0; };
      var from = window.scrollY, start = performance.now(), dur = reduced ? 0 : 600;
      var step = function (now) {
        var p = dur ? Math.min(1, (now - start) / dur) : 1;
        var target = top();
        window.scrollTo(0, from + (target - from) * easeOut(p));
        if (p < 1) requestAnimationFrame(step);
        else { window.scrollTo(0, top()); safe(function () { history.replaceState(null, "", "#" + id); }); if (id) el.setAttribute("tabindex", "-1"), el.focus({ preventScroll: true }); }
      };
      requestAnimationFrame(step);
    });
  });

  // Remember an explicit language choice; it wins over the system language next time.
  document.querySelectorAll("[data-lang]").forEach(function (a) {
    a.addEventListener("click", function () {
      safe(function () { localStorage.setItem("pp.lang", a.getAttribute("data-lang")); });
    });
  });

  // Entrances: heading, text, picture, staggered, once.
  var revealables = document.querySelectorAll("[data-r]");
  if ("IntersectionObserver" in window && !reduced) {
    root.classList.add("reveal-on");
    var rio = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add("in"); rio.unobserve(e.target); }
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.05 });
    revealables.forEach(function (el) { rio.observe(el); });
  }

  // Videos: play only what is on screen, never when reduced motion is requested
  // (then the poster stays). They are pictures, not players: no controls.
  var videos = Array.prototype.slice.call(document.querySelectorAll("video.shot"));
  function visible(v) { return v.offsetParent !== null; }
  function play(v) {
    if (reduced || !visible(v)) return;
    v.preload = "auto";
    var p = v.play();
    if (p && p.catch) p.catch(function () {});
  }

  // Clips play while they are mostly in view.
  if ("IntersectionObserver" in window) {
    var vio = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.target.closest(".inline-clip")) return;
        if (e.isIntersecting) play(e.target); else e.target.pause();
      });
    }, { threshold: 0.5 });
    videos.forEach(function (v) { vio.observe(v); });
  }
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) videos.forEach(function (v) { v.pause(); });
  });

  // Star count: progressive enhancement, silent on failure.
  var starEl = document.querySelector("[data-star-count]");
  if (starEl) {
    var apply = function (n) {
      starEl.textContent = starEl.getAttribute("data-tpl").replace("{n}", new Intl.NumberFormat(root.lang).format(n));
      starEl.hidden = false;
    };
    var cached = safe(function () { return sessionStorage.getItem("pp.stars"); });
    if (cached) apply(+cached);
    else if (window.fetch) {
      fetch(document.body.getAttribute("data-api") || "https://api.github.com/repos/minsikpaul92/pair-pocket")
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) {
          if (d && typeof d.stargazers_count === "number") {
            safe(function () { sessionStorage.setItem("pp.stars", d.stargazers_count); });
            apply(d.stargazers_count);
          }
        })
        .catch(function () {});
    }
  }

  // Settlement demo: each friend who pays back lowers your own spending.
  var calc = document.querySelector("[data-calc]");
  if (calc) {
    var total = +calc.getAttribute("data-total"), tpl = calc.getAttribute("data-get"), gotTpl = calc.getAttribute("data-got");
    var buttons = Array.prototype.slice.call(calc.querySelectorAll(".friend"));
    var share = total / (buttons.length + 1);
    var money = function (n) { return "$" + n.toFixed(2); };
    var out = function (k) { return calc.querySelector('[data-out="' + k + '"]'); };
    var draw = function () {
      var got = 0;
      buttons.forEach(function (b) {
        var on = b.getAttribute("aria-pressed") === "true";
        if (on) got += share;
        b.textContent = (on ? gotTpl : tpl).replace("{name}", b.getAttribute("data-name")).replace("{amount}", money(share));
      });
      out("received").textContent = money(got);
      out("mine").textContent = money(total - got);
    };
    buttons.forEach(function (b) {
      b.addEventListener("click", function () {
        b.setAttribute("aria-pressed", b.getAttribute("aria-pressed") === "true" ? "false" : "true");
        draw();
      });
    });
    draw();
  }

  // Hero demo: replay a prepared receipt result. No AI runs here.
  var demo = document.querySelector("[data-scan]");
  if (demo) {
    var btn = demo.querySelector("[data-scan-btn]");
    var rows = Array.prototype.slice.call(demo.querySelectorAll("[data-f]"));
    var still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var timers = [];
    var later = function (fn, ms) { timers.push(setTimeout(fn, ms)); };
    var reset = function () {
      timers.forEach(clearTimeout); timers = [];
      rows.forEach(function (r) { r.classList.remove("on"); });
      demo.classList.remove("is-scanning"); demo.classList.add("is-idle");
      btn.textContent = demo.getAttribute("data-start"); btn.disabled = false;
    };
    var run = function () {
      reset(); btn.disabled = true; btn.textContent = demo.getAttribute("data-scanning");
      demo.classList.remove("is-idle"); demo.classList.add("is-scanning");
      var base = still ? 0 : 1100;
      rows.forEach(function (r, i) { later(function () { r.classList.add("on"); }, base + (still ? 0 : i * 380)); });
      later(function () {
        demo.classList.remove("is-scanning");
        btn.textContent = demo.getAttribute("data-again"); btn.disabled = false;
      }, base + (still ? 0 : rows.length * 380) + 200);
    };
    btn.hidden = false;
    btn.addEventListener("click", run);
    reset();
    if ("IntersectionObserver" in window) {
      var seen = new IntersectionObserver(function (es) {
        if (es[0].isIntersecting) { seen.disconnect(); later(run, 600); }
      }, { threshold: 0.6 });
      seen.observe(demo);
    }
  }
})();
