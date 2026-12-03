/* Первый экран: интерактивная панель Wavy (assets/models/wavy.glb).
   Модель: корпус по OBJ, наполнитель ячеек с обратной стороны, ~600 КБ, Draco.
   Крутится перетаскиванием (мышь и касание), с инерцией. Колесо листает страницу, зума нет.
   На касании вертикальный свайп листает страницу (touch-action: pan-y), горизонтальный вращает панель.
   Рендер по требованию: цикл идёт только пока панель видна и что-то движется. */

import * as THREE from "three";
import { GLTFLoader } from "../assets/vendor/three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "../assets/vendor/three/addons/loaders/DRACOLoader.js";
import { RoomEnvironment } from "../assets/vendor/three/addons/environments/RoomEnvironment.js";

/* Стартовая поза: ромбом, лицом к зрителю чуть сбоку. */
const POSE_WIDE = { yaw: -0.85, pitch: -0.23, tilt: 0.62 };
const POSE_NARROW = { yaw: -0.5, pitch: -0.2, tilt: 0.62 };
const FILL = 1.0; /* какую часть меньшей стороны холста занимает диагональ панели */
const FILL_NARROW = 0.97;
const RADIUS = 0.52; /* полудиагональ панели 0,6 × 0,8 м с запасом на толщину */

export function mountHero(host) {
  const canvas = host.querySelector("canvas");
  if (!canvas || !webglOk()) {
    host.dataset.static = "1";
    return Promise.resolve();
  }
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce) {
    host.dataset.static = "1";
    return Promise.resolve();
  }
  const narrow = window.matchMedia("(max-width: 899px)").matches;
  const lowEnd = (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 3;
  /* В автотестах (navigator.webdriver) панель не качается, чтобы снимки были стабильными. */
  const swayOn = !navigator.webdriver;

  const POSE = narrow ? POSE_NARROW : POSE_WIDE;
  const fill = narrow ? FILL_NARROW : FILL;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !lowEnd, alpha: true, powerPreference: "high-performance" });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  const dprCap = narrow || lowEnd ? 1.5 : 1.75;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;
  pmrem.dispose();

  const key = new THREE.DirectionalLight(0xfff6ec, 2.2);
  key.position.set(-1.2, 2.2, 1.6);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xe8f0ff, 0.6);
  rim.position.set(1.5, 0.6, -1.2);
  scene.add(rim);

  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 20);
  const pitchG = new THREE.Group();
  const yawG = new THREE.Group();
  const tiltG = new THREE.Group();
  tiltG.rotation.z = POSE.tilt;
  yawG.add(tiltG);
  pitchG.add(yawG);
  scene.add(pitchG);

  /* --- состояние вращения --- */
  const st = { yaw: POSE.yaw, pitch: POSE.pitch, vel: 0, swayAmp: swayOn ? 1 : 0, dragging: false, t0: performance.now() };
  let visible = true;
  let ready = false;
  let raf = 0;
  let last = 0;

  const fit = () => {
    const w = Math.max(host.clientWidth, 1);
    const h = Math.max(host.clientHeight, 1);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const d = RADIUS / (fill * half * Math.min(1, camera.aspect));
    camera.position.set(0, 0, d);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    kick();
  };

  const apply = (now) => {
    const t = (now - st.t0) / 1000;
    const sway = st.swayAmp * Math.sin(t * 0.7);
    yawG.rotation.y = st.yaw + sway * 0.32;
    pitchG.rotation.x = st.pitch + st.swayAmp * Math.sin(t * 0.5 + 1) * 0.035;
  };

  const frame = (now) => {
    raf = 0;
    if (!ready || !visible || document.hidden) return;
    const dt = Math.min((now - (last || now)) / 1000, 0.05);
    last = now;
    if (!st.dragging && Math.abs(st.vel) > 0.01) {
      st.yaw += st.vel * dt;
      st.vel *= Math.exp(-3.2 * dt);
    } else if (!st.dragging) {
      st.vel = 0;
    }
    apply(now);
    renderer.render(scene, camera);
    if (st.dragging || st.swayAmp > 0 || Math.abs(st.vel) > 0.01) raf = requestAnimationFrame(frame);
    else last = 0;
  };
  const kick = () => {
    if (!raf && ready && visible && !document.hidden) raf = requestAnimationFrame(frame);
  };

  /* --- ввод --- */
  canvas.style.touchAction = "pan-y";
  let lx = 0, ly = 0, lt = 0;
  const stopSway = () => { st.swayAmp = 0; };
  canvas.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    st.dragging = true;
    st.vel = 0;
    lx = e.clientX; ly = e.clientY; lt = e.timeStamp;
    stopSway();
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
    if (e.pointerType === "mouse") st.pitch = THREE.MathUtils.clamp(st.pitch + dy * 0.005, -0.7, 0.5);
    kick();
  });
  const end = () => {
    if (!st.dragging) return;
    st.dragging = false;
    host.classList.remove("is-drag");
    st.vel = THREE.MathUtils.clamp(st.vel, -9, 9);
    kick();
  };
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);
  canvas.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      stopSway();
      st.vel += e.key === "ArrowLeft" ? -3 : 3;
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

  /* --- модель --- */
  const draco = new DRACOLoader();
  draco.setDecoderPath(new URL("../assets/vendor/three/draco/gltf/", import.meta.url).href);
  draco.setWorkerLimit(1);
  const loader = new GLTFLoader();
  loader.setDRACOLoader(draco);
  const url = new URL("../assets/models/wavy.glb", import.meta.url).href;
  return loader.loadAsync(url).then((gltf) => {
    gltf.scene.traverse((o) => {
      if (o.isMesh && o.material.map) o.material.map.anisotropy = 4;
    });
    tiltG.add(gltf.scene);
    draco.dispose();
    ready = true;
    fit();
    apply(performance.now());
    renderer.render(scene, camera);
    host.classList.add("is-ready");
    host.dataset.ready = "1";
    if (/[?&]perf=1/.test(location.search)) window.__hero = { renderer, st, camera, kick };
    kick();
  }).catch((error) => {
    console.warn("hero3d", error);
    host.dataset.static = "1";
  });
}

function webglOk() {
  try {
    const probe = document.createElement("canvas");
    return !!(probe.getContext("webgl2") || probe.getContext("webgl"));
  } catch (error) {
    return false;
  }
}
