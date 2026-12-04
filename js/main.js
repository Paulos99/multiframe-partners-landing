/* Внешние ссылки ресурсов — меняются здесь. */
var LINKS = {
  calc: "https://stp-multiframe.ru/calc/",
  problemomer: "https://stp-multiframe.ru/problemomer/"
};

/* Файлы ресурсов. Формат: { name, size, href }. */
var FILES = {
  tech: {
    title: "Технические материалы",
    lead: "размеры, узлы, монтаж",
    items: [
      { name: "Система звукоизоляции StP MultiFrame", size: "PDF, 1,8 МБ", href: "assets/files/sistema-zvukoizolyacii-stp-multiframe.pdf" },
      { name: "Инструкция по монтажу панелей StP MultiFrame", size: "PDF, 6 МБ", href: "assets/files/instrukciya-po-montazhu-stp-multiframe.pdf" },
      { name: "Чертёж панели для потолка MultiFrame", size: "PDF, 752 КБ", href: "assets/files/chertezh-panel-potolok-multiframe-011226.pdf" },
      { name: "Чертёж панели для потолка MultiFrame", size: "DWG, 2,6 МБ", href: "assets/files/chertezh-panel-potolok-multiframe-011226.dwg" },
      { name: "Чертёж панели MultiFrame", size: "PDF, 116 КБ", href: "assets/files/chertezh-panel-multiframe-011226.pdf" },
      { name: "Чертёж панели MultiFrame", size: "DWG, 365 КБ", href: "assets/files/chertezh-panel-multiframe-011226.dwg" }
    ]
  },
  models: {
    title: "3D-модели",
    lead: "для визуализаций и проектирования",
    items: [
      { name: "Панель Wavy с вставками", size: "3DXML (CATIA), 13 МБ", href: "assets/files/model-panel-wavy-vstavka.3dxml" },
      { name: "Панель с плоским дном", size: "3DXML (CATIA), 5,2 МБ", href: "assets/files/model-panel-flat.3dxml" }
    ]
  },
  materials: { title: "Получить материалы", lead: "запросить полный комплект файлов", items: [] },
  /* Документы подвала берутся с stp-russia.ru (ссылки в DOCS). */
  agreement: { title: "Пользовательское соглашение", lead: "", items: [], doc: true },
  privacy: { title: "Политика конфиденциальности", lead: "", items: [], doc: true }
};
var DOCS = {
  agreement: "https://stp-russia.ru/user-agreement/",
  privacy: "https://stp-russia.ru/privacy-policy/"
};

/* Единая точка подключения обработчика заявок.
   Замените тело функции, когда появится бэкенд. Контракт аргумента не менять. */
function submitLead(payload) {
  console.log("submitLead", payload);
  return Promise.resolve({ ok: true });
}

