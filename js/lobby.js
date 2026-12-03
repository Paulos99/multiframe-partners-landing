/* TEST: лобби отеля для 3D-просмотра. Грузится только при первом выборе «Лобби».
   Всё собрано процедурно: примитивы, простые материалы, текстуры на canvas. Тяжёлых теней нет:
   солнце из окон, свет LED-линии и споты — запечённые градиенты (аддитивные плоскости) плюс несколько источников.
   Панели StP MultiFRAME: стена за ресепшеном (настоящая модель панели) и скос потолка (плоские тайлы
   с запечённым рельефом модели). Обе поверхности смонтированы всегда. */

import * as THREE from "three";
import { mergeGeometries } from "../assets/vendor/three/addons/utils/BufferGeometryUtils.js";
import { gridSurface, ensureNonIndexedCompat, roundedRect, rng, contactGeo, contactMesh, PANEL_W, PANEL_H } from "./viewer.js";

/* Зал: x −6…7,15, z −5…9, потолок 6,6 м. Левая стена (x = −6) — длинная оконная, стена ресепшена z = −5 ниже зала (3,2 м),
   над ней скос: от верха стены к высокому потолку, он опускается к ресепшену. */
const L = { x0: -6, x1: 7.15, z0: -5, z1: 9, h: 6.6 };
/* Панельная стена за ресепшеном: 13 × 0,6 = 7,8 м, 4 ряда × 0,8 = 3,2 м. */
const WALL = { cols: 13, rows: 4, x0: -2.75 };
/* Скос: 17 × 0,6 = 10,2 м по ширине, 7 × 0,8 = 5,6 м вдоль ската (≈37° к горизонту); низ — на верхе панельной стены. */
const SLOPE = { cols: 17, rows: 7, x0: -3.05, y0: WALL.rows * PANEL_H };
const SLOPE_LEN = SLOPE.rows * PANEL_H;
const SIN = (L.h - SLOPE.y0) / SLOPE_LEN;
const COS = Math.sqrt(1 - SIN * SIN);
const SLOPE_TOP_Z = L.z0 + SLOPE_LEN * COS;
const DESK = { x: 1.1, z: -3.5, w: 8.6, d: 0.8, h: 1.05 };
const TABLE = { x: -2.5, z: 0.9 };
const SOFA = { cx: -0.3, cz: 2.2 };
const COL = { x: 5.45, z: -4.62 };
const WINDOWS = [7.6, 5.4, 3.2, 1.0, -1.2, -3.4];
const WIN = { w: 1.72, sill: 0.3, mid: 2.5, spring: 4.9 };
const SUN = new THREE.Vector3(0.78, -0.5, -0.36).normalize();

