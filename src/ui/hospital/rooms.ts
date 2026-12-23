import { AdditiveBlending, Color, DoubleSide, ExtrudeGeometry, Group, Matrix4, Quaternion, Shape, SphereGeometry, Vector3 } from 'three';
import type { TripEnd } from '../../core/types';
import { picture, type Kit, type Mat } from './kit';

/** What the furniture knows about the question: which specialist it goes to, and how it ends if it ends in this room. */
export interface News { helper?: string; end?: TripEnd }
/** Moves the furniture, `s` seconds after the question arrived. */
export type Act = (s: number, news: News) => void;

/** The five specialists, in the order of their desks. Their colours come back on the signpost. */
export const HELPERS: [id: string, color: string][] = [['knowledge', '#2f6cc4'], ['workflow', '#d5573b'], ['analytics', '#2f9d62'], ['documents', '#8b4a92'], ['forecast', '#c98a12']];

export const ease = (t: number) => 1 - (1 - t) ** 3;
export const clamp = (t: number) => Math.min(1, Math.max(0, t));
const pulse = (s: number, at = 0, len = 0.7) => Math.sin(clamp((s - at) / len) * Math.PI);
/** Up, and stays there a while, and down again. */
const hold = (s: number, at: number, till: number, soft = 0.4) => ease(clamp((s - at) / soft)) * (1 - ease(clamp((s - till) / soft)));
const tint = (m: Mat, color: string) => { (m.userData.base as Color).set(color); m.emissive.set(color); };

