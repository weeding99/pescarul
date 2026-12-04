import * as THREE from 'three';

/**
 * Independent Frog Invasion obstacle controller.
 * Frogs hop onto the wooden pontoon and lily pads, croak, and distract the fisherman.
 * Counteraction LOVE YOU removes frogs ONLY without touching boat or weather.
 */
export class FrogSystem {
  constructor(scene, bus, logger) {
    this.scene = scene;
    this.bus = bus;
    this.logger = logger;

    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.frogs = [];
    this.remainingSec = 0;
    this.targetCount = 0;
    this.severity = 0; // 1 = normal, 2 = strong
  }

  triggerInvasion(durationSec = 20, strong = false) {
    const newCount = strong ? 8 : 4;
    this.remainingSec = Math.max(this.remainingSec, durationSec);
    this.severity = Math.max(this.severity, strong ? 2 : 1);
    this.targetCount = Math.max(this.targetCount, newCount);

    while (this.frogs.length < this.targetCount) {
      this._spawnFrog(this.frogs.length);
    }

    this._emitState();
  }

  clearFrogs() {
    const wasActive = this.remainingSec > 0 || this.frogs.length > 0;
    this.remainingSec = 0;
    this.targetCount = 0;
    this.severity = 0;
    this._removeAllFrogs();
    this._emitState();
    return wasActive;
  }

  isActive() {
    return this.remainingSec > 0 && this.frogs.length > 0;
  }

  getProbabilityPenalty() {
    if (!this.isActive()) return 0;
    return this.severity >= 2 ? 0.22 : 0.14;
  }

  getState() {
    return {
      active: this.isActive(),
      count: this.frogs.length,
      severity: this.severity,
      remainingSec: Math.ceil(this.remainingSec)
    };
  }

  _emitState() {
    this.bus?.emit('frogs:updated', this.getState());
  }

  _spawnFrog(index) {
    const frog = new THREE.Group();

    const bodyMat = new THREE.MeshStandardMaterial({
      color: index % 2 === 0 ? '#4f9c37' : '#3d822a',
      roughness: 0.45,
      metalness: 0.05
    });
    const bellyMat = new THREE.MeshStandardMaterial({
      color: '#c7df8c',
      roughness: 0.6
    });
    const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: '#f5d742', roughness: 0.2 });
    const pupilMat = new THREE.MeshStandardMaterial({ color: '#111111', roughness: 0.1 });

    // Plump frog torso
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), bodyMat);
    body.scale.set(1.05, 0.78, 1.35);
    body.position.y = 0.11;
    body.castShadow = true;
    frog.add(body);

    // Throat / vocal sac
    const sac = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), bellyMat);
    sac.position.set(0, 0.09, 0.13);
    frog.add(sac);

    // Bulging eyes
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), eyeWhiteMat);
      eye.position.set(side * 0.07, 0.21, 0.12);
      frog.add(eye);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), pupilMat);
      pupil.position.set(side * 0.075, 0.22, 0.155);
      frog.add(pupil);
    }

    // Hind legs
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.12, 4, 8), bodyMat);
      leg.position.set(side * 0.13, 0.07, -0.07);
      leg.rotation.set(0.6, side * 0.3, side * 0.4);
      frog.add(leg);

      const frontLeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.02, 0.09, 4, 6), bodyMat);
      frontLeg.position.set(side * 0.09, 0.06, 0.12);
      frontLeg.rotation.x = -0.3;
      frog.add(frontLeg);
    }

    // Place on pontoon planks around fisherman
    const spots = [
      [-1.05, 0.62, 1.85],
      [1.02, 0.62, 1.95],
      [-0.75, 0.62, 0.95],
      [0.85, 0.62, 0.88],
      [-1.15, 0.62, 2.75],
      [1.12, 0.62, 2.65],
      [0.25, 0.62, 1.15],
      [-0.35, 0.62, 1.25]
    ];
    const spot = spots[index % spots.length];
    frog.position.set(spot[0], spot[1], spot[2]);
    frog.rotation.y = (Math.random() - 0.5) * 2.2;

    frog.userData = {
      baseX: spot[0],
      baseY: spot[1],
      baseZ: spot[2],
      hopPhase: Math.random() * Math.PI * 2,
      hopSpeed: 2.2 + Math.random() * 1.4,
      sac,
      materials: [bodyMat, bellyMat, eyeWhiteMat, pupilMat]
    };

    this.group.add(frog);
    this.frogs.push(frog);
  }

  _removeAllFrogs() {
    for (const frog of this.frogs) {
      this.group.remove(frog);
      frog.traverse((obj) => {
        if (obj.isMesh && obj.geometry) obj.geometry.dispose();
      });
      for (const m of frog.userData.materials || []) {
        m.dispose();
      }
    }
    this.frogs = [];
  }

  update(dt, elapsed) {
    if (this.remainingSec > 0) {
      this.remainingSec = Math.max(0, this.remainingSec - dt);
      if (this.remainingSec === 0) {
        this.clearFrogs();
        return;
      }
    }

    for (const frog of this.frogs) {
      const u = frog.userData;
      u.hopPhase += dt * u.hopSpeed;
      const hop = Math.max(0, Math.sin(u.hopPhase));
      frog.position.y = u.baseY + hop * hop * 0.34;
      frog.position.x = u.baseX + Math.sin(elapsed * 0.8 + u.hopPhase * 0.2) * 0.14;
      frog.position.z = u.baseZ + Math.cos(elapsed * 0.7 + u.hopPhase * 0.2) * 0.14;
      // Throat pulse
      const sacScale = 1 + Math.max(0, Math.sin(elapsed * 5.0 + u.hopPhase)) * 0.45;
      u.sac.scale.setScalar(sacScale);
    }
  }

  dispose() {
    this._removeAllFrogs();
    this.scene.remove(this.group);
  }
}
