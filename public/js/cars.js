// Lukisan kereta mengikut jenis badan dan warna, supaya owner tidak perlu gambar untuk bermula.
const NS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs, ...children) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...children);
  return el;
};

const BODIES = {
  hatchback: {
    shell: 'M20 80 Q15 78 15 70 L16 58 Q18 49 32 46 L66 41 L94 19 Q100 14 111 14 L172 14 Q190 14 201 29 L213 45 Q223 50 224 62 L224 74 Q224 80 218 80 Z',
    windows: ['M76 41 L100 22 Q103 20 109 20 L137 20 L137 41 Z', 'M144 20 L172 20 Q185 20 193 31 L199 41 L144 41 Z'],
    doors: 'M140 20 V74 M72 46 L76 74', handles: [122, 178], wheels: [57, 185], front: 16, back: 224,
  },
  sedan: {
    shell: 'M14 80 Q8 78 8 70 L9 60 Q11 51 26 48 L70 42 L100 21 Q106 17 116 17 L158 17 Q171 17 181 25 L205 43 L236 47 Q248 50 248 62 L248 74 Q248 80 242 80 Z',
    windows: ['M81 42 L106 25 Q109 23 115 23 L138 23 L138 42 Z', 'M145 23 L158 23 Q169 23 177 29 L194 42 L145 42 Z'],
    doors: 'M141 23 V74 M76 47 L80 74', handles: [122, 178], wheels: [53, 201], front: 9, back: 248,
  },
  mpv: {
    shell: 'M18 80 Q12 78 12 70 L13 58 Q15 48 30 44 L58 38 L88 13 Q94 9 104 9 L206 9 Q221 9 227 22 L238 47 Q241 54 241 64 L241 74 Q241 80 235 80 Z',
    windows: ['M69 38 L94 17 Q97 15 103 15 L128 15 L128 38 Z', 'M135 15 L180 15 L180 38 L135 38 Z', 'M187 15 L205 15 Q216 15 220 24 L226 38 L187 38 Z'],
    doors: 'M131.5 15 V74 M183.5 15 V74 M66 43 L70 74', handles: [113, 166], wheels: [55, 203], front: 13, back: 241,
  },
};

export function carDrawing({ body, color }) {
  const b = BODIES[body] || BODIES.hatchback;
  return s('svg', { viewBox: `${(b.front + b.back) / 2 - 128} 0 256 100`, class: 'car', 'aria-hidden': 'true', focusable: 'false' },
    s('ellipse', { cx: (b.front + b.back) / 2, cy: 94, rx: (b.back - b.front) / 2 + 2, ry: 4, fill: '#000', opacity: 0.3 }),
    s('path', { d: b.shell, fill: color, stroke: '#14191C', 'stroke-opacity': 0.55, 'stroke-width': 1.5 }),
    s('path', { d: `M${b.front} 71 H${b.back} V74 Q${b.back} 80 ${b.back - 6} 80 H${b.front + 5} Q${b.front} 78 ${b.front} 71 Z`, fill: '#000', opacity: 0.28 }),
    ...b.windows.map((d) => s('path', { d, fill: '#1B2429' })),
    s('path', { d: b.doors, fill: 'none', stroke: '#000', 'stroke-opacity': 0.25, 'stroke-width': 1.5 }),
    ...b.handles.map((x) => s('rect', { x, y: 50, width: 11, height: 2.5, rx: 1.25, fill: '#000', opacity: 0.4 })),
    s('path', { d: `M${b.front + 1} 57 L${b.front + 17} 53 L${b.front + 14} 60 L${b.front} 63 Z`, fill: '#FFF6D0' }),
    s('path', { d: `M${b.back - 1} 53 L${b.back - 9} 52 L${b.back - 8} 63 L${b.back} 63 Z`, fill: '#A80F20' }),
    ...b.wheels.flatMap((cx) => [
      s('circle', { cx, cy: 78, r: 19, fill: '#14191C' }),
      s('circle', { cx, cy: 78, r: 10, fill: '#C3CBCF' }),
      s('circle', { cx, cy: 78, r: 3.5, fill: '#5B666C' }),
    ]));
}

export const BODY_NAMES = { hatchback: 'Hatchback', sedan: 'Sedan', mpv: 'MPV' };
export const TRANSMISSION_NAMES = { auto: 'Auto', manual: 'Manual' };
