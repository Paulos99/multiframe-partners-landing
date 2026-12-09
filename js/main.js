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
/* Заявки уходят в готовый обработчик основного сайта f.php (PHPMailer, письмо на n_mantrova@stplus.ru и stp-russia@stplus.ru).
   Адрес берётся из data-endpoint на форме; если пусто — на боевом домене это /f.php, на стенде GitHub Pages заявка только в консоли. */
var LEAD_TOPICS = { cooperation: "Обсудить сотрудничество", reward: "Получить вознаграждение", materials: "Получить материалы" };
var LEAD_ROLES = { designer: "дизайнер", crew: "строительная или отделочная бригада", ceilings: "монтаж потолков" };
function submitLead(payload) {
  var form = document.getElementById("lead-form");
  var endpoint = form && (form.getAttribute("data-endpoint") || "").trim();
  if (!endpoint && !/github\.io$|^localhost$|^127\./.test(location.hostname)) endpoint = "/f.php";
  if (!endpoint) {
    console.log("submitLead", payload);
    return Promise.resolve({ ok: true });
  }
  var forma = "Лендинг партнёров: " + (LEAD_TOPICS[payload.topic] || payload.topic);
  if (payload.role) forma += "; кто: " + (LEAD_ROLES[payload.role] || payload.role);
  if (payload.comment) forma += "; комментарий: " + payload.comment;
  var body = new URLSearchParams({
    name: payload.name || "",
    phone: payload.phone || (payload.email ? "нет, пишите на почту" : ""),
    e_mail: payload.email || "",
    city: "",
    company: "",
    forma: forma
  });
  return fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8" },
    body: body.toString()
  }).then(function (res) {
    return res.text().then(function (text) {
      if (!res.ok || text.indexOf("Спасибо") === -1) throw new Error("lead " + res.status + " " + text.slice(0, 120));
      return { ok: true };
    });
  });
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
    var target = el.querySelector(".stat-num-value") || el;
    target.textContent = String(value);
    var suffix = el.getAttribute("data-suffix");
    if (suffix) {
      var sfx = document.createElement("span");
      sfx.className = "stat-sfx";
      sfx.textContent = suffix;
      target.appendChild(sfx);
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
    form.setAttribute("data-topic", topic);
    if (form.elements.phone) {
      if (topic === "materials") form.elements.phone.removeAttribute("required");
      else form.elements.phone.setAttribute("required", "");
    }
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
    if (field) {
      if (field.length && field[0] && field[0].type === "radio") {
        var group = form.querySelector(".field-role");
        if (group) group.setAttribute("aria-invalid", "true");
      } else {
        field.setAttribute("aria-invalid", "true");
      }
    }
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
    var comment = form.elements.comment ? form.elements.comment.value.trim() : "";
    var email = form.elements.email ? form.elements.email.value.trim() : "";
    var roleNode = form.querySelector('input[name="role"]:checked');
    var role = roleNode ? roleNode.value : "";
    var consent = form.elements.consent.checked;
    var topic = topicInput.value;
    var isMaterials = topic === "materials";
    var valid = true;

    if (name.length < 2) {
      setError("name", "Укажите имя");
      valid = false;
    }
    var phoneDigits = digits(phone);
    var phoneOk = phoneDigits >= 10 && phoneDigits <= 15;
    var emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    if (isMaterials) {
      if (!(phoneOk || emailOk)) {
        if (!phone && !email) {
          setError("phone", "Укажите телефон или почту");
        } else {
          if (phone && !phoneOk) setError("phone", "Укажите телефон");
          if (email && !emailOk) setError("email", "Укажите почту");
          if (!phone && !emailOk) setError("email", "Укажите почту");
          if (!email && !phoneOk) setError("phone", "Укажите телефон");
        }
        valid = false;
      }
      if (!role) {
        setError("role", "Выберите роль");
        valid = false;
      }
    } else if (!phoneOk) {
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
          email: email,
          role: role,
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
  var lightboxCount = document.getElementById("lightbox-count");
  var lightboxTrigger = null;
  var lightboxIndex = 0;
  var lightboxSwapTimer = 0;

  function galleryShots() {
    return Array.prototype.slice.call(document.querySelectorAll("#gallery-list [data-shot]"));
  }

  function shotFullSrc(shot) {
    if (!shot) return "";
    var img = shot.querySelector("img");
    return shot.getAttribute("data-full") || (img && (img.currentSrc || img.src)) || "";
  }

  function preloadLightboxNeighbors(index) {
    var shots = galleryShots();
    var n = shots.length;
    if (n < 2) return;
    [index - 1, index + 1].forEach(function (i) {
      var src = shotFullSrc(shots[(i + n) % n]);
      if (!src) return;
      var pre = new Image();
      pre.src = src;
    });
  }

  function setLightboxImage(shot) {
    var img = shot.querySelector("img");
    lightboxImg.src = shotFullSrc(shot);
    lightboxImg.alt = img ? img.alt : "";
  }

  function applyLightboxChrome(index) {
    var shots = galleryShots();
    var n = shots.length;
    if (!n) return;
    lightboxIndex = (index + n) % n;
    if (lightboxCount) lightboxCount.textContent = (lightboxIndex + 1) + " / " + n;
    var many = n > 1;
    var prev = lightbox.querySelector("[data-lightbox-prev]");
    var next = lightbox.querySelector("[data-lightbox-next]");
    if (prev) prev.hidden = !many;
    if (next) next.hidden = !many;
    preloadLightboxNeighbors(lightboxIndex);
  }

  function goLightbox(delta) {
    if (!lightbox || !lightbox.open || !lightboxImg) return;
    var shots = galleryShots();
    if (shots.length < 2) return;
    var nextIndex = (lightboxIndex + delta + shots.length) % shots.length;
    var shot = shots[nextIndex];
    applyLightboxChrome(nextIndex);
    if (reduceMotion) {
      setLightboxImage(shot);
      lightboxImg.style.opacity = "1";
      lightboxImg.style.transform = "none";
      return;
    }
    if (lightboxSwapTimer) {
      window.clearTimeout(lightboxSwapTimer);
      lightboxSwapTimer = 0;
    }
    var outX = delta > 0 ? "-28px" : "28px";
    var inX = delta > 0 ? "28px" : "-28px";
    lightboxImg.style.transform = "translateX(" + outX + ")";
    lightboxImg.style.opacity = "0";
    var done = false;
    function swapIn() {
      if (done) return;
      done = true;
      lightboxImg.removeEventListener("transitionend", onEnd);
      setLightboxImage(shot);
      lightboxImg.style.transition = "none";
      lightboxImg.style.transform = "translateX(" + inX + ")";
      lightboxImg.offsetHeight;
      lightboxImg.style.transition = "";
      lightboxImg.style.transform = "translateX(0)";
      lightboxImg.style.opacity = "1";
    }
    function onEnd(event) {
      if (event.target !== lightboxImg) return;
      if (event.propertyName !== "opacity") return;
      swapIn();
    }
    lightboxImg.addEventListener("transitionend", onEnd);
    lightboxSwapTimer = window.setTimeout(swapIn, 420);
  }

  function openLightbox(shot) {
    if (!lightbox || !lightboxImg || !shot) return;
    var shots = galleryShots();
    var index = shots.indexOf(shot);
    if (index < 0) index = 0;
    lightboxTrigger = shot;
    applyLightboxChrome(index);
    lightboxImg.style.transition = "none";
    lightboxImg.style.transform = "none";
    lightboxImg.style.opacity = "1";
    setLightboxImage(shots[lightboxIndex] || shot);
    lightboxImg.offsetHeight;
    lightboxImg.style.transition = "";
    lightbox.showModal();
  }

  document.addEventListener("click", function (event) {
    if (event.target.closest("[data-lightbox-prev]")) {
      event.preventDefault();
      goLightbox(-1);
      return;
    }
    if (event.target.closest("[data-lightbox-next]")) {
      event.preventDefault();
      goLightbox(1);
      return;
    }
    var shot = event.target.closest("[data-shot]");
    if (shot && lightbox) {
      openLightbox(shot);
      return;
    }
    if (event.target === lightbox || event.target.closest("[data-close-light]")) {
      if (lightbox && lightbox.open) lightbox.close();
    }
  });

  if (lightbox) {
    lightbox.addEventListener("close", function () {
      if (lightboxSwapTimer) {
        window.clearTimeout(lightboxSwapTimer);
        lightboxSwapTimer = 0;
      }
      lightboxImg.style.transition = "none";
      lightboxImg.style.opacity = "1";
      lightboxImg.style.transform = "none";
      lightboxImg.removeAttribute("src");
      if (lightboxTrigger) lightboxTrigger.focus();
    });
    var stage = lightbox.querySelector(".lightbox-stage");
    var swipeX = 0;
    if (stage) {
      stage.addEventListener("touchstart", function (event) {
        if (event.changedTouches && event.changedTouches[0]) {
          swipeX = event.changedTouches[0].clientX;
        }
      }, { passive: true });
      stage.addEventListener("touchend", function (event) {
        if (!event.changedTouches || !event.changedTouches[0]) return;
        var dx = event.changedTouches[0].clientX - swipeX;
        if (Math.abs(dx) < 40) return;
        goLightbox(dx < 0 ? 1 : -1);
      }, { passive: true });
    }
  }
  document.addEventListener("keydown", function (event) {
    if (!lightbox || !lightbox.open) return;
    if (event.repeat) return;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      goLightbox(-1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      goLightbox(1);
    }
  });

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
  var currentFiles = [];
  var currentFileIndex = 0;
  var fileViewer = document.getElementById("file-viewer");
  var fileViewerPreview = document.getElementById("file-viewer-preview");
  var fileViewerTitle = document.getElementById("file-viewer-title");
  var fileViewerMeta = document.getElementById("file-viewer-meta");
  var fileViewerDownload = document.getElementById("file-viewer-download");
  var fileViewerPrev = fileViewer ? fileViewer.querySelector("[data-viewer-prev]") : null;
  var fileViewerNext = fileViewer ? fileViewer.querySelector("[data-viewer-next]") : null;
  var fileViewerTrigger = null;
  var viewerSwipeX = 0;

  function fileKind(item) {
    var href = item.href || "";
    var ext = (href.split(".").pop() || "").toLowerCase();
    var base = href.replace(/\.[^.]+$/, "");
    var isPdf = ext === "pdf";
    var isImage = /^(jpg|jpeg|png|webp|gif)$/.test(ext);
    var thumbBase = base.replace("assets/files/", "assets/files/thumbs/");
    return {
      ext: ext.toUpperCase(),
      kind: isPdf ? "pdf" : isImage ? "image" : "file",
      thumb: (isPdf || isImage) ? thumbBase + ".webp" : "",
      preview: (isPdf || isImage) ? thumbBase + "-lg.webp" : ""
    };
  }

  function showFileAt(index) {
    if (!currentFiles.length || !fileViewerPreview) return;
    currentFileIndex = (index + currentFiles.length) % currentFiles.length;
    var item = currentFiles[currentFileIndex];
    var meta = fileKind(item);
    fileViewerTitle.textContent = item.name;
    fileViewerMeta.textContent = item.size || meta.ext;
    fileViewerDownload.href = item.href;
    fileViewerDownload.setAttribute("download", "");
    fileViewerPreview.innerHTML = "";
    if (meta.preview) {
      var img = document.createElement("img");
      img.src = meta.preview;
      img.alt = item.name;
      fileViewerPreview.appendChild(img);
    } else if (meta.kind === "pdf") {
      var frame = document.createElement("iframe");
      frame.src = item.href;
      frame.title = item.name;
      fileViewerPreview.appendChild(frame);
    } else {
      var box = document.createElement("div");
      box.className = "file-viewer-type";
      box.appendChild(document.createTextNode(meta.ext || "FILE"));
      var hint = document.createElement("span");
      hint.textContent = "Откроется после скачивания";
      box.appendChild(hint);
      fileViewerPreview.appendChild(box);
    }
    var many = currentFiles.length > 1;
    if (fileViewerPrev) fileViewerPrev.hidden = !many;
    if (fileViewerNext) fileViewerNext.hidden = !many;
  }

  function openFileViewer(index, trigger) {
    if (!fileViewer || !currentFiles.length) return;
    fileViewerTrigger = trigger || null;
    showFileAt(index);
    if (filesDialog) filesDialog.classList.add("is-under");
    fileViewer.showModal();
  }

  function closeFileViewer() {
    if (fileViewer && fileViewer.open) fileViewer.close();
  }

  function openFiles(key, trigger) {
    var data = FILES[key];
    if (!data || !filesDialog) return;
    document.getElementById("files-title").textContent = data.title;
    document.getElementById("files-lead").textContent = data.lead;
    var list = document.getElementById("files-list");
    var empty = document.getElementById("files-empty");
    list.innerHTML = "";
    currentFiles = data.items.slice();
    if (data.items.length) {
      list.className = "file-grid";
      data.items.forEach(function (item, index) {
        var meta = fileKind(item);
        var li = document.createElement("li");
        var btn = document.createElement("button");
        btn.className = "file-thumb";
        btn.type = "button";
        btn.setAttribute("data-file-index", String(index));
        var preview = document.createElement("span");
        preview.className = "file-thumb-preview";
        if (meta.thumb) {
          var img = document.createElement("img");
          img.src = meta.thumb;
          img.alt = "";
          img.loading = "lazy";
          img.decoding = "async";
          preview.appendChild(img);
        } else {
          var icon = document.createElement("span");
          icon.className = "file-type-icon";
          icon.textContent = meta.ext || "FILE";
          preview.appendChild(icon);
        }
        var name = document.createElement("span");
        name.className = "file-name";
        name.textContent = item.name;
        var size = document.createElement("span");
        size.className = "file-size";
        size.textContent = item.size || "";
        btn.appendChild(preview);
        btn.appendChild(name);
        btn.appendChild(size);
        li.appendChild(btn);
        list.appendChild(li);
      });
      empty.hidden = true;
    } else if (data.doc) {
      list.className = "file-list";
      document.getElementById("files-empty").textContent = "Документ скоро появится";
      empty.hidden = false;
    } else {
      list.className = "file-list";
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
    var thumb = event.target.closest("[data-file-index]");
    if (thumb && filesDialog && filesDialog.open) {
      event.preventDefault();
      openFileViewer(Number(thumb.getAttribute("data-file-index")), thumb);
      return;
    }
    if (event.target.closest("[data-viewer-prev]")) {
      event.preventDefault();
      showFileAt(currentFileIndex - 1);
      return;
    }
    if (event.target.closest("[data-viewer-next]")) {
      event.preventDefault();
      showFileAt(currentFileIndex + 1);
      return;
    }
    if (fileViewer && (event.target === fileViewer || event.target.closest("[data-close-viewer]"))) {
      closeFileViewer();
      return;
    }
    if (filesDialog && (event.target === filesDialog || event.target.closest("[data-close-files]"))) {
      filesDialog.close();
    }
  });
  if (filesDialog) {
    filesDialog.addEventListener("close", function () {
      if (fileViewer && fileViewer.open) fileViewer.close();
      if (filesTrigger) filesTrigger.focus();
    });
  }
  if (fileViewer) {
    fileViewer.addEventListener("close", function () {
      if (filesDialog) filesDialog.classList.remove("is-under");
      if (fileViewerPreview) fileViewerPreview.innerHTML = "";
      if (fileViewerTrigger && typeof fileViewerTrigger.focus === "function") fileViewerTrigger.focus();
    });
    var stage = fileViewer.querySelector(".file-viewer-stage");
    if (stage) {
      stage.addEventListener("touchstart", function (event) {
        if (event.changedTouches && event.changedTouches[0]) {
          viewerSwipeX = event.changedTouches[0].clientX;
        }
      }, { passive: true });
      stage.addEventListener("touchend", function (event) {
        if (!event.changedTouches || !event.changedTouches[0]) return;
        var dx = event.changedTouches[0].clientX - viewerSwipeX;
        if (Math.abs(dx) < 40) return;
        showFileAt(currentFileIndex + (dx < 0 ? 1 : -1));
      }, { passive: true });
    }
  }
  document.addEventListener("keydown", function (event) {
    if (!fileViewer || !fileViewer.open || currentFiles.length < 2) return;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      showFileAt(currentFileIndex - 1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      showFileAt(currentFileIndex + 1);
    }
  });

  /* Видеоинструкция в том же модальном окне */
  var videoDialog = document.getElementById("video-dialog");
  var videoPlayer = document.getElementById("video-player");
  var videoTrigger = null;
  function closeVideo() {
    if (videoDialog && videoDialog.open) videoDialog.close();
  }
  document.addEventListener("click", function (event) {
    var openVideo = event.target.closest("[data-open-video]");
    if (openVideo) {
      event.preventDefault();
      videoTrigger = openVideo;
      if (videoDialog) videoDialog.showModal();
      return;
    }
    if (videoDialog && (event.target === videoDialog || event.target.closest("[data-close-video]"))) {
      closeVideo();
    }
  });
  if (videoDialog) {
    videoDialog.addEventListener("close", function () {
      if (videoPlayer) {
        videoPlayer.pause();
        try { videoPlayer.currentTime = 0; } catch (err) {}
      }
      if (videoTrigger && typeof videoTrigger.focus === "function") videoTrigger.focus();
    });
  }

  /* TEST: ленивая загрузка 3D-блока, когда он рядом с экраном. */
  var sceneHost = document.querySelector("[data-viewer]");
  if (sceneHost) {
    var startViewer = function () {
      import("./viewer.js?v=open1209").then(function (mod) {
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


/* На телефоне якорим середину высокого фона ровно к блоку панели. */
(function () {
  var intro = document.querySelector(".intro");
  var hero = document.querySelector(".hero3d");
  if (!intro || !hero) return;
  var mq = window.matchMedia("(max-width: 768px)");
  function sync() {
    if (!mq.matches) {
      intro.style.removeProperty("--hero-above");
      return;
    }
    var y = hero.getBoundingClientRect().top - intro.getBoundingClientRect().top;
    intro.style.setProperty("--hero-above", y + "px");
  }
  sync();
  window.addEventListener("resize", sync);
  if (mq.addEventListener) mq.addEventListener("change", sync);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(sync);
})();
