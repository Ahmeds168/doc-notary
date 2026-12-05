// A 3D stack of ridged metal coins lying in a diagonal tube, lit by coloured
// studio lights, with glass coins drifting past. Plain three.js, no React.
//
//   const scene = await createCoinScene(canvas, options);
//   scene.dispose();
//
// Options (all optional):
//   palette: { metal, glintA, glintB, glintC, floor: [css colours] }
//   stamp:   draw(ctx, size) — paints the front coin's face (light = raised)
//   symbols: [draw(ctx, size)] — symbols for the floating glass coins
//   still:   true renders one frame and stops (reduced motion)
import * as THREE from "three";

const DEFAULT_PALETTE = {
  metal: "#9aa3b5",
  glintA: "#7b3cff",
  glintB: "#ff2d55",
  glintC: "#2b7bff",
  floor: ["#3b6cff", "#8a3cff", "#ff5a2b"],
};

function canvasTexture(size, draw, { srgb = true, repeat } = {}) {
  const c = document.createElement("canvas");
  c.width = size.w ?? size;
  c.height = size.h ?? size;
  draw(c.getContext("2d"), c.width, c.height);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  t.anisotropy = 4;
  return t;
}

// Ridged coin edge: fine vertical grooves (bump) plus a band of short
// light dashes, like the reeded edge of a real coin.
function edgeTextures(palette) {
  const W = 1024;
  const H = 64;
  const bump = canvasTexture({ w: W, h: H }, (ctx) => {
    for (let x = 0; x < W; x += 16) {
      const g = ctx.createLinearGradient(x, 0, x + 16, 0);
      g.addColorStop(0, "#000");
      g.addColorStop(0.5, "#fff");
      g.addColorStop(1, "#000");
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, 16, H);
    }
  }, { srgb: false });
  const map = canvasTexture({ w: W, h: H }, (ctx) => {
    ctx.fillStyle = palette.metal;
    ctx.fillRect(0, 0, W, H);
    const cols = [palette.glintA, palette.glintB, "#ffffff", palette.glintC];
    for (let x = 0, i = 0; x < W; x += 32, i++) {
      ctx.fillStyle = cols[i % cols.length];
      ctx.globalAlpha = 0.22;
      ctx.fillRect(x + 6, H * 0.3, 18, H * 0.4);
    }
    ctx.globalAlpha = 1;
  });
  return { map, bump };
}

// Coin face: brushed metal with concentric rings; optional stamp drawn on top.
function faceTextures(palette, stamp, metal = palette.metal) {
  const S = 512;
  const paintBase = (ctx, forBump) => {
    ctx.fillStyle = forBump ? "#5a5a5a" : metal;
    ctx.fillRect(0, 0, S, S);
    ctx.strokeStyle = forBump ? "#ffffff" : "rgba(255,255,255,0.35)";
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(S / 2, S / 2, S * 0.44, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(S / 2, S / 2, S * 0.4, 0, Math.PI * 2);
    ctx.stroke();
  };
  const map = canvasTexture(S, (ctx) => {
    paintBase(ctx, false);
    if (stamp) {
      ctx.save();
      ctx.fillStyle = "rgba(255,255,255,0.92)";
      ctx.strokeStyle = "rgba(255,255,255,0.92)";
      stamp(ctx, S);
      ctx.restore();
    }
  });
  const bump = canvasTexture(S, (ctx) => {
    paintBase(ctx, true);
    if (stamp) {
      ctx.save();
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = "#ffffff";
      ctx.shadowColor = "#ffffff";
      ctx.shadowBlur = 6;
      stamp(ctx, S);
      ctx.restore();
    }
  }, { srgb: false });
  return { map, bump };
}

// A small "studio" of coloured light panels, turned into reflections.
function makeEnvironment(renderer, palette) {
  const env = new THREE.Scene();
  env.background = new THREE.Color("#05060a");
  const panel = (color, intensity, w, h, pos, rot) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide })
    );
    m.position.set(...pos);
    m.rotation.set(...rot);
    env.add(m);
  };
  panel("#ffffff", 4.0, 8, 1.2, [0, 6, 0], [Math.PI / 2, 0, 0]);
  panel(palette.glintA, 2.6, 2.5, 8, [-6, 1, -2], [0, Math.PI / 2.6, 0]);
  panel(palette.glintB, 1.6, 2.5, 8, [6, 0, -1], [0, -Math.PI / 2.4, 0]);
  panel(palette.glintC, 2.4, 8, 2, [0, -4, 3], [-Math.PI / 3, 0, 0]);
  panel("#ffffff", 2.2, 5, 5, [-1, 1.5, 7], [0, Math.PI, 0]);
  panel(palette.glintA, 1.4, 3, 3, [3, -1, 6], [0, Math.PI, 0]);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(env, 0.02).texture;
  pmrem.dispose();
  env.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) o.material.dispose();
  });
  return tex;
}

