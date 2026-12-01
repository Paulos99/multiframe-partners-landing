/* TEST: тестовый 3D-блок. Не часть презентации.
   Панель — сжатый panel.glb (Draco, полная геометрия). Тайлы только на части стены или потолка. */

import * as THREE from "three";
import { OrbitControls } from "../assets/vendor/three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "../assets/vendor/three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "../assets/vendor/three/addons/loaders/DRACOLoader.js";
import { RoomEnvironment } from "../assets/vendor/three/addons/environments/RoomEnvironment.js";

const COLS = 3;
const ROWS = 2;
const COUNT = COLS * ROWS;
const GAP = 0.014;
const PANEL_W = 0.6;
const PANEL_H = 0.8;

const WALL = {
  x: 0,
  y: 1.32,
  z: -2.185,
  rx: 0,
  ry: 0,
  rz: 0,
  slide: new THREE.Vector3(0, -0.04, 0.46)
};

const CEILING = {
  x: 0,
  y: 2.755,
  z: -0.45,
  rx: Math.PI / 2,
  ry: 0,
  rz: 0,
  slide: new THREE.Vector3(0, -0.36, 0)
};

export function mountViewer(host) {
  const canvas = host.querySelector("canvas");
  const hint = host.querySelector(".viewer-hint");
  if (!canvas || !webglOk()) return Promise.resolve();

  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const mobile = window.matchMedia("(max-width: 800px)").matches || (navigator.hardwareConcurrency || 8) <= 4;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !mobile,
    alpha: false,
    powerPreference: "high-performance",
    failIfMajorPerformanceCaveat: false
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.25 : 2));
  if (!mobile) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#f3f1ee");
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.62;

  const views = {
    wall: {
      pos: new THREE.Vector3(1.35, 1.34, 2.2),
      target: new THREE.Vector3(0.05, 1.28, -1.2)
    },
    ceiling: {
      pos: new THREE.Vector3(0.2, 1.02, 2.45),
      target: new THREE.Vector3(0, 2.05, -0.35)
    }
  };

  const camera = new THREE.PerspectiveCamera(38, 1, 0.08, 30);
  camera.position.copy(views.wall.pos);

  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(views.wall.target);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.minDistance = 1.7;
  controls.maxDistance = 4.4;
  controls.minPolarAngle = 0.95;
  controls.maxPolarAngle = 1.42;
  controls.minAzimuthAngle = -0.85;
  controls.maxAzimuthAngle = 0.7;
  controls.rotateSpeed = 0.72;
  controls.zoomSpeed = 0.65;
  controls.autoRotate = !reduce;
  controls.autoRotateSpeed = 0.38;
  controls.touches.ONE = undefined;
  controls.touches.TWO = THREE.TOUCH.DOLLY_ROTATE;
  canvas.style.touchAction = "pan-y";

  let userMoved = false;
  let armed = false;
  let armTimer = 0;
  let pointerDown = null;

  function setArmed(next) {
    armed = next;
    controls.touches.ONE = next ? THREE.TOUCH.ROTATE : undefined;
    canvas.style.touchAction = next ? "none" : "pan-y";
    host.classList.toggle("is-armed", next);
    if (hint) {
      hint.textContent = next
        ? "Ведите пальцем, чтобы повернуть"
        : "Нажмите на сцену, чтобы повернуть. На телефоне можно двумя пальцами";
    }
    window.clearTimeout(armTimer);
    if (next) armTimer = window.setTimeout(() => setArmed(false), 6000);
  }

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

  controls.addEventListener("start", () => {
    userMoved = true;
    controls.autoRotate = false;
    window.clearTimeout(idleTimer);
    kick();
  });
  let idleTimer = 0;
  controls.addEventListener("end", () => {
    window.clearTimeout(idleTimer);
    if (reduce) return;
    idleTimer = window.setTimeout(() => {
      controls.autoRotate = true;
      kick();
    }, 4200);
  });

  buildRoom(scene, mobile);

  const material = new THREE.MeshStandardMaterial({
    color: "#34383c",
    roughness: 0.58,
    metalness: 0.05,
    envMapIntensity: 0.7
  });

  const modelUrl = new URL("../assets/models/panel.glb", import.meta.url).href;
  const draco = new DRACOLoader();
  draco.setDecoderPath({
    js: new URL("../assets/vendor/three/draco/gltf/draco_wasm_wrapper.js", import.meta.url).href,
    wasm: new URL("../assets/vendor/three/draco/gltf/draco_decoder.wasm", import.meta.url).href
  });
  draco.setWorkerLimit(mobile ? 1 : 2);
  const loader = new GLTFLoader();
  loader.setDRACOLoader(draco);

  let meshes = [];
  let mode = "wall";
  let reveal = reduce ? 1 : 0;
  let revealTarget = 1;
  let running = false;
  let onScreen = true;
  const dummy = new THREE.Object3D();
  let lastTick = performance.now();

  function layout(amount) {
    const spec = mode === "ceiling" ? CEILING : WALL;
    for (let i = 0; i < COUNT; i++) {
      const col = i % COLS;
      const row = Math.floor(i / COLS);
      const delay = i * 0.07;
      const local = smooth(clamp((amount - delay) / 0.42, 0, 1));
      const alongX = (col - (COLS - 1) / 2) * (PANEL_W + GAP);
      const alongY = (row - (ROWS - 1) / 2) * (PANEL_H + GAP);
      let x;
      let y;
      let z;
      if (mode === "ceiling") {
        x = spec.x + alongX;
        y = spec.y;
        z = spec.z + alongY;
      } else {
        x = spec.x + alongX;
        y = spec.y + alongY;
        z = spec.z;
      }
      dummy.position.set(
        x + spec.slide.x * (1 - local),
        y + spec.slide.y * (1 - local),
        z + spec.slide.z * (1 - local)
      );
      dummy.rotation.set(spec.rx, spec.ry, spec.rz);
      const s = 0.94 + 0.06 * local;
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      for (const mesh of meshes) mesh.setMatrixAt(i, dummy.matrix);
    }
    for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true;
    host.dataset.sceneSettled = Math.abs(reveal - revealTarget) < 0.001 && revealTarget === 1 ? "1" : "0";
  }

  function resize() {
    const rect = host.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }

  function frame() {
    if (!running) return;
    const now = performance.now();
    const dt = Math.min((now - lastTick) / 1000, 0.05);
    lastTick = now;
    let busy = false;
    if (Math.abs(reveal - revealTarget) > 0.001) {
      const speed = reduce ? 1 : dt / 0.9;
      reveal = moveToward(reveal, revealTarget, speed);
      layout(reveal);
      busy = true;
    }
    if (!userMoved) {
      const view = views[mode];
      if (camera.position.distanceTo(view.pos) > 0.004 || controls.target.distanceTo(view.target) > 0.004) {
        camera.position.lerp(view.pos, 0.14);
        controls.target.lerp(view.target, 0.14);
        busy = true;
      }
    }
    const moved = controls.update();
    if (busy || moved) renderer.render(scene, camera);
    if (busy || moved || controls.autoRotate) requestAnimationFrame(frame);
    else running = false;
  }

  function kick() {
    if (!onScreen || running) {
      if (onScreen && !running) {
        running = true;
        lastTick = performance.now();
        requestAnimationFrame(frame);
      }
      return;
    }
    running = true;
    lastTick = performance.now();
    requestAnimationFrame(frame);
  }

  function stop() {
    running = false;
  }

  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(host);

  const io = new IntersectionObserver((entries) => {
    onScreen = entries.some((entry) => entry.isIntersecting);
    if (onScreen) kick();
    else stop();
  }, { threshold: 0.02 });
  io.observe(host);

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
    else if (onScreen) kick();
  });

  const scope = host.closest(".scene-test") || host;
  scope.querySelectorAll("[data-mode]").forEach((button) => {
    button.addEventListener("click", () => {
      const next = button.getAttribute("data-mode");
      if (next === mode && revealTarget === 1) return;
      scope.querySelectorAll("[data-mode]").forEach((el) => {
        el.setAttribute("aria-pressed", el === button ? "true" : "false");
      });
      if (reduce) {
        mode = next;
        reveal = 1;
        revealTarget = 1;
        layout(1);
        renderer.render(scene, camera);
        host.dataset.sceneMode = mode;
        host.dataset.sceneSettled = "1";
        return;
      }
      revealTarget = 0;
      const wait = () => {
        if (reveal > 0.02) {
          requestAnimationFrame(wait);
          return;
        }
        mode = next;
        host.dataset.sceneMode = mode;
        revealTarget = 1;
        kick();
      };
      kick();
      wait();
    });
  });

  return loader.loadAsync(modelUrl).then((gltf) => {
    const geometries = collectGeometries(gltf.scene);
    meshes = geometries.map((geo) => {
      const mesh = new THREE.InstancedMesh(geo, material, COUNT);
      mesh.frustumCulled = false;
      mesh.castShadow = false;
      mesh.receiveShadow = !mobile;
      scene.add(mesh);
      return mesh;
    });
    draco.dispose();
    layout(reveal);
    host.classList.add("is-ready");
    host.dataset.sceneReady = "1";
    host.dataset.sceneMode = mode;
    renderer.render(scene, camera);
    kick();
    host.__scene = { renderer, scene, camera };
  }).catch((error) => {
    console.log("viewer", error);
    host.dataset.sceneError = "1";
  });
}

