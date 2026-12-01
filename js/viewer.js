/* TEST: тестовый 3D-блок. Не часть презентации.
   Переговорная на Three.js. Панели StP MultiFRAME зашивают целиком одну стену (8×4) или весь потолок (8×7):
   рельеф в комнату, стык вплотную (шип-паз), единое полотно. Остальные стены и пол — обычная отделка.
   LOD: ближние к камере тайлы — panel.glb, остальные — panel-lo.glb (только лицевая часть, ~14 тыс. треугольников).
   Модель: assets/models/panel.glb — 600×800×57 мм, рельеф развёрнут в +Z, тыльная плоскость на z = 0,
   нормали с изломом, упрощение ~30 % без потери рельефа, Draco. */

import * as THREE from "three";
import { OrbitControls } from "../assets/vendor/three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "../assets/vendor/three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "../assets/vendor/three/addons/loaders/DRACOLoader.js";
import { RoomEnvironment } from "../assets/vendor/three/addons/environments/RoomEnvironment.js";
import { mergeGeometries } from "../assets/vendor/three/addons/utils/BufferGeometryUtils.js";

const PANEL_W = 0.6;
const PANEL_H = 0.8;
const SEAM = 0; /* шип-паз: панели стыкуются вплотную */

/* Комната: x −3…3, z −2.2…4.2, высота 2.8 м. Задняя стена z = −2.2. */
const ROOM = { x0: -2.4, x1: 2.4, z0: -2.2, z1: 3.4, h: 2.8 };

const LAYOUTS = {
  /* 8 × 0,6 = 4,8 м — вся ширина стены; 4 ряда по 0,8 м от пола, верх уходит за потолок. */
  wall: { cols: 8, rows: 4, origin: new THREE.Vector3(0, (4 * PANEL_H) / 2, ROOM.z0 + 0.001) },
  /* 8 × 0,6 = 4,8 м по ширине, 7 × 0,8 = 5,6 м по глубине — весь потолок. */
  ceiling: { cols: 8, rows: 7, origin: new THREE.Vector3(0, ROOM.h - 0.001, (ROOM.z0 + ROOM.z1) / 2) }
};
const MAX_COUNT = 56;

/* Ракурсы: точка, куда смотрим, направление на камеру, размер кадра, который надо уместить. */
const VIEWS = {
  wall: {
    target: new THREE.Vector3(0, 1.36, ROOM.z0 + 0.3),
    dir: new THREE.Vector3(0.24, 0.12, 1).normalize(),
    fit: { w: 6.3, h: 3.1, wNarrow: 3.6 },
    fov: 36,
    fovNarrow: 50
  },
  ceiling: {
    target: new THREE.Vector3(0.1, 2.55, -0.25),
    dir: new THREE.Vector3(0.34, -0.36, 1).normalize(),
    fit: { w: 3.9, h: 2.5, wNarrow: 3.0 },
    fov: 40,
    fovNarrow: 54
  }
};

