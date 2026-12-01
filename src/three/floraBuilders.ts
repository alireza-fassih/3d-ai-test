import * as THREE from 'three';
import { ProceduralTextureSet } from './textures';
import { FloraSpecies, SPECIMEN_CATALOG, SpecimenInfo } from '../types/terrarium';
import {
  groundHeightAt,
  POOL_CENTER_X,
  POOL_CENTER_Z,
  SOIL_INNER_RADIUS,
} from './terrariumVessel';

export interface AnimatedFloraHandle {
  group: THREE.Group;
  species: FloraSpecies;
  swayParts: THREE.Object3D[];
  glowMaterials: THREE.MeshStandardMaterial[];
  phase: number;
  baseScale: number;
  currentScale: number;
  targetScale: number;
  userPlanted: boolean;
}

export interface FloraLibrary {
  dispose: () => void;
}

function seededRand(seed: number): number {
  const x = Math.sin(seed * 91.3458) * 47453.5453;
  return x - Math.floor(x);
}

/**
 * Shared reusable geometries & helper builders so repeated planting stays fast & leak-free.
 */
export class ProceduralFloraFactory {
  private sharedGeos: THREE.BufferGeometry[] = [];
  private sharedMats: THREE.Material[] = [];
  private textures: ProceduralTextureSet;

  // Cached base geometries
  private pinnaGeo: THREE.BufferGeometry;
  private succulentLeafGeo: THREE.BufferGeometry;
  private bellCapGeo: THREE.BufferGeometry;
  private gillRingGeo: THREE.BufferGeometry;
  private blossomLeafGeo: THREE.BufferGeometry;
  private bellCorollaGeo: THREE.BufferGeometry;
  private stamenGeo: THREE.BufferGeometry;
  private rhizomeGeo: THREE.BufferGeometry;

  // Cached shared materials
  private stemMat: THREE.MeshStandardMaterial;
  private fernLeafMatA: THREE.MeshStandardMaterial;
  private fernLeafMatB: THREE.MeshStandardMaterial;
  private rhizomeMat: THREE.MeshStandardMaterial;
  private succOuterMat: THREE.MeshStandardMaterial;
  private succInnerMat: THREE.MeshStandardMaterial;
  private mushStalkMat: THREE.MeshStandardMaterial;
  private mushGillMat: THREE.MeshStandardMaterial;
  private blossomLeafMat: THREE.MeshStandardMaterial;
  private blossomPetalMat: THREE.MeshStandardMaterial;
  private stamenMat: THREE.MeshStandardMaterial;
  private barkMat: THREE.MeshStandardMaterial;
  private stoneMat: THREE.MeshStandardMaterial;
  private mossPadMat: THREE.MeshStandardMaterial;

  private plantCounter = 0;

