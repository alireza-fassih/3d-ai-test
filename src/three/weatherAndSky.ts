import * as THREE from 'three';
import { ProceduralTextureSet } from './textures';
import { WeatherMode } from '../types/terrarium';

// Pre-allocated scratch colors & vectors (zero GC in loop)
const _skyColor = new THREE.Color();
const _hemiSky = new THREE.Color();
const _hemiGround = new THREE.Color();
const _sunColor = new THREE.Color();
const _rimColor = new THREE.Color();
const _stormTint = new THREE.Color(0x28363c);
const _rainTint = new THREE.Color(0x4b5c63);
const _mistTint = new THREE.Color(0x889992);
const _flashColor = new THREE.Color(0xdbeeff);

// Keyframe palette stops for 24-hour solar cycle
interface SkyKeyframe {
  hour: number;
  sky: number;
  hemiSky: number;
  hemiGround: number;
  sun: number;
  sunIntensity: number;
  hemiIntensity: number;
}

const SKY_KEYFRAMES: SkyKeyframe[] = [
  { hour: 0, sky: 0x0b1118, hemiSky: 0x263957, hemiGround: 0x0f1916, sun: 0x89a9e0, sunIntensity: 0.72, hemiIntensity: 0.55 },
  { hour: 4.5, sky: 0x111926, hemiSky: 0x35486e, hemiGround: 0x121c18, sun: 0x99b3e6, sunIntensity: 0.68, hemiIntensity: 0.55 },
  { hour: 6.2, sky: 0x3d3036, hemiSky: 0xf4a87e, hemiGround: 0x262922, sun: 0xffb370, sunIntensity: 1.85, hemiIntensity: 0.78 },
  { hour: 8.5, sky: 0x2c3c3c, hemiSky: 0xd9ebee, hemiGround: 0x243025, sun: 0xfff1d6, sunIntensity: 2.35, hemiIntensity: 0.92 },
  { hour: 12.5, sky: 0x283838, hemiSky: 0xe6f2f5, hemiGround: 0x293829, sun: 0xfff8ea, sunIntensity: 2.65, hemiIntensity: 1.0 },
  { hour: 16.5, sky: 0x2f3b38, hemiSky: 0xf0e0c9, hemiGround: 0x283024, sun: 0xffe0b0, sunIntensity: 2.25, hemiIntensity: 0.88 },
  { hour: 18.6, sky: 0x3a2a2e, hemiSky: 0xe68b67, hemiGround: 0x1e211c, sun: 0xff9352, sunIntensity: 1.75, hemiIntensity: 0.72 },
  { hour: 20.5, sky: 0x121922, hemiSky: 0x2d4366, hemiGround: 0x111a16, sun: 0x89a9e0, sunIntensity: 0.75, hemiIntensity: 0.58 },
  { hour: 24.0, sky: 0x0b1118, hemiSky: 0x263957, hemiGround: 0x0f1916, sun: 0x89a9e0, sunIntensity: 0.72, hemiIntensity: 0.55 },
];

export class WeatherAndSkySystem {
  private scene: THREE.Scene;
  private sunLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private interiorNightLight: THREE.PointLight;

  // Starfield
  private starPoints: THREE.Points;
  private starMat: THREE.PointsMaterial;

  // Rain streaks
  private rainLines: THREE.LineSegments;
  private rainPositions: Float32Array;
  private rainSpeeds: Float32Array;
  private rainCount = 460;
  private rainMat: THREE.LineBasicMaterial;

  // Mist puffs (inside terrarium)
  private mistPoints: THREE.Points;
  private mistPositions: Float32Array;
  private mistSeeds: Float32Array;
  private mistCount = 56;
  private mistMat: THREE.PointsMaterial;

  // Sun motes & Night fireflies (inside terrarium)
  private motePoints: THREE.Points;
  private motePositions: Float32Array;
  private motePhases: Float32Array;
  private moteCount = 48;
  private moteMat: THREE.PointsMaterial;

  // Lightning state
  private lightningTimer = 4.5;
  private lightningFlash = 0;

  // Manual mist burst boost
  private manualMistBurst = 0;

