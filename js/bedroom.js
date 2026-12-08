/* TEST: спальня для 3D-просмотра. Грузится только при первом выборе «Спальня».
   Обычная спальня: двуспальная кровать, две тумбочки с лампами, окно со шторами, ковёр.
   Всё процедурно, размеры в метрах. Комната x −2,1…2,1, z −2,0…2,8; плита перекрытия 2,7 м, натяжное полотно 2,6 м.
   Панели StP MultiFRAME: (а) на перекрытии над натяжным полотном; (б) внутри каркасной стены за изголовьем —
   металлический каркас с шагом 600 мм, панели в ячейках, сверху гипсокартон.
   Режим «Без отделки»: гипсокартон и полотно становятся прозрачными, панели заново выкладываются по одной. */

import * as THREE from "three";
import { mergeGeometries } from "../assets/vendor/three/addons/utils/BufferGeometryUtils.js";
import { ensureNonIndexedCompat, roundedRect, rng, contactGeo, contactMesh } from "./viewer.js";

const R = { x0: -2.1, x1: 2.1, z0: -2.0, z1: 2.8, slab: 2.7, film: 2.6 };
/* Каркасная стена: гипсокартон 12,5 мм на z0, стойки 50×75 мм, за ними — несущая стена. */
/* Стена за изголовьем по инструкции (каркасная система): несущая стена → панели 50 мм → стойки ПС 60×27 → ГКЛ 12,5 мм. */
const PANEL_T = 0.05;
const STUD_T = 0.027;
const DRY = 0.0125;
const BACK_Z = R.z0 - DRY - STUD_T - PANEL_T;
/* Панель StP MultiFRAME 750 × 550 × 50 мм. */
const PW = 0.75;
const PH = 0.55;
/* Окно на левой стене, ближе к камере: не закрывает стену за изголовьем и потолок. */
const WIN = { z0: 0.75, z1: 2.15, y0: 0.85, y1: 2.3, depth: 0.22 };
const BED = { w: 1.6, l: 2.0, top: 0.58 };
const STAND = { x: 1.205, z: R.z0 + 0.21, w: 0.45, d: 0.4, h: 0.52 };

