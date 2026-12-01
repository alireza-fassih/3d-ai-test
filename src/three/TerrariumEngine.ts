import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createProceduralTextures, ProceduralTextureSet } from './textures';
import {
  buildTerrariumVessel,
  groundHeightAt,
  PLANTABLE_RADIUS,
  POOL_CENTER_X,
  POOL_CENTER_Z,
  TerrariumVesselRefs,
} from './terrariumVessel';
import { AnimatedFloraHandle, ProceduralFloraFactory } from './floraBuilders';
import { WeatherAndSkySystem } from './weatherAndSky';
import {
  CameraPreset,
  FloraSpecies,
  SpecimenInfo,
  TerrariumControlsState,
} from '../types/terrarium';

// Pre-allocated scratch vectors (zero GC inside animation loop)
const _pointer = new THREE.Vector2();
const _targetCamPos = new THREE.Vector3();
const _targetCtrlPos = new THREE.Vector3();

const CAMERA_PRESETS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  overview: { pos: [5.4, 3.6, 5.8], target: [0, 1.45, 0] },
  canopy: { pos: [2.75, 2.75, 2.95], target: [-0.25, 1.35, -0.2] },
  forestFloor: { pos: [2.9, 1.55, 3.1], target: [0.1, 0.95, 0.1] },
  macro: { pos: [1.65, 1.48, 2.45], target: [-0.35, 1.05, 0.2] },
};

export interface TerrariumCallbacks {
  onSelectSpecimen: (specimen: SpecimenInfo | null) => void;
  onTimeTick: (newHour: number) => void;
  onPlantCountChange: (count: number) => void;
  onContextLost: (lost: boolean) => void;
}

export class TerrariumEngine {
  private container: HTMLElement;
  private callbacks: TerrariumCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private isSoftwareGl: boolean;

  private textures: ProceduralTextureSet;
  private vessel: TerrariumVesselRefs;
  private floraFactory: ProceduralFloraFactory;
  private weatherSky: WeatherAndSkySystem;

  private floraRoot: THREE.Group;
  private hardscapeRoot: THREE.Group;
  private floraHandles: AnimatedFloraHandle[] = [];
  private interactables: THREE.Object3D[] = [];

  private raycaster = new THREE.Raycaster();
  private state: TerrariumControlsState;
  private clock = new THREE.Clock();
  private frameId = 0;
  private disposed = false;

  // Camera transition state
  private cameraTransitioning = false;
  private activeCamPreset: CameraPreset = 'overview';

  // Pointer drag guard
  private downX = 0;
  private downY = 0;
  private lastUiTimeEmit = 0;
  private lastHoverCheck = 0;

  // Vent animation state
  private currentVentAngle = 0;

  constructor(
    container: HTMLElement,
    initialState: TerrariumControlsState,
    callbacks: TerrariumCallbacks,
  ) {
    this.container = container;
    this.state = { ...initialState };
    this.callbacks = callbacks;

    // 1. Software WebGL probe (renderer string only, frees probe context immediately)
    this.isSoftwareGl = (() => {
      const probeCanvas = document.createElement('canvas');
      const gl = probeCanvas.getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    // 2. Renderer setup
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    // 3. Scene & Studio RoomEnvironment Reflection
    this.scene = new THREE.Scene();
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    // 4. Camera & OrbitControls
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 60);
    const preset = CAMERA_PRESETS[initialState.cameraPreset];
    this.camera.position.set(...preset.pos);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(...preset.target);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.controls.enablePan = false;
    this.controls.minDistance = 2.4;
    this.controls.maxDistance = 12.5;
    this.controls.minPolarAngle = 0.22;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.04;
    this.controls.update();

    this.controls.addEventListener('start', () => {
      // Immediately yield camera transitions to manual user orbit
      this.cameraTransitioning = false;
    });

    // 5. Procedural Textures, Vessel, Sky & Initial Botanical Ecosystem
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);
    this.vessel = buildTerrariumVessel(this.textures, this.isSoftwareGl);
    this.scene.add(this.vessel.root);

    this.weatherSky = new WeatherAndSkySystem(this.scene, this.textures, this.isSoftwareGl);
    this.floraFactory = new ProceduralFloraFactory(this.textures);

    this.hardscapeRoot = new THREE.Group();
    this.floraRoot = new THREE.Group();
    this.scene.add(this.hardscapeRoot);
    this.scene.add(this.floraRoot);

    this.populateDefaultHardscape();
    this.populateDefaultFlora();

    // Pre-warm shaders on GPU devices
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // 6. Event Listeners
    this.bindEvents();

    // 7. Start Render Loop
    this.clock.start();
    this.tick();
  }