  constructor(textures: ProceduralTextureSet) {
    this.textures = textures;

    // 1. Fern pinna leaflet shape (tapered organic blade)
    const pinnaShape = new THREE.Shape();
    pinnaShape.moveTo(0, 0);
    pinnaShape.quadraticCurveTo(0.055, 0.035, 0.14, 0.008);
    pinnaShape.quadraticCurveTo(0.055, -0.028, 0, 0);
    this.pinnaGeo = this.trackGeo(
      new THREE.ExtrudeGeometry(pinnaShape, {
        depth: 0.006,
        bevelEnabled: true,
        bevelThickness: 0.002,
        bevelSize: 0.002,
        bevelSegments: 1,
      }),
    );

    // 2. Succulent cupped fleshy leaf
    const succShape = new THREE.Shape();
    succShape.moveTo(0, 0);
    succShape.bezierCurveTo(0.06, 0.04, 0.07, 0.14, 0, 0.21);
    succShape.bezierCurveTo(-0.07, 0.14, -0.06, 0.04, 0, 0);
    this.succulentLeafGeo = this.trackGeo(
      new THREE.ExtrudeGeometry(succShape, {
        depth: 0.022,
        bevelEnabled: true,
        bevelThickness: 0.012,
        bevelSize: 0.01,
        bevelSegments: 2,
      }),
    );
    // Slightly cup the succulent leaf along X
    const sPos = this.succulentLeafGeo.attributes.position;
    for (let i = 0; i < sPos.count; i++) {
      const lx = sPos.getX(i);
      const ly = sPos.getY(i);
      const lz = sPos.getZ(i);
      sPos.setZ(i, lz + lx * lx * 2.2 - ly * 0.14);
    }
    this.succulentLeafGeo.computeVertexNormals();

    // 3. Mushroom bell cap (LatheGeometry)
    const capPts = [
      new THREE.Vector2(0.0, 0.085),
      new THREE.Vector2(0.03, 0.082),
      new THREE.Vector2(0.068, 0.058),
      new THREE.Vector2(0.095, 0.022),
      new THREE.Vector2(0.105, 0.0),
      new THREE.Vector2(0.088, 0.006),
    ];
    this.bellCapGeo = this.trackGeo(new THREE.LatheGeometry(capPts, 18));

    this.gillRingGeo = this.trackGeo(new THREE.RingGeometry(0.018, 0.092, 16));
    this.gillRingGeo.rotateX(Math.PI / 2);

    // 4. Blossom basal leaf + nodding corolla
    const bLeafShape = new THREE.Shape();
    bLeafShape.moveTo(0, 0);
    bLeafShape.quadraticCurveTo(0.06, 0.06, 0, 0.16);
    bLeafShape.quadraticCurveTo(-0.06, 0.06, 0, 0);
    this.blossomLeafGeo = this.trackGeo(
      new THREE.ExtrudeGeometry(bLeafShape, {
        depth: 0.008,
        bevelEnabled: true,
        bevelThickness: 0.003,
        bevelSize: 0.003,
        bevelSegments: 1,
      }),
    );

    const bellPts = [
      new THREE.Vector2(0.005, 0.0),
      new THREE.Vector2(0.025, 0.025),
      new THREE.Vector2(0.045, 0.065),
      new THREE.Vector2(0.072, 0.1),
      new THREE.Vector2(0.088, 0.115),
    ];
    this.bellCorollaGeo = this.trackGeo(new THREE.LatheGeometry(bellPts, 14));
    this.stamenGeo = this.trackGeo(new THREE.SphereGeometry(0.015, 8, 8));
    this.rhizomeGeo = this.trackGeo(new THREE.DodecahedronGeometry(0.06, 1));

    // Materials (varied roughness & metalness across adjacent parts)
    this.stemMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x3b6331, roughness: 0.72, metalness: 0.02 }),
    );
    this.fernLeafMatA = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x458038, roughness: 0.46, metalness: 0.03 }),
    );
    this.fernLeafMatB = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x5c9644, roughness: 0.52, metalness: 0.02 }),
    );
    this.rhizomeMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x443121, roughness: 0.9, metalness: 0.0 }),
    );
    this.succOuterMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x6f9e7f, roughness: 0.42, metalness: 0.04 }),
    );
    this.succInnerMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x8fc298, roughness: 0.36, metalness: 0.04 }),
    );
    this.mushStalkMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xd9e6dc, roughness: 0.62, metalness: 0.02 }),
    );
    this.mushGillMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xaeead8,
        emissive: 0x2fd6a4,
        emissiveIntensity: 0.15,
        roughness: 0.5,
        side: THREE.DoubleSide,
      }),
    );
    this.blossomLeafMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x3f7539, roughness: 0.56, metalness: 0.02 }),
    );
    this.blossomPetalMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xcab6f2,
        roughness: 0.34,
        metalness: 0.03,
        side: THREE.DoubleSide,
      }),
    );
    this.stamenMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xf4cf64, roughness: 0.4, metalness: 0.08 }),
    );
    this.barkMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.barkColor,
        bumpMap: textures.barkBump,
        bumpScale: 0.035,
        roughness: 0.86,
        metalness: 0.02,
      }),
    );
    this.stoneMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.stoneColor,
        roughness: 0.78,
        metalness: 0.06,
      }),
    );
    this.mossPadMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x3f6e33, roughness: 0.92, metalness: 0.0 }),
    );
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.sharedGeos.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.sharedMats.push(m);
    return m;
  }

  private tagSpecimen(
    group: THREE.Group,
    key: keyof typeof SPECIMEN_CATALOG,
    userPlanted: boolean,
  ): string {
    this.plantCounter += 1;
    const id = `${key}-${this.plantCounter}`;
    const info: SpecimenInfo = {
      id,
      ...SPECIMEN_CATALOG[key],
      userPlanted,
    };
    group.userData.specimen = info;
    group.traverse((obj) => {
      obj.layers.enable(1);
      obj.userData.specimen = info;
    });
    return id;
  }

  /**
   * 1. Woodland Sword Fern (Composite: rhizome + 8–10 curved TubeGeometry fronds + paired pinnae + fiddlehead)
   */
  createFern(x: number, z: number, scale = 1, seed = 1, userPlanted = false): AnimatedFloraHandle {
    const group = new THREE.Group();
    const y = groundHeightAt(x, z);
    group.position.set(x, y - 0.015, z);

    // Rhizome crown
    const crown = new THREE.Mesh(this.rhizomeGeo, this.rhizomeMat);
    crown.scale.set(1.2, 0.7, 1.2);
    crown.position.y = 0.02;
    crown.castShadow = true;
    group.add(crown);

    const swayParts: THREE.Object3D[] = [];
    const frondCount = 8 + Math.floor(seededRand(seed) * 3);
    const goldenAngle = 2.39996;

    for (let i = 0; i < frondCount; i++) {
      const frondPivot = new THREE.Group();
      const angle = i * goldenAngle + seededRand(seed + i * 3.1) * 0.35;
      const tier = i / frondCount; // inner fronds stand taller, outer arch wider
      const reach = 0.42 + tier * 0.34;
      const height = 0.58 - tier * 0.16;

      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.01, 0),
        new THREE.Vector3(reach * 0.25, height * 0.65, 0),
        new THREE.Vector3(reach * 0.68, height * 0.96, 0),
        new THREE.Vector3(reach, height * 0.62, 0),
      ]);

      const stemGeo = this.trackGeo(new THREE.TubeGeometry(curve, 10, 0.011, 5, false));
      const stemMesh = new THREE.Mesh(stemGeo, this.stemMat);
      stemMesh.castShadow = true;
      frondPivot.add(stemMesh);

      // Paired pinnae leaflets along the upper 75% of the rachis
      const leafletPairs = 7;
      for (let p = 0; p < leafletPairs; p++) {
        const t = 0.24 + (p / leafletPairs) * 0.72;
        const pt = curve.getPoint(t);
        const tangent = curve.getTangent(t);
        const leafSize = Math.sin(((t - 0.18) / 0.85) * Math.PI) * 0.95 + 0.25;
        const leafMat = (i + p) % 2 === 0 ? this.fernLeafMatA : this.fernLeafMatB;

        for (const side of [-1, 1]) {
          const pinna = new THREE.Mesh(this.pinnaGeo, leafMat);
          pinna.position.copy(pt);
          pinna.rotation.set(
            side * 0.25,
            side === 1 ? -Math.PI / 2 + 0.35 : Math.PI / 2 - 0.35,
            Math.atan2(tangent.y, tangent.x) * 0.45,
          );
          pinna.scale.set(leafSize, leafSize * 0.9, 1);
          pinna.castShadow = true;
          pinna.receiveShadow = true;
          frondPivot.add(pinna);
        }
      }

      frondPivot.rotation.y = angle;
      group.add(frondPivot);
      swayParts.push(frondPivot);
    }

    // Center fiddlehead shoot
    const fiddleCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.02, 0),
      new THREE.Vector3(0.01, 0.14, 0.01),
      new THREE.Vector3(0.035, 0.22, 0),
      new THREE.Vector3(0.02, 0.25, -0.02),
      new THREE.Vector3(0.0, 0.22, -0.015),
    ]);
    const fiddleGeo = this.trackGeo(new THREE.TubeGeometry(fiddleCurve, 12, 0.012, 6, false));
    const fiddleMesh = new THREE.Mesh(fiddleGeo, this.fernLeafMatB);
    fiddleMesh.castShadow = true;
    group.add(fiddleMesh);
    swayParts.push(fiddleMesh);

    const initialScale = userPlanted ? 0.05 : scale;
    group.scale.setScalar(initialScale);
    this.tagSpecimen(group, 'fern', userPlanted);

    return {
      group,
      species: 'fern',
      swayParts,
      glowMaterials: [],
      phase: seededRand(seed * 7) * Math.PI * 2,
      baseScale: scale,
      currentScale: initialScale,
      targetScale: scale,
      userPlanted,
    };
  }

  /**
   * 2. Emerald Rosette Succulent (Caudex base + 18 cupped fleshy leaves in spiral whorls)
   */
  createSucculent(
    x: number,
    z: number,
    scale = 1,
    seed = 2,
    userPlanted = false,
  ): AnimatedFloraHandle {
    const group = new THREE.Group();
    const y = groundHeightAt(x, z);
    group.position.set(x, y - 0.01, z);

    const base = new THREE.Mesh(this.rhizomeGeo, this.rhizomeMat);
    base.scale.set(0.8, 0.45, 0.8);
    base.position.y = 0.01;
    group.add(base);

    const leafCount = 19;
    const goldenAngle = 2.39996;
    for (let i = 0; i < leafCount; i++) {
      const t = i / (leafCount - 1); // 0 = inner, 1 = outer
      const angle = i * goldenAngle + seededRand(seed + i) * 0.12;
      const tilt = THREE.MathUtils.lerp(0.28, 1.18, t);
      const leafScale = THREE.MathUtils.lerp(0.55, 1.12, t);

      const leafPivot = new THREE.Group();
      leafPivot.rotation.y = angle;

      const leaf = new THREE.Mesh(
        this.succulentLeafGeo,
        t < 0.45 ? this.succInnerMat : this.succOuterMat,
      );
      leaf.position.set(0, 0.025 + (1 - t) * 0.03, 0.015 + t * 0.035);
      leaf.rotation.x = tilt;
      leaf.scale.setScalar(leafScale);
      leaf.castShadow = true;
      leaf.receiveShadow = true;
      leafPivot.add(leaf);

      group.add(leafPivot);
    }

    const initialScale = userPlanted ? 0.05 : scale;
    group.scale.setScalar(initialScale);
    this.tagSpecimen(group, 'succulent', userPlanted);

    return {
      group,
      species: 'succulent',
      swayParts: [],
      glowMaterials: [],
      phase: seededRand(seed * 3) * Math.PI * 2,
      baseScale: scale,
      currentScale: initialScale,
      targetScale: scale,
      userPlanted,
    };
  }

  /**
   * 3. Bioluminescent Mycena Mushroom Cluster (Mycelium tuft + 4 curved stalks + fluted bell caps + gill rings)
   */
  createMushroom(
    x: number,
    z: number,
    scale = 1,
    seed = 3,
    userPlanted = false,
  ): AnimatedFloraHandle {
    const group = new THREE.Group();
    const y = groundHeightAt(x, z);
    group.position.set(x, y - 0.01, z);

    const tuft = new THREE.Mesh(this.rhizomeGeo, this.mossPadMat);
    tuft.scale.set(1.1, 0.35, 1.1);
    tuft.position.y = 0.01;
    group.add(tuft);

    // Individual glow material for this cluster so bioluminescence can breathe softly at night
    const capMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x7fd6bd,
        emissive: 0x3bf0bd,
        emissiveIntensity: 0.12,
        roughness: 0.34,
        metalness: 0.04,
      }),
    );

    const swayParts: THREE.Object3D[] = [];
    const count = 4;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + seededRand(seed + i * 5) * 0.7;
      const offsetR = i === 0 ? 0.01 : 0.05 + seededRand(seed + i * 2) * 0.05;
      const h = (i === 0 ? 0.36 : 0.2 + seededRand(seed + i * 9) * 0.14);
      const leanX = Math.cos(angle) * (0.04 + i * 0.022);
      const leanZ = Math.sin(angle) * (0.04 + i * 0.022);

      const mushPivot = new THREE.Group();
      mushPivot.position.set(Math.cos(angle) * offsetR * 0.5, 0.01, Math.sin(angle) * offsetR * 0.5);

      const stalkCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(leanX * 0.45, h * 0.52, leanZ * 0.45),
        new THREE.Vector3(leanX, h, leanZ),
      ]);
      const stalkGeo = this.trackGeo(new THREE.TubeGeometry(stalkCurve, 10, 0.012, 6, false));
      const stalkMesh = new THREE.Mesh(stalkGeo, this.mushStalkMat);
      stalkMesh.castShadow = true;
      mushPivot.add(stalkMesh);

      const capGroup = new THREE.Group();
      capGroup.position.set(leanX, h - 0.01, leanZ);
      capGroup.rotation.set(leanZ * 1.4, angle, -leanX * 1.4);
      const capScale = i === 0 ? 1.15 : 0.65 + seededRand(seed + i * 11) * 0.35;
      capGroup.scale.setScalar(capScale);

      const capMesh = new THREE.Mesh(this.bellCapGeo, capMat);
      capMesh.castShadow = true;
      capGroup.add(capMesh);

      const gillMesh = new THREE.Mesh(this.gillRingGeo, this.mushGillMat);
      gillMesh.position.y = 0.006;
      capGroup.add(gillMesh);

      mushPivot.add(capGroup);
      group.add(mushPivot);
      swayParts.push(mushPivot);
    }

    const initialScale = userPlanted ? 0.05 : scale;
    group.scale.setScalar(initialScale);
    this.tagSpecimen(group, 'mushroom', userPlanted);

    return {
      group,
      species: 'mushroom',
      swayParts,
      glowMaterials: [capMat],
      phase: seededRand(seed * 13) * Math.PI * 2,
      baseScale: scale,
      currentScale: initialScale,
      targetScale: scale,
      userPlanted,
    };
  }

  /**
   * 4. Woodland Bellflower (Basal leaf rosette + arching stem + 3 nodding bell corollas + stamens)
   */
  createBlossom(
    x: number,
    z: number,
    scale = 1,
    seed = 4,
    userPlanted = false,
  ): AnimatedFloraHandle {
    const group = new THREE.Group();
    const y = groundHeightAt(x, z);
    group.position.set(x, y - 0.01, z);

    // 5 Basal leaves
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + seededRand(seed + i) * 0.4;
      const leafPivot = new THREE.Group();
      leafPivot.rotation.y = a;
      const leaf = new THREE.Mesh(this.blossomLeafGeo, this.blossomLeafMat);
      leaf.rotation.x = 1.05;
      leaf.position.set(0, 0.02, 0.02);
      leaf.castShadow = true;
      leafPivot.add(leaf);
      group.add(leafPivot);
    }

    const swayParts: THREE.Object3D[] = [];
    const stemCount = 2;
    for (let s = 0; s < stemCount; s++) {
      const stemPivot = new THREE.Group();
      const sAngle = s * Math.PI * 0.9 + seededRand(seed + s * 4) * 0.8;
      const reach = 0.18 + s * 0.06;
      const height = 0.44 - s * 0.09;

      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.01, 0),
        new THREE.Vector3(reach * 0.25, height * 0.6, 0),
        new THREE.Vector3(reach * 0.72, height, 0),
        new THREE.Vector3(reach, height * 0.88, 0),
      ]);
      const stemGeo = this.trackGeo(new THREE.TubeGeometry(curve, 10, 0.008, 5, false));
      const stemMesh = new THREE.Mesh(stemGeo, this.stemMat);
      stemMesh.castShadow = true;
      stemPivot.add(stemMesh);

      // Hanging bellflower(s)
      const flowerTs = s === 0 ? [0.75, 1.0] : [0.98];
      for (const ft of flowerTs) {
        const fPt = curve.getPoint(ft);
        const flowerGroup = new THREE.Group();
        flowerGroup.position.copy(fPt);
        flowerGroup.rotation.z = Math.PI - 0.35; // nod downward

        const bell = new THREE.Mesh(this.bellCorollaGeo, this.blossomPetalMat);
        bell.castShadow = true;
        flowerGroup.add(bell);

        const stamen = new THREE.Mesh(this.stamenGeo, this.stamenMat);
        stamen.position.y = 0.085;
        flowerGroup.add(stamen);

        stemPivot.add(flowerGroup);
      }

      stemPivot.rotation.y = sAngle;
      group.add(stemPivot);
      swayParts.push(stemPivot);
    }

    const initialScale = userPlanted ? 0.05 : scale;
    group.scale.setScalar(initialScale);
    this.tagSpecimen(group, 'blossom', userPlanted);

    return {
      group,
      species: 'blossom',
      swayParts,
      glowMaterials: [],
      phase: seededRand(seed * 17) * Math.PI * 2,
      baseScale: scale,
      currentScale: initialScale,
      targetScale: scale,
      userPlanted,
    };
  }

  createBySpecies(
    species: FloraSpecies,
    x: number,
    z: number,
    scale = 1,
    seed = 1,
    userPlanted = false,
  ): AnimatedFloraHandle {
    switch (species) {
      case 'fern':
        return this.createFern(x, z, scale, seed, userPlanted);
      case 'succulent':
        return this.createSucculent(x, z, scale, seed, userPlanted);
      case 'mushroom':
        return this.createMushroom(x, z, scale, seed, userPlanted);
      case 'blossom':
        return this.createBlossom(x, z, scale, seed, userPlanted);
    }
  }

  /**
   * Hardscape 1: Weathered Bogwood Driftwood (Gnarled trunk + 3 forked limbs + moss pads)
   */
  createDriftwood(x: number, z: number): THREE.Group {
    const group = new THREE.Group();
    const y = groundHeightAt(x, z);
    group.position.set(x, y - 0.05, z);

    const trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.65, 0.0, 0.35),
      new THREE.Vector3(-0.2, 0.28, 0.08),
      new THREE.Vector3(0.28, 0.56, -0.15),
      new THREE.Vector3(0.68, 0.92, -0.35),
    ]);
    const trunkGeo = this.trackGeo(new THREE.TubeGeometry(trunkCurve, 18, 0.095, 8, false));
    // Taper trunk toward tip
    const pos = trunkGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const t = THREE.MathUtils.clamp((px + 0.65) / 1.33, 0, 1);
      const center = trunkCurve.getPoint(t);
      const taper = THREE.MathUtils.lerp(1.25, 0.42, t);
      pos.setXYZ(
        i,
        center.x + (pos.getX(i) - center.x) * taper,
        center.y + (pos.getY(i) - center.y) * taper,
        center.z + (pos.getZ(i) - center.z) * taper,
      );
    }
    trunkGeo.computeVertexNormals();
    const trunkMesh = new THREE.Mesh(trunkGeo, this.barkMat);
    trunkMesh.castShadow = true;
    trunkMesh.receiveShadow = true;
    group.add(trunkMesh);

    // Secondary forked branch
    const branchCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.05, 0.4, -0.02),
      new THREE.Vector3(0.18, 0.68, 0.25),
      new THREE.Vector3(0.32, 0.88, 0.42),
    ]);
    const branchGeo = this.trackGeo(new THREE.TubeGeometry(branchCurve, 10, 0.042, 7, false));
    const branchMesh = new THREE.Mesh(branchGeo, this.barkMat);
    branchMesh.castShadow = true;
    group.add(branchMesh);

    // Tertiary root spur
    const rootCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.32, 0.18, 0.16),
      new THREE.Vector3(-0.48, 0.06, -0.14),
      new THREE.Vector3(-0.62, -0.04, -0.3),
    ]);
    const rootGeo = this.trackGeo(new THREE.TubeGeometry(rootCurve, 8, 0.048, 7, false));
    const rootMesh = new THREE.Mesh(rootGeo, this.barkMat);
    rootMesh.castShadow = true;
    group.add(rootMesh);

    // Moss pads clinging along top ridge
    const mossSpots = [0.28, 0.52, 0.72];
    for (const mt of mossSpots) {
      const pt = trunkCurve.getPoint(mt);
      const pad = new THREE.Mesh(this.rhizomeGeo, this.mossPadMat);
      pad.position.set(pt.x, pt.y + 0.055, pt.z);
      pad.scale.set(1.4, 0.42, 1.1);
      pad.castShadow = true;
      pad.receiveShadow = true;
      group.add(pad);
    }

    this.tagSpecimen(group, 'driftwood', false);
    return group;
  }

  /**
   * Hardscape 2: Stratified Slate Boulder Cluster (Deformed Dodecahedrons + moss wedge)
   */
  createSlateBoulders(x: number, z: number, seed = 5): THREE.Group {
    const group = new THREE.Group();
    const y = groundHeightAt(x, z);
    group.position.set(x, y - 0.04, z);

    const buildFacetedRock = (radius: number, s: number, sy: number) => {
      const geo = this.trackGeo(new THREE.DodecahedronGeometry(radius, 1));
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const vx = p.getX(i);
        const vy = p.getY(i);
        const vz = p.getZ(i);
        const n = 0.84 + seededRand(Math.round((vx + vy + vz) * 19 + s * 31)) * 0.3;
        p.setXYZ(i, vx * n, Math.max(-radius * 0.45, vy * sy * n), vz * n);
      }
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, this.stoneMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    };

    const mainRock = buildFacetedRock(0.38, seed, 0.72);
    mainRock.position.set(0, 0.14, 0);
    mainRock.rotation.y = seededRand(seed) * Math.PI;
    group.add(mainRock);

    const sideRock = buildFacetedRock(0.24, seed + 11, 0.65);
    sideRock.position.set(0.32, 0.09, 0.18);
    sideRock.rotation.y = seededRand(seed + 3) * Math.PI;
    group.add(sideRock);

    const shardRock = buildFacetedRock(0.16, seed + 23, 0.85);
    shardRock.position.set(-0.24, 0.07, 0.22);
    group.add(shardRock);

    const mossWedge = new THREE.Mesh(this.rhizomeGeo, this.mossPadMat);
    mossWedge.position.set(0.14, 0.18, 0.14);
    mossWedge.scale.set(1.25, 0.45, 0.95);
    mossWedge.receiveShadow = true;
    group.add(mossWedge);

    this.tagSpecimen(group, 'slate', false);
    return group;
  }

  /**
   * Instanced Ground Cover: Moss cushion hummocks, river pebbles, and grass blades.
   */
  createInstancedGroundCover(): { group: THREE.Group; interactables: THREE.Object3D[] } {
    const group = new THREE.Group();
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    // 1. 180 Moss Cushion Tufts
    const mossCount = 180;
    const mossGeo = this.trackGeo(new THREE.DodecahedronGeometry(0.11, 1));
    mossGeo.scale(1.2, 0.52, 1.2);
    const mossMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0.0 }),
    );
    const mossInst = new THREE.InstancedMesh(mossGeo, mossMat, mossCount);
    mossInst.receiveShadow = true;
    mossInst.castShadow = true;

    let placedMoss = 0;
    for (let i = 0; i < mossCount * 2 && placedMoss < mossCount; i++) {
      const r = Math.sqrt(seededRand(i * 3.1 + 1)) * (SOIL_INNER_RADIUS - 0.28);
      const theta = seededRand(i * 7.3 + 2) * Math.PI * 2;
      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      // Avoid deep pool center
      const dPool = Math.hypot(x - POOL_CENTER_X, z - POOL_CENTER_Z);
      if (dPool < 0.78) continue;

      const y = groundHeightAt(x, z);
      dummy.position.set(x, y - 0.015, z);
      dummy.rotation.set(0, seededRand(i * 5.1) * Math.PI * 2, 0);
      const s = 0.72 + seededRand(i * 9.7) * 0.68;
      dummy.scale.set(s, s * (0.7 + seededRand(i * 2.3) * 0.5), s);
      dummy.updateMatrix();
      mossInst.setMatrixAt(placedMoss, dummy.matrix);

      // Subtle botanical moss palette variation
      color.setHSL(
        0.27 + (seededRand(i * 4.4) - 0.5) * 0.04,
        0.38 + seededRand(i * 6.2) * 0.16,
        0.24 + seededRand(i * 8.1) * 0.12,
      );
      mossInst.setColorAt(placedMoss, color);
      placedMoss++;
    }
    mossInst.count = placedMoss;
    mossInst.instanceMatrix.needsUpdate = true;
    if (mossInst.instanceColor) mossInst.instanceColor.needsUpdate = true;
    mossInst.computeBoundingSphere();

    // Tag moss instanced mesh for inspection
    const mossInfo: SpecimenInfo = { id: 'moss-carpet', ...SPECIMEN_CATALOG.moss, userPlanted: false };
    mossInst.userData.specimen = mossInfo;
    mossInst.layers.enable(1);
    group.add(mossInst);

    // 2. 110 Smooth River Pebbles around the Spring Dew Basin & Perimeter
    const pebbleCount = 110;
    const pebbleGeo = this.trackGeo(new THREE.IcosahedronGeometry(0.055, 1));
    pebbleGeo.scale(1.25, 0.58, 1.0);
    const pebbleMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65, metalness: 0.05 }),
    );
    const pebbleInst = new THREE.InstancedMesh(pebbleGeo, pebbleMat, pebbleCount);
    pebbleInst.receiveShadow = true;
    pebbleInst.castShadow = true;

    for (let i = 0; i < pebbleCount; i++) {
      let x: number;
      let z: number;
      if (i < 70) {
        // Ring around spring pool shoreline & basin bottom
        const angle = seededRand(i * 11.3) * Math.PI * 2;
        const dist = 0.2 + seededRand(i * 5.7) * 0.72;
        x = POOL_CENTER_X + Math.cos(angle) * dist;
        z = POOL_CENTER_Z + Math.sin(angle) * dist;
      } else {
        const angle = seededRand(i * 13.7) * Math.PI * 2;
        const dist = 1.65 + seededRand(i * 4.1) * 0.55;
        x = Math.cos(angle) * dist;
        z = Math.sin(angle) * dist;
      }
      const y = groundHeightAt(x, z);
      dummy.position.set(x, y - 0.006, z);
      dummy.rotation.set(
        (seededRand(i * 2.1) - 0.5) * 0.3,
        seededRand(i * 8.9) * Math.PI * 2,
        (seededRand(i * 3.7) - 0.5) * 0.3,
      );
      const ps = 0.65 + seededRand(i * 6.5) * 0.85;
      dummy.scale.setScalar(ps);
      dummy.updateMatrix();
      pebbleInst.setMatrixAt(i, dummy.matrix);

      const gShade = 0.28 + seededRand(i * 12.1) * 0.25;
      color.setRGB(gShade, gShade * 0.96, gShade * 0.9);
      pebbleInst.setColorAt(i, color);
    }
    pebbleInst.instanceMatrix.needsUpdate = true;
    if (pebbleInst.instanceColor) pebbleInst.instanceColor.needsUpdate = true;
    pebbleInst.computeBoundingSphere();
    group.add(pebbleInst);

    // 3. 160 Slender Sedge / Grass Blades
    const bladeCount = 160;
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(-0.012, 0);
    bladeShape.quadraticCurveTo(-0.008, 0.14, 0.015, 0.26);
    bladeShape.quadraticCurveTo(0.005, 0.12, 0.012, 0);
    const bladeGeo = this.trackGeo(new THREE.ShapeGeometry(bladeShape, 4));
    const bladeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.55,
        metalness: 0.02,
        side: THREE.DoubleSide,
      }),
    );
    const bladeInst = new THREE.InstancedMesh(bladeGeo, bladeMat, bladeCount);
    bladeInst.castShadow = true;

    let placedBlades = 0;
    for (let i = 0; i < bladeCount * 2 && placedBlades < bladeCount; i++) {
      const r = 0.3 + seededRand(i * 5.3 + 4) * (SOIL_INNER_RADIUS - 0.45);
      const theta = seededRand(i * 9.1 + 3) * Math.PI * 2;
      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      if (Math.hypot(x - POOL_CENTER_X, z - POOL_CENTER_Z) < 0.72) continue;

      const y = groundHeightAt(x, z);
      dummy.position.set(x, y - 0.01, z);
      dummy.rotation.set(
        (seededRand(i * 3.3) - 0.5) * 0.35,
        seededRand(i * 7.7) * Math.PI * 2,
        (seededRand(i * 2.9) - 0.5) * 0.35,
      );
      const bs = 0.7 + seededRand(i * 4.7) * 0.75;
      dummy.scale.set(bs, bs, bs);
      dummy.updateMatrix();
      bladeInst.setMatrixAt(placedBlades, dummy.matrix);

      color.setHSL(
        0.28 + (seededRand(i * 6.9) - 0.5) * 0.05,
        0.44 + seededRand(i * 1.8) * 0.15,
        0.3 + seededRand(i * 8.3) * 0.14,
      );
      bladeInst.setColorAt(placedBlades, color);
      placedBlades++;
    }
    bladeInst.count = placedBlades;
    bladeInst.instanceMatrix.needsUpdate = true;
    if (bladeInst.instanceColor) bladeInst.instanceColor.needsUpdate = true;
    bladeInst.computeBoundingSphere();
    group.add(bladeInst);

    return { group, interactables: [mossInst] };
  }

  dispose() {
    this.sharedGeos.forEach((g) => g.dispose());
    this.sharedMats.forEach((m) => m.dispose());
  }
}