function collectGeometries(root) {
  root.updateMatrixWorld(true);
  const geos = [];
  const box = new THREE.Box3();
  root.traverse((obj) => {
    if (!obj.isMesh) return;
    const geo = obj.geometry.clone();
    geo.applyMatrix4(obj.matrixWorld);
    geo.scale(0.001, 0.001, 0.001);
    geo.computeBoundingBox();
    box.union(geo.boundingBox);
    geos.push(geo);
  });
  const center = box.getCenter(new THREE.Vector3());
  for (const geo of geos) {
    geo.translate(-center.x, -center.y, -center.z);
    geo.computeVertexNormals();
  }
  return geos;
}

function buildRoom(scene, mobile) {
  const wallMat = new THREE.MeshStandardMaterial({ color: "#f6f4f1", roughness: 0.92, metalness: 0 });
  const floorMat = new THREE.MeshStandardMaterial({ color: "#e7e1d8", roughness: 0.95, metalness: 0 });
  const ceilMat = new THREE.MeshStandardMaterial({ color: "#fbfaf8", roughness: 0.9, metalness: 0 });
  const wood = new THREE.MeshStandardMaterial({ color: "#c4a574", roughness: 0.55, metalness: 0.02 });
  const dark = new THREE.MeshStandardMaterial({ color: "#2a2c2e", roughness: 0.48, metalness: 0.04 });
  const metal = new THREE.MeshStandardMaterial({ color: "#8d8680", roughness: 0.4, metalness: 0.35 });

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 5.4), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, -0.2);
  floor.receiveShadow = !mobile;
  scene.add(floor);

  const back = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 2.8), wallMat);
  back.position.set(0, 1.4, -2.22);
  back.receiveShadow = !mobile;
  scene.add(back);

  const left = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 2.8), wallMat);
  left.position.set(-2.7, 1.4, 0);
  left.rotation.y = Math.PI / 2;
  left.receiveShadow = !mobile;
  scene.add(left);

  const right = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 2.8), wallMat);
  right.position.set(2.7, 1.4, 0);
  right.rotation.y = -Math.PI / 2;
  scene.add(right);

  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 4.6), ceilMat);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(0, 2.8, 0);
  scene.add(ceiling);

  const windowPane = new THREE.Mesh(
    new THREE.PlaneGeometry(1.15, 1.45),
    new THREE.MeshStandardMaterial({ color: "#f4efe6", emissive: "#f0e2cc", emissiveIntensity: 0.55, roughness: 0.4 })
  );
  windowPane.position.set(2.68, 1.55, -0.35);
  windowPane.rotation.y = -Math.PI / 2;
  scene.add(windowPane);

  const table = new THREE.Group();
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.045, 0.82), wood);
  top.position.y = 0.74;
  top.castShadow = !mobile;
  top.receiveShadow = !mobile;
  table.add(top);
  const legGeo = new THREE.BoxGeometry(0.05, 0.72, 0.05);
  [[-0.78, 0.34], [0.78, 0.34], [-0.78, -0.34], [0.78, -0.34]].forEach(([x, z]) => {
    const leg = new THREE.Mesh(legGeo, metal);
    leg.position.set(x, 0.36, z);
    leg.castShadow = !mobile;
    table.add(leg);
  });
  table.position.set(0, 0, 0.15);
  scene.add(table);

  const contact = contactShadow();
  contact.position.set(0, 0.008, 0.15);
  scene.add(contact);

  const seats = [
    [-0.48, 0.72, Math.PI],
    [0.48, 0.72, Math.PI],
    [-0.48, -0.42, 0],
    [0.48, -0.42, 0]
  ];
  seats.forEach(([x, z, ry]) => {
    const chair = makeChair(dark, metal, mobile);
    chair.position.set(x, 0, z + 0.15);
    chair.rotation.y = ry;
    scene.add(chair);
  });

  const cord = new THREE.Mesh(
    new THREE.CylinderGeometry(0.006, 0.006, 0.85, 6),
    metal
  );
  cord.position.set(0.15, 2.5, 0.05);
  cord.scale.y = 0.55;
  scene.add(cord);
  const shade = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.12, 0.07, 16, 1, true),
    new THREE.MeshStandardMaterial({ color: "#1c1c1c", roughness: 0.6, metalness: 0.1, side: THREE.DoubleSide })
  );
  shade.position.set(0.15, 2.22, 0.05);
  scene.add(shade);

  scene.add(new THREE.HemisphereLight("#fff6ee", "#d9d2c8", 0.42));

  const pendant = new THREE.PointLight("#ffd2a8", 4, 4.5, 2);
  pendant.position.set(0.15, 2.12, 0.05);
  scene.add(pendant);

  addSpot(scene, mobile, new THREE.Vector3(-0.55, 2.68, -0.85), new THREE.Vector3(0, 1.3, -2.1));
  addSpot(scene, mobile, new THREE.Vector3(0.7, 2.66, -0.7), new THREE.Vector3(0.2, 1.15, -2.1));

  const day = new THREE.DirectionalLight("#fff4e8", 0.55);
  day.position.set(3.2, 2.4, 0.4);
  scene.add(day);
}