  private populateDefaultHardscape() {
    const driftwood = this.floraFactory.createDriftwood(-0.42, -0.35);
    this.hardscapeRoot.add(driftwood);

    const bouldersMain = this.floraFactory.createSlateBoulders(0.92, -0.58, 7);
    this.hardscapeRoot.add(bouldersMain);

    const bouldersPool = this.floraFactory.createSlateBoulders(0.12, 1.05, 19);
    bouldersPool.scale.setScalar(0.76);
    this.hardscapeRoot.add(bouldersPool);

    const groundCover = this.floraFactory.createInstancedGroundCover();
    this.hardscapeRoot.add(groundCover.group);

    this.interactables.push(
      ...this.vessel.interactables,
      driftwood,
      bouldersMain,
      bouldersPool,
      ...groundCover.interactables,
    );
  }

  private populateDefaultFlora() {
    const placements: Array<{ species: FloraSpecies; x: number; z: number; scale: number; seed: number }> = [
      // Lush ferns along the terraced rear ridge
      { species: 'fern', x: -1.12, z: -0.95, scale: 1.15, seed: 11 },
      { species: 'fern', x: -1.35, z: 0.15, scale: 0.96, seed: 23 },
      { species: 'fern', x: 0.25, z: -1.25, scale: 1.05, seed: 37 },

      // Rosette succulents on sunnier slate slopes
      { species: 'succulent', x: 1.32, z: -0.2, scale: 1.0, seed: 41 },
      { species: 'succulent', x: 1.48, z: -0.68, scale: 0.82, seed: 47 },
      { species: 'succulent', x: -0.32, z: 1.35, scale: 0.92, seed: 53 },
      { species: 'succulent', x: 0.15, z: -0.15, scale: 0.78, seed: 59 },

      // Bioluminescent Mycena clusters nestled in shaded damp zones
      { species: 'mushroom', x: -0.68, z: 0.42, scale: 1.08, seed: 61 },
      { species: 'mushroom', x: -0.25, z: -0.65, scale: 0.9, seed: 67 },
      { species: 'mushroom', x: 0.28, z: 0.48, scale: 0.78, seed: 73 },

      // Woodland bellflowers lifting over moss carpet
      { species: 'blossom', x: -0.95, z: 0.95, scale: 1.05, seed: 83 },
      { species: 'blossom', x: 0.78, z: -1.05, scale: 0.95, seed: 89 },
      { species: 'blossom', x: -0.05, z: 0.65, scale: 0.88, seed: 97 },
    ];

    for (const p of placements) {
      const handle = this.floraFactory.createBySpecies(p.species, p.x, p.z, p.scale, p.seed, false);
      this.floraRoot.add(handle.group);
      this.floraHandles.push(handle);
    }

    this.callbacks.onPlantCountChange(this.floraHandles.length);
  }

  public syncState(next: TerrariumControlsState) {
    const presetChanged = next.cameraPreset !== this.activeCamPreset;
    this.state = { ...next };

    if (presetChanged) {
      this.activeCamPreset = next.cameraPreset;
      const p = CAMERA_PRESETS[next.cameraPreset];
      _targetCamPos.set(...p.pos);
      _targetCtrlPos.set(...p.target);
      this.cameraTransitioning = true;
    }
  }

  public triggerMistBurst() {
    this.weatherSky.triggerMistBurst();
  }

  public resetFlora() {
    for (const h of this.floraHandles) {
      this.floraRoot.remove(h.group);
    }
    this.floraHandles = [];
    this.populateDefaultFlora();
    this.callbacks.onSelectSpecimen(null);
  }

  public removeSpecimen(id: string) {
    const idx = this.floraHandles.findIndex((h) => h.group.userData.specimen?.id === id);
    if (idx !== -1) {
      const handle = this.floraHandles[idx];
      this.floraRoot.remove(handle.group);
      this.floraHandles.splice(idx, 1);
      this.callbacks.onPlantCountChange(this.floraHandles.length);
      this.callbacks.onSelectSpecimen(null);
    }
  }

  public focusOnSpecimen(specimenId: string) {
    // Find matching object among flora or hardscape
    let targetObj: THREE.Object3D | undefined = this.floraHandles.find(
      (h) => h.group.userData.specimen?.id === specimenId,
    )?.group;
    if (!targetObj) {
      targetObj = this.interactables.find((o) => o.userData.specimen?.id === specimenId);
    }
    if (!targetObj) return;

    const worldPos = new THREE.Vector3();
    targetObj.getWorldPosition(worldPos);
    _targetCtrlPos.set(worldPos.x, worldPos.y + 0.2, worldPos.z);
    _targetCamPos.set(worldPos.x + 1.85, worldPos.y + 1.05, worldPos.z + 2.05);
    this.cameraTransitioning = true;
  }

