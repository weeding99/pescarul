import * as THREE from 'three';

/**
 * Manages the dynamic sky dome, sun/sunset lighting, fog, clouds, rain, and storm lightning.
 * Obstacles (CLOUDS, RAIN, STORM) run on independent timers and can be cleared cleanly via clearStorm().
 */
export class WeatherSystem {
  constructor(scene, textures, bus, logger) {
    this.scene = scene;
    this.textures = textures;
    this.bus = bus;
    this.logger = logger;

    this.timeOfDay = 'day'; // 'day' | 'sunset' | 'auto'
    this.autoClock = 0;

    // Active obstacle timers (seconds remaining)
    this.timers = {
      clouds: 0,
      rain: 0,
      storm: 0
    };

    this.lightningIntensity = 0;
    this.nextLightningIn = 3.5;

    this._buildSky();
    this._buildLights();
    this._buildClouds();
    this._buildRain();
  }

  _buildSky() {
    const skyGeo = new THREE.SphereGeometry(140, 24, 16);
    this.skyUniforms = {
      uTopColor: { value: new THREE.Color('#2d6cb5') },
      uHorizonColor: { value: new THREE.Color('#a7d4f2') },
      uSunDir: { value: new THREE.Vector3(0.45, 0.55, -0.7).normalize() },
      uSunColor: { value: new THREE.Color('#fff5d6') },
      uStormFactor: { value: 0.0 }
    };

    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: this.skyUniforms,
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uStormFactor;
        varying vec3 vWorldPos;
        void main() {
          vec3 dir = normalize(vWorldPos);
          float h = clamp(dir.y * 1.15 + 0.08, 0.0, 1.0);
          vec3 sky = mix(uHorizonColor, uTopColor, pow(h, 0.65));
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          float sunGlow = pow(sunDot, 12.0) * 0.42 * (1.0 - uStormFactor * 0.85);
          float sunDisc = smoothstep(0.996, 0.9985, sunDot) * (1.0 - uStormFactor);
          vec3 col = sky + uSunColor * (sunGlow + sunDisc);
          gl_FragColor = vec4(col, 1.0);
        }
      `
    });

    this.skyMesh = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(this.skyMesh);
    this.scene.fog = new THREE.FogExp2('#9ec6e2', 0.011);
  }

  _buildLights() {
    this.hemiLight = new THREE.HemisphereLight('#c4e3ff', '#2a4228', 0.9);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff4db', 1.8);
    this.sunLight.position.set(16, 26, -22);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 70;
    const d = 16;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);

    this.lanternLight = new THREE.PointLight('#ffaa44', 1.4, 12, 1.8);
    this.lanternLight.position.set(-1.35, 1.65, 2.55);
    this.scene.add(this.lanternLight);

    this.lightningLight = new THREE.DirectionalLight('#cce6ff', 0);
    this.lightningLight.position.set(-10, 30, -15);
    this.scene.add(this.lightningLight);
  }

  _buildClouds() {
    this.cloudGroup = new THREE.Group();
    this.clouds = [];
    const matBase = new THREE.SpriteMaterial({
      map: this.textures.cloudMap,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      color: new THREE.Color('#ffffff')
    });

    for (let i = 0; i < 18; i++) {
      const mat = matBase.clone();
      const sprite = new THREE.Sprite(mat);
      sprite.position.set(
        (Math.random() - 0.5) * 90,
        22 + Math.random() * 10,
        -25 - Math.random() * 45
      );
      const scale = 14 + Math.random() * 14;
      sprite.scale.set(scale * 1.9, scale * 0.9, 1);
      sprite.userData = { speed: 0.4 + Math.random() * 0.8, baseOpacity: 0.42 + Math.random() * 0.2 };
      this.cloudGroup.add(sprite);
      this.clouds.push(sprite);
    }
    matBase.dispose();
    this.scene.add(this.cloudGroup);
  }

  _buildRain() {
    const count = 900;
    this.rainCount = count;
    const positions = new Float32Array(count * 6);
    for (let i = 0; i < count; i++) {
      const x = (Math.random() - 0.5) * 26;
      const y = Math.random() * 18;
      const z = (Math.random() - 0.5) * 26;
      positions[i * 6 + 0] = x;
      positions[i * 6 + 1] = y;
      positions[i * 6 + 2] = z;
      positions[i * 6 + 3] = x - 0.12;
      positions[i * 6 + 4] = y - 0.65;
      positions[i * 6 + 5] = z;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({
      color: '#bfe3ff',
      transparent: true,
      opacity: 0.55,
      depthWrite: false
    });
    this.rainLines = new THREE.LineSegments(geo, mat);
    this.rainLines.visible = false;
    this.scene.add(this.rainLines);
  }

  setTimeOfDay(mode) {
    this.timeOfDay = mode;
  }

  activateClouds(durationSec = 25) {
    this.timers.clouds = Math.max(this.timers.clouds, durationSec);
    this._emitState();
  }

  activateRain(durationSec = 25) {
    this.timers.rain = Math.max(this.timers.rain, durationSec);
    this.timers.clouds = Math.max(this.timers.clouds, durationSec);
    this._emitState();
  }

  activateStorm(durationSec = 30) {
    this.timers.storm = Math.max(this.timers.storm, durationSec);
    this.timers.rain = Math.max(this.timers.rain, durationSec);
    this.timers.clouds = Math.max(this.timers.clouds, durationSec);
    this.nextLightningIn = 0.4;
    this._emitState();
  }

  /**
   * Counteraction SUN: clears clouds, rain, and storm ONLY.
   * Does not affect frogs or boat.
   */
  clearStorm() {
    const hadAny = this.isWeatherActive();
    this.timers.clouds = 0;
    this.timers.rain = 0;
    this.timers.storm = 0;
    this.lightningIntensity = 0;
    this.lightningLight.intensity = 0;
    this.rainLines.visible = false;
    this._emitState();
    return hadAny;
  }

  isWeatherActive() {
    return this.timers.clouds > 0 || this.timers.rain > 0 || this.timers.storm > 0;
  }

  getState() {
    return {
      cloudsActive: this.timers.clouds > 0,
      rainActive: this.timers.rain > 0,
      stormActive: this.timers.storm > 0,
      cloudsRemaining: Math.ceil(this.timers.clouds),
      rainRemaining: Math.ceil(this.timers.rain),
      stormRemaining: Math.ceil(this.timers.storm),
      turbulence: this.timers.storm > 0 ? 1.0 : this.timers.rain > 0 ? 0.45 : 0.0
    };
  }

  _emitState() {
    this.bus?.emit('weather:updated', this.getState());
  }

  update(dt, elapsed) {
    const prevClouds = this.timers.clouds > 0;
    const prevRain = this.timers.rain > 0;
    const prevStorm = this.timers.storm > 0;

    if (this.timers.clouds > 0) this.timers.clouds = Math.max(0, this.timers.clouds - dt);
    if (this.timers.rain > 0) this.timers.rain = Math.max(0, this.timers.rain - dt);
    if (this.timers.storm > 0) this.timers.storm = Math.max(0, this.timers.storm - dt);

    if (
      prevClouds !== (this.timers.clouds > 0) ||
      prevRain !== (this.timers.rain > 0) ||
      prevStorm !== (this.timers.storm > 0)
    ) {
      this._emitState();
    }

    // Sunset / Day interpolation
    let sunsetBlend = 0;
    if (this.timeOfDay === 'sunset') {
      sunsetBlend = 1;
    } else if (this.timeOfDay === 'auto') {
      this.autoClock += dt;
      sunsetBlend = (Math.sin(this.autoClock * 0.035 - Math.PI / 2) + 1) * 0.5;
    }

    const stormFactor = this.timers.storm > 0 ? 1.0 : this.timers.rain > 0 ? 0.65 : this.timers.clouds > 0 ? 0.4 : 0.0;
    this.skyUniforms.uStormFactor.value = THREE.MathUtils.lerp(this.skyUniforms.uStormFactor.value, stormFactor, dt * 2.0);

    const dayTop = new THREE.Color('#2768b3');
    const sunsetTop = new THREE.Color('#302857');
    const stormTop = new THREE.Color('#1d2530');

    const dayHorizon = new THREE.Color('#a4d4f2');
    const sunsetHorizon = new THREE.Color('#f28b50');
    const stormHorizon = new THREE.Color('#4d5866');

    const targetTop = dayTop.clone().lerp(sunsetTop, sunsetBlend).lerp(stormTop, this.skyUniforms.uStormFactor.value);
    const targetHor = dayHorizon.clone().lerp(sunsetHorizon, sunsetBlend).lerp(stormHorizon, this.skyUniforms.uStormFactor.value);

    this.skyUniforms.uTopColor.value.copy(targetTop);
    this.skyUniforms.uHorizonColor.value.copy(targetHor);
    this.skyUniforms.uSunDir.value.set(0.42, THREE.MathUtils.lerp(0.55, 0.13, sunsetBlend), -0.78).normalize();
    this.skyUniforms.uSunColor.value.set('#fff3cf').lerp(new THREE.Color('#ff8a3d'), sunsetBlend);

    this.scene.fog.color.copy(targetHor);
    this.scene.fog.density = 0.011 + stormFactor * 0.012;

    // Sun & Ambient Lights
    this.sunLight.position.copy(this.skyUniforms.uSunDir.value).multiplyScalar(32);
    this.sunLight.intensity = THREE.MathUtils.lerp(1.85, 1.35, sunsetBlend) * (1 - stormFactor * 0.72);
    this.sunLight.color.copy(this.skyUniforms.uSunColor.value);
    this.hemiLight.intensity = THREE.MathUtils.lerp(0.95, 0.65, sunsetBlend) * (1 - stormFactor * 0.48);

    // Lantern warm flicker at sunset/storm
    const lanternTarget = 0.7 + Math.max(sunsetBlend, stormFactor) * 2.2;
    this.lanternLight.intensity = lanternTarget + Math.sin(elapsed * 9.0) * 0.12;

    // Cloud movement & darkening
    const windSpeed = 1 + stormFactor * 2.8;
    const cloudColor = new THREE.Color('#ffffff').lerp(new THREE.Color('#47525e'), stormFactor);
    for (const c of this.clouds) {
      c.position.x += c.userData.speed * windSpeed * dt;
      if (c.position.x > 55) c.position.x = -55;
      c.material.color.copy(cloudColor);
      c.material.opacity = THREE.MathUtils.clamp(c.userData.baseOpacity + stormFactor * 0.4, 0.25, 0.95);
    }

    // Rain animation
    const showRain = this.timers.rain > 0 || this.timers.storm > 0;
    this.rainLines.visible = showRain;
    if (showRain) {
      const posAttr = this.rainLines.geometry.getAttribute('position');
      const arr = posAttr.array;
      const speedY = this.timers.storm > 0 ? 25 : 18;
      const windX = this.timers.storm > 0 ? -4.5 : -1.5;
      for (let i = 0; i < this.rainCount; i++) {
        const idx = i * 6;
        arr[idx] += windX * dt;
        arr[idx + 1] -= speedY * dt;
        arr[idx + 3] = arr[idx] + windX * 0.04;
        arr[idx + 4] = arr[idx + 1] - 0.65;

        if (arr[idx + 1] < 0) {
          arr[idx] = (Math.random() - 0.5) * 26;
          arr[idx + 1] = 17 + Math.random() * 3;
          arr[idx + 2] = (Math.random() - 0.5) * 26;
          arr[idx + 3] = arr[idx] + windX * 0.04;
          arr[idx + 4] = arr[idx + 1] - 0.65;
          arr[idx + 5] = arr[idx + 2];
        }
      }
      posAttr.needsUpdate = true;
    }

    // Lightning in storm
    if (this.timers.storm > 0) {
      this.nextLightningIn -= dt;
      if (this.nextLightningIn <= 0) {
        this.lightningIntensity = 4.2;
        this.nextLightningIn = 3.2 + Math.random() * 4.5;
        this.bus?.emit('weather:lightning');
      }
    }
    if (this.lightningIntensity > 0) {
      this.lightningIntensity = Math.max(0, this.lightningIntensity - dt * 11);
      this.lightningLight.intensity = this.lightningIntensity;
    }
  }

  dispose() {
    this.skyMesh.geometry.dispose();
    this.skyMesh.material.dispose();
    this.rainLines.geometry.dispose();
    this.rainLines.material.dispose();
    for (const c of this.clouds) {
      c.material.dispose();
    }
  }
}