export async function buildLobby(kit) {
  const { mobile, panelMat } = kit;
  const group = new THREE.Group();
  const tex = mobile ? 512 : 1024;

  /* --- Материалы --- */
  const travTex = travertineTexture(tex, 5);
  const mats = {
    trav: new THREE.MeshStandardMaterial({ color: "#efe6d8", map: travTex, roughness: 0.82, envMapIntensity: 0.5 }),
    travLight: new THREE.MeshStandardMaterial({ color: "#fbf5ea", map: travertineTexture(tex / 2, 9), roughness: 0.55, envMapIntensity: 0.7 }),
    walnut: new THREE.MeshStandardMaterial({ color: "#ffffff", map: walnutTexture(tex), roughness: 0.5, envMapIntensity: 0.6 }),
    floor: new THREE.MeshStandardMaterial({ color: "#a99e8c", map: stoneFloorTexture(tex), roughness: 0.2, metalness: 0, envMapIntensity: 0.7 }),
    ceiling: new THREE.MeshStandardMaterial({ color: "#efe7da", roughness: 0.95, envMapIntensity: 0.4 }),
    anth: new THREE.MeshStandardMaterial({ color: "#2f3134", roughness: 0.85 }),
    plinth: new THREE.MeshStandardMaterial({ color: "#2a2622", roughness: 0.8 }),
    bronze: new THREE.MeshStandardMaterial({ color: "#5a4632", roughness: 0.45, metalness: 0.85, envMapIntensity: 0.9 }),
    brass: new THREE.MeshStandardMaterial({ color: "#c9a464", roughness: 0.28, metalness: 1, envMapIntensity: 1.25 }),
    boucle: new THREE.MeshStandardMaterial({ color: "#f1ebe1", map: boucleTexture(mobile ? 128 : 256), roughness: 1, envMapIntensity: 0.5 }),
    velvet: new THREE.MeshStandardMaterial({ color: "#2c5240", roughness: 0.62, envMapIntensity: 0.6 }),
    rug: new THREE.MeshStandardMaterial({ color: "#c9bfae", map: rugTexture(mobile ? 512 : 1024), roughness: 1, envMapIntensity: 0.3 }),
    black: new THREE.MeshStandardMaterial({ color: "#141414", roughness: 0.4, metalness: 0.4 }),
    ceramic: new THREE.MeshStandardMaterial({ color: "#f4f1ea", roughness: 0.3, envMapIntensity: 0.8 }),
    soil: new THREE.MeshStandardMaterial({ color: "#3b3026", roughness: 1 }),
    bark: new THREE.MeshStandardMaterial({ color: "#6b5e4c", roughness: 0.95 }),
    glass: new THREE.MeshStandardMaterial({ color: "#fff6e6", emissive: "#ffd9a3", emissiveIntensity: 1.25, roughness: 0.35 }),
    led: new THREE.MeshBasicMaterial({ color: "#ffd9a8", toneMapped: false }),
    sky: new THREE.MeshBasicMaterial({ map: skyTexture(), toneMapped: false, side: THREE.DoubleSide }),
    passage: new THREE.MeshBasicMaterial({ map: passageTexture() })
  };
  /* Геометрия копится по материалам и в конце склеивается: один draw call на материал. */
  const buckets = {};
  const put = (key, geo, uvScale) => {
    const g = ensureNonIndexedCompat(geo);
    if (uvScale) boxUv(g, uvScale);
    (buckets[key] = buckets[key] || []).push(g);
  };
  const contacts = [];

  /* --- Пол, потолок --- */
  const floor = new THREE.PlaneGeometry(L.x1 - L.x0, L.z1 - L.z0);
  floor.rotateX(-Math.PI / 2);
  floor.translate((L.x0 + L.x1) / 2, 0, (L.z0 + L.z1) / 2);
  put("floor", floor, 2.4);
  const ceil = new THREE.PlaneGeometry(L.x1 - L.x0, L.z1 - L.z0);
  ceil.rotateX(Math.PI / 2);
  ceil.translate((L.x0 + L.x1) / 2, L.h, (L.z0 + L.z1) / 2);
  put("ceiling", ceil);

  /* --- Левая стена с арочными окнами (толщина стены даёт откосы) --- */
  const leftShape = new THREE.Shape();
  leftShape.moveTo(L.z0, 0);
  leftShape.lineTo(L.z1, 0);
  leftShape.lineTo(L.z1, L.h);
  leftShape.lineTo(L.z0, L.h);
  leftShape.lineTo(L.z0, 0);
  WINDOWS.forEach((zc) => leftShape.holes.push(archPath(zc, WIN.w, WIN.sill, WIN.spring)));
  const leftWall = new THREE.ExtrudeGeometry(leftShape, { depth: 0.2, bevelEnabled: false, curveSegments: 18 });
  leftWall.rotateY(-Math.PI / 2);
  leftWall.translate(L.x0, 0, 0);
  put("trav", leftWall, 1.8);
  /* Остекление: светящийся «солнечный» фон за переплётами. */
  WINDOWS.forEach((zc) => {
    const g = new THREE.ShapeGeometry(archShape(zc, WIN.w + 0.1, WIN.sill - 0.05, WIN.spring), 18);
    g.rotateY(-Math.PI / 2);
    g.translate(L.x0 - 0.18, 0, 0);
    /* ShapeGeometry: u по z, v по высоте. */
    const p = g.attributes.position;
    const uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getZ(i) - zc) / WIN.w + 0.5, p.getY(i) / (WIN.spring + WIN.w / 2));
    put("sky", g);
    put("bronze", windowFrame(zc));
  });

  /* --- Стена ресепшена z = −5 с арочным проходом слева --- */
  const backShape = new THREE.Shape();
  backShape.moveTo(L.x0, 0);
  backShape.lineTo(L.x1, 0);
  backShape.lineTo(L.x1, L.h);
  backShape.lineTo(L.x0, L.h);
  backShape.lineTo(L.x0, 0);
  backShape.holes.push(archPath(-4.9, 1.5, 0, 2.8));
  const backWall = new THREE.ExtrudeGeometry(backShape, { depth: 0.4, bevelEnabled: false, curveSegments: 16 });
  backWall.translate(0, 0, L.z0 - 0.4);
  put("trav", backWall, 1.8);
  /* Соседний зал за аркой: тёплый свет в глубине. */
  const hall = new THREE.BoxGeometry(2.6, 3.8, 3.2);
  hall.scale(-1, 1, 1);
  hall.translate(-4.9, 1.9, L.z0 - 1.9);
  put("passage", hall);

  /* Ореховые панели: тонкая полоса справа от левой пилястры, стена справа от колонны, косяки арочного прохода. */
  const walnutBox = (x0, x1, h) => {
    const g = new THREE.BoxGeometry(x1 - x0, h, 0.06);
    g.translate((x0 + x1) / 2, h / 2, L.z0 + 0.03);
    put("walnut", g, 2.2);
  };
  walnutBox(-3.05, WALL.x0, SLOPE.y0);
  walnutBox(COL.x + 0.4, L.x1, SLOPE.y0);
  walnutBox(-5.95, -5.65, 3.4);
  walnutBox(-4.15, -3.65, 3.4);
  /* Пилястры из травертина: у стены ресепшена слева (во всю высоту, до скоса) и между окнами. */
  const pil = (x, z, w, d) => {
    const g = new THREE.BoxGeometry(w, L.h, d);
    g.translate(x, L.h / 2, z);
    put("travLight", g, 1.6);
  };
  pil(-3.35, L.z0 + 0.15, 0.6, 0.3);
  WINDOWS.forEach((zc) => pil(L.x0 + 0.08, zc - 1.1, 0.4, 0.16));
  pil(L.x0 + 0.08, WINDOWS[0] + 1.1, 0.4, 0.16);
  [-0.4, 2.6, 5.6].forEach((z) => {
    const g = new THREE.BoxGeometry(0.06, 4.4, 1.5);
    g.translate(L.x1 - 0.03, 2.2, z);
    put("walnut", g, 2.2);
  });
  /* Правая и передняя стены. */
  const rightWall = new THREE.PlaneGeometry(L.z1 - L.z0, L.h);
  rightWall.rotateY(-Math.PI / 2);
  rightWall.translate(L.x1, L.h / 2, (L.z0 + L.z1) / 2);
  put("trav", rightWall, 1.8);
  const frontWall = new THREE.PlaneGeometry(L.x1 - L.x0, L.h);
  frontWall.rotateY(Math.PI);
  frontWall.translate((L.x0 + L.x1) / 2, L.h / 2, L.z1);
  put("trav", frontWall, 1.8);
  /* Плинтус из тёмного камня. */
  [[L.x1 - L.x0, 0.02, (L.x0 + L.x1) / 2, L.z1 - 0.01], [0.02, L.z1 - L.z0, L.x1 - 0.01, (L.z0 + L.z1) / 2]].forEach(([sx, sz, x, z]) => {
    const g = new THREE.BoxGeometry(sx, 0.08, sz);
    g.translate(x, 0.04, z);
    put("plinth", g);
  });

  /* --- Скос потолка: тёмный антрацит, по нижнему краю тёплая LED-линия --- */
  const sv = new THREE.Vector3(0, SIN, COS);
  const sn = new THREE.Vector3(0, -COS, SIN);
  const slopeW = SLOPE.cols * PANEL_W;
  const slopeCx = SLOPE.x0 + slopeW / 2;
  const slopeOrigin = new THREE.Vector3(slopeCx, SLOPE.y0, L.z0).addScaledVector(sv, SLOPE_LEN / 2).addScaledVector(sn, 0.002);
  /* Торец скоса со стороны ровного потолка — вертикальный треугольник. */
  const side = new THREE.BufferGeometry();
  side.setAttribute("position", new THREE.Float32BufferAttribute([
    SLOPE.x0, SLOPE.y0, L.z0, SLOPE.x0, L.h, SLOPE_TOP_Z, SLOPE.x0, L.h, L.z0
  ], 3));
  /* Порядок вершин даёт нормаль влево (−x), в сторону ровной части потолка. */
  side.computeVertexNormals();
  put("anth", side);
  /* Лента LED у нижнего края скоса и её запечённое свечение на панельной стене и на самом скосе. */
  const ledStrip = new THREE.BoxGeometry(slopeW, 0.035, 0.03);
  ledStrip.translate(slopeCx, SLOPE.y0 - 0.03, L.z0 + 0.09);
  put("led", ledStrip);

  /* --- Колонна справа --- */
  const col = new THREE.CylinderGeometry(0.4, 0.4, L.h, 40, 1, true);
  col.translate(COL.x, L.h / 2, COL.z);
  put("travLight", col, 1.6);
  const colBase = new THREE.CylinderGeometry(0.45, 0.45, 0.1, 40);
  colBase.translate(COL.x, 0.05, COL.z);
  put("brass", colBase);

  /* --- Стойка ресепшена: травертин, тёмный цоколь с LED снизу, столешница --- */
  const body = new THREE.ExtrudeGeometry(roundedRect(DESK.w, DESK.d, 0.36), { depth: DESK.h - 0.14, bevelEnabled: false, curveSegments: 14 });
  body.rotateX(-Math.PI / 2);
  body.translate(DESK.x, 0.14, DESK.z);
  put("travLight", body, 1.4);
  const base = new THREE.ExtrudeGeometry(roundedRect(DESK.w - 0.24, DESK.d - 0.2, 0.26), { depth: 0.14, bevelEnabled: false, curveSegments: 12 });
  base.rotateX(-Math.PI / 2);
  base.translate(DESK.x, 0, DESK.z);
  put("plinth", base);
  const top = new THREE.ExtrudeGeometry(roundedRect(DESK.w + 0.12, DESK.d + 0.1, 0.4), { depth: 0.05, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 2, curveSegments: 14 });
  top.rotateX(-Math.PI / 2);
  top.translate(DESK.x, DESK.h, DESK.z);
  put("travLight", top, 1.4);
  const ledDesk = new THREE.ExtrudeGeometry(ringRect(DESK.w - 0.06, DESK.d - 0.04, 0.34, 0.03), { depth: 0.02, bevelEnabled: false, curveSegments: 12 });
  ledDesk.rotateX(-Math.PI / 2);
  ledDesk.translate(DESK.x, 0.125, DESK.z);
  put("led", ledDesk);
  contacts.push(contactGeo(DESK.w + 0.9, DESK.d + 0.9, DESK.x, DESK.z, 0.003));
  /* Два монитора (видна тыльная сторона) */
  [-0.7, 1.3].forEach((x, i) => {
    const scr = new THREE.BoxGeometry(0.56, 0.34, 0.03);
    scr.rotateY(i ? -0.12 : 0.1);
    scr.translate(DESK.x + x, DESK.h + 0.39, DESK.z - 0.1);
    put("black", scr);
    const stem = new THREE.BoxGeometry(0.04, 0.24, 0.03);
    stem.translate(DESK.x + x, DESK.h + 0.16, DESK.z - 0.06);
    put("black", stem);
    const foot = new THREE.BoxGeometry(0.2, 0.012, 0.16);
    foot.translate(DESK.x + x, DESK.h + 0.056, DESK.z - 0.06);
    put("black", foot);
  });
  /* Латунный торшер-гриб на стойке */
  const lampX = DESK.x - 2.3;
  const lampY = DESK.h + 0.06;
  const lampBase = new THREE.CylinderGeometry(0.09, 0.1, 0.02, 32);
  lampBase.translate(lampX, lampY + 0.01, DESK.z);
  put("brass", lampBase);
  const lampStem = new THREE.CylinderGeometry(0.014, 0.014, 0.34, 12);
  lampStem.translate(lampX, lampY + 0.17, DESK.z);
  put("brass", lampStem);
  const shade = new THREE.SphereGeometry(0.19, 36, 14, 0, Math.PI * 2, 0, Math.PI / 2);
  shade.scale(1, 0.72, 1);
  shade.translate(lampX, lampY + 0.33, DESK.z);
  put("brass", shade);
  const bulb = new THREE.CircleGeometry(0.17, 32);
  bulb.rotateX(Math.PI / 2);
  bulb.translate(lampX, lampY + 0.329, DESK.z);
  put("led", bulb);

  /* --- Зона отдыха --- */
  /* Большой круглый ковёр */
  const rug = new THREE.CircleGeometry(2.7, 80);
  rug.rotateX(-Math.PI / 2);
  rug.translate(-1.35, 0.006, 1.0);
  put("rug", rug);
  /* Круглый травертиновый журнальный стол */
  const tableTop = new THREE.CylinderGeometry(0.6, 0.6, 0.09, 56);
  tableTop.translate(TABLE.x, 0.355, TABLE.z);
  put("travLight", tableTop, 1.2);
  const tableFoot = new THREE.CylinderGeometry(0.42, 0.46, 0.31, 48);
  tableFoot.translate(TABLE.x, 0.155, TABLE.z);
  put("travLight", tableFoot, 1.2);
  contacts.push(contactGeo(1.7, 1.7, TABLE.x, TABLE.z, 0.009));
  /* Латунная чаша и ваза с гортензиями */
  const bowl = new THREE.SphereGeometry(0.17, 32, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
  bowl.scale(1, 0.5, 1);
  bowl.translate(TABLE.x + 0.2, 0.485, TABLE.z - 0.12);
  put("brass", bowl);
  const vase = new THREE.LatheGeometry([
    new THREE.Vector2(0.0, 0), new THREE.Vector2(0.08, 0.005), new THREE.Vector2(0.11, 0.08),
    new THREE.Vector2(0.1, 0.2), new THREE.Vector2(0.06, 0.28), new THREE.Vector2(0.065, 0.31)
  ], 28);
  vase.translate(TABLE.x - 0.18, 0.4, TABLE.z + 0.12);
  put("ceramic", vase);

  /* Светлый округлый диван-букле: дуга спинкой к стойке, смотрит в зал (на камеру). */
  const A0 = -Math.PI / 2 - 0.62;
  const A1 = -Math.PI / 2 + 0.62;
  const sofaSeat = new THREE.ExtrudeGeometry(ringSector(2.25, 2.88, A0, A1), { depth: 0.24, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 4, curveSegments: 36 });
  sofaSeat.rotateX(-Math.PI / 2);
  sofaSeat.translate(SOFA.cx, 0.1, SOFA.cz);
  put("boucle", sofaSeat);
  const sofaBack = new THREE.ExtrudeGeometry(ringSector(2.64, 2.92, A0, A1), { depth: 0.5, bevelEnabled: true, bevelThickness: 0.09, bevelSize: 0.09, bevelSegments: 4, curveSegments: 36 });
  sofaBack.rotateX(-Math.PI / 2);
  sofaBack.translate(SOFA.cx, 0.2, SOFA.cz);
  put("boucle", sofaBack);
  const sofaBase = new THREE.ExtrudeGeometry(ringSector(2.35, 2.8, A0 + 0.06, A1 - 0.06), { depth: 0.1, bevelEnabled: false, curveSegments: 36 });
  sofaBase.rotateX(-Math.PI / 2);
  sofaBase.translate(SOFA.cx, 0, SOFA.cz);
  put("plinth", sofaBase);
  contacts.push(contactGeo(4.2, 1.5, SOFA.cx, SOFA.cz - 2.55, 0.009));

  /* Зелёное бархатное кресло на латунном цоколе, смотрит на стол */
  const chairParts = [];
  const plinthG = new THREE.CylinderGeometry(0.34, 0.36, 0.08, 40);
  plinthG.translate(0, 0.04, 0);
  put("brass", applyMatrix(plinthG, armchairMatrix()));
  const seatG = new THREE.LatheGeometry([
    new THREE.Vector2(0, 0.08), new THREE.Vector2(0.4, 0.08), new THREE.Vector2(0.45, 0.14),
    new THREE.Vector2(0.46, 0.24), new THREE.Vector2(0.43, 0.3), new THREE.Vector2(0.36, 0.33), new THREE.Vector2(0, 0.34)
  ], 40);
  chairParts.push(seatG);
  const backG = new THREE.ExtrudeGeometry(ringSector(0.3, 0.47, Math.PI * 0.05, Math.PI * 0.95), { depth: 0.42, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 4, curveSegments: 28 });
  backG.rotateX(-Math.PI / 2);
  backG.translate(0, 0.3, 0);
  /* Спинка — со стороны −z (локально), кресло потом разворачиваем к столу. */
  backG.rotateY(Math.PI);
  chairParts.push(backG);
  chairParts.forEach((g) => put("velvet", applyMatrix(g, armchairMatrix())));
  const chairPos = new THREE.Vector3().setFromMatrixPosition(armchairMatrix());
  contacts.push(contactGeo(1.2, 1.2, chairPos.x, chairPos.z, 0.009));

  /* Латунный цилиндрический приставной столик у края дивана */
  const sideT = new THREE.CylinderGeometry(0.21, 0.21, 0.52, 36);
  sideT.translate(2.0, 0.26, -0.5);
  put("brass", sideT);

  /* --- Люстры-«молекулы» --- */
  const glassGeos = [];
  molecule(new THREE.Vector3(-4.3, 3.4, -0.4), 1, 11, put, glassGeos);
  molecule(new THREE.Vector3(-4.2, 4.1, -3.6), 0.7, 23, put, glassGeos);
  glassGeos.forEach((g) => put("glass", g));

  /* --- Оливы --- */
  const leaves = [];
  olive(new THREE.Vector3(-5.2, 0, -1.3), 0.8, 31, put, leaves, "bronze");
  /* Маленькая олива в латунной кадке — на стойке справа, у колонны. */
  const deskTopY = DESK.h + 0.06;
  const smallPut = (key, g) => {
    g.translate(0, deskTopY, 0);
    put(key, g);
  };
  const before = leaves.length;
  olive(new THREE.Vector3(4.6, 0, DESK.z), 0.42, 47, smallPut, leaves, "brass");
  for (let i = before; i < leaves.length; i++) leaves[i].pos.y += deskTopY;
  contacts.push(contactGeo(1.3, 1.3, -5.2, -1.3, 0.004));
  const flowers = hydrangeas(new THREE.Vector3(TABLE.x - 0.18, 0.74, TABLE.z + 0.12));

  /* --- Склейка по материалам --- */
  for (const [key, list] of Object.entries(buckets)) {
    const mesh = new THREE.Mesh(mergeGeometries(list), mats[key]);
    group.add(mesh);
  }
  group.add(contactMesh(contacts));
  group.add(instancedLeaves(leaves, mobile), flowers);

  /* --- Запечённый свет (аддитивные плоскости) --- */
  const add = (geo, texture, order = 2, opacity = 1) => {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: texture, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    m.renderOrder = order;
    group.add(m);
    return m;
  };
  /* Солнце из окон полосами на полу и на ковре. */
  const sunFloor = new THREE.PlaneGeometry(L.x1 - L.x0, L.z1 - L.z0);
  sunFloor.rotateX(-Math.PI / 2);
  sunFloor.translate((L.x0 + L.x1) / 2, 0.014, (L.z0 + L.z1) / 2);
  add(sunFloor, sunTexture(mobile ? 512 : 1024));
  /* Свечение LED-линии вниз по панельной стене. */
  const washH = 2.2;
  const wash = new THREE.PlaneGeometry(slopeW, washH);
  wash.translate(slopeCx, SLOPE.y0 - washH / 2 - 0.02, L.z0 + 0.075);
  add(wash, glowTexture([[0, 0.5], [0.12, 0.24], [0.45, 0.07], [1, 0]]));
  /* …и вдоль скоса от нижнего края. */
  const glowMesh = add(new THREE.PlaneGeometry(slopeW, 1.4), glowTexture([[0, 0.4], [0.2, 0.16], [0.6, 0.03], [1, 0]]));
  glowMesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), sv.clone().negate(), sn));
  glowMesh.position.set(slopeCx, SLOPE.y0, L.z0).addScaledVector(sv, 0.7).addScaledVector(sn, 0.065);
  /* Тёплый отсвет LED под стойкой. */
  const deskGlow = new THREE.PlaneGeometry(DESK.w + 1.4, DESK.d + 1.4);
  deskGlow.rotateX(-Math.PI / 2);
  deskGlow.translate(DESK.x, 0.01, DESK.z);
  add(deskGlow, ovalGlowTexture("rgba(255,205,150,0.55)"));
  /* Пятно света от торшера на столешнице. */
  const lampGlow = new THREE.PlaneGeometry(0.9, 0.9);
  lampGlow.rotateX(-Math.PI / 2);
  lampGlow.translate(lampX, DESK.h + 0.062, DESK.z);
  add(lampGlow, ovalGlowTexture("rgba(255,214,160,0.7)"));
  /* Ореолы плафонов люстр. */
  const halo = haloTexture();
  glassGeos.forEach((g) => {
    g.computeBoundingSphere();
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, opacity: 0.55 }));
    s.position.copy(g.boundingSphere.center);
    s.scale.setScalar(g.boundingSphere.radius * 5);
    s.renderOrder = 3;
    group.add(s);
  });

  /* --- Логотип на панельной стене: латунь, объём — тенью позади --- */
  const logo = await logoTexture();
  const logoW = 3.3;
  const logoH = (logoW * logo.image.height) / logo.image.width;
  const logoPos = new THREE.Vector3(WALL.x0 + (WALL.cols * PANEL_W) / 2, 2.3, L.z0 + 0.085);
  const logoShadow = new THREE.Mesh(new THREE.PlaneGeometry(logoW, logoH), new THREE.MeshBasicMaterial({ color: "#000000", alphaMap: logo, transparent: true, opacity: 0.55, depthWrite: false }));
  logoShadow.position.copy(logoPos).add(new THREE.Vector3(0.018, -0.028, -0.012));
  logoShadow.renderOrder = 3;
  const logoMesh = new THREE.Mesh(new THREE.PlaneGeometry(logoW, logoH), new THREE.MeshStandardMaterial({
    color: "#d8b678", map: logo, alphaTest: 0.45, transparent: false, metalness: 0.9, roughness: 0.3,
    emissive: "#7a5a2c", emissiveMap: logo, emissiveIntensity: 0.55, envMapIntensity: 1.4
  }));
  logoMesh.position.copy(logoPos);
  logoMesh.renderOrder = 4;
  group.add(logoShadow, logoMesh);

  /* --- Источники света (без теней) --- */
  group.add(new THREE.HemisphereLight("#fff1de", "#8c765c", 0.8));
  const sun = new THREE.DirectionalLight("#ffdcb0", 1.25);
  sun.position.copy(SUN).multiplyScalar(-10).add(new THREE.Vector3(0, 0, 1));
  sun.target.position.set(0, 0, 1);
  group.add(sun, sun.target);
  /* Скользящий свет по панельной стене из-под скоса: тот же приём, что в переговорной. */
  const spots = [];
  [-2.7, -0.9, 0.9, 2.7].map((d) => WALL.x0 + (WALL.cols * PANEL_W) / 2 + d).forEach((x) => {
    const spot = new THREE.SpotLight("#ffc890", mobile ? 34 : 40, 7.5, 0.55, 0.9, 1.5);
    spot.position.set(x, SLOPE.y0 - 0.1, L.z0 + 0.55);
    spot.target.position.set(x * 1.03, 0.6, L.z0);
    group.add(spot, spot.target);
    spots.push(spot);
  });
  /* Отражённый от пола солнечный свет снизу-слева: скользит по скосу и проявляет рельеф панелей. */
  const bounce = new THREE.DirectionalLight("#ffe2bd", 3.2);
  const slopeMid = new THREE.Vector3(slopeCx, SLOPE.y0, L.z0).addScaledVector(sv, SLOPE_LEN / 2);
  bounce.position.copy(slopeMid).add(new THREE.Vector3(-9, 0, 0)).addScaledVector(sn, 2.2);
  bounce.target.position.copy(slopeMid);
  group.add(bounce, bounce.target);
  /* Свет люстры над зоной отдыха. */
  const chand = new THREE.PointLight("#ffd7a6", 9, 9, 1.6);
  chand.position.set(-3.6, 3.6, -0.2);
  group.add(chand);
  /* Для потолка: низкий свет вдоль ската, чтобы читался рельеф. */
  const graze = new THREE.DirectionalLight("#fff0e0", 0);
  graze.position.set(slopeCx + 1.2, SLOPE.y0 - 0.5, L.z0 + 0.2);
  graze.target.position.set(slopeCx - 0.6, L.h + 0.8, SLOPE_TOP_Z + 2.5);
  group.add(graze, graze.target);

  /* --- Поверхности с панелями --- */
  const wallOrigin = new THREE.Vector3(WALL.x0 + (WALL.cols * PANEL_W) / 2, (WALL.rows * PANEL_H) / 2, L.z0 + 0.001);
  const surfaces = {
    wall: gridSurface({ cols: WALL.cols, rows: WALL.rows, origin: wallOrigin, u: new THREE.Vector3(1, 0, 0), v: new THREE.Vector3(0, 1, 0), n: new THREE.Vector3(0, 0, 1), tilt: -1 }),
    ceiling: gridSurface({ cols: SLOPE.cols, rows: SLOPE.rows, origin: slopeOrigin, u: new THREE.Vector3(1, 0, 0), v: sv, n: sn, tilt: 1, flat: mobile })
  };
  void panelMat;

  return {
    id: "lobby",
    group,
    bounds: { x0: L.x0, x1: L.x1, z0: L.z0, z1: L.z1, h: L.h, minY: 0.5, maxY: 4.6, margin: 0.45 },
    views: {
      /* Стартовый ракурс «Стена» — как на референсе: из глубины зала, левее оси, чуть вправо, на ресепшен; слева окна. */
      wall: {
        target: new THREE.Vector3(-2.53, 1.68, -2.53),
        dir: new THREE.Vector3(-0.139, 0.017, 0.99).normalize(),
        fit: { w: 12.5, h: 6.23, wNarrow: 8 },
        fov: 48,
        fovNarrow: 60
      },
      /* «Потолок»: снизу вверх на скос над правой половиной зала. */
      ceiling: {
        target: new THREE.Vector3(1.6, 4.8, -2.3),
        dir: new THREE.Vector3(-0.373, -0.361, 0.855).normalize(),
        fit: { w: 14.8, h: 7.4, wNarrow: 8.9 },
        fov: 48,
        fovNarrow: 64
      }
    },
    az: 0.5,
    polar: { min: 0.35, max: 2.1 },
    dist: { min: 2.4, max: 13, maxNarrow: 13 },
    background: "#e9dfd0",
    exposure: 1.0,
    env: 0.45,
    surfaces,
    lights: {
      mix(v) {
        spots.forEach((s) => { s.intensity = (mobile ? 34 : 40) * (1 - 0.35 * v); });
        graze.intensity = 1.6 * v;
      }
    }
  };
}