  private bindEvents() {
    const canvas = this.renderer.domElement;

    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('webglcontextlost', this.onContextLost);
    canvas.addEventListener('webglcontextrestored', this.onContextRestored);
    window.addEventListener('resize', this.onResize);
  }

  private onContextLost = (e: Event) => {
    e.preventDefault();
    this.callbacks.onContextLost(true);
  };

  private onContextRestored = () => {
    this.callbacks.onContextLost(false);
  };

  private onPointerDown = (e: PointerEvent) => {
    this.downX = e.clientX;
    this.downY = e.clientY;
  };

  private updatePointerNdc(e: PointerEvent) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    _pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    _pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private onPointerMove = (e: PointerEvent) => {
    const now = performance.now();
    if (now - this.lastHoverCheck < 60) return; // throttle hover checks
    this.lastHoverCheck = now;

    this.updatePointerNdc(e);
    if (this.state.interactionMode === 'plant') {
      this.raycaster.layers.set(0);
      this.raycaster.setFromCamera(_pointer, this.camera);
      const hits = this.raycaster.intersectObject(this.vessel.terrainMesh, false);
      if (hits.length > 0) {
        const pt = hits[0].point;
        const inside = Math.hypot(pt.x, pt.z) <= PLANTABLE_RADIUS;
        const outsidePool = Math.hypot(pt.x - POOL_CENTER_X, pt.z - POOL_CENTER_Z) >= 0.65;
        this.renderer.domElement.style.cursor = inside && outsidePool ? 'crosshair' : 'not-allowed';
      } else {
        this.renderer.domElement.style.cursor = 'grab';
      }
      return;
    }

    // Inspect mode hover
    this.raycaster.layers.set(1);
    this.raycaster.setFromCamera(_pointer, this.camera);
    const targets = [
      ...this.floraHandles.map((h) => h.group),
      ...this.interactables,
    ];
    const hits = this.raycaster.intersectObjects(targets, true);
    this.renderer.domElement.style.cursor = hits.length > 0 ? 'pointer' : 'grab';
  };

  private onPointerUp = (e: PointerEvent) => {
    const dist = Math.hypot(e.clientX - this.downX, e.clientY - this.downY);
    if (dist > 6) return; // Ignore orbit drags

    this.updatePointerNdc(e);

    if (this.state.interactionMode === 'plant') {
      this.raycaster.layers.set(0);
      this.raycaster.setFromCamera(_pointer, this.camera);
      const hits = this.raycaster.intersectObject(this.vessel.terrainMesh, false);
      if (hits.length > 0) {
        const pt = hits[0].point;
        const r = Math.hypot(pt.x, pt.z);
        const dPool = Math.hypot(pt.x - POOL_CENTER_X, pt.z - POOL_CENTER_Z);
        if (r <= PLANTABLE_RADIUS && dPool >= 0.65) {
          const seed = Math.floor(Math.random() * 10000);
          const scale = 0.85 + Math.random() * 0.35;
          const handle = this.floraFactory.createBySpecies(
            this.state.plantSpecies,
            pt.x,
            pt.z,
            scale,
            seed,
            true,
          );
          this.floraRoot.add(handle.group);
          this.floraHandles.push(handle);
          this.callbacks.onPlantCountChange(this.floraHandles.length);
          this.callbacks.onSelectSpecimen(handle.group.userData.specimen as SpecimenInfo);
        }
      }
      return;
    }

    // Inspect mode click
    this.raycaster.layers.set(1);
    this.raycaster.setFromCamera(_pointer, this.camera);
    const targets = [
      ...this.floraHandles.map((h) => h.group),
      ...this.interactables,
    ];
    const hits = this.raycaster.intersectObjects(targets, true);
    if (hits.length > 0) {
      let curr: THREE.Object3D | null = hits[0].object;
      let info: SpecimenInfo | null = null;
      while (curr) {
        if (curr.userData.specimen) {
          info = curr.userData.specimen as SpecimenInfo;
          break;
        }
        curr = curr.parent;
      }
      this.callbacks.onSelectSpecimen(info);
    } else {
      this.callbacks.onSelectSpecimen(null);
    }
  };