export async function buildBedroom(kit) {
  const { mobile } = kit;
  const group = new THREE.Group();
  const tex = mobile ? 512 : 1024;

  const fabric = (seed, rep) => {
    const t = fabricTexture(mobile ? 128 : 256, seed);
    t.repeat.set(rep, rep);
    return t;
  };
  const mats = {
    floor: new THREE.MeshStandardMaterial({ color: "#ffffff", map: plankTexture(tex), roughness: 0.55, envMapIntensity: 0.5 }),
    paint: new THREE.MeshStandardMaterial({ color: "#e7e1d7", roughness: 0.92, envMapIntensity: 0.35 }),
    concrete: new THREE.MeshStandardMaterial({ color: "#8f8b85", map: fabric(5, 3), roughness: 0.95 }),
    metal: new THREE.MeshStandardMaterial({ color: "#bfc4c9", roughness: 0.42, metalness: 0.65, envMapIntensity: 0.9 }),
    white: new THREE.MeshStandardMaterial({ color: "#f2efe9", roughness: 0.5, envMapIntensity: 0.6 }),
    oak: new THREE.MeshStandardMaterial({ color: "#d9c3a5", map: plankTexture(mobile ? 256 : 512, true), roughness: 0.6, envMapIntensity: 0.5 }),
    upholstery: new THREE.MeshStandardMaterial({ color: "#7d766d", map: fabric(2, 6), roughness: 1, envMapIntensity: 0.4 }),
    sheet: new THREE.MeshStandardMaterial({ color: "#f4f2ee", map: fabric(3, 5), roughness: 0.95, envMapIntensity: 0.5 }),
    duvet: new THREE.MeshStandardMaterial({ color: "#ebe5da", map: fabric(4, 5), roughness: 0.97, envMapIntensity: 0.5 }),
    green: new THREE.MeshStandardMaterial({ color: "#41594f", map: fabric(6, 7), roughness: 1, envMapIntensity: 0.4 }),
    rug: new THREE.MeshStandardMaterial({ color: "#ffffff", map: rugTexture(mobile ? 256 : 512), roughness: 1, envMapIntensity: 0.3 }),
    black: new THREE.MeshStandardMaterial({ color: "#1c1c1b", roughness: 0.45, metalness: 0.5 }),
    ceramic: new THREE.MeshStandardMaterial({ color: "#d8d0c3", roughness: 0.35, envMapIntensity: 0.8 }),
    shade: new THREE.MeshStandardMaterial({ color: "#efe5d3", emissive: "#ffc98c", emissiveIntensity: 0.55, roughness: 0.9, side: THREE.DoubleSide }),
    curtain: new THREE.MeshStandardMaterial({ color: "#e6dfd2", map: fabric(8, 6), roughness: 1, side: THREE.DoubleSide, envMapIntensity: 0.4 }),
    sky: new THREE.MeshBasicMaterial({ map: skyTexture(), toneMapped: false })
  };

  const buckets = {};
  const put = (key, geo) => (buckets[key] = buckets[key] || []).push(ensureNonIndexedCompat(geo));
  const box = (key, w, h, d, x, y, z) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y, z);
    put(key, g);
  };
  const soft = (key, w, h, d, r, x, y, z, rx = 0) => {
    const g = softBox(w, h, d, r);
    if (rx) g.rotateX(rx);
    g.translate(x, y, z);
    put(key, g);
  };
  const contacts = [];

  /* --- Пол, стены, перекрытие --- */
  const W = R.x1 - R.x0;
  const D = R.z1 - BACK_Z;
  const floor = new THREE.PlaneGeometry(W, D);
  floor.rotateX(-Math.PI / 2);
  floor.translate(0, 0, (R.z1 + BACK_Z) / 2);
  mats.floor.map.repeat.set(W / 1.2, D / 1.08);
  put("floor", floor);

  const right = new THREE.PlaneGeometry(D, R.slab);
  right.rotateY(-Math.PI / 2);
  right.translate(R.x1, R.slab / 2, (R.z1 + BACK_Z) / 2);
  put("paint", right);
  const back = new THREE.PlaneGeometry(W, R.slab);
  back.rotateY(Math.PI);
  back.translate(0, R.slab / 2, R.z1);
  put("paint", back);
  /* Левая стена с оконным проёмом. Форма в координатах (−z, y): после поворота на +90° лицом в комнату (+x). */
  const ls = new THREE.Shape();
  ls.moveTo(-R.z1, 0);
  ls.lineTo(-BACK_Z, 0);
  ls.lineTo(-BACK_Z, R.slab);
  ls.lineTo(-R.z1, R.slab);
  ls.closePath();
  const hole = new THREE.Path();
  hole.moveTo(-WIN.z1, WIN.y0);
  hole.lineTo(-WIN.z0, WIN.y0);
  hole.lineTo(-WIN.z0, WIN.y1);
  hole.lineTo(-WIN.z1, WIN.y1);
  hole.closePath();
  ls.holes.push(hole);
  const left = new THREE.ShapeGeometry(ls);
  left.rotateY(Math.PI / 2);
  left.translate(R.x0, 0, 0);
  put("paint", left);
  /* Откосы. */
  const wd = WIN.depth;
  const revTop = new THREE.PlaneGeometry(wd, WIN.z1 - WIN.z0);
  revTop.rotateX(Math.PI / 2);
  revTop.translate(R.x0 - wd / 2, WIN.y1, (WIN.z0 + WIN.z1) / 2);
  put("paint", revTop);
  [[WIN.z0, 0], [WIN.z1, Math.PI]].forEach(([z, ry]) => {
    const g = new THREE.PlaneGeometry(wd, WIN.y1 - WIN.y0);
    g.rotateY(ry);
    g.translate(R.x0 - wd / 2, (WIN.y0 + WIN.y1) / 2, z);
    put("paint", g);
  });
  /* Рама, импост, подоконник, вечер за стеклом. */
  const fx = R.x0 - 0.12;
  const fw = WIN.z1 - WIN.z0;
  const fh = WIN.y1 - WIN.y0;
  const fz = (WIN.z0 + WIN.z1) / 2;
  const fy = (WIN.y0 + WIN.y1) / 2;
  const pr = 0.065;
  box("white", 0.07, pr, fw, fx, WIN.y1 - pr / 2, fz);
  box("white", 0.07, pr, fw, fx, WIN.y0 + pr / 2, fz);
  box("white", 0.07, fh - 2 * pr, pr, fx, fy, WIN.z0 + pr / 2);
  box("white", 0.07, fh - 2 * pr, pr, fx, fy, WIN.z1 - pr / 2);
  box("white", 0.07, fh - 2 * pr, 0.08, fx, fy, fz);
  box("white", 0.27, 0.025, fw + 0.12, R.x0 + 0.045, WIN.y0 - 0.0125, fz);
  const sky = new THREE.PlaneGeometry(fw, fh);
  sky.rotateY(Math.PI / 2);
  sky.translate(fx - 0.03, fy, fz);
  put("sky", sky);
  /* Шторы со складками по бокам окна. */
  [[WIN.z0 - 0.24, 0.46], [WIN.z1 + 0.24, 0.46]].forEach(([zc, cw], k) => {
    const g = new THREE.PlaneGeometry(cw, R.film - 0.04, 44, 8);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) / cw;
      const t = p.getY(i) / (R.film - 0.04) + 0.5;
      p.setZ(i, (Math.sin(u * Math.PI * 8 + k) * 0.032 + Math.sin(u * Math.PI * 19 + k * 2) * 0.006) * (0.75 + 0.25 * (1 - t)));
      p.setX(i, p.getX(i) * (0.94 + 0.06 * (1 - t)));
    }
    g.computeVertexNormals();
    g.rotateY(Math.PI / 2);
    g.translate(R.x0 + 0.09, (R.film - 0.04) / 2 + 0.015, zc);
    put("curtain", g);
  });
  box("black", 0.03, 0.03, Math.min(WIN.z1 - WIN.z0 + 1.1, R.z1 - WIN.z0 + 0.5), R.x0 + 0.1, R.film - 0.03, Math.min(fz, R.z1 - 0.8));

  /* Перекрытие и несущая стена за каркасом. */
  const slab = new THREE.PlaneGeometry(W, D);
  slab.rotateX(Math.PI / 2);
  slab.translate(0, R.slab, (R.z1 + BACK_Z) / 2);
  put("concrete", slab);
  const masonry = new THREE.PlaneGeometry(W, R.slab);
  masonry.translate(0, R.slab / 2, BACK_Z);
  put("concrete", masonry);


  /* --- Плинтус (кроме каркасной стены — у неё свой ниже) --- */
  box("white", 0.014, 0.07, D - 0.01, R.x1 - 0.007, 0.035, (R.z1 + R.z0) / 2);
  box("white", W, 0.07, 0.014, 0, 0.035, R.z1 - 0.007);
  box("white", 0.014, 0.07, D - 0.01, R.x0 + 0.007, 0.035, (R.z1 + R.z0) / 2);
  box("white", W - 0.03, 0.07, 0.014, 0, 0.035, R.z0 + 0.007);

  /* --- Ковёр --- */
  soft("rug", 2.7, 0.012, 2.1, 0.005, 0, 0.006, -0.2);

  /* --- Кровать --- */
  const bedZ = R.z0 + 0.095 + BED.l / 2;
  const legY = 0.08;
  soft("upholstery", BED.w + 0.16, 0.28, BED.l + 0.04, 0.03, 0, legY + 0.14, bedZ + 0.01);
  [-1, 1].forEach((sx) => [-1, 1].forEach((sz2) => {
    const g = new THREE.CylinderGeometry(0.022, 0.018, legY, 12);
    g.translate(sx * (BED.w / 2 - 0.05), legY / 2, bedZ + sz2 * (BED.l / 2 - 0.1));
    put("black", g);
  }));
  /* Изголовье: пять вертикальных мягких секций. */
  const hbW = 1.9;
  const seg = hbW / 5;
  for (let i = 0; i < 5; i++) {
    soft("upholstery", seg - 0.008, 1.02, 0.09, 0.04, -hbW / 2 + seg * (i + 0.5), 0.08 + 0.51, R.z0 + 0.047);
  }
  /* Матрас и простыня. */
  soft("sheet", BED.w, 0.22, BED.l, 0.045, 0, 0.36 + 0.11, bedZ);
  /* Одеяло: откинуто до середины, свисает по бокам и в ногах. */
  const duvL = 1.13;
  const duvZ = bedZ + BED.l / 2 + 0.025 - duvL / 2;
  const duv = drapeGeo(BED.w + 0.08, duvL, 0.24, 0.03, 0.06);
  duv.translate(0, BED.top + 0.03, duvZ);
  put("duvet", duv);
  soft("duvet", BED.w + 0.092, 0.24, 0.03, 0.012, 0, BED.top + 0.03 - 0.12, duvZ + duvL / 2 + 0.017);
  soft("duvet", BED.w + 0.1, 0.05, 0.3, 0.022, 0, BED.top + 0.055, duvZ - duvL / 2 + 0.13);
  /* Плед-дорожка в ногах. */
  const run = drapeGeo(BED.w + 0.14, 0.42, 0.25, 0.02, 0.06);
  run.translate(0, BED.top + 0.036 + 0.026, duvZ + duvL / 2 - 0.24);
  put("green", run);
  /* Подушки и две декоративные. */
  [-1, 1].forEach((sx) => {
    soft("sheet", 0.66, 0.15, 0.44, 0.07, sx * 0.38, BED.top + 0.21, R.z0 + 0.27, 1.0);
    soft("green", 0.42, 0.13, 0.36, 0.06, sx * 0.22, BED.top + 0.19, R.z0 + 0.53, 1.1);
  });
  contacts.push(contactGeo(BED.w + 0.6, BED.l + 0.5, 0, bedZ, 0.014));

  /* --- Тумбочки и лампы --- */
  const lampGlows = [];
  [-1, 1].forEach((sx) => {
    const x = sx * STAND.x;
    soft("oak", STAND.w, STAND.h - 0.12, STAND.d, 0.012, x, 0.12 + (STAND.h - 0.12) / 2, STAND.z);
    box("black", STAND.w - 0.03, 0.005, 0.004, x, 0.33, STAND.z + STAND.d / 2 + 0.0005);
    box("black", 0.14, 0.012, 0.018, x, 0.43, STAND.z + STAND.d / 2 + 0.009);
    [-1, 1].forEach((a) => [-1, 1].forEach((b) => {
      const g = new THREE.CylinderGeometry(0.011, 0.009, 0.12, 8);
      g.translate(x + a * (STAND.w / 2 - 0.035), 0.06, STAND.z + b * (STAND.d / 2 - 0.035));
      put("black", g);
    }));
    const base = new THREE.LatheGeometry([
      new THREE.Vector2(0.0001, 0), new THREE.Vector2(0.05, 0), new THREE.Vector2(0.075, 0.05),
      new THREE.Vector2(0.07, 0.12), new THREE.Vector2(0.03, 0.2), new THREE.Vector2(0.012, 0.225), new THREE.Vector2(0.0001, 0.225)
    ], 28);
    base.translate(x, STAND.h, STAND.z - 0.03);
    put("ceramic", base);
    const stem = new THREE.CylinderGeometry(0.006, 0.006, 0.08, 8);
    stem.translate(x, STAND.h + 0.26, STAND.z - 0.03);
    put("black", stem);
    const shade = new THREE.CylinderGeometry(0.1, 0.13, 0.18, 36, 1, true);
    shade.translate(x, STAND.h + 0.33, STAND.z - 0.03);
    put("shade", shade);
    contacts.push(contactGeo(STAND.w + 0.18, STAND.d + 0.16, x, STAND.z, 0.013));
    lampGlows.push(x);
  });

  /* --- Склейка по материалам --- */
  const meshes = {};
  for (const [key, geos] of Object.entries(buckets)) {
    const mesh = new THREE.Mesh(mergeGeometries(geos), mats[key]);
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
    meshes[key] = mesh;
  }

  group.add(contactMesh(contacts));

  /* --- Отделка, которая становится прозрачной --- */
  const fades = [];
  const fade = (mat, min) => {
    mat.transparent = true;
    fades.push([mat, mat.opacity, min]);
    return mat;
  };
  const drywallMat = fade(new THREE.MeshStandardMaterial({ color: "#c3c8bd", roughness: 0.9, envMapIntensity: 0.35 }), 0);
  const drywall = new THREE.Mesh(new THREE.PlaneGeometry(W, R.slab), drywallMat);
  drywall.position.set(0, R.slab / 2, R.z0);
  drywall.renderOrder = 2;
  const filmMat = new THREE.MeshStandardMaterial({ color: "#f6f4f0", emissive: "#cfc6b8", emissiveIntensity: 0.18, roughness: 0.55, envMapIntensity: 0.5, transparent: true });
  const filmGeo = new THREE.PlaneGeometry(W, R.z1 - R.z0);
  filmGeo.rotateX(Math.PI / 2);
  const film = new THREE.Mesh(filmGeo, filmMat);
  film.position.set(0, R.film, (R.z0 + R.z1) / 2);
  film.renderOrder = 2;
  group.add(drywall, film);
  /* Картина над изголовьем — на гипсокартоне, исчезает вместе с ним. */
  const frameMat = fade(new THREE.MeshStandardMaterial({ color: "#1d1c1b", roughness: 0.5 }), 0);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.68, 0.03), frameMat);
  frame.position.set(0, 1.64, R.z0 + 0.016);
  const artMat = fade(new THREE.MeshStandardMaterial({ map: artTexture(), roughness: 0.85 }), 0);
  const art = new THREE.Mesh(new THREE.PlaneGeometry(1.02, 0.58), artMat);
  art.position.set(0, 1.64, R.z0 + 0.0315);
  frame.renderOrder = art.renderOrder = 3;
  group.add(frame, art);
  /* Точечные светильники в полотне. */
  const spotMat = fade(new THREE.MeshBasicMaterial({ color: "#fffaf0", toneMapped: false }), 0);
  const spotGeos = [];
  [[-1.05, -0.4], [1.05, -0.4], [-1.05, 1.6], [1.05, 1.6]].forEach(([x, z]) => {
    const g = new THREE.CircleGeometry(0.035, 20);
    g.rotateX(Math.PI / 2);
    g.translate(x, R.film - 0.002, z);
    spotGeos.push(g);
  });
  const spots = new THREE.Mesh(mergeGeometries(spotGeos), spotMat);
  spots.renderOrder = 3;
  group.add(spots);
  /* Тёплые пятна света от ламп на стене и на тумбочках. */
  const glowTex = glowTexture("255,200,140");
  const wallGlowMat = fade(new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, opacity: 0.38, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), 0);
  const topGlowMat = new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  lampGlows.forEach((x) => {
    const wg = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3), wallGlowMat);
    wg.position.set(x, STAND.h + 0.38, R.z0 + 0.003);
    wg.renderOrder = 4;
    const tg = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.7), topGlowMat);
    tg.rotation.x = -Math.PI / 2;
    tg.position.set(x, STAND.h + 0.002, STAND.z);
    tg.renderOrder = 4;
    group.add(wg, tg);
  });

  /* --- Свет (без теней): вечер. Главный свет — тёплые лампы, из окна слабый холодный. --- */
  group.add(new THREE.HemisphereLight("#b9c4dc", "#4a3c30", 0.55));
  const day = new THREE.DirectionalLight("#8ea4cf", 0.55);
  day.position.set(-6, 2.6, 1.4);
  day.target.position.set(0, 0.8, 0);
  const fill = new THREE.DirectionalLight("#ffd9b0", 0.38);
  fill.position.set(0.6, 2.2, 5);
  fill.target.position.set(0, 1, -2);
  /* Для потолка: низкий свет снизу вдоль плиты, чтобы читался рельеф. */
  const graze = new THREE.DirectionalLight("#fff0e0", 0);
  graze.position.set(-1.2, 0.3, 3.2);
  graze.target.position.set(0.6, R.slab, -1.2);
  const under = new THREE.PointLight("#ffe4c4", 0, 6, 1.2);
  under.position.set(0, 1.5, 0.6);
  /* Только в режиме «Сквозь отделку»: скользящий тёплый свет по стене за изголовьем, чтобы читался рельеф панелей. */
  const xlight = new THREE.DirectionalLight("#ffe6c8", 0);
  xlight.position.set(3.2, 1.6, 0.2);
  xlight.target.position.set(-0.4, 1.3, R.z0);
  group.add(day, day.target, fill, fill.target, graze, graze.target, under, xlight, xlight.target);
  lampGlows.forEach((x) => {
    const l = new THREE.PointLight("#ffc584", 3.6, 4.2, 1.8);
    l.position.set(x, STAND.h + 0.32, STAND.z - 0.03);
    group.add(l);
  });

  /* --- Монтаж по инструкции: стена (каркасная система) и потолок (бескаркасная) --- */
  const install = buildInstall(kit, group, { filmMat });

  return {
    id: "bedroom",
    group,
    bounds: { x0: R.x0, x1: R.x1, z0: R.z0, z1: R.z1, h: R.film, minY: 0.6, maxY: 2.35, margin: 0.22 },
    views: {
      wall: {
        target: new THREE.Vector3(0.05, 1.2, -1.0),
        dir: new THREE.Vector3(0.16, 0.26, 1).normalize(),
        fit: { w: 4.3, h: 3.4, wNarrow: 3.6 },
        fov: 48,
        fovNarrow: 62
      },
      ceiling: {
        target: new THREE.Vector3(0.0, 1.95, -0.5),
        dir: new THREE.Vector3(0.18, -0.12, 1).normalize(),
        fit: { w: 4.2, h: 3.4, wNarrow: 3.5 },
        fov: 54,
        fovNarrow: 68
      }
    },
    az: 0.75,
    polar: { min: 0.35, max: 2.0 },
    dist: { min: 1.6, max: 4.6, maxNarrow: 5 },
    background: "#161615",
    exposure: 1.0,
    env: 0.3,
    surfaces: {},
    install,
    xrayTargets: [drywall, film, art, frame, ...install.targets],
    xray: {
      set(v) {
        const e = v * v * (3 - 2 * v);
        fades.forEach(([m, base, min]) => {
          m.opacity = base * (1 - e * (1 - min));
          m.depthWrite = e < 0.02 && m.blending !== THREE.AdditiveBlending;
        });
        spots.visible = art.visible = frame.visible = e < 0.99;
        drywall.visible = e < 0.999;
        install.group.visible = e > 0.002;
        install.xray = e;
        filmMat.opacity = 1 - e + e * install.film;
        filmMat.depthWrite = e < 0.02;
        film.visible = filmMat.opacity > 0.004;
        xlight.intensity = 1.3 * e;
      }
    },
    lights: {
      mix(v) {
        graze.intensity = 3.4 * v;
        under.intensity = 1.1 * v;
        day.intensity = 1.7 - 0.4 * v;
      }
    }
  };
}

