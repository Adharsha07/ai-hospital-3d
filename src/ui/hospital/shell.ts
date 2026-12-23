import {
  AdditiveBlending, CapsuleGeometry, Color, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Path, PlaneGeometry, ShaderMaterial, Shape, ShapeGeometry, TorusGeometry,
  type BufferGeometry, type Texture,
} from 'three';
import { corners, kit, picture, type Mat } from './kit';
import { furnish } from './rooms';

/** What the building on the page and the ride through it have in common: the rooms, the glass tube and the red capsule. */
export const ROOM_COLORS: Record<string, string> = {
  people: '#2f6cc4', door: '#8b4a92', router: '#0e8580', work: '#c98a12', data: '#2f7f52', safety: '#d5573b', quality: '#5a6c7c',
};

/** Where the tube goes through the side walls: height and depth as a share of the room, radius in pixels. */
export interface Hole { up: number; deep: number; r: number }

/** A rectangle around the middle, with a round hole in it. */
export function holed(w: number, h: number, x: number, y: number, r: number) {
  const s = new Shape();
  s.moveTo(-w / 2, -h / 2); s.lineTo(w / 2, -h / 2); s.lineTo(w / 2, h / 2); s.lineTo(-w / 2, h / 2); s.closePath();
  const p = new Path();
  p.absarc(x, y, r, 0, Math.PI * 2, true);
  s.holes.push(p);
  return s;
}
function pierced(w: number, h: number, o: Hole, side: number) {
  const g = new ShapeGeometry(holed(w, h, side * w * (o.deep - 0.5), h * (o.up - 0.5), o.r), 24);
  const at = g.getAttribute('position'), uv = g.getAttribute('uv');
  for (let i = 0; i < at.count; i++) uv.setXY(i, at.getX(i) / w + 0.5, at.getY(i) / h + 0.5);
  return g;
}

