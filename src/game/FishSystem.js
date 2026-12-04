import * as THREE from 'three';
import { FISH_SPECIES } from '../config/settings.js';

/**
 * Manages 3D fish models: ambient swimming lake fish, approaching bait fish during
 * fishing attempts, and leaping capture fish animations.
 */
export class FishSystem {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.ambientFish = [];
    this.activeSwimmers = new Map(); // attemptId -> { mesh, phase, ... }
    this.leapingFish = [];
    this._leapTempPos = new THREE.Vector3();

    this._spawnAmbientFish();
  }

  createFishMesh(species) {
    const fish = new THREE.Group();
    const scale = species?.sizeScale || 1.0;

    const bodyMat = new THREE.MeshStandardMaterial({
      color: species?.colorHex || '#a9bcc6',
      roughness: 0.25,
      metalness: 0.45
    });
    const finMat = new THREE.MeshStandardMaterial({
      color: species?.accentHex || '#d45d3a',
      roughness: 0.4,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide
    });
    const eyeMat = new THREE.MeshStandardMaterial({ color: '#111111', roughness: 0.1 });

    // Sculpted fusiform fish body
    const bodyGeo = new THREE.SphereGeometry(0.22, 16, 12);
    bodyGeo.scale(0.58, 0.85, 2.25);
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.castShadow = true;
    fish.add(body);

    // Tail group (for sinusoidal swimming animation)
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0, -0.46);
    const tailShape = new THREE.Shape();
    tailShape.moveTo(0, 0);
    tailShape.lineTo(0, 0.24);
    tailShape.lineTo(-0.02, 0.26);
    // Use extruded triangle fan in YZ plane
    const tailGeo = new THREE.ConeGeometry(0.18, 0.34, 4);
    tailGeo.rotateX(Math.PI / 2);
    tailGeo.scale(0.22, 1.2, 1.0);
    const tailMesh = new THREE.Mesh(tailGeo, finMat);
    tailMesh.position.z = -0.14;
    tailPivot.add(tailMesh);
    fish.add(tailPivot);

    // Dorsal fin
    const dorsalGeo = new THREE.ConeGeometry(0.12, 0.22, 3);
    dorsalGeo.scale(0.18, 1.0, 1.8);
    const dorsal = new THREE.Mesh(dorsalGeo, finMat);
    dorsal.position.set(0, 0.21, -0.04);
    dorsal.rotation.x = -0.35;
    fish.add(dorsal);

    // Pectoral fins
    for (const side of [-1, 1]) {
      const pec = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.18, 3), finMat);
      pec.scale.set(0.2, 1, 0.8);
      pec.position.set(side * 0.13, -0.05, 0.14);
      pec.rotation.z = side * 0.9;
      pec.rotation.x = -0.5;
      fish.add(pec);
    }

    // Eyes
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 6), eyeMat);
      eye.position.set(side * 0.095, 0.04, 0.34);
      fish.add(eye);
    }

    fish.scale.setScalar(scale * 0.85);
    fish.userData = {
      tailPivot,
      materials: [bodyMat, finMat, eyeMat]
    };

    return fish;
  }

  _disposeFishMesh(mesh) {
    this.group.remove(mesh);
    mesh.traverse((obj) => {
      if (obj.isMesh && obj.geometry) obj.geometry.dispose();
    });
    for (const m of mesh.userData.materials || []) {
      m.dispose();
    }
  }

  _spawnAmbientFish() {
    for (let i = 0; i < 6; i++) {
      const spec = FISH_SPECIES[i % 4];
      const mesh = this.createFishMesh(spec);
      mesh.scale.multiplyScalar(0.75);
      const radius = 3.5 + (i % 3) * 1.8;
      const angle = (i / 6) * Math.PI * 2;
      mesh.position.set(Math.cos(angle) * radius, -0.32 - (i % 2) * 0.18, -3.5 + Math.sin(angle) * radius * 0.6);
      this.group.add(mesh);
      this.ambientFish.push({
        mesh,
        centerX: (i % 2 === 0 ? -1.5 : 1.5),
        centerZ: -4.0 - (i % 3) * 1.4,
        radius,
        angle,
        speed: (0.22 + i * 0.05) * (i % 2 === 0 ? 1 : -1)
      });
    }
  }

  startAttemptApproach(attemptId, species, bobberPos) {
    if (this.activeSwimmers.size >= 6) return;
    const mesh = this.createFishMesh(species);
    const startAngle = Math.random() * Math.PI * 2;
    const dist = 2.6;
    const target = new THREE.Vector3(bobberPos.x || 0, bobberPos.y || 0, bobberPos.z || -3.1);
    mesh.position.set(
      target.x + Math.cos(startAngle) * dist,
      -0.28,
      target.z + Math.sin(startAngle) * dist
    );
    this.group.add(mesh);
    this.activeSwimmers.set(attemptId, {
      mesh,
      target,
      angle: startAngle,
      dist,
      age: 0
    });
  }

  endAttemptApproach(attemptId) {
    const entry = this.activeSwimmers.get(attemptId);
    if (!entry) return;
    this._disposeFishMesh(entry.mesh);
    this.activeSwimmers.delete(attemptId);
  }

  spawnCaptureLeap(species, startPos, targetPos) {
    if (this.leapingFish.length >= 5) return;
    const mesh = this.createFishMesh(species);
    const start = new THREE.Vector3(startPos.x || 0, startPos.y ?? -0.1, startPos.z || -3.1);
    const end = new THREE.Vector3(targetPos.x ?? 0.4, targetPos.y ?? 1.4, targetPos.z ?? 1.6);
    mesh.position.copy(start);
    this.group.add(mesh);
    this.leapingFish.push({
      mesh,
      start,
      end,
      progress: 0,
      duration: 1.15
    });
  }

  clearLeaps() {
    for (const leap of this.leapingFish) {
      this._disposeFishMesh(leap.mesh);
    }
    this.leapingFish = [];
  }

  update(dt, elapsed) {
    // Ambient lake fish
    for (const f of this.ambientFish) {
      f.angle += f.speed * dt;
      const nx = f.centerX + Math.cos(f.angle) * f.radius;
      const nz = f.centerZ + Math.sin(f.angle) * (f.radius * 0.55);
      f.mesh.lookAt(nx, f.mesh.position.y, nz);
      f.mesh.position.x = nx;
      f.mesh.position.z = nz;
      if (f.mesh.userData.tailPivot) {
        f.mesh.userData.tailPivot.rotation.y = Math.sin(elapsed * 7 + f.angle) * 0.38;
      }
    }

    // Approaching bait fish
    for (const [, entry] of this.activeSwimmers) {
      entry.age += dt;
      entry.dist = Math.max(0.45, entry.dist - dt * 0.65);
      entry.angle += dt * 1.4;
      const nx = entry.target.x + Math.cos(entry.angle) * entry.dist;
      const nz = entry.target.z + Math.sin(entry.angle) * entry.dist;
      const ny = entry.age > 2.8 ? -0.14 : -0.28;
      entry.mesh.lookAt(nx, ny, nz);
      entry.mesh.position.set(nx, ny, nz);
      if (entry.mesh.userData.tailPivot) {
        entry.mesh.userData.tailPivot.rotation.y = Math.sin(elapsed * 11) * 0.45;
      }
    }

    // Leaping captured fish
    for (let i = this.leapingFish.length - 1; i >= 0; i--) {
      const leap = this.leapingFish[i];
      leap.progress += dt / leap.duration;
      const t = Math.min(1, leap.progress);
      this._leapTempPos.lerpVectors(leap.start, leap.end, t);
      this._leapTempPos.y += Math.sin(t * Math.PI) * 2.5;
      leap.mesh.position.copy(this._leapTempPos);
      leap.mesh.rotation.x = Math.sin(t * Math.PI * 2) * 0.5;
      leap.mesh.rotation.z = t * Math.PI * 2;
      if (leap.mesh.userData.tailPivot) {
        leap.mesh.userData.tailPivot.rotation.y = Math.sin(elapsed * 22) * 0.55;
      }

      if (t >= 1) {
        this._disposeFishMesh(leap.mesh);
        this.leapingFish.splice(i, 1);
      }
    }
  }

  dispose() {
    for (const f of this.ambientFish) this._disposeFishMesh(f.mesh);
    this.ambientFish = [];
    for (const [id] of this.activeSwimmers) this.endAttemptApproach(id);
    for (const leap of this.leapingFish) this._disposeFishMesh(leap.mesh);
    this.leapingFish = [];
    this.scene.remove(this.group);
  }
}