  private onResize = () => {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (status === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.disposed) return;

    const dt = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.elapsedTime;

    // 1. Advance Day/Night cycle when Auto-Cycle is active
    if (this.state.autoCycle) {
      // 1x = 24 hours in ~72 seconds
      this.state.timeOfDay = (this.state.timeOfDay + dt * 0.33 * this.state.cycleSpeed) % 24;
      if (elapsed - this.lastUiTimeEmit > 0.12) {
        this.lastUiTimeEmit = elapsed;
        this.callbacks.onTimeTick(this.state.timeOfDay);
      }
    }

    // 2. Smoothly damp camera preset transitions
    if (this.cameraTransitioning) {
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _targetCamPos.x, 4.5, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _targetCamPos.y, 4.5, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _targetCamPos.z, 4.5, dt);
      this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, _targetCtrlPos.x, 5.0, dt);
      this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, _targetCtrlPos.y, 5.0, dt);
      this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, _targetCtrlPos.z, 5.0, dt);

      if (
        this.camera.position.distanceTo(_targetCamPos) < 0.025 &&
        this.controls.target.distanceTo(_targetCtrlPos) < 0.025
      ) {
        this.cameraTransitioning = false;
      }
    }
    this.controls.update();

    // 3. Update Weather, Sky, Fog, Sun & Particles
    this.weatherSky.update(
      dt,
      elapsed,
      this.state.timeOfDay,
      this.state.weatherMode,
      this.state.humidity,
      this.state.ventOpen,
    );

    // 4. Update Hinged Skylight Vent Lid & Inner Glass Condensation
    const targetVentAngle = this.state.ventOpen ? -0.52 : 0;
    this.currentVentAngle = THREE.MathUtils.damp(this.currentVentAngle, targetVentAngle, 6.0, dt);
    this.vessel.ventGroup.rotation.x = this.currentVentAngle;

    const weatherCondense =
      this.state.weatherMode === 'mist'
        ? 0.24
        : this.state.weatherMode === 'rain'
          ? 0.34
          : this.state.weatherMode === 'storm'
            ? 0.42
            : 0.06;
    const humCondense = Math.max(0, (this.state.humidity - 35) / 145);
    const ventRelief = this.state.ventOpen ? 0.45 : 1.0;
    const targetCondOpacity = Math.min(0.68, (weatherCondense + humCondense) * ventRelief);
    this.vessel.condensationMaterial.opacity = THREE.MathUtils.damp(
      this.vessel.condensationMaterial.opacity,
      targetCondOpacity,
      2.5,
      dt,
    );

    // 5. Update Water Pool Ripples
    this.vessel.waterUniforms.uTime.value = elapsed;
    const targetRainRipple =
      this.state.weatherMode === 'storm'
        ? 1.0
        : this.state.weatherMode === 'rain'
          ? 0.65
          : this.state.ventOpen
            ? 0.1
            : 0.0;
    this.vessel.waterUniforms.uRainIntensity.value = THREE.MathUtils.damp(
      this.vessel.waterUniforms.uRainIntensity.value,
      targetRainRipple,
      4.0,
      dt,
    );

    // 6. Animate Flora Sway, Spring Planting Growth & Night Bioluminescence
    const swayAmp =
      (this.state.ventOpen ? 0.036 : 0.014) *
      (1 + this.weatherSky.stormWindStrength * (this.state.ventOpen ? 1.8 : 0.6));
    const nightGlow = this.weatherSky.nightFactor;

    for (let i = 0; i < this.floraHandles.length; i++) {
      const h = this.floraHandles[i];

      // Spring-grow newly planted specimens
      if (Math.abs(h.currentScale - h.targetScale) > 0.002) {
        h.currentScale = THREE.MathUtils.damp(h.currentScale, h.targetScale, 6.5, dt);
        h.group.scale.setScalar(h.currentScale);
      }

      // Gentle sway on fronds & stems
      for (let j = 0; j < h.swayParts.length; j++) {
        const part = h.swayParts[j];
        const wave = Math.sin(elapsed * 1.45 + h.phase + j * 0.7) * swayAmp;
        part.rotation.z = wave;
        part.rotation.x = Math.cos(elapsed * 1.1 + h.phase + j) * swayAmp * 0.6;
      }

      // Mushroom bioluminescence at dusk & night
      for (let g = 0; g < h.glowMaterials.length; g++) {
        const mat = h.glowMaterials[g];
        const pulse = 0.85 + Math.sin(elapsed * 1.6 + h.phase) * 0.15;
        mat.emissiveIntensity = THREE.MathUtils.lerp(0.08, 1.35 * pulse, nightGlow);
      }
    }

    // 7. Render
    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    canvas.removeEventListener('pointerup', this.onPointerUp);
    canvas.removeEventListener('pointermove', this.onPointerMove);
    canvas.removeEventListener('webglcontextlost', this.onContextLost);
    canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
    window.removeEventListener('resize', this.onResize);

    this.controls.dispose();
    this.weatherSky.dispose();
    this.floraFactory.dispose();
    this.vessel.dispose();
    this.textures.dispose();
    if (this.scene.environment) {
      this.scene.environment.dispose();
    }
    this.renderer.dispose();
    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