export function mountViewer(host) {
  const canvas = host.querySelector("canvas");
  const hint = host.querySelector(".viewer-hint");
  if (!canvas || !webglOk()) return Promise.resolve();

  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const narrow = window.matchMedia("(max-width: 800px)").matches;
  const cores = navigator.hardwareConcurrency || 8;
  const memory = navigator.deviceMemory || 8;
  const lowEnd = cores <= 4 || memory <= 3;
  const mobile = narrow || lowEnd;
  const shadows = !lowEnd;
  /* В автотестах (navigator.webdriver) камера не покачивается, чтобы снимки были стабильными. */
  const swayOn = !reduce && !lowEnd && !navigator.webdriver;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !lowEnd,
    alpha: false,
    powerPreference: "high-performance"
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, lowEnd ? 1.25 : mobile ? 1.6 : 2));
  if (shadows) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    /* Свет и мебель неподвижны: карту теней считаем один раз. */
    renderer.shadowMap.autoUpdate = false;
  }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#161615");
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.22;
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 30);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.rotateSpeed = 0.6;
  controls.zoomSpeed = 0.6;
  controls.touches.ONE = undefined;
  controls.touches.TWO = THREE.TOUCH.DOLLY_ROTATE;
  canvas.style.touchAction = "pan-y";

  const lights = buildRoom(scene, { shadows, mobile });

  /* --- Панели --- */
  const panelMat = new THREE.MeshStandardMaterial({
    color: "#3a3c3f",
    roughness: 0.66,
    metalness: 0,
    envMapIntensity: 0.55
  });
  const backing = new THREE.MeshStandardMaterial({ color: "#45464a", roughness: 0.95 });
  const backingMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), backing);
  scene.add(backingMesh);

  let meshes = [];
  let mode = "wall";
  let order = orderFor("wall");
  const dummy = new THREE.Object3D();

  /* Время сборки: панели встают по очереди. */
  const EACH = reduce ? 0.001 : 0.6;
  const OUT_EACH = reduce ? 0.001 : 0.3;
  let STAGGER = 0;
  let OUT_STAGGER = 0;
  const HI_COUNT = lowEnd ? 0 : mobile ? 6 : 14;
  let hiMesh = null;
  let loMesh = null;
  let assign = [];

  /* Ближние к камере тайлы — подробная модель, дальние — облегчённая. */
  function prepareMode(m) {
    const n = countFor(m);
    STAGGER = reduce ? 0 : Math.min(0.085, 2.1 / n);
    OUT_STAGGER = reduce ? 0 : Math.min(0.03, 0.55 / n);
    computeView(m, 0);
    const camPos = desired.pos.clone();
    const ids = [];
    for (let i = 0; i < n; i++) ids.push(i);
    ids.sort((a, b) => slotFor(m, a).pos.distanceToSquared(camPos) - slotFor(m, b).pos.distanceToSquared(camPos));
    assign = new Array(n);
    let hi = 0;
    let lo = 0;
    ids.forEach((id, rank) => {
      if (rank < HI_COUNT && hiMesh) assign[id] = { mesh: hiMesh, index: hi++ };
      else assign[id] = { mesh: loMesh, index: lo++ };
    });
    if (hiMesh) hiMesh.count = hi;
    if (loMesh) loMesh.count = lo;
  }
  let phase = "in"; // in | out
  let clock = reduce ? 99 : 0;
  let nextMode = null;

  function slotFor(m, index) {
    const L = LAYOUTS[m];
    const col = index % L.cols;
    const row = Math.floor(index / L.cols);
    const u = (col - (L.cols - 1) / 2) * (PANEL_W + SEAM);
    const v = (row - (L.rows - 1) / 2) * (PANEL_H + SEAM);
    if (m === "ceiling") {
      return { pos: new THREE.Vector3(L.origin.x + u, L.origin.y, L.origin.z + v), normal: new THREE.Vector3(0, -1, 0) };
    }
    return { pos: new THREE.Vector3(L.origin.x + u, L.origin.y + v, L.origin.z), normal: new THREE.Vector3(0, 0, 1) };
  }

  /* Порядок монтажа «змейкой»: на стене снизу вверх, на потолке от дальней стены к зрителю. */
  function orderFor(m) {
    const L = LAYOUTS[m];
    const list = [];
    for (let r = 0; r < L.rows; r++) {
      for (let c = 0; c < L.cols; c++) {
        const col = r % 2 === 0 ? c : L.cols - 1 - c;
        list.push(r * L.cols + col);
      }
    }
    return list;
  }

  function countFor(m) {
    return LAYOUTS[m].cols * LAYOUTS[m].rows;
  }

  function placeBacking(m) {
    const L = LAYOUTS[m];
    const w = L.cols * (PANEL_W + SEAM) - 0.02;
    const h = L.rows * (PANEL_H + SEAM) - 0.02;
    backingMesh.scale.set(w, h, 1);
    if (m === "ceiling") {
      backingMesh.rotation.set(Math.PI / 2, 0, 0);
      backingMesh.position.set(L.origin.x, ROOM.h - 0.001, L.origin.z);
    } else {
      backingMesh.rotation.set(0, 0, 0);
      backingMesh.position.set(L.origin.x, L.origin.y, ROOM.z0 + 0.001);
    }
  }

  const q = new THREE.Quaternion();
  const qFace = { wall: new THREE.Quaternion(), ceiling: new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)) };

  function progressOf(k, t) {
    if (phase === "in") return easeOutCubic(clamp((t - k * STAGGER) / EACH, 0, 1));
    const n = countFor(mode);
    const kk = n - 1 - k;
    return 1 - easeInCubic(clamp((t - kk * OUT_STAGGER) / OUT_EACH, 0, 1));
  }

  function layout(t) {
    const n = countFor(mode);
    let done = true;
    let visibleAll = 0;
    for (let k = 0; k < n; k++) {
      const i = order[k];
      const slot = slotFor(mode, i);
      const p = progressOf(k, t);
      if (phase === "in" ? p < 1 : p > 0) done = false;
      if (p >= 1) visibleAll++;
      const lift = 1 - p;
      dummy.position.copy(slot.pos).addScaledVector(slot.normal, 0.55 * lift);
      if (mode === "wall") dummy.position.y += 0.12 * lift;
      else dummy.position.z += 0.18 * lift;
      dummy.quaternion.copy(qFace[mode]);
      q.setFromEuler(new THREE.Euler(mode === "wall" ? -0.22 * lift : 0.22 * lift, 0.1 * lift, 0));
      dummy.quaternion.multiply(q);
      const s = p <= 0 ? 0.0001 : (0.82 + 0.18 * Math.min(1, p * 1.4)) * (p >= 1 ? 1.004 : 1);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      const slotRef = assign[i];
      if (slotRef && slotRef.mesh) slotRef.mesh.setMatrixAt(slotRef.index, dummy.matrix);
    }
    for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true;
    host.dataset.sceneSettled = phase === "in" && done ? "1" : "0";
    return done;
  }

  /* --- Камера --- */
  const sway = { t: 0 };
  const desired = { pos: new THREE.Vector3(), target: new THREE.Vector3(), fov: 40 };

  function computeView(m, swayAngle) {
    const v = VIEWS[m];
    const aspect = camera.aspect;
    const isNarrow = aspect < 1.1;
    const fov = isNarrow ? v.fovNarrow : v.fov;
    const t = Math.tan(THREE.MathUtils.degToRad(fov / 2));
    const w = isNarrow ? v.fit.wNarrow : v.fit.w;
    const d = Math.max(v.fit.h / 2 / t, w / 2 / (t * aspect));
    const dir = v.dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), swayAngle);
    const pos = v.target.clone().addScaledVector(dir, d);
    pos.x = clamp(pos.x, ROOM.x0 + 0.25, ROOM.x1 - 0.25);
    pos.z = Math.min(pos.z, ROOM.z1 - 0.25);
    pos.y = clamp(pos.y, 0.45, ROOM.h - 0.3);
    desired.pos.copy(pos);
    desired.target.copy(v.target);
    desired.fov = fov;
  }

  let userActive = false;
  let idleTimer = 0;
  controls.addEventListener("start", () => {
    userActive = true;
    window.clearTimeout(idleTimer);
    kick();
  });
  controls.addEventListener("end", () => {
    window.clearTimeout(idleTimer);
    idleTimer = window.setTimeout(() => {
      userActive = false;
      kick();
    }, 3800);
  });

  /* Телефон: одно касание включает поворот, двумя пальцами — сразу. */
  let armed = false;
  let armTimer = 0;
  let pointerDown = null;
  function setArmed(next) {
    armed = next;
    controls.touches.ONE = next ? THREE.TOUCH.ROTATE : undefined;
    canvas.style.touchAction = next ? "none" : "pan-y";
    host.classList.toggle("is-armed", next);
    if (hint) {
      hint.textContent = next ? "Ведите пальцем, чтобы повернуть" : hintIdle();
    }
    window.clearTimeout(armTimer);
    if (next) armTimer = window.setTimeout(() => setArmed(false), 6000);
  }
  function hintIdle() {
    return window.matchMedia("(hover: none)").matches
      ? "Коснитесь сцены, чтобы повернуть"
      : "Потяните мышью, чтобы осмотреть";
  }
  if (hint) hint.textContent = hintIdle();
  canvas.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "touch") return;
    pointerDown = { x: event.clientX, y: event.clientY, id: event.pointerId };
  });
  canvas.addEventListener("pointerup", (event) => {
    if (!pointerDown || event.pointerId !== pointerDown.id) return;
    const dx = event.clientX - pointerDown.x;
    const dy = event.clientY - pointerDown.y;
    pointerDown = null;
    if (dx * dx + dy * dy < 64) setArmed(!armed);
  });
  canvas.addEventListener("touchmove", (event) => {
    if (armed || event.touches.length > 1) event.preventDefault();
  }, { passive: false });

  /* --- Цикл отрисовки: только когда что-то меняется --- */
  let running = false;
  let onScreen = true;
  let ready = false;
  let lastTick = performance.now();
  let lastDraw = 0;
  const minFrame = mobile ? 1000 / 32 : 0;
  const lightMix = { value: 0, target: 0 };

  function frame(now) {
    if (!running) return;
    const dt = Math.min((now - lastTick) / 1000, 0.05);
    lastTick = now;
    let busy = false;

    if (ready) {
      clock += dt;
      const done = layout(clock);
      if (!done) busy = true;
      if (done && phase === "out" && nextMode) {
        mode = nextMode;
        nextMode = null;
        order = orderFor(mode);
        placeBacking(mode);
        prepareMode(mode);
        host.dataset.sceneMode = mode;
        phase = "in";
        clock = 0;
        lightMix.target = mode === "ceiling" ? 1 : 0;
        busy = true;
      }
    }

    if (Math.abs(lightMix.value - lightMix.target) > 0.002) {
      lightMix.value += (lightMix.target - lightMix.value) * (1 - Math.exp(-dt * 3));
      lights.mix(lightMix.value);
      busy = true;
    }

    const viewMode = nextMode || mode;
    if (!userActive) {
      if (swayOn) sway.t += dt;
      const angle = swayOn ? Math.sin(sway.t * 0.32) * 0.07 : 0;
      computeView(viewMode, angle);
      const k = 1 - Math.exp(-dt * 2.4);
      const far = camera.position.distanceTo(desired.pos) > 0.002 || controls.target.distanceTo(desired.target) > 0.002;
      if (far || Math.abs(camera.fov - desired.fov) > 0.01) {
        camera.position.lerp(desired.pos, k);
        controls.target.lerp(desired.target, k);
        camera.fov += (desired.fov - camera.fov) * k;
        camera.updateProjectionMatrix();
        busy = true;
      }
      if (swayOn) busy = true;
    }

    const moved = controls.update();
    if ((busy || moved) && now - lastDraw >= minFrame) {
      renderer.render(scene, camera);
      lastDraw = now;
    }
    if (busy || moved) requestAnimationFrame(frame);
    else running = false;
  }

  function kick() {
    if (!onScreen || running || document.hidden) return;
    running = true;
    lastTick = performance.now();
    requestAnimationFrame(frame);
  }

  function resize() {
    const rect = host.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    const limits = camera.aspect < 1.1;
    controls.minDistance = 1.6;
    controls.maxDistance = limits ? 7 : 6.5;
    if (ready) {
      computeView(nextMode || mode, 0);
      renderer.render(scene, camera);
    }
    kick();
  }

  function applyLimits() {
    /* Не даём камере выйти из комнаты и уйти за стену. */
    controls.minPolarAngle = 0.35;
    controls.maxPolarAngle = 2.4;
    controls.minAzimuthAngle = -0.95;
    controls.maxAzimuthAngle = 0.95;
  }
  applyLimits();

  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  const io = new IntersectionObserver((entries) => {
    onScreen = entries.some((entry) => entry.isIntersecting);
    if (onScreen) kick();
    else running = false;
  }, { threshold: 0.02 });
  io.observe(host);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) running = false;
    else kick();
  });

  const scope = host.closest(".scene-test") || host;
  scope.querySelectorAll("[data-mode]").forEach((button) => {
    button.addEventListener("click", () => {
      const next = button.getAttribute("data-mode");
      if (next === (nextMode || mode)) return;
      scope.querySelectorAll("[data-mode]").forEach((el) => {
        el.setAttribute("aria-pressed", el === button ? "true" : "false");
      });
      userActive = false;
      window.clearTimeout(idleTimer);
      if (phase === "in") {
        /* Разбираем текущую раскладку с того места, где она сейчас. */
        phase = "out";
        clock = 0;
      }
      nextMode = next;
      host.dataset.sceneSettled = "0";
      kick();
    });
  });

  /* --- Модель --- */
  const modelUrl = new URL("../assets/models/panel.glb", import.meta.url).href;
  const draco = new DRACOLoader();
  draco.setDecoderPath(new URL("../assets/vendor/three/draco/gltf/", import.meta.url).href);
  draco.setWorkerLimit(1);
  const loader = new GLTFLoader();
  loader.setDRACOLoader(draco);

  placeBacking(mode);
  computeView(mode, 0);
  camera.position.copy(desired.pos);
  controls.target.copy(desired.target);
  camera.fov = desired.fov;
  camera.updateProjectionMatrix();

  const loUrl = new URL("../assets/models/panel-lo.glb", import.meta.url).href;
  const toGeo = (gltf) => {
    const geos = [];
    gltf.scene.traverse((obj) => {
      if (obj.isMesh) geos.push(obj.geometry);
    });
    return geos.length > 1 ? mergeGeometries(geos, false) : geos[0];
  };
  const makeMesh = (geo) => {
    const mesh = new THREE.InstancedMesh(geo, panelMat, MAX_COUNT);
    mesh.frustumCulled = false;
    mesh.receiveShadow = shadows;
    mesh.count = 0;
    scene.add(mesh);
    return mesh;
  };
  const jobs = [loader.loadAsync(loUrl)];
  if (HI_COUNT > 0) jobs.push(loader.loadAsync(modelUrl));
  return Promise.all(jobs).then(([lo, hi]) => {
    loMesh = makeMesh(toGeo(lo));
    if (hi) hiMesh = makeMesh(toGeo(hi));
    meshes = [loMesh, hiMesh].filter(Boolean);
    prepareMode(mode);
    draco.dispose();
    ready = true;
    layout(clock);
    if (shadows) renderer.shadowMap.needsUpdate = true;
    host.classList.add("is-ready");
    host.dataset.sceneReady = "1";
    host.dataset.sceneMode = mode;
    renderer.render(scene, camera);
    kick();
  }).catch((error) => {
    console.warn("viewer", error);
    host.dataset.sceneError = "1";
  });
}