/* ---------------- Геометрия ---------------- */

function archPath(c, w, y0, spring) {
  const p = new THREE.Path();
  const r = w / 2;
  p.moveTo(c - r, y0);
  p.lineTo(c + r, y0);
  p.lineTo(c + r, spring);
  p.absarc(c, spring, r, 0, Math.PI, false);
  p.lineTo(c - r, y0);
  return p;
}
function archShape(c, w, y0, spring) {
  const s = new THREE.Shape();
  const r = w / 2;
  s.moveTo(c - r, y0);
  s.lineTo(c + r, y0);
  s.lineTo(c + r, spring);
  s.absarc(c, spring, r, 0, Math.PI, false);
  s.lineTo(c - r, y0);
  return s;
}

/* Бронзовый переплёт арочного окна: рама, импост по центру, две горизонтали. */
function windowFrame(zc) {
  const r = WIN.w / 2;
  const f = 0.06;
  const s = archShape(zc, WIN.w, WIN.sill, WIN.spring);
  const rows = [WIN.sill + f, WIN.mid, WIN.spring];
  for (let i = 0; i < rows.length - 1; i++) {
    const y0 = rows[i] + (i ? f / 2 : 0);
    const y1 = rows[i + 1] - f / 2;
    s.holes.push(rectPath(zc - r + f, y0, zc - f / 2, y1), rectPath(zc + f / 2, y0, zc + r - f, y1));
  }
  /* Две четверти круга в арке */
  const y0 = WIN.spring + f / 2;
  const ri = r - f;
  [[1, 0, Math.PI / 2], [-1, Math.PI / 2, Math.PI]].forEach(([sgn, a0, a1]) => {
    const p = new THREE.Path();
    const x0 = zc + (sgn * f) / 2;
    p.moveTo(x0, y0);
    const steps = 14;
    for (let k = 0; k <= steps; k++) {
      const a = a0 + ((a1 - a0) * k) / steps;
      const px = zc + Math.cos(a) * ri;
      const py = WIN.spring + Math.sin(a) * ri;
      p.lineTo(sgn > 0 ? Math.max(px, x0) : Math.min(px, x0), Math.max(py, y0));
    }
    p.lineTo(x0, y0);
    s.holes.push(p);
  });
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: false, curveSegments: 18 });
  g.rotateY(-Math.PI / 2);
  g.translate(L.x0 - 0.14, 0, 0);
  return g;
}
function rectPath(x0, y0, x1, y1) {
  const p = new THREE.Path();
  p.moveTo(x0, y0);
  p.lineTo(x1, y0);
  p.lineTo(x1, y1);
  p.lineTo(x0, y1);
  p.lineTo(x0, y0);
  return p;
}