/** One furnished room without a front wall. Its floor is at y = 0 and its open front at z = 0. */
export function shell(r: { id: string; w: number; h: number }, hole?: Hole) {
  const g = new Group();
  const u = r.h / 10;
  const wide = r.w > r.h * 4;
  const d = wide ? r.h * 1.1 : Math.min(r.h * 1.05, r.w * 0.8);
  const mats: Mat[] = [];
  const k = kit(g, u, mats);
  const flat = (w: number, h: number, color: string, map: Texture, x: number, y: number, z: number, rx = 0, ry = 0, rough = 0.85, geo: BufferGeometry = new PlaneGeometry(w, h)) => {
    const o = k.live(new Mesh(geo, k.mat(color, { map, roughness: rough })));
    o.position.set(x, y, z);
    o.rotation.set(rx, ry, 0);
    o.receiveShadow = true;
    g.add(o);
  };
  const edges = (sides: [number, number, number, number], reach?: number) => picture(128, 128, (c) => { c.fillStyle = '#fff'; c.fillRect(0, 0, 128, 128); corners(c, sides, reach); });
  const color = ROOM_COLORS[r.id] ?? '#5a6c7c';
  const X = r.w / 2 / u, Z = -d / u;
  const mixed = (a: string, b: string, t: number) => `#${new Color(a).lerp(new Color(b), t).getHexString()}`;
  /** Lamps in the ceiling, one every few steps. */
  const lamps = Math.max(2, Math.round(X / 3.6));
  /** A wall in the colour of the department: light above, strong below. The lamps draw arches of light on it. */
  const painted = (w: number, back: boolean) => picture(Math.min(1024, Math.round((w / r.h) * 256)), 256, (c) => {
    const { width: W, height: H } = c.canvas;
    const upper = c.createLinearGradient(0, 0, 0, H * 0.64);
    upper.addColorStop(0, mixed(color, '#ffffff', back ? 0.62 : 0.42)); upper.addColorStop(1, mixed(color, '#ffffff', back ? 0.36 : 0.2));
    c.fillStyle = upper; c.fillRect(0, 0, W, H);
    const lower = c.createLinearGradient(0, H * 0.64, 0, H);
    lower.addColorStop(0, mixed(color, '#ffffff', back ? 0.1 : 0)); lower.addColorStop(1, mixed(color, '#0c2b37', back ? 0.3 : 0.42));
    c.fillStyle = lower; c.fillRect(0, H * 0.64, W, H);
    // panels below the rail
    const step = H * 0.3;
    c.fillStyle = 'rgba(8,30,40,0.16)';
    for (let x = W / 2 - Math.ceil(W / 2 / step) * step; x < W; x += step) c.fillRect(x, H * 0.66, 1.5, H);
    corners(c, [0.12, back ? 0.24 : 0, 0.16, back ? 0.24 : 0], 0.22);
    c.globalCompositeOperation = 'overlay';
    for (let i = 0; back && i < lamps; i++) {
      const x = ((i + 0.5) / lamps) * W, reach = H * 0.95;
      const g = c.createRadialGradient(x, -H * 0.08, 0, x, H * 0.12, reach);
      g.addColorStop(0, 'rgba(255,248,224,0.95)'); g.addColorStop(0.5, 'rgba(255,240,205,0.5)'); g.addColorStop(1, 'rgba(255,236,200,0)');
      c.save(); c.translate(x, 0); c.scale(0.62, 1); c.translate(-x, 0); c.fillStyle = g; c.fillRect(x - reach * 1.7, 0, reach * 3.4, H); c.restore();
    }
    c.globalCompositeOperation = 'source-over';
  });
  // hospital corridors are painted in two halves, with a rail to hold on to
  const low = r.h * 0.36;
  const rail = k.mat('#fffaf2'), skirt = k.mat(mixed(color, '#0c2b37', 0.45));
  for (const [w, x, z, ry] of [[r.w, 0, -d, 0], [d, -r.w / 2, -d / 2, Math.PI / 2], [d, r.w / 2, -d / 2, -Math.PI / 2]]) {
    const map = painted(w, !ry);
    const o = k.live(new Mesh(hole && ry ? pierced(w, r.h, hole, Math.sign(ry)) : new PlaneGeometry(w, r.h), k.mat('#ffffff', { map, emissiveMap: map, emissive: '#fff1dc', emissiveIntensity: ry ? 0.42 : 0.24, roughness: 0.8 })));
    o.position.set(x, r.h / 2, z);
    o.rotation.y = ry;
    o.receiveShadow = true;
    g.add(o);
    const long = w / u, inward = 0.05 * Math.sign(ry);
    for (const [m, high, thick, y] of [[rail, 0.26, 0.26, low / u], [skirt, 0.4, 0.14, 0.2]] as const)
      k.add(ry ? k.box(thick, high, long) : k.box(long, high, thick), m, x / u + inward, y, z / u + (ry ? 0 : 0.05)).castShadow = false;
  }
  // the lamps themselves, and the light that falls from them through the air
  const shaft = picture(64, 128, (c) => {
    c.fillStyle = '#000'; c.fillRect(0, 0, 64, 128);
    for (let y = 0; y < 128; y++) {
      const half = 7 + y * 0.19, g = c.createLinearGradient(32 - half, 0, 32 + half, 0), power = (1 - y / 128) ** 1.3;
      g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, `rgba(255,255,255,${power})`); g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g; c.fillRect(0, y, 64, 1);
    }
  });
  const beam = new MeshBasicMaterial({ map: shaft, color: '#ffd59a', opacity: 0.42, transparent: true, depthWrite: false, blending: AdditiveBlending });
  Object.assign(beam.userData, { base: beam.color.clone(), fade: beam.opacity });
  mats.push(beam as unknown as Mat);
  const bulb = k.light('#fff3d6', 1.3), shade = k.mat(mixed(color, '#0c2b37', 0.35)), cord = k.mat('#22333b');
  for (let i = 0; i < lamps; i++) {
    const x = ((i + 0.5) / lamps) * X * 2 - X, z = Z * 0.34;
    k.add(k.pole(0.03, 0.03, 1.2, 6), cord, x, 9.6, z).castShadow = false;
    k.add(k.turned([[0.12, 0.62], [0.3, 0.55], [0.72, 0.1], [0.78, 0]], 24), shade, x, 8.75, z).castShadow = false;
    k.add(k.ball(0.3, 14), bulb, x, 8.85, z).castShadow = false;
    const o = k.add(new PlaneGeometry(6.4 * u, 7.6 * u), beam as unknown as Mat, x, 5, z);
    o.castShadow = o.receiveShadow = false;
    o.renderOrder = 1;
  }
  // a strip of light where the wall meets the ceiling
  k.add(k.box(X * 2 - 0.4, 0.14, 0.3), k.light('#fff0cf', 1.1), 0, 9.86, Z + 0.25).castShadow = false;
  const act = furnish(r.id, k, X, Z);
  // a polished floor: tiles, the light of the lamps, the wall mirrored in it, and a shadow under everything that stands on it
  const cols = Math.round(X * 2 / 1.9), rows = Math.max(2, Math.round(-Z / 1.9));
  const floor = picture(Math.min(1024, cols * 80), Math.min(512, rows * 80), (c) => {
    const { width: W, height: H } = c.canvas;
    const [one, two] = [mixed(color, '#ffffff', 0.93), mixed(color, '#eef3f4', 0.84)];
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) { c.fillStyle = (i + j) % 2 ? one : two; c.fillRect((i * W) / cols, (j * H) / rows, W / cols + 1, H / rows + 1); }
    c.fillStyle = color; c.fillRect(0, H * 0.86, W, H * 0.045);
    const mirror = c.createLinearGradient(0, 0, 0, H * 0.62);
    mirror.addColorStop(0, color); mirror.addColorStop(1, `${color}00`);
    c.globalAlpha = 0.42; c.fillStyle = mirror; c.fillRect(0, 0, W, H); c.globalAlpha = 1;
    const spot = (x: number, y: number, w: number, h: number, stops: [number, string][]) => {
      const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
      stops.forEach(([at, ink]) => g.addColorStop(at, ink));
      c.save(); c.translate(x, y); c.scale(w, h); c.fillStyle = g; c.fillRect(-1, -1, 2, 2); c.restore();
    };
    corners(c, [0.22, 0.2, 0, 0.2], 0.3);
    for (let i = 0; i < lamps; i++) spot(((i + 0.5) / lamps) * W, H * 0.5, (W / lamps) * 0.62, H * 0.42, [[0, 'rgba(255,250,232,0.85)'], [0.5, 'rgba(255,246,220,0.4)'], [1, 'rgba(255,246,220,0)']]);
    for (const p of k.prints) spot((p.x / X / 2 + 0.5) * W, (1 - p.z / Z) * H, (p.w / X / 2) * W * 1.25, (p.d / -Z) * H * 1.25, [[0, `rgba(10,34,46,${p.dark})`], [0.55, `rgba(10,34,46,${p.dark * 0.62})`], [1, 'rgba(10,34,46,0)']]);
  });
  flat(r.w, d, '#ffffff', floor, 0, 0, -d / 2, -Math.PI / 2, 0, 0.24);
  flat(r.w, d, '#f4eee2', edges([0, 0.2, 0.3, 0.2]), 0, r.h, -d / 2, Math.PI / 2);
  k.join(g);
  /** Where a sign pops up if a question ends here. */
  const x = { people: -X * 0.24, door: X * 0.62, router: X * 0.7, safety: X * 0.66 }[r.id] ?? 0;
  return { group: g, mats, act, life: k.life, u, d, x };
}

