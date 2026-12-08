/* TEST: тестовый 3D-блок. Не часть презентации.
   Три пространства: переговорная (сразу), лобби отеля (js/lobby.js) и спальня (js/bedroom.js) — грузятся при первом выборе.
   В спальне панели спрятаны под отделкой: «Сквозь отделку» или касание стены/потолка делает отделку прозрачной
   и проигрывает монтаж по инструкции (space.install: шаги с подписями).
   В каждом панели StP MultiFRAME смонтированы и на стене, и на потолке одновременно. Кнопки «Стена / Потолок»
   подводят камеру к поверхности и заново проигрывают на ней выкладку панелей.
   Одна лёгкая модель на все тайлы: assets/models/panel-lite.glb — 600×800×57 мм, только лицевой рельеф (~8 тыс. треугольников),
   рельеф развёрнут в +Z, тыльная плоскость на z = 0, нормали с изломом, Draco. Модель не меняем.
   Каждая поверхность — один InstancedMesh (один draw call). Дальние большие поверхности (скос в лобби) — плоские тайлы
   с картой нормалей, которую один раз «запекаем» с той же модели. */

import * as THREE from "three";
import { OrbitControls } from "../assets/vendor/three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "../assets/vendor/three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "../assets/vendor/three/addons/loaders/DRACOLoader.js";
import { RoomEnvironment } from "../assets/vendor/three/addons/environments/RoomEnvironment.js";
import { mergeGeometries } from "../assets/vendor/three/addons/utils/BufferGeometryUtils.js";

export const PANEL_W = 0.6;
export const PANEL_H = 0.8;

/* Переговорная: x −2,4…2,4, z −2,2…3,4, высота 2,8 м. Панельная стена z = −2,2. */
const ROOM = { x0: -2.4, x1: 2.4, z0: -2.2, z1: 3.4, h: 2.8 };

const AX = {
  x: new THREE.Vector3(1, 0, 0),
  y: new THREE.Vector3(0, 1, 0),
  z: new THREE.Vector3(0, 0, 1),
  ny: new THREE.Vector3(0, -1, 0)
};

/* Ракурсы переговорной: точка, куда смотрим, направление на камеру, размер кадра, который надо уместить. */
const MEETING_VIEWS = {
  wall: {
    target: new THREE.Vector3(0, 1.15, ROOM.z0 + 0.5),
    dir: new THREE.Vector3(0.2, 0.34, 1).normalize(),
    fit: { w: 6.4, h: 3.8, wNarrow: 3.8 },
    fov: 38,
    fovNarrow: 52
  },
  /* Потолок: камера ниже и дальше, чтобы в кадре были и потолок, и пол. */
  ceiling: {
    target: new THREE.Vector3(0.05, 1.75, -0.2),
    dir: new THREE.Vector3(0.3, -0.02, 1).normalize(),
    fit: { w: 6.0, h: 4.2, wNarrow: 4.2 },
    fov: 50,
    fovNarrow: 64
  }
};

/* Сетка тайлов на поверхности. u — вдоль ширины панели (0,6 м), v — вдоль высоты (0,8 м), n — наружу, в комнату.
   origin — центр поверхности на тыльной плоскости панелей. Порядок монтажа «змейкой» от первого ряда (v минимальный). */
export function gridSurface({ cols, rows, origin, u, v, n, tilt = -1, flat = false }) {
  const quat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(u, v, n));
  const slots = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const du = (col - (cols - 1) / 2) * PANEL_W;
      const dv = (row - (rows - 1) / 2) * PANEL_H;
      slots.push(origin.clone().addScaledVector(u, du).addScaledVector(v, dv));
    }
  }
  const order = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) order.push(r * cols + (r % 2 === 0 ? c : cols - 1 - c));
  }
  return { cols, rows, origin, u, v, n, quat, slots, order, tilt, flat };
}

