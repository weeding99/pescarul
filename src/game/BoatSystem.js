import * as THREE from 'three';

/**
 * Independent Boat Invasion obstacle controller.
 * A motorized fishing boat patrols through the fishing area, creating waves and
 * disturbing the fishing line. Counteraction removes ONLY the boat.
 */
export class BoatSystem {
  constructor(scene, textures, bus) {
    this.scene = scene;
    this.textures = textures;
    this.bus = bus;

    this.boatGroup = null;
    this.remainingSec = 0;
    this.phase = 0;
    this.leaving = false;
  }

  triggerBoat(durationSec = 25) {
    this.remainingSec = Math.max(this.remainingSec, durationSec);
    this.leaving = false;
    if (!this.boatGroup) {
      this._createBoat();
    }
    this._emitState();
  }

  clearBoat() {
    const wasActive = this.remainingSec > 0 || this.boatGroup !== null;
    this.remainingSec = 0;
    this.leaving = false;
    this._destroyBoat();
    this._emitState();
    return wasActive;
  }

  isActive() {
    return this.remainingSec > 0 && this.boatGroup !== null;
  }

  getProbabilityPenalty() {
    return this.isActive() ? 0.18 : 0;
  }

  getWaveFactor() {
    return this.isActive() ? 0.85 : 0;
  }

  getState() {
    return {
      active: this.isActive(),
      remainingSec: Math.ceil(this.remainingSec)
    };
  }

  _emitState() {
    this.bus?.emit('boat:updated', this.getState());
  }

  _createBoat() {
    const boat = new THREE.Group();

    const hullMat = new THREE.MeshStandardMaterial({
      color: '#c93a2b',
      roughness: 0.45,
      metalness: 0.12
    });
    const trimMat = new THREE.MeshStandardMaterial({
      map: this.textures.woodMap,
      roughness: 0.72
    });
    const metalMat = new THREE.MeshStandardMaterial({
      color: '#2c3035',
      roughness: 0.35,
      metalness: 0.75
    });
    const wakeMat = new THREE.MeshBasicMaterial({
      color: '#e8f7ff',
      transparent: true,
      opacity: 0.45,
      depthWrite: false
    });

    // Hull base
    const hullGeo = new THREE.BoxGeometry(1.5, 0.55, 3.4);
    const hull = new THREE.Mesh(hullGeo, hullMat);
    hull.position.y = 0.2;
    hull.castShadow = true;
    boat.add(hull);

    // Tapered bow
    const bowGeo = new THREE.ConeGeometry(0.82, 1.3, 4);
    bowGeo.rotateY(Math.PI / 4);
    bowGeo.rotateX(Math.PI / 2);
    const bow = new THREE.Mesh(bowGeo, hullMat);
    bow.scale.set(1.28, 0.48, 1.0);
    bow.position.set(0, 0.22, 2.3);
    bow.castShadow = true;
    boat.add(bow);

    // Wooden benches
    for (const bz of [-0.7, 0.45]) {
      const bench = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.08, 0.38), trimMat);
      bench.position.set(0, 0.46, bz);
      boat.add(bench);
    }

    // Outboard motor at stern
    const motor = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.52, 0.42), metalMat);
    motor.position.set(0, 0.45, -1.85);
    boat.add(motor);

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.55, 8), metalMat);
    shaft.position.set(0, 0.05, -1.9);
    boat.add(shaft);

    // Wake foam V-trail
    const wakeGeo = new THREE.PlaneGeometry(2.6, 4.2);
    wakeGeo.rotateX(-Math.PI / 2);
    const wake = new THREE.Mesh(wakeGeo, wakeMat);
    wake.position.set(0, 0.04, -3.5);
    boat.add(wake);

    boat.position.set(-16, 0.02, -5.5);
    boat.userData = {
      wake,
      materials: [hullMat, trimMat, metalMat, wakeMat]
    };

    this.boatGroup = boat;
    this.phase = 0;
    this.scene.add(boat);
  }

  _destroyBoat() {
    if (!this.boatGroup) return;
    this.scene.remove(this.boatGroup);
    this.boatGroup.traverse((obj) => {
      if (obj.isMesh && obj.geometry) obj.geometry.dispose();
    });
    for (const m of this.boatGroup.userData.materials || []) {
      m.dispose();
    }
    this.boatGroup = null;
  }

  update(dt, elapsed) {
    if (!this.boatGroup) return;

    if (this.remainingSec > 0) {
      this.remainingSec = Math.max(0, this.remainingSec - dt);
      if (this.remainingSec === 0) {
        this.clearBoat();
        return;
      }
    }

    this.phase += dt * 0.72;
    const x = Math.sin(this.phase) * 7.8;
    const z = -5.4 + Math.cos(this.phase * 2) * 1.45;
    const nextX = Math.sin(this.phase + 0.05) * 7.8;
    const nextZ = -5.4 + Math.cos((this.phase + 0.05) * 2) * 1.45;

    this.boatGroup.position.set(x, Math.sin(elapsed * 3.8) * 0.07, z);
    this.boatGroup.lookAt(nextX, this.boatGroup.position.y, nextZ);
    this.boatGroup.rotation.z = Math.sin(elapsed * 2.5) * 0.06;

    const wake = this.boatGroup.userData.wake;
    if (wake) {
      wake.material.opacity = 0.35 + Math.sin(elapsed * 8) * 0.1;
    }
  }

  dispose() {
    this._destroyBoat();
  }
}