/** Glass: almost nothing in the middle, bright at the edges, and one long shine along the top. */
export const glassTube = () => new ShaderMaterial({
  transparent: true, depthWrite: false, side: DoubleSide,
  vertexShader: 'varying vec3 vN; varying vec3 vP; varying float vUp; void main() { vN = normalize(normalMatrix * normal); vUp = normal.y; vec4 p = modelViewMatrix * vec4(position, 1.0); vP = p.xyz; gl_Position = projectionMatrix * p; }',
  fragmentShader: 'varying vec3 vN; varying vec3 vP; varying float vUp; void main() { vec3 n = normalize(vN); float f = 1.0 - abs(dot(n, normalize(-vP))); float edge = smoothstep(0.25, 1.0, f); float shine = gl_FrontFacing ? smoothstep(0.9, 1.0, dot(n, normalize(vec3(-0.35, 0.62, 0.7)))) : 0.0; vec3 c = mix(vec3(0.62, 0.86, 0.9), vec3(0.2, 0.5, 0.58), edge); gl_FragColor = vec4(mix(c, vec3(1.0), shine), 0.13 + edge * 0.5 + shine * 0.75); }',
});

export function makeCapsule(u: number) {
  const capsule = new Group();
  const red = new MeshStandardMaterial({ color: '#ff5a36', emissive: '#ff4a22', emissiveIntensity: 0.55, roughness: 0.25 });
  const body = new Mesh(new CapsuleGeometry(u * 0.5, u * 1.15, 8, 20), red);
  const band = new Mesh(new CylinderGeometry(u * 0.54, u * 0.54, u * 0.5, 20), new MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.45, roughness: 0.3 }));
  body.rotation.x = band.rotation.x = Math.PI / 2;
  capsule.add(body, band);
  for (const e of [-1, 1]) { const felt = new Mesh(new TorusGeometry(u * 0.52, u * 0.07, 8, 20), new MeshStandardMaterial({ color: '#22333b' })); felt.position.z = e * u * 0.62; capsule.add(felt); }
  return capsule;
}
