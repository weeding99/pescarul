import * as THREE from 'three';

/**
 * Generates high-detail cached CanvasTextures so all 3D surfaces have
 * authentic grain, normal maps, foliage variation, and soft particles.
 */
export function createProceduralTextures() {
  const wood = createWoodPlankTexture();
  const waterNormal = createWaterNormalTexture();
  const grass = createGrassTexture();
  const rock = createRockTexture();
  const particle = createSoftParticleTexture();
  const cloud = createCloudTexture();

  return {
    woodMap: wood.map,
    woodBump: wood.bump,
    waterNormal,
    grassMap: grass,
    rockMap: rock,
    particleMap: particle,
    cloudMap: cloud,
    dispose() {
      wood.map.dispose();
      wood.bump.dispose();
      waterNormal.dispose();
      grass.dispose();
      rock.dispose();
      particle.dispose();
      cloud.dispose();
    }
  };
}

function createWoodPlankTexture() {
  const w = 512;
  const h = 512;
  const cMap = document.createElement('canvas');
  cMap.width = w;
  cMap.height = h;
  const ctx = cMap.getContext('2d');

  const cBump = document.createElement('canvas');
  cBump.width = w;
  cBump.height = h;
  const bCtx = cBump.getContext('2d');

  ctx.fillStyle = '#6d4c31';
  ctx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, w, h);

  const plankCount = 6;
  const plankH = h / plankCount;

  for (let p = 0; p < plankCount; p++) {
    const y0 = p * plankH;
    const shade = 0.85 + ((p * 37) % 19) * 0.015;
    const r = Math.round(115 * shade);
    const g = Math.round(80 * shade);
    const b = Math.round(52 * shade);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(0, y0 + 2, w, plankH - 4);

    // Wood grain lines
    for (let i = 0; i < 42; i++) {
      const gy = y0 + 4 + (i / 42) * (plankH - 8);
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(42,26,14,0.28)' : 'rgba(155,112,74,0.18)';
      ctx.lineWidth = 1 + (i % 2);
      ctx.beginPath();
      ctx.moveTo(0, gy);
      for (let x = 0; x <= w; x += 32) {
        ctx.lineTo(x, gy + Math.sin(x * 0.025 + i + p * 2) * 2.5);
      }
      ctx.stroke();

      bCtx.strokeStyle = i % 2 === 0 ? 'rgba(60,60,60,0.4)' : 'rgba(195,195,195,0.35)';
      bCtx.lineWidth = 1.5;
      bCtx.beginPath();
      bCtx.moveTo(0, gy);
      bCtx.lineTo(w, gy);
      bCtx.stroke();
    }

    // Plank seam
    ctx.fillStyle = '#24170d';
    ctx.fillRect(0, y0, w, 3);
    bCtx.fillStyle = '#181818';
    bCtx.fillRect(0, y0, w, 4);

    // Nails
    for (const nx of [28, w - 28]) {
      for (const ny of [y0 + 14, y0 + plankH - 14]) {
        ctx.fillStyle = '#2a2a2e';
        ctx.beginPath();
        ctx.arc(nx, ny, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  const map = new THREE.CanvasTexture(cMap);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;

  const bump = new THREE.CanvasTexture(cBump);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;

  return { map, bump };
}

function createWaterNormalTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;

  // Seamless periodic multi-octave height field -> normal map
  const tau = Math.PI * 2;
  const heightAt = (u, v) => {
    return (
      Math.sin(u * tau * 2 + Math.cos(v * tau * 2)) * 0.4 +
      Math.cos(v * tau * 3 - Math.sin(u * tau * 2)) * 0.3 +
      Math.sin((u + v) * tau * 5) * 0.18 +
      Math.cos((u * 2 - v * 3) * tau * 4) * 0.12
    );
  };

  const eps = 1 / size;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const dx = (heightAt(u + eps, v) - heightAt(u - eps, v)) * 2.2;
      const dy = (heightAt(u, v + eps) - heightAt(u, v - eps)) * 2.2;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const len = Math.hypot(nx, ny, nz);
      const idx = (y * size + x) * 4;
      d[idx] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 14);
  return tex;
}

function createGrassTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#335429';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 2400; i++) {
    const x = (i * 73) % size;
    const y = (i * 137) % size;
    const shade = (i % 5) * 10;
    ctx.fillStyle = `rgb(${42 + shade}, ${74 + shade}, ${32 + (i % 3) * 8})`;
    ctx.fillRect(x, y, 2, 5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRockTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#5e625e';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 900; i++) {
    const x = (i * 97) % size;
    const y = (i * 53) % size;
    const v = 70 + (i % 60);
    ctx.fillStyle = `rgba(${v}, ${v + 2}, ${v - 2}, 0.45)`;
    ctx.beginPath();
    ctx.arc(x, y, 2 + (i % 6), 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSoftParticleTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.65)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}

function createCloudTexture() {
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  const blobs = [
    [128, 66, 56],
    [82, 74, 42],
    [174, 74, 44],
    [108, 48, 38],
    [152, 52, 36]
  ];
  for (const [bx, by, br] of blobs) {
    const grad = ctx.createRadialGradient(bx, by, br * 0.1, bx, by, br);
    grad.addColorStop(0, 'rgba(255,255,255,0.85)');
    grad.addColorStop(0.6, 'rgba(235,242,248,0.45)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
