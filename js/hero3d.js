/* Первый экран: панель Wavy в тёмном интерьере (assets/models/wavy.glb, ~400 КБ, Draco + webp).
   Тёплый направленный свет, настоящая мягкая тень на невидимом полу (ShadowMaterial), медленное вращение.
   Мышь и касание вращают с инерцией. Колесо листает страницу, зума нет. На касании вертикальный свайп
   листает страницу (touch-action: pan-y), горизонтальный вращает панель.
   Рендер по требованию: цикл идёт только пока панель видна. Собирается в js/hero.bundle.js (см. README). */

import * as THREE from "three";
import { GLTFLoader } from "../assets/vendor/three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "../assets/vendor/three/addons/loaders/DRACOLoader.js";
import { RoomEnvironment } from "../assets/vendor/three/addons/environments/RoomEnvironment.js";

const POSE_WIDE = { yaw: -0.85, pitch: -0.02, tilt: 0.62 };
const POSE_NARROW = { yaw: -0.5, pitch: -0.02, tilt: 0.62 };
const GLB_BYTES = 395184; /* запасной размер, если сервер не отдаёт Content-Length */
const SPIN = 0.26; /* рад/с: один оборот примерно за 24 с */

export function mountHero(host) {
  const canvas = host.querySelector("canvas");
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!canvas || reduce || !webglOk()) return staticFallback(host);

  const narrow = window.matchMedia("(max-width: 899px)").matches;
  const lowEnd = (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 3;
  const light = narrow || lowEnd;
  const POSE = narrow ? POSE_NARROW : POSE_WIDE;
  const auto = !navigator.webdriver; /* в автотестах панель не вращается сама, снимки стабильны */

  /* --- загрузка модели стартует сразу, до сборки сцены --- */
  const draco = new DRACOLoader();
  draco.setDecoderPath(new URL("../assets/vendor/three/draco/gltf/", import.meta.url).href);
  draco.setWorkerLimit(1);
  const loader = new GLTFLoader();
  loader.setDRACOLoader(draco);
  const ring = host.querySelector(".hero3d-arc");
  const pct = host.querySelector(".hero3d-pct");
  const setProgress = (p) => {
    p = Math.max(0, Math.min(100, p));
    host.classList.add("is-det");
    if (ring) ring.style.strokeDasharray = p.toFixed(1) + " 100";
    if (pct) pct.textContent = Math.round(p) + "%";
  };
  const url = new URL("../assets/models/wavy.glb", import.meta.url).href;
  const modelP = loader.loadAsync(url, (e) => {
    const total = e.lengthComputable && e.total ? e.total : GLB_BYTES;
    setProgress((e.loaded / total) * 88);
  });

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !lowEnd, alpha: true, powerPreference: "high-performance" });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  const dprCap = light ? 1.5 : 1.75;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.18;
  pmrem.dispose();

  /* точечный тёплый свет (около 2800 K) сверху слева спереди: узкий луч в верхнюю половину панели, остальное в полутени */
  const key = new THREE.SpotLight(0xffc8a0, 70, 9, 0.2, 0.85, 1.6);
  key.position.set(-1.3, 3.0, 1.9);
  key.target.position.set(0.02, 0.1, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(light ? 512 : 1024, light ? 512 : 1024);
  key.shadow.camera.near = 0.8;
  key.shadow.camera.far = 7;
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.012;
  key.shadow.radius = 16;
  key.shadow.blurSamples = 22;
  scene.add(key, key.target);
  scene.add(new THREE.HemisphereLight(0x9a8070, 0x1a100c, 0.2));
  const rim = new THREE.DirectionalLight(0xffd0a0, 0.4);
  rim.position.set(1.7, 0.9, -1.6);
  scene.add(rim);

  /* невидимый пол и правая стена: на них падает мягкая тёплая тень панели */
  const shadowMat = () => {
    const m = new THREE.ShadowMaterial({ color: 0x120804, opacity: 0.72 });
    m.depthWrite = false;
    return m;
  };
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), shadowMat());
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  floor.renderOrder = -1;
  scene.add(floor);
  let spanE = 1, minY = -0.5;

  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 20);
  const pitchG = new THREE.Group();
  const yawG = new THREE.Group();
  const tiltG = new THREE.Group();
  tiltG.rotation.z = POSE.tilt;
  yawG.add(tiltG);
  pitchG.add(yawG);
  scene.add(pitchG);

  const st = { yaw: POSE.yaw, pitch: POSE.pitch, vel: 0, dragging: false, idleSince: 0, intro: 0, introT0: 0 };
  let visible = true;
  let ready = false;
  let raf = 0;
  let last = 0;
  let acc = 0;

  const probe = new THREE.Vector3();
  const cssNum = (name, def) => {
    const v = parseFloat(getComputedStyle(host).getPropertyValue(name));
    return Number.isFinite(v) ? v : def;
  };
  const fit = () => {
    const w = Math.max(host.clientWidth, 1);
    const h = Math.max(host.clientHeight, 1);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    /* положение панели задаёт CSS: --hx, --hf (где угол панели касается пола, доли ширины и высоты) и --hs (высота панели в долях высоты) */
    const hx = cssNum("--hx", 0.74), hf = cssNum("--hf", 0.83), hs = cssNum("--hs", 0.7);
    const d = spanE / (2 * half * hs);
    const el = narrow ? 0.1 : 0.12; /* низкая камера, как в фото-интерьере */
    camera.clearViewOffset();
    camera.position.set(0, Math.sin(el) * d, Math.cos(el) * d);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    probe.set(0, minY, 0).project(camera);
    const px = ((probe.x + 1) / 2) * w, py = ((1 - probe.y) / 2) * h;
    camera.setViewOffset(w, h, -(hx * w - px), -(hf * h - py), w, h);
    camera.updateProjectionMatrix();
    kick();
  };

  const ease = (t) => 1 - Math.pow(1 - t, 3);
  const apply = (now) => {
    let intro = 1;
    if (st.introT0) intro = ease(Math.min((now - st.introT0) / 1700, 1));
    yawG.rotation.y = st.yaw - (1 - intro) * 1.1;
    pitchG.rotation.x = st.pitch;
    const s = 0.9 + 0.1 * intro;
    pitchG.scale.setScalar(s);
    return intro;
  };

  const frame = (now) => {
    raf = 0;
    if (!ready || !visible || document.hidden) return;
    const dt = Math.min((now - (last || now)) / 1000, 0.05);
    last = now;
    /* на слабых устройствах рисуем через кадр */
    if (light) { acc += dt; if (acc < 1 / 40) { raf = requestAnimationFrame(frame); return; } acc = 0; }
    if (!st.dragging) {
      if (Math.abs(st.vel) > 0.01) { st.yaw += st.vel * dt; st.vel *= Math.exp(-3.2 * dt); }
      else st.vel = 0;
      if (auto && now - st.idleSince > 1800 && Math.abs(st.vel) < 0.05) st.yaw += SPIN * dt;
    }
    const intro = apply(now);
    renderer.render(scene, camera);
    const moving = st.dragging || Math.abs(st.vel) > 0.01 || (auto && !st.dragging) || intro < 1;
    if (moving) raf = requestAnimationFrame(frame);
    else last = 0;
  };
  const kick = () => {
    if (!raf && ready && visible && !document.hidden) raf = requestAnimationFrame(frame);
  };

  /* --- ввод --- */
  canvas.style.touchAction = "pan-y";
  let lx = 0, ly = 0, lt = 0;
  canvas.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    st.dragging = true;
    st.vel = 0;
    lx = e.clientX; ly = e.clientY; lt = e.timeStamp;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ok */ }
    host.classList.add("is-drag");
    kick();
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!st.dragging) return;
    const dx = e.clientX - lx, dy = e.clientY - ly;
    const dtm = Math.max(e.timeStamp - lt, 1) / 1000;
    lx = e.clientX; ly = e.clientY; lt = e.timeStamp;
    const dyaw = dx * 0.0085;
    st.yaw += dyaw;
    st.vel = st.vel * 0.6 + (dyaw / dtm) * 0.4;
    if (e.pointerType === "mouse") st.pitch = THREE.MathUtils.clamp(st.pitch + dy * 0.005, -0.6, 0.45);
    kick();
  });
  const end = () => {
    if (!st.dragging) return;
    st.dragging = false;
    st.idleSince = performance.now();
    host.classList.remove("is-drag");
    st.vel = THREE.MathUtils.clamp(st.vel, -9, 9);
    kick();
  };
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);
  canvas.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      st.vel += e.key === "ArrowLeft" ? -3 : 3;
      st.idleSince = performance.now();
      e.preventDefault();
      kick();
    }
  });

  /* --- пауза вне экрана --- */
  const io = new IntersectionObserver((entries) => {
    visible = entries.some((en) => en.isIntersecting);
    if (visible) { last = 0; kick(); } else if (raf) { cancelAnimationFrame(raf); raf = 0; }
  }, { rootMargin: "80px 0px" });
  io.observe(host);
  document.addEventListener("visibilitychange", () => { last = 0; kick(); });
  if ("ResizeObserver" in window) new ResizeObserver(fit).observe(host);
  else window.addEventListener("resize", fit);

  return modelP.then((gltf) => {
    setProgress(94);
    gltf.scene.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        if (o.material.map) o.material.map.anisotropy = 4;
      }
    });
    tiltG.add(gltf.scene);
    pitchG.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(tiltG, true);
    minY = bb.min.y;
    spanE = bb.max.y - bb.min.y;
    floor.position.y = minY - 0.004;
    draco.dispose();
    ready = true;
    fit();
    st.introT0 = performance.now();
    st.idleSince = st.introT0;
    apply(st.introT0);
    renderer.compile(scene, camera);
    renderer.render(scene, camera);
    setProgress(100);
    /* кадр уже отрисован: плавно убираем кольцо и показываем панель */
    requestAnimationFrame(() => {
      host.classList.add("is-ready");
      host.dataset.ready = "1";
    });
    if (/[?&]perf=1/.test(location.search)) window.__hero = { renderer, st, camera, kick, scene };
    kick();
  }).catch((error) => {
    console.warn("hero3d", error);
    staticFallback(host);
  });
}

/* Без WebGL, при prefers-reduced-motion или ошибке: статичная картинка (в обычном режиме её нет). */
function staticFallback(host) {
  host.dataset.static = "1";
  const poster = host.querySelector(".hero3d-poster");
  if (!poster) {
    const img = new Image();
    img.className = "hero3d-poster";
    img.alt = "Панель StP MultiFRAME Wavy";
    img.decoding = "async";
    img.src = new URL("../assets/img/wavy-poster" + (window.matchMedia("(max-width: 899px)").matches ? "-m" : "") + ".webp", import.meta.url).href;
    host.appendChild(img);
  }
  return Promise.resolve();
}

function webglOk() {
  try {
    const probe = document.createElement("canvas");
    return !!(probe.getContext("webgl2") || probe.getContext("webgl"));
  } catch (error) {
    return false;
  }
}
