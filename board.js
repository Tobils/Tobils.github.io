// Scroll-driven 3D board. The board is built from the inline SVG in the hero, sits in a fixed canvas
// behind the page, and turns to the connector that each section ([data-pose]) talks about.
// Without WebGL, the CDN or on any runtime error, the page stays the plain SVG version.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const root = document.documentElement;
const svg = document.querySelector(".board svg");
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const GROUPS = ["firmware", "backend", "web", "mobile"];

// SVG units (560 x 420, centre 280,210) to world units on the board's top face
const X = (x) => (x - 280) / 100;
const Z = (y) => (y - 210) / 100;
const num = (el, a) => parseFloat(el.getAttribute(a));

// Board poses per section. rot: turn so that connector faces the camera; focus: point brought to centre;
// elev/dist: camera angle and distance; ox: desktop shift right (share of width); oy: phone shift down
const POSES = {
  hero:     { rot: 0,                focus: [0, 0],       elev: 72, dist: 5, ox: 0, oy: 0, md: 0.8,  lit: "all" },
  embedded: { rot: Math.PI / 2,      focus: [-1.5, -0.4], elev: 46, dist: 8.2, ox: 0.2, oy: -0.18, lit: "firmware" },
  bench:    { rot: Math.PI * 0.75,   focus: [0, 0],       elev: 18, dist: 7, ox: 0.2, oy: -0.18, lit: "chip" },
  yocto:    { rot: Math.PI * 0.3,    focus: [-1.8, -0.3], elev: 32, dist: 6.5, ox: 0.2, oy: -0.18, lit: "firmware" },
  backend:  { rot: -Math.PI / 2,     focus: [1.5, 0.4],   elev: 46, dist: 8.2, ox: 0.2, oy: -0.18, lit: "backend" },
  supply:   { rot: 0,                focus: [0.3, 1.3],   elev: 46, dist: 8.2, ox: 0.2, oy: -0.18, lit: "mobile" },
  cloud:    { rot: -Math.PI,         focus: [-0.3, -1.3], elev: 46, dist: 8.2, ox: 0.2, oy: -0.18, lit: "web" },
  tooling:  { rot: -Math.PI * 1.25,  focus: [0, 0],       elev: 80, dist: 5.8, ox: 0.2, oy: -0.18, lit: "chip" },
  now:      { rot: -Math.PI * 0.85,  focus: [-0.3, -1.6], elev: 30, dist: 6.5, ox: 0.2, oy: -0.18, lit: "web" },
  work:     { rot: -Math.PI * 1.5,   focus: [0, 0],       elev: 64, dist: 11.5, ox: 0.16, oy: -0.18, lit: "all" },
  tools:    { rot: -Math.PI * 2,     focus: [0, 0],       elev: 56, dist: 11.5, ox: 0.16, oy: -0.18, lit: "all" },
};
const sections = [...document.querySelectorAll("[data-pose]")];

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
const canvas = renderer.domElement;
canvas.id = "scene";
canvas.setAttribute("aria-hidden", "true");
document.body.prepend(canvas);

const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;
const sun = new THREE.DirectionalLight(0xfff1d6, 1.6);
sun.position.set(-3, 6, 2);
scene.add(sun);
const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 60);

const spin = new THREE.Group(); // turns with scroll
const board = new THREE.Group(); // shifted so the focus point sits at the origin
spin.add(board);
scene.add(spin);

const C = { mask: 0x0c3326, dim: new THREE.Color(0x2e6a4f), lit: new THREE.Color(0xd8b45c) };
const mat = {
  mask: new THREE.MeshStandardMaterial({ color: C.mask, roughness: 0.5 }),
  gold: new THREE.MeshStandardMaterial({ color: 0xd8b45c, roughness: 0.28, metalness: 1 }),
  chip: new THREE.MeshStandardMaterial({ color: 0x0b1712, roughness: 0.38 }),
  hole: new THREE.MeshBasicMaterial({ color: 0x0d2a20 }),
};
const traceMat = Object.fromEntries(GROUPS.map((g) => [g, new THREE.MeshStandardMaterial({ color: C.dim, roughness: 0.4, metalness: 0.2 })]));

