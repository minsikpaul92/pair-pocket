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
  var stopped = false; // the visitor pressed pause
  function play(v) {
    if (reduced || stopped || !visible(v)) return;
    v.preload = "auto";
    var p = v.play();
    if (p && p.catch) p.catch(function () {});
  }

  // Clips play while they are mostly in view.
  if ("IntersectionObserver" in window) {
    var vio = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.target.closest(".inline-clip")) return;
        e.target.inView = e.isIntersecting;
        if (e.isIntersecting) play(e.target); else e.target.pause();
      });
    }, { threshold: 0.5 });
    videos.forEach(function (v) { vio.observe(v); });
  }
  var demo = document.querySelector("[data-scan]");
  var demoInView = true;
  var syncDemo = function () { if (demo) demo.classList.toggle("is-paused", stopped || !demoInView); };
  var resume = function () { videos.forEach(function (v) { if (v.inView) play(v); }); };
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) videos.forEach(function (v) { v.pause(); });
    else resume();
  });

  // Posters load only when their clip is near.
  var showPoster = function (v) { var src = v.getAttribute("data-poster"); if (src) v.poster = src; };
  if ("IntersectionObserver" in window) {
    var pio = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { showPoster(e.target); pio.unobserve(e.target); }
      });
    }, { rootMargin: "600px 0px" });
    videos.forEach(function (v) { pio.observe(v); });
  } else videos.forEach(showPoster);

  var motion = document.querySelector("[data-motion]");
  var setStopped = function (value) {
    stopped = value;
    if (!motion) return;
    motion.classList.toggle("is-stopped", stopped);
    motion.setAttribute("aria-label", motion.getAttribute(stopped ? "data-play" : "data-pause"));
  };
  if (motion && !reduced) {
    motion.hidden = false;
    motion.addEventListener("click", function () {
      setStopped(!stopped);
      syncDemo();
      if (stopped) videos.forEach(function (v) { v.pause(); });
      else resume();
    });
  }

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

  // Hero demo: a CSS loop. It starts when seen and holds while off screen or paused.
  if (demo && !reduced) {
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (es) {
        demoInView = es[0].isIntersecting;
        if (demoInView) demo.classList.add("run");
        syncDemo();
      }, { threshold: 0.15 }).observe(demo);
    } else demo.classList.add("run");
  }
})();