function meetingSpace(opts) {
  const group = new THREE.Group();
  const lights = buildRoom(group, opts);
  return {
    id: "meeting",
    group,
    lights,
    bounds: { ...ROOM, minY: 0.5, maxY: ROOM.h - 0.2, margin: 0.25 },
    views: MEETING_VIEWS,
    dist: { min: 1.6, max: 6.5, maxNarrow: 7 },
    background: "#161615",
    exposure: 1.12,
    env: 0.22,
    surfaces: {
      /* 8 × 0,6 = 4,8 м — вся ширина стены; 4 ряда по 0,8 м от пола, верх уходит за потолок. */
      wall: gridSurface({ cols: 8, rows: 4, origin: new THREE.Vector3(0, 1.6, ROOM.z0 + 0.001), u: AX.x, v: AX.y, n: AX.z, tilt: -1 }),
      /* 8 × 0,6 = 4,8 м по ширине, 7 × 0,8 = 5,6 м по глубине — весь потолок. */
      ceiling: gridSurface({ cols: 8, rows: 7, origin: new THREE.Vector3(0, ROOM.h - 0.001, (ROOM.z0 + ROOM.z1) / 2), u: AX.x, v: AX.z, n: AX.ny, tilt: 1 })
    }
  };
}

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
  /* Тени только на десктопе: на телефоне вместо них запечённые пятна под мебелью. */
  const shadows = !mobile;
  /* В автотестах (navigator.webdriver) камера не покачивается, чтобы снимки были стабильными. */
  const swayOn = !reduce && !mobile && !navigator.webdriver;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !lowEnd,
    alpha: false,
    powerPreference: "high-performance"
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.setPixelRatio(mobile ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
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

  const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 40);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.rotateSpeed = 0.6;
  /* Колесо мыши листает страницу: зум выключен, OrbitControls не вызывает preventDefault на wheel. */
  controls.enableZoom = false;
  /* Касание: вертикальный свайп листает страницу (touch-action: pan-y), горизонтальный вращает сцену. */
  controls.touches.ONE = THREE.TOUCH.ROTATE;
  controls.touches.TWO = THREE.TOUCH.DOLLY_ROTATE;
  canvas.style.touchAction = "pan-y";

  /* --- Панели --- */
  const panelMat = new THREE.MeshStandardMaterial({
    color: "#3a3c3f",
    roughness: 0.66,
    metalness: 0,
    envMapIntensity: 0.55
  });
  /* Плоский тайл с запечённым рельефом: тот же материал + карта нормалей (появляется после загрузки модели). */
  const panelFlatMat = panelMat.clone();
  const backing = new THREE.MeshStandardMaterial({ color: "#2a2b2e", roughness: 0.95 });
  const kit = { panelMat, panelFlatMat, backing, shadows, mobile, reduce, renderer };

  /* Время сборки: панели встают по очереди. */
  const EACH = reduce ? 0.001 : 0.6;
  const OUT_EACH = reduce ? 0.001 : 0.3;
  const dummy = new THREE.Object3D();
  const q = new THREE.Quaternion();
  const eul = new THREE.Euler();

  let panelGeo = null;
  let flatGeo = null;
  const spaces = {};
  let space = null;
  let mode = "wall";

  function attachSurfaces(sp) {
    sp.runtime = {};
    for (const key of Object.keys(sp.surfaces)) {
      const def = sp.surfaces[key];
      const n = def.slots.length;
      const mesh = new THREE.InstancedMesh(def.flat ? flatGeo : panelGeo, def.flat ? panelFlatMat : panelMat, n);
      mesh.frustumCulled = false;
      mesh.receiveShadow = shadows && !def.flat;
      sp.group.add(mesh);
      if (!def.noBacking) {
        const back = new THREE.Mesh(new THREE.PlaneGeometry(def.cols * PANEL_W - 0.02, def.rows * PANEL_H - 0.02), backing);
        back.quaternion.copy(def.quat);
        back.position.copy(def.origin);
        sp.group.add(back);
      }
      const rt = { def, mesh, n, phase: "done", clock: 0, stagger: 0, outStagger: 0, dirty: true };
      sp.runtime[key] = rt;
      layoutSurface(rt, 0);
    }
  }

  function progressOf(rt, k) {
    if (rt.phase === "done") return 1;
    if (rt.phase === "in") return easeOutCubic(clamp((rt.clock - k * rt.stagger) / EACH, 0, 1));
    const kk = rt.n - 1 - k;
    return 1 - easeInCubic(clamp((rt.clock - kk * rt.outStagger) / OUT_EACH, 0, 1));
  }

  /* Раскладка одной поверхности; возвращает true, когда анимация закончилась. */
  function layoutSurface(rt, dt) {
    if (rt.phase === "done" && !rt.dirty) return true;
    rt.clock += dt;
    const def = rt.def;
    let done = true;
    for (let k = 0; k < rt.n; k++) {
      const i = def.order[k];
      const p = progressOf(rt, k);
      if (rt.phase === "in" ? p < 1 : rt.phase === "out" ? p > 0 : false) done = false;
      const lift = 1 - p;
      dummy.position.copy(def.slots[i]).addScaledVector(def.n, 0.55 * lift).addScaledVector(def.v, 0.15 * lift);
      dummy.quaternion.copy(def.quat);
      q.setFromEuler(eul.set(def.tilt * 0.22 * lift, 0.1 * lift, 0));
      dummy.quaternion.multiply(q);
      const sc = (p <= 0 ? 0.0001 : 0.82 + 0.18 * Math.min(1, p * 1.4)) * (def.fit || 1);
      dummy.scale.set(sc, sc * (def.sy ? def.sy[i] : 1), sc);
      dummy.updateMatrix();
      rt.mesh.setMatrixAt(i, dummy.matrix);
    }
    rt.mesh.instanceMatrix.needsUpdate = true;
    rt.dirty = false;
    if (done && rt.phase === "out") {
      rt.phase = "in";
      rt.clock = 0;
      return false;
    }
    if (done && rt.phase === "in") rt.phase = "done";
    return rt.phase === "done";
  }

  /* Заново проиграть выкладку: панели снимаются в обратном порядке и встают снова. */
  function replay(rt, fromEmpty, delay = 0) {
    if (!rt) return;
    rt.stagger = reduce ? 0 : Math.min(0.085, 2.1 / rt.n);
    rt.outStagger = reduce ? 0 : Math.min(0.03, 0.55 / rt.n);
    rt.phase = fromEmpty ? "in" : "out";
    rt.clock = reduce ? 0 : -delay;
    rt.dirty = true;
  }

  /* --- Камера --- */
  /* Лёгкое покачивание камеры — только первые секунды после появления блока, дальше кадры не рисуются. */
  const SWAY_SECONDS = 9;
  const sway = { t: 0 };
  const desired = { pos: new THREE.Vector3(), target: new THREE.Vector3(), fov: 40 };

  function computeView(m, swayAngle) {
    const v = space.views[m];
    const B = space.bounds;
    const aspect = camera.aspect;
    const isNarrow = aspect < 1.1;
    const fov = isNarrow ? v.fovNarrow : v.fov;
    const t = Math.tan(THREE.MathUtils.degToRad(fov / 2));
    const w = isNarrow ? v.fit.wNarrow : v.fit.w;
    const d = Math.max(v.fit.h / 2 / t, w / 2 / (t * aspect));
    const dir = v.dir.clone().applyAxisAngle(AX.y, swayAngle);
    const pos = v.target.clone().addScaledVector(dir, d);
    pos.x = clamp(pos.x, B.x0 + B.margin, B.x1 - B.margin);
    pos.z = Math.min(pos.z, B.z1 - B.margin);
    pos.y = clamp(pos.y, B.minY - 0.05, B.maxY - 0.1);
    desired.pos.copy(pos);
    desired.target.copy(v.target);
    desired.fov = fov;
  }

  let userActive = false;
  let idleTimer = 0;
  let dragging = false;
  let spring = false;
  controls.addEventListener("start", () => {
    userActive = true;
    dragging = true;
    spring = false;
    window.clearTimeout(idleTimer);
    kick();
  });
  controls.addEventListener("end", () => {
    dragging = false;
    /* Отпустили мышь/палец за пределом упора — сразу плавно возвращаем камеру. */
    if (overAz > 0 || overY) {
      spring = true;
      kick();
    }
    window.clearTimeout(idleTimer);
    idleTimer = window.setTimeout(() => {
      userActive = false;
      kick();
    }, 3800);
  });

  function hintIdle() {
    return window.matchMedia("(hover: none)").matches
      ? "Проведите по сцене, чтобы повернуть"
      : "Потяните мышью, чтобы осмотреть";
  }
  if (hint) hint.textContent = hintIdle();

  /* --- Цикл отрисовки: только когда что-то меняется --- */
  let running = false;
  let onScreen = true;
  let ready = false;
  let lastTick = performance.now();
  let doorObj = null;
  const lightMix = { value: 0, target: 0 };

  function frame(now) {
    if (!running) return;
    const dt = Math.min((now - lastTick) / 1000, 0.05);
    lastTick = now;
    let busy = false;

    if (ready) {
      let all = true;
      for (const rt of Object.values(space.runtime)) {
        if (rt.phase !== "done" || rt.dirty) {
          if (!layoutSurface(rt, dt)) all = false;
        }
      }
      if (space.install && space.install.playing && space.install.tick(dt)) all = false;
      if (!all) busy = true;
      host.dataset.sceneSettled = all ? "1" : "0";
    }

    if (Math.abs(lightMix.value - lightMix.target) > 0.002) {
      lightMix.value += (lightMix.target - lightMix.value) * (1 - Math.exp(-dt * 3));
      applyMix(lightMix.value);
      busy = true;
    }

    if (space && space.xray && Math.abs(xray.value - xray.target) > 0.001) {
      const step = dt / (reduce ? 0.001 : 0.6);
      xray.value = xray.target > xray.value ? Math.min(xray.target, xray.value + step) : Math.max(xray.target, xray.value - step);
      applyXray();
      busy = true;
    }

    if (spring && !dragging) {
      if (stepSpring(dt)) busy = true;
      else spring = false;
    }

    if (!userActive && space) {
      const swaying = swayOn && sway.t < SWAY_SECONDS;
      if (swaying) sway.t += dt;
      const angle = swayOn ? Math.sin(Math.min(sway.t, SWAY_SECONDS) * 0.32) * 0.07 : 0;
      computeView(mode, angle);
      const k = 1 - Math.exp(-dt * 2.4);
      const far = camera.position.distanceTo(desired.pos) > 0.002 || controls.target.distanceTo(desired.target) > 0.002;
      if (far || Math.abs(camera.fov - desired.fov) > 0.01) {
        camera.position.lerp(desired.pos, k);
        controls.target.lerp(desired.target, k);
        camera.fov += (desired.fov - camera.fov) * k;
        camera.updateProjectionMatrix();
        busy = true;
      }
      if (swaying) busy = true;
    }

    const moved = controls.update();
    /* Дверь переговорной (стена z = ROOM.z1, за камерой) никогда не загораживает вид: если камера подошла к ней ближе 0,6 м, прячем её. */
    if (space && space.id === "meeting") {
      if (!doorObj) doorObj = space.group.getObjectByName("entrance-door");
      if (doorObj) doorObj.visible = camera.position.z < ROOM.z1 - 0.6;
    }
    if (busy || moved) renderer.render(scene, camera);
    if (busy || moved) requestAnimationFrame(frame);
    else running = false;
  }

  /* 0 — стена, 1 — потолок. В переговорной для потолка включается скользящий свет и панели становятся матовее. */
  function applyMix(v) {
    if (space.lights && space.lights.mix) space.lights.mix(v);
    if (space.id === "meeting") {
      panelMat.roughness = 0.66 + 0.3 * v;
      panelMat.envMapIntensity = 0.55 - 0.25 * v;
    } else {
      panelMat.roughness = 0.62;
      panelMat.envMapIntensity = 0.45;
    }
    panelMat.color.set(space.id === "lobby" ? "#42454a" : space.id === "bedroom" ? "#555960" : "#3a3c3f");
    panelFlatMat.color.copy(panelMat.color);
    panelFlatMat.roughness = panelMat.roughness;
    panelFlatMat.envMapIntensity = panelMat.envMapIntensity;
  }

  /* --- Режим «Без отделки» (только у пространств с space.xray) --- */
  const xray = { value: 0, target: 0 };
  function applyXray() {
    if (!space || !space.xray) return;
    space.xray.set(xray.value);
    if (space.runtime) for (const rt of Object.values(space.runtime)) rt.mesh.visible = xray.value > 0.01;
  }
  /* Выкладка на обеих поверхностях: сначала та, на которую смотрим, потом вторая. */
  function replayXray(fromEmpty) {
    if (space.install) {
      space.install.start(mode);
      host.dataset.sceneSettled = "0";
      return;
    }
    const first = space.runtime[mode];
    const second = space.runtime[mode === "wall" ? "ceiling" : "wall"];
    const lead = fromEmpty ? 0.45 : 0;
    replay(first, fromEmpty, lead);
    replay(second, fromEmpty, lead + (fromEmpty ? 0 : 0.6) + first.n * Math.min(0.085, 2.1 / first.n) * 0.85);
    host.dataset.sceneSettled = "0";
  }
  function setXray(on) {
    if (!space || !space.xray || !ready) return;
    xray.target = on ? 1 : 0;
    host.dataset.sceneXray = on ? "1" : "0";
    if (on) replayXray(true);
    syncXrayUi();
    kick();
  }
  function syncXrayUi() {
    const has = !!(space && space.xray);
    if (xrayGroup) xrayGroup.hidden = !has;
    const on = has && xray.target > 0;
    if (xrayBtn) xrayBtn.setAttribute("aria-pressed", on ? "true" : "false");
    if (replayBtn) replayBtn.hidden = !on;
    if (caption) caption.hidden = !(on && space.install && caption.textContent);
    if (hint) {
      const touch = window.matchMedia("(hover: none)").matches;
      hint.textContent = !has ? hintIdle()
        : on ? (touch ? "Коснитесь ещё раз — вернуть отделку" : "Нажмите ещё раз — вернуть отделку")
        : (touch ? "Коснитесь стены или потолка" : "Нажмите на стену или потолок");
    }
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
    applyDistances();
    if (ready) {
      computeView(mode, 0);
      renderer.render(scene, camera);
    }
    kick();
  }

  function applyDistances() {
    if (!space) return;
    controls.minDistance = space.dist.min;
    controls.maxDistance = camera.aspect < 1.1 ? space.dist.maxNarrow : space.dist.max;
  }

  /* Камера не опускается ниже пола и не поднимается выше потолка комнаты. */
  let MIN_Y = 0.5;
  let MAX_Y = ROOM.h - 0.2;
  function clampCamera() {
    const y = camera.position.y;
    if (y >= MIN_Y && y <= MAX_Y) return false;
    camera.position.y = clamp(y, MIN_Y, MAX_Y);
    return true;
  }

  /* Упор по горизонтали. За пределом ±AZ камера ещё немного едет (до OVER) и подъезжает к стене — как у потолка.
     После отпускания пружина возвращает камеру: угол к упору, расстояние к прежнему. */
  let AZ = 0.95;
  const OVER = 0.4;
  const ZOOM_IN = 0.2;
  let baseR = 0;
  let overAz = 0;
  let overY = false;
  let inOver = false;
  const off = new THREE.Vector3();
  const sph = new THREE.Spherical();

  /* OrbitControls двигает камеру прямо в обработчике указателя, поэтому ограничиваем её на событии change. */
  controls.addEventListener("change", () => {
    if (spring && !dragging) {
      kick();
      return;
    }
    off.copy(camera.position).sub(controls.target);
    const r = off.length();
    const theta = Math.atan2(off.x, off.z);
    overAz = clamp((Math.abs(theta) - AZ) / OVER, 0, 1);
    if (overAz > 0) {
      if (!inOver) baseR = baseR || r;
      inOver = true;
      off.multiplyScalar((baseR * (1 - ZOOM_IN * overAz)) / r);
      camera.position.copy(controls.target).add(off);
    } else if (inOver) {
      inOver = false;
      off.multiplyScalar(baseR / r);
      camera.position.copy(controls.target).add(off);
    }
    overY = clampCamera();
    if (overAz > 0 || overY) camera.lookAt(controls.target);
    else if (!overY) baseR = off.length();
    kick();
  });

  function stepSpring(dt) {
    off.copy(camera.position).sub(controls.target);
    sph.setFromVector3(off);
    const tr = baseR || sph.radius;
    const ty = controls.target.y;
    const k = 1 - Math.exp(-dt * 7);
    const tTheta = clamp(sph.theta, -AZ, AZ);
    sph.theta += (tTheta - sph.theta) * k;
    sph.radius += (tr - sph.radius) * k;
    /* Потолочный упор: полярный угол не выше, чем позволяет высота камеры при текущем радиусе. */
    const cosMin = clamp((MAX_Y - ty) / sph.radius, -1, 1);
    const tPhi = clamp(sph.phi, Math.max(controls.minPolarAngle, Math.acos(cosMin)), controls.maxPolarAngle);
    sph.phi += (tPhi - sph.phi) * k;
    off.setFromSpherical(sph);
    camera.position.copy(controls.target).add(off);
    clampCamera();
    camera.lookAt(controls.target);
    const far = Math.abs(tTheta - sph.theta) > 0.002 || Math.abs(tr - sph.radius) > 0.004 || Math.abs(tPhi - sph.phi) > 0.002;
    if (!far) {
      overAz = 0;
      overY = false;
      inOver = false;
      baseR = sph.radius;
    }
    return far;
  }

  function applyLimits() {
    /* Не даём камере выйти из комнаты и уйти за стену. */
    AZ = space.az || 0.95;
    MIN_Y = space.bounds.minY;
    MAX_Y = space.bounds.maxY;
    controls.minPolarAngle = space.polar ? space.polar.min : 0.35;
    controls.maxPolarAngle = space.polar ? space.polar.max : 1.62;
    controls.minAzimuthAngle = -(AZ + OVER);
    controls.maxAzimuthAngle = AZ + OVER;
    applyDistances();
  }

  /* Включить пространство: показать его группу, свет, упоры камеры; камера сразу в ракурс текущей поверхности. */
  function enterSpace(sp) {
    for (const other of Object.values(spaces)) other.group.visible = other === sp;
    space = sp;
    host.dataset.sceneSpace = sp.id;
    scene.background = new THREE.Color(sp.background);
    scene.environmentIntensity = sp.env;
    renderer.toneMappingExposure = sp.exposure;
    applyLimits();
    lightMix.target = lightMix.value = mode === "ceiling" ? 1 : 0;
    applyMix(lightMix.value);
    spring = false;
    overAz = 0;
    overY = false;
    inOver = false;
    baseR = 0;
    userActive = false;
    xray.value = xray.target = 0;
    host.dataset.sceneXray = "0";
    if (sp.install) {
      sp.install.onCaption = (text) => {
        if (caption) {
          caption.textContent = text;
          caption.hidden = !(text && xray.target > 0);
        }
        host.dataset.sceneStep = text;
      };
    }
    applyXray();
    syncXrayUi();
    computeView(mode, 0);
    camera.position.copy(desired.pos);
    controls.target.copy(desired.target);
    camera.fov = desired.fov;
    camera.updateProjectionMatrix();
    camera.lookAt(controls.target);
    if (shadows) renderer.shadowMap.needsUpdate = true;
  }

  const ro = new ResizeObserver(resize);
  ro.observe(host);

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
  const modeButtons = scope.querySelectorAll("[data-mode]");
  const spaceButtons = scope.querySelectorAll("[data-space]");
  const xrayGroup = scope.querySelector("[data-xray-group]");
  const xrayBtn = scope.querySelector("[data-xray]");
  const replayBtn = scope.querySelector("[data-replay]");
  const caption = host.querySelector("[data-caption]");
  if (xrayBtn) xrayBtn.addEventListener("click", () => setXray(xray.target === 0));
  if (replayBtn) replayBtn.addEventListener("click", () => {
    if (!ready || !space || !space.xray || xray.target === 0) return;
    replayXray(false);
    kick();
  });
  /* Касание стены или потолка (без перетаскивания) переключает режим. */
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let downAt = null;
  canvas.addEventListener("pointerdown", (e) => { downAt = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  canvas.addEventListener("pointerup", (e) => {
    if (!downAt || !space || !space.xrayTargets || !ready || switching) return;
    const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y);
    const long = performance.now() - downAt.t > 600;
    downAt = null;
    if (moved > 8 || long) return;
    const rect = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    /* Невидимые объекты луч тоже ловит, поэтому берём только видимые. В режиме «Сквозь отделку» панели — тоже поверхность касания. */
    const meshes = [];
    space.group.traverseVisible((o) => { if (o.isMesh) meshes.push(o); });
    const hit = ray.intersectObjects(meshes, false)[0];
    const inInstall = hit && space.install && hit.object.parent === space.install.group;
    if (hit && (space.xrayTargets.includes(hit.object) || (xray.target > 0 && (inInstall || hit.object.isInstancedMesh)))) setXray(xray.target === 0);
  });

  /* Кнопка поверхности: камера подлетает к ней, панели на ней заново выкладываются. */
  modeButtons.forEach((button) => {
    button.addEventListener("click", () => {
      if (!ready || switching) return;
      const next = button.getAttribute("data-mode");
      modeButtons.forEach((el) => el.setAttribute("aria-pressed", el === button ? "true" : "false"));
      mode = next;
      host.dataset.sceneMode = mode;
      userActive = false;
      spring = false;
      window.clearTimeout(idleTimer);
      lightMix.target = mode === "ceiling" ? 1 : 0;
      /* В спальне под отделкой панелей не видно — выкладку показываем только в режиме «Без отделки». */
      if (space.install) {
        if (xray.target > 0) replayXray(true);
      } else if (!space.xray || xray.target > 0) replay(space.runtime[mode], false);
      host.dataset.sceneSettled = "0";
      kick();
    });
  });

  /* Кнопка пространства: затемнение (та же заглушка, что при загрузке), смена сцены, проявление. */
  let switching = false;
  const wait = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));
  function loadSpace(id) {
    if (spaces[id]) return Promise.resolve(spaces[id]);
    const builders = {
      lobby: () => import("./lobby.js").then((mod) => mod.buildLobby(kit)),
      bedroom: () => import("./bedroom.js?v=install1208").then((mod) => mod.buildBedroom(kit))
    };
    if (!builders[id]) return Promise.reject(new Error("unknown space " + id));
    return builders[id]().then((sp) => {
      sp.group.visible = false;
      scene.add(sp.group);
      attachSurfaces(sp);
      spaces[id] = sp;
      return sp;
    });
  }
  spaceButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const id = button.getAttribute("data-space");
      if (!ready || switching || (space && space.id === id)) return;
      switching = true;
      spaceButtons.forEach((el) => el.setAttribute("aria-pressed", el === button ? "true" : "false"));
      host.classList.remove("is-ready");
      host.setAttribute("aria-busy", "true");
      host.dataset.sceneSettled = "0";
      Promise.all([loadSpace(id), wait(reduce ? 0 : 520)]).then(([sp]) => {
        enterSpace(sp);
        replay(sp.runtime[mode], true);
        /* Шейдеры нового пространства компилируем, пока заглушка закрывает сцену. */
        renderer.render(scene, camera);
        host.classList.add("is-ready");
        host.removeAttribute("aria-busy");
        switching = false;
        kick();
      }).catch((error) => {
        console.warn("viewer", error);
        const back = space ? space.id : "meeting";
        spaceButtons.forEach((el) => el.setAttribute("aria-pressed", el.getAttribute("data-space") === back ? "true" : "false"));
        host.classList.add("is-ready");
        host.removeAttribute("aria-busy");
        switching = false;
        kick();
      });
    });
  });

  /* --- Модель --- */
  const draco = new DRACOLoader();
  draco.setDecoderPath(new URL("../assets/vendor/three/draco/gltf/", import.meta.url).href);
  draco.setWorkerLimit(1);
  const loader = new GLTFLoader();
  loader.setDRACOLoader(draco);

  const meeting = meetingSpace({ shadows, mobile });
  spaces.meeting = meeting;
  scene.add(meeting.group);
  enterSpace(meeting);
  resize();

  const loUrl = new URL("../assets/models/panel-lite.glb", import.meta.url).href;
  const toGeo = (gltf) => {
    const geos = [];
    gltf.scene.traverse((obj) => {
      if (obj.isMesh) geos.push(obj.geometry);
    });
    return trimRim(geos.length > 1 ? mergeGeometries(geos, false) : geos[0]);
  };
  return loader.loadAsync(loUrl).then((gltf) => {
    panelGeo = toGeo(gltf);
    kit.panelGeo = panelGeo;
    draco.dispose();
    panelFlatMat.normalMap = bakeNormalMap(renderer, panelGeo, mobile ? 256 : 320);
    panelFlatMat.normalScale.set(2.4, 2.4);
    panelFlatMat.needsUpdate = true;
    flatGeo = new THREE.PlaneGeometry(PANEL_W, PANEL_H);
    flatGeo.translate(0, 0, 0.004);
    kit.flatGeo = flatGeo;
    attachSurfaces(meeting);
    replay(meeting.runtime.wall, true);
    ready = true;
    if (shadows) renderer.shadowMap.needsUpdate = true;
    host.classList.add("is-ready");
    host.dataset.sceneReady = "1";
    host.dataset.sceneMode = mode;
    renderer.render(scene, camera);
    /* ?perf=1 — выдаёт рендерер для замеров в автотестах. */
    if (/[?&]perf=1/.test(location.search)) window.__mfp = { renderer, scene, camera, controls, spaces };
    kick();
  }).catch((error) => {
    console.warn("viewer", error);
    host.dataset.sceneError = "1";
  });
}