/* Кольцевой сектор в плоскости XY; после rotateX(−π/2) угол a смотрит в (cos a, 0, sin a)… со знаком: z = −y фигуры. */
function ringSector(r0, r1, a0, a1) {
  const s = new THREE.Shape();
  const steps = 40;
  for (let k = 0; k <= steps; k++) {
    const a = a0 + ((a1 - a0) * k) / steps;
    const x = Math.cos(a) * r1;
    const y = -Math.sin(a) * r1;
    if (k === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  for (let k = steps; k >= 0; k--) {
    const a = a0 + ((a1 - a0) * k) / steps;
    s.lineTo(Math.cos(a) * r0, -Math.sin(a) * r0);
  }
  return s;
}
function ringRect(w, h, r, t) {
  const s = roundedRect(w, h, r);
  const inner = roundedRect(w - t * 2, h - t * 2, Math.max(0.01, r - t));
  s.holes.push(new THREE.Path(inner.getPoints(12)));
  return s;
}

/* Кресло стоит между столом и стойкой и смотрит на стол. */
function armchairMatrix() {
  const pos = new THREE.Vector3(-3.9, 0, 0.0);
  const look = Math.atan2(-2.2 - pos.x, 2.4 - pos.z);
  return new THREE.Matrix4().makeRotationY(look).setPosition(pos);
}
function applyMatrix(g, m) {
  g.applyMatrix4(m);
  return g;
}

/* Латунная люстра-«молекула»: центр, лучи-трубки, матовые шары-плафоны. */
function molecule(c, s, seed, put, glass) {
  const r = rng(seed);
  const rod = new THREE.CylinderGeometry(0.012, 0.012, L.h - c.y, 8);
  rod.translate(c.x, (L.h + c.y) / 2, c.z);
  put("brass", rod);
  const hub = new THREE.SphereGeometry(0.07 * s, 16, 10);
  hub.translate(c.x, c.y, c.z);
  put("brass", hub);
  const n = 12;
  for (let i = 0; i < n; i++) {
    /* Равномерно по сфере (спираль Фибоначчи) с небольшим разбросом. */
    const y = 1 - ((i + 0.5) / n) * 1.6;
    const rad = Math.sqrt(1 - y * y);
    const a = i * 2.39996 + r() * 0.4;
    const dir = new THREE.Vector3(Math.cos(a) * rad, y * 0.75, Math.sin(a) * rad).normalize();
    const len = (0.55 + r() * 0.45) * s;
    const arm = new THREE.CylinderGeometry(0.01 * s + 0.004, 0.01 * s + 0.004, len, 6);
    arm.translate(0, len / 2, 0);
    arm.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
    arm.translate(c.x, c.y, c.z);
    put("brass", arm);
    const ball = new THREE.SphereGeometry((0.085 + r() * 0.04) * s, 18, 12);
    ball.translate(c.x + dir.x * len, c.y + dir.y * len, c.z + dir.z * len);
    glass.push(ball);
  }
}

/* Олива в кадке: кадка, ствол из нескольких изогнутых сегментов, крона — облака мелких листьев (инстансы). */
function olive(p, s, seed, put, leaves, potMat) {
  const r = rng(seed);
  const potR = 0.42 * s + 0.08;
  const potH = 0.62 * s + 0.1;
  const pot = new THREE.CylinderGeometry(potR, potR * 0.82, potH, 40);
  pot.translate(p.x, potH / 2, p.z);
  put(potMat, pot);
  const soil = new THREE.CircleGeometry(potR * 0.94, 32);
  soil.rotateX(-Math.PI / 2);
  soil.translate(p.x, potH - 0.03, p.z);
  put("soil", soil);
  const trunkTop = potH + 1.3 * s;
  const branches = [];
  const seg = (a, b, r0, r1) => {
    const d = new THREE.Vector3().subVectors(b, a);
    const g = new THREE.CylinderGeometry(r1, r0, d.length(), 8);
    g.translate(0, d.length() / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
    g.translate(a.x, a.y, a.z);
    put("bark", g);
  };
  const base = new THREE.Vector3(p.x, potH - 0.05, p.z);
  const mid = new THREE.Vector3(p.x + 0.08 * s, potH + 0.7 * s, p.z - 0.05 * s);
  const top = new THREE.Vector3(p.x - 0.05 * s, trunkTop, p.z + 0.04 * s);
  seg(base, mid, 0.09 * s, 0.07 * s);
  seg(mid, top, 0.07 * s, 0.045 * s);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + r() * 0.6;
    const end = top.clone().add(new THREE.Vector3(Math.cos(a) * (0.55 + r() * 0.35) * s, (0.35 + r() * 0.6) * s, Math.sin(a) * (0.55 + r() * 0.35) * s));
    seg(i % 2 ? mid : top, end, 0.04 * s, 0.018 * s);
    branches.push(end);
  }
  branches.push(top.clone().add(new THREE.Vector3(0, 0.7 * s, 0)));
  /* Облака листвы вокруг концов веток */
  branches.forEach((b) => {
    const cloud = (0.42 + r() * 0.2) * s;
    const n = Math.round(150 * s + 30);
    for (let k = 0; k < n; k++) {
      const v = new THREE.Vector3(r() - 0.5, (r() - 0.5) * 0.7, r() - 0.5).normalize().multiplyScalar(cloud * Math.cbrt(r()));
      leaves.push({ pos: b.clone().add(v), rot: new THREE.Euler(r() * 3, r() * 6.28, r() * 3), s: 0.75 + r() * 0.5, tone: r() });
    }
  });
}
function instancedLeaves(leaves, mobile) {
  const leaf = new THREE.PlaneGeometry(0.085, 0.026);
  const mat = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.7, side: THREE.DoubleSide, envMapIntensity: 0.5 });
  const list = mobile ? leaves.filter((_, i) => i % 2 === 0) : leaves;
  const mesh = new THREE.InstancedMesh(leaf, mat, list.length);
  const o = new THREE.Object3D();
  const c = new THREE.Color();
  list.forEach((l, i) => {
    o.position.copy(l.pos);
    o.rotation.copy(l.rot);
    o.scale.setScalar(l.s * (mobile ? 1.35 : 1));
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
    /* Олива: серо-зелёный верх и серебристая изнанка. */
    c.set(l.tone > 0.7 ? "#a3ab8c" : l.tone > 0.3 ? "#6d7a52" : "#55623f");
    mesh.setColorAt(i, c);
  });
  return mesh;
}
/* Белые гортензии: три шапки соцветий из мелких лепестков. */
function hydrangeas(c) {
  const r = rng(77);
  const petal = new THREE.IcosahedronGeometry(0.03, 0);
  const mat = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.85, flatShading: true });
  const heads = [[0, 0.02, 0], [0.12, -0.04, 0.06], [-0.1, -0.05, 0.05], [0.02, -0.06, -0.11]];
  const per = 46;
  const mesh = new THREE.InstancedMesh(petal, mat, heads.length * per);
  const o = new THREE.Object3D();
  const col = new THREE.Color();
  let i = 0;
  heads.forEach(([x, y, z]) => {
    for (let k = 0; k < per; k++) {
      const v = new THREE.Vector3(r() - 0.5, r() * 0.7, r() - 0.5).normalize().multiplyScalar(0.1 + r() * 0.03);
      o.position.set(c.x + x + v.x, c.y + y + v.y, c.z + z + v.z);
      o.rotation.set(r() * 3, r() * 3, r() * 3);
      o.scale.setScalar(0.8 + r() * 0.5);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      mesh.setColorAt(i, col.setHSL(0.12, 0.25, 0.86 + r() * 0.1));
      i++;
    }
  });
  return mesh;
}

