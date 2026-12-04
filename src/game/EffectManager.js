import * as THREE from 'three';

/**
 * Non-blocking visual effects & particle manager.
 * Uses shared geometries/materials and bounded pools so 100+ rapid events
 * never freeze WebGL or trigger shader recompilation spikes.
 */
export class EffectManager {
  constructor(scene, textures) {
    this.scene = scene;
    this.textures = textures;
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.ripples = [];
    this.droplets = [];
    this.stones = [];
    this.auras = [];

    // Shared reusable geometries & materials
    this.sharedRingGeo = new THREE.RingGeometry(0.18, 0.26, 20);
    this.sharedRingGeo.rotateX(-Math.PI / 2);
    this.sharedStoneGeo = new THREE.DodecahedronGeometry(0.14, 0);
    this.sharedRockMat = new THREE.MeshStandardMaterial({
      map: this.textures.rockMap,
      roughness: 0.85
    });
    this.sharedBeamGeo = new THREE.CylinderGeometry(0.6, 1.3, 12, 14, 1, true);
  }

  spawnRipple(x, z, maxScale = 2.4, color = '#d6f2ff') {
    if (this.ripples.length >= 24) return;
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(this.sharedRingGeo, mat);
    mesh.position.set(x, 0.04, z);
    this.group.add(mesh);
    this.ripples.push({ mesh, age: 0, duration: 1.15, maxScale });
  }

  spawnSplash(x, z, intensity = 1.0, color = '#e4f6ff') {
    this.spawnRipple(x, z, 2.1 * intensity, color);
    if (this.droplets.length >= 90) return;
    const count = Math.min(10, Math.round(7 * intensity));

    for (let i = 0; i < count; i++) {
      if (this.droplets.length >= 90) break;
      const mat = new THREE.SpriteMaterial({
        map: this.textures.particleMap,
        color,
        transparent: true,
        opacity: 0.9,
        depthWrite: false
      });
      const sprite = new THREE.Sprite(mat);
      const size = (0.14 + Math.random() * 0.14) * intensity;
      sprite.scale.set(size, size, 1);
      sprite.position.set(x + (Math.random() - 0.5) * 0.35, 0.12, z + (Math.random() - 0.5) * 0.35);
      this.group.add(sprite);

      const angle = Math.random() * Math.PI * 2;
      const spd = (0.8 + Math.random() * 1.9) * intensity;
      this.droplets.push({
        sprite,
        vx: Math.cos(angle) * spd,
        vy: (2.2 + Math.random() * 2.5) * intensity,
        vz: Math.sin(angle) * spd,
        age: 0,
        life: 0.6 + Math.random() * 0.3
      });
    }
  }

  spawnThrownStone(targetX = 0, targetZ = -3.4) {
    if (this.stones.length >= 12) return;
    const mesh = new THREE.Mesh(this.sharedStoneGeo, this.sharedRockMat);
    const startX = (Math.random() > 0.5 ? 1 : -1) * (5 + Math.random() * 3);
    const startZ = 3.5;
    mesh.position.set(startX, 3.2, startZ);
    this.group.add(mesh);

    this.stones.push({
      mesh,
      start: new THREE.Vector3(startX, 3.2, startZ),
      end: new THREE.Vector3(
        targetX + (Math.random() - 0.5) * 2.4,
        0.0,
        targetZ + (Math.random() - 0.5) * 1.8
      ),
      progress: 0,
      duration: 0.65
    });
  }

