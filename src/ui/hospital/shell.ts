import {
  CapsuleGeometry, CylinderGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial, Path, PlaneGeometry, ShaderMaterial, Shape, ShapeGeometry, TorusGeometry, Vector3,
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
  const shade = (sides: [number, number, number, number], reach?: number) => picture(128, 128, (c) => { c.fillStyle = '#fff'; c.fillRect(0, 0, 128, 128); corners(c, sides, reach); });
  const color = ROOM_COLORS[r.id] ?? '#5a6c7c';
  // hospital corridors are painted in two halves, with a rail to hold on to: the colour of the department below, white above
  const low = r.h * 0.36;
  const wall = '#f7faf8';
  for (const [w, x, z, ry] of [[r.w, 0, -d, 0], [d, -r.w / 2, -d / 2, Math.PI / 2], [d, r.w / 2, -d / 2, -Math.PI / 2]]) {
    const out = new Vector3(ry > 0 ? 1 : ry < 0 ? -1 : 0, 0, ry ? 0 : 1).multiplyScalar(0.6);
    flat(w, r.h, wall, shade([0.3, 0.2, 0, 0.2]), x, r.h / 2, z, 0, ry, 0.85, hole && ry ? pierced(w, r.h, hole, Math.sign(ry)) : undefined);
    flat(w, low, color, shade([0, 0.28, 0.4, 0.28]), x + out.x, low / 2, z + out.z, 0, ry, 0.6);
    const long = w / u;
    const rail = k.add(ry ? k.box(0.24, 0.34, long) : k.box(long, 0.34, 0.24), k.mat('#ffffff'), (x + out.x) / u, low / u, (z + out.z) / u);
    rail.castShadow = false;
    const skirt = k.add(ry ? k.box(0.16, 0.45, long) : k.box(long, 0.45, 0.16), k.mat('#ffffff'), (x + out.x) / u, 0.22, (z + out.z) / u);
    skirt.castShadow = false;
  }
  // a shiny floor of tiles, with the line in it that leads the way
  const cols = Math.round(r.w / (u * 1.9)), rows = Math.round(d / (u * 1.9));
  const floor = picture(Math.min(1024, cols * 40), rows * 40, (c) => {
    const { width: W, height: H } = c.canvas;
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) { c.fillStyle = (i + j) % 2 ? '#e9f0ee' : '#dbe5e3'; c.fillRect((i * W) / cols, (j * H) / rows, W / cols + 1, H / rows + 1); }
    c.fillStyle = color; c.fillRect(0, H * 0.83, W, H * 0.055);
    corners(c, [0.42, 0.3, 0, 0.3], 0.35);
  });
  flat(r.w, d, '#ffffff', floor, 0, 0, -d / 2, -Math.PI / 2, 0, 0.28);
  flat(r.w, d, '#eef3f2', shade([0, 0.2, 0.3, 0.2]), 0, r.h, -d / 2, Math.PI / 2);
  const X = r.w / 2 / u;
  const act = furnish(r.id, k, X, -d / u);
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