// Static parts are merged per material to keep draw calls low
function place(geo, x, y, z, ry = 0) {
  return geo.applyMatrix4(new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z));
}
function add(geos, material) {
  if (geos.length) board.add(new THREE.Mesh(mergeGeometries(geos), material));
}

const pcb = new THREE.Mesh(new RoundedBoxGeometry(5.4, 0.16, 4, 4, 0.14), mat.mask);
pcb.position.y = -0.08;
board.add(pcb);

const goldGeos = [], holeGeos = [];
function ring(x, z, outer, inner) {
  goldGeos.push(place(new THREE.CylinderGeometry(outer, outer, 0.02, 32), x, 0.01, z));
  holeGeos.push(place(new THREE.CylinderGeometry(inner, inner, 0.022, 24), x, 0.012, z));
}
svg.querySelectorAll(".hole circle").forEach((c) => ring(X(num(c, "cx")), Z(num(c, "cy")), 0.15, 0.1));
svg.querySelectorAll(".vias circle").forEach((c) => ring(X(num(c, "cx")), Z(num(c, "cy")), 0.09, 0.04));
svg.querySelectorAll(".pads rect").forEach((r) => {
  const w = num(r, "width") / 100, h = num(r, "height") / 100;
  goldGeos.push(place(new THREE.BoxGeometry(w, 0.03, h), X(num(r, "x")) + w / 2, 0.02, Z(num(r, "y")) + h / 2));
});
add(goldGeos, mat.gold);
add(holeGeos, mat.hole);

// Traces: "M x y H x V y L x y" to points; one merged mesh per connector so each can light up
const paths = []; // { group, curve }
const traceGeos = Object.fromEntries(GROUPS.map((g) => [g, []]));
svg.querySelectorAll(".traces path").forEach((p) => {
  const group = p.dataset.group;
  const t = p.getAttribute("d").match(/[MHVL]|-?[\d.]+/g);
  const pts = [];
  let x = 0, y = 0;
  for (let i = 0; i < t.length; ) {
    const cmd = t[i++];
    if (cmd === "M" || cmd === "L") { x = +t[i++]; y = +t[i++]; }
    else if (cmd === "H") x = +t[i++];
    else if (cmd === "V") y = +t[i++];
    pts.push(new THREE.Vector3(X(x), 0.008, Z(y)));
  }
  const curve = new THREE.CurvePath();
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], mid = a.clone().lerp(b, 0.5);
    traceGeos[group].push(place(new THREE.BoxGeometry(a.distanceTo(b) + 0.04, 0.012, 0.04), mid.x, mid.y, mid.z, -Math.atan2(b.z - a.z, b.x - a.x)));
    curve.add(new THREE.LineCurve3(a, b));
  }
  paths.push({ group, curve });
});
GROUPS.forEach((g) => add(traceGeos[g], traceMat[g]));

const c = svg.querySelector(".chip");
const cw = num(c, "width") / 100, ch = num(c, "height") / 100;
const chip = new THREE.Mesh(new RoundedBoxGeometry(cw, 0.18, ch, 3, 0.03), mat.chip);
chip.position.set(X(num(c, "x")) + cw / 2, 0.09, Z(num(c, "y")) + ch / 2);
board.add(chip);

// Silkscreen: each SVG label becomes a flat text plane at the same spot and size
await document.fonts.load('500 64px "Archivo"').catch(() => {});
function label(el, y, color) {
  const size = parseFloat(getComputedStyle(el).fontSize) || 14;
  const px = 64, s = size / 100 / px;
  const cv = document.createElement("canvas");
  const ctx = cv.getContext("2d");
  const font = `500 ${px}px Archivo, system-ui, sans-serif`;
  ctx.font = font;
  cv.width = Math.ceil(ctx.measureText(el.textContent).width) + 8;
  cv.height = Math.ceil(px * 1.4);
  ctx.font = font;
  ctx.fillStyle = color;
  const base = px * 1.05;
  ctx.fillText(el.textContent, 4, base);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(cv.width * s, cv.height * s), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false }));
  plane.rotation.x = -Math.PI / 2;
  const anchor = el.getAttribute("text-anchor");
  const shift = anchor === "end" ? -0.5 : anchor === "middle" ? 0 : 0.5;
  plane.position.set(X(num(el, "x")) + shift * cv.width * s, y, Z(num(el, "y")) - (base - cv.height / 2) * s);
  board.add(plane);
}
svg.querySelectorAll(".silk text").forEach((t) => label(t, 0.004, "#bcc7b8"));
svg.querySelectorAll(".chip-label").forEach((t) => label(t, 0.182, t.classList.contains("chip-sub") ? "#8fa293" : "#d6dccf"));