/* UV по мировым координатам (проекция по доминирующей оси нормали): масштаб текстур одинаковый на всех стенах. */
function boxUv(g, scale) {
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i));
    const ay = Math.abs(n.getY(i));
    const az = Math.abs(n.getZ(i));
    if (ay >= ax && ay >= az) uv.setXY(i, p.getX(i) / scale, p.getZ(i) / scale);
    else if (ax >= az) uv.setXY(i, p.getZ(i) / scale, p.getY(i) / scale);
    else uv.setXY(i, p.getX(i) / scale, p.getY(i) / scale);
  }
  uv.needsUpdate = true;
}

/* ---------------- Текстуры на canvas ---------------- */

function canvasTex(c, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function mk(w, h = w) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")];
}

/* Травертин: горизонтальные слои разного тона и вытянутые поры. */
function travertineTexture(size, seed) {
  const [c, ctx] = mk(size);
  const r = rng(seed);
  ctx.fillStyle = "#e4d7c3";
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 70; i++) {
    const y = r() * size;
    const h = 2 + r() * size * 0.05;
    const light = r() > 0.5;
    ctx.fillStyle = light ? `rgba(250,244,232,${0.12 + r() * 0.2})` : `rgba(170,146,112,${0.06 + r() * 0.12})`;
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= size; x += size / 16) ctx.lineTo(x, y + Math.sin(x * 0.01 + i) * 3);
    ctx.lineTo(size, y + h);
    ctx.lineTo(0, y + h);
    ctx.fill();
  }
  for (let i = 0; i < size * 1.4; i++) {
    const x = r() * size;
    const y = r() * size;
    const w = 2 + r() * size * 0.03;
    ctx.fillStyle = `rgba(120,96,66,${0.15 + r() * 0.3})`;
    ctx.fillRect(x, y, w, 1 + r() * 1.6);
  }
  return canvasTex(c);
}
/* Орех: вертикальные волокна и шов каждые ~12 см (рейки). */
function walnutTexture(size) {
  const [c, ctx] = mk(size);
  const r = rng(13);
  ctx.fillStyle = "#5c4231";
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 380; i++) {
    const x = r() * size;
    const a = 0.05 + r() * 0.12;
    ctx.strokeStyle = r() > 0.4 ? `rgba(48,30,18,${a})` : `rgba(160,118,80,${a})`;
    ctx.lineWidth = 0.6 + r() * 2.4;
    ctx.beginPath();
    const amp = 1 + r() * 6;
    const ph = r() * 6.28;
    for (let y = 0; y <= size; y += size / 32) {
      const px = x + Math.sin((y / size) * 6.28 * (1 + r() * 0.2) + ph) * amp;
      if (y === 0) ctx.moveTo(px, y);
      else ctx.lineTo(px, y);
    }
    ctx.stroke();
  }
  const slat = size / 18;
  for (let x = 0; x < size; x += slat) {
    ctx.fillStyle = "rgba(20,12,6,0.55)";
    ctx.fillRect(Math.round(x), 0, Math.max(1, size / 512), size);
  }
  return canvasTex(c);
}
/* Полированный светлый камень: плиты 1,2 м (на текстуру 2×2 плиты), мягкие прожилки и тонкий шов. */
function stoneFloorTexture(size) {
  const [c, ctx] = mk(size);
  const r = rng(5);
  const half = size / 2;
  for (let j = 0; j < 2; j++) {
    for (let i = 0; i < 2; i++) {
      const t = 228 + Math.round((r() - 0.5) * 10);
      ctx.fillStyle = `rgb(${t},${t - 6},${t - 15})`;
      ctx.fillRect(i * half, j * half, half, half);
    }
  }
  ctx.save();
  ctx.globalAlpha = 1;
  for (let i = 0; i < 26; i++) {
    ctx.strokeStyle = `rgba(${r() > 0.5 ? "190,176,156" : "250,246,238"},${0.12 + r() * 0.18})`;
    ctx.lineWidth = 0.6 + r() * 2;
    ctx.beginPath();
    let x = r() * size;
    let y = r() * size;
    ctx.moveTo(x, y);
    for (let k = 0; k < 10; k++) {
      x += (r() - 0.3) * size * 0.12;
      y += (r() - 0.5) * size * 0.08;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = "rgba(150,136,116,0.55)";
  const seam = Math.max(1, size / 700);
  ctx.fillRect(0, 0, size, seam);
  ctx.fillRect(0, half, size, seam);
  ctx.fillRect(0, 0, seam, size);
  ctx.fillRect(half, 0, seam, size);
  return canvasTex(c);
}
function boucleTexture(size) {
  const [c, ctx] = mk(size);
  const r = rng(3);
  ctx.fillStyle = "#e8e2d8";
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < size * 10; i++) {
    const x = r() * size;
    const y = r() * size;
    ctx.fillStyle = r() > 0.5 ? "rgba(255,255,252,0.5)" : "rgba(170,160,146,0.3)";
    ctx.beginPath();
    ctx.arc(x, y, 0.8 + r() * 1.6, 0, 6.28);
    ctx.fill();
  }
  const t = canvasTex(c);
  t.repeat.set(3, 3);
  return t;
}
function rugTexture(size) {
  const [c, ctx] = mk(size);
  const r = rng(8);
  const m = size / 2;
  ctx.fillStyle = "#ece5d9";
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < size * 14; i++) {
    ctx.fillStyle = r() > 0.5 ? "rgba(255,255,250,0.35)" : "rgba(160,148,130,0.16)";
    ctx.fillRect(r() * size, r() * size, 1.5, 1.5);
  }
  /* Кант по краю */
  ctx.strokeStyle = "rgba(176,160,136,0.55)";
  ctx.lineWidth = size * 0.012;
  ctx.beginPath();
  ctx.arc(m, m, m * 0.93, 0, 6.29);
  ctx.stroke();
  return canvasTex(c, false);
}
function skyTexture() {
  const [c, ctx] = mk(64, 256);
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, "#fff8ec");
  g.addColorStop(0.45, "#fff0d8");
  g.addColorStop(0.8, "#f7dcb2");
  g.addColorStop(1, "#e9c99a");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 256);
  /* Силуэты деревьев за окном внизу — мягкие пятна. */
  const r = rng(4);
  for (let i = 0; i < 14; i++) {
    const x = r() * 64;
    const y = 200 + r() * 50;
    const rad = 10 + r() * 18;
    const gg = ctx.createRadialGradient(x, y, 0, x, y, rad);
    gg.addColorStop(0, "rgba(176,160,120,0.35)");
    gg.addColorStop(1, "rgba(176,160,120,0)");
    ctx.fillStyle = gg;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  return canvasTex(c, false);
}
function passageTexture() {
  const [c, ctx] = mk(64, 128);
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, "#d9c3a3");
  g.addColorStop(0.6, "#c6ab86");
  g.addColorStop(1, "#a88c68");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 128);
  return canvasTex(c, false);
}
/* Полосы солнца на полу: проекция стёкол (без переплётов) лучом SUN на плоскость пола. */
function sunTexture(size) {
  const [c, ctx] = mk(size);
  const toPx = (x, z) => [((x - L.x0) / (L.x1 - L.x0)) * size, ((z - L.z0) / (L.z1 - L.z0)) * size];
  /* PlaneGeometry после rotateX(−π/2): v растёт к −z, поэтому переворачиваем по вертикали. */
  const project = (z, y) => {
    const t = y / -SUN.y;
    const [px, py] = toPx(L.x0 + SUN.x * t, z + SUN.z * t);
    return [px, size - py];
  };
  ctx.filter = `blur(${Math.round(size / 300)}px)`;
  const f = 0.06;
  const r = WIN.w / 2;
  WINDOWS.forEach((zc) => {
    const panes = [];
    const rows = [WIN.sill + f, WIN.mid, WIN.spring];
    for (let i = 0; i < rows.length - 1; i++) {
      const y0 = rows[i] + (i ? f / 2 : 0);
      const y1 = rows[i + 1] - f / 2;
      panes.push([[zc - r + f, y0], [zc - f / 2, y0], [zc - f / 2, y1], [zc - r + f, y1]]);
      panes.push([[zc + f / 2, y0], [zc + r - f, y0], [zc + r - f, y1], [zc + f / 2, y1]]);
    }
    const arch = [];
    for (let k = 0; k <= 16; k++) {
      const a = (k / 16) * Math.PI;
      arch.push([zc + Math.cos(a) * (r - f), WIN.spring + f / 2 + Math.sin(a) * (r - f)]);
    }
    panes.push(arch);
    panes.forEach((poly) => {
      const pts = poly.map(([z, y]) => project(z, y));
      const g = ctx.createLinearGradient(...project(zc, 0.2), ...project(zc, WIN.spring + r));
      g.addColorStop(0, "rgba(255,208,140,0.95)");
      g.addColorStop(1, "rgba(255,190,120,0.55)");
      ctx.fillStyle = g;
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
      ctx.fill();
    });
  });
  return canvasTex(c, false);
}
/* Вертикальный градиент: v = 1 — верх плоскости (у источника). stops: [доля от верха, альфа]. */
function glowTexture(stops) {
  const [c, ctx] = mk(4, 128);
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  stops.forEach(([o, a]) => g.addColorStop(o, `rgba(255,204,148,${a})`));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 4, 128);
  return canvasTex(c, false);
}
function ovalGlowTexture(color) {
  const [c, ctx] = mk(128);
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
  g.addColorStop(0, color);
  g.addColorStop(0.5, color.replace(/[\d.]+\)$/, "0.18)"));
  g.addColorStop(1, "rgba(255,200,150,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return canvasTex(c, false);
}
function haloTexture() {
  const [c, ctx] = mk(64);
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,226,180,0.6)");
  g.addColorStop(0.3, "rgba(255,214,160,0.18)");
  g.addColorStop(1, "rgba(255,200,140,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return canvasTex(c, false);
}

