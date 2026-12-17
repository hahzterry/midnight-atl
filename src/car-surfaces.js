import * as THREE from 'three';

// Small, reusable optical and contact maps. These are generated once, including
// across player-car swaps. On the low-detail cars the vertex colour path suffices.
const cache = new Map();

function getMap(key, make) {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
}

function bake(width, height, sample, color = true) {
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const rgba = sample((x + .5) / width, (y + .5) / height);
      pixels.set(rgba, 4 * (y * width + x));
    }
  }
  const map = new THREE.DataTexture(new Uint8Array(pixels.buffer), width, height);
  if (color) map.colorSpace = THREE.SRGBColorSpace;
  map.generateMipmaps = true;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.needsUpdate = true;
  return map;
}

const bell = (offset, spread) => Math.exp(-Math.pow(offset / spread, 2));

export function contactMap() {
  return getMap('contact', () => bake(128, 256, (u, v) => {
    // The plane measures 2.92 x 5.84 metres; the wheelbase is 2.68 m.
    const x = Math.abs(u - .5) * 2.92;
    const z = Math.abs(v - .5) * 5.84;
    const edge = Math.hypot(Math.max(0, x - .66), Math.max(0, z - 1.78));
    const body = .86 * bell(edge, .41) + .11 * bell(edge, .67);
    const dx = Math.max(0, Math.abs(x - .853) - .108);
    const dz = Math.max(0, Math.abs(z - 1.34) - .089);
    const tyre = .97 * bell(dx, .072) * bell(dz, .118);
    return [255, 255, 255, 255 * (body + tyre * (1 - body))];
  }, false));
}

export function opticMap(fastback) {
  if (fastback) {
    return getMap('blade', () => bake(512, 32, (u, v) => {
      const cells = .5 + .5 * Math.cos(2 * Math.PI * u * 55);
      const edge = bell(v - .5, .34);
      return [181 + 68 * edge + 10 * cells, 12 + 41 * edge + 5 * cells, 13 + 21 * edge, 255];
    }));
  }
  return getMap('rings', () => bake(192, 192, (u, v) => {
    const x = (u - .5) * 2, y = (v - .5) * 2;
    const r = Math.hypot(x, y), angle = Math.atan2(y, x);
    // Two rings of individual diodes, a fluted lens and the internal reflector.
    const diodes = (count, radius) => {
      const segment = Math.cos(count * angle) * .5 + .5;
      return bell(r - radius, .066) * Math.pow(segment, 1.7);
    };
    const emit = diodes(26, .80) + .86 * diodes(17, .48) + .46 * bell(r, .16);
    const guide = bell(r - .82, .144) + .48 * bell(r - .49, .117);
    const prism = (.5 + .5 * Math.cos(42 * angle)) * bell(r - .64, .3);
    const gleam = bell(r - .955, .021) * bell(y - .38, .23);
    const red = 66 + 134 * guide + 104 * emit + 20 * prism;
    return [red + 90 * gleam, 5 + 15 * guide + 83 * emit + 66 * gleam, 10 + 34 * emit + 51 * gleam, 255];
  }));
}

// Use the existing light material for the plate and its tiny overhead lamps.
// Its upper-left atlas corner is white so all other lights retain their own tint.
export function lampMap(fastback, rival=false) {
  if (typeof document === 'undefined') return null;
  const registration=rival ? (fastback ? 'ATL 289' : 'ATL 523') : (fastback ? 'ATL 307' : 'ATL 178');
  return getMap(registration, () => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 512, 256);
    ctx.translate(32, 24);
    const w = 448, h = 200;
    const finish = ctx.createLinearGradient(0, 0, 0, h);
    finish.addColorStop(0, '#766c5e');
    finish.addColorStop(.12, '#d3c6aa');
    finish.addColorStop(.45, '#d1cab8');
    finish.addColorStop(1, '#a7a393');
    ctx.fillStyle = finish;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#665f53';
    ctx.lineWidth = 5;
    ctx.strokeRect(3, 3, w - 6, h - 6);
    for (const x of [49, 399]) {
      const glow = ctx.createRadialGradient(x, 17, 0, x, 17, 160);
      glow.addColorStop(0, '#fffbe3bf');
      glow.addColorStop(1, '#ffedd000');
      ctx.fillStyle = glow;
      ctx.fillRect(6, 6, w - 12, h - 12);
      ctx.fillStyle = '#39382e';
      ctx.beginPath();
      ctx.arc(x, 35, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#cecbb9';
      ctx.fillRect(x - 6, 33, 12, 3);
    }
    ctx.fillStyle = '#10251d';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 46px sans-serif';
    ctx.fillText(fastback ? 'GEORGIA' : 'GEORGIA', w / 2, 43);
    ctx.font = 'bold 51px sans-serif';
    ctx.fillText(fastback ? 'GA' : 'GA', 47, 132);
    ctx.font = 'bold 134px "Arial Narrow", sans-serif';
    ctx.fillText(registration, 249, 135, 339);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    return map;
  });
}

// Roughness and a very small metallic-flake variation share the paint UVs.
// Noise is seeded once so highlights cannot crawl across panels as the car moves.
export function clearcoatMap() {
  return getMap('finish', () => {
    let state = 67163;
    const rand = () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 4294967296;
    };
    const map = bake(256, 256, (u, v) => {
      const sparkle = rand();
      const ripple = Math.sin(38 * Math.PI * u) * Math.cos(44 * Math.PI * v);
      const smoothness = 162 + 78 * sparkle + 9 * ripple;
      return [255, smoothness, 211 + 44 * sparkle, 255];
    }, false);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    return map;
  });
}