(function () {
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var topics = {
    cooperation: {
      title: "Обсудить сотрудничество",
      lead: ""
    },
    reward: {
      title: "Получить вознаграждение",
      lead: "Система StP MultiFRAME уже в проекте?"
    },
    materials: {
      title: "Получить материалы",
      lead: "запросить полный комплект файлов"
    },
    models: {
      title: "3D-модели",
      lead: "для визуализаций и проектирования"
    }
  };

  /* Scroll reveal */
  var revealNodes = Array.prototype.slice.call(document.querySelectorAll(".reveal"));
  if (reduceMotion || !("IntersectionObserver" in window)) {
    revealNodes.forEach(function (node) {
      node.classList.add("is-in");
    });
  } else {
    var revealObserver = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-in");
          revealObserver.unobserve(entry.target);
        });
      },
      { threshold: 0.16, rootMargin: "0px 0px -8% 0px" }
    );
    revealNodes.forEach(function (node) {
      revealObserver.observe(node);
    });
  }

  /* Counters: 30% and 100+ */
  var counters = Array.prototype.slice.call(document.querySelectorAll("[data-count]"));

  function setCount(el, value) {
    el.textContent = String(value);
    var suffix = el.getAttribute("data-suffix");
    if (suffix) {
      var sfx = document.createElement("span");
      sfx.className = "stat-sfx";
      sfx.textContent = suffix;
      el.appendChild(sfx);
    }
  }

  if (!reduceMotion) {
    counters.forEach(function (el) {
      setCount(el, 0);
    });
  }

  function runCount(el) {
    if (el.getAttribute("data-ran") === "1") return;
    el.setAttribute("data-ran", "1");
    var target = Number(el.getAttribute("data-count"));
    if (reduceMotion) {
      setCount(el, target);
      return;
    }
    var start = performance.now();
    var duration = 1100;
    function frame(now) {
      var t = Math.min(1, (now - start) / duration);
      var eased = 1 - Math.pow(1 - t, 3);
      setCount(el, Math.round(target * eased));
      if (t < 1) requestAnimationFrame(frame);
    }
    setCount(el, 0);
    requestAnimationFrame(frame);
  }

  if (!("IntersectionObserver" in window)) {
    counters.forEach(function (el) {
      setCount(el, Number(el.getAttribute("data-count")));
    });
  } else {
    var countObserver = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          runCount(entry.target);
          countObserver.unobserve(entry.target);
        });
      },
      { threshold: 0.6 }
    );
    counters.forEach(function (el) {
      countObserver.observe(el);
    });
  }

  /* Шапка: матовая, следует за страницей. На узком экране меню раскрывается по кнопке. */
  var header = document.querySelector("[data-header]");
  var menuBtn = document.querySelector("[data-menu]");
  if (header) {
    var onScroll = function () {
      header.classList.toggle("is-scrolled", window.scrollY > 8);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
  }
  if (header && menuBtn) {
    var setMenu = function (open) {
      header.classList.toggle("is-open", open);
      menuBtn.setAttribute("aria-expanded", open ? "true" : "false");
    };
    menuBtn.addEventListener("click", function () {
      setMenu(!header.classList.contains("is-open"));
    });
    header.querySelectorAll(".main-nav a, .nav-cta").forEach(function (link) {
      link.addEventListener("click", function () { setMenu(false); });
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") setMenu(false);
    });
    window.matchMedia("(min-width: 1181px)").addEventListener("change", function () { setMenu(false); });
  }

  /* Документы в подвале: ссылка из DOCS или окно «скоро появится». */
  document.querySelectorAll("[data-doc]").forEach(function (link) {
    var key = link.getAttribute("data-doc");
    if (DOCS[key]) {
      link.href = DOCS[key];
      link.target = "_blank";
      link.rel = "noopener noreferrer";
    }
  });

  /* Lead dialog */
  var dialog = document.getElementById("lead-dialog");
  var form = document.getElementById("lead-form");
  var titleEl = document.getElementById("lead-title");
  var leadEl = document.getElementById("lead-lead");
  var successEl = document.getElementById("lead-success");
  var topicInput = document.getElementById("lead-topic");
  var lastTrigger = null;

  function openLead(topic, trigger) {
    var data = topics[topic];
    if (!data || !dialog) return;
    lastTrigger = trigger || null;
    topicInput.value = topic;
    titleEl.textContent = data.title;
    leadEl.textContent = data.lead;
    leadEl.hidden = !data.lead;
    form.hidden = false;
    successEl.hidden = true;
    form.reset();
    clearErrors();
    if (typeof dialog.showModal === "function") dialog.showModal();
    var name = form.elements.name;
    if (name) name.focus();
  }

  function closeLead() {
    if (dialog.open) dialog.close();
    if (lastTrigger && typeof lastTrigger.focus === "function") lastTrigger.focus();
  }

  function clearErrors() {
    Array.prototype.forEach.call(form.querySelectorAll(".field-error"), function (node) {
      node.textContent = "";
    });
    Array.prototype.forEach.call(form.querySelectorAll("[aria-invalid]"), function (node) {
      node.removeAttribute("aria-invalid");
    });
  }

  function setError(name, message) {
    var field = form.elements[name];
    var error = form.querySelector('[data-error-for="' + name + '"]');
    if (field) field.setAttribute("aria-invalid", "true");
    if (error) error.textContent = message;
  }

  function digits(value) {
    return (value.match(/\d/g) || []).length;
  }

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    clearErrors();
    var name = form.elements.name.value.trim();
    var phone = form.elements.phone.value.trim();
    var comment = form.elements.comment.value.trim();
    var consent = form.elements.consent.checked;
    var valid = true;

    if (name.length < 2) {
      setError("name", "Укажите имя");
      valid = false;
    }
    var phoneDigits = digits(phone);
    if (phoneDigits < 10 || phoneDigits > 15) {
      setError("phone", "Укажите телефон");
      valid = false;
    }
    if (!consent) {
      setError("consent", "Нужно согласие на обработку данных");
      valid = false;
    }
    if (!valid) {
      var firstInvalid = form.querySelector("[aria-invalid='true']");
      if (firstInvalid) firstInvalid.focus();
      return;
    }

    var submitBtn = form.querySelector('[type="submit"]');
    submitBtn.disabled = true;

    Promise.resolve()
      .then(function () {
        return submitLead({
          topic: topicInput.value,
          name: name,
          phone: phone,
          comment: comment,
          consent: true
        });
      })
      .then(function () {
        form.hidden = true;
        successEl.hidden = false;
        var closeBtn = successEl.querySelector("button");
        if (closeBtn) closeBtn.focus();
      })
      .catch(function (error) {
        console.log("submitLead error", error);
        setError("consent", "Не удалось отправить. Попробуйте ещё раз.");
      })
      .then(function () {
        submitBtn.disabled = false;
      });
  });

  dialog.addEventListener("click", function (event) {
    if (event.target === dialog) closeLead();
  });

  dialog.addEventListener("close", function () {
    if (lastTrigger && typeof lastTrigger.focus === "function") lastTrigger.focus();
  });

  document.addEventListener("click", function (event) {
    var opener = event.target.closest("[data-open]");
    if (opener) {
      event.preventDefault();
      openLead(opener.getAttribute("data-open"), opener);
      return;
    }
    if (event.target.closest("[data-close-lead]")) {
      event.preventDefault();
      closeLead();
    }
  });

  /* Gallery lightbox */
  var lightbox = document.getElementById("lightbox");
  var lightboxImg = document.getElementById("lightbox-img");
  var lightboxTrigger = null;

  document.addEventListener("click", function (event) {
    var shot = event.target.closest("[data-shot]");
    if (shot && lightbox) {
      var img = shot.querySelector("img");
      lightboxImg.src = shot.getAttribute("data-full") || img.currentSrc || img.src;
      lightboxImg.alt = img.alt;
      lightboxTrigger = shot;
      lightbox.showModal();
      return;
    }
    if (event.target === lightbox || event.target.closest("[data-close-light]")) {
      if (lightbox && lightbox.open) lightbox.close();
    }
  });

  if (lightbox) {
    lightbox.addEventListener("close", function () {
      lightboxImg.removeAttribute("src");
      if (lightboxTrigger) lightboxTrigger.focus();
    });
  }

  /* Галерея: свёрнутый вид и плавное раскрытие */
  var gallerySection = document.getElementById("gallery");
  var galleryFold = document.getElementById("gallery-fold");
  var galleryToggle = document.querySelector("[data-gallery-toggle]");
  var GALLERY_PEEK = 0.32;
  var galleryBusy = false;

  function galleryColumnCount(grid, shot) {
    var gridW = grid.getBoundingClientRect().width;
    var shotW = shot.getBoundingClientRect().width;
    if (!shotW) return 1;
    return Math.max(1, Math.round(gridW / shotW));
  }

  function galleryCollapsedHeight() {
    if (!galleryFold) return 0;
    var grid = galleryFold.querySelector(".gallery-grid");
    var shot = grid && grid.querySelector(".shot");
    if (!shot) return 0;
    var rowH = shot.getBoundingClientRect().height;
    var gap = parseFloat(window.getComputedStyle(grid).rowGap) || 0;
    var cols = galleryColumnCount(grid, shot);
    var fullRows = cols === 1 ? 2 : 1;
    galleryFold.style.setProperty("--shot-h", rowH + "px");
    return fullRows * rowH + (fullRows - 1) * gap + gap + GALLERY_PEEK * rowH;
  }

  function applyGalleryCollapsed() {
    if (!galleryFold || !gallerySection || gallerySection.classList.contains("is-open")) return;
    galleryFold.style.maxHeight = galleryCollapsedHeight() + "px";
  }

  if (galleryFold && galleryToggle && gallerySection) {
    applyGalleryCollapsed();
    window.addEventListener("resize", function () {
      if (galleryBusy) return;
      applyGalleryCollapsed();
    });
    galleryFold.addEventListener("transitionend", function (event) {
      if (event.propertyName !== "max-height") return;
      galleryBusy = false;
      if (gallerySection.classList.contains("is-open")) {
        galleryFold.style.maxHeight = "none";
      }
    });
    galleryToggle.addEventListener("click", function () {
      if (galleryBusy && !reduceMotion) return;
      var open = gallerySection.classList.contains("is-open");
      if (open) {
        var full = galleryFold.scrollHeight;
        galleryFold.style.maxHeight = full + "px";
        galleryFold.offsetHeight;
        gallerySection.classList.remove("is-open");
        galleryFold.style.maxHeight = galleryCollapsedHeight() + "px";
        galleryToggle.textContent = "Показать все";
        galleryToggle.setAttribute("aria-expanded", "false");
        gallerySection.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
      } else {
        gallerySection.classList.add("is-open");
        galleryFold.style.maxHeight = galleryFold.scrollHeight + "px";
        galleryToggle.textContent = "Свернуть";
        galleryToggle.setAttribute("aria-expanded", "true");
      }
      galleryBusy = !reduceMotion;
      if (reduceMotion) {
        galleryBusy = false;
        if (gallerySection.classList.contains("is-open")) galleryFold.style.maxHeight = "none";
      }
    });
  }

  /* Ссылки ресурсов из LINKS */
  Array.prototype.slice.call(document.querySelectorAll("[data-link]")).forEach(function (el) {
    var url = LINKS[el.getAttribute("data-link")];
    if (url) el.setAttribute("href", url);
  });

  /* Окно под файлы ресурсов */
  var filesDialog = document.getElementById("files-dialog");
  var filesTrigger = null;
  function openFiles(key, trigger) {
    var data = FILES[key];
    if (!data || !filesDialog) return;
    document.getElementById("files-title").textContent = data.title;
    document.getElementById("files-lead").textContent = data.lead;
    var list = document.getElementById("files-list");
    var empty = document.getElementById("files-empty");
    list.innerHTML = "";
    if (data.items.length) {
      data.items.forEach(function (item) {
        var li = document.createElement("li");
        var a = document.createElement("a");
        a.className = "file-row";
        a.href = item.href;
        a.setAttribute("download", "");
        a.innerHTML = '<span class="file-name"></span><span class="file-size"></span>';
        a.querySelector(".file-name").textContent = item.name;
        a.querySelector(".file-size").textContent = item.size || "";
        li.appendChild(a);
        list.appendChild(li);
      });
      empty.hidden = true;
    } else if (data.doc) {
      document.getElementById("files-empty").textContent = "Документ скоро появится";
      empty.hidden = false;
    } else {
      document.getElementById("files-empty").textContent = "Файлы скоро появятся";
      for (var i = 0; i < 3; i++) {
        var sk = document.createElement("li");
        sk.className = "file-skeleton";
        sk.setAttribute("aria-hidden", "true");
        sk.innerHTML = '<span></span><span></span>';
        list.appendChild(sk);
      }
      empty.hidden = false;
    }
    filesTrigger = trigger;
    filesDialog.showModal();
  }
  document.addEventListener("click", function (event) {
    var doc = event.target.closest("[data-doc]");
    if (doc && !DOCS[doc.getAttribute("data-doc")]) {
      event.preventDefault();
      openFiles(doc.getAttribute("data-doc"), doc);
      return;
    }
    var opener = event.target.closest("[data-files]");
    if (opener) {
      event.preventDefault();
      openFiles(opener.getAttribute("data-files"), opener);
      return;
    }
    if (filesDialog && (event.target === filesDialog || event.target.closest("[data-close-files]"))) {
      filesDialog.close();
    }
  });
  if (filesDialog) {
    filesDialog.addEventListener("close", function () {
      if (filesTrigger) filesTrigger.focus();
    });
  }

  /* TEST: ленивая загрузка 3D-блока, когда он рядом с экраном. */
  var sceneHost = document.querySelector("[data-viewer]");
  if (sceneHost) {
    var startViewer = function () {
      import("./viewer.js").then(function (mod) {
        return mod.mountViewer(sceneHost);
      }).catch(function (error) {
        console.log("viewer", error);
      });
    };
    if (!("IntersectionObserver" in window)) {
      startViewer();
    } else {
      var sceneObserver = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          sceneObserver.disconnect();
          startViewer();
        });
      }, { rootMargin: "240px 0px" });
      sceneObserver.observe(sceneHost);
    }
  }
})();

/* Высота блока цифры → высота заголовка 3-го пункта, чтобы подписи шли на одной линии */
(function () {
  var stat = document.querySelector(".benefit .stat");
  var grid = document.querySelector(".benefit-grid");
  if (!stat || !grid) return;
  function sync() { grid.style.setProperty("--stat-block-h", stat.getBoundingClientRect().height + "px"); }
  sync();
  window.addEventListener("resize", sync);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(sync);
})();