/* Мягкий брусок: скруглённые углы и фаски, габарит ровно w × h × d. */
function softBox(w, h, d, r) {
  const rr = Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001);
  const shape = roundedRect(w - 2 * rr, h - 2 * rr, Math.min(rr, (h - 2 * rr) / 2 - 0.0005, (w - 2 * rr) / 2 - 0.0005));
  const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.0005, d - 2 * rr), bevelEnabled: true, bevelThickness: rr, bevelSize: rr, bevelSegments: 3, curveSegments: 5 });
  g.translate(0, 0, -(d - 2 * rr) / 2);
  return g;
}

/* Ткань, наброшенная на матрас: П-образное сечение поперёк кровати, вытянутое вдоль неё. Верх внутренней стороны на y = −t. */
function drapeGeo(w, len, drop, t, r) {
  const a = w / 2;
  const s = new THREE.Shape();
  s.moveTo(-a, -drop);
  s.lineTo(-a, -r);
  s.quadraticCurveTo(-a, 0, -a + r, 0);
  s.lineTo(a - r, 0);
  s.quadraticCurveTo(a, 0, a, -r);
  s.lineTo(a, -drop);
  s.lineTo(a - t, -drop);
  s.lineTo(a - t, -r);
  s.quadraticCurveTo(a - t, -t, a - r, -t);
  s.lineTo(-a + r, -t);
  s.quadraticCurveTo(-a + t, -t, -a + t, -r);
  s.lineTo(-a + t, -drop);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.006, bevelSegments: 2, curveSegments: 8 });
  g.translate(0, 0, -len / 2);
  return g;
}

