import {
  BoxGeometry, BufferAttribute, CanvasTexture, CapsuleGeometry, Color, CylinderGeometry, Group, LatheGeometry, Mesh, MeshStandardMaterial, SphereGeometry, SRGBColorSpace,
  TorusGeometry, Vector2, type BufferGeometry, type MeshStandardMaterialParameters, type Object3D, type Texture,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** The workshop: materials, furniture, people and robots, all measured in tenths of the height of the room. */
export type Mat = MeshStandardMaterial;

/** Draw a small picture for a surface. */
export function picture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): Texture {
  const el = document.createElement('canvas');
  el.width = w; el.height = h;
  draw(el.getContext('2d')!);
  const t = new CanvasTexture(el);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Light collects in the middle of a surface and corners stay darker; `sides` are top, right, bottom and left. */
export function corners(c: CanvasRenderingContext2D, sides: [number, number, number, number], reach = 0.3) {
  const { width: w, height: h } = c.canvas;
  const at = [[0, 0, 0, h * reach], [w, 0, w - w * reach, 0], [0, h, 0, h - h * reach], [0, 0, w * reach, 0]];
  sides.forEach((dark, i) => {
    if (!dark) return;
    const g = c.createLinearGradient(...(at[i] as [number, number, number, number]));
    g.addColorStop(0, `rgba(18,40,50,${dark})`);
    g.addColorStop(0.35, `rgba(18,40,50,${dark * 0.38})`);
    g.addColorStop(1, 'rgba(18,40,50,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  });
}

/** The colour of a room with the lights off, how much of it covers the furniture, and how much light is lost. */
export const NIGHT = new Color('#3d6478');
export const OFF = { tint: 0.62, loss: 0.5 };

/** Something that stands on the floor and keeps the light from it: where, and how far it reaches to both sides. */
export interface Print { x: number; z: number; w: number; d: number; dark: number }

export interface Person { p: Group; arms: [Group, Group]; head: Group }
interface Looks { skin: string; hair: string; top: string; legs?: string; coat?: boolean; style?: 'short' | 'bun' | 'long' | 'scarf' | 'cap'; steth?: boolean; turn?: number }

export function kit(g: Group, u: number, mats: Mat[]) {
  const cache = new Map<string, Mat>();
  /** The same colour is the same material, unless it has a life of its own (`more`). */
  const mat = (color: string, more?: MeshStandardMaterialParameters): Mat => {
    const known = !more && cache.get(color);
    if (known) return known;
    const m = new MeshStandardMaterial({ color, roughness: 0.62, metalness: 0, ...more });
    m.userData.base = new Color(color);
    m.userData.glow = more?.emissiveIntensity ?? 0;
    mats.push(m);
    if (!more) { cache.set(color, m); matt.add(m); }
    return m;
  };
  /**
   * Everything matt in the room is drawn with this one material: the colour is in the shape itself. That saves a phone
   * most of the work. The room can still go dark, with `dim`.
   */
  const plain = new MeshStandardMaterial({ vertexColors: true, roughness: 0.62 });
  const dim = { value: 0 };
  plain.userData.dim = dim;
  plain.onBeforeCompile = (s) => {
    s.uniforms.dim = dim;
    s.uniforms.night = { value: NIGHT };
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float dim; uniform vec3 night;')
      .replace('#include <color_fragment>', `#include <color_fragment>
      diffuseColor.rgb = mix(diffuseColor.rgb, night, dim * ${OFF.tint.toFixed(2)}) * (1.0 - dim * ${OFF.loss.toFixed(2)});`);
  };
  mats.push(plain);
  const matt = new Set<Mat>();
  const light = (color: string, glow = 0.6) => mat(color, { emissive: color, emissiveIntensity: glow, roughness: 0.4 });
  const add = (geo: BufferGeometry, m: Mat, x: number, y: number, z: number, parent: Object3D = g) => {
    const o = new Mesh(geo, m);
    o.position.set(x * u, y * u, z * u);
    o.castShadow = o.receiveShadow = true;
    parent.add(o);
    return o;
  };
  /** Something that moves by itself stays its own mesh; everything else is joined into a few. */
  const live = <T extends Object3D>(o: T): T => { o.userData.live = true; return o; };
  const box = (x: number, y: number, z: number, r = 0.09) => {
    const least = Math.min(x, y, z);
    return least < 0.28 ? new BoxGeometry(x * u, y * u, z * u) : new RoundedBoxGeometry(x * u, y * u, z * u, 2, Math.min(r, least * 0.45) * u);
  };
  const ball = (r: number, detail = 20) => new SphereGeometry(r * u, detail, Math.round(detail * 0.7));
  const pole = (top: number, bottom: number, h: number, n = 20) => new CylinderGeometry(top * u, bottom * u, h * u, n);
  const pill = (r: number, h: number) => new CapsuleGeometry(r * u, h * u, 5, 12);
  const ring = (r: number, thick: number, arc = Math.PI * 2, n = 32) => new TorusGeometry(r * u, thick * u, 8, n, arc);
  const turned = (line: [number, number][], n = 24) => new LatheGeometry(line.map(([r, y]) => new Vector2(r * u, y * u)), n);
  const group = (x: number, y: number, z: number, parent: Object3D = g) => { const o = new Group(); o.position.set(x * u, y * u, z * u); parent.add(o); return o; };

  /** Shadows right under things. They are painted into the floor, which costs nothing and makes everything stand firmly. */
  const prints: Print[] = [];
  const print = (x: number, z: number, w: number, d: number, dark = 0.4) => { prints.push({ x, z, w, d, dark }); };

  /** Everybody in the room, so that they can breathe, blink and look around. The furniture moves `head`; life moves `neck`. */
  const cast: { p: Group; neck: Group; eyes: Group; size: number; turn: number; robot: boolean }[] = [];
  function life(t: number, gaze: number) {
    cast.forEach((c, i) => {
      const own = i * 1.7;
      c.p.scale.y = c.size * (1 + Math.sin(t * (c.robot ? 2.6 : 1.7) + own) * 0.012);
      c.neck.rotation.z = Math.sin(t * 0.8 + own) * 0.045;
      c.neck.rotation.y = Math.max(-0.6, Math.min(0.6, gaze * 0.55 - c.turn * Math.abs(gaze) * 0.5 + Math.sin(t * 0.37 + own * 2) * 0.16));
      const blink = (t * 0.27 + i * 0.37) % 1;
      c.eyes.scale.y = blink > 0.965 ? 0.12 : 1;
    });
  }

  function person(x: number, z: number, l: Looks): Person {
    const p = group(x, 0, z);
    p.rotation.y = l.turn ?? 0;
    print(x, z, 1.15, 0.8, 0.5);
    const skin = mat(l.skin), top = mat(l.top), legs = mat(l.legs ?? '#33495a'), hair = mat(l.hair), dark = mat('#22333b');
    for (const s of [-1, 1]) {
      add(pill(0.27, 1.05), legs, s * 0.31, 0.95, 0, p);
      add(box(0.46, 0.3, 0.78, 0.14), dark, s * 0.32, 0.16, 0.12, p);
    }
    const body = add(turned(l.coat ? [[0, 0.95], [0.86, 0.95], [0.8, 1.6], [0.68, 2.3], [0.74, 2.85], [0.62, 3.2], [0.3, 3.4], [0, 3.42]] : [[0, 1.4], [0.6, 1.4], [0.62, 1.9], [0.6, 2.3], [0.72, 2.85], [0.6, 3.2], [0.3, 3.4], [0, 3.42]]), top, 0, 0, 0, p);
    body.scale.z = 0.74;
    if (l.coat) {
      // the shirt under an open coat
      const shirt = add(box(0.34, 1.0, 0.1), mat('#7db7d8'), 0, 2.72, 0.5, p);
      shirt.rotation.x = -0.05;
      // lapels, buttons and two pockets
      for (const s of [-1, 1]) {
        const lapel = add(box(0.15, 0.85, 0.06), mat('#dfe9ea'), s * 0.23, 2.76, 0.53, p);
        lapel.rotation.set(-0.05, 0, s * 0.2);
        add(box(0.34, 0.3, 0.05), mat('#dfe9ea'), s * 0.4, 1.55, 0.53, p).rotation.y = s * 0.35;
      }
      add(box(0.05, 1.15, 0.04), mat('#c4d2d5'), 0, 1.62, 0.615, p);
    }
    if (l.steth) {
      const s = add(ring(0.34, 0.055, Math.PI), dark, 0, 2.92, 0.5, p);
      s.rotation.set(-0.12, 0, Math.PI);
      add(ball(0.12, 10), mat('#c9d6da'), 0, 2.5, 0.6, p);
    }
    // the pass that everybody in a hospital wears
    if (l.style !== 'cap') {
      const pass = add(box(0.24, 0.32, 0.04), mat('#ffffff'), -0.34, 2.42, 0.5, p);
      pass.rotation.y = -0.4;
      add(box(0.24, 0.1, 0.05), mat('#ff5a36'), -0.34, 2.54, 0.505, p).rotation.y = -0.4;
    }
    add(pole(0.2, 0.22, 0.4, 12), skin, 0, 3.5, 0, p);
    const neck = group(0, 4.1, 0, p);
    const head = group(0, 0, 0, neck);
    const eyes = group(0, 0.04, 0, head);
    cast.push({ p, neck, eyes, size: 1, turn: l.turn ?? 0, robot: false });
    add(ball(0.6, 24), skin, 0, 0, 0, head).scale.set(0.96, 1.06, 0.96);
    const blush = mat(`#${new Color(l.skin).lerp(new Color('#ff5a4a'), 0.17).getHexString()}`);
    add(ball(0.07, 10), blush, 0, -0.06, 0.6, head);
    for (const s of [-1, 1]) {
      add(ball(0.095, 12), dark, s * 0.21, 0, 0.555, eyes);
      add(ball(0.032, 6), mat('#ffffff'), s * 0.21 + 0.035, 0.04, 0.635, eyes);
      add(box(0.19, 0.045, 0.05), hair, s * 0.22, 0.2, 0.55, head).rotation.z = -s * 0.12;
      add(ball(0.1, 10), blush, s * 0.33, -0.13, 0.475, head).scale.z = 0.35;
      if (l.style !== 'scarf' && l.style !== 'long') add(ball(0.13, 10), skin, s * 0.58, -0.02, 0, head);
    }
    const smile = add(ring(0.17, 0.035, Math.PI * 0.8, 12), mat('#8c3f33'), 0, -0.14, 0.56, head);
    smile.rotation.z = Math.PI * 1.1;
    const cap = (r: number, part: number, tilt: number, m = hair) => {
      const h = add(new SphereGeometry(r * u, 24, 14, 0, Math.PI * 2, 0, Math.PI * part), m, 0, 0.05, -0.04, head);
      h.rotation.x = tilt;
      return h;
    };
    if (l.style === 'scarf') {
      cap(0.69, 0.62, -0.75);
      add(turned([[0.5, 0], [0.62, -0.4], [0.7, -0.75], [0, -0.8]]), hair, 0, -0.25, -0.02, head).scale.z = 0.8;
    } else if (l.style === 'cap') {
      cap(0.66, 0.42, -0.1);
      add(pole(0.5, 0.5, 0.07), hair, 0, 0.22, 0.36, head).scale.set(1, 1, 0.9);
      add(box(0.3, 0.2, 0.08), mat('#ffcf4a'), 0, 0.42, 0.58, head);
    } else {
      cap(0.655, 0.5, -0.55);
      // a parting: hair falls to one side
      const fringe = add(ball(0.32, 14), hair, 0.17, 0.42, 0.33, head);
      fringe.scale.set(1.15, 0.5, 0.62);
      fringe.rotation.z = -0.35;
      if (l.style === 'bun') add(ball(0.3, 14), hair, 0, 0.62, -0.35, head);
      if (l.style === 'long') add(box(1.16, 1.25, 0.5, 0.22), hair, 0, -0.32, -0.36, head);
    }
    const arms = [-1, 1].map((s) => {
      const a = group(s * 0.68, 3.02, 0, p);
      a.rotation.z = s * 0.16;
      add(pill(0.2, 0.95), top, 0, -0.6, 0, a);
      add(pole(0.225, 0.225, 0.16, 12), l.coat ? mat('#dfe9ea') : skin, 0, -1.12, 0, a);
      add(ball(0.2, 12), skin, 0, -1.32, 0, a);
      return a;
    }) as [Group, Group];
    return { p, arms, head };
  }

  /** The AI at work is always a small robot, so that it is never mistaken for a person. */
  function robot(x: number, z: number, color: string, size = 1, y = 0): Person & { face: Mat } {
    const p = group(x, y, z);
    p.scale.setScalar(size);
    print(x, z, 1.2 * size, 0.9 * size, 0.42);
    const shell = mat('#f4f8f9'), tint = mat(color), dark = mat('#1d3039');
    const face = light('#7df3ff', 0.9);
    add(pole(0.62, 0.78, 0.35), tint, 0, 0.18, 0, p);
    add(pole(0.2, 0.2, 0.4, 12), dark, 0, 0.5, 0, p);
    add(turned([[0, 0.65], [0.62, 0.65], [0.86, 1.1], [0.88, 1.7], [0.66, 2.15], [0, 2.25]]), shell, 0, 0, 0, p);
    add(turned([[0.875, 1.2], [0.9, 1.42], [0.895, 1.62]]), tint, 0, 0, 0, p);
    add(ball(0.17, 12), face, 0, 1.86, 0.72, p).scale.z = 0.5;
    const neck = group(0, 2.95, 0, p);
    const head = group(0, 0, 0, neck);
    const eyes = group(0, 0.03, 0, head);
    cast.push({ p, neck, eyes, size, turn: 0, robot: true });
    add(box(1.7, 1.25, 1.2, 0.42), shell, 0, 0, 0, head);
    add(box(1.36, 0.82, 0.2, 0.09), dark, 0, 0, 0.55, head);
    for (const s of [-1, 1]) {
      add(ball(0.15, 12), face, s * 0.32, 0, 0.63, eyes).scale.z = 0.5;
      add(pole(0.2, 0.2, 0.2, 14), tint, s * 0.9, 0, 0, head).rotation.z = Math.PI / 2;
    }
    add(pole(0.05, 0.05, 0.45, 8), dark, 0, 0.8, 0, head);
    add(ball(0.15, 12), tint, 0, 1.08, 0, head);
    const arms = [-1, 1].map((s) => {
      const a = group(s * 0.92, 1.8, 0, p);
      a.rotation.z = s * 0.25;
      add(pill(0.16, 0.65), shell, 0, -0.42, 0, a);
      add(ball(0.22, 12), tint, 0, -0.95, 0, a);
      return a;
    }) as [Group, Group];
    return { p, arms, head, face };
  }

  function desk(x: number, z: number, len: number, deep = 1.8, high = 2.1) {
    print(x, z, len * 0.56, deep * 0.75, 0.34);
    add(box(len, 0.22, deep), mat('#dcb98c'), x, high, z);
    for (const s of [-1, 1]) add(box(0.2, high - 0.1, deep * 0.86), mat('#ffffff'), x + s * (len / 2 - 0.25), (high - 0.1) / 2, z);
    add(box(len + 0.04, 0.07, deep + 0.04), mat('#b98f61'), x, high - 0.1, z);
    add(box(len - 0.6, (high - 0.1) * 0.5, 0.12), mat('#eef4f4'), x, high * 0.68, z - deep * 0.3);
  }
  function screen(x: number, y: number, z: number, wide: number, high: number, color: string, turn = 0) {
    const s = group(x, y, z);
    s.rotation.y = turn;
    add(box(wide, high, 0.16, 0.07), mat('#22333b'), 0, 0, 0, s);
    const m = light(color, 0.45);
    add(box(wide - 0.26, high - 0.26, 0.05), m, 0, 0, 0.09, s);
    for (let i = 0; i < 3; i++) add(box((wide - 0.8) * [1, 0.7, 0.45][i], 0.1, 0.03), mat('#2b5866'), -(wide - 0.8) * (1 - [1, 0.7, 0.45][i]) / 2, high * 0.22 - i * high * 0.22, 0.13, s);
    add(box(0.25, 0.5, 0.12), mat('#7e949c'), 0, -high / 2 - 0.2, -0.05, s);
    add(box(1, 0.09, 0.6), mat('#7e949c'), 0, -high / 2 - 0.42, 0, s);
    return m;
  }
  function plant(x: number, z: number, size = 1) {
    const p = group(x, 0, z);
    p.scale.setScalar(size);
    print(x, z, 1.1 * size, 0.8 * size, 0.42);
    add(turned([[0, 0], [0.5, 0], [0.72, 1.15], [0.6, 1.15], [0.55, 0.95], [0, 0.95]]), mat('#f0f3f1'), 0, 0, 0, p);
    const greens = [mat('#2f8053'), mat('#4fa66b'), mat('#7cc486')];
    add(pole(0.56, 0.56, 0.05, 20), mat('#5b4331'), 0, 1.02, 0, p);
    for (let i = 0; i < 13; i++) {
      const a = i * 2.4, up = 0.18 + (i % 4) * 0.22;
      const leaf = group(0, 1, 0, p);
      leaf.rotation.set(0, a, 0);
      const blade = add(ball(0.5, 12), greens[i % 3], Math.sin(up) * 1.05, Math.cos(up) * 1.2, 0, leaf);
      blade.scale.set(0.34, 1.75, 0.13);
      blade.rotation.z = -up;
    }
  }
  /** A window: the sky, with the town outside. */
  function windowAt(x: number, y: number, z: number, w: number, h: number) {
    const sky = picture(256, Math.round((256 * h) / w), (c) => {
      const { width: W, height: H } = c.canvas;
      const s = c.createLinearGradient(0, 0, 0, H);
      s.addColorStop(0, '#123b4c'); s.addColorStop(0.5, '#4f7a8a'); s.addColorStop(0.72, '#f0a486'); s.addColorStop(1, '#ffd2a6');
      c.fillStyle = s; c.fillRect(0, 0, W, H);
      c.fillStyle = '#fff6df';
      c.beginPath(); c.arc(W * 0.78, H * 0.24, H * 0.09, 0, 7); c.fill();
      for (let i = 0; i < 16; i++) c.fillRect((i * 73) % W, (i * 29) % (H * 0.42), 1.6, 1.6);
      // the town, with the lights on
      for (let i = 0; i < 9; i++) {
        const top = H * (0.5 + ((i * 7) % 5) * 0.07), x = (i * W) / 9;
        c.fillStyle = i % 2 ? '#1d4353' : '#28566a'; c.fillRect(x, top, W / 9 - 2, H);
        c.fillStyle = '#ffd58c';
        for (let q = 0; q < 8; q++) if ((i * 5 + q * 3) % 4 < 2) c.fillRect(x + 5 + (q % 2) * 11, top + 6 + (q >> 1) * 10, 5, 5);
      }
    });
    add(box(w + 0.5, h + 0.5, 0.24), mat('#ffffff'), x, y, z);
    add(new BoxGeometry(w * u, h * u, 0.06 * u), mat('#ffffff', { map: sky, emissiveMap: sky, emissive: '#ffffff', emissiveIntensity: 0.55 }), x, y, z + 0.12).receiveShadow = false;
    add(box(0.14, h, 0.13), mat('#ffffff'), x, y, z + 0.18);
    add(box(w + 0.9, 0.18, 0.7), mat('#ffffff'), x, y - h / 2 - 0.2, z + 0.25);
  }
  /** A picture on the wall that has its own light, in a frame. */
  function framed(x: number, y: number, z: number, w: number, h: number, frame: string, draw: (c: CanvasRenderingContext2D) => void, glow = 0.35) {
    const map = picture(256, Math.round((256 * h) / w), draw);
    add(box(w + 0.3, h + 0.3, 0.18, 0.08), mat(frame), x, y, z + 0.09);
    const o = add(new BoxGeometry(w * u, h * u, 0.04 * u), mat('#ffffff', { map, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: glow }), x, y, z + 0.2);
    o.castShadow = o.receiveShadow = false;
  }
  function clock(x: number, y: number, z: number) {
    for (const [r, deep, color] of [[0.82, 0.2, '#22333b'], [0.7, 0.26, '#ffffff']] as const) add(pole(r, r, deep, 32), mat(color), x, y, z + 0.1).rotation.x = Math.PI / 2;
    for (const [len, turn] of [[0.32, 1.1], [0.5, -0.5]]) add(box(0.08, len, 0.04), mat('#22333b'), x + Math.sin(turn) * len * 0.45, y + Math.cos(turn) * len * 0.45, z + 0.26).rotation.z = -turn;
    add(ball(0.07, 8), mat('#ff5a36'), x, y, z + 0.28);
  }
  /** Join what never moves, so that a whole room is drawn in a few strokes. */
  function join(o: Object3D) {
    // what throws a shadow and what does not are joined apart
    const by = new Map<string, Mesh[]>(), kinds = new Map<string, Mat>();
    for (const c of [...o.children]) {
      const m = c as Mesh;
      const kind = matt.has(m.material as Mat) ? plain : (m.material as Mat);
      const key = m.isMesh ? `${kind.uuid}${m.castShadow}` : '';
      if (m.isMesh && !m.userData.live) { kinds.set(key, kind); by.set(key, [...(by.get(key) ?? []), m]); }
      else if (!m.isMesh) join(c);
    }
    by.forEach((list, key) => {
      const m = kinds.get(key)!;
      if (list.length < 2 && m !== plain) return;
      const geos = list.map((x) => {
        x.updateMatrix();
        const q = x.geometry.index ? x.geometry.toNonIndexed() : x.geometry;
        if (!m.map) q.deleteAttribute('uv');
        if (m === plain) {
          const n = q.getAttribute('position').count, c = (x.material as Mat).color, rgb = new Float32Array(n * 3);
          for (let i = 0; i < n; i++) c.toArray(rgb, i * 3);
          q.setAttribute('color', new BufferAttribute(rgb, 3));
        }
        return q.applyMatrix4(x.matrix);
      });
      const one = new Mesh(mergeGeometries(geos), m);
      one.castShadow = list[0].castShadow;
      one.receiveShadow = list.some((x) => x.receiveShadow);
      one.renderOrder = list[0].renderOrder;
      list.forEach((x) => { o.remove(x); x.geometry.dispose(); });
      geos.forEach((q) => q.dispose());
      o.add(one);
    });
  }
  return { u, g, mat, light, add, live, box, ball, pole, pill, ring, turned, group, person, robot, desk, screen, plant, windowAt, framed, clock, print, prints, join, life };
}
export type Kit = ReturnType<typeof kit>;