/* Логотип «StP | MULTiFRAME»: шестигранный знак StP, черта и словесный знак из assets/logo (белый вариант → маска). */
async function logoTexture() {
  const H = 256;
  const url = new URL("../assets/logo/logo-white.svg", import.meta.url).href;
  const img = new Image();
  img.src = url;
  try {
    await img.decode();
  } catch (error) {
    /* без словесного знака останется только шестигранник */
  }
  try {
    await document.fonts.load("700 120px Manrope");
  } catch (error) {
    /* системный шрифт */
  }
  const markW = img.naturalWidth ? (img.naturalWidth / img.naturalHeight) * H * 0.62 : 0;
  const hex = H * 0.92;
  const gap = H * 0.22;
  const W = Math.ceil(hex + gap * 2 + 6 + markW + 16);
  const [c, ctx] = mk(W, H);
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#ffffff";
  /* Шестигранник */
  const cx = hex / 2 + 8;
  const cy = H / 2;
  const R = hex / 2 - 6;
  ctx.lineWidth = H * 0.045;
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = Math.PI / 6 + (i * Math.PI) / 3;
    const x = cx + Math.cos(a) * R;
    const y = cy + Math.sin(a) * R;
    if (i) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  }
  ctx.closePath();
  ctx.stroke();
  ctx.font = `700 ${Math.round(H * 0.3)}px Manrope, Arial, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("StP", cx, cy + H * 0.01);
  /* Черта */
  const lx = hex + gap + 8;
  ctx.fillRect(lx, H * 0.2, 6, H * 0.6);
  if (markW) ctx.drawImage(img, lx + 6 + gap, (H - H * 0.62) / 2, markW, H * 0.62);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
