import * as THREE from 'three';
import { createProceduralTextures } from './ProceduralTextures.js';
import { WeatherSystem } from './WeatherSystem.js';
import { FrogSystem } from './FrogSystem.js';
import { BoatSystem } from './BoatSystem.js';
import { FishSystem } from './FishSystem.js';
import { EffectManager } from './EffectManager.js';

/**
 * Main Three.js 3D environment & animation engine for PESCARUL.
 * Vertical 9:16 composition (reference 1080x1920), cinematic third-person view,
 * animated water, wooden pontoon, articulated fisherman + bending rod + dynamic line,
 * shoreline trees, rocks, reeds, and non-blocking delta-time animation loop.
 */
export class Game {
  constructor({ canvas, settings, bus, logger }) {
    this.canvas = canvas;
    this.settings = settings;
    this.bus = bus;
    this.logger = logger;

    this.clock = new THREE.Clock();
    this.elapsed = 0;
    this.rafId = null;
    this.running = false;
    this.frameHandlers = [];

    // Metrics
    this.fps = 60;
    this._fpsFrames = 0;
    this._fpsTimer = 0;

    this._initRenderer();
    this._initScene();
    this._initCamera();

    this.textures = createProceduralTextures();
    this.weatherSystem = new WeatherSystem(this.scene, this.textures, bus, logger);
    this.frogSystem = new FrogSystem(this.scene, bus, logger);
    this.boatSystem = new BoatSystem(this.scene, this.textures, bus);
    this.fishSystem = new FishSystem(this.scene);
    this.effectManager = new EffectManager(this.scene, this.textures);

    this._buildLakeWater();
    this._buildShorelineAndNature();
    this._buildPontoon();
    this._buildFishermanAndRod();

    this.weatherSystem.setTimeOfDay(this.settings.weather.timeOfDay || 'day');
  }