/* ---------------- Комната ---------------- */

function buildRoom(scene, { shadows, mobile }) {
  /* Тёмный переговорный зал: ковролин, длинный тёмный стол, кожаные кресла с хромом,
     встроенные споты, тёплая LED-линия по периметру потолка, ТВ на торцевой стене, растение, маркерная доска.
     Окна нет. Скользящий свет споты сверху вниз по панельной стене — главный приём, его не трогать. */
  const W = ROOM.x1 - ROOM.x0;
  const D = ROOM.z1 - ROOM.z0;
  const cx = (ROOM.x0 + ROOM.x1) / 2;
  const cz = (ROOM.z0 + ROOM.z1) / 2;

  const wallMat = new THREE.MeshStandardMaterial({ color: "#55585b", roughness: 0.92, map: noiseTexture(256, 210, 8, 2) });
  const ceilMat = new THREE.MeshStandardMaterial({ color: "#2c2d2e", roughness: 0.95 });
  const carpetTex = carpetTexture(mobile ? 256 : 512);
  carpetTex.repeat.set(5, 6);
  const carpet = new THREE.MeshStandardMaterial({ color: "#2a2928", roughness: 1, map: carpetTex });
  const walnut = new THREE.MeshStandardMaterial({ color: "#1a1918", roughness: 0.38, metalness: 0.08, map: woodTexture(mobile ? 512 : 1024), envMapIntensity: 0.5 });
  const blackMetal = new THREE.MeshStandardMaterial({ color: "#151515", roughness: 0.35, metalness: 0.7 });
  const leather = new THREE.MeshStandardMaterial({ color: "#121213", roughness: 0.42, metalness: 0, envMapIntensity: 0.9 });
  const chrome = new THREE.MeshStandardMaterial({ color: "#d9dbde", roughness: 0.16, metalness: 1, envMapIntensity: 1.4 });
  const ledMat = new THREE.MeshBasicMaterial({ color: "#e8c89a", toneMapped: false });
  const downMat = new THREE.MeshBasicMaterial({ color: "#fff2dc" });

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), carpet);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(cx, 0, cz);
  floor.receiveShadow = shadows;
  scene.add(floor);

  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(W, D), ceilMat);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(cx, ROOM.h, cz);
  scene.add(ceiling);

  const wall = (w, pos, ry) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, ROOM.h), wallMat);
    m.position.copy(pos);
    m.rotation.y = ry;
    m.receiveShadow = shadows;
    scene.add(m);
  };
  wall(W, new THREE.Vector3(cx, ROOM.h / 2, ROOM.z0), 0);
  wall(D, new THREE.Vector3(ROOM.x0, ROOM.h / 2, cz), Math.PI / 2);
  wall(D, new THREE.Vector3(ROOM.x1, ROOM.h / 2, cz), -Math.PI / 2);
  wall(W, new THREE.Vector3(cx, ROOM.h / 2, ROOM.z1), Math.PI);

  /* Тёплая LED-линия по периметру потолка (светится сама, без источников света). */
  const led = [];
  const ledY = ROOM.h - 0.055;
  const strip = (sx, sz, x, z) => {
    const g = new THREE.BoxGeometry(sx, 0.008, sz);
    g.translate(x, ledY, z);
    led.push(g);
  };
  strip(W - 0.16, 0.02, cx, ROOM.z0 + 0.075);
  strip(W - 0.16, 0.02, cx, ROOM.z1 - 0.03);
  strip(0.02, D - 0.16, ROOM.x0 + 0.03, cz);
  strip(0.02, D - 0.16, ROOM.x1 - 0.03, cz);
  scene.add(new THREE.Mesh(mergeGeometries(led), ledMat));
  /* мягкий отсвет LED на стенах у потолка */
  [[ROOM.x0 + 0.002, Math.PI / 2, D], [ROOM.x1 - 0.002, -Math.PI / 2, D]].forEach(([x, ry, len]) => {
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.7), new THREE.MeshBasicMaterial({ map: glowTexture(), transparent: true, depthWrite: false, toneMapped: false }));
    glow.position.set(x, ROOM.h - 0.35, cz);
    glow.rotation.y = ry;
    scene.add(glow);
  });

  /* Длинный стол на 10 мест: столешница из тёмного ореха, опоры из чёрного металла. */
  const TABLE = { w: 3.4, d: 1.15, x: 0.1, z: -0.05 };
  const table = new THREE.Group();
  const topGeo = new THREE.ExtrudeGeometry(roundedRect(TABLE.w, TABLE.d, 0.12), { depth: 0.035, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2, curveSegments: 8 });
  topGeo.rotateX(-Math.PI / 2);
  topGeo.translate(0, 0.73, 0);
  fixUv(topGeo, TABLE.w, TABLE.d);
  const top = new THREE.Mesh(topGeo, walnut);
  top.castShadow = shadows;
  top.receiveShadow = shadows;
  table.add(top);
  [-1.05, 1.05].forEach((x) => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.72, 0.7), blackMetal);
    leg.position.set(x, 0.36, 0);
    leg.castShadow = shadows;
    table.add(leg);
  });
  const beam = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.08, 0.06), blackMetal);
  beam.position.set(0, 0.6, 0);
  table.add(beam);
  table.position.set(TABLE.x, 0, TABLE.z);
  scene.add(table);
  scene.add(contactShadow(TABLE.w + 0.8, TABLE.d + 0.8, 0.5, new THREE.Vector3(TABLE.x, 0.002, TABLE.z)));

  /* Кожаные кресла с хромом: одна геометрия, инстансы. */
  const chair = chairGeometry();
  const seats = [];
  [-1.2, -0.4, 0.4, 1.2].forEach((x, i) => {
    seats.push([x + TABLE.x + (i % 2 ? 0.03 : -0.02), TABLE.z - 0.78, 0.06 * (i % 2 ? 1 : -1)]);
    seats.push([x + TABLE.x + (i % 2 ? -0.03 : 0.02), TABLE.z + 0.8, Math.PI + 0.07 * (i % 2 ? -1 : 1)]);
  });
  seats.push([TABLE.x + TABLE.w / 2 + 0.5, TABLE.z, -Math.PI / 2 + 0.05]);
  const leatherChairs = new THREE.InstancedMesh(chair.fabric, leather, seats.length);
  const chromeChairs = new THREE.InstancedMesh(chair.metal, chrome, seats.length);
  const o = new THREE.Object3D();
  seats.forEach(([x, z, ry], i) => {
    o.position.set(x, 0, z);
    o.rotation.set(0, ry, 0);
    o.updateMatrix();
    leatherChairs.setMatrixAt(i, o.matrix);
    chromeChairs.setMatrixAt(i, o.matrix);
    scene.add(contactShadow(0.9, 0.9, 0.5, new THREE.Vector3(x, 0.003, z)));
  });
  [leatherChairs, chromeChairs].forEach((m) => {
    m.castShadow = shadows;
    scene.add(m);
  });

  /* ТВ на торцевой (левой) стене и низкая тумба под ним. */
  const tv = new THREE.Group();
  const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.86, 1.5), new THREE.MeshStandardMaterial({ color: "#0b0b0c", roughness: 0.3, metalness: 0.4 }));
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.46, 0.82), new THREE.MeshStandardMaterial({ color: "#050608", roughness: 0.12, metalness: 0.2, emissive: "#0d1a24", emissiveMap: screenTexture(), emissiveIntensity: 1, envMapIntensity: 1.2 }));
  screen.rotation.y = Math.PI / 2;
  screen.position.x = 0.016;
  tv.add(bezel, screen);
  tv.position.set(ROOM.x0 + 0.03, 1.45, TABLE.z);
  scene.add(tv);
  const cabinet = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.5, 1.9), walnut);
  cabinet.position.set(ROOM.x0 + 0.21, 0.25, TABLE.z);
  cabinet.castShadow = shadows;
  cabinet.receiveShadow = shadows;
  scene.add(cabinet);

  /* Маркерная доска на правой стене. */
  const board = new THREE.Group();
  const frameB = new THREE.Mesh(new THREE.BoxGeometry(0.025, 1.04, 1.64), new THREE.MeshStandardMaterial({ color: "#9a9da1", roughness: 0.3, metalness: 0.9 }));
  const face = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.0), new THREE.MeshStandardMaterial({ color: "#e9e9e6", roughness: 0.18, envMapIntensity: 0.6 }));
  face.rotation.y = -Math.PI / 2;
  face.position.x = -0.014;
  const tray = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.02, 1.5), frameB.material);
  tray.position.set(-0.03, -0.53, 0);
  board.add(frameB, face, tray);
  board.position.set(ROOM.x1 - 0.015, 1.45, 0.9);
  scene.add(board);

  /* Растение в углу у панельной стены. */
  scene.add(makePlant(new THREE.Vector3(ROOM.x1 - 0.55, 0, ROOM.z0 + 0.58), shadows));

  /* Встроенные точечные светильники в потолке (рамки-кольца и светящиеся линзы). */
  const downs = [];
  for (let x = -1.2; x <= 1.21; x += 1.2) {
    for (const z of [TABLE.z - 0.35, TABLE.z + 0.45, 1.6, 2.7]) downs.push([x + TABLE.x, z]);
  }
  const lensGeo = [];
  downs.forEach(([x, z]) => {
    const g = new THREE.CircleGeometry(0.045, 20);
    g.rotateX(Math.PI / 2);
    g.translate(x, ROOM.h - 0.062, z);
    lensGeo.push(g);
  });
  scene.add(new THREE.Mesh(mergeGeometries(lensGeo), downMat));
  /* свет над столом: два мягких спота, один с тенью */
  [-0.7, 0.9].forEach((x, i) => {
    const sp = new THREE.SpotLight("#f0e0c8", 12, 4.2, 0.75, 0.95, 1.4);
    sp.position.set(x + TABLE.x, ROOM.h - 0.1, TABLE.z);
    sp.target.position.set(x + TABLE.x, 0, TABLE.z);
    if (shadows && i === 0) {
      sp.castShadow = true;
      sp.shadow.mapSize.set(mobile ? 512 : 1024, mobile ? 512 : 1024);
      sp.shadow.radius = 8;
      sp.shadow.bias = -0.0005;
      sp.shadow.normalBias = 0.03;
      sp.shadow.camera.near = 0.5;
      sp.shadow.camera.far = 4;
    }
    scene.add(sp, sp.target);
  });

  /* Скользящий свет по панельной стене: встроенные споты у стены, бьют сверху вниз. */
  const trackZ = ROOM.z0 + 0.62;
  const spots = [];
  const washLens = [];
  [-1.65, -0.55, 0.55, 1.65].forEach((x, i) => {
    const g = new THREE.CircleGeometry(0.04, 20);
    g.rotateX(Math.PI / 2);
    g.translate(x, ROOM.h - 0.063, trackZ);
    washLens.push(g);
    const spot = new THREE.SpotLight("#ffc78f", mobile ? 22 : 26, 6.5, 0.5, 0.9, 1.5);
    spot.position.set(x, ROOM.h - 0.12, trackZ - 0.05);
    spot.target.position.set(x * 1.05, 0.9, ROOM.z0);
    if (shadows && i === 2) {
      spot.castShadow = true;
      spot.shadow.mapSize.set(1024, 1024);
      spot.shadow.radius = 6;
      spot.shadow.bias = -0.0004;
      spot.shadow.normalBias = 0.02;
      spot.shadow.camera.near = 0.2;
      spot.shadow.camera.far = 6;
    }
    scene.add(spot, spot.target);
    spots.push(spot);
  });
  scene.add(new THREE.Mesh(mergeGeometries(washLens), downMat));

  /* Общий тёплый рассеянный свет — тёмно, но читаемо. */
  scene.add(new THREE.HemisphereLight("#e8e4de", "#1a1918", 0.4));
  const fill = new THREE.PointLight("#e8dcc8", 1.85, 7, 1.4);
  fill.position.set(1.6, 2.2, 2.4);
  scene.add(fill);

  /* Для потолка: низкий скользящий тёплый свет вдоль плоскости, чтобы читался рельеф. */
  const graze = new THREE.DirectionalLight("#ffe2c2", 0);
  graze.position.set(2.6, 1.7, -2.0);
  graze.target.position.set(-1.0, ROOM.h, 0.6);
  scene.add(graze, graze.target);
  const uplight = new THREE.PointLight("#ffe6c8", 0, 4.5, 1.6);
  uplight.position.set(0.05, 1.55, -0.35);
  scene.add(uplight);

  return {
    mix(v) {
      /* 0 — стена, 1 — потолок */
      spots.forEach((s) => { s.intensity = (mobile ? 22 : 26) * (1 - 0.4 * v); });
      graze.intensity = 3.4 * v;
      uplight.intensity = 2.4 * v;
    }
  };
}