  spawnBurst(x, y, z, color = '#ffe066', count = 10) {
    if (this.droplets.length >= 90) return;
    const capped = Math.min(count, 10);
    for (let i = 0; i < capped; i++) {
      if (this.droplets.length >= 90) break;
      const mat = new THREE.SpriteMaterial({
        map: this.textures.particleMap,
        color,
        transparent: true,
        opacity: 0.95,
        depthWrite: false
      });
      const sprite = new THREE.Sprite(mat);
      const size = 0.2 + Math.random() * 0.2;
      sprite.scale.set(size, size, 1);
      sprite.position.set(x, y, z);
      this.group.add(sprite);

      const angle = Math.random() * Math.PI * 2;
      const spd = 0.6 + Math.random() * 1.8;
      this.droplets.push({
        sprite,
        vx: Math.cos(angle) * spd,
        vy: 0.9 + Math.random() * 2.0,
        vz: Math.sin(angle) * spd,
        age: 0,
        life: 0.75 + Math.random() * 0.35,
        noGravity: true
      });
    }
  }

  spawnBeam(x, z, color = '#ffe47a') {
    if (this.auras.length >= 5) return;
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.38,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(this.sharedBeamGeo, mat);
    mesh.position.set(x, 6, z);
    this.group.add(mesh);
    this.auras.push({ mesh, age: 0, duration: 1.2 });
  }

  clearAll() {
    for (const r of this.ripples) {
      this.group.remove(r.mesh);
      r.mesh.material.dispose();
    }
    this.ripples = [];

    for (const d of this.droplets) {
      this.group.remove(d.sprite);
      d.sprite.material.dispose();
    }
    this.droplets = [];

    for (const s of this.stones) {
      this.group.remove(s.mesh);
    }
    this.stones = [];

    for (const a of this.auras) {
      this.group.remove(a.mesh);
      a.mesh.material.dispose();
    }
    this.auras = [];
  }

  update(dt) {
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.age += dt;
      const t = r.age / r.duration;
      const s = 1 + t * r.maxScale * 3.5;
      r.mesh.scale.setScalar(s);
      r.mesh.material.opacity = Math.max(0, 0.75 * (1 - t));
      if (t >= 1) {
        this.group.remove(r.mesh);
        r.mesh.material.dispose();
        this.ripples.splice(i, 1);
      }
    }

    for (let i = this.droplets.length - 1; i >= 0; i--) {
      const d = this.droplets[i];
      d.age += dt;
      if (!d.noGravity) d.vy -= 9.5 * dt;
      d.sprite.position.x += d.vx * dt;
      d.sprite.position.y += d.vy * dt;
      d.sprite.position.z += d.vz * dt;
      d.sprite.material.opacity = Math.max(0, 1 - d.age / d.life);
      if (d.age >= d.life || d.sprite.position.y < -0.1) {
        this.group.remove(d.sprite);
        d.sprite.material.dispose();
        this.droplets.splice(i, 1);
      }
    }

    for (let i = this.stones.length - 1; i >= 0; i--) {
      const s = this.stones[i];
      s.progress += dt / s.duration;
      const t = Math.min(1, s.progress);
      s.mesh.position.lerpVectors(s.start, s.end, t);
      s.mesh.position.y += Math.sin(t * Math.PI) * 2.4;
      s.mesh.rotation.x += dt * 10;
      s.mesh.rotation.z += dt * 7;
      if (t >= 1) {
        this.spawnSplash(s.end.x, s.end.z, 1.25, '#d5eefc');
        this.group.remove(s.mesh);
        this.stones.splice(i, 1);
      }
    }

    for (let i = this.auras.length - 1; i >= 0; i--) {
      const a = this.auras[i];
      a.age += dt;
      const t = a.age / a.duration;
      a.mesh.rotation.y += dt * 1.5;
      a.mesh.material.opacity = Math.max(0, 0.38 * (1 - t));
      if (t >= 1) {
        this.group.remove(a.mesh);
        a.mesh.material.dispose();
        this.auras.splice(i, 1);
      }
    }
  }

  dispose() {
    this.clearAll();
    this.sharedRingGeo.dispose();
    this.sharedStoneGeo.dispose();
    this.sharedRockMat.dispose();
    this.sharedBeamGeo.dispose();
    this.scene.remove(this.group);
  }
}