function addSpot(scene, mobile, position, targetPos) {
  const spot = new THREE.SpotLight("#ffc99a", mobile ? 16 : 26, 7.5, 0.48, 0.72, 1.4);
  spot.position.copy(position);
  spot.target.position.copy(targetPos);
  if (!mobile) {
    spot.castShadow = true;
    spot.shadow.mapSize.set(1024, 1024);
    spot.shadow.bias = -0.00025;
    spot.shadow.normalBias = 0.04;
    spot.shadow.radius = 2;
    spot.shadow.camera.near = 0.4;
    spot.shadow.camera.far = 6;
  }
  const housing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.035, 0.08, 8),
    new THREE.MeshStandardMaterial({ color: "#222", roughness: 0.5, metalness: 0.4 })
  );
  housing.position.copy(position);
  scene.add(spot, spot.target, housing);
}

function makeChair(dark, metal, mobile) {
  const g = new THREE.Group();
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.05, 0.46), dark);
  seat.position.y = 0.46;
  seat.castShadow = !mobile;
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.36, 0.028), dark);
  back.position.set(0, 0.68, -0.21);
  back.castShadow = !mobile;
  g.add(seat, back);
  const leg = new THREE.CylinderGeometry(0.016, 0.016, 0.46, 6);
  [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]].forEach(([x, z]) => {
    const mesh = new THREE.Mesh(leg, metal);
    mesh.position.set(x, 0.23, z);
    g.add(mesh);
  });
  return g;
}

function contactShadow() {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d");
  const grd = ctx.createRadialGradient(64, 64, 10, 64, 64, 62);
  grd.addColorStop(0, "rgba(40,36,32,0.28)");
  grd.addColorStop(1, "rgba(40,36,32,0)");
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2.3, 1.5),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
  );
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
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

function smooth(t) {
  return t * t * (3 - 2 * t);
}

function moveToward(value, target, maxDelta) {
  if (value < target) return Math.min(value + maxDelta, target);
  return Math.max(value - maxDelta, target);
}