function makePlant(pos, shadows) {
  /* Фикус / оливка в высоком тёмном кашпо — по референсу конференц-зала. */
  const g = new THREE.Group();
  const potMat = new THREE.MeshStandardMaterial({ color: "#1a1918", roughness: 0.48, metalness: 0.08 });
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.155, 0.74, 32), potMat);
  pot.position.y = 0.37;
  pot.castShadow = shadows;
  pot.receiveShadow = shadows;
  g.add(pot);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.01, 8, 32), potMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.74;
  g.add(rim);
  const soil = new THREE.Mesh(
    new THREE.CylinderGeometry(0.155, 0.155, 0.03, 20),
    new THREE.MeshStandardMaterial({ color: "#2a241c", roughness: 1 })
  );
  soil.position.y = 0.71;
  g.add(soil);

  const bark = new THREE.MeshStandardMaterial({ color: "#3f382e", roughness: 0.88 });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.038, 0.52, 8), bark);
  trunk.position.y = 0.98;
  trunk.castShadow = shadows;
  g.add(trunk);

  const r = rng(11);
  const branchGeos = [];
  const forks = [
    { y: 1.12, rotZ:  0.45, rotY: 0.3,  len: 0.42, rad: 0.012 },
    { y: 1.18, rotZ: -0.5,  rotY: 2.2,  len: 0.38, rad: 0.011 },
    { y: 1.22, rotZ:  0.25, rotY: 3.8,  len: 0.34, rad: 0.01 },
    { y: 1.28, rotZ: -0.2,  rotY: 5.1,  len: 0.3,  rad: 0.009 }
  ];
  forks.forEach((f) => {
    const b = new THREE.CylinderGeometry(f.rad * 0.7, f.rad, f.len, 6);
    b.translate(0, f.len / 2, 0);
    b.rotateZ(f.rotZ);
    b.rotateY(f.rotY);
    b.translate(0, f.y, 0);
    branchGeos.push(b);
  });
  const branches = new THREE.Mesh(mergeGeometries(branchGeos.map((x) => ensureNonIndexedCompat(x))), bark);
  branches.castShadow = shadows;
  g.add(branches);

  const leafMats = [
    new THREE.MeshStandardMaterial({ color: "#3a4f32", roughness: 0.58, side: THREE.DoubleSide }),
    new THREE.MeshStandardMaterial({ color: "#4a5f3a", roughness: 0.55, side: THREE.DoubleSide }),
    new THREE.MeshStandardMaterial({ color: "#2e4228", roughness: 0.62, side: THREE.DoubleSide })
  ];
  const buckets = [[], [], []];
  const leafCount = 320;
  for (let i = 0; i < leafCount; i++) {
    const leaf = new THREE.PlaneGeometry(0.038, 0.07);
    const ang = r() * Math.PI * 2;
    const u = r();
    const rad = 0.05 + Math.sqrt(u) * 0.28;
    const y = 1.22 + r() * 0.82;
    const taper = Math.max(0, 1 - Math.abs((y - 1.6) / 0.75));
    const x = Math.cos(ang) * rad * (0.55 + taper * 0.6);
    const z = Math.sin(ang) * rad * (0.55 + taper * 0.6);
    leaf.rotateX(-0.55 - r() * 0.7);
    leaf.rotateZ((r() - 0.5) * 0.55);
    leaf.rotateY(ang + (r() - 0.5) * 0.5);
    leaf.translate(x, y, z);
    buckets[i % 3].push(leaf);
  }
  leafMats.forEach((mat, i) => {
    const mesh = new THREE.Mesh(mergeGeometries(buckets[i].map((x) => ensureNonIndexedCompat(x))), mat);
    mesh.castShadow = shadows;
    g.add(mesh);
  });

  g.position.copy(pos);
  return g;
}