/* ---------------- Текстуры на canvas ---------------- */

function mk(w, h = w) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")];
}
function canvasTex(c, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/* Дубовая доска: 6 рядов на 1,08 м, длина плитки 1,2 м, стыки вразбежку. plain — без швов (шпон тумбочек). */
function plankTexture(size, plain = false) {
  const [c, ctx] = mk(size);
  const r = rng(plain ? 21 : 7);
  const rows = plain ? 1 : 6;
  const ph = size / rows;
  for (let i = 0; i < rows; i++) {
    const cut = size * (0.3 + r() * 0.4);
    const parts = plain ? [[0, size]] : [[0, cut], [cut, size]];
    parts.forEach(([x0, x1]) => {
      const t = 0.9 + r() * 0.16;
      ctx.fillStyle = `rgb(${(196 * t) | 0},${(166 * t) | 0},${(128 * t) | 0})`;
      ctx.fillRect(x0, i * ph, x1 - x0, ph);
      for (let k = 0; k < (plain ? 140 : 26); k++) {
        const y = i * ph + r() * ph;
        ctx.strokeStyle = r() > 0.4 ? `rgba(95,70,45,${0.05 + r() * 0.1})` : `rgba(255,240,215,${0.05 + r() * 0.08})`;
        ctx.lineWidth = 0.6 + r() * 1.6;
        ctx.beginPath();
        const amp = 0.5 + r() * 2.5;
        const ph0 = r() * 6.28;
        for (let x = x0; x <= x1; x += 8) ctx.lineTo(x, y + Math.sin(x * 0.012 + ph0) * amp);
        ctx.stroke();
      }
      if (!plain) {
        ctx.fillStyle = "rgba(60,42,28,0.55)";
        ctx.fillRect(x0, i * ph, 1.5, ph);
      }
    });
    if (!plain) {
      ctx.fillStyle = "rgba(60,42,28,0.5)";
      ctx.fillRect(0, i * ph, size, 1.5);
    }
  }
  return canvasTex(c);
}

function fabricTexture(size, seed) {
  const [c, ctx] = mk(size);
  const img = ctx.createImageData(size, size);
  const r = rng(seed);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const weave = ((x + y) % 2) * 6 + (y % 3 === 0 ? -5 : 0);
      const v = 228 + weave + (r() - 0.5) * 22;
      const i = (y * size + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvasTex(c);
}

function rugTexture(size) {
  const [c, ctx] = mk(size);
  ctx.fillStyle = "#d5cdbf";
  ctx.fillRect(0, 0, size, size);
  const r = rng(13);
  for (let i = 0; i < size * 6; i++) {
    ctx.fillStyle = r() > 0.5 ? "rgba(255,250,240,0.18)" : "rgba(120,105,85,0.12)";
    ctx.fillRect(r() * size, r() * size, 1 + r() * 2, 1 + r() * 2);
  }
  ctx.strokeStyle = "rgba(110,96,78,0.45)";
  ctx.lineWidth = size * 0.012;
  const m = size * 0.07;
  ctx.strokeRect(m, m, size - 2 * m, size - 2 * m);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  /* softBox даёт UV в метрах: 2,7 × 2,1 м → одна копия на весь ковёр. */
  t.repeat.set(1 / 2.7, 1 / 2.1);
  t.offset.set(0.5, 0.5);
  return t;
}

function skyTexture() {
  /* Вечер: глубокий синий сверху, тёплая полоса у горизонта, силуэты домов с редкими окнами и деревья. */
  const [c, ctx] = mk(512, 512);
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, "#1b2747");
  g.addColorStop(0.45, "#3d4a78");
  g.addColorStop(0.72, "#b5677a");
  g.addColorStop(0.86, "#f0a067");
  g.addColorStop(1, "#f6c58a");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  const r = rng(31);
  let x = -10;
  while (x < 520) {
    const w = 30 + r() * 60;
    const h = 60 + r() * 150;
    ctx.fillStyle = r() > 0.5 ? "#1a1822" : "#221f2a";
    ctx.fillRect(x, 512 - h, w, h);
    for (let wy = 512 - h + 8; wy < 500; wy += 12) {
      for (let wx = x + 5; wx < x + w - 6; wx += 10) {
        if (r() > 0.8) {
          ctx.fillStyle = r() > 0.3 ? "rgba(255,196,120,0.9)" : "rgba(255,236,200,0.8)";
          ctx.fillRect(wx, wy, 4, 5);
        }
      }
    }
    x += w + 4 + r() * 10;
  }
  ctx.fillStyle = "#121117";
  for (let i = 0; i < 9; i++) {
    const tx = r() * 512;
    const tr = 18 + r() * 26;
    ctx.beginPath();
    ctx.arc(tx, 512 - tr * 0.6, tr, 0, Math.PI * 2);
    ctx.fill();
  }
  return canvasTex(c, false);
}

function glowTexture(rgb) {
  const [c, ctx] = mk(128);
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
  g.addColorStop(0, `rgba(${rgb},0.9)`);
  g.addColorStop(0.35, `rgba(${rgb},0.35)`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return canvasTex(c, false);
}

/* Спокойная абстракция для картины: песочный фон, мягкие формы. */
function artTexture() {
  const [c, ctx] = mk(512, 292);
  ctx.fillStyle = "#ebe4d7";
  ctx.fillRect(0, 0, 512, 292);
  ctx.fillStyle = "#c98f6b";
  ctx.beginPath();
  ctx.arc(190, 170, 78, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#6f8576";
  ctx.beginPath();
  ctx.moveTo(250, 292);
  ctx.quadraticCurveTo(330, 90, 430, 292);
  ctx.fill();
  ctx.strokeStyle = "#2c2b29";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(60, 230);
  ctx.bezierCurveTo(160, 120, 300, 260, 460, 110);
  ctx.stroke();
  return canvasTex(c, false);
}

/* ---------------- Монтаж ---------------- */
/* Шаги стены (стр. 4 инструкции) и потолка (стр. 2). Состояние — чистая функция времени: seek(t) рисует любой момент. */
const WALL_STEPS = [
  { t0: 0, t1: 3.0, text: "1. Панели на стену" },
  { t0: 3.2, t1: 4.3, text: "2. Направляющий профиль" },
  { t0: 4.5, t1: 5.6, text: "3. Разметка стоек" },
  { t0: 5.8, t1: 6.9, text: "4. Отверстия под подвесы" },
  { t0: 7.1, t1: 9.6, text: "5. Подвесы и стойки" },
  { t0: 9.8, t1: 11.6, text: "6. Гипсокартон" }
];
const WALL_END = 11.8;
const CEIL_STEPS = [
  { t0: 0, t1: 3.4, text: "Панели на потолок" },
  { t0: 3.6, t1: 4.6, text: "Натяжное полотно" }
];
const CEIL_END = 4.8;
const STUDS = [-1.5, -0.9, -0.3, 0.3, 0.9, 1.5];

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
function ease(v) {
  const t = clamp01(v);
  return 1 - Math.pow(1 - t, 3);
}

function buildInstall(kit, parent, { filmMat }) {
  const group = new THREE.Group();
  group.visible = false;
  parent.add(group);
  const { mobile } = kit;
  kit.renderer.localClippingEnabled = true;

  /* Панель: модель 600 × 800 × 57 повёрнута на бок и приведена к 750 × 550 × 50. Края, что выходят за стену, отрезаются плоскостями. */
  const geo = kit.panelGeo;
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const gs = new THREE.Vector3(PH / (bb.max.x - bb.min.x), PW / (bb.max.y - bb.min.y), PANEL_T / (bb.max.z - bb.min.z));
  const mkMat = (base, planes) => {
    const m = base.clone();
    m.color.set("#5a5e64");
    m.roughness = 0.62;
    m.envMapIntensity = 0.5;
    m.clippingPlanes = planes;
    return m;
  };
  const wallMat = mkMat(kit.panelMat, [new THREE.Plane(new THREE.Vector3(-1, 0, 0), R.x1), new THREE.Plane(new THREE.Vector3(0, -1, 0), R.slab)]);
  const ceilPlanes = [new THREE.Plane(new THREE.Vector3(-1, 0, 0), R.x1), new THREE.Plane(new THREE.Vector3(0, 0, -1), R.z1)];
  const ceilMat = mkMat(mobile ? kit.panelFlatMat : kit.panelMat, ceilPlanes);
  const ceilGeo = mobile ? kit.flatGeo : geo;
  const gsC = mobile ? new THREE.Vector3(PH / 0.6, PW / 0.8, 1) : gs;

  const dummy = new THREE.Object3D();
  const qWall = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1)));
  const qCeil = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, -1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -1, 0)));
  const qTilt = new THREE.Quaternion();
  const eul = new THREE.Euler();

  /* Раскладка: ряды от пола (стена) и от стены за изголовьем (потолок), полные панели, последние в ряду — подрезка. */
  const wallSlots = [];
  for (let r = 0; r * PH < R.slab - 0.001; r++) {
    for (let c = 0; c * PW < R.x1 - R.x0 - 0.001; c++) wallSlots.push(new THREE.Vector3(R.x0 + PW * (c + 0.5), PH * (r + 0.5), BACK_Z + 0.0005));
  }
  const ceilSlots = [];
  for (let r = 0; r * PH < R.z1 - R.z0 - 0.001; r++) {
    for (let c = 0; c * PW < R.x1 - R.x0 - 0.001; c++) ceilSlots.push(new THREE.Vector3(R.x0 + PW * (c + 0.5), R.slab - 0.0005, R.z0 + PH * (r + 0.5)));
  }
  const wallPanels = new THREE.InstancedMesh(geo, wallMat, wallSlots.length);
  const ceilPanels = new THREE.InstancedMesh(ceilGeo, ceilMat, ceilSlots.length);
  wallPanels.frustumCulled = ceilPanels.frustumCulled = false;
  group.add(wallPanels, ceilPanels);

  /* Тарельчатые дюбели: на стене 3 на панель, на потолке 2 на одной линии. Только те, что попадают на стену. */
  const inside = (x, y, z) => x < R.x1 - 0.05 && y < R.slab - 0.04 && z < R.z1 - 0.05;
  const wallDowels = [];
  wallSlots.forEach((s, k) => [[-0.24, 0.13], [0.24, 0.13], [0, -0.14]].forEach(([dx, dy]) => {
    if (inside(s.x + dx, s.y + dy, R.z0)) wallDowels.push({ k, p: new THREE.Vector3(s.x + dx, s.y + dy, BACK_Z + PANEL_T + 0.001) });
  }));
  const ceilDowels = [];
  ceilSlots.forEach((s, k) => [[-0.22, 0.1], [0.22, 0.1]].forEach(([dx, dz]) => {
    if (inside(s.x + dx, 0, s.z + dz)) ceilDowels.push({ k, p: new THREE.Vector3(s.x + dx, R.slab - PANEL_T - 0.001, s.z + dz) });
  }));
  const dowelMat = new THREE.MeshStandardMaterial({ color: "#e9e7e2", roughness: 0.6 });
  const dGeoW = new THREE.CylinderGeometry(0.03, 0.03, 0.006, 20);
  dGeoW.rotateX(Math.PI / 2);
  const dGeoC = new THREE.CylinderGeometry(0.03, 0.03, 0.006, 20);
  const wallDowelMesh = new THREE.InstancedMesh(dGeoW, dowelMat, wallDowels.length);
  const ceilDowelMesh = new THREE.InstancedMesh(dGeoC, dowelMat, ceilDowels.length);
  wallDowelMesh.frustumCulled = ceilDowelMesh.frustumCulled = false;
  group.add(wallDowelMesh, ceilDowelMesh);

  /* Точки подвесов: на линиях стоек, по высоте шаг ≤ 500 мм; если попадают на дюбель — смещаем. */
  const hangers = [];
  STUDS.forEach((x) => [0.3, 0.75, 1.2, 1.65, 2.1, 2.5].forEach((y0) => {
    let y = y0;
    for (const dy of [0, 0.09, -0.09, 0.16, -0.16]) {
      y = y0 + dy;
      if (!wallDowels.some((d) => Math.abs(d.p.x - x) < 0.09 && Math.abs(d.p.y - y) < 0.12)) break;
    }
    hangers.push(new THREE.Vector3(x, y, 0));
  }));

  const metal = new THREE.MeshStandardMaterial({ color: "#c3c8cd", roughness: 0.38, metalness: 0.7, envMapIntensity: 1 });
  const front = BACK_Z + PANEL_T;
  /* Направляющий профиль ПП 27×28 по периметру. */
  const guides = [
    [R.x1 - R.x0, 0.027, 0.028, 0, 0.0135],
    [R.x1 - R.x0, 0.027, 0.028, 0, R.slab - 0.0135],
    [0.027, R.slab - 0.054, 0.028, R.x0 + 0.0135, R.slab / 2],
    [0.027, R.slab - 0.054, 0.028, R.x1 - 0.0135, R.slab / 2]
  ].map(([w, h, d, x, y]) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), metal);
    m.position.set(x, y, front + d / 2);
    group.add(m);
    return m;
  });
  /* Разметка: лазерные линии стоек и крестики точек подвесов. */
  const laser = new THREE.MeshBasicMaterial({ color: "#ff4a3d", toneMapped: false, transparent: true, opacity: 0.9 });
  const lineH = R.slab - 0.06;
  const lines = STUDS.map((x) => {
    const g = new THREE.BoxGeometry(0.004, lineH, 0.001);
    g.translate(0, -lineH / 2, 0);
    const m = new THREE.Mesh(g, laser);
    m.position.set(x, R.slab - 0.03, front + 0.004);
    group.add(m);
    return m;
  });
  const crossGeo = mergeGeometries([new THREE.BoxGeometry(0.07, 0.005, 0.001), new THREE.BoxGeometry(0.005, 0.07, 0.001)]);
  const crosses = new THREE.InstancedMesh(crossGeo, laser, hangers.length);
  /* Отверстия Ø100 в панелях под подвесы. */
  const holeGeo = new THREE.CircleGeometry(0.05, 28);
  const holes = new THREE.InstancedMesh(holeGeo, new THREE.MeshStandardMaterial({ color: "#26241f", roughness: 1 }), hangers.length);
  /* Прямой подвес: площадка в отверстии и две «лапки» по бокам стойки. */
  const hgParts = [new THREE.BoxGeometry(0.056, 0.13, 0.002)];
  hgParts[0].translate(0, 0, 0.0025);
  [-1, 1].forEach((sx) => {
    const a = new THREE.BoxGeometry(0.0016, 0.13, 0.026);
    a.translate(sx * 0.0309, 0, 0.0145);
    hgParts.push(a);
  });
  const hangerMesh = new THREE.InstancedMesh(mergeGeometries(hgParts), metal, hangers.length);
  [crosses, holes, hangerMesh].forEach((m) => {
    m.frustumCulled = false;
    group.add(m);
  });
  /* Стоечные профили ПС 60×27, шаг 600. */
  const studH = R.slab - 0.06;
  const studs = STUDS.map((x) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.06, studH, STUD_T), metal);
    m.position.set(x, R.slab / 2, front + STUD_T / 2);
    group.add(m);
    return m;
  });
  /* Гипсокартон 1200 мм, стыки на стойках, саморезы по стойкам. */
  const gypsum = new THREE.MeshStandardMaterial({ color: "#dcd9d2", roughness: 0.92, envMapIntensity: 0.3 });
  const sheetZ = R.z0 - 0.0015 - 0.00575;
  const edges = [R.x0, -0.9, 0.3, 1.5, R.x1];
  const sheets = [];
  for (let i = 0; i < edges.length - 1; i++) {
    const w = edges[i + 1] - edges[i] - 0.003;
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, R.slab - 0.01, 0.0115), gypsum);
    m.position.set((edges[i] + edges[i + 1]) / 2, R.slab / 2, sheetZ);
    m.userData.x = m.position.x;
    group.add(m);
    sheets.push(m);
  }
  const screwPts = [];
  [R.x0 + 0.03, ...STUDS, R.x1 - 0.03].forEach((x) => {
    for (let y = 0.15; y < R.slab - 0.05; y += 0.3) screwPts.push([x, y]);
  });
  const screwGeo = new THREE.CircleGeometry(0.004, 10);
  const screws = new THREE.InstancedMesh(screwGeo, new THREE.MeshBasicMaterial({ color: "#9a968e" }), screwPts.length);
  screws.frustumCulled = false;
  group.add(screws);

  /* --- Состояние по времени --- */
  const set = (mesh, i, pos, quat, sx, sy, sz) => {
    dummy.position.copy(pos);
    dummy.quaternion.copy(quat);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  };
  const tmp = new THREE.Vector3();
  const hide = 0.00001;
  /* Панели: летят из комнаты по нормали и встают на место по очереди. */
  function layPanels(mesh, slots, q, n, scale, t, span, tilt) {
    const each = 0.6;
    const stagger = (span - each) / Math.max(1, slots.length - 1);
    const prog = [];
    slots.forEach((s, k) => {
      const p = ease((t - k * stagger) / each);
      prog.push(p);
      const lift = 1 - p;
      tmp.copy(s).addScaledVector(n, 0.5 * lift);
      qTilt.copy(q).multiply(new THREE.Quaternion().setFromEuler(eul.set(tilt * 0.25 * lift, 0, 0)));
      const k2 = p <= 0 ? hide : 0.85 + 0.15 * p;
      set(mesh, k, tmp, qTilt, scale.x * k2, scale.y * k2, scale.z * k2);
    });
    mesh.instanceMatrix.needsUpdate = true;
    return { prog, stagger, each };
  }
  const nWall = new THREE.Vector3(0, 0, 1);
  const nCeil = new THREE.Vector3(0, -1, 0);
  const qId = new THREE.Quaternion();
  const qFaceZ = new THREE.Quaternion();
  function dowels(mesh, list, t, lay) {
    list.forEach((d, i) => {
      const p = ease((t - (d.k * lay.stagger + lay.each)) / 0.2);
      set(mesh, i, d.p, qId, p || hide, p || hide, p || hide);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }
  const sub = (t, st) => clamp01((t - st.t0) / (st.t1 - st.t0));
  const pop = (t, st, i, n) => ease((sub(t, st) * (n + 3) - i) / 3);

  function applyWall(t) {
    const S = WALL_STEPS;
    const lay = layPanels(wallPanels, wallSlots, qWall, nWall, gs, t, S[0].t1 - S[0].t0, -1);
    dowels(wallDowelMesh, wallDowels, t, lay);
    const g2 = sub(t, S[1]);
    guides.forEach((m, i) => {
      const p = ease(g2 * 1.6 - i * 0.2);
      m.visible = p > 0;
      if (i < 2) m.scale.set(p || hide, 1, 1);
      else m.scale.set(1, p || hide, 1);
    });
    const g3 = sub(t, S[2]);
    lines.forEach((m, i) => {
      const p = ease(g3 * 1.5 - i * 0.08);
      m.visible = p > 0 && t < S[5].t1;
      m.scale.y = p || hide;
    });
    laser.opacity = 0.9 * (1 - clamp01((t - S[4].t1) / 0.6));
    hangers.forEach((h, i) => {
      const pc = pop(t, S[2], i, hangers.length);
      tmp.set(h.x, h.y, front + 0.0042);
      set(crosses, i, tmp, qId, pc || hide, pc || hide, 1);
      const ph = pop(t, S[3], i, hangers.length);
      tmp.set(h.x, h.y, front + 0.0016);
      set(holes, i, tmp, qId, ph || hide, ph || hide, 1);
      const pg = ease((sub(t, S[4]) * 2.2 * (hangers.length + 3) - i) / 3);
      tmp.set(h.x, h.y, front + 0.0005 + 0.25 * (1 - pg));
      set(hangerMesh, i, tmp, qId, pg ? 1 : hide, pg ? 1 : hide, pg ? 1 : hide);
    });
    crosses.visible = t < S[5].t1;
    crosses.instanceMatrix.needsUpdate = holes.instanceMatrix.needsUpdate = hangerMesh.instanceMatrix.needsUpdate = true;
    const g5 = clamp01((sub(t, S[4]) - 0.45) / 0.55);
    studs.forEach((m, i) => {
      const p = ease(g5 * 1.6 - i * 0.1);
      m.visible = p > 0;
      m.position.z = front + STUD_T / 2 + 0.6 * (1 - p);
    });
    const g6 = sub(t, S[5]);
    sheets.forEach((m, i) => {
      const p = ease(g6 * 1.7 - i * 0.2);
      m.visible = p > 0;
      m.position.z = sheetZ + 0.7 * (1 - p);
    });
    const ps = clamp01((g6 - 0.7) / 0.3);
    screwPts.forEach(([x, y], i) => {
      tmp.set(x, y, R.z0 - 0.0015 + 0.0004);
      const v = ps * screwPts.length > i ? 1 : hide;
      set(screws, i, tmp, qId, v, v, 1);
    });
    screws.instanceMatrix.needsUpdate = true;
  }
  void qFaceZ;
  function applyCeil(t) {
    const S = CEIL_STEPS;
    const lay = layPanels(ceilPanels, ceilSlots, qCeil, nCeil, gsC, t, S[0].t1 - S[0].t0, 1);
    dowels(ceilDowelMesh, ceilDowels, t, lay);
    api.film = 0.55 * ease(sub(t, S[1]));
  }
  function captionAt(steps, t) {
    let text = "";
    steps.forEach((st) => {
      if (t >= st.t0 - 0.05) text = st.text;
    });
    return text;
  }

  const api = {
    group,
    targets: [...sheets],
    film: 0,
    xray: 0,
    mode: "wall",
    t: 0,
    playing: false,
    caption: "",
    onCaption: null,
    start(mode) {
      api.mode = mode;
      api.t = kit.reduce ? (mode === "wall" ? WALL_END : CEIL_END) : 0;
      api.playing = true;
      /* Вторая поверхность — сразу в готовом виде; полотно в режиме стены не мешает. */
      if (mode === "wall") {
        applyCeil(CEIL_STEPS[0].t1 + 0.2);
        api.film = 0;
      } else applyWall(WALL_END);
      api.apply();
    },
    apply() {
      if (api.mode === "wall") applyWall(api.t);
      else applyCeil(api.t);
      const text = captionAt(api.mode === "wall" ? WALL_STEPS : CEIL_STEPS, api.t);
      filmMat.opacity = 1 - api.xray + api.xray * api.film;
      if (text !== api.caption) {
        api.caption = text;
        if (api.onCaption) api.onCaption(text);
      }
    },
    tick(dt) {
      if (!api.playing) return false;
      api.t += dt;
      const end = api.mode === "wall" ? WALL_END : CEIL_END;
      if (api.t >= end) {
        api.t = end;
        api.playing = false;
      }
      api.apply();
      return true;
    },
    /* Для автотестов и скриншотов: показать момент t без анимации. */
    seek(mode, t) {
      api.start(mode);
      api.playing = false;
      api.t = t;
      api.apply();
    },
    stepEnd(mode, i) {
      return (mode === "wall" ? WALL_STEPS : CEIL_STEPS)[i].t1;
    }
  };
  api.start("wall");
  api.playing = false;
  return api;
}
