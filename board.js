// 3D version of the hero board. Geometry is read from the inline SVG, which stays as the fallback
// when WebGL or the CDN is unavailable.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const figure = document.querySelector(".board");
const svg = figure.querySelector("svg");
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

// SVG units (560 x 420, centre 280,210) to world units on the board's top face
const X = (x) => (x - 280) / 100;
const Z = (y) => (y - 210) / 100;
const num = (el, a) => parseFloat(el.getAttribute(a));

const COLORS = { mask: 0x0c3326, trace: 0x2e6a4f, gold: 0xd8b45c, chip: 0x0b1712, hole: 0x0d2a20, pulse: 0xf6e3a6 };

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
} catch {
  throw new Error("WebGL unavailable, keeping the SVG board");
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.domElement.setAttribute("aria-hidden", "true");
figure.append(renderer.domElement);

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;
const sun = new THREE.DirectionalLight(0xfff1d6, 1.6);
sun.position.set(-3, 6, 2);
scene.add(sun);

const camera = new THREE.PerspectiveCamera(32, 4 / 3, 0.1, 50);
camera.position.set(0, 7.6, 6.6);
camera.lookAt(0, -0.1, 0.2);

const board = new THREE.Group();
scene.add(board);

const mat = {
  mask: new THREE.MeshStandardMaterial({ color: COLORS.mask, roughness: 0.5 }),
  trace: new THREE.MeshStandardMaterial({ color: COLORS.trace, roughness: 0.4, metalness: 0.2 }),
  gold: new THREE.MeshStandardMaterial({ color: COLORS.gold, roughness: 0.28, metalness: 1 }),
  chip: new THREE.MeshStandardMaterial({ color: COLORS.chip, roughness: 0.38 }),
  hole: new THREE.MeshBasicMaterial({ color: COLORS.hole }),
  pulse: new THREE.MeshBasicMaterial({ color: COLORS.pulse, toneMapped: false }),
};

const pcb = new THREE.Mesh(new RoundedBoxGeometry(5.4, 0.16, 4, 4, 0.14), mat.mask);
pcb.position.y = -0.08;
board.add(pcb);

// A ring pad: gold annulus with a drilled hole
function ring(x, z, outer, inner) {
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(outer, outer, 0.02, 40), mat.gold);
  pad.position.set(x, 0.01, z);
  const drill = new THREE.Mesh(new THREE.CylinderGeometry(inner, inner, 0.022, 32), mat.hole);
  drill.position.set(x, 0.012, z);
  board.add(pad, drill);
}
svg.querySelectorAll(".hole circle").forEach((c) => ring(X(num(c, "cx")), Z(num(c, "cy")), 0.15, 0.1));
svg.querySelectorAll(".vias circle").forEach((c) => ring(X(num(c, "cx")), Z(num(c, "cy")), 0.09, 0.04));

// Traces: parse "M x y H x V y L x y" into points, one flat copper strip per segment
const traces = [];
svg.querySelectorAll(".traces path").forEach((p) => {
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
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], len = a.distanceTo(b);
    const seg = new THREE.Mesh(new THREE.BoxGeometry(len + 0.04, 0.012, 0.04), mat.trace);
    seg.position.copy(a).lerp(b, 0.5);
    seg.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
    board.add(seg);
  }
  traces.push(new THREE.CatmullRomCurve3(pts, false, "catmullrom", 0)); // tension 0 keeps corners sharp
});

svg.querySelectorAll(".pads rect").forEach((r) => {
  const w = num(r, "width") / 100, h = num(r, "height") / 100;
  const pad = new THREE.Mesh(new THREE.BoxGeometry(w, 0.03, h), mat.gold);
  pad.position.set(X(num(r, "x")) + w / 2, 0.02, Z(num(r, "y")) + h / 2);
  board.add(pad);
});

const c = svg.querySelector(".chip");
const chip = new THREE.Mesh(new RoundedBoxGeometry(num(c, "width") / 100, 0.18, num(c, "height") / 100, 3, 0.03), mat.chip);
chip.position.set(X(num(c, "x") + num(c, "width") / 2), 0.09, Z(num(c, "y") + num(c, "height") / 2));
board.add(chip);

// Silkscreen: each SVG label becomes a flat text plane at the same spot and size
await document.fonts.load('500 64px "Archivo"').catch(() => {});
function label(el, y, color) {
  const size = parseFloat(getComputedStyle(el).fontSize) || 14;
  const px = 64, s = size / 100 / px; // world units per canvas pixel
  const cv = document.createElement("canvas");
  const ctx = cv.getContext("2d");
  const font = `500 ${px}px Archivo, system-ui, sans-serif`;
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(el.textContent).width) + 8;
  cv.width = w; cv.height = Math.ceil(px * 1.4);
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textBaseline = "alphabetic";
  const base = px * 1.05;
  ctx.fillText(el.textContent, 4, base);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(cv.width * s, cv.height * s),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false }),
  );
  plane.rotation.x = -Math.PI / 2;
  const anchor = el.getAttribute("text-anchor");
  const shift = anchor === "end" ? -0.5 : anchor === "middle" ? 0 : 0.5;
  plane.position.set(X(num(el, "x")) + shift * cv.width * s, y, Z(num(el, "y")) - (base - cv.height / 2) * s);
  board.add(plane);
}
svg.querySelectorAll(".silk text").forEach((t) => label(t, 0.004, "#bcc7b8"));
label(svg.querySelector(".chip-label"), 0.182, "#8fa293");

// Signals: a few bright dots run from the chip out along the traces
const pulses = reduce ? [] : Array.from({ length: 9 }, (_, i) => {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 12), mat.pulse);
  board.add(m);
  return { m, curve: traces[(i * 7) % traces.length], t: i / 9, speed: 0.35 + (i % 3) * 0.08 };
});

function resize() {
  const { clientWidth: width, clientHeight: height } = renderer.domElement;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  // phones: come closer so the board fills the column
  if (width < 600) camera.position.set(0, 6.95, 6.0); else camera.position.set(0, 7.6, 6.6);
  camera.lookAt(0, -0.1, 0.2);
  camera.updateProjectionMatrix();
}
new ResizeObserver(() => { resize(); if (reduce) renderer.render(scene, camera); }).observe(figure);
resize();

const pointer = { x: 0, y: 0 };
addEventListener("pointermove", (e) => {
  pointer.x = (e.clientX / innerWidth) * 2 - 1;
  pointer.y = (e.clientY / innerHeight) * 2 - 1;
});

figure.classList.add("is-3d");

if (reduce) {
  renderer.render(scene, camera);
} else {
  let visible = true, last = performance.now(), intro = 0;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(figure);
  renderer.setAnimationLoop((now) => {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (!visible) return;
    intro = Math.min(intro + dt / 1.2, 1);
    const ease = 1 - Math.pow(1 - intro, 3);
    board.position.y = (1 - ease) * -0.4;
    board.rotation.x += ((1 - ease) * 0.35 + pointer.y * 0.08 - board.rotation.x) * 0.08;
    board.rotation.z += (-pointer.x * 0.08 - board.rotation.z) * 0.08;
    for (const p of pulses) {
      p.t = (p.t + dt * p.speed) % 1;
      p.curve.getPointAt(p.t, p.m.position);
      p.m.position.y = 0.03;
      p.m.scale.setScalar(Math.sin(p.t * Math.PI) * 0.8 + 0.2); // fade in at the chip, out at the connector
    }
    renderer.render(scene, camera);
  });
}