function glowTexture() {
  const c = document.createElement("canvas");
  c.width = 4;
  c.height = 128;
  const ctx = c.getContext("2d");
  const gr = ctx.createLinearGradient(0, 0, 0, 128);
  gr.addColorStop(0, "rgba(232,200,150,0.22)");
  gr.addColorStop(1, "rgba(255,184,110,0)");
  ctx.fillStyle = gr;
  ctx.fillRect(0, 0, 4, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function screenTexture() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 144;
  const ctx = c.getContext("2d");
  const gr = ctx.createLinearGradient(0, 0, 256, 144);
  gr.addColorStop(0, "#0e2a24");
  gr.addColorStop(1, "#050a0d");
  ctx.fillStyle = gr;
  ctx.fillRect(0, 0, 256, 144);
  ctx.fillStyle = "rgba(0,160,120,0.55)";
  ctx.fillRect(28, 60, 54, 5);
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.fillRect(28, 72, 110, 3);
  ctx.fillRect(28, 80, 80, 3);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function carpetTexture(size) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d");
  const img = ctx.createImageData(size, size);
  const r = rng(21);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const v = 150 + (r() - 0.5) * 60 + Math.sin(y * 0.9) * 6;
      img.data[i] = v;
      img.data[i + 1] = v * 0.98;
      img.data[i + 2] = v * 0.95;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function chairGeometry() {
  const fabric = [];
  const metal = [];
  const add = (list, g) => list.push(g.toNonIndexed ? ensureNonIndexedCompat(g) : g);

  const seat = new THREE.ExtrudeGeometry(roundedRect(0.5, 0.48, 0.07), { depth: 0.06, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 3, curveSegments: 5 });
  seat.rotateX(-Math.PI / 2);
  seat.translate(0, 0.46, 0.02);
  add(fabric, seat);

  const back = new THREE.ExtrudeGeometry(roundedRect(0.46, 0.66, 0.1), { depth: 0.05, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 3, curveSegments: 6 });
  back.translate(0, 0.33, 0);
  back.rotateX(-0.14);
  back.translate(0, 0.6, -0.25);
  add(fabric, back);

  const spine = new THREE.BoxGeometry(0.05, 0.26, 0.03);
  spine.rotateX(-0.3);
  spine.translate(0, 0.6, -0.25);
  add(metal, spine);

  [-0.27, 0.27].forEach((x) => {
    const post = new THREE.BoxGeometry(0.025, 0.2, 0.03);
    post.translate(x, 0.6, -0.02);
    add(metal, post);
    const pad = new THREE.BoxGeometry(0.06, 0.025, 0.26);
    pad.translate(x, 0.71, 0.02);
    add(fabric, pad);
  });

  const lift = new THREE.CylinderGeometry(0.024, 0.03, 0.34, 16);
  lift.translate(0, 0.27, 0);
  add(metal, lift);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const arm = new THREE.BoxGeometry(0.035, 0.03, 0.31);
    arm.translate(0, 0.085, 0.155);
    arm.rotateY(a);
    add(metal, arm);
    const wheel = new THREE.CylinderGeometry(0.026, 0.026, 0.024, 12);
    wheel.rotateZ(Math.PI / 2);
    wheel.translate(0, 0.028, 0.31);
    wheel.rotateY(a);
    add(metal, wheel);
  }
  return { fabric: mergeGeometries(fabric), metal: mergeGeometries(metal) };
}

function ensureNonIndexedCompat(g) {
  /* mergeGeometries требует одинаковый набор атрибутов и индексацию. */
  const out = g.index ? g.toNonIndexed() : g;
  if (!out.attributes.uv) {
    out.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(out.attributes.position.count * 2), 2));
  }
  for (const key of Object.keys(out.attributes)) {
    if (!["position", "normal", "uv"].includes(key)) out.deleteAttribute(key);
  }
  out.clearGroups();
  return out;
}