/* Карта нормалей рельефа панели: модель рисуется ортокамерой спереди материалом нормалей.
   Для плоских тайлов на дальних поверхностях: рельеф читается в свете, а треугольников — два на тайл. */
function bakeNormalMap(renderer, geo, px) {
  const w = px;
  const h = Math.round((px * PANEL_H) / PANEL_W);
  const rt = new THREE.WebGLRenderTarget(w, h, {
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping
  });
  const sc = new THREE.Scene();
  sc.background = new THREE.Color(0.5, 0.5, 1);
  const mesh = new THREE.Mesh(geo, new THREE.MeshNormalMaterial());
  sc.add(mesh);
  const cam = new THREE.OrthographicCamera(-PANEL_W / 2, PANEL_W / 2, PANEL_H / 2, -PANEL_H / 2, 0.01, 1);
  cam.position.set(0, 0, 0.5);
  cam.lookAt(0, 0, 0);
  const prev = renderer.getRenderTarget();
  renderer.setRenderTarget(rt);
  renderer.render(sc, cam);
  renderer.setRenderTarget(prev);
  mesh.material.dispose();
  rt.texture.anisotropy = 4;
  return rt.texture;
}

/* ---------------- Комната ---------------- */

function buildRoom(scene, { shadows, mobile }) {
  /* Тёмный переговорный зал: ковролин, длинный тёмный стол, кожаные кресла с хромом,
     встроенные споты, тёплая LED-линия по периметру потолка. Боковые стены пустые: на них ничего нет.
     Окна нет. Скользящий свет споты сверху вниз по панельной стене — главный приём, его не трогать. */
  const W = ROOM.x1 - ROOM.x0;
  const D = ROOM.z1 - ROOM.z0;
  const cx = (ROOM.x0 + ROOM.x1) / 2;
  const cz = (ROOM.z0 + ROOM.z1) / 2;

  const wallMat = new THREE.MeshStandardMaterial({ color: "#4c4f52", roughness: 0.92, map: noiseTexture(256, 210, 8, 2) });
  const ceilMat = new THREE.MeshStandardMaterial({ color: "#2c2d2e", roughness: 0.95 });
  const carpetTex = carpetTexture(mobile ? 256 : 512);
  carpetTex.repeat.set(5, 6);
  const carpet = new THREE.MeshStandardMaterial({ color: "#3a3835", roughness: 0.96, map: carpetTex, envMapIntensity: 0.6 });
  const walnut = new THREE.MeshStandardMaterial({ color: "#1a1918", roughness: 0.38, metalness: 0.08, map: woodTexture(mobile ? 512 : 1024), envMapIntensity: 0.5 });
  const blackMetal = new THREE.MeshStandardMaterial({ color: "#151515", roughness: 0.35, metalness: 0.7 });
  const leather = new THREE.MeshStandardMaterial({ color: "#121213", roughness: 0.42, metalness: 0, envMapIntensity: 0.9 });
  const chrome = new THREE.MeshStandardMaterial({ color: "#d9dbde", roughness: 0.16, metalness: 1, envMapIntensity: 1.4 });
  const downMat = new THREE.MeshBasicMaterial({ color: "#fff2dc" });

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), carpet);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(cx, 0, cz);
  floor.receiveShadow = shadows;
  scene.add(floor);

  /* Запечённый тёплый отсвет на полу у панельной стены (аддитивная плоскость, без источников света). */
  const floorGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(W * 0.9, 3.4),
    new THREE.MeshBasicMaterial({ map: floorGlowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })
  );
  floorGlow.rotation.x = -Math.PI / 2;
  floorGlow.position.set(cx, 0.003, ROOM.z0 + 1.7);
  floorGlow.renderOrder = 1;
  scene.add(floorGlow);

  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(W, D), ceilMat);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(cx, ROOM.h, cz);
  scene.add(ceiling);

  /* Четыре стены — одна геометрия, один draw call. */
  const wallGeos = [];
  const wall = (w, pos, ry) => {
    const g = new THREE.PlaneGeometry(w, ROOM.h);
    g.rotateY(ry);
    g.translate(pos.x, pos.y, pos.z);
    wallGeos.push(g);
  };
  wall(W, new THREE.Vector3(cx, ROOM.h / 2, ROOM.z0), 0);
  wall(D, new THREE.Vector3(ROOM.x0, ROOM.h / 2, cz), Math.PI / 2);
  wall(D, new THREE.Vector3(ROOM.x1, ROOM.h / 2, cz), -Math.PI / 2);
  wall(W, new THREE.Vector3(cx, ROOM.h / 2, ROOM.z1), Math.PI);
  const walls = new THREE.Mesh(mergeGeometries(wallGeos), wallMat);
  walls.receiveShadow = shadows;
  scene.add(walls);

  /* Плинтус по периметру: чёткая линия «стена — пол», пол читается как пол. */
  const skirt = [];
  const skirtH = 0.09;
  const addSkirt = (sx, sz, x, z) => {
    const g = new THREE.BoxGeometry(sx, skirtH, sz);
    g.translate(x, skirtH / 2, z);
    skirt.push(g);
  };
  addSkirt(W, 0.02, cx, ROOM.z0 + 0.01);
  addSkirt(W, 0.02, cx, ROOM.z1 - 0.01);
  addSkirt(0.02, D, ROOM.x0 + 0.01, cz);
  addSkirt(0.02, D, ROOM.x1 - 0.01, cz);
  scene.add(new THREE.Mesh(mergeGeometries(skirt), blackMetal));

  /* LED-лента по периметру потолка, ровно в стыке «стена — потолок».
     Лента и её свечение — плоскости на самой стене, повёрнутые внутрь комнаты (как и стена, односторонние):
     когда стена гаснет у камеры, вместе с ней гаснет и лента. Свечение — аддитивный градиент без источников света. */
  const ribbonH = 0.035;
  const ribbonY = ROOM.h - 0.07; /* ниже слоя потолочных панелей (0,057 м), чтобы не прятаться за рельефом */
  const GLOW_H = 1.0;
  const wallDefs = [
    { w: W, pos: new THREE.Vector3(cx, 0, ROOM.z0), ry: 0, n: new THREE.Vector3(0, 0, 1), back: true },
    { w: D, pos: new THREE.Vector3(ROOM.x0, 0, cz), ry: Math.PI / 2, n: new THREE.Vector3(1, 0, 0) },
    { w: D, pos: new THREE.Vector3(ROOM.x1, 0, cz), ry: -Math.PI / 2, n: new THREE.Vector3(-1, 0, 0) },
    { w: W, pos: new THREE.Vector3(cx, 0, ROOM.z1), ry: Math.PI, n: new THREE.Vector3(0, 0, -1) }
  ];
  const plane = (w, h, def, y, off) => {
    const g = new THREE.PlaneGeometry(w, h);
    g.rotateY(def.ry);
    g.translate(def.pos.x + def.n.x * off, y, def.pos.z + def.n.z * off);
    return g;
  };
  const ledMat = new THREE.MeshBasicMaterial({ color: "#f0cf9f", toneMapped: false });
  const glowWallMat = new THREE.MeshBasicMaterial({
    map: ledGlowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false
  });
  /* У панельной стены ленту и свечение выносим вперёд панелей (рельеф 0,057 м); в режиме потолка возвращаем к стене. */
  const BACK_OFF = 0.07;
  const ribbonBack = new THREE.Mesh(plane(W, ribbonH, wallDefs[0], ribbonY, 0), ledMat);
  const glowBack = new THREE.Mesh(plane(W, GLOW_H, wallDefs[0], ROOM.h - GLOW_H / 2 - 0.04, 0), glowWallMat);
  glowBack.renderOrder = 2;
  const ribbonSides = new THREE.Mesh(mergeGeometries(wallDefs.slice(1).map((d) => plane(d.w, ribbonH, d, ribbonY, 0.006))), ledMat);
  const glowSides = new THREE.Mesh(mergeGeometries(wallDefs.slice(1).map((d) => plane(d.w, GLOW_H, d, ROOM.h - GLOW_H / 2 - 0.04, 0.01))), glowWallMat);
  glowSides.renderOrder = 2;
  /* Свечение на потолочных панелях: плоскость под рельефом, градиент только у кромки. */
  const glowCeil = new THREE.Mesh(
    new THREE.PlaneGeometry(W, D),
    new THREE.MeshBasicMaterial({ map: ledGlowCeilTexture(W, D), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })
  );
  glowCeil.rotation.x = Math.PI / 2;
  glowCeil.position.set(cx, ROOM.h - 0.066, cz);
  glowCeil.renderOrder = 2;
  const setBack = (ceilingMix) => {
    const front = ceilingMix < 0.5;
    ribbonBack.position.z = front ? BACK_OFF : 0.006;
    glowBack.position.z = front ? BACK_OFF + 0.012 : 0.01;
  };
  setBack(0);
  scene.add(ribbonBack, glowBack, ribbonSides, glowSides, glowCeil);
  /* Длинный стол на 10 мест: столешница из тёмного ореха, опоры из чёрного металла. */
  const TABLE = { w: 3.4, d: 1.15, x: 0, z: 0.15 };
  const table = new THREE.Group();
  const topGeo = new THREE.ExtrudeGeometry(roundedRect(TABLE.w, TABLE.d, 0.12), { depth: 0.035, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2, curveSegments: 8 });
  topGeo.rotateX(-Math.PI / 2);
  topGeo.translate(0, 0.73, 0);
  fixUv(topGeo, TABLE.w, TABLE.d);
  const top = new THREE.Mesh(topGeo, walnut);
  top.castShadow = shadows;
  top.receiveShadow = shadows;
  table.add(top);
  const metalParts = [];
  [-1.05, 1.05].forEach((x) => {
    const g = new THREE.BoxGeometry(0.08, 0.72, 0.7);
    g.translate(x, 0.36, 0);
    metalParts.push(g);
  });
  const beamGeo = new THREE.BoxGeometry(2.1, 0.08, 0.06);
  beamGeo.translate(0, 0.6, 0);
  metalParts.push(beamGeo);
  const metal = new THREE.Mesh(mergeGeometries(metalParts), blackMetal);
  metal.castShadow = shadows;
  table.add(metal);
  table.position.set(TABLE.x, 0, TABLE.z);
  /* Стол вытянут к панельной стене (как на референсе): по бокам виден пол. */
  table.rotation.y = Math.PI / 2;
  scene.add(table);
  const contacts = [contactGeo(TABLE.d + 0.8, TABLE.w + 0.8, TABLE.x, TABLE.z, 0.002)];

  /* Кожаные кресла с хромом: одна геометрия, инстансы. */
  const chair = chairGeometry();
  const seats = [];
  [-1.2, -0.4, 0.4, 1.2].forEach((dz, i) => {
    const j = i % 2 ? 1 : -1;
    seats.push([TABLE.x - 0.78 - 0.02 * j, TABLE.z + dz + 0.03 * j, Math.PI / 2 + 0.06 * j]);
    seats.push([TABLE.x + 0.8 + 0.02 * j, TABLE.z + dz - 0.03 * j, -Math.PI / 2 - 0.07 * j]);
  });
  const leatherChairs = new THREE.InstancedMesh(chair.fabric, leather, seats.length);
  const chromeChairs = new THREE.InstancedMesh(chair.metal, chrome, seats.length);
  const o = new THREE.Object3D();
  seats.forEach(([x, z, ry], i) => {
    o.position.set(x, 0, z);
    o.rotation.set(0, ry, 0);
    o.updateMatrix();
    leatherChairs.setMatrixAt(i, o.matrix);
    chromeChairs.setMatrixAt(i, o.matrix);
    contacts.push(contactGeo(0.9, 0.9, x, z, 0.003));
  });
  scene.add(contactMesh(contacts));
  [leatherChairs, chromeChairs].forEach((m) => {
    m.castShadow = shadows;
    scene.add(m);
  });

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
  /* свет над столом: один широкий спот (с тенью на десктопе) */
  const sp = new THREE.SpotLight("#f0e0c8", 20, 5, 0.95, 0.95, 1.3);
  sp.position.set(TABLE.x, ROOM.h - 0.1, TABLE.z);
  sp.target.position.set(TABLE.x, 0, TABLE.z);
  if (shadows) {
    sp.castShadow = true;
    sp.shadow.mapSize.set(512, 512);
    sp.shadow.radius = 6;
    sp.shadow.bias = -0.0005;
    sp.shadow.normalBias = 0.03;
    sp.shadow.camera.near = 0.5;
    sp.shadow.camera.far = 4;
  }
  scene.add(sp, sp.target);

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
      spot.shadow.mapSize.set(768, 768);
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

  /* Входная дверь на стене напротив панелей (z = ROOM.z1). Отдельный объект в коде, GLB не трогаем.
     Тёмное дерево как у стола, короб и наличник из чёрного металла, ручка-рычаг из хрома. */
  {
    const door = new THREE.Group();
    door.name = "entrance-door";
    const leafW = 0.9;
    const leafH = 2.1;
    const jamb = 0.06;
    const casing = 0.045;
    const depth = 0.05;
    const zFace = ROOM.z1 - 0.012;
    const doorLeaf = walnut.clone();
    doorLeaf.color.set("#a88b6a");
    doorLeaf.roughness = 0.5;
    doorLeaf.envMapIntensity = 0.8;
    const caseMat = new THREE.MeshStandardMaterial({ color: "#a98d63", roughness: 0.4, metalness: 0.75, envMapIntensity: 1.1 });
    const grooveMat = new THREE.MeshStandardMaterial({ color: "#1a1410", roughness: 0.7 });

    const box = (w, h, d, x, y, z, mat) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = shadows;
      m.receiveShadow = shadows;
      door.add(m);
      return m;
    };

    /* Короб: две стойки и перемычка, чуть выступают в комнату. */
    const outerW = leafW + jamb * 2;
    const outerH = leafH + jamb;
    box(jamb, outerH, depth, -(leafW / 2 + jamb / 2), outerH / 2, zFace - depth / 2, blackMetal);
    box(jamb, outerH, depth, leafW / 2 + jamb / 2, outerH / 2, zFace - depth / 2, blackMetal);
    box(outerW, jamb, depth, 0, leafH + jamb / 2, zFace - depth / 2, blackMetal);

    /* Наличник: плоская рамка чуть шире короба, вплотную к стене. */
    const caseD = 0.018;
    const caseZ = ROOM.z1 - caseD / 2 - 0.001;
    const caseOuterW = outerW + casing * 2;
    box(casing, outerH + casing, caseD, -(outerW / 2 + casing / 2), (outerH + casing) / 2, caseZ, caseMat);
    box(casing, outerH + casing, caseD, outerW / 2 + casing / 2, (outerH + casing) / 2, caseZ, caseMat);
    box(caseOuterW, casing, caseD, 0, outerH + casing / 2, caseZ, caseMat);

    /* Тёплая LED-линия над дверью и мягкий свет на полотно, чтобы дверь читалась в тёмной комнате. */
    const ledMat = new THREE.MeshBasicMaterial({ color: "#ffd9a8", toneMapped: false });
    box(caseOuterW, 0.012, 0.012, 0, outerH + casing + 0.05, ROOM.z1 - 0.008, ledMat);
    const doorSpot = new THREE.SpotLight("#ffcf9a", mobile ? 16 : 20, 4.2, 0.75, 0.9, 1.4);
    doorSpot.position.set(0, outerH + casing + 0.12, ROOM.z1 - 0.32);
    doorSpot.target.position.set(0, 1.05, ROOM.z1 - 0.02);
    door.add(doorSpot, doorSpot.target);

    /* Полотно чуть утоплено в короб. */
    const leafD = 0.038;
    const leafZ = zFace - 0.01 - leafD / 2;
    box(leafW - 0.008, leafH - 0.006, leafD, 0, (leafH - 0.006) / 2, leafZ, doorLeaf);

    /* Две филёнки: тонкая рамка из того же дерева, чуть светлее за счёт выступа. */
    const inset = 0.07;
    const groove = 0.012;
    const addPanel = (y0, y1) => {
      const pw = leafW - inset * 2;
      const ph = y1 - y0;
      const cy = (y0 + y1) / 2;
      const gd = 0.006;
      const gz = leafZ - leafD / 2 - gd / 2;
      box(pw, groove, gd, 0, y1 - groove / 2, gz, grooveMat);
      box(pw, groove, gd, 0, y0 + groove / 2, gz, grooveMat);
      box(groove, ph, gd, -pw / 2 + groove / 2, cy, gz, grooveMat);
      box(groove, ph, gd, pw / 2 - groove / 2, cy, gz, grooveMat);
    };
    addPanel(0.16, 0.98);
    addPanel(1.12, leafH - 0.16);

    /* Ручка-рычаг справа, на высоте ~1,05 м, со стороны комнаты. */
    const hx = leafW / 2 - 0.09;
    const hy = 1.05;
    const hz = leafZ - leafD / 2;
    const rose = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.012, 20), chrome);
    rose.rotation.x = Math.PI / 2;
    rose.position.set(hx, hy, hz - 0.006);
    door.add(rose);
    const lever = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.016, 0.016), chrome);
    lever.position.set(hx - 0.045, hy, hz - 0.028);
    door.add(lever);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.02, 12), chrome);
    neck.rotation.x = Math.PI / 2;
    neck.position.set(hx, hy, hz - 0.016);
    door.add(neck);

    scene.add(door);
  }

  /* Общий тёплый рассеянный свет — тёмно, но читаемо. */
  scene.add(new THREE.HemisphereLight("#e8e4de", "#2a2826", 0.62));

  /* Для потолка: низкий скользящий тёплый свет вдоль плоскости, чтобы читался рельеф. */
  /* Два зеркальных скользящих света справа и слева: рельеф потолка выглядит одинаково с любой стороны. */
  const grazeR = new THREE.DirectionalLight("#fff0e0", 0);
  grazeR.position.set(2.6, 1.7, -2.0);
  grazeR.target.position.set(-1.0, ROOM.h, 0.6);
  const grazeL = new THREE.DirectionalLight("#fff0e0", 0);
  grazeL.position.set(-2.6, 1.7, -2.0);
  grazeL.target.position.set(1.0, ROOM.h, 0.6);
  scene.add(grazeR, grazeR.target, grazeL, grazeL.target);

  return {
    mix(v) {
      /* 0 — стена, 1 — потолок */
      spots.forEach((s) => { s.intensity = (mobile ? 22 : 26) * (1 - 0.4 * v); });
      grazeR.intensity = 1.7 * v;
      grazeL.intensity = 1.7 * v;
    }
  };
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