  _initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance'
    });
    const cap = Number(this.settings.graphics?.pixelRatioCap ?? 1.5);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cap));
    this.renderer.shadowMap.enabled = this.settings.graphics?.shadowsEnabled !== false;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.setTransparentBackground(Boolean(this.settings.obs?.transparentBackground));

    if (!this._contextListenersBound) {
      this._contextListenersBound = true;
      this.canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        this.logger?.warn('WebGL', 'Context WebGL pierdut — se încearcă restaurarea automată...');
      });
      this.canvas.addEventListener('webglcontextrestored', () => {
        this.logger?.info('WebGL', 'Context WebGL restaurat!');
        this.softRefresh();
      });
    }
  }

  /**
   * Re-initializes / unfreezes the 3D renderer, particle pool, and animation loop
   * WITHOUT resetting game state, leaderboards, obstacles, music, or TikFinity connection.
   */
  softRefresh() {
    this.stop();
    this.effectManager?.clearAll();
    this.fishSystem?.clearLeaps();
    const w = this.canvas.clientWidth || 360;
    const h = this.canvas.clientHeight || 640;

    try {
      const gl = this.renderer?.getContext?.();
      if (gl && gl.isContextLost && gl.isContextLost()) {
        this.renderer.dispose();
        this._initRenderer();
      }
    } catch {
      this.renderer?.dispose?.();
      this._initRenderer();
    }

    const cap = Number(this.settings.graphics?.pixelRatioCap ?? 1.5);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cap));
    this.resize(w, h);
    this.clock.getDelta(); // reset delta spike
    this.start();
    this.renderer.render(this.scene, this.camera);
    this.logger?.info('Game', 'Scena 3D a fost reîmprospătată fără resetarea jocului.');
  }

  _initScene() {
    this.scene = new THREE.Scene();
  }

  _initCamera() {
    // 9:16 vertical composition
    this.camera = new THREE.PerspectiveCamera(46, 9 / 16, 0.2, 220);
    this.baseCamPos = new THREE.Vector3(2.35, 2.95, 6.15);
    this.baseLookAt = new THREE.Vector3(-0.15, 0.85, -2.6);
    this.camera.position.copy(this.baseCamPos);
    this.camera.lookAt(this.baseLookAt);
  }

  setTransparentBackground(enabled) {
    if (this.weatherSystem?.skyMesh) {
      this.weatherSystem.skyMesh.visible = !enabled;
    }
    this.renderer.setClearColor(0x000000, enabled ? 0 : 1);
  }

  resize(width, height) {
    if (!width || !height) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  _buildLakeWater() {
    const geo = new THREE.PlaneGeometry(140, 140, 64, 64);
    geo.rotateX(-Math.PI / 2);

    // Store base vertex positions for wave displacement
    const pos = geo.attributes.position;
    this.waterBaseY = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      this.waterBaseY[i] = pos.getY(i);
    }

    const mat = new THREE.MeshStandardMaterial({
      color: '#1b5f7a',
      normalMap: this.textures.waterNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.14,
      metalness: 0.42,
      transparent: true,
      opacity: 0.92
    });

    this.waterMesh = new THREE.Mesh(geo, mat);
    this.waterMesh.receiveShadow = true;
    this.scene.add(this.waterMesh);

    // Deep lake bed beneath translucent water
    const bedGeo = new THREE.PlaneGeometry(140, 140);
    bedGeo.rotateX(-Math.PI / 2);
    const bedMat = new THREE.MeshStandardMaterial({ color: '#0d262c', roughness: 1.0 });
    this.lakeBed = new THREE.Mesh(bedGeo, bedMat);
    this.lakeBed.position.y = -0.9;
    this.scene.add(this.lakeBed);
  }

  _buildShorelineAndNature() {
    this.natureGroup = new THREE.Group();
    const grassMat = new THREE.MeshStandardMaterial({
      map: this.textures.grassMap,
      roughness: 0.92
    });
    const rockMat = new THREE.MeshStandardMaterial({
      map: this.textures.rockMap,
      roughness: 0.85
    });
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#4c3523', roughness: 0.9 });
    const pineMat = new THREE.MeshStandardMaterial({ color: '#244f2a', roughness: 0.85 });
    const pineLightMat = new THREE.MeshStandardMaterial({ color: '#336934', roughness: 0.82 });
    const reedMat = new THREE.MeshStandardMaterial({ color: '#4a6b31', roughness: 0.8 });
    const cattailMat = new THREE.MeshStandardMaterial({ color: '#5c3820', roughness: 0.9 });
    const lilyMat = new THREE.MeshStandardMaterial({ color: '#397335', roughness: 0.6 });

    // Near shore bank behind camera/pontoon
    const nearBank = new THREE.Mesh(new THREE.CylinderGeometry(16, 18, 1.4, 24), grassMat);
    nearBank.position.set(0, -0.35, 14.5);
    nearBank.scale.set(1.8, 1, 0.7);
    nearBank.receiveShadow = true;
    this.natureGroup.add(nearBank);

    // Distant curved lake shoreline & hills
    const shoreCoords = [
      [-18, -22, 16, 4.2],
      [0, -28, 22, 5.5],
      [19, -21, 15, 3.8],
      [-26, -8, 13, 3.0],
      [25, -7, 13, 3.2]
    ];
    for (const [hx, hz, hr, hh] of shoreCoords) {
      const hill = new THREE.Mesh(new THREE.ConeGeometry(hr, hh, 12), grassMat);
      hill.position.set(hx, hh * 0.32 - 0.4, hz);
      hill.scale.set(1.3, 1, 0.85);
      hill.receiveShadow = true;
      this.natureGroup.add(hill);
    }

    // Layered pine trees around the distant & side banks
    const treePositions = [
      [-10.5, 0.2, -16.5, 1.2],
      [-7.2, 0.1, -18.5, 0.95],
      [-4.0, 0.3, -20.5, 1.35],
      [3.5, 0.2, -20.0, 1.25],
      [7.8, 0.1, -18.2, 1.05],
      [11.2, 0.2, -15.8, 1.3],
      [-14.5, 0.1, -10.2, 1.1],
      [14.0, 0.1, -9.5, 1.15],
      [-4.8, 0.2, 4.8, 1.05],
      [5.2, 0.2, 5.1, 1.1]
    ];
    for (const [tx, ty, tz, s] of treePositions) {
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 2.2, 8), trunkMat);
      trunk.position.y = 1.1;
      trunk.castShadow = true;
      tree.add(trunk);

      for (let tier = 0; tier < 3; tier++) {
        const cone = new THREE.Mesh(
          new THREE.ConeGeometry(1.45 - tier * 0.32, 1.9 - tier * 0.2, 9),
          tier % 2 === 0 ? pineMat : pineLightMat
        );
        cone.position.y = 2.0 + tier * 1.05;
        cone.castShadow = true;
        tree.add(cone);
      }
      tree.position.set(tx, ty, tz);
      tree.scale.setScalar(s);
      this.natureGroup.add(tree);
    }

    // Boulders & rocks near shore
    const rockSpots = [
      [-3.1, 0.05, 1.5, 0.65],
      [3.3, 0.02, 1.1, 0.52],
      [-4.6, 0.1, -1.2, 0.85],
      [4.9, 0.08, -2.0, 0.72],
      [-8.5, 0.12, -13.0, 1.1],
      [8.2, 0.1, -13.5, 0.95]
    ];
    for (const [rx, ry, rz, rs] of rockSpots) {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(rs, 1), rockMat);
      rock.position.set(rx, ry, rz);
      rock.scale.set(1.2, 0.72, 1.0);
      rock.rotation.set(rx, rz, 0.2);
      rock.castShadow = true;
      rock.receiveShadow = true;
      this.natureGroup.add(rock);
    }

    // Swaying reeds / cattails in shallow water beside pontoon
    this.reeds = [];
    const reedClusters = [
      [-2.3, 0.6], [-2.6, -0.4], [-2.1, -1.1],
      [2.2, 0.8], [2.5, -0.3], [2.4, -1.4]
    ];
    for (const [cx, cz] of reedClusters) {
      for (let i = 0; i < 4; i++) {
        const stalk = new THREE.Group();
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 1.45, 6), reedMat);
        stem.position.y = 0.6;
        stalk.add(stem);
        if (i % 2 === 0) {
          const head = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.22, 4, 6), cattailMat);
          head.position.y = 1.15;
          stalk.add(head);
        }
        stalk.position.set(cx + (i - 1.5) * 0.18, -0.1, cz + (i % 2) * 0.22);
        stalk.userData = { phase: cx * 2 + i };
        this.natureGroup.add(stalk);
        this.reeds.push(stalk);
      }
    }

    // Lily pads floating gently
    const lilySpots = [
      [-2.2, -2.2], [-1.7, -2.5], [2.3, -2.1], [2.7, -2.6], [-3.2, -3.5]
    ];
    for (const [lx, lz] of lilySpots) {
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.02, 14, 1, false, 0, Math.PI * 1.85), lilyMat);
      pad.position.set(lx, 0.03, lz);
      pad.rotation.y = lx * 2;
      this.natureGroup.add(pad);
    }

    this.scene.add(this.natureGroup);
  }

  _buildPontoon() {
    this.pontoonGroup = new THREE.Group();
    const woodMat = new THREE.MeshStandardMaterial({
      map: this.textures.woodMap,
      bumpMap: this.textures.woodBump,
      bumpScale: 0.03,
      roughness: 0.82
    });
    const darkWoodMat = new THREE.MeshStandardMaterial({
      color: '#3f2b1c',
      roughness: 0.9
    });
    const metalMat = new THREE.MeshStandardMaterial({ color: '#2b2d30', roughness: 0.4, metalness: 0.7 });
    const lanternGlowMat = new THREE.MeshStandardMaterial({
      color: '#ffdf8e',
      emissive: '#ff9d2e',
      emissiveIntensity: 1.6
    });

    // Main deck planks
    const deck = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.16, 4.4), woodMat);
    deck.position.set(0, 0.54, 1.95);
    deck.castShadow = true;
    deck.receiveShadow = true;
    this.pontoonGroup.add(deck);

    // Submerged support pilings
    const pilingCoords = [
      [-1.25, 0.0], [1.25, 0.0],
      [-1.25, 1.8], [1.25, 1.8],
      [-1.25, 3.6], [1.25, 3.6]
    ];
    for (const [px, pz] of pilingCoords) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.8, 10), darkWoodMat);
      post.position.set(px, 0.05, pz);
      post.castShadow = true;
      this.pontoonGroup.add(post);
    }

    // Front mooring bollards
    for (const bx of [-1.25, 1.25]) {
      const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.55, 10), darkWoodMat);
      bollard.position.set(bx, 0.85, 0.0);
      bollard.castShadow = true;
      this.pontoonGroup.add(bollard);
    }

    // Lantern post & glowing lantern on left side
    const lPost = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.15, 8), darkWoodMat);
    lPost.position.set(-1.35, 1.15, 2.55);
    this.pontoonGroup.add(lPost);

    const lanternGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.24, 8), lanternGlowMat);
    lanternGlass.position.set(-1.35, 1.68, 2.55);
    this.pontoonGroup.add(lanternGlass);

    const lanternCap = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.12, 8), metalMat);
    lanternCap.position.set(-1.35, 1.85, 2.55);
    this.pontoonGroup.add(lanternCap);

    // Wooden tackle crate & bait bucket
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.36, 0.42), woodMat);
    crate.position.set(0.95, 0.8, 2.25);
    crate.rotation.y = -0.25;
    crate.castShadow = true;
    this.pontoonGroup.add(crate);

    const bucketMat = new THREE.MeshStandardMaterial({ color: '#2b5f8a', roughness: 0.45, metalness: 0.25 });
    const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.15, 0.34, 12), bucketMat);
    bucket.position.set(-0.88, 0.79, 1.35);
    bucket.castShadow = true;
    this.pontoonGroup.add(bucket);

    this.scene.add(this.pontoonGroup);
  }

  _buildFishermanAndRod() {
    this.fisherman = new THREE.Group();
    this.fisherman.position.set(0, 0.62, 1.45);

    const skinMat = new THREE.MeshStandardMaterial({ color: '#d9a484', roughness: 0.65 });
    const shirtMat = new THREE.MeshStandardMaterial({ color: '#9c372c', roughness: 0.8 });
    const vestMat = new THREE.MeshStandardMaterial({ color: '#5b633c', roughness: 0.82 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: '#2b3e54', roughness: 0.85 });
    const bootsMat = new THREE.MeshStandardMaterial({ color: '#2a221b', roughness: 0.75 });
    const hatMat = new THREE.MeshStandardMaterial({ color: '#6e5c3e', roughness: 0.85 });

    // Legs & boots
    for (const side of [-1, 1]) {
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 0.28), bootsMat);
      boot.position.set(side * 0.14, 0.09, -0.02);
      boot.castShadow = true;
      this.fisherman.add(boot);

      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.075, 0.68, 10), pantsMat);
      leg.position.set(side * 0.14, 0.46, 0);
      leg.castShadow = true;
      this.fisherman.add(leg);
    }

    // Upper body pivot for casting/reeling animations
    this.torsoPivot = new THREE.Group();
    this.torsoPivot.position.set(0, 0.78, 0);

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.2, 0.62, 12), vestMat);
    torso.position.y = 0.31;
    torso.castShadow = true;
    this.torsoPivot.add(torso);

    // Head & bucket hat
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 12), skinMat);
    head.position.set(0, 0.76, -0.02);
    head.castShadow = true;
    this.torsoPivot.add(head);

    const hatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.29, 0.03, 16), hatMat);
    hatBrim.position.set(0, 0.87, -0.02);
    this.torsoPivot.add(hatBrim);

    const hatCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.14, 14), hatMat);
    hatCrown.position.set(0, 0.94, -0.02);
    this.torsoPivot.add(hatCrown);

    // Arms holding the rod
    this.rightArm = new THREE.Group();
    this.rightArm.position.set(0.24, 0.52, -0.02);
    const rSleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.36, 4, 8), shirtMat);
    rSleeve.rotation.x = Math.PI / 2.6;
    rSleeve.position.set(-0.04, -0.08, -0.18);
    this.rightArm.add(rSleeve);
    const rHand = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), skinMat);
    rHand.position.set(-0.08, -0.14, -0.35);
    this.rightArm.add(rHand);
    this.torsoPivot.add(this.rightArm);

    const leftArm = new THREE.Group();
    leftArm.position.set(-0.24, 0.52, -0.02);
    const lSleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.36, 4, 8), shirtMat);
    lSleeve.rotation.x = Math.PI / 2.7;
    lSleeve.rotation.z = -0.25;
    lSleeve.position.set(0.08, -0.08, -0.18);
    leftArm.add(lSleeve);
    const lHand = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), skinMat);
    lHand.position.set(0.15, -0.14, -0.34);
    leftArm.add(lHand);
    this.torsoPivot.add(leftArm);

    // Fishing Rod Pivot (attached near hands)
    this.rodPivot = new THREE.Group();
    this.rodPivot.position.set(0.12, 0.38, -0.34);

    const corkMat = new THREE.MeshStandardMaterial({ color: '#b88958', roughness: 0.75 });
    const carbonMat = new THREE.MeshStandardMaterial({ color: '#1b2024', roughness: 0.3, metalness: 0.65 });
    const reelMat = new THREE.MeshStandardMaterial({ color: '#c4c9cf', roughness: 0.25, metalness: 0.85 });

    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.52, 10), corkMat);
    handle.rotation.x = Math.PI / 2;
    handle.position.z = -0.1;
    this.rodPivot.add(handle);

    const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.08, 12), reelMat);
    reel.rotation.z = Math.PI / 2;
    reel.position.set(0, -0.05, -0.22);
    this.rodPivot.add(reel);

    // Multi-segment flexible rod shaft
    this.rodSegments = [];
    let parentSeg = this.rodPivot;
    const segLengths = [1.1, 1.0, 0.9, 0.8];
    const radii = [0.024, 0.018, 0.012, 0.007];
    for (let s = 0; s < segLengths.length; s++) {
      const segPivot = new THREE.Group();
      segPivot.position.set(0, 0, s === 0 ? -0.35 : -segLengths[s - 1]);
      const segMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(radii[s] * 0.78, radii[s], segLengths[s], 8),
        carbonMat
      );
      segMesh.rotation.x = Math.PI / 2;
      segMesh.position.z = -segLengths[s] * 0.5;
      segMesh.castShadow = true;
      segPivot.add(segMesh);
      parentSeg.add(segPivot);
      this.rodSegments.push(segPivot);
      parentSeg = segPivot;
    }

    this.rodTipMarker = new THREE.Object3D();
    this.rodTipMarker.position.set(0, 0, -segLengths[segLengths.length - 1]);
    parentSeg.add(this.rodTipMarker);

    this.rodPivot.rotation.x = 0.48; // Resting upward angle
    this.torsoPivot.add(this.rodPivot);
    this.fisherman.add(this.torsoPivot);
    this.scene.add(this.fisherman);

    // Bobber float on the water
    this.bobberGroup = new THREE.Group();
    const bobberTop = new THREE.Mesh(
      new THREE.SphereGeometry(0.08, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
      new THREE.MeshStandardMaterial({ color: '#e6392e', roughness: 0.3 })
    );
    const bobberBottom = new THREE.Mesh(
      new THREE.SphereGeometry(0.08, 12, 10, 0, Math.PI * 2, Math.PI * 0.55, Math.PI * 0.45),
      new THREE.MeshStandardMaterial({ color: '#f5f5f5', roughness: 0.3 })
    );
    const antenna = new THREE.Mesh(
      new THREE.CylinderGeometry(0.01, 0.01, 0.16, 6),
      new THREE.MeshStandardMaterial({ color: '#ffea00', emissive: '#ffaa00', emissiveIntensity: 0.4 })
    );
    antenna.position.y = 0.1;
    this.bobberGroup.add(bobberTop, bobberBottom, antenna);
    this.bobberGroup.position.set(0.25, 0.02, -3.1);
    this.scene.add(this.bobberGroup);

    // Dynamic fishing line (10-point sag curve from rod tip to bobber)
    const linePts = Array.from({ length: 10 }, () => new THREE.Vector3());
    const lineGeo = new THREE.BufferGeometry().setFromPoints(linePts);
    const lineMat = new THREE.LineBasicMaterial({ color: '#dcecf5', transparent: true, opacity: 0.72 });
    this.fishingLine = new THREE.Line(lineGeo, lineMat);
    this.scene.add(this.fishingLine);
  }

  registerFrameHandler(fn) {
    this.frameHandlers.push(fn);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.clock.start();
    const tick = () => {
      if (!this.running) return;
      this.rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, this.clock.getDelta());
      this.elapsed += dt;

      this._fpsFrames++;
      this._fpsTimer += dt;
      if (this._fpsTimer >= 1.0) {
        this.fps = Math.round(this._fpsFrames / this._fpsTimer);
        this._fpsFrames = 0;
        this._fpsTimer = 0;
      }

      for (const fn of this.frameHandlers) {
        try {
          fn(dt, this.elapsed);
        } catch (err) {
          this.logger?.error('GameLoop', `Frame handler error: ${err.message}`);
        }
      }

      try {
        this._updateWater(dt, this.elapsed);
        this._updateNature(this.elapsed);
        this.weatherSystem.update(dt, this.elapsed);
        this.frogSystem.update(dt, this.elapsed);
        this.boatSystem.update(dt, this.elapsed);
        this.fishSystem.update(dt, this.elapsed);
        this.effectManager.update(dt);
        this._updateCamera(this.elapsed);

        this.renderer.render(this.scene, this.camera);
      } catch (err) {
        this.logger?.error('GameLoop', `Render/update error: ${err.message}`);
      }
    };
    tick();
  }

  stop() {
    this.running = false;
    if (this.rafId != null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  updateFishingVisuals(fishingSnapshot, dt) {
    const wState = this.weatherSystem.getState();
    const boatWaves = this.boatSystem.getWaveFactor();
    const waveAmp = 0.03 + wState.turbulence * 0.08 + boatWaves * 0.05;

    let rodAngle = 0.45 + Math.sin(this.elapsed * 1.4) * 0.015;
    let rodBend = 0.04;
    let bobberY = Math.sin(this.elapsed * 2.5) * waveAmp;
    let bobberX = 0.25 + Math.sin(this.elapsed * 0.9) * 0.08;
    let bobberZ = -3.1 + Math.cos(this.elapsed * 1.1) * 0.06;

    if (fishingSnapshot.activeCount > 0) {
      const phase = fishingSnapshot.primaryPhase;
      if (phase === 'cast') {
        rodAngle = 0.85 - fishingSnapshot.primaryProgress * 3.0;
        rodBend = 0.02;
      } else if (phase === 'float_move') {
        rodAngle = 0.42;
        rodBend = 0.07;
        bobberY -= 0.03 + Math.abs(Math.sin(this.elapsed * 9)) * 0.05;
        bobberX += Math.sin(this.elapsed * 6) * 0.1;
      } else if (phase === 'bite') {
        rodAngle = 0.26 + Math.sin(this.elapsed * 16) * 0.05;
        rodBend = 0.22;
        bobberY = -0.11 + Math.sin(this.elapsed * 20) * 0.04;
        bobberX += Math.sin(this.elapsed * 18) * 0.14;
      }
    }

    this.rodPivot.rotation.x = THREE.MathUtils.lerp(this.rodPivot.rotation.x, rodAngle, Math.min(1, dt * 8));
    for (let i = 0; i < this.rodSegments.length; i++) {
      const targetBend = -rodBend * (i + 1) * 0.48;
      this.rodSegments[i].rotation.x = THREE.MathUtils.lerp(this.rodSegments[i].rotation.x, targetBend, Math.min(1, dt * 9));
    }

    this.bobberGroup.position.set(bobberX, bobberY, bobberZ);
    this.bobberGroup.rotation.z = Math.sin(this.elapsed * 3.2) * (0.08 + wState.turbulence * 0.2);

    // Update fishing line vertices from rod tip world position to bobber
    const tipWorld = new THREE.Vector3();
    this.rodTipMarker.getWorldPosition(tipWorld);
    const bobWorld = this.bobberGroup.position;
    const posAttr = this.fishingLine.geometry.getAttribute('position');
    const slack = fishingSnapshot.hasBite ? 0.04 : 0.22;
    for (let i = 0; i < 10; i++) {
      const t = i / 9;
      const lx = THREE.MathUtils.lerp(tipWorld.x, bobWorld.x, t);
      const ly = THREE.MathUtils.lerp(tipWorld.y, bobWorld.y + 0.05, t) - Math.sin(t * Math.PI) * slack;
      const lz = THREE.MathUtils.lerp(tipWorld.z, bobWorld.z, t);
      posAttr.setXYZ(i, lx, ly, lz);
    }
    posAttr.needsUpdate = true;
  }

  _updateWater(dt, elapsed) {
    const wState = this.weatherSystem.getState();
    const boatWaves = this.boatSystem.getWaveFactor();
    const amp = 0.04 + wState.turbulence * 0.14 + boatWaves * 0.09;

    this.textures.waterNormal.offset.x = (this.textures.waterNormal.offset.x + dt * (0.03 + wState.turbulence * 0.06)) % 1;
    this.textures.waterNormal.offset.y = (this.textures.waterNormal.offset.y + dt * 0.02) % 1;

    const pos = this.waterMesh.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const wave =
        Math.sin(x * 0.55 + elapsed * 1.9) * amp +
        Math.cos(z * 0.65 + elapsed * 1.5) * amp * 0.7;
      pos.setY(i, this.waterBaseY[i] + wave);
    }
    pos.needsUpdate = true;
    this.waterMesh.geometry.computeVertexNormals();
  }

  _updateNature(elapsed) {
    const wState = this.weatherSystem.getState();
    const wind = 0.06 + wState.turbulence * 0.16;
    for (const reed of this.reeds) {
      reed.rotation.z = Math.sin(elapsed * 2.1 + reed.userData.phase) * wind;
      reed.rotation.x = Math.cos(elapsed * 1.7 + reed.userData.phase) * wind * 0.5;
    }
  }

  _updateCamera(elapsed) {
    const swayX = Math.sin(elapsed * 0.35) * 0.14;
    const swayY = Math.cos(elapsed * 0.28) * 0.07;
    this.camera.position.set(
      this.baseCamPos.x + swayX,
      this.baseCamPos.y + swayY,
      this.baseCamPos.z
    );
    this.camera.lookAt(this.baseLookAt);
  }

  dispose() {
    this.stop();
    this.weatherSystem.dispose();
    this.frogSystem.dispose();
    this.boatSystem.dispose();
    this.fishSystem.dispose();
    this.effectManager.dispose();
    this.textures.dispose();
    this.renderer.dispose();
  }
}