function roundedRect(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

function fixUv(geo, w, d) {
  const p = geo.attributes.position;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    uv[i * 2] = (p.getX(i) + w / 2) / w;
    uv[i * 2 + 1] = (p.getZ(i) + d / 2) / d;
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}

/* ---------------- Процедурные текстуры (без загрузки файлов) ---------------- */

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function noiseTexture(size, base, amp, seed) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d");
  const img = ctx.createImageData(size, size);
  const r = rng(seed);
  for (let i = 0; i < size * size; i++) {
    const v = base + (r() - 0.5) * amp;
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function concreteTexture(size) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#e6e4e0";
  ctx.fillRect(0, 0, size, size);
  const r = rng(7);
  for (let i = 0; i < 900; i++) {
    const x = r() * size;
    const y = r() * size;
    const rad = 8 + r() * size * 0.12;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    const dark = r() > 0.5;
    const a = 0.025 + r() * 0.04;
    g.addColorStop(0, dark ? `rgba(120,116,110,${a})` : `rgba(255,255,255,${a})`);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  for (let i = 0; i < size * 6; i++) {
    ctx.fillStyle = `rgba(90,88,84,${r() * 0.12})`;
    ctx.fillRect(r() * size, r() * size, 1, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function woodTexture(size) {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#e9e3d9";
  ctx.fillRect(0, 0, size, size);
  const r = rng(11);
  /* Продольные волокна серого дуба. */
  for (let i = 0; i < 260; i++) {
    const y = r() * size;
    const a = 0.03 + r() * 0.08;
    const lw = 0.6 + r() * 2.2;
    ctx.strokeStyle = r() > 0.35 ? `rgba(110,98,84,${a})` : `rgba(255,252,246,${a})`;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(0, y);
    const amp = 1 + r() * 5;
    const f = 1 + r() * 3;
    const ph = r() * 6.28;
    for (let x = 0; x <= size; x += size / 32) {
      ctx.lineTo(x, y + Math.sin((x / size) * f * 6.28 + ph) * amp);
    }
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function contactShadow(w, d, strength, pos) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  g.addColorStop(0, `rgba(36,32,28,${strength})`);
  g.addColorStop(0.55, `rgba(36,32,28,${strength * 0.45})`);
  g.addColorStop(1, "rgba(36,32,28,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false })
  );
  m.rotation.x = -Math.PI / 2;
  m.position.copy(pos);
  m.renderOrder = 1;
  return m;
}

function webglOk() {
  try {
    const probe = document.createElement("canvas");
    return !!(probe.getContext("webgl2") || probe.getContext("webgl"));
  } catch (error) {
    return false;
  }
}

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function easeInCubic(t) {
  return t * t * t;
}