export function ensureNonIndexedCompat(g) {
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

export function roundedRect(w, h, r) {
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

export function fixUv(geo, w, d) {
  const p = geo.attributes.position;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    uv[i * 2] = (p.getX(i) + w / 2) / w;
    uv[i * 2 + 1] = (p.getZ(i) + d / 2) / d;
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}

/* ---------------- Процедурные текстуры (без загрузки файлов) ---------------- */

export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function noiseTexture(size, base, amp, seed) {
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

export function woodTexture(size) {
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

let contactTex = null;
export function contactTexture() {
  if (contactTex) return contactTex;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  g.addColorStop(0, "rgba(20,18,16,0.62)");
  g.addColorStop(0.55, "rgba(20,18,16,0.28)");
  g.addColorStop(1, "rgba(20,18,16,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  contactTex = new THREE.CanvasTexture(c);
  return contactTex;
}
export function contactGeo(w, d, x, z, y) {
  const g = new THREE.PlaneGeometry(w, d);
  g.rotateX(-Math.PI / 2);
  g.translate(x, y, z);
  return g;
}
export function contactMesh(geos) {
  const m = new THREE.Mesh(
    mergeGeometries(geos),
    new THREE.MeshBasicMaterial({ map: contactTexture(), transparent: true, depthWrite: false, toneMapped: false })
  );
  m.renderOrder = 1;
  return m;
}
function ledGlowTexture() {
  /* Вертикальный градиент: тёплый у стыка (верх), затухает вниз. v=1 — верх плоскости. */
  const c = document.createElement("canvas");
  c.width = 4;
  c.height = 128;
  const ctx = c.getContext("2d");
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, "rgba(255,206,150,0.42)");
  g.addColorStop(0.18, "rgba(255,200,145,0.2)");
  g.addColorStop(0.55, "rgba(255,196,140,0.05)");
  g.addColorStop(1, "rgba(255,190,135,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 4, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
function ledGlowCeilTexture(W, D) {
  /* Рамка-градиент по периметру потолка: свет ленты ложится на потолочные панели у стыка со стенами. */
  const pxPerM = 64;
  const cw = Math.round(W * pxPerM);
  const ch = Math.round(D * pxPerM);
  const c = document.createElement("canvas");
  c.width = cw;
  c.height = ch;
  const ctx = c.getContext("2d");
  ctx.globalCompositeOperation = "lighter";
  const fall = 0.75 * pxPerM;
  const edge = (x0, y0, x1, y1, rx, ry, rw, rh) => {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, "rgba(255,206,150,0.34)");
    g.addColorStop(0.3, "rgba(255,200,145,0.12)");
    g.addColorStop(1, "rgba(255,190,135,0)");
    ctx.fillStyle = g;
    ctx.fillRect(rx, ry, rw, rh);
  };
  edge(0, 0, fall, 0, 0, 0, fall, ch);
  edge(cw, 0, cw - fall, 0, cw - fall, 0, fall, ch);
  edge(0, 0, 0, fall, 0, 0, cw, fall);
  edge(0, ch, 0, ch - fall, 0, ch - fall, cw, fall);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
function floorGlowTexture() {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(64, 0, 2, 64, 0, 64);
  g.addColorStop(0, "rgba(255,214,176,0.26)");
  g.addColorStop(0.5, "rgba(255,204,160,0.09)");
  g.addColorStop(1, "rgba(255,200,150,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
function webglOk() {
  try {
    const probe = document.createElement("canvas");
    return !!(probe.getContext("webgl2") || probe.getContext("webgl"));
  } catch (error) {
    return false;
  }
}

/* У модели по периметру плоская кромка ~12 мм: на стыке двух панелей она читалась светлой линией шириной ~2,4 см.
   Срезаем кромку и растягиваем рельеф до границы 600×800 мм, чтобы соседние панели смыкались рельеф в рельеф. */
function trimRim(geo) {
  const RIM = 0.0119;
  const hx = PANEL_W / 2;
  const hy = PANEL_H / 2;
  const pos = geo.attributes.position;
  const edge = (i) => Math.min(hx - Math.abs(pos.getX(i)), hy - Math.abs(pos.getY(i)));
  const src = geo.index ? geo.index.array : Array.from({ length: pos.count }, (_, i) => i);
  const keep = [];
  for (let i = 0; i < src.length; i += 3) {
    if (edge(src[i]) > RIM && edge(src[i + 1]) > RIM && edge(src[i + 2]) > RIM) keep.push(src[i], src[i + 1], src[i + 2]);
  }
  /* Новая граница рельефа — там, где кончается кромка. */
  let minEdge = Infinity;
  for (let i = 0; i < keep.length; i++) minEdge = Math.min(minEdge, edge(keep[i]));
  const innerX = hx - minEdge;
  const innerY = hy - minEdge;
  const sx = hx / innerX;
  const sy = hy / innerY;
  for (let i = 0; i < pos.count; i++) {
    pos.setX(i, pos.getX(i) * sx);
    pos.setY(i, pos.getY(i) * sy);
  }
  pos.needsUpdate = true;
  geo.setIndex(keep);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}
export function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function easeInCubic(t) {
  return t * t * t;
}
