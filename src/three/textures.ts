import * as THREE from 'three';

export interface ProceduralTextureSet {
  strataColor: THREE.CanvasTexture;
  topsoilColor: THREE.CanvasTexture;
  topsoilBump: THREE.CanvasTexture;
  tableColor: THREE.CanvasTexture;
  tableRoughness: THREE.CanvasTexture;
  barkColor: THREE.CanvasTexture;
  barkBump: THREE.CanvasTexture;
  stoneColor: THREE.CanvasTexture;
  condensationAlpha: THREE.CanvasTexture;
  softParticle: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

// Deterministic hash for clean procedural grain
function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const aniso = Math.min(maxAnisotropy || 1, 8);
  const created: THREE.Texture[] = [];

  const register = <T extends THREE.Texture>(tex: T, isColor: boolean): T => {
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = aniso;
    tex.needsUpdate = true;
    created.push(tex);
    return tex;
  };

  // 1. Stratified substrate cross-section (pebbles -> charcoal -> rich loam -> moss rim)
  const [strataCanvas, sCtx] = makeCanvas(512, 256);
  const grad = sCtx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#2e4a28'); // moss lip
  grad.addColorStop(0.12, '#3a291c'); // dark organic topsoil
  grad.addColorStop(0.55, '#2b1e15'); // deep humus
  grad.addColorStop(0.62, '#16181a'); // horticultural charcoal
  grad.addColorStop(0.76, '#1f2224');
  grad.addColorStop(0.79, '#4c4943'); // river drainage gravel
  grad.addColorStop(1.0, '#36332f');
  sCtx.fillStyle = grad;
  sCtx.fillRect(0, 0, 512, 256);

  // Organic soil flecks & pebbles
  for (let i = 0; i < 2400; i++) {
    const rx = hash2(i, 1.3) * 512;
    const ry = hash2(i, 4.7) * 256;
    if (ry > 198) {
      // Pebbles in bottom drainage band
      const rad = 3 + hash2(i, 9.1) * 7;
      const shade = 75 + Math.floor(hash2(i, 2.2) * 70);
      sCtx.fillStyle = `rgb(${shade}, ${shade - 4}, ${shade - 10})`;
      sCtx.beginPath();
      sCtx.ellipse(rx, ry, rad * 1.25, rad * 0.8, hash2(i, 5.5) * Math.PI, 0, Math.PI * 2);
      sCtx.fill();
    } else if (ry > 154 && ry <= 198) {
      // Charcoal chunks
      const sz = 2 + hash2(i, 3.8) * 4;
      const c = 14 + Math.floor(hash2(i, 7.2) * 24);
      sCtx.fillStyle = `rgb(${c}, ${c + 2}, ${c + 4})`;
      sCtx.fillRect(rx, ry, sz, sz * 0.8);
    } else if (ry > 24) {
      // Loam crumbs & tiny root fibers
      const sz = 1 + hash2(i, 6.1) * 3;
      const warm = hash2(i, 8.4) > 0.82 ? 78 : 34 + Math.floor(hash2(i, 2.9) * 26);
      sCtx.fillStyle = `rgba(${warm}, ${Math.floor(warm * 0.72)}, ${Math.floor(warm * 0.5)}, 0.75)`;
      sCtx.fillRect(rx, ry, sz, sz);
    } else {
      // Moss & rootlets along upper rim
      const g = 58 + Math.floor(hash2(i, 1.9) * 54);
      sCtx.fillStyle = `rgba(${Math.floor(g * 0.55)}, ${g}, ${Math.floor(g * 0.42)}, 0.85)`;
      sCtx.fillRect(rx, ry, 3, 4);
    }
  }
  const strataColor = register(new THREE.CanvasTexture(strataCanvas), true);
  strataColor.wrapS = THREE.RepeatWrapping;
  strataColor.wrapT = THREE.ClampToEdgeWrapping;
  strataColor.repeat.set(3, 1);