  public nightFactor = 0;
  public stormWindStrength = 0;

  constructor(scene: THREE.Scene, textures: ProceduralTextureSet, isSoftwareGl: boolean) {
    this.scene = scene;

    scene.background = new THREE.Color(0x283838);
    scene.fog = new THREE.FogExp2(0x283838, 0.036);

    // 1. Key Light (Sun / Moon)
    this.sunLight = new THREE.DirectionalLight(0xfff8ea, 2.5);
    this.sunLight.position.set(5, 8, 4);
    this.sunLight.castShadow = !isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 1;
    this.sunLight.shadow.camera.far = 22;
    const d = 4.5;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.sunLight.target.position.set(0, 1.0, 0);
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    // 2. Cool Rim / Backlight to separate brass & glass contours
    this.rimLight = new THREE.DirectionalLight(0xaad0e6, 0.7);
    this.rimLight.position.set(-5, 5, -6);
    scene.add(this.rimLight);

    // 3. Hemisphere Sky/Ground Fill
    this.hemiLight = new THREE.HemisphereLight(0xe6f2f5, 0x293829, 0.95);
    scene.add(this.hemiLight);

    // 4. Subtle Interior Bioluminescent / Night Ambient Glow
    this.interiorNightLight = new THREE.PointLight(0x4bf2bd, 0.0, 4.2, 1.8);
    this.interiorNightLight.position.set(-0.6, 1.2, 0.35);
    scene.add(this.interiorNightLight);

    // 5. Starfield Dome (fades in at night)
    const starCount = 320;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(0.15 + Math.random() * 0.85); // upper hemisphere
      const r = 18 + Math.random() * 6;
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.starMat = new THREE.PointsMaterial({
      color: 0xe6efff,
      size: 0.12,
      map: textures.softParticle,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.starPoints = new THREE.Points(starGeo, this.starMat);
    scene.add(this.starPoints);

    // 6. Rain Streaks (LineSegments)
    this.rainPositions = new Float32Array(this.rainCount * 6);
    this.rainSpeeds = new Float32Array(this.rainCount);
    for (let i = 0; i < this.rainCount; i++) {
      this.resetRainDrop(i, true);
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    this.rainMat = new THREE.LineBasicMaterial({
      color: 0xc2dce8,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(rainGeo, this.rainMat);
    this.rainLines.frustumCulled = false;
    scene.add(this.rainLines);

    // 7. Interior Mist Clouds (Soft Points)
    this.mistPositions = new Float32Array(this.mistCount * 3);
    this.mistSeeds = new Float32Array(this.mistCount);
    for (let i = 0; i < this.mistCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * 1.9;
      this.mistPositions[i * 3] = Math.cos(a) * r;
      this.mistPositions[i * 3 + 1] = 0.85 + Math.random() * 1.5;
      this.mistPositions[i * 3 + 2] = Math.sin(a) * r;
      this.mistSeeds[i] = Math.random() * Math.PI * 2;
    }
    const mistGeo = new THREE.BufferGeometry();
    mistGeo.setAttribute('position', new THREE.BufferAttribute(this.mistPositions, 3));
    this.mistMat = new THREE.PointsMaterial({
      color: 0xe3efe9,
      size: 0.85,
      map: textures.softParticle,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.mistPoints = new THREE.Points(mistGeo, this.mistMat);
    this.mistPoints.renderOrder = 8;
    scene.add(this.mistPoints);

    // 8. Interior Sun Motes / Night Fireflies
    this.motePositions = new Float32Array(this.moteCount * 3);
    this.motePhases = new Float32Array(this.moteCount);
    for (let i = 0; i < this.moteCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 0.2 + Math.random() * 1.75;
      this.motePositions[i * 3] = Math.cos(a) * r;
      this.motePositions[i * 3 + 1] = 0.9 + Math.random() * 1.75;
      this.motePositions[i * 3 + 2] = Math.sin(a) * r;
      this.motePhases[i] = Math.random() * Math.PI * 2;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(this.motePositions, 3));
    this.moteMat = new THREE.PointsMaterial({
      color: 0xfff0b5,
      size: 0.085,
      map: textures.softParticle,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.motePoints = new THREE.Points(moteGeo, this.moteMat);
    this.motePoints.renderOrder = 7;
    scene.add(this.motePoints);
  }

  private resetRainDrop(idx: number, randomY: boolean) {
    const x = (Math.random() - 0.5) * 14;
    const z = (Math.random() - 0.5) * 14;
    const y = randomY ? Math.random() * 10 : 9.2 + Math.random() * 1.8;
    const base = idx * 6;
    this.rainPositions[base] = x;
    this.rainPositions[base + 1] = y;
    this.rainPositions[base + 2] = z;
    this.rainPositions[base + 3] = x - 0.06;
    this.rainPositions[base + 4] = y + 0.34;
    this.rainPositions[base + 5] = z - 0.03;
    this.rainSpeeds[idx] = 8.5 + Math.random() * 4.5;
  }

  public triggerMistBurst() {
    this.manualMistBurst = 1.0;
  }

  private sampleKeyframes(hour: number) {
    const h = ((hour % 24) + 24) % 24;
    let a = SKY_KEYFRAMES[0];
    let b = SKY_KEYFRAMES[SKY_KEYFRAMES.length - 1];
    for (let i = 0; i < SKY_KEYFRAMES.length - 1; i++) {
      if (h >= SKY_KEYFRAMES[i].hour && h <= SKY_KEYFRAMES[i + 1].hour) {
        a = SKY_KEYFRAMES[i];
        b = SKY_KEYFRAMES[i + 1];
        break;
      }
    }
    const span = Math.max(0.001, b.hour - a.hour);
    const t = THREE.MathUtils.smoothstep((h - a.hour) / span, 0, 1);

    _skyColor.setHex(a.sky).lerp(_rimColor.setHex(b.sky), t);
    _hemiSky.setHex(a.hemiSky).lerp(_rimColor.setHex(b.hemiSky), t);
    _hemiGround.setHex(a.hemiGround).lerp(_rimColor.setHex(b.hemiGround), t);
    _sunColor.setHex(a.sun).lerp(_rimColor.setHex(b.sun), t);

    const sunIntensity = THREE.MathUtils.lerp(a.sunIntensity, b.sunIntensity, t);
    const hemiIntensity = THREE.MathUtils.lerp(a.hemiIntensity, b.hemiIntensity, t);
    return { sunIntensity, hemiIntensity };
  }

  public update(
    dt: number,
    elapsed: number,
    timeOfDay: number,
    weather: WeatherMode,
    humidity: number,
    ventOpen: boolean,
  ) {
    const clampedDt = Math.min(dt, 0.05);
    const { sunIntensity, hemiIntensity } = this.sampleKeyframes(timeOfDay);

    // Night factor: 0 in full day, 1 at night
    const sunAngle = ((timeOfDay - 6) / 24) * Math.PI * 2; // 6am=0, 12pm=PI/2, 6pm=PI
    const sunSin = Math.sin(sunAngle);
    this.nightFactor = THREE.MathUtils.clamp(THREE.MathUtils.smoothstep(-sunSin, -0.05, 0.35), 0, 1);

    // Sun or Moon orbit position
    const orbitAngle = sunSin >= -0.05 ? sunAngle : sunAngle + Math.PI;
    const elev = Math.max(0.24, Math.abs(Math.sin(orbitAngle)) * 0.92 + 0.16);
    const horiz = Math.cos(orbitAngle);
    const radius = 8.5;
    this.sunLight.position.set(
      horiz * radius,
      elev * radius,
      Math.sin(orbitAngle * 0.5) * 4.5 + 3.2,
    );

    // Weather atmospheric adjustments
    let weatherSunMul = 1.0;
    let fogDensity = 0.032;
    let targetWind = 0.25;

    if (weather === 'mist') {
      weatherSunMul = 0.72;
      fogDensity = 0.052;
      _skyColor.lerp(_mistTint, 0.28);
      _hemiSky.lerp(_mistTint, 0.25);
      targetWind = 0.32;
    } else if (weather === 'rain') {
      weatherSunMul = 0.55;
      fogDensity = 0.048;
      _skyColor.lerp(_rainTint, 0.42);
      _hemiSky.lerp(_rainTint, 0.45);
      targetWind = 0.65;
    } else if (weather === 'storm') {
      weatherSunMul = 0.38;
      fogDensity = 0.062;
      _skyColor.lerp(_stormTint, 0.58);
      _hemiSky.lerp(_stormTint, 0.55);
      targetWind = 1.15;

      // Occasional storm lightning
      this.lightningTimer -= clampedDt;
      if (this.lightningTimer <= 0) {
        this.lightningFlash = 1.0;
        this.lightningTimer = 4.0 + Math.random() * 6.5;
      }
    }

    this.stormWindStrength = THREE.MathUtils.damp(this.stormWindStrength, targetWind, 3.5, clampedDt);
    this.lightningFlash = THREE.MathUtils.damp(this.lightningFlash, 0, 11.0, clampedDt);
    this.manualMistBurst = THREE.MathUtils.damp(this.manualMistBurst, 0, 0.45, clampedDt);

    if (this.lightningFlash > 0.02) {
      _skyColor.lerp(_flashColor, this.lightningFlash * 0.45);
      _sunColor.lerp(_flashColor, this.lightningFlash * 0.8);
    }

    // Apply Sky, Fog, and Light values
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.copy(_skyColor);
    }
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(_skyColor);
      this.scene.fog.density = fogDensity;
    }

    this.sunLight.color.copy(_sunColor);
    this.sunLight.intensity = sunIntensity * weatherSunMul + this.lightningFlash * 3.8;
    this.hemiLight.color.copy(_hemiSky);
    this.hemiLight.groundColor.copy(_hemiGround);
    this.hemiLight.intensity = hemiIntensity * (weather === 'storm' ? 0.78 : 1.0);

    // Subtle rim light shifts cool indigo at night, crisp warm-cyan in day
    this.rimLight.color.setHex(this.nightFactor > 0.5 ? 0x6280b8 : 0xaad0e6);
    this.rimLight.intensity = THREE.MathUtils.lerp(0.68, 0.45, this.nightFactor);

    // Interior bioluminescence glow at night
    this.interiorNightLight.intensity =
      this.nightFactor * (1.15 + Math.sin(elapsed * 1.4) * 0.18);

    // Starfield visibility
    const clearNight = this.nightFactor * (weather === 'clear' ? 1.0 : weather === 'mist' ? 0.35 : 0.05);
    this.starMat.opacity = clearNight * (0.75 + Math.sin(elapsed * 0.8) * 0.12);
    this.starPoints.visible = this.starMat.opacity > 0.02;

    // Rain particle update
    const rainActive = weather === 'rain' || weather === 'storm';
    const targetRainOpacity = weather === 'storm' ? 0.52 : weather === 'rain' ? 0.34 : 0;
    this.rainMat.opacity = THREE.MathUtils.damp(this.rainMat.opacity, targetRainOpacity, 5.0, clampedDt);
    this.rainLines.visible = this.rainMat.opacity > 0.015;

    if (this.rainLines.visible) {
      const speedMul = weather === 'storm' ? 1.45 : 1.0;
      const windSkew = weather === 'storm' ? -0.15 : -0.05;
      for (let i = 0; i < this.rainCount; i++) {
        const base = i * 6;
        const dy = this.rainSpeeds[i] * speedMul * clampedDt;
        const dx = windSkew * dy;
        this.rainPositions[base] += dx;
        this.rainPositions[base + 1] -= dy;
        this.rainPositions[base + 3] = this.rainPositions[base] + windSkew * 0.42;
        this.rainPositions[base + 4] = this.rainPositions[base + 1] + 0.36;

        // Avoid rain passing straight inside closed glass dome (keep outside cylinder radius 2.65 if below roof)
        const px = this.rainPositions[base];
        const py = this.rainPositions[base + 1];
        const pz = this.rainPositions[base + 2];
        const insideGlass = px * px + pz * pz < 2.55 * 2.55 && py < 3.6 && py > 0.25;
        if (py < 0.05 || (insideGlass && !ventOpen)) {
          this.resetRainDrop(i, false);
        }
      }
      this.rainLines.geometry.attributes.position.needsUpdate = true;
    }

    // Interior Mist Puffs update
    const baseMist =
      weather === 'mist'
        ? 0.28
        : weather === 'rain'
          ? 0.16
          : weather === 'storm'
            ? 0.2
            : Math.max(0, (humidity - 62) / 160);
    const ventScale = ventOpen ? 0.65 : 1.0;
    const targetMistOpacity = Math.min(0.42, (baseMist + this.manualMistBurst * 0.34) * ventScale);
    this.mistMat.opacity = THREE.MathUtils.damp(this.mistMat.opacity, targetMistOpacity, 2.5, clampedDt);
    this.mistPoints.visible = this.mistMat.opacity > 0.01;

    if (this.mistPoints.visible) {
      for (let i = 0; i < this.mistCount; i++) {
        const s = this.mistSeeds[i];
        const ix = i * 3;
        this.mistPositions[ix] += Math.sin(elapsed * 0.35 + s) * clampedDt * 0.14;
        this.mistPositions[ix + 2] += Math.cos(elapsed * 0.28 + s * 1.3) * clampedDt * 0.14;
        this.mistPositions[ix + 1] += (ventOpen ? 0.14 : 0.03) * clampedDt;

        // Keep mist swirled inside the glass dome
        const r = Math.hypot(this.mistPositions[ix], this.mistPositions[ix + 2]);
        if (r > 2.05) {
          this.mistPositions[ix] *= 0.96;
          this.mistPositions[ix + 2] *= 0.96;
        }
        const maxH = ventOpen ? 3.9 : 2.65;
        if (this.mistPositions[ix + 1] > maxH) {
          this.mistPositions[ix + 1] = 0.85 + (s % 0.4);
        }
      }
      this.mistPoints.geometry.attributes.position.needsUpdate = true;
    }

    // Interior Sun Motes (day) / Fireflies (night)
    const isNight = this.nightFactor > 0.45;
    if (isNight) {
      this.moteMat.color.setHex(0xa8ff78);
      this.moteMat.size = 0.095;
      this.moteMat.opacity = THREE.MathUtils.damp(
        this.moteMat.opacity,
        weather === 'storm' ? 0.25 : 0.78,
        3.0,
        clampedDt,
      );
    } else {
      this.moteMat.color.setHex(0xfff0b5);
      this.moteMat.size = 0.06;
      this.moteMat.opacity = THREE.MathUtils.damp(
        this.moteMat.opacity,
        weather === 'clear' ? 0.45 : 0.14,
        3.0,
        clampedDt,
      );
    }

    for (let i = 0; i < this.moteCount; i++) {
      const p = this.motePhases[i];
      const ix = i * 3;
      this.motePositions[ix] += Math.sin(elapsed * 0.6 + p) * clampedDt * 0.12;
      this.motePositions[ix + 1] += Math.cos(elapsed * 0.8 + p * 1.7) * clampedDt * 0.09;
      this.motePositions[ix + 2] += Math.cos(elapsed * 0.55 + p * 0.9) * clampedDt * 0.12;

      const r = Math.hypot(this.motePositions[ix], this.motePositions[ix + 2]);
      if (r > 2.0) {
        this.motePositions[ix] *= 0.94;
        this.motePositions[ix + 2] *= 0.94;
      }
      if (this.motePositions[ix + 1] < 0.85) this.motePositions[ix + 1] = 0.88;
      if (this.motePositions[ix + 1] > 2.8) this.motePositions[ix + 1] = 2.75;
    }
    this.motePoints.geometry.attributes.position.needsUpdate = true;
  }

  public dispose() {
    this.starPoints.geometry.dispose();
    this.starMat.dispose();
    this.rainLines.geometry.dispose();
    this.rainMat.dispose();
    this.mistPoints.geometry.dispose();
    this.mistMat.dispose();
    this.motePoints.geometry.dispose();
    this.moteMat.dispose();
  }
}