function floorTexture(colors) {
  return canvasTexture({ w: 512, h: 512 }, (ctx, w, h) => {
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, w, h);
    const blobs = [
      [0.25, 0.7, colors[0]],
      [0.55, 0.45, colors[1]],
      [0.8, 0.25, colors[2] ?? colors[0]],
      [0.4, 0.3, colors[0]],
      [0.7, 0.75, colors[1]],
    ];
    ctx.globalCompositeOperation = "lighter";
    for (const [x, y, c] of blobs) {
      const g = ctx.createRadialGradient(x * w, y * h, 0, x * w, y * h, w * 0.16);
      g.addColorStop(0, c);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
  });
}

export async function createCoinScene(canvas, opts = {}) {
  const palette = { ...DEFAULT_PALETTE, ...(opts.palette || {}) };
  const still = Boolean(opts.still);
  const small = canvas.clientWidth < 520;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.environment = makeEnvironment(renderer, palette);

  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  camera.position.set(0.6, 1.2, 9.2);
  camera.lookAt(0.2, 0.1, 0);

  // ---- the coin tube ----
  const R = 1;
  const T = 0.13;
  const count = small ? 40 : 66;
  const edge = edgeTextures(palette);
  const face = faceTextures(palette, null);
  const sideMat = new THREE.MeshPhysicalMaterial({
    color: "#ffffff", map: edge.map, bumpMap: edge.bump, bumpScale: 0.45,
    metalness: 1, roughness: 0.26, iridescence: 0.35, iridescenceIOR: 1.5,
    envMapIntensity: 1.9,
  });
  const faceMat = new THREE.MeshPhysicalMaterial({
    color: "#ffffff", map: face.map, bumpMap: face.bump, bumpScale: 1.2,
    metalness: 1, roughness: 0.22, iridescence: 0.6, envMapIntensity: 1.2,
  });
  const coinGeo = new THREE.CylinderGeometry(R, R, T, 96, 1, false);
  edge.map.repeat.set(2.5, 1);
  edge.bump.repeat.set(2.5, 1);
  edge.map.wrapS = edge.bump.wrapS = THREE.RepeatWrapping;

  const tube = new THREE.Group();
  const coins = new THREE.InstancedMesh(coinGeo, [sideMat, faceMat, faceMat], count);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2));
  let x = 0;
  const offsets = [];
  for (let i = 0; i < count; i++) {
    x += T + (i % 9 === 8 ? 0.16 : 0.012); // small groups, like stacked rolls
    offsets.push(x);
    m4.compose(new THREE.Vector3(x, 0, 0), q, new THREE.Vector3(1, 1, 1));
    coins.setMatrixAt(i, m4);
  }
  tube.add(coins);

  // Front coin with the stamp, a little thicker, facing the camera side.
  const stampFace = faceTextures(palette, opts.stamp, palette.stampMetal || palette.metal);
  const frontFace = new THREE.MeshPhysicalMaterial({
    color: "#ffffff", map: stampFace.map, bumpMap: stampFace.bump, bumpScale: 3,
    metalness: 1, roughness: 0.2, iridescence: 0.5, envMapIntensity: 1.4,
  });
  const front = new THREE.Group();
  const frontCoin = new THREE.Mesh(new THREE.CylinderGeometry(R, R, T * 1.6, 96), [sideMat, frontFace, frontFace]);
  frontCoin.rotation.x = Math.PI / 2; // stand the coin up, face toward +z
  front.add(frontCoin);
  const standMat = new THREE.MeshPhysicalMaterial({ color: "#1a1d24", metalness: 0.9, roughness: 0.35, envMapIntensity: 1 });
  const stand = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.16, 0.5), standMat);
  stand.position.y = -R - 0.06;
  front.add(stand);
  // Canvas is drawn upright; flip so the stamp reads correctly on this face.
  stampFace.map.center.set(0.5, 0.5);
  stampFace.bump.center.set(0.5, 0.5);
  stampFace.map.rotation = stampFace.bump.rotation = Math.PI / 2;

  // Lay the tube diagonally: front coin bottom-left, running away top-right.
  tube.rotation.set(0, 0.62, 0.36);
  tube.position.set(-2.3, -1.25, 0.6);
  tube.scale.setScalar(0.82);
  scene.add(tube);
  front.position.set(-2.15, -0.95, 1.9);
  front.rotation.y = 0.32;
  front.scale.setScalar(0.82);
  scene.add(front);

  // ---- glowing floor ----
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(22, 14),
    new THREE.MeshBasicMaterial({
      map: floorTexture(palette.floor), transparent: true, opacity: 0.85, depthWrite: false,
      // Add light to the colour but leave the canvas alpha alone, so the black
      // parts of the floor stay see-through over the page background.
      blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(2, -2.4, -3);
  scene.add(floor);

  // ---- floating glass coins ----
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: "#dfe8ff", metalness: 0.1, roughness: 0.05, transparent: true, opacity: 0.16,
    iridescence: 1, iridescenceIOR: 1.3, envMapIntensity: 2.2, depthWrite: false,
  });
  const symbols = opts.symbols && opts.symbols.length ? opts.symbols : [];
  const glassCoins = symbols.map((draw) => {
    const g = new THREE.Group();
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.1, 64), glassMat);
    disc.rotation.x = Math.PI / 2;
    g.add(disc);
    const symTex = canvasTexture(256, (ctx, s) => {
      ctx.clearRect(0, 0, s, s);
      ctx.fillStyle = "rgba(235,240,255,0.92)";
      ctx.strokeStyle = "rgba(235,240,255,0.92)";
      draw(ctx, s);
    });
    const sym = new THREE.Mesh(
      new THREE.PlaneGeometry(0.8, 0.8),
      new THREE.MeshBasicMaterial({ map: symTex, transparent: true, depthWrite: false })
    );
    sym.position.z = 0.051;
    g.add(sym);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.62, 0.035, 12, 64),
      new THREE.MeshPhysicalMaterial({ color: palette.glintB, metalness: 0.6, roughness: 0.2, iridescence: 1, emissive: palette.glintA, emissiveIntensity: 0.25 })
    );
    g.add(ring);
    g.visible = false;
    scene.add(g);
    return g;
  });

  const lightA = new THREE.PointLight(palette.glintB, 18, 12);
  lightA.position.set(2, 2, 3);
  scene.add(lightA);
  scene.add(new THREE.AmbientLight("#ffffff", 0.15));

  // ---- sizing ----
  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Keep the whole stack in view on narrow screens.
    camera.position.z = w / h < 1 ? 14.5 : 11.6;
    camera.updateProjectionMatrix();
  }
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);

  // ---- animation ----
  let raf = 0;
  let running = false;
  let t0 = performance.now();
  const clock = { getElapsedTime: () => (performance.now() - t0) / 1000, start() {} };
  const FLY = 3.2; // seconds per glass coin pass

  function frame() {
    const t = clock.getElapsedTime();
    tube.rotation.z = 0.38 + Math.sin(t * 0.35) * 0.03;
    tube.rotation.y = 0.62 + Math.sin(t * 0.22) * 0.04;
    coins.rotation.x = t * 0.25; // spin the coins on their axis: light ripples along the ridges
    front.rotation.y = 0.32 + Math.sin(t * 0.5) * 0.12;
    edge.map.offset.x = edge.bump.offset.x = t * 0.02;
    lightA.position.x = 2 + Math.sin(t * 0.6) * 3;
    lightA.position.y = 1.5 + Math.cos(t * 0.4) * 1.2;

    if (glassCoins.length) {
      const cycle = t / FLY;
      const idx = Math.floor(cycle) % glassCoins.length;
      const p = cycle % 1;
      glassCoins.forEach((g, i) => {
        g.visible = i === idx;
      });
      const g = glassCoins[idx];
      // Drift across the upper part of the scene, right to left, tumbling.
      g.position.set(4.2 - p * 7.5, 1.45 + Math.sin(p * Math.PI) * 0.45, 1.2 - p * 0.8);
      g.rotation.set(0.35 + p * 0.6, -0.6 + p * 1.6, 0.2);
      const s = Math.min(1, Math.sin(p * Math.PI) * 1.6);
      g.scale.setScalar(Math.max(0.001, s));
    }
    renderer.render(scene, camera);
  }

  function loop() {
    frame();
    raf = requestAnimationFrame(loop);
  }
  function start() {
    if (running || still) return;
    running = true;
    clock.start();
    loop();
  }
  function stop() {
    running = false;
    cancelAnimationFrame(raf);
  }

  if (still) {
    clock.getElapsedTime = () => 1.4;
    frame();
  } else {
    start();
  }

  // Pause when off-screen or the tab is hidden, to save battery.
  const io = new IntersectionObserver(([e]) => (e.isIntersecting && !document.hidden ? start() : stop()));
  io.observe(canvas);
  const onVis = () => (document.hidden ? stop() : start());
  document.addEventListener("visibilitychange", onVis);

  return {
    dispose() {
      stop();
      io.disconnect();
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
        mats.forEach((m) => {
          Object.values(m).forEach((v) => v && v.isTexture && v.dispose());
          m.dispose();
        });
      });
      if (scene.environment) scene.environment.dispose();
      renderer.dispose();
    },
  };
}
