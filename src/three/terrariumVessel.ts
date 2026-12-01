import * as THREE from 'three';
import { ProceduralTextureSet } from './textures';
import { SPECIMEN_CATALOG, SpecimenInfo } from '../types/terrarium';

export const TERRARIUM_RADIUS = 2.65;
export const SOIL_INNER_RADIUS = 2.46;
export const PLANTABLE_RADIUS = 2.15;
export const SOIL_BASE_Y = 0.74;
export const WATER_LEVEL_Y = 0.67;
export const POOL_CENTER_X = 0.82;
export const POOL_CENTER_Z = 0.72;

/**
 * Deterministic topographical height of the terrarium soil floor at world (x, z).
 * Ensures every plant, rock, and user-planted specimen sits flush on the terrain.
 */
export function groundHeightAt(x: number, z: number): number {
  const r2 = x * x + z * z;
  // Back-left mossy hill rise
  const hillDist2 = (x + 0.95) * (x + 0.95) + (z + 0.85) * (z + 0.85);
  const hill = 0.42 * Math.exp(-hillDist2 / 2.2);

  // Secondary gentle knoll on back-right
  const knollDist2 = (x - 1.05) * (x - 1.05) + (z + 0.75) * (z + 0.75);
  const knoll = 0.2 * Math.exp(-knollDist2 / 1.4);

  // Front-right spring dew pool depression
  const poolDist2 = (x - POOL_CENTER_X) * (x - POOL_CENTER_X) + (z - POOL_CENTER_Z) * (z - POOL_CENTER_Z);
  const poolDip = -0.21 * Math.exp(-poolDist2 / 0.62);

  // Subtle organic micro-undulation
  const ripple = Math.sin(x * 2.4 + 0.6) * Math.cos(z * 2.1 - 0.3) * 0.035;

  // Slight bevel taper near the outer glass wall
  const edgeTaper = -0.05 * Math.max(0, (r2 - 3.6) / 2.5);

  return SOIL_BASE_Y + hill + knoll + poolDip + ripple + edgeTaper;
}

export interface TerrariumVesselRefs {
  root: THREE.Group;
  terrainMesh: THREE.Mesh;
  waterMesh: THREE.Mesh;
  waterUniforms: { uTime: { value: number }; uRainIntensity: { value: number } };
  ventGroup: THREE.Group;
  condensationMaterial: THREE.MeshStandardMaterial;
  glassMaterial: THREE.MeshPhysicalMaterial;
  brassMaterial: THREE.MeshPhysicalMaterial;
  interactables: THREE.Object3D[];
  dispose: () => void;
}

function createOctagonShape(radius: number): THREE.Shape {
  const shape = new THREE.Shape();
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4 + Math.PI / 8;
    const px = Math.cos(angle) * radius;
    const py = Math.sin(angle) * radius;
    if (i === 0) shape.moveTo(px, py);
    else shape.lineTo(px, py);
  }
  shape.closePath();
  return shape;
}

function createOctagonRingShape(outerR: number, innerR: number): THREE.Shape {
  const outer = createOctagonShape(outerR);
  const hole = new THREE.Path();
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4 + Math.PI / 8;
    const px = Math.cos(angle) * innerR;
    const py = Math.sin(angle) * innerR;
    if (i === 0) hole.moveTo(px, py);
    else hole.lineTo(px, py);
  }
  hole.closePath();
  outer.holes.push(hole);
  return outer;
}

function attachSpecimenMeta(
  obj: THREE.Object3D,
  id: string,
  key: keyof typeof SPECIMEN_CATALOG,
) {
  const catalog = SPECIMEN_CATALOG[key];
  const info: SpecimenInfo = {
    id,
    ...catalog,
    userPlanted: false,
  };
  obj.userData.specimen = info;
  obj.traverse((child) => {
    child.layers.enable(1);
    child.userData.specimen = info;
  });
}