// One signal per trace; its brightness follows how lit its connector is
const pulses = paths.map((p, i) => {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 8), new THREE.MeshBasicMaterial({ color: 0xf6e3a6, transparent: true, toneMapped: false }));
  board.add(m);
  return { m, ...p, t: (i * 0.37) % 1, speed: 0.3 + (i % 4) * 0.05 };
});

// ---- callouts: each year's card is pinned to its part of the board ----
const ANCHORS = { // board-local points the leader line starts from
  embedded: [-2.2, 0.02, -0.4], yocto: [-2.2, 0.02, -0.4], backend: [2.2, 0.02, 0.5], supply: [0.4, 0.02, 1.6],
  bench: [0, 0.18, 0], tooling: [0, 0.18, 0], cloud: [-0.4, 0.02, -1.6], now: [-0.4, 0.02, -1.6],
};
const cards = sections.map((s) => (ANCHORS[s.dataset.pose] ? s.querySelector(":scope > div") : null));
const nav = document.querySelector(".years-nav");
const navLinks = [...nav.querySelectorAll("a")];
const lastCard = cards.findLastIndex(Boolean);
const leader = document.getElementById("leader");
const leaderPath = leader.querySelector("polyline");
const leaderDot = leader.querySelector("circle");
const hint = document.querySelector(".hint");

// Click targets: an invisible box over each connector's pads, and the chip
const HIT_TO_SECTION = { firmware: "y2018", mobile: "y2021", backend: "y2019", chip: "y2017", web: "ynow" };
const hitMat = new THREE.MeshBasicMaterial({ visible: false });
const hits = GROUPS.map((g) => {
  const pts = [...svg.querySelectorAll(`.vias circle[data-group="${g}"]`)].map((c) => [X(num(c, "cx")), Z(num(c, "cy"))]);
  const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
  const w = Math.max(...xs) - Math.min(...xs) + 0.6, d = Math.max(...zs) - Math.min(...zs) + 0.6;
  const box = new THREE.Mesh(new THREE.BoxGeometry(w, 0.3, d), hitMat);
  box.position.set((Math.max(...xs) + Math.min(...xs)) / 2, 0.1, (Math.max(...zs) + Math.min(...zs)) / 2);
  box.userData.group = g;
  board.add(box);
  return box;
});
chip.userData.group = "chip";
hits.push(chip);
const raycaster = new THREE.Raycaster();
let hovered = null, pointerSeen = false;
canvas.addEventListener("click", () => {
  const id = hovered && HIT_TO_SECTION[hovered];
  if (id) document.getElementById(id).scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
});

// ---- scroll to pose ----
function sectionProgress() {
  const mid = scrollY + innerHeight / 2;
  const centres = sections.map((s) => { const r = s.getBoundingClientRect(); return r.top + scrollY + r.height / 2; });
  if (mid <= centres[0]) return 0;
  for (let i = 1; i < centres.length; i++) {
    if (mid <= centres[i]) return i - 1 + (mid - centres[i - 1]) / (centres[i] - centres[i - 1]);
  }
  return centres.length - 1;
}
const ease = (t) => t * t * (3 - 2 * t);
const lerp = THREE.MathUtils.lerp;
function poseAt(f) {
  const i = Math.min(Math.floor(f), sections.length - 2), t = ease(f - i);
  const a = POSES[sections[i].dataset.pose], b = POSES[sections[i + 1].dataset.pose];
  const out = {};
  for (const k of ["rot", "elev", "dist", "ox", "oy"]) out[k] = lerp(a[k], b[k], t);
  out.md = lerp(a.md ?? 1.15, b.md ?? 1.15, t);
  out.fx = lerp(a.focus[0], b.focus[0], t);
  out.fz = lerp(a.focus[1], b.focus[1], t);
  out.lit = Object.fromEntries([...GROUPS, "chip"].map((g) => {
    const w = (p) => (p.lit === g ? 1 : p.lit === "all" ? 0.35 : p.lit === "chip" ? 0.55 : 0);
    return [g, lerp(w(a), w(b), t)];
  }));
  return out;
}