  // 2. Topsoil + Moss dappled ground texture + bump
  const [soilCanvas, soilCtx] = makeCanvas(512, 512);
  const [soilBumpCanvas, soilBumpCtx] = makeCanvas(512, 512);
  soilCtx.fillStyle = '#251a12';
  soilCtx.fillRect(0, 0, 512, 512);
  soilBumpCtx.fillStyle = '#606060';
  soilBumpCtx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 4500; i++) {
    const x = hash2(i, 0.7) * 512;
    const y = hash2(i, 2.1) * 512;
    const r = 2 + hash2(i, 3.3) * 14;
    const isMoss = hash2(i, 9.7) > 0.42;
    if (isMoss) {
      const g = 62 + Math.floor(hash2(i, 5.1) * 48);
      soilCtx.fillStyle = `rgba(${Math.floor(g * 0.48)}, ${g}, ${Math.floor(g * 0.36)}, 0.34)`;
      soilBumpCtx.fillStyle = 'rgba(210,210,210,0.22)';
    } else {
      const b = 28 + Math.floor(hash2(i, 6.8) * 28);
      soilCtx.fillStyle = `rgba(${b + 12}, ${b}, ${Math.floor(b * 0.75)}, 0.45)`;
      soilBumpCtx.fillStyle = 'rgba(40,40,40,0.3)';
    }
    soilCtx.beginPath();
    soilCtx.arc(x, y, r, 0, Math.PI * 2);
    soilCtx.fill();
    soilBumpCtx.beginPath();
    soilBumpCtx.arc(x, y, r * 0.85, 0, Math.PI * 2);
    soilBumpCtx.fill();
  }
  const topsoilColor = register(new THREE.CanvasTexture(soilCanvas), true);
  const topsoilBump = register(new THREE.CanvasTexture(soilBumpCanvas), false);
  topsoilColor.wrapS = topsoilColor.wrapT = THREE.RepeatWrapping;
  topsoilBump.wrapS = topsoilBump.wrapT = THREE.RepeatWrapping;

  // 3. Studio Botanical Workbench Surface (dark slate/smoked walnut)
  const [tableCanvas, tCtx] = makeCanvas(512, 512);
  const [tableRoughCanvas, trCtx] = makeCanvas(512, 512);
  tCtx.fillStyle = '#1b1d1c';
  tCtx.fillRect(0, 0, 512, 512);
  trCtx.fillStyle = '#a8a8a8';
  trCtx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 2) {
    const wave = Math.sin(y * 0.045) * 6 + hash2(y, 1.1) * 5;
    const tone = 24 + Math.floor(wave * 0.7);
    tCtx.fillStyle = `rgba(${tone + 4}, ${tone + 2}, ${tone}, 0.35)`;
    tCtx.fillRect(0, y, 512, 2);
    const rt = 140 + Math.floor(wave * 5);
    trCtx.fillStyle = `rgba(${rt}, ${rt}, ${rt}, 0.4)`;
    trCtx.fillRect(0, y, 512, 2);
  }
  const tableColor = register(new THREE.CanvasTexture(tableCanvas), true);
  const tableRoughness = register(new THREE.CanvasTexture(tableRoughCanvas), false);
  tableColor.wrapS = tableColor.wrapT = THREE.RepeatWrapping;
  tableRoughness.wrapS = tableRoughness.wrapT = THREE.RepeatWrapping;
  tableColor.repeat.set(6, 6);
  tableRoughness.repeat.set(6, 6);

  // 4. Bark texture for bogwood driftwood
  const [barkCanvas, bCtx] = makeCanvas(256, 256);
  const [barkBumpCanvas, bbCtx] = makeCanvas(256, 256);
  bCtx.fillStyle = '#4a3728';
  bCtx.fillRect(0, 0, 256, 256);
  bbCtx.fillStyle = '#808080';
  bbCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 320; i++) {
    const x = hash2(i, 1.7) * 256;
    const w = 1.5 + hash2(i, 2.3) * 4;
    const dark = hash2(i, 4.9) > 0.5;
    bCtx.fillStyle = dark ? 'rgba(34, 23, 16, 0.55)' : 'rgba(108, 86, 65, 0.35)';
    bCtx.fillRect(x, 0, w, 256);
    bbCtx.fillStyle = dark ? 'rgba(35,35,35,0.6)' : 'rgba(220,220,220,0.45)';
    bbCtx.fillRect(x, 0, w, 256);
  }
  const barkColor = register(new THREE.CanvasTexture(barkCanvas), true);
  const barkBump = register(new THREE.CanvasTexture(barkBumpCanvas), false);
  barkColor.wrapS = barkColor.wrapT = THREE.RepeatWrapping;
  barkBump.wrapS = barkBump.wrapT = THREE.RepeatWrapping;

  // 5. Stratified Slate Stone Texture
  const [stoneCanvas, stCtx] = makeCanvas(256, 256);
  stCtx.fillStyle = '#4a4e52';
  stCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 650; i++) {
    const x = hash2(i, 8.2) * 256;
    const y = hash2(i, 3.1) * 256;
    const w = 8 + hash2(i, 5.4) * 32;
    const h = 2 + hash2(i, 7.6) * 5;
    const shade = 52 + Math.floor(hash2(i, 2.4) * 46);
    stCtx.fillStyle = `rgba(${shade}, ${shade + 3}, ${shade + 7}, 0.42)`;
    stCtx.fillRect(x, y, w, h);
  }
  // Lichen speckles
  for (let i = 0; i < 120; i++) {
    const x = hash2(i, 11.1) * 256;
    const y = hash2(i, 14.3) * 256;
    stCtx.fillStyle = 'rgba(130, 154, 108, 0.32)';
    stCtx.beginPath();
    stCtx.arc(x, y, 1.5 + hash2(i, 6.2) * 3.5, 0, Math.PI * 2);
    stCtx.fill();
  }
  const stoneColor = register(new THREE.CanvasTexture(stoneCanvas), true);
  stoneColor.wrapS = stoneColor.wrapT = THREE.RepeatWrapping;

  // 6. Glass Condensation Droplet Alpha Map (linear)
  const [condCanvas, cCtx] = makeCanvas(512, 512);
  cCtx.fillStyle = '#080808';
  cCtx.fillRect(0, 0, 512, 512);
  // Subtle fog gradient stronger near lower & upper glass edges
  const cGrad = cCtx.createLinearGradient(0, 0, 0, 512);
  cGrad.addColorStop(0.0, 'rgba(140, 140, 140, 0.42)');
  cGrad.addColorStop(0.35, 'rgba(70, 70, 70, 0.18)');
  cGrad.addColorStop(0.75, 'rgba(95, 95, 95, 0.25)');
  cGrad.addColorStop(1.0, 'rgba(170, 170, 170, 0.55)');
  cCtx.fillStyle = cGrad;
  cCtx.fillRect(0, 0, 512, 512);
  // Fine condensation micro-droplets
  for (let i = 0; i < 1600; i++) {
    const x = hash2(i, 21.3) * 512;
    const y = hash2(i, 19.7) * 512;
    const r = 0.7 + hash2(i, 7.1) * 2.4;
    const bright = 140 + Math.floor(hash2(i, 3.3) * 115);
    cCtx.fillStyle = `rgba(${bright}, ${bright}, ${bright}, 0.65)`;
    cCtx.beginPath();
    cCtx.arc(x, y, r, 0, Math.PI * 2);
    cCtx.fill();
  }
  const condensationAlpha = register(new THREE.CanvasTexture(condCanvas), false);
  condensationAlpha.wrapS = condensationAlpha.wrapT = THREE.RepeatWrapping;

  // 7. Soft Radial Particle Sprite (sRGB white alpha)
  const [partCanvas, pCtx] = makeCanvas(128, 128);
  const pGrad = pCtx.createRadialGradient(64, 64, 2, 64, 64, 62);
  pGrad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  pGrad.addColorStop(0.35, 'rgba(255, 255, 255, 0.65)');
  pGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  pCtx.fillStyle = pGrad;
  pCtx.fillRect(0, 0, 128, 128);
  const softParticle = register(new THREE.CanvasTexture(partCanvas), true);

  // 8. Soft Radial Contact Shadow under the terrarium pedestal
  const [shadCanvas, shCtx] = makeCanvas(256, 256);
  const shGrad = shCtx.createRadialGradient(128, 128, 22, 128, 128, 124);
  shGrad.addColorStop(0, 'rgba(0, 0, 0, 0.78)');
  shGrad.addColorStop(0.58, 'rgba(0, 0, 0, 0.42)');
  shGrad.addColorStop(0.84, 'rgba(0, 0, 0, 0.12)');
  shGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  shCtx.fillStyle = shGrad;
  shCtx.fillRect(0, 0, 256, 256);
  const contactShadow = register(new THREE.CanvasTexture(shadCanvas), true);

  return {
    strataColor,
    topsoilColor,
    topsoilBump,
    tableColor,
    tableRoughness,
    barkColor,
    barkBump,
    stoneColor,
    condensationAlpha,
    softParticle,
    contactShadow,
    dispose: () => {
      created.forEach((t) => t.dispose());
    },
  };
}