/** Fill the room. `X` is half its width and `Z` its back wall, in tenths of its height. */
export function furnish(id: string, k: Kit, X: number, Z: number): Act {
  const { u, g, mat, light, add, live, box, ball, pole, ring, turned, group, person, robot, desk, screen, plant, windowAt, framed, clock, print } = k;
  const white = mat('#ffffff'), wood = mat('#dcb98c'), dark = mat('#22333b'), steel = mat('#a9bac0', { metalness: 0.55, roughness: 0.32 }), paper = mat('#fbfdfd');
  const wide = X > 16;

  switch (id) {
    case 'people': {
      windowAt(-X * 0.56, 6.1, Z + 0.15, Math.min(X * 0.62, 9), 3);
      plant(-X * 0.88, Z * 0.76, 1.15);
      plant(X * 0.9, Z * 0.8, 1.3);
      const doctor = person(-X * 0.66, Z * 0.42, { top: '#ffffff', coat: true, steth: true, skin: '#8a5a3c', hair: '#2a1c16', turn: 0.35 });
      const nurse = person(-X * 0.24, Z * 0.36, { top: '#2f9bb5', legs: '#24788d', skin: '#eebf9e', hair: '#8a4f27', style: 'bun', steth: true, turn: 0.25 });
      const manager = person(X * 0.74, Z * 0.44, { top: '#e3a52c', skin: '#c98d64', hair: '#33231b', style: 'long', turn: -0.35 });
      const at = X * 0.26;
      // a round rug, a clock and the picture that hangs in every hospital
      add(pole(1.9, 1.9, 0.05, 40), mat('#ffd9a0'), -X * 0.44, 0.03, Z * 0.42).scale.x = 1.5;
      add(pole(1.6, 1.6, 0.06, 40), mat('#ff8a66'), -X * 0.44, 0.035, Z * 0.42).scale.x = 1.55;
      clock(X * 0.68, 6.1, Z + 0.1);
      framed(X * 0.4, 5.9, Z + 0.1, 2.5, 2, '#fffaf2', (c) => {
        const { width: W, height: H } = c.canvas;
        c.fillStyle = '#ff5a36'; c.fillRect(0, 0, W, H);
        c.fillStyle = '#fff6ec';
        c.beginPath(); c.moveTo(W / 2, H * 0.84); c.bezierCurveTo(W * 0.1, H * 0.52, W * 0.24, H * 0.1, W / 2, H * 0.34); c.bezierCurveTo(W * 0.76, H * 0.1, W * 0.9, H * 0.52, W / 2, H * 0.84); c.fill();
        c.strokeStyle = '#d5371f'; c.lineWidth = H * 0.05; c.lineJoin = 'round';
        c.beginPath(); [[0.26, 0.5], [0.42, 0.5], [0.47, 0.34], [0.54, 0.66], [0.59, 0.5], [0.74, 0.5]].forEach(([x, y]) => c.lineTo(x * W, y * H)); c.stroke();
      });
      desk(at, Z * 0.32, Math.min(X * 0.58, 7));
      const lit = screen(at, 3.45, Z * 0.34, 2.5, 1.6, '#9adcff', -0.12);
      add(box(1.5, 0.08, 0.5), white, at - 0.1, 2.26, Z * 0.32 + 0.55);
      add(pole(0.2, 0.17, 0.42, 14), mat('#d5573b'), at + 1.75, 2.42, Z * 0.32 + 0.3);
      return (s) => {
        // the nurse asks: one arm up, and the others turn to look
        const ask = hold(s, 0.05, 1.5);
        nurse.arms[1].rotation.z = 0.16 + ask * 2.45;
        nurse.p.position.y = pulse(s, 0.05, 0.4) * u * 0.5;
        doctor.head.rotation.y = ask * 0.5;
        manager.head.rotation.y = -ask * 0.5;
        lit.userData.glow = 0.45 + pulse(s, 0.2, 1.4) * 0.6;
      };
    }

    case 'door': {
      // a wall across the room with a glass door in it, that only opens for whoever may come in
      const z = Z * 0.5;
      const side = X - 2.75;
      for (const s of [-1, 1]) {
        add(box(side, 6, 0.35, 0.05), mat('#e9d5ec'), s * (2.75 + side / 2), 3, z);
        add(box(side, 1.1, 0.06), mat('#8b4a92'), s * (2.75 + side / 2), 2.1, z + 0.2);
        add(box(0.3, 5.7, 0.55), dark, s * 2.75, 2.85, z);
      }
      add(box(6.2, 0.75, 0.8), dark, 0, 5.95, z);
      add(box(5.2, 0.07, 2.2), mat('#5d2f63'), 0, 0.03, z + 1.7);
      add(box(4.7, 0.08, 1.7), mat('#8b4a92'), 0, 0.035, z + 1.7);
      // a camera looks at whoever comes
      add(box(0.9, 0.5, 0.5, 0.12), white, X * 0.36, 5.45, z + 0.5).rotation.set(0.25, -0.5, 0);
      add(pole(0.17, 0.17, 0.12, 14), dark, X * 0.36 - 0.24, 5.33, z + 0.8).rotation.set(1.8, 0, 0.4);
      const glass = mat('#a9e0ea', { transparent: true, opacity: 0.42, roughness: 0.06, metalness: 0.1 });
      const doors = [-1, 1].map((s) => {
        const d = live(group(s * 1.3, 0, z));
        add(box(2.5, 5.4, 0.12), glass, 0, 2.8, 0, d).castShadow = false;
        for (const [w, h, x, y] of [[2.5, 0.16, 0, 5.46], [2.5, 0.24, 0, 0.16], [0.14, 5.4, 1.2, 2.8], [0.14, 5.4, -1.2, 2.8]]) add(box(w, h, 0.18), steel, x, y, 0, d);
        add(box(0.1, 1.3, 0.3), dark, -s * 0.95, 2.7, 0.1, d);
        return d;
      });
      const lamp = light('#ffcf4a', 0.6);
      add(box(2.2, 0.3, 0.2), lamp, 0, 5.95, z + 0.42);
      // what this door is for: a shield
      const s = new Shape();
      s.moveTo(0, 1); s.quadraticCurveTo(0.45, 0.72, 0.85, 0.7); s.quadraticCurveTo(0.9, -0.55, 0, -1); s.quadraticCurveTo(-0.9, -0.55, -0.85, 0.7); s.quadraticCurveTo(-0.45, 0.72, 0, 1);
      const shield = add(new ExtrudeGeometry(s, { depth: 0.2, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2 }), mat('#ffcf4a', { roughness: 0.35 }), -X * 0.74, 4.5, z + 0.25);
      shield.scale.setScalar(u * 0.92);
      const guard = person(X * 0.62, Z * 0.26, { top: '#24444f', skin: '#d9a27c', hair: '#1c3540', style: 'cap', turn: -0.3 });
      // the reader for the pass
      add(pole(0.55, 0.65, 0.2), dark, -X * 0.5, 0.1, Z * 0.24);
      print(-X * 0.5, Z * 0.24, 1, 0.7);
      add(box(0.45, 2.4, 0.4), steel, -X * 0.5, 1.3, Z * 0.24);
      const reader = screen(-X * 0.5, 3, Z * 0.24, 1.5, 1.15, '#b7f0d8', 0.2);
      if (wide) { plant(-X * 0.9, Z * 0.3, 1.2); plant(X * 0.9, Z * 0.3, 1.2); }
      return (t, { end }) => {
        const no = end === 'refused';
        const open = no ? 0 : hold(t, 0.1, 2.4, 0.55);
        // a refused question makes the door shake, not open
        const shake = no ? Math.sin(t * 38) * (1 - clamp(t / 0.5)) * 0.1 : 0;
        doors.forEach((d, i) => { d.position.x = ((i ? 1 : -1) * (1.3 + open * 2.35) + shake) * u; });
        const sign = no ? '#ff4b3a' : t < 90 || end ? '#48d597' : '#ffcf4a';
        tint(lamp, sign); tint(reader, sign);
        lamp.userData.glow = 0.6 + (no ? 0.5 : open * 0.4);
        guard.arms[0].rotation.x = no ? -ease(clamp(t / 0.35)) * 1.5 : 0;
        guard.arms[1].rotation.z = 0.16 + (no ? 0 : open * 1.1);
      };
    }

    case 'router': {
      // a signpost with one arm for every specialist; they turn, and the right one lights up
      const post = group(0, 0, Z * 0.36);
      add(pole(0.17, 0.17, 6.9, 14), dark, 0, 3.45, 0, post);
      add(ball(0.32, 16), steel, 0, 7, 0, post);
      add(turned([[0, 0], [1.5, 0], [1.45, 0.25], [0.5, 0.45], [0.2, 0.9], [0, 0.9]]), steel, 0, 0, 0, post);
      print(0, Z * 0.36, 2.1, 1.3);
      // the coloured lines on the floor that lead to every department
      HELPERS.forEach(([, c], i) => {
        const line = group((i - 2) * 0.62, 0.02 + i * 0.002, Z * 0.36);
        line.rotation.y = (i - 2) * 0.5;
        add(box(0.34, 0.03, 4.2), mat(c), 0, 0, 2.1, line).castShadow = false;
      });
      if (!wide) framed(X * 0.62, 6, Z + 0.1, 3, 1.9, '#fffaf2', (c) => {
        // a floor plan
        const { width: W, height: H } = c.canvas;
        c.fillStyle = '#12414c'; c.fillRect(0, 0, W, H);
        HELPERS.forEach(([, ink], i) => { c.fillStyle = ink; c.fillRect(W * (0.07 + (i % 3) * 0.3), H * (i < 3 ? 0.1 : 0.62), W * 0.25, H * 0.27); });
        c.strokeStyle = '#ffffff'; c.lineWidth = H * 0.035; c.setLineDash([H * 0.07, H * 0.05]);
        c.beginPath(); c.moveTo(W * 0.07, H * 0.5); c.lineTo(W * 0.8, H * 0.5); c.lineTo(W * 0.8, H * 0.8); c.stroke();
        c.fillStyle = '#ff5a36'; c.beginPath(); c.arc(W * 0.8, H * 0.8, H * 0.09, 0, 7); c.fill();
      });
      const arrow = (s: number) => {
        const a = new Shape();
        a.moveTo(-0.35 * s, 0.33); a.lineTo(2.35 * s, 0.33); a.lineTo(3.05 * s, 0); a.lineTo(2.35 * s, -0.33); a.lineTo(-0.35 * s, -0.33); a.closePath();
        return new ExtrudeGeometry(a, { depth: 0.14, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2 });
      };
      const arms = HELPERS.map(([helper, c], i) => {
        const s = i % 2 ? -1 : 1;
        const a = live(group(0, 6.2 - i * 0.92, 0, post));
        const m = light(c, 0.05);
        add(arrow(s), m, 0, 0, 0.18, a).scale.setScalar(u);
        add(box(1.5, 0.1, 0.03), white, s * 1.15, 0, 0.4, a);
        return { a, m, helper, s };
      });
      desk(-X * 0.62, Z * 0.36, Math.min(X * 0.5, 6));
      const lit = screen(-X * 0.62, 3.45, Z * 0.38, 2.4, 1.6, '#a9ecdf', 0.2);
      // a water cooler
      add(box(1.1, 2.3, 1, 0.12), white, X * 0.38, 1.15, Z * 0.84);
      add(box(0.7, 0.5, 0.1), dark, X * 0.38, 1.6, Z * 0.84 + 0.5);
      add(turned([[0, 0], [0.42, 0], [0.46, 0.2], [0.46, 1.2], [0.3, 1.45], [0, 1.45]]), mat('#8fd6ea', { roughness: 0.12 }), X * 0.38, 2.3, Z * 0.84);
      const guide = person(X * 0.7, Z * 0.42, { top: '#0e8580', skin: '#7a4c31', hair: '#15100e', style: 'scarf', turn: -0.4 });
      plant(X * 0.91, Z * 0.82, 1.1);
      if (wide) windowAt(X * 0.5, 6.1, Z + 0.15, 9, 3);
      return (t, { helper, end }) => {
        const go = ease(clamp(t / 1.3));
        arms.forEach(({ a, m, helper: h, s }, i) => {
          a.rotation.y = t < 90 ? (i % 2 ? -1 : 1) * go * Math.PI * 2 : 0;
          const mine = !!helper && h === helper && end !== 'refused';
          const pick = mine ? ease(clamp((t - 0.7) / 0.5)) : 0;
          a.scale.setScalar(1 + pick * 0.22);
          a.position.z = pick * 0.35 * u;
          a.position.x = s * pick * 0.2 * u;
          m.userData.glow = 0.05 + pick * 0.55;
          // unsure: the arms hang down and point nowhere
          a.rotation.z = end === 'asks' ? -s * 0.4 * ease(clamp((t - 0.8) / 0.6)) : 0;
        });
        guide.arms[0].rotation.z = -0.16 - hold(t, 0.4, 2.2) * 1.4;
        lit.userData.glow = 0.45 + pulse(t, 0, 1.3) * 0.5;
      };
    }

    case 'work': {
      // five robots, each at a desk with the thing it is good at
      const span = Math.min(X * 0.88, 15), step = (span * 2) / 5, z = Z * 0.3, top = 2.02;
      const small = Math.min(1, step / 3.5);
      const five = HELPERS.map(([helper, c], i) => {
        const x = -span + step * (i + 0.5);
        desk(x, z, Math.min(step * 0.86, 4.2), 1.7, 1.9);
        add(box(Math.min(step * 0.86, 4.2) - 0.5, 0.3, 0.06), mat(c), x, 1.45, z + 0.72);
        const bot = robot(x, Z * 0.52, c, 1.12 * small, 0.35);
        // everyone has a panel in their own colour behind them
        add(box(step * 0.78, 4.1, 0.14, 0.05), mat(c), x, 4.75, Z + 0.12).castShadow = false;
        add(box(step * 0.78, 0.12, 0.2), light('#fff0cf', 0.9), x, 6.9, Z + 0.2).castShadow = false;
        const thing = live(group(x, top, z + 0.15));
        thing.scale.setScalar(small * 1.05);
        const m = mat(c);
        if (helper === 'knowledge') { // an open book of rules
          for (const s of [-1, 1]) {
            const half = group(0, 0.3, 0, thing);
            half.rotation.set(0.85, 0, s * 0.18);
            add(box(1.05, 0.1, 1.35), m, s * 0.54, 0, 0, half);
            add(box(0.96, 0.14, 1.2), paper, s * 0.51, 0.1, 0, half);
            for (let r = 0; r < 4; r++) add(box(0.66, 0.02, 0.09), steel, s * 0.52, 0.185, -0.36 + r * 0.24, half);
          }
        } else if (helper === 'workflow') { // a list of steps, ticked one by one
          const pad = group(0, 0.85, 0, thing);
          pad.rotation.x = -0.22;
          add(box(1.35, 1.7, 0.12), m, 0, 0, 0, pad);
          add(box(1.15, 1.42, 0.05), paper, 0, -0.06, 0.08, pad);
          add(box(0.5, 0.22, 0.2), steel, 0, 0.82, 0.05, pad);
          for (let r = 0; r < 3; r++) { add(box(0.22, 0.22, 0.05), mat('#2f9d62'), -0.36, 0.36 - r * 0.42, 0.12, pad); add(box(0.55, 0.09, 0.04), steel, 0.16, 0.36 - r * 0.42, 0.12, pad); }
        } else if (helper === 'analytics') { // columns of numbers
          [0.7, 1.15, 0.9, 1.6].forEach((h, b) => add(box(0.32, h, 0.4), b === 3 ? m : mat('#8fd0ae'), -0.6 + b * 0.4, h / 2 + 0.1, 0, thing));
          add(box(1.75, 0.1, 0.6), dark, 0, 0.05, 0, thing);
        } else if (helper === 'documents') { // a letter, and a lens to read it with
          const page = group(-0.12, 0.85, 0, thing);
          page.rotation.set(-0.2, 0.15, 0);
          add(box(1.2, 1.6, 0.06), paper, 0, 0, 0, page);
          for (let r = 0; r < 5; r++) add(box(r === 4 ? 0.45 : 0.85, 0.07, 0.03), r === 2 ? mat('#ffcf4a') : steel, r === 4 ? -0.2 : 0, 0.5 - r * 0.25, 0.05, page);
          add(ring(0.36, 0.07), m, 0.4, 0.75, 0.38, thing);
          add(pole(0.07, 0.07, 0.6, 10), m, 0.72, 0.36, 0.38, thing).rotation.z = 0.62;
        } else { // a calendar with the days to come
          const cal = group(0, 0.8, 0, thing);
          cal.rotation.x = -0.15;
          add(box(1.6, 1.55, 0.16), paper, 0, 0, 0, cal);
          add(box(1.6, 0.4, 0.2), m, 0, 0.62, 0, cal);
          for (let r = 0; r < 3; r++) for (let q = 0; q < 4; q++) add(box(0.24, 0.22, 0.05), r === 1 && q > 1 ? m : mat('#d6e2e5'), -0.52 + q * 0.35, 0.22 - r * 0.33, 0.1, cal);
        }
        // a lamp shines on whoever has the job
        const beam = mat('#000000', { transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, emissive: '#ffd873', emissiveIntensity: 1 });
        const cone = live(add(turned([[0.35, 8], [1.75 * small, 0]], 28), beam, x, 0.1, z - 0.5));
        cone.castShadow = cone.receiveShadow = false;
        return { helper, bot, thing, beam };
      });
      return (t, { helper }) => five.forEach(({ helper: h, bot, thing, beam }, i) => {
        // nobody asked yet: all five show what they have, one after the other
        const on = helper ? h === helper : true;
        const at = helper ? 0.1 : i * 0.18;
        const up = !on ? 0 : helper ? ease(clamp((t - at) / 0.5)) : pulse(t, at, 0.9);
        thing.position.y = (top + up * 0.75) * u;
        thing.rotation.y = on ? ease(clamp((t - at) / 1.1)) * Math.PI * 2 * (t < 90 ? 1 : 0) : 0;
        bot.p.position.y = (0.35 + (on ? pulse(t, at, 0.5) * 0.6 : 0)) * u;
        for (const s of [0, 1]) bot.arms[s].rotation.z = (s ? 1 : -1) * (0.25 + up * 2.1);
        bot.face.userData.glow = on ? 0.9 : 0.1;
        bot.head.rotation.x = helper && !on ? 0.28 : 0;
        beam.opacity = up * (helper ? 0.1 : 0);
      });
    }

    case 'data': {
      // the library on the left, the hospital's records in the middle, the AI model on the right
      const sw = Math.min(X * 0.74, 13), sx = -X * 0.56, sz = Z * 0.84;
      add(box(sw, 6.5, 0.2), mat('#8d6a45'), sx, 3.25, sz);
      print(sx, sz + 0.8, sw * 0.62, 1.5, 0.45);
      print(X * 0.02 + 1.45, Z * 0.6 + 0.2, 2.8, 1.7, 0.5);
      print(X * 0.7, Z * 0.42, 1.9, 1.4, 0.4);
      for (const s of [-1, 1]) add(box(0.22, 6.5, 1.35), wood, sx + (s * sw) / 2, 3.25, sz + 0.6);
      // a ladder for the highest shelf
      const ladder = group(sx + sw * 0.3, 3.1, sz + 1.75);
      ladder.rotation.x = -0.16;
      for (const s of [-1, 1]) add(box(0.14, 6.3, 0.14), mat('#ffcf4a'), s * 0.5, 0, 0, ladder);
      for (let i = 0; i < 6; i++) add(box(0.95, 0.11, 0.12), mat('#ffcf4a'), 0, -2.5 + i, 0, ladder);
      const inks = ['#2f6cc4', '#d5573b', '#c98a12', '#2f7f52', '#8b4a92', '#e9eef0'].map((c) => mat(c));
      let pulled: Group | null = null;
      for (let row = 0; row < 4; row++) add(box(sw, 0.16, 1.3), wood, sx, 0.25 + row * 2.05, sz + 0.6);
      for (let row = 0; row < 3; row++) {
        let x = sx - sw / 2 + 0.35;
        for (let i = 0; x < sx + sw / 2 - 0.5; i++) {
          const n = (i * 7 + row * 5) % 11;
          const w = 0.3 + (n % 3) * 0.07, h = 1.2 + (n % 5) * 0.1;
          if (n === 9) { x += 0.5; continue; }
          const mine: boolean = row === 1 && !pulled && x > sx - 0.4;
          const b = mine ? (pulled = live(group(x + w / 2, 0.35 + row * 2.05 + h / 2, sz + 0.62))) : g;
          const [bx, by, bz] = mine ? [0, 0, 0] : [x + w / 2, 0.35 + row * 2.05 + h / 2, sz + 0.62];
          const ink = inks[(i * 5 + row * 2) % 6];
          add(box(w, h, 0.95, 0.05), mine ? inks[1] : ink, bx, by, bz, b);
          add(box(w * 0.7, 0.12, 0.03), mat('#fff3d0'), bx, by + h * 0.25, bz + 0.49, b);
          x += w + 0.04;
        }
      }
      const lamps: Mat[] = [];
      for (const s of [0, 1]) {
        const x = X * 0.02 + s * 2.05 + 0.4, z = Z * 0.6;
        add(box(1.85, 5.6, 1.7, 0.14), mat('#2a3f49', { roughness: 0.35 }), x, 2.8, z);
        for (let i = 0; i < 6; i++) {
          add(box(1.5, 0.62, 0.08), dark, x, 0.9 + i * 0.8, z + 0.86);
          const m = light(i % 3 === 1 ? '#7fd4ff' : '#7df0c0', 0.5);
          lamps.push(m);
          add(box(0.75, 0.13, 0.06), m, x - 0.25, 0.9 + i * 0.8, z + 0.92);
          add(ball(0.09, 8), m, x + 0.5, 0.9 + i * 0.8, z + 0.92);
        }
      }
      // the AI model: a net of small points that pass signals to each other, in a globe of glass
      const mx = X * 0.7, mz = Z * 0.42;
      add(turned([[0, 0], [1.5, 0], [1.4, 0.35], [0.8, 0.75], [0.75, 1.5], [1.15, 1.95], [0, 1.95]], 32), white, mx, 0, mz);
      const halo = light('#a98bff', 0.8);
      add(ring(1.12, 0.09), halo, mx, 1.95, mz).rotation.x = Math.PI / 2;
      const net = live(group(mx, 3.7, mz));
      const spots = Array.from({ length: 14 }, (_, i) => { const y = 1 - (i + 0.5) / 7, a = i * 2.4, r = Math.sqrt(1 - y * y); return new Vector3(Math.cos(a) * r, y, Math.sin(a) * r).multiplyScalar(i % 4 === 0 ? 0.45 : 1.15); });
      const points = [light('#c9b6ff', 0.6), light('#ffffff', 0.6), light('#8d6bff', 0.6)];
      spots.forEach((p, i) => add(ball(i % 4 === 0 ? 0.24 : 0.17, 12), points[i % 3], p.x, p.y, p.z, net));
      const thread = light('#a996e8', 0.25);
      spots.forEach((p, i) => spots.slice(i + 1).forEach((q) => {
        const far = p.distanceTo(q);
        if (far > 1.2) return;
        const t = add(pole(0.035, 0.035, far, 5), thread, 0, 0, 0, net);
        t.applyMatrix4(new Matrix4().compose(p.clone().add(q).multiplyScalar(u / 2), new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), q.clone().sub(p).normalize()), new Vector3(1, 1, 1)));
      }));
      const globe = live(add(new SphereGeometry(1.62 * u, 40, 28), mat('#d9d0ff', { transparent: true, opacity: 0.24, roughness: 0.04, metalness: 0.1, depthWrite: false }), mx, 3.7, mz));
      globe.castShadow = false;
      return (t) => {
        lamps.forEach((m, i) => { m.userData.glow = 0.5 + (t < 1.8 ? Math.max(0, Math.sin(t * 15 + i * 1.7)) * 1.1 : 0); });
        if (pulled) { const out = hold(t, 0.1, 1.9); pulled.position.z = (sz + 0.62 + out * 1.1) * u; pulled.rotation.x = out * 0.35; }
        net.rotation.y = ease(clamp(t / 2.4)) * Math.PI * 1.5;
        points.forEach((m, i) => { m.userData.glow = 0.6 + (t < 2.4 ? Math.max(0, Math.sin(t * 9 - i * 2)) * 1.3 : 0); });
        halo.userData.glow = 0.8 + pulse(t, 0.2, 1.8) * 1.2;
      };
    }

    case 'safety': {
      // the answer lies on a table; a scanner goes over it, then a person looks
      const tx = -X * 0.14, tz = Z * 0.36, len = Math.min(X * 1.05, 13);
      desk(tx, tz, len, 2.6);
      const page = group(tx, 2.27, tz);
      // two X-rays on a light box: here everything is looked through
      framed(X * 0.22, 6, Z + 0.1, 4.2, 2.7, '#22333b', (c) => {
        const { width: W, height: H } = c.canvas;
        c.fillStyle = '#0d2c3a'; c.fillRect(0, 0, W, H);
        const glow = c.createRadialGradient(W * 0.27, H / 2, 0, W * 0.27, H / 2, W * 0.3);
        glow.addColorStop(0, '#2f7f98'); glow.addColorStop(1, '#12394a');
        c.fillStyle = glow; c.fillRect(W * 0.03, H * 0.05, W * 0.46, H * 0.9); c.fillStyle = '#17495c'; c.fillRect(W * 0.52, H * 0.05, W * 0.45, H * 0.9);
        c.strokeStyle = '#dff6fb'; c.lineCap = 'round'; c.lineWidth = H * 0.035;
        for (let i = 0; i < 5; i++) for (const s of [-1, 1]) { c.beginPath(); c.moveTo(W * 0.26, H * (0.2 + i * 0.13)); c.quadraticCurveTo(W * (0.26 + s * 0.2), H * (0.17 + i * 0.13), W * (0.26 + s * (0.13 + i * 0.01)), H * (0.33 + i * 0.13)); c.stroke(); }
        c.lineWidth = H * 0.06; c.setLineDash([H * 0.035, H * 0.085]); c.beginPath(); c.moveTo(W * 0.26, H * 0.14); c.lineTo(W * 0.26, H * 0.88); c.stroke(); c.setLineDash([]);
        // a hand
        c.lineWidth = H * 0.05;
        for (let i = 0; i < 5; i++) { const a = -0.75 + i * 0.36, x = W * 0.745, y = H * 0.72; for (const [p, q] of [[0.1, 0.27], [0.33, 0.43], [0.49, i && i < 4 ? 0.56 : 0.5]]) { c.beginPath(); c.moveTo(x + Math.sin(a) * p * H, y - Math.cos(a) * p * H); c.lineTo(x + Math.sin(a) * q * H, y - Math.cos(a) * q * H); c.stroke(); } }
      }, 0.7);
      add(box(2.1, 0.08, 1.8), paper, 0, 0, 0, page);
      for (let i = 0; i < 4; i++) add(box(i === 3 ? 0.8 : 1.5, 0.04, 0.12), i === 1 ? mat('#ffcf4a') : steel, i === 3 ? -0.35 : 0, 0.06, -0.55 + i * 0.36, page);
      const beam = light('#5fe0a0', 0.7);
      const sheet = mat('#5fe0a0', { transparent: true, opacity: 0, depthWrite: false, side: DoubleSide, emissive: '#5fe0a0', emissiveIntensity: 0.8 });
      const gate = live(group(tx, 0, tz));
      for (const s of [-1, 1]) add(box(0.4, 2.6, 0.4), mat('#f4f8f9'), 0, 3.5, s * 1.35, gate);
      add(box(0.6, 0.5, 3.2, 0.18), mat('#f4f8f9'), 0, 4.85, 0, gate);
      add(box(0.64, 0.12, 2.5), beam, 0, 4.58, 0, gate);
      const curtain = add(box(0.05, 2.3, 2.3), sheet, 0, 3.4, 0, gate);
      curtain.castShadow = curtain.receiveShadow = false;
      // a drip on wheels
      add(pole(0.06, 0.06, 5.4, 10), steel, X * 0.42, 2.75, Z * 0.8);
      add(box(1.1, 0.08, 0.08), steel, X * 0.42, 5.4, Z * 0.8);
      add(box(0.6, 0.95, 0.24, 0.1), mat('#ffb9a6'), X * 0.42 + 0.42, 4.8, Z * 0.8);
      for (const a of [0, 1, 2]) add(box(1.3, 0.1, 0.1), dark, X * 0.42, 0.14, Z * 0.8).rotation.y = (a * Math.PI) / 3;
      print(X * 0.42, Z * 0.8, 0.9, 0.7, 0.35);
      const judge = person(X * 0.66, Z * 0.4, { top: '#ffffff', coat: true, skin: '#e2ae88', hair: '#9a9a9a', turn: -0.45 });
      const pad = group(0, -1.3, 0.25, judge.arms[0]);
      pad.rotation.x = 1.1;
      add(box(1, 1.3, 0.1), mat('#8a5c3a'), 0, 0, 0, pad);
      add(box(0.84, 1.1, 0.05), paper, 0, -0.03, 0.07, pad);
      judge.arms[0].rotation.x = -0.9;
      plant(X * 0.9, Z * 0.84, 1.15);
      // the verdict on the wall
      const bx = -X * 0.6, by = 6.1, bz = Z + 0.4;
      add(pole(1.5, 1.5, 0.3, 36), white, bx, by, bz).rotation.x = Math.PI / 2;
      const board = light('#2f9d62', 0.25);
      add(pole(1.25, 1.25, 0.36, 36), board, bx, by, bz + 0.05).rotation.x = Math.PI / 2;
      const yes = live(group(bx, by, bz + 0.32)), wait = live(group(bx, by, bz + 0.32));
      add(box(0.3, 0.85, 0.16), white, -0.4, -0.18, 0, yes).rotation.z = 0.75;
      add(box(0.3, 1.5, 0.16), white, 0.2, 0.05, 0, yes).rotation.z = -0.65;
      for (const s of [-1, 1]) add(box(0.34, 1.2, 0.16), white, s * 0.34, 0, 0, wait);
      return (t, { end }) => {
        const passed = !end || end === 'answer';
        const go = clamp(t / 1.6);
        gate.position.x = (tx - Math.cos(go * Math.PI * 2) * len * 0.34) * u;
        const on = pulse(t, 0, 1.6);
        sheet.opacity = on * 0.4;
        beam.userData.glow = 0.7 + on;
        const pop = 1 + pulse(t, 1.4, 0.5) * 0.3;
        tint(board, passed ? '#2f9d62' : '#d08a00');
        yes.visible = passed; wait.visible = !yes.visible;
        yes.scale.setScalar(pop); wait.scale.setScalar(pop);
        judge.head.rotation.x = hold(t, 0.2, 1.4) * 0.35;
        judge.arms[1].rotation.z = 0.16 + (t > 90 ? (passed ? 0 : 2.5) : passed ? hold(t, 1.4, 2.8) * 1.2 : ease(clamp((t - 1.4) / 0.4)) * 2.5);
      };
    }

    default: {
      // the back room: robots sit an exam, a person marks it, and the marks go on the board
      const bw = Math.min(X * 0.62, 13), bx = 0;
      add(box(bw + 0.5, 5.6, 0.2), wood, bx, 5.4, Z + 0.15);
      add(box(bw, 5.1, 0.2), mat('#234048', { roughness: 0.8 }), bx, 5.4, Z + 0.24);
      const bars = [0.42, 0.55, 0.48, 0.72, 0.68, 0.9].map((h, i) => ({ h: 4 * h, b: live(add(box(bw * 0.1, 1, 0.24), i === 2 ? light('#ffb45e', 0.3) : light('#7fe0b0', 0.3), bx - bw * 0.37 + i * bw * 0.148, 0, Z + 0.45)) }));
      const each = 5.2, room = X - bw * 0.36 - 1.6;
      const n = Math.max(1, Math.min(4, Math.floor(room / each)));
      const pupils = [-1, 1].flatMap((s) => Array.from({ length: n }, (_, i) => {
        const x = s * (bw * 0.36 + 2.6 + i * Math.min(each, room / n));
        desk(x, Z * 0.3, 3.4, 1.7, 1.9);
        add(box(1.2, 0.06, 0.95), paper, x, 2.05, Z * 0.3 + 0.2);
        add(box(0.1, 0.1, 0.8), mat('#ffcf4a'), x + 0.85, 2.08, Z * 0.3 + 0.2);
        return robot(x, Z * 0.52, HELPERS[(i + (s > 0 ? 2 : 0)) % 5][1], 1.12, 0.35);
      }));
      clock(-bw / 2 - 2, 6.6, Z + 0.1);
      const teacher = person(bx + bw * 0.24, Z * 0.5, { top: '#d5573b', skin: '#8a5a3c', hair: '#2a1c16', style: 'bun', turn: -0.35 });
      if (X > 30) {
        for (const s of [-1, 1]) { windowAt(s * X * 0.62, 6.2, Z + 0.15, 10, 3); plant(s * (X - 2), Z * 0.7, 1.3); }
      }
      return (t) => {
        bars.forEach(({ b, h }, i) => { const y = h * (0.25 + 0.75 * ease(clamp((t - 0.5 - i * 0.12) / 0.7))); b.scale.y = y; b.position.y = (3.2 + y / 2) * u; });
        pupils.forEach((p, i) => { p.head.rotation.x = 0.3 - hold(t, 0.2 + (i % 4) * 0.12, 2.6) * 0.3; p.arms[1].rotation.z = 0.25 + hold(t, 0.3 + (i % 4) * 0.12, 2.4) * (i % 3 === 1 ? 0.2 : 2.3); });
        teacher.arms[0].rotation.z = -0.16 - (0.35 + hold(t, 0.4, 2.4) * 0.65) * 2.2;
      };
    }
  }
}