const cur = poseAt(0);
let width = 0, height = 0;
function resize() {
  width = innerWidth; height = innerHeight;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  // keep roughly 45 degrees across on portrait screens
  camera.fov = Math.min(70, Math.max(32, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(22.5)) / camera.aspect))));
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();

const pointer = { x: 0, y: 0 };
addEventListener("pointermove", (e) => {
  pointer.x = (e.clientX / innerWidth) * 2 - 1;
  pointer.y = (e.clientY / innerHeight) * 2 - 1;
  pointerSeen = true;
});

const tmp = new THREE.Vector3();
const smooth = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b);

function placeCallout(f) {
  hint.style.opacity = 1 - smooth(0.05, 0.3, f);
  const active = Math.round(f);
  sections.forEach((_, i) => navLinks[i - 1]?.toggleAttribute("aria-current", i === active)); // nav lists the years only
  nav.classList.toggle("is-past", f > lastCard + 0.5); // out of the way of the work and skills panels
  cards.forEach((card, i) => {
    if (!card) return;
    const show = i === active ? 1 - smooth(0.18, 0.42, Math.abs(f - i)) : 0;
    card.style.opacity = show;
    card.classList.toggle("is-active", show > 0.5);
  });
  const card = cards[active];
  const show = card ? 1 - smooth(0.18, 0.42, Math.abs(f - active)) : 0;
  leader.style.opacity = show;
  if (!card || show === 0) return;

  tmp.set(...ANCHORS[sections[active].dataset.pose]).applyMatrix4(board.matrixWorld).project(camera);
  const ax = (tmp.x + 1) / 2 * width, ay = (1 - tmp.y) / 2 * height;
  const w = card.offsetWidth, h = card.offsetHeight;
  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));
  const top = 24, bottom = height - 96; // keep clear of the year nav
  let x, y, side;
  if (width < 600) { // phones: dock the card at the bottom, above the year nav
    x = 16; y = bottom - h; side = "below";
  } else {
    // put the card beside the board's on-screen box, on the free side nearest the part
    const box = { l: Infinity, r: -Infinity, t: Infinity, b: -Infinity };
    for (const [cx, cz] of [[-2.7, -2], [2.7, -2], [-2.7, 2], [2.7, 2]]) {
      tmp.set(cx, 0, cz).applyMatrix4(board.matrixWorld).project(camera);
      const sx = (tmp.x + 1) / 2 * width, sy = (1 - tmp.y) / 2 * height;
      box.l = Math.min(box.l, sx); box.r = Math.max(box.r, sx); box.t = Math.min(box.t, sy); box.b = Math.max(box.b, sy);
    }
    const options = [
      { side: "left", fits: box.l - 32 - w >= 24, d: ax - box.l, x: box.l - 32 - w, y: clamp(ay - h / 2, top, bottom - h) },
      { side: "right", fits: box.r + 32 + w <= width - 24, d: box.r - ax, x: box.r + 32, y: clamp(ay - h / 2, top, bottom - h) },
      { side: "above", fits: box.t - 32 - h >= top, d: ay - box.t, x: clamp(ax - w / 2, 24, width - 24 - w), y: box.t - 32 - h },
      { side: "below", fits: box.b + 32 + h <= bottom, d: box.b - ay, x: clamp(ax - w / 2, 24, width - 24 - w), y: box.b + 32 },
    ].filter((o) => o.fits).sort((a, b) => a.d - b.d);
    // no free side (board fills the screen): sit on the left edge over the board
    ({ x, y, side } = options[0] ?? { side: "left", x: 24, y: clamp(ay - h / 2, top, bottom - h) });
  }
  card.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  // PCB-style leader: out from the part, one bend, into the nearest card edge
  let pts;
  if (side === "left" || side === "right") {
    const ex = side === "left" ? x + w : x, ey = clamp(ay, y + 20, y + h - 20);
    pts = [[ax, ay], [ex + (side === "left" ? 1 : -1) * Math.min(Math.abs(ax - ex) / 2, 48), ay], [ex, ey]];
  } else {
    const ey = side === "above" ? y + h : y, ex = clamp(ax, x + 20, x + w - 20);
    pts = [[ax, ay], [ax, ey + (side === "above" ? 1 : -1) * Math.min(Math.abs(ay - ey) / 2, 48)], [ex, ey]];
  }
  leaderPath.setAttribute("points", pts.map((p) => p.map(Math.round).join(",")).join(" "));
  leaderDot.setAttribute("cx", ax);
  leaderDot.setAttribute("cy", ay);
}

