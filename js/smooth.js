/* Мягкий скролл с лёгким «проскальзыванием» (по духу Lenis, ~60 строк, без зависимостей).
   Колесо мыши копит цель, страница догоняет её с lerp ≈ 0.1 за кадр. Включается только на десктопе:
   на сенсорных экранах остаётся родной скролл с инерцией, при prefers-reduced-motion скролл не трогаем. */
(function () {
  var root = document.documentElement;
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var touch = window.matchMedia("(hover: none), (pointer: coarse)").matches;
  if (reduce || touch) {
    /* Родной скролл; для якорей — родная плавность, если движение разрешено. */
    if (!reduce) root.classList.add("native-smooth");
    return;
  }

  var LERP = 0.1;
  var current = window.scrollY;
  var target = current;
  var lastSet = current;
  var running = false;
  var lastTime = 0;

  function maxScroll() {
    return Math.max(0, root.scrollHeight - window.innerHeight);
  }
  function clamp(v) {
    return Math.min(Math.max(v, 0), maxScroll());
  }
  function stopAt(y) {
    current = target = lastSet = y;
  }

  function frame(now) {
    var dt = Math.min((now - lastTime) / 1000, 0.1);
    lastTime = now;
    /* Коэффициент приведён к 60 кадрам в секунду, чтобы на 120 Гц скорость была той же. */
    var k = 1 - Math.pow(1 - LERP, dt * 60);
    current += (target - current) * k;
    if (Math.abs(target - current) < 0.4) current = target;
    lastSet = current;
    window.scrollTo({ top: current, behavior: "instant" });
    if (current !== target) requestAnimationFrame(frame);
    else running = false;
  }
  function start() {
    if (running) return;
    running = true;
    lastTime = performance.now();
    requestAnimationFrame(frame);
  }

  window.addEventListener(
    "wheel",
    function (event) {
      if (event.ctrlKey || event.defaultPrevented) return;
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      /* Окна, поля и вложенные прокручиваемые блоки листаются сами. */
      if (document.querySelector("dialog[open]")) return;
      if (event.target.closest && event.target.closest("textarea, [data-native-scroll]")) return;
      var dy = event.deltaY;
      if (event.deltaMode === 1) dy *= 16;
      else if (event.deltaMode === 2) dy *= window.innerHeight;
      if (!running) stopAt(window.scrollY);
      target = clamp(target + dy);
      event.preventDefault();
      start();
    },
    { passive: false }
  );

  /* Скролл не от нас (клавиши, полоса прокрутки, фокус): синхронизируемся и не спорим. */
  window.addEventListener(
    "scroll",
    function () {
      if (Math.abs(window.scrollY - lastSet) > 3) stopAt(window.scrollY);
    },
    { passive: true }
  );
  window.addEventListener("resize", function () {
    if (!running) stopAt(window.scrollY);
  });

  /* Якоря: плавно, с отступом под липкую шапку. */
  document.addEventListener("click", function (event) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    var link = event.target.closest && event.target.closest('a[href^="#"]');
    if (!link) return;
    var hash = link.getAttribute("href");
    if (hash.length < 2) return;
    var el = document.getElementById(decodeURIComponent(hash.slice(1)));
    if (!el) return;
    event.preventDefault();
    var header = document.querySelector("[data-header]");
    var offset = el.id === "top" ? 0 : (header ? header.offsetHeight : 0) + (parseFloat(getComputedStyle(el).scrollMarginTop) || 0);
    var y = el.id === "top" ? 0 : el.getBoundingClientRect().top + window.scrollY - offset;
    if (!running) stopAt(window.scrollY);
    target = clamp(Math.round(y));
    if (history.pushState) history.pushState(null, "", hash);
    start();
  });
})();