export function buildTerrariumVessel(
  textures: ProceduralTextureSet,
  isSoftwareGl: boolean,
): TerrariumVesselRefs {
  const root = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const interactables: THREE.Object3D[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // --- Shared Materials ---
  const walnutMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2a1f18,
      map: textures.tableColor,
      roughness: 0.58,
      metalness: 0.06,
    }),
  );

  const brassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xb89558,
      metalness: 0.88,
      roughness: 0.28,
      anisotropy: 0.65,
      clearcoat: 0.25,
      clearcoatRoughness: 0.35,
    }),
  );

  const darkBronzeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x453a28,
      metalness: 0.82,
      roughness: 0.42,
    }),
  );

  const glassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xeef7f3,
      metalness: 0.0,
      roughness: 0.05,
      transmission: isSoftwareGl ? 0 : 0.92,
      transparent: true,
      opacity: isSoftwareGl ? 0.22 : 1.0,
      ior: 1.5,
      thickness: 0.14,
      attenuationColor: new THREE.Color(0xdaf0e5),
      attenuationDistance: 8.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.25,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  const condensationMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe9f4ef,
      alphaMap: textures.condensationAlpha,
      transparent: true,
      opacity: 0.16,
      roughness: 0.65,
      metalness: 0.0,
      depthWrite: false,
      side: THREE.BackSide,
    }),
  );

  // --- 1. Workbench Tabletop & Radial Contact Shadow ---
  const tableGeo = trackGeo(new THREE.CircleGeometry(28, 64));
  tableGeo.rotateX(-Math.PI / 2);
  const tableMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x202422,
      map: textures.tableColor,
      roughnessMap: textures.tableRoughness,
      roughness: 0.78,
      metalness: 0.05,
    }),
  );
  const tableMesh = new THREE.Mesh(tableGeo, tableMat);
  tableMesh.receiveShadow = true;
  root.add(tableMesh);

  const shadowGeo = trackGeo(new THREE.PlaneGeometry(7.2, 7.2));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
    }),
  );
  const contactShadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadowMesh.position.y = 0.004;
  root.add(contactShadowMesh);

  // --- 2. Turned Smoked-Walnut Pedestal Base (LatheGeometry) ---
  const plinthPoints = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(2.88, 0.0),
    new THREE.Vector2(2.92, 0.04),
    new THREE.Vector2(2.84, 0.09),
    new THREE.Vector2(2.74, 0.14),
    new THREE.Vector2(2.74, 0.21),
    new THREE.Vector2(2.62, 0.23),
    new THREE.Vector2(0.0, 0.23),
  ];
  const plinthGeo = trackGeo(new THREE.LatheGeometry(plinthPoints, 8));
  plinthGeo.rotateY(Math.PI / 8);
  const plinthMesh = new THREE.Mesh(plinthGeo, walnutMat);
  plinthMesh.castShadow = true;
  plinthMesh.receiveShadow = true;
  root.add(plinthMesh);

  // Brass octagonal tray rim collar
  const trayRingShape = createOctagonRingShape(2.76, 2.48);
  const trayGeo = trackGeo(
    new THREE.ExtrudeGeometry(trayRingShape, {
      depth: 0.09,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.015,
      bevelSegments: 2,
    }),
  );
  trayGeo.rotateX(-Math.PI / 2);
  const trayMesh = new THREE.Mesh(trayGeo, brassMat);
  trayMesh.position.y = 0.21;
  trayMesh.castShadow = true;
  trayMesh.receiveShadow = true;
  root.add(trayMesh);

  // 8 Brass Corner Brackets / Rivet Feet
  const bracketGeo = trackGeo(new THREE.CylinderGeometry(0.065, 0.08, 0.14, 12));
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4 + Math.PI / 8;
    const bMesh = new THREE.Mesh(bracketGeo, darkBronzeMat);
    bMesh.position.set(Math.cos(angle) * 2.74, 0.24, Math.sin(angle) * 2.74);
    bMesh.castShadow = true;
    root.add(bMesh);
  }

  // --- 3. Stratified Soil Cylinder + Topographical Terrain ---
  const strataHeight = 0.54;
  const strataGeo = trackGeo(new THREE.CylinderGeometry(SOIL_INNER_RADIUS, SOIL_INNER_RADIUS * 0.99, strataHeight, 8, 1, true));
  strataGeo.rotateY(Math.PI / 8);
  const strataMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.strataColor,
      roughness: 0.92,
      metalness: 0.02,
    }),
  );
  const strataWall = new THREE.Mesh(strataGeo, strataMat);
  strataWall.position.y = 0.22 + strataHeight / 2;
  strataWall.receiveShadow = true;
  root.add(strataWall);

  // Sculpted Topsoil & Moss Terrain Mesh (radial disc with fine subdivision)
  const terrainGeo = trackGeo(new THREE.CircleGeometry(SOIL_INNER_RADIUS, 64));
  // CircleGeometry only has outer ring; use Plane or Ring? Wait — PlaneGeometry clipped or high-res radial grid!
  // Let's build a clean polar grid BufferGeometry so vertices smoothly conform to octagonal/circular perimeter AND have dense interior elevation!
  const rings = 32;
  const segs = 48;
  const tPositions: number[] = [];
  const tUvs: number[] = [];
  const tIndices: number[] = [];

  // Center vertex
  tPositions.push(0, groundHeightAt(0, 0), 0);
  tUvs.push(0.5, 0.5);

  for (let r = 1; r <= rings; r++) {
    const t = r / rings;
    for (let s = 0; s < segs; s++) {
      const theta = (s / segs) * Math.PI * 2;
      // Blend toward octagon perimeter at outer ring
      const sector = ((theta - Math.PI / 8) % (Math.PI / 4) + Math.PI / 4) % (Math.PI / 4) - Math.PI / 8;
      const octScale = Math.cos(Math.PI / 8) / Math.cos(sector);
      const rad = SOIL_INNER_RADIUS * t * THREE.MathUtils.lerp(1.0, octScale, Math.pow(t, 3));
      const x = Math.cos(theta) * rad;
      const z = Math.sin(theta) * rad;
      const y = r === rings ? SOIL_BASE_Y + 0.01 : groundHeightAt(x, z);
      tPositions.push(x, y, z);
      tUvs.push(0.5 + x / (SOIL_INNER_RADIUS * 2), 0.5 + z / (SOIL_INNER_RADIUS * 2));
    }
  }

  // Center fan
  for (let s = 0; s < segs; s++) {
    const next = (s + 1) % segs;
    tIndices.push(0, 1 + next, 1 + s);
  }
  // Outer rings
  for (let r = 1; r < rings; r++) {
    const rowStart = 1 + (r - 1) * segs;
    const nextRowStart = 1 + r * segs;
    for (let s = 0; s < segs; s++) {
      const next = (s + 1) % segs;
      const a = rowStart + s;
      const b = rowStart + next;
      const c = nextRowStart + s;
      const d = nextRowStart + next;
      tIndices.push(a, b, d);
      tIndices.push(a, d, c);
    }
  }

  const sculptedGeo = trackGeo(new THREE.BufferGeometry());
  sculptedGeo.setAttribute('position', new THREE.Float32BufferAttribute(tPositions, 3));
  sculptedGeo.setAttribute('uv', new THREE.Float32BufferAttribute(tUvs, 2));
  sculptedGeo.setIndex(tIndices);
  sculptedGeo.computeVertexNormals();

  const terrainMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.topsoilColor,
      bumpMap: textures.topsoilBump,
      bumpScale: 0.045,
      roughness: 0.9,
      metalness: 0.02,
    }),
  );
  const terrainMesh = new THREE.Mesh(sculptedGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  terrainMesh.castShadow = false;
  terrainMesh.name = 'terrarium-terrain';
  root.add(terrainMesh);

  // --- 4. Spring Dew Pool Water Surface with Custom Ripple Shader ---
  const waterGeo = trackGeo(new THREE.CircleGeometry(0.95, 36));
  waterGeo.rotateX(-Math.PI / 2);
  const waterUniforms = {
    uTime: { value: 0 },
    uRainIntensity: { value: 0 },
  };
  const waterMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x2d6b66,
      roughness: 0.08,
      metalness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      transparent: true,
      opacity: 0.84,
      envMapIntensity: 1.4,
    }),
  );
  waterMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = waterUniforms.uTime;
    shader.uniforms.uRainIntensity = waterUniforms.uRainIntensity;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uRainIntensity;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float dist = length(position.xz);
        float gentle = sin(dist * 14.0 - uTime * 2.2) * 0.0035;
        float rainRipple = sin(dist * 28.0 - uTime * 7.5) * 0.006 * uRainIntensity;
        transformed.y += gentle + rainRipple;`,
      );
  };
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.set(POOL_CENTER_X, WATER_LEVEL_Y, POOL_CENTER_Z);
  waterMesh.receiveShadow = true;
  attachSpecimenMeta(waterMesh, 'spring-dew-pool', 'pool');
  interactables.push(waterMesh);
  root.add(waterMesh);

  // --- 5. Brass Wardian Conservatory Frame & Glass Panes ---
  const wallBottomY = 0.28;
  const eaveY = 2.95;
  const roofUpperY = 3.85;
  const wallR = 2.55;
  const roofUpperR = 0.82;

  // 8 Vertical Corner Mullions
  const mullionLen = eaveY - wallBottomY;
  const mullionGeo = trackGeo(new THREE.CylinderGeometry(0.028, 0.032, mullionLen, 8));
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4 + Math.PI / 8;
    const m = new THREE.Mesh(mullionGeo, brassMat);
    m.position.set(Math.cos(angle) * wallR, wallBottomY + mullionLen / 2, Math.sin(angle) * wallR);
    m.castShadow = true;
    root.add(m);
  }

  // Horizontal Mid-Band & Eave Cornice Rings
  const eaveRingShape = createOctagonRingShape(wallR + 0.055, wallR - 0.045);
  const eaveRingGeo = trackGeo(
    new THREE.ExtrudeGeometry(eaveRingShape, {
      depth: 0.06,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 0.01,
      bevelSegments: 2,
    }),
  );
  eaveRingGeo.rotateX(-Math.PI / 2);
  const eaveRing = new THREE.Mesh(eaveRingGeo, brassMat);
  eaveRing.position.y = eaveY - 0.03;
  eaveRing.castShadow = true;
  root.add(eaveRing);

  // Upper Skylight Collar Ring
  const collarShape = createOctagonRingShape(roofUpperR + 0.04, roofUpperR - 0.04);
  const collarGeo = trackGeo(
    new THREE.ExtrudeGeometry(collarShape, {
      depth: 0.05,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 2,
    }),
  );
  collarGeo.rotateX(-Math.PI / 2);
  const collarMesh = new THREE.Mesh(collarGeo, brassMat);
  collarMesh.position.y = roofUpperY - 0.025;
  collarMesh.castShadow = true;
  root.add(collarMesh);

  // 8 Angled Roof Ribs connecting Eave to Collar
  const _start = new THREE.Vector3();
  const _end = new THREE.Vector3();
  const _dir = new THREE.Vector3();
  const _mid = new THREE.Vector3();
  const _up = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4 + Math.PI / 8;
    _start.set(Math.cos(angle) * wallR, eaveY, Math.sin(angle) * wallR);
    _end.set(Math.cos(angle) * roofUpperR, roofUpperY, Math.sin(angle) * roofUpperR);
    _dir.subVectors(_end, _start);
    const len = _dir.length();
    _mid.addVectors(_start, _end).multiplyScalar(0.5);

    const ribGeo = trackGeo(new THREE.CylinderGeometry(0.024, 0.028, len, 8));
    const rib = new THREE.Mesh(ribGeo, brassMat);
    rib.position.copy(_mid);
    rib.quaternion.setFromUnitVectors(_up, _dir.normalize());
    rib.castShadow = true;
    root.add(rib);
  }

  // Outer Glass Walls & Pitched Roof Glass (Open-ended tapered frustums)
  const wallGlassGeo = trackGeo(
    new THREE.CylinderGeometry(wallR - 0.015, wallR - 0.015, eaveY - wallBottomY, 8, 1, true),
  );
  wallGlassGeo.rotateY(Math.PI / 8);
  const wallGlass = new THREE.Mesh(wallGlassGeo, glassMat);
  wallGlass.position.y = wallBottomY + (eaveY - wallBottomY) / 2;
  wallGlass.renderOrder = 10;
  root.add(wallGlass);

  const roofGlassGeo = trackGeo(
    new THREE.CylinderGeometry(roofUpperR - 0.01, wallR - 0.015, roofUpperY - eaveY, 8, 1, true),
  );
  roofGlassGeo.rotateY(Math.PI / 8);
  const roofGlass = new THREE.Mesh(roofGlassGeo, glassMat);
  roofGlass.position.y = eaveY + (roofUpperY - eaveY) / 2;
  roofGlass.renderOrder = 10;
  root.add(roofGlass);

  // Inner Condensation Layer (Walls + Roof)
  const condWallGeo = trackGeo(
    new THREE.CylinderGeometry(wallR - 0.035, wallR - 0.035, eaveY - wallBottomY - 0.08, 8, 1, true),
  );
  condWallGeo.rotateY(Math.PI / 8);
  const condWall = new THREE.Mesh(condWallGeo, condensationMat);
  condWall.position.y = wallBottomY + (eaveY - wallBottomY) / 2;
  condWall.renderOrder = 9;
  root.add(condWall);

  const condRoofGeo = trackGeo(
    new THREE.CylinderGeometry(roofUpperR - 0.03, wallR - 0.035, roofUpperY - eaveY, 8, 1, true),
  );
  condRoofGeo.rotateY(Math.PI / 8);
  const condRoof = new THREE.Mesh(condRoofGeo, condensationMat);
  condRoof.position.y = eaveY + (roofUpperY - eaveY) / 2;
  condRoof.renderOrder = 9;
  root.add(condRoof);

  // --- 6. Hinged Brass & Glass Vent Lantern Cap (Animated Open/Close) ---
  const ventGroup = new THREE.Group();
  // Pivot on back edge of the upper collar so it tilts open organically
  ventGroup.position.set(0, roofUpperY, -roofUpperR * 0.92);

  const ventLocalOffset = new THREE.Group();
  ventLocalOffset.position.set(0, 0, roofUpperR * 0.92);
  ventGroup.add(ventLocalOffset);

  const lanternGlassGeo = trackGeo(new THREE.CylinderGeometry(0.14, roofUpperR - 0.01, 0.44, 8, 1, false));
  lanternGlassGeo.rotateY(Math.PI / 8);
  const lanternGlass = new THREE.Mesh(lanternGlassGeo, glassMat);
  lanternGlass.position.y = 0.22;
  lanternGlass.renderOrder = 11;
  ventLocalOffset.add(lanternGlass);

  // Brass Lantern Base Rim
  const lanternRimShape = createOctagonRingShape(roofUpperR + 0.05, roofUpperR - 0.03);
  const lanternRimGeo = trackGeo(
    new THREE.ExtrudeGeometry(lanternRimShape, {
      depth: 0.035,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 2,
    }),
  );
  lanternRimGeo.rotateX(-Math.PI / 2);
  const lanternRim = new THREE.Mesh(lanternRimGeo, brassMat);
  ventLocalOffset.add(lanternRim);

  // Turned Brass Finial Spire at Peak (LatheGeometry)
  const finialPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.18, 0.0),
    new THREE.Vector2(0.14, 0.04),
    new THREE.Vector2(0.06, 0.08),
    new THREE.Vector2(0.09, 0.14),
    new THREE.Vector2(0.03, 0.22),
    new THREE.Vector2(0.0, 0.3),
  ];
  const finialGeo = trackGeo(new THREE.LatheGeometry(finialPts, 16));
  const finialMesh = new THREE.Mesh(finialGeo, brassMat);
  finialMesh.position.y = 0.42;
  finialMesh.castShadow = true;
  ventLocalOffset.add(finialMesh);

  root.add(ventGroup);

  return {
    root,
    terrainMesh,
    waterMesh,
    waterUniforms,
    ventGroup,
    condensationMaterial: condensationMat,
    glassMaterial: glassMat,
    brassMaterial: brassMat,
    interactables,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