function frame(dt, intro, snap) {
  const f = sectionProgress();
  const target = poseAt(f);
  const k = reduce || snap ? 1 : 1 - Math.exp(-dt * 6); // smooth follow, but land on the right pose at load
  for (const key of ["rot", "elev", "dist", "ox", "oy", "fx", "fz", "md"]) cur[key] = lerp(cur[key], target[key], k);
  cur.lit = target.lit;

  const wide = width >= 860;
  spin.rotation.y = cur.rot;
  spin.rotation.x = reduce ? 0 : pointer.y * 0.04 + (1 - intro) * 0.3;
  spin.position.y = (1 - intro) * -0.5;
  board.position.set(-cur.fx, 0, -cur.fz);
  const dist = cur.dist * (wide ? 1 : cur.md);
  const e = THREE.MathUtils.degToRad(cur.elev);
  camera.position.set(0, Math.sin(e) * dist, Math.cos(e) * dist);
  camera.lookAt(0, 0, 0);
  if (wide) camera.setViewOffset(width, height, -cur.ox * width, 0, width, height);
  else camera.setViewOffset(width, height, 0, -cur.oy * height, width, height);

  if (pointerSeen) {
    raycaster.setFromCamera({ x: pointer.x, y: -pointer.y }, camera);
    hovered = raycaster.intersectObjects(hits, false)[0]?.object.userData.group ?? null;
    canvas.style.cursor = hovered ? "pointer" : "";
  }
  for (const g of GROUPS) traceMat[g].color.copy(C.dim).lerp(C.lit, Math.min(1, cur.lit[g] * 0.8 + (hovered === g ? 0.4 : 0)));
  for (const p of pulses) {
    if (!reduce) p.t = (p.t + dt * p.speed) % 1;
    p.curve.getPointAt(p.t, tmp);
    p.m.position.set(tmp.x, 0.03, tmp.z);
    const w = cur.lit[p.group];
    p.m.material.opacity = w;
    p.m.scale.setScalar((Math.sin(p.t * Math.PI) * 0.8 + 0.2) * (0.6 + w * 0.6));
  }
  renderer.render(scene, camera);
  placeCallout(f);
}

// ?at=y2021 opens the page on that year (shareable link, also used for screenshots)
const at = new URLSearchParams(location.search).get("at");
if (at) document.getElementById(at)?.scrollIntoView({ block: "center", behavior: "instant" });
let last = -1, intro = reduce || sectionProgress() > 0.5 ? 1 : 0, failed = false; // no rise-in when landing mid-page
function loop(now) {
  if (failed) return;
  // rAF timestamps can start slightly before performance.now() at import time, so never go negative
  const dt = last < 0 ? 0 : Math.min(Math.max((now - last) / 1000, 0), 0.05);
  last = now;
  try {
    intro = Math.min(intro + dt / 1.2, 1);
    frame(dt, 1 - Math.pow(1 - intro, 3), last === now && dt === 0);
    root.classList.add("has-3d");
  } catch (err) {
    failed = true;
    root.classList.remove("has-3d");
    canvas.remove();
    console.error("3D board disabled:", err);
  }
}
loop(performance.now()); // first frame right away, so the page does not wait for the next paint
renderer.setAnimationLoop(loop);