/** The sign that pops up where a question ends. */
export function verdict(end: TripEnd) {
  const [color, dark] = end === 'answer' ? ['#2f9d62', '#e4f6ea'] : end === 'refused' ? ['#d2371f', '#fdecea'] : ['#b06f00', '#fff0cc'];
  return picture(192, 224, (c) => {
    c.fillStyle = color;
    c.beginPath(); c.arc(96, 96, 92, 0, 7); c.moveTo(66, 176); c.lineTo(96, 222); c.lineTo(126, 176); c.fill();
    c.fillStyle = dark;
    c.beginPath(); c.arc(96, 96, 78, 0, 7); c.fill();
    c.strokeStyle = c.fillStyle = color;
    c.lineWidth = 22; c.lineCap = c.lineJoin = 'round';
    c.beginPath();
    if (end === 'answer') { c.moveTo(58, 100); c.lineTo(86, 128); c.lineTo(136, 66); }
    else if (end === 'refused') { c.moveTo(66, 66); c.lineTo(126, 126); c.moveTo(126, 66); c.lineTo(66, 126); }
    else if (end === 'person') { c.moveTo(76, 64); c.lineTo(76, 128); c.moveTo(116, 64); c.lineTo(116, 128); }
    else { c.moveTo(68, 74); c.bezierCurveTo(68, 38, 126, 40, 124, 76); c.bezierCurveTo(122, 98, 96, 96, 96, 118); }
    c.stroke();
    if (end === 'asks' || end === 'unknown') { c.beginPath(); c.arc(96, 146, 12, 0, 7); c.fill(); }
  });
}
