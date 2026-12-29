(() => {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const WIDTH = 1280;
  const HEIGHT = 720;

  // Game states
  const STATE = {
    TITLE: "title",
    PLAYING: "playing",
    WIN: "win",
    GAMEOVER: "gameover",
  };

  let gameState = STATE.TITLE;
  let currentLevel = 1;
  let lastTime = 0;
  let elapsed = 0;
  let levelTime = 0;

  // Input state
  const keys = new Set();
  const mouse = {
    x: WIDTH / 2,
    y: HEIGHT / 2,
    down: false,
    clicked: false,
  };

  // Terrace definitions with multiple sluice gates, connected channels, flow direction & shafts
  const terraces = [
    {
      id: 0, name: "Upper Ridge", y: 270, xMin: 180, xMax: 1040, elevationM: 1420,
      water: 0.35, pressure: 0.2, flowDir: 1, measured: false,
      gates: [
        { x: 340, open: 0, targetOpen: false, label: "W" },
        { x: 850, open: 0, targetOpen: false, label: "E" },
      ],
      shafts: [
        { x: 290, label: "W1", targetM: 1420, completed: false },
        { x: 920, label: "E1", targetM: 1405, completed: false },
      ],
    },
    {
      id: 1, name: "Misty Step", y: 385, xMin: 140, xMax: 1100, elevationM: 1360,
      water: 0.38, pressure: 0.22, flowDir: -1, measured: false,
      gates: [
        { x: 360, open: 0, targetOpen: false, label: "W" },
        { x: 820, open: 0, targetOpen: false, label: "E" },
      ],
      shafts: [
        { x: 280, label: "W2", targetM: 1360, completed: false },
        { x: 940, label: "E2", targetM: 1345, completed: false },
      ],
    },
    {
      id: 2, name: "Emerald Basin", y: 500, xMin: 100, xMax: 1150, elevationM: 1295,
      water: 0.35, pressure: 0.2, flowDir: 1, measured: false,
      gates: [
        { x: 460, open: 0, targetOpen: false, label: "W" },
        { x: 880, open: 0, targetOpen: false, label: "E" },
      ],
      shafts: [
        { x: 260, label: "W3", targetM: 1295, completed: false },
        { x: 990, label: "E3", targetM: 1280, completed: false },
      ],
    },
    {
      id: 3, name: "Valley Floor", y: 615, xMin: 60, xMax: 1210, elevationM: 1220,
      water: 0.40, pressure: 0.25, flowDir: -1, measured: false,
      gates: [
        { x: 420, open: 0, targetOpen: false, label: "W" },
        { x: 740, open: 0, targetOpen: false, label: "E" },
      ],
      shafts: [],
    },
  ];

  // Slippery wet/mossy zones on terraces
  const slipperyZones = [
    { tier: 0, x: 540, w: 120 },
    { tier: 1, x: 420, w: 130 },
    { tier: 2, x: 700, w: 130 },
    { tier: 3, x: 520, w: 140 },
  ];

  // Coupled gears & puzzle rings with resistance, rotation delay, and sync state
  const START_RING_ANGLES = [0.9, -1.3, 1.8, -0.7];
  const gears = terraces.map((t, idx) => ({
    id: idx,
    x: t.xMin + 95,
    y: t.y - 26,
    radius: idx % 2 === 0 ? 18 : 15,
    teeth: idx % 2 === 0 ? 10 : 8,
    angle: 0,
    angularVel: 0,
    ringAngle: START_RING_ANGLES[idx],
    ringAligned: false,
    resistance: 0.2,
    delayTimer: 0,
    synced: true,
    active: false,
  }));

  // East coupled gear network (interconnected puzzle rings on the East pathway)
  const EAST_START_ANGLES = [-1.1, 1.5, -0.8, 1.2];
  const eastGears = terraces.map((t, idx) => ({
    id: idx,
    x: t.xMax - 150,
    y: t.y - 26,
    radius: idx % 2 === 0 ? 14 : 16,
    teeth: idx % 2 === 0 ? 8 : 10,
    angle: 0,
    angularVel: 0,
    ringAngle: EAST_START_ANGLES[idx],
    ringAligned: false,
    active: false,
  }));

  function normalizeAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  const LEVEL_CONFIG = {
    1: {
      name: "Calm Terraces",
      storm: 0.7,
      boilWindow: 2.6,
      elevations: [1420, 1360, 1295, 1220],
      startWater: [0.35, 0.38, 0.35, 0.40],
      openGates: [false, false, false, false],
    },
    2: {
      name: "Monsoon Surge",
      storm: 1.35,
      boilWindow: 1.9,
      elevations: [1480, 1395, 1310, 1215],
      startWater: [0.68, 0.55, 0.72, 0.48],
      openGates: [true, false, true, false],
    },
    3: {
      name: "Typhoon Peak",
      storm: 1.55,
      boilWindow: 1.6,
      elevations: [1540, 1435, 1330, 1210],
      startWater: [0.74, 0.65, 0.78, 0.58],
      openGates: [true, true, false, true],
    },
    4: {
      name: "Cloudburst Citadel",
      storm: 1.85,
      boilWindow: 1.4,
      elevations: [1620, 1495, 1370, 1235],
      startWater: [0.78, 0.70, 0.80, 0.62],
      openGates: [true, true, true, false],
    },
    5: {
      name: "Apex Tempest (Final)",
      storm: 2.1,
      boilWindow: 1.2,
      elevations: [1680, 1545, 1405, 1250],
      startWater: [0.80, 0.74, 0.82, 0.66],
      openGates: [true, true, true, true],
    },
  };

  // Player (Monsoon Surveyor)
  const player = {
    x: 640,
    y: terraces[1].y,
    tier: 1,
    vx: 0,
    speed: 310,
    facing: 1,
    bob: 0,
    slipping: false,
    readingTimer: 0,
    score: 0,
    readings: 0,
    stability: 100,
  };

  // Monsoon surge, recovery & emergency sluice state
  const monsoon = {
    surgeCountdown: 12.0,
    surgeActiveTimer: 0,
    recoveryTimer: 0,
    emergencyCooldown: 0,
    consecutiveOverflows: 0,
  };

  // Performance tracking for Bronze / Silver / Gold rewards
  const perf = {
    accurateMeasures: 0,
    failedMeasures: 0,
    overheats: 0,
    syncMisses: 0,
    efficientGates: 0,
    overflowSeconds: 0,
  };

  function getMedalReward(finalScore) {
    if (finalScore >= 1400) return { tier: "GOLD", color: "#ffd700" };
    if (finalScore >= 900) return { tier: "SILVER", color: "#d8e2e8" };
    return { tier: "BRONZE", color: "#cd7f32" };
  }

  // Terrace-Slice Hypsometer state
  const hypsometer = {
    state: "IDLE", // IDLE | HEATING | BOILING | OVERHEATED | MEASURED
    tempC: 24.0,
    ambientC: 24.0,
    heating: false,
    measuredTimer: 0,
    boilWindowTimer: 0,
    boilWindowMax: 2.6,
    wasBoiling: false,
    lastElevationM: null,
    prevElevationM: null,
    lastDeltaM: null,
    lastPressureHpa: null,
    bubbles: [],
    feedbackText: "",
    feedbackColor: "#7ef9c8",
    feedbackTimer: 0,
  };

  function setFeedback(text, color) {
    hypsometer.feedbackText = text;
    hypsometer.feedbackColor = color;
    hypsometer.feedbackTimer = 2.0;
  }

  function getBoilingPoint(elevationM) {
    return 100.0 - elevationM * 0.0033;
  }

  function getPressureHpa(elevationM) {
    return 1013.25 * Math.pow(1 - 2.25577e-5 * elevationM, 5.25588);
  }

  // Raindrops, moving runoff streams & splashes
  const raindrops = [];
  const runoffStreams = [];
  const splashes = [];
  const clouds = [];
  const beacons = [];

  let spawnBeaconTimer = 1.5;
  let stormIntensity = 0.7;

  function initEnvironment() {
    raindrops.length = 0;
    runoffStreams.length = 0;
    splashes.length = 0;
    clouds.length = 0;
    beacons.length = 0;

    for (let i = 0; i < 130; i++) {
      raindrops.push({
        x: Math.random() * WIDTH,
        y: Math.random() * HEIGHT,
        len: 10 + Math.random() * 12,
        speed: 440 + Math.random() * 220,
        alpha: 0.18 + Math.random() * 0.28,
      });
    }

    for (let i = 0; i < 24; i++) {
      const tier = i % terraces.length;
      const t = terraces[tier];
      runoffStreams.push({
        tier,
        x: t.xMin + Math.random() * (t.xMax - t.xMin),
        speed: 45 + Math.random() * 55,
        len: 16 + Math.random() * 18,
      });
    }

    for (let i = 0; i < 7; i++) {
      clouds.push({
        x: Math.random() * WIDTH,
        y: 45 + Math.random() * 115,
        w: 180 + Math.random() * 160,
        h: 46 + Math.random() * 28,
        speed: 10 + Math.random() * 14,
      });
    }
  }

  function resetGame(level = currentLevel) {
    currentLevel = level;
    const cfg = LEVEL_CONFIG[currentLevel];

    player.tier = 1;
    player.x = 640;
    player.y = terraces[1].y;
    player.vx = 0;
    player.facing = 1;
    player.slipping = false;
    player.readingTimer = 0;
    if (currentLevel === 1) player.score = 0;
    player.readings = 0;
    player.stability = 100;
    levelTime = 0;
    stormIntensity = cfg.storm;
    perf.accurateMeasures = 0;
    perf.failedMeasures = 0;
    perf.overheats = 0;
    perf.syncMisses = 0;
    perf.efficientGates = 0;
    perf.overflowSeconds = 0;
    monsoon.surgeCountdown = 12.0;
    monsoon.surgeActiveTimer = 0;
    monsoon.recoveryTimer = 0;
    monsoon.emergencyCooldown = 0;
    monsoon.consecutiveOverflows = 0;
    spawnBeaconTimer = 1.2;
    beacons.length = 0;
    splashes.length = 0;

    hypsometer.state = "IDLE";
    hypsometer.tempC = hypsometer.ambientC;
    hypsometer.heating = false;
    hypsometer.measuredTimer = 0;
    hypsometer.boilWindowTimer = 0;
    hypsometer.boilWindowMax = cfg.boilWindow;
    hypsometer.wasBoiling = false;
    hypsometer.lastElevationM = null;
    hypsometer.prevElevationM = null;
    hypsometer.lastDeltaM = null;
    hypsometer.lastPressureHpa = null;
    hypsometer.bubbles.length = 0;
    hypsometer.feedbackText = "";
    hypsometer.feedbackTimer = 0;

    terraces.forEach((t, idx) => {
      t.elevationM = cfg.elevations[idx];
      t.water = cfg.startWater[idx];
      t.pressure = 0.22 + idx * 0.03;
      t.flowDir = idx % 2 === 0 ? 1 : -1;
      t.measured = false;
      t.gates.forEach((g, gIdx) => {
        g.targetOpen = gIdx === 0 ? cfg.openGates[idx] : false;
        g.open = g.targetOpen ? 1 : 0;
      });
      t.shafts.forEach((s, sIdx) => {
        s.targetM = cfg.elevations[idx] - sIdx * 15;
        s.completed = false;
      });
    });

    gears.forEach((g, idx) => {
      g.angle = 0;
      g.angularVel = 0;
      g.ringAngle = START_RING_ANGLES[idx];
      g.ringAligned = false;
      g.resistance = 0.2;
      g.delayTimer = 0;
      g.synced = true;
      g.active = false;
    });

    eastGears.forEach((eg, idx) => {
      eg.angle = 0;
      eg.angularVel = 0;
      eg.ringAngle = EAST_START_ANGLES[idx];
      eg.ringAligned = false;
      eg.active = false;
    });

    spawnBeacon();
  }

  function spawnBeacon() {
    const tier = Math.floor(Math.random() * terraces.length);
    const t = terraces[tier];
    const x = t.xMin + 90 + Math.random() * (t.xMax - t.xMin - 180);
    beacons.push({
      tier,
      x,
      y: t.y,
      radius: 22,
      life: 14.0,
      maxLife: 14.0,
      pulse: Math.random() * Math.PI * 2,
    });
  }

  function updateMousePos(e) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = WIDTH / rect.width;
    const scaleY = HEIGHT / rect.height;
    mouse.x = (e.clientX - rect.left) * scaleX;
    mouse.y = (e.clientY - rect.top) * scaleY;
  }

  canvas.addEventListener("mousemove", updateMousePos);
  canvas.addEventListener("mousedown", (e) => {
    updateMousePos(e);
    mouse.down = true;
    mouse.clicked = true;
  });
  window.addEventListener("mouseup", () => {
    mouse.down = false;
  });

  window.addEventListener("keydown", (e) => {
    const code = e.code;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(code)) {
      e.preventDefault();
    }

    if (!keys.has(code)) {
      keys.add(code);
      handleKeyPress(code);
    }
  });

  window.addEventListener("keyup", (e) => {
    keys.delete(e.code);
  });

  function toggleSluiceGate(t, gate) {
    gate.targetOpen = !gate.targetOpen;
    t.flowDir = gate.label === "E" ? 1 : -1;
    createSplashBurst(gate.x, t.y + 8, "#8fd8ff", 10);

    const lower = t.id < terraces.length - 1 ? terraces[t.id + 1] : null;
    if (gate.targetOpen) {
      if (lower && lower.water > 0.82) {
        t.pressure = Math.min(1, t.pressure + 0.18);
        setFeedback(`FLOOD RISK! ${lower.name} is nearly full!`, "#ff6b6b");
      } else if (t.water > 0.65) {
        t.pressure = Math.max(0.1, t.pressure - 0.15);
        player.stability = Math.min(100, player.stability + 4);
        perf.efficientGates += 1;
        setFeedback(`${t.name} [${gate.label}] OPENED — Draining (+4 Stability)`, "#7ef9c8");
      } else {
        setFeedback(`${t.name} [${gate.label}] Sluice OPENED`, "#8fd8ff");
      }
    } else {
      if (t.water < 0.45) {
        t.pressure = Math.max(0.1, t.pressure - 0.1);
        player.stability = Math.min(100, player.stability + 2);
        perf.efficientGates += 1;
        setFeedback(`${t.name} [${gate.label}] CLOSED — Stabilized`, "#7ef9c8");
      } else {
        setFeedback(`${t.name} [${gate.label}] Sluice CLOSED`, "#f2b84b");
      }
    }
  }

  function handleKeyPress(code) {
    if (code === "KeyR") {
      resetGame(currentLevel);
      gameState = STATE.PLAYING;
      return;
    }

    if (code === "Digit2") {
      resetGame(2);
      gameState = STATE.PLAYING;
      return;
    }

    if (code === "Digit3") {
      resetGame(3);
      gameState = STATE.PLAYING;
      return;
    }

    if (code === "Digit4") {
      resetGame(4);
      gameState = STATE.PLAYING;
      return;
    }

    if (code === "Digit5") {
      resetGame(5);
      gameState = STATE.PLAYING;
      return;
    }

    if (gameState === STATE.TITLE || gameState === STATE.GAMEOVER) {
      if (code === "Space" || code === "Enter") {
        resetGame(currentLevel);
        gameState = STATE.PLAYING;
      }
      return;
    }

    if (gameState === STATE.WIN) {
      if (code === "Space" || code === "Enter") {
        resetGame(currentLevel < 5 ? currentLevel + 1 : 1);
        gameState = STATE.PLAYING;
      }
      return;
    }

    if (gameState === STATE.PLAYING) {
      if (code === "ArrowUp" || code === "KeyW") {
        moveTier(-1);
      } else if (code === "ArrowDown" || code === "KeyS") {
        moveTier(1);
      } else if (code === "KeyG") {
        const t = terraces[player.tier];
        let nearest = t.gates[0];
        let bestDist = Math.abs(player.x - nearest.x);
        for (const gate of t.gates) {
          const d = Math.abs(player.x - gate.x);
          if (d < bestDist) {
            bestDist = d;
            nearest = gate;
          }
        }
        toggleSluiceGate(t, nearest);
      } else if (code === "KeyX") {
        if (monsoon.emergencyCooldown <= 0) {
          monsoon.emergencyCooldown = 12.0;
          terraces.forEach((t) => {
            t.gates.forEach((g) => (g.targetOpen = true));
            t.pressure = Math.max(0.1, t.pressure - 0.35);
            t.water = Math.max(0.15, t.water - 0.14);
          });
          setFeedback("EMERGENCY SLUICE FLUSH! All Gates Opened", "#7fd4ff");
        } else {
          setFeedback(`Emergency Sluice Cooling (${monsoon.emergencyCooldown.toFixed(1)}s)`, "#ffb347");
        }
      } else if (code === "Space") {
        triggerHypsometerReading();
      }
    }
  }

  function moveTier(delta) {
    const nextTier = Math.max(0, Math.min(terraces.length - 1, player.tier + delta));
    if (nextTier !== player.tier) {
      player.tier = nextTier;
      const t = terraces[player.tier];
      player.x = Math.max(t.xMin + 30, Math.min(t.xMax - 30, player.x));
    }
  }

  function triggerHypsometerReading() {
    if (player.readingTimer > 0) return;
    player.readingTimer = 0.35;

    const t = terraces[player.tier];
    const g = gears[player.tier];

    if (hypsometer.state === "BOILING") {
      if (!g.ringAligned) {
        perf.failedMeasures += 1;
        player.stability = Math.max(0, player.stability - 4);
        setFeedback("FAILED! Incorrect Alignment — Align Ring (Q/F) (-4 Stability)", "#ff6b6b");
        return;
      }
      if (!g.synced) {
        perf.syncMisses += 1;
        perf.failedMeasures += 1;
        player.stability = Math.max(0, player.stability - 3);
        setFeedback("FAILED! Gears Out of Sync — Wait for Neighbors to Settle", "#ffb347");
        return;
      }

      hypsometer.state = "MEASURED";
      hypsometer.measuredTimer = 2.2;
      hypsometer.wasBoiling = false;
      hypsometer.boilWindowTimer = 0;
      hypsometer.prevElevationM = hypsometer.lastElevationM;
      hypsometer.lastElevationM = t.elevationM;
      hypsometer.lastDeltaM =
        hypsometer.prevElevationM !== null ? Math.abs(t.elevationM - hypsometer.prevElevationM) : null;
      hypsometer.lastPressureHpa = getPressureHpa(t.elevationM);

      g.angularVel = 7.5;
      g.active = true;

      // Mark nearby shaft on this terrace as completed
      for (const s of t.shafts) {
        if (Math.abs(player.x - s.x) < 75 && !s.completed) {
          s.completed = true;
          player.score += 60;
        }
      }

      if (!t.measured) {
        t.measured = true;
        perf.accurateMeasures += 1;
        player.readings += 1;
        player.score += 150 * currentLevel;
        setFeedback(`SUCCESS! ${t.elevationM}m Recorded (+${150 * currentLevel})`, "#7ef9c8");
        createSplashBurst(player.x, player.y - 16, "#7ef9c8", 16);
      } else {
        perf.accurateMeasures += 1;
        player.score += 50;
        setFeedback(`SUCCESS! Re-verified ${t.elevationM}m (+50)`, "#7ef9c8");
      }

      if (terraces.every((tier) => tier.measured)) {
        // Add completion time & overflow-prevention bonuses
        const timeBonus = Math.max(0, Math.round(300 - levelTime * 2));
        const overflowBonus = perf.overflowSeconds < 1 ? 200 : 0;
        const sluiceBonus = perf.efficientGates * 30;
        player.score += timeBonus + overflowBonus + sluiceBonus;
        gameState = STATE.WIN;
        return;
      }
    } else if (hypsometer.state === "OVERHEATED") {
      perf.overheats += 1;
      perf.failedMeasures += 1;
      player.stability = Math.max(0, player.stability - 5);
      setFeedback("FAILED! Tube Overboiled (-5 Stability)", "#ff6b6b");
    } else if (hypsometer.state === "HEATING" || hypsometer.state === "IDLE") {
      perf.failedMeasures += 1;
      setFeedback("FAILED! Too Cold — Heat to Green Zone", "#ffb347");
    }

    let hit = false;
    for (let i = beacons.length - 1; i >= 0; i--) {
      const b = beacons[i];
      if (b.tier === player.tier && Math.abs(b.x - player.x) < 58) {
        beacons.splice(i, 1);
        player.score += 80;
        player.stability = Math.min(100, player.stability + 8);
        terraces[b.tier].water = Math.max(0.25, terraces[b.tier].water - 0.14);
        createSplashBurst(b.x, b.y - 12, "#8ef7d1", 12);
        hit = true;
        break;
      }
    }

    if (!hit) {
      t.water = Math.max(0.2, t.water - 0.06);
      createSplashBurst(player.x, player.y - 10, "#bfe9ff", 7);
    }
  }

  function createSplashBurst(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      const angle = -Math.PI * Math.random();
      const speed = 60 + Math.random() * 140;
      splashes.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.45 + Math.random() * 0.25,
        maxLife: 0.7,
        color,
      });
    }
  }

  function update(dt) {
    elapsed += dt;

    for (const c of clouds) {
      c.x += c.speed * dt;
      if (c.x - c.w > WIDTH + 60) {
        c.x = -c.w - 40;
      }
    }

    for (const r of raindrops) {
      r.x -= 75 * stormIntensity * dt;
      r.y += r.speed * stormIntensity * dt;
      if (r.y > HEIGHT) {
        r.y = -20;
        r.x = Math.random() * (WIDTH + 160);
      }
      if (r.x < -20) {
        r.x = WIDTH + 20;
      }
    }

    for (const rs of runoffStreams) {
      const t = terraces[rs.tier];
      rs.x += rs.speed * stormIntensity * t.flowDir * dt;
      if (rs.x > t.xMax - 20) {
        rs.x = t.xMin + 10;
      } else if (rs.x < t.xMin + 10) {
        rs.x = t.xMax - 20;
      }
    }

    for (let i = splashes.length - 1; i >= 0; i--) {
      const s = splashes[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 320 * dt;
      s.life -= dt;
      if (s.life <= 0) splashes.splice(i, 1);
    }

    if (mouse.clicked) {
      mouse.clicked = false;
      if (gameState === STATE.TITLE || gameState === STATE.GAMEOVER) {
        resetGame(currentLevel);
        gameState = STATE.PLAYING;
        return;
      }
      if (gameState === STATE.WIN) {
        resetGame(currentLevel < 5 ? currentLevel + 1 : 1);
        gameState = STATE.PLAYING;
        return;
      }
      let toggledGate = false;
      for (const t of terraces) {
        for (const gate of t.gates) {
          if (Math.abs(mouse.x - gate.x) < 28 && Math.abs(mouse.y - t.y) < 32) {
            toggleSluiceGate(t, gate);
            toggledGate = true;
            break;
          }
        }
        if (toggledGate) break;
      }
      if (!toggledGate) {
        for (let i = 0; i < terraces.length; i++) {
          const t = terraces[i];
          if (Math.abs(mouse.y - t.y) < 42) {
            player.tier = i;
            player.x = Math.max(t.xMin + 30, Math.min(t.xMax - 30, mouse.x));
            triggerHypsometerReading();
            break;
          }
        }
      }
    }

    // Victory celebration particles on Level 5 win
    if (gameState === STATE.WIN && currentLevel === 5 && Math.random() < 0.35) {
      const colors = ["#7ef9c8", "#ffd700", "#7fd4ff", "#ffb347"];
      createSplashBurst(
        180 + Math.random() * (WIDTH - 360),
        140 + Math.random() * 220,
        colors[Math.floor(Math.random() * colors.length)],
        6
      );
    }

    if (gameState !== STATE.PLAYING) return;

    levelTime += dt;
    if (currentLevel === 3) {
      stormIntensity = Math.min(2.4, LEVEL_CONFIG[3].storm + levelTime * 0.025);
    } else if (currentLevel === 4) {
      stormIntensity = Math.min(2.65, LEVEL_CONFIG[4].storm + levelTime * 0.03);
    } else if (currentLevel === 5) {
      stormIntensity = Math.min(3.0, LEVEL_CONFIG[5].storm + levelTime * 0.035);
    }

    if (hypsometer.feedbackTimer > 0) {
      hypsometer.feedbackTimer = Math.max(0, hypsometer.feedbackTimer - dt);
    }

    // Monsoon surge countdown, active surge, recovery period & emergency cooldown
    if (monsoon.emergencyCooldown > 0) {
      monsoon.emergencyCooldown = Math.max(0, monsoon.emergencyCooldown - dt);
    }
    if (monsoon.recoveryTimer > 0) {
      monsoon.recoveryTimer = Math.max(0, monsoon.recoveryTimer - dt);
    } else if (monsoon.surgeActiveTimer > 0) {
      monsoon.surgeActiveTimer = Math.max(0, monsoon.surgeActiveTimer - dt);
      if (monsoon.surgeActiveTimer === 0) {
        monsoon.recoveryTimer = 6.0;
        monsoon.surgeCountdown = Math.max(8.0, 15.0 - currentLevel * 1.5);
        setFeedback("SURGE PASSED — Recovery Period (6s)", "#7ef9c8");
      }
    } else {
      monsoon.surgeCountdown -= dt;
      if (monsoon.surgeCountdown <= 0) {
        monsoon.surgeActiveTimer = 3.5;
        terraces.forEach((t) => {
          t.flowDir *= -1;
          t.water = Math.min(0.98, t.water + 0.10);
          t.pressure = Math.min(1.0, t.pressure + 0.18);
        });
        setFeedback("SUDDEN WATER SURGE! Flow Reversed & Pressure Rising!", "#ff6b6b");
      }
    }

    let moveX = 0;
    if (keys.has("ArrowLeft") || keys.has("KeyA")) moveX -= 1;
    if (keys.has("ArrowRight") || keys.has("KeyD")) moveX += 1;

    // Check if player is on a stone platform Safe Zone or a slippery wet/mossy zone
    const platX = terraces[player.tier].xMin + 55;
    player.inSafeZone = Math.abs(player.x - platX) < 34;
    if (player.inSafeZone) {
      player.slipping = false;
      player.stability = Math.min(100, player.stability + 2.5 * dt);
    } else {
      player.slipping = slipperyZones.some(
        (sz) => sz.tier === player.tier && player.x >= sz.x && player.x <= sz.x + sz.w
      );
    }

    const targetVx = moveX * player.speed;
    const accel = player.slipping ? 3.2 : 18.0;
    player.vx += (targetVx - player.vx) * Math.min(1, dt * accel);

    if (Math.abs(player.vx) > 15) {
      if (moveX !== 0) player.facing = moveX;
      player.bob += dt * 12;
    }

    const currentTerrace = terraces[player.tier];
    player.x += player.vx * dt;
    player.x = Math.max(currentTerrace.xMin + 28, Math.min(currentTerrace.xMax - 28, player.x));
    player.y += (currentTerrace.y - player.y) * Math.min(1, dt * 14);

    if (player.readingTimer > 0) {
      player.readingTimer = Math.max(0, player.readingTimer - dt);
    }

    const boilPoint = getBoilingPoint(currentTerrace.elevationM);
    const overheatPoint = boilPoint + 3.0;
    hypsometer.heating = keys.has("KeyH") || keys.has("KeyE") || mouse.down;

    if (hypsometer.state === "MEASURED") {
      hypsometer.measuredTimer -= dt;
      hypsometer.tempC = Math.max(hypsometer.ambientC, hypsometer.tempC - 18 * dt);
      if (hypsometer.measuredTimer <= 0) {
        hypsometer.state = "IDLE";
      }
    } else if (hypsometer.heating) {
      hypsometer.tempC = Math.min(overheatPoint + 1.5, hypsometer.tempC + 28 * dt);
      if (hypsometer.tempC >= overheatPoint) {
        if (hypsometer.wasBoiling) {
          setFeedback("MISSED! Overboiled Past Target Level", "#ff6b6b");
          hypsometer.wasBoiling = false;
        }
        hypsometer.state = "OVERHEATED";
      } else if (hypsometer.tempC >= boilPoint - 1.2) {
        hypsometer.state = "BOILING";
      } else {
        hypsometer.state = "HEATING";
      }
    } else {
      hypsometer.tempC = Math.max(hypsometer.ambientC, hypsometer.tempC - 12 * dt);
      if (hypsometer.tempC >= overheatPoint) {
        hypsometer.state = "OVERHEATED";
      } else if (hypsometer.tempC >= boilPoint - 1.2) {
        hypsometer.state = "BOILING";
      } else {
        if (hypsometer.wasBoiling) {
          setFeedback("MISSED! Timing Window Expired", "#ff6b6b");
          hypsometer.wasBoiling = false;
        }
        hypsometer.state = "IDLE";
      }
    }

    if (hypsometer.state === "BOILING") {
      if (!hypsometer.wasBoiling) {
        hypsometer.wasBoiling = true;
        hypsometer.boilWindowTimer = hypsometer.boilWindowMax;
      } else {
        hypsometer.boilWindowTimer -= dt;
        if (hypsometer.boilWindowTimer <= 0) {
          hypsometer.wasBoiling = false;
          hypsometer.tempC = hypsometer.ambientC + 10;
          hypsometer.state = "IDLE";
          setFeedback("MISSED! Timing Window Expired", "#ff6b6b");
        }
      }
    }

    const boilProgress = Math.max(0, (hypsometer.tempC - 60) / (boilPoint - 60));
    if (boilProgress > 0.25 && Math.random() < boilProgress * 0.45) {
      hypsometer.bubbles.push({
        xOffset: (Math.random() - 0.5) * 8,
        yNorm: 0.05,
        speed: 0.6 + boilProgress * 0.9,
        r: 1.5 + Math.random() * 1.8,
      });
    }
    for (let i = hypsometer.bubbles.length - 1; i >= 0; i--) {
      const b = hypsometer.bubbles[i];
      b.yNorm += b.speed * dt;
      if (b.yNorm >= 1) hypsometer.bubbles.splice(i, 1);
    }

    const activeGear = gears[player.tier];
    const torque = 5.4 * (1 - activeGear.resistance * 0.45);
    if (keys.has("KeyQ")) {
      activeGear.angularVel = -torque;
      activeGear.delayTimer = 0.12;
      eastGears[player.tier].angularVel = torque * 0.8;
    } else if (keys.has("KeyF")) {
      activeGear.angularVel = torque;
      activeGear.delayTimer = 0.12;
      eastGears[player.tier].angularVel = -torque * 0.8;
    } else if (hypsometer.heating) {
      activeGear.angularVel = Math.min(7.2, activeGear.angularVel + 9.5 * (1 - activeGear.resistance * 0.35) * dt);
      eastGears[player.tier].angularVel = -activeGear.angularVel * 0.7;
    }

    for (let i = 0; i < eastGears.length; i++) {
      const eg = eastGears[i];
      if (i > 0) {
        eg.angularVel += (-eastGears[i - 1].angularVel * 0.75 - eg.angularVel) * Math.min(1, dt * 4.0);
      }
      if (i < eastGears.length - 1) {
        eg.angularVel += (-eastGears[i + 1].angularVel * 0.75 - eg.angularVel) * Math.min(1, dt * 4.0);
      }
      eg.angle += eg.angularVel * dt;
      eg.ringAngle = normalizeAngle(eg.ringAngle + eg.angularVel * 0.65 * dt);
      eg.ringAligned = Math.abs(eg.ringAngle) < 0.42;
      eg.angularVel *= Math.max(0, 1 - 1.5 * dt);
      eg.active = Math.abs(eg.angularVel) > 0.25;
    }

    for (let i = 0; i < gears.length; i++) {
      const g = gears[i];
      g.resistance = Math.min(0.85, 0.15 + terraces[i].water * 0.45 + terraces[i].pressure * 0.25);

      if (g.delayTimer > 0) {
        g.delayTimer = Math.max(0, g.delayTimer - dt);
      } else {
        if (i > 0) {
          const diff = -gears[i - 1].angularVel * 0.72 - g.angularVel;
          g.angularVel += diff * Math.min(1, dt * (3.5 - g.resistance * 1.5));
        }
        if (i < gears.length - 1) {
          const diff = -gears[i + 1].angularVel * 0.72 - g.angularVel;
          g.angularVel += diff * Math.min(1, dt * (3.5 - g.resistance * 1.5));
        }
      }

      g.angle += g.angularVel * dt;
      g.ringAngle = normalizeAngle(g.ringAngle + g.angularVel * 0.55 * dt);
      g.ringAligned = Math.abs(g.ringAngle) < 0.38;
      g.angularVel *= Math.max(0, 1 - (1.4 + g.resistance) * dt);
      g.active = Math.abs(g.angularVel) > 0.25;

      if (g.active && g.ringAligned) {
        terraces[i].pressure = Math.max(0.1, terraces[i].pressure - 0.03 * dt);
      }

      const leftVel = i > 0 ? Math.abs(gears[i - 1].angularVel) : 0;
      const rightVel = i < gears.length - 1 ? Math.abs(gears[i + 1].angularVel) : 0;
      const eastVel = Math.abs(eastGears[i].angularVel);
      g.synced = leftVel < 2.6 && rightVel < 2.6 && eastVel < 2.8;
    }

    let overflowCount = 0;
    for (let i = 0; i < terraces.length; i++) {
      const t = terraces[i];
      let openSum = 0;
      for (const gate of t.gates) {
        const target = gate.targetOpen ? 1 : 0;
        gate.open += (target - gate.open) * Math.min(1, dt * 8);
        openSum += gate.open;
      }

      const surgeMult = monsoon.surgeActiveTimer > 0 ? 1.8 : monsoon.recoveryTimer > 0 ? 0.45 : 1.0;
      t.water += 0.018 * stormIntensity * surgeMult * dt;

      if (openSum > 0.05 && t.water > 0.1) {
        const flow = 0.075 * openSum * dt;
        t.water = Math.max(0.1, t.water - flow);
        if (i < terraces.length - 1) {
          const lower = terraces[i + 1];
          lower.water = Math.min(1.0, lower.water + flow * 0.78);
          if (lower.water > 0.82) {
            lower.pressure = Math.min(1.0, lower.pressure + 0.08 * dt);
          }
        }
      }

      // Water movement & high channel pressure affect nearby puzzle gears
      if (t.pressure > 0.65 || openSum > 0.8) {
        gears[i].ringAngle = normalizeAngle(gears[i].ringAngle + t.flowDir * 0.18 * t.pressure * dt);
      }

      if (t.water > 0.75) {
        t.pressure = Math.min(1.0, t.pressure + 0.06 * dt);
      } else {
        t.pressure = Math.max(0.1, t.pressure - 0.04 * dt);
      }

      if (t.water >= 1.0) {
        t.water = 1.0;
        overflowCount++;
      }
    }

    if (overflowCount > 0) {
      perf.overflowSeconds += dt;
      monsoon.consecutiveOverflows += dt;
      const streakMult = 1 + Math.min(1.5, monsoon.consecutiveOverflows * 0.25);
      player.stability -= overflowCount * 4.5 * streakMult * dt;
    } else {
      monsoon.consecutiveOverflows = Math.max(0, monsoon.consecutiveOverflows - dt * 0.5);
    }

    spawnBeaconTimer -= dt;
    if (spawnBeaconTimer <= 0 && beacons.length < 3) {
      spawnBeacon();
      spawnBeaconTimer = 3.0;
    }

    for (let i = beacons.length - 1; i >= 0; i--) {
      const b = beacons[i];
      b.life -= dt;
      b.pulse += dt * 5;
      if (b.life <= 0) {
        beacons.splice(i, 1);
        player.stability -= 4;
      }
    }

    if (player.stability <= 0) {
      player.stability = 0;
      gameState = STATE.GAMEOVER;
    }
  }

  function drawCoupledGears() {
    for (let i = 0; i < gears.length - 1; i++) {
      const g1 = gears[i];
      const g2 = gears[i + 1];
      const activeLink = g1.active || g2.active;
      ctx.save();
      ctx.strokeStyle = activeLink ? "rgba(126, 249, 200, 0.75)" : "rgba(184, 206, 212, 0.25)";
      ctx.lineWidth = activeLink ? 2.5 : 1.5;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(g1.x, g1.y);
      ctx.lineTo(g2.x, g2.y);
      ctx.stroke();
      ctx.restore();
    }

    // East coupled gear network links & cross-terrace coupling
    for (let i = 0; i < eastGears.length; i++) {
      const eg = eastGears[i];
      ctx.save();
      ctx.strokeStyle = eg.active || gears[i].active ? "rgba(127, 212, 255, 0.45)" : "rgba(184, 206, 212, 0.18)";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.moveTo(gears[i].x, gears[i].y);
      ctx.lineTo(eg.x, eg.y);
      if (i < eastGears.length - 1) {
        ctx.moveTo(eg.x, eg.y);
        ctx.lineTo(eastGears[i + 1].x, eastGears[i + 1].y);
      }
      ctx.stroke();
      ctx.restore();
    }

    for (const g of [...gears, ...eastGears]) {
      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.strokeStyle = g.ringAligned ? "#7ef9c8" : "rgba(255, 179, 71, 0.65)";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, g.radius + 7, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = "#7ef9c8";
      ctx.fillRect(-2, -g.radius - 11, 4, 5);

      ctx.rotate(g.ringAngle);
      ctx.fillStyle = g.ringAligned ? "#7ef9c8" : "#ffb347";
      ctx.beginPath();
      ctx.arc(0, -g.radius - 7, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.rotate(g.angle);
      ctx.fillStyle = g.active ? "#f2b84b" : "#7c8e94";
      ctx.strokeStyle = "#1c2d33";
      ctx.lineWidth = 1.2;

      for (let t = 0; t < g.teeth; t++) {
        const a = (t / g.teeth) * Math.PI * 2;
        ctx.save();
        ctx.rotate(a);
        ctx.fillRect(-2.5, -g.radius - 4, 5, 6);
        ctx.restore();
      }

      ctx.beginPath();
      ctx.arc(0, 0, g.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#1c2d33";
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawBackground() {
    const sky = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    sky.addColorStop(0, currentLevel === 3 ? "#08141c" : currentLevel === 2 ? "#0d1f29" : "#132933");
    sky.addColorStop(0.45, currentLevel === 3 ? "#132a36" : currentLevel === 2 ? "#1b3a47" : "#234954");
    sky.addColorStop(1, "#183329");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    ctx.fillStyle = "#1b3a42";
    ctx.beginPath();
    ctx.moveTo(0, 260);
    ctx.lineTo(180, 145);
    ctx.lineTo(390, 215);
    ctx.lineTo(620, 120);
    ctx.lineTo(860, 200);
    ctx.lineTo(1090, 130);
    ctx.lineTo(WIDTH, 210);
    ctx.lineTo(WIDTH, HEIGHT);
    ctx.lineTo(0, HEIGHT);
    ctx.closePath();
    ctx.fill();

    for (const c of clouds) {
      ctx.fillStyle = "rgba(205, 228, 236, 0.14)";
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, c.w * 0.5, c.h * 0.5, 0, 0, Math.PI * 2);
      ctx.ellipse(c.x - c.w * 0.25, c.y + 8, c.w * 0.32, c.h * 0.38, 0, 0, Math.PI * 2);
      ctx.ellipse(c.x + c.w * 0.25, c.y + 6, c.w * 0.34, c.h * 0.4, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    for (let i = 0; i < terraces.length; i++) {
      const t = terraces[i];
      const nextY = i < terraces.length - 1 ? terraces[i + 1].y : HEIGHT;

      ctx.fillStyle = i % 2 === 0 ? "#2c4b33" : "#25412c";
      ctx.beginPath();
      ctx.moveTo(t.xMin - 40, t.y);
      ctx.lineTo(t.xMax + 40, t.y);
      ctx.lineTo(t.xMax + 70, nextY);
      ctx.lineTo(t.xMin - 70, nextY);
      ctx.closePath();
      ctx.fill();

      const waterColor = t.water > 0.85 ? "rgba(96, 185, 214, 0.68)" : "rgba(72, 152, 168, 0.48)";
      ctx.fillStyle = waterColor;
      ctx.fillRect(t.xMin, t.y - 12, t.xMax - t.xMin, 14);

      ctx.fillStyle = "#486b42";
      ctx.fillRect(t.xMin - 10, t.y - 4, t.xMax - t.xMin + 20, 8);

      for (const sz of slipperyZones) {
        if (sz.tier === i) {
          ctx.fillStyle = "rgba(120, 225, 235, 0.32)";
          ctx.fillRect(sz.x, t.y - 4, sz.w, 8);
          ctx.fillStyle = "rgba(190, 245, 255, 0.55)";
          ctx.font = "600 9px Segoe UI, sans-serif";
          ctx.fillText("SLIPPERY", sz.x + sz.w * 0.3, t.y + 3);
        }
      }

      const chanH = currentLevel === 4 ? 15 : 9;
      ctx.fillStyle = "#1c333b";
      ctx.fillRect(t.xMin, t.y + 4, t.xMax - t.xMin, chanH);
      ctx.strokeStyle = "rgba(140, 218, 240, 0.50)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      const flowOffset = ((elapsed * 70 * t.flowDir) % 40 + 40) % 40;
      for (let cx = t.xMin + flowOffset; cx < t.xMax - 20; cx += 40) {
        ctx.moveTo(cx, t.y + 8);
        ctx.lineTo(cx + 16 * t.flowDir, t.y + 8);
        if (currentLevel === 4) {
          ctx.moveTo(cx + 10, t.y + 14);
          ctx.lineTo(cx + 10 + 18 * t.flowDir, t.y + 14);
        }
      }
      ctx.stroke();

      // Connected sluice mechanism pipes on the final hillside terrace area (Level 4)
      if (currentLevel === 4 && t.gates.length >= 2) {
        ctx.save();
        ctx.strokeStyle = "rgba(143, 216, 255, 0.45)";
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(t.gates[0].x, t.y + 10);
        ctx.lineTo(t.gates[1].x, t.y + 10);
        ctx.stroke();
        ctx.restore();
      }

      ctx.strokeStyle = "rgba(170, 235, 255, 0.45)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (const rs of runoffStreams) {
        if (rs.tier === i) {
          ctx.moveTo(rs.x, t.y - 6);
          ctx.lineTo(rs.x + rs.len, t.y - 3);
        }
      }
      ctx.stroke();

      // Multiple connected vertical shafts with barometric tubes & completed-shaft indicators
      if (t.shafts.length > 0 && i < terraces.length - 1) {
        for (const s of t.shafts) {
          const shaftW = 24;
          const shaftH = nextY - t.y;
          ctx.fillStyle = "#2b383c";
          ctx.fillRect(s.x - shaftW / 2 - 4, t.y + 4, shaftW + 8, shaftH - 4);
          ctx.fillStyle = s.completed ? "rgba(126, 249, 200, 0.45)" : "rgba(92, 186, 222, 0.58)";
          ctx.fillRect(s.x - shaftW / 2, t.y + 4, shaftW, shaftH - 4);

          ctx.strokeStyle = "rgba(215, 246, 255, 0.65)";
          ctx.lineWidth = 2;
          const dropOffset = (elapsed * 140) % 28;
          ctx.beginPath();
          for (let sy = t.y + 8 + dropOffset; sy < nextY - 8; sy += 28) {
            ctx.moveTo(s.x - 4, sy);
            ctx.lineTo(s.x - 4, Math.min(nextY - 4, sy + 12));
            ctx.moveTo(s.x + 4, sy + 6);
            ctx.lineTo(s.x + 4, Math.min(nextY - 4, sy + 18));
          }
          ctx.stroke();

          ctx.fillStyle = "rgba(210, 242, 250, 0.25)";
          ctx.beginPath();
          ctx.ellipse(s.x, nextY - 6, 20 + Math.sin(elapsed * 5) * 3, 7, 0, 0, Math.PI * 2);
          ctx.fill();

          // Barometric tube mounted on each shaft
          ctx.fillStyle = "rgba(210, 240, 248, 0.28)";
          ctx.strokeStyle = s.completed ? "#7ef9c8" : "#b8ced4";
          ctx.lineWidth = 1.5;
          ctx.fillRect(s.x + 14, t.y - 38, 8, 30);
          ctx.strokeRect(s.x + 14, t.y - 38, 8, 30);
          ctx.fillStyle = s.completed ? "#7ef9c8" : "#ff785a";
          ctx.fillRect(s.x + 16, t.y - 26, 4, 16);

          // Completed-shaft indicator & elevation target
          const dropM = s.targetM - terraces[i + 1].elevationM;
          ctx.fillStyle = s.completed ? "#7ef9c8" : "#bfe9ff";
          ctx.font = "600 10px Segoe UI, sans-serif";
          ctx.fillText(
            s.completed ? `${s.label} [✓] Δ${dropM}m` : `${s.label}: ${s.targetM}m`,
            s.x + 24,
            t.y + shaftH * 0.55
          );
        }
      }

      const platX = t.xMin + 55;
      ctx.fillStyle = "#627073";
      ctx.fillRect(platX - 28, t.y - 8, 56, 10);
      ctx.fillStyle = "#4a5659";
      ctx.fillRect(platX - 32, t.y + 2, 64, 5);
      ctx.fillStyle = "rgba(126, 249, 200, 0.75)";
      ctx.font = "600 9px Segoe UI, sans-serif";
      ctx.fillText("SAFE", platX - 12, t.y + 13);

      ctx.fillStyle = "rgba(210, 240, 248, 0.28)";
      ctx.strokeStyle = "#b8ced4";
      ctx.lineWidth = 1.5;
      ctx.fillRect(platX - 5, t.y - 48, 10, 40);
      ctx.strokeRect(platX - 5, t.y - 48, 10, 40);
      const baroLevel = Math.max(6, Math.min(34, (1 - i * 0.16) * 32 - stormIntensity * 4));
      ctx.fillStyle = t.measured ? "#7ef9c8" : "#ff785a";
      ctx.fillRect(platX - 3, t.y - 8 - baroLevel, 6, baroLevel);

      for (const gate of t.gates) {
        const lift = gate.open * 16;
        ctx.fillStyle = "#5c3d24";
        ctx.fillRect(gate.x - 18, t.y - 28, 5, 34);
        ctx.fillRect(gate.x + 13, t.y - 28, 5, 34);
        ctx.fillStyle = "#8a5a36";
        ctx.fillRect(gate.x - 13, t.y - 18 - lift, 26, 18);
        if (gate.open > 0.05) {
          ctx.fillStyle = "rgba(130, 218, 248, 0.72)";
          ctx.fillRect(gate.x - 10, t.y - lift, 20, lift + 12);
        }
        ctx.fillStyle = gate.targetOpen ? "#8fd8ff" : "#d9c2a3";
        ctx.font = "600 10px Segoe UI, sans-serif";
        ctx.fillText(gate.targetOpen ? `${gate.label}:OPEN` : `${gate.label}:GATE`, gate.x - 18, t.y - 32);
      }

      const indX = t.xMax - 122;
      ctx.fillStyle = "rgba(10, 22, 26, 0.78)";
      ctx.fillRect(indX, t.y - 24, 114, 18);
      ctx.fillStyle = t.water > 0.85 ? "#ff6b6b" : t.water > 0.65 ? "#ffb347" : "#6fe3b5";
      ctx.fillRect(indX + 2, t.y - 22, 44 * t.water, 10);
      ctx.fillStyle = "#e8f3ee";
      ctx.font = "600 10px Segoe UI, sans-serif";
      ctx.fillText(`W:${Math.round(t.water * 100)}% P:${Math.round(t.pressure * 100)}%`, indX + 48, t.y - 12);

      if (t.water > 0.78 || t.pressure > 0.70) {
        const pulse = 0.55 + 0.45 * Math.sin(elapsed * 8);
        ctx.fillStyle = `rgba(255, 107, 107, ${pulse})`;
        ctx.font = "700 11px Segoe UI, sans-serif";
        ctx.fillText(t.water >= 1.0 ? "OVERFLOW!" : "FLOOD RISK!", indX + 18, t.y - 30);
      }

      ctx.strokeStyle = "rgba(200, 240, 255, 0.25)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let wx = t.xMin + 90; wx < t.xMax - 40; wx += 95) {
        const rx = wx + Math.sin(elapsed * 2 + wx) * 8;
        ctx.moveTo(rx, t.y - 7);
        ctx.lineTo(rx + 18, t.y - 7);
      }
      ctx.stroke();

      ctx.strokeStyle = "#76b852";
      ctx.lineWidth = 2;
      const sway = Math.sin(elapsed * 2.6 + i) * 4;
      for (let rx = t.xMin + 18; rx < t.xMax - 18; rx += 26) {
        ctx.beginPath();
        ctx.moveTo(rx, t.y - 4);
        ctx.quadraticCurveTo(rx + sway * 0.5, t.y - 16, rx + sway, t.y - 24);
        ctx.stroke();
      }
    }

    drawCoupledGears();
  }

  function drawBeacons() {
    for (const b of beacons) {
      const pulseR = b.radius + Math.sin(b.pulse) * 4;
      const ratio = b.life / b.maxLife;

      ctx.save();
      ctx.strokeStyle = ratio < 0.3 ? "#ff8a7a" : "#7ef9c8";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(b.x, b.y - 24, pulseR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = "rgba(126, 249, 200, 0.22)";
      ctx.beginPath();
      ctx.arc(b.x, b.y - 24, 10, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "#e8f3ee";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y - 34);
      ctx.lineTo(b.x - 8, b.y - 6);
      ctx.moveTo(b.x, b.y - 34);
      ctx.lineTo(b.x + 8, b.y - 6);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawPlayer() {
    const bobOffset = Math.sin(player.bob) * 2.5;
    const px = player.x;
    const py = player.y - 6 + bobOffset;

    ctx.save();
    ctx.fillStyle = "#f2b84b";
    ctx.beginPath();
    ctx.roundRect(px - 12, py - 34, 24, 28, 6);
    ctx.fill();

    ctx.fillStyle = "#d99b38";
    ctx.beginPath();
    ctx.moveTo(px - 18, py - 36);
    ctx.lineTo(px, py - 48);
    ctx.lineTo(px + 18, py - 36);
    ctx.closePath();
    ctx.fill();

    if (player.inSafeZone) {
      ctx.fillStyle = "#7ef9c8";
      ctx.font = "700 10px Segoe UI, sans-serif";
      ctx.fillText("SAFE ZONE", px - 24, py - 54);
    } else if (player.slipping) {
      ctx.fillStyle = "#8fd8ff";
      ctx.font = "700 10px Segoe UI, sans-serif";
      ctx.fillText("SLIP!", px - 12, py - 54);
    }

    const angle = Math.atan2(mouse.y - (py - 22), mouse.x - px);
    ctx.translate(px, py - 22);
    ctx.rotate(angle);
    ctx.fillStyle = player.readingTimer > 0 ? "#8ef7d1" : "#cfd8dc";
    ctx.fillRect(6, -3, 20, 6);
    ctx.restore();
  }

  function drawRainAndSplashes() {
    ctx.strokeStyle = "rgba(198, 232, 245, 0.38)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (const r of raindrops) {
      ctx.moveTo(r.x, r.y);
      ctx.lineTo(r.x - 4, r.y + r.len);
    }
    ctx.stroke();

    for (const s of splashes) {
      ctx.globalAlpha = Math.max(0, s.life / s.maxLife);
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawHUD() {
    const cfg = LEVEL_CONFIG[currentLevel];
    ctx.fillStyle = "rgba(10, 22, 26, 0.78)";
    ctx.beginPath();
    ctx.roundRect(20, 18, 410, 188, 10);
    ctx.fill();

    const measuredCount = terraces.filter((tier) => tier.measured).length;
    ctx.fillStyle = "#e8f3ee";
    ctx.font = "600 17px Segoe UI, sans-serif";
    ctx.fillText(`LEVEL ${currentLevel}: ${cfg.name}  |  Steps: ${measuredCount}/4`, 36, 44);

    ctx.fillStyle = "rgba(255,255,255,0.14)";
    ctx.fillRect(36, 56, 376, 12);
    ctx.fillStyle = player.stability > 35 ? "#6fe3b5" : "#ff7a6b";
    ctx.fillRect(36, 56, 376 * (player.stability / 100), 12);

    ctx.font = "12px Segoe UI, sans-serif";
    terraces.forEach((tier, idx) => {
      ctx.fillStyle = tier.measured ? "#7ef9c8" : "#9ab8b0";
      const mark = tier.measured ? "[✓]" : "[ ]";
      ctx.fillText(`${mark} ${tier.elevationM}m`, 36 + idx * 92, 88);
    });

    const completedShafts = terraces.reduce(
      (sum, tier) => sum + tier.shafts.filter((s) => s.completed).length,
      0
    );
    ctx.fillStyle = "#bfe9ff";
    ctx.font = "11px Segoe UI, sans-serif";
    ctx.fillText(`Pathways: West (W1-W3) & East (E1-E3)  |  Shafts Done: ${completedShafts}/6`, 36, 110);

    ctx.fillStyle = "#dcebe6";
    ctx.font = "12px Segoe UI, sans-serif";
    ctx.fillText("1. W/S & A/D: Move  |  Q/F: Align Puzzle Ring", 36, 132);
    ctx.fillText("2. Hold H/E: Heat tube to green zone", 36, 150);
    ctx.fillText("3. Release & Space: Measure  |  G or Click Gate: Sluice", 36, 168);
    ctx.fillText("4. R: Restart | X: Emergency Sluice | 2-5: Levels", 36, 186);

    // Surge / Recovery warning badge
    ctx.fillStyle = monsoon.surgeActiveTimer > 0
      ? "#ff6b6b"
      : monsoon.recoveryTimer > 0
        ? "#7ef9c8"
        : monsoon.surgeCountdown < 4.0
          ? "#ffb347"
          : "#bfe9ff";
    ctx.font = "700 12px Segoe UI, sans-serif";
    const surgeLabel = monsoon.surgeActiveTimer > 0
      ? `SURGE ACTIVE: ${monsoon.surgeActiveTimer.toFixed(1)}s`
      : monsoon.recoveryTimer > 0
        ? `RECOVERY: ${monsoon.recoveryTimer.toFixed(1)}s`
        : `Next Surge: ${monsoon.surgeCountdown.toFixed(1)}s`;
    ctx.fillText(surgeLabel, 240, 44);

    const px = WIDTH - 260;
    const py = 18;
    ctx.fillStyle = "rgba(10, 22, 26, 0.80)";
    ctx.beginPath();
    ctx.roundRect(px, py, 240, 228, 10);
    ctx.fill();

    ctx.fillStyle = "#e8f3ee";
    ctx.font = "600 14px Segoe UI, sans-serif";
    ctx.fillText("TERRACE-SLICE HYPSOMETER", px + 14, py + 24);

    const stateColors = {
      IDLE: "#8fa8a2",
      HEATING: "#ffb347",
      BOILING: "#7ef9c8",
      OVERHEATED: "#ff6b6b",
      MEASURED: "#7fd4ff",
    };
    ctx.fillStyle = stateColors[hypsometer.state];
    ctx.font = "700 13px Segoe UI, sans-serif";
    ctx.fillText(`STATE: ${hypsometer.state}`, px + 14, py + 44);

    const tubeX = px + 26;
    const tubeY = py + 58;
    const tubeH = 92;
    ctx.fillStyle = "rgba(200, 235, 245, 0.18)";
    ctx.strokeStyle = "#b8ced4";
    ctx.lineWidth = 1.5;
    ctx.fillRect(tubeX, tubeY, 16, tubeH);
    ctx.strokeRect(tubeX, tubeY, 16, tubeH);

    const t = terraces[player.tier];
    const boilPt = getBoilingPoint(t.elevationM);
    const fillRatio = Math.max(0.08, Math.min(1, (hypsometer.tempC - 20) / (boilPt + 4 - 20)));
    ctx.fillStyle = hypsometer.state === "OVERHEATED" ? "#ff6b6b" : hypsometer.state === "BOILING" ? "#7ef9c8" : "#ff785a";
    ctx.fillRect(tubeX + 2, tubeY + tubeH - tubeH * fillRatio, 12, tubeH * fillRatio);

    const targetY = tubeY + tubeH - tubeH * ((boilPt - 20) / (boilPt + 4 - 20));
    ctx.strokeStyle = "#7ef9c8";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(tubeX - 4, targetY);
    ctx.lineTo(tubeX + 20, targetY);
    ctx.stroke();

    ctx.fillStyle = "rgba(255, 255, 255, 0.78)";
    for (const b of hypsometer.bubbles) {
      const by = tubeY + tubeH - b.yNorm * (tubeH * fillRatio);
      ctx.beginPath();
      ctx.arc(tubeX + 8 + b.xOffset * 0.5, by, b.r, 0, Math.PI * 2);
      ctx.fill();
    }

    if (hypsometer.heating) {
      ctx.fillStyle = "#ffb347";
      ctx.beginPath();
      ctx.moveTo(tubeX + 2, tubeY + tubeH + 12);
      ctx.lineTo(tubeX + 8, tubeY + tubeH + 1 + Math.sin(elapsed * 25) * 2);
      ctx.lineTo(tubeX + 14, tubeY + tubeH + 12);
      ctx.closePath();
      ctx.fill();
    }

    const progress = Math.max(0, Math.min(1, (hypsometer.tempC - hypsometer.ambientC) / (boilPt - hypsometer.ambientC)));
    ctx.fillStyle = "rgba(255,255,255,0.14)";
    ctx.fillRect(px + 56, py + 104, 166, 8);
    ctx.fillStyle = stateColors[hypsometer.state];
    ctx.fillRect(px + 56, py + 104, 166 * progress, 8);

    ctx.fillStyle = "#dcebe6";
    ctx.font = "13px Segoe UI, sans-serif";
    ctx.fillText(`Temp: ${hypsometer.tempC.toFixed(1)} °C`, px + 56, py + 74);
    ctx.fillText(`Boil Pt: ${boilPt.toFixed(1)} °C`, px + 56, py + 94);
    if (hypsometer.state === "BOILING") {
      ctx.fillStyle = "#7ef9c8";
      ctx.fillText(`Window: ${hypsometer.boilWindowTimer.toFixed(1)}s`, px + 56, py + 128);
    } else if (hypsometer.lastElevationM !== null) {
      ctx.fillStyle = "#7fd4ff";
      ctx.fillText(`Last: ${hypsometer.lastElevationM}m / ${hypsometer.lastPressureHpa.toFixed(0)} hPa`, px + 56, py + 128);
      if (hypsometer.lastDeltaM !== null) {
        ctx.fillStyle = "#7ef9c8";
        ctx.fillText(`Height Diff (ΔH): ${hypsometer.lastDeltaM}m`, px + 56, py + 146);
      }
    }
    const curGear = gears[player.tier];
    ctx.fillStyle = curGear.ringAligned && curGear.synced ? "#7ef9c8" : "#ffb347";
    ctx.font = "600 11px Segoe UI, sans-serif";
    const syncText = !curGear.ringAligned
      ? "UNALIGNED (Q/F)"
      : curGear.synced
        ? "ALIGNED & SYNCED"
        : "OUT OF SYNC";
    ctx.fillText(`Ring: ${syncText}`, px + 56, py + 166);
    ctx.fillStyle = curGear.active ? "#f2b84b" : "#9ab8b0";
    ctx.fillText(`Momentum: ${Math.abs(curGear.angularVel * 10).toFixed(0)} RPM | Res: ${Math.round(curGear.resistance * 100)}%`, px + 56, py + 184);
    ctx.fillStyle = "#9ab8b0";
    ctx.fillText("Hold H/E: Heat | Space: Measure", px + 56, py + 202);

    if (hypsometer.feedbackTimer > 0 && hypsometer.feedbackText) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, hypsometer.feedbackTimer);
      ctx.fillStyle = "rgba(10, 22, 26, 0.85)";
      ctx.beginPath();
      ctx.roundRect(WIDTH / 2 - 220, 24, 440, 40, 8);
      ctx.fill();
      ctx.textAlign = "center";
      ctx.fillStyle = hypsometer.feedbackColor;
      ctx.font = "700 16px Segoe UI, sans-serif";
      ctx.fillText(hypsometer.feedbackText, WIDTH / 2, 50);
      ctx.restore();
    }
  }

  function drawOverlay(title, subtitle, prompt) {
    ctx.fillStyle = "rgba(8, 18, 22, 0.76)";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    ctx.textAlign = "center";
    ctx.fillStyle = "#8ef7d1";
    ctx.font = "700 52px Segoe UI, sans-serif";
    ctx.fillText(title, WIDTH / 2, HEIGHT / 2 - 55);

    ctx.fillStyle = "#dcebe6";
    ctx.font = "22px Segoe UI, sans-serif";
    ctx.fillText(subtitle, WIDTH / 2, HEIGHT / 2 + 2);

    ctx.fillStyle = "#f2b84b";
    ctx.font = "600 20px Segoe UI, sans-serif";
    ctx.fillText(prompt, WIDTH / 2, HEIGHT / 2 + 56);

    ctx.fillStyle = "#9ab8b0";
    ctx.font = "16px Segoe UI, sans-serif";
    ctx.fillText("Controls: A/D & W/S to move  |  Q/F: Align Ring  |  Hold H/E: Heat  |  Space: Measure  |  G: Sluice  |  R: Restart", WIDTH / 2, HEIGHT / 2 + 106);
    ctx.textAlign = "left";
  }

  function render() {
    drawBackground();
    drawBeacons();
    drawPlayer();
    drawRainAndSplashes();

    if (gameState === STATE.PLAYING) {
      drawHUD();
    } else if (gameState === STATE.TITLE) {
      drawOverlay(
        "MONSOON HYPSOMETER",
        "4 Levels: Calm (1) | Surge (2) | Typhoon (3) | Cloudburst (4)",
        "Press SPACE or Click to Start"
      );
    } else if (gameState === STATE.WIN) {
      const medal = getMedalReward(player.score);
      const completedShafts = terraces.reduce(
        (sum, tier) => sum + tier.shafts.filter((s) => s.completed).length,
        0
      );
      const summary = `Medal: ${medal.tier} | Score: ${player.score} | Time: ${levelTime.toFixed(1)}s | Acc: ${perf.accurateMeasures}/${perf.accurateMeasures + perf.failedMeasures} | Shafts: ${completedShafts}/6 | Gates: ${perf.efficientGates}`;
      if (currentLevel === 1) {
        drawOverlay(
          `LEVEL 1 COMPLETE — ${medal.tier} MEDAL!`,
          summary,
          "Press SPACE or Click for Level 2: Monsoon Surge"
        );
      } else if (currentLevel === 2) {
        drawOverlay(
          `LEVEL 2 COMPLETE — ${medal.tier} MEDAL!`,
          summary,
          "Press SPACE or Click for Level 3: Typhoon Peak"
        );
      } else if (currentLevel === 3) {
        drawOverlay(
          `LEVEL 3 COMPLETE — ${medal.tier} MEDAL!`,
          summary,
          "Press SPACE or Click for Level 4: Cloudburst Citadel"
        );
      } else if (currentLevel === 4) {
        drawOverlay(
          `LEVEL 4 COMPLETE — ${medal.tier} MEDAL!`,
          summary,
          "Press SPACE or Click for Level 5: Apex Tempest (Final)"
        );
      } else {
        drawOverlay(
          `CONGRATULATIONS — ${medal.tier} MEDAL!`,
          summary,
          "Ultimate Monsoon Hypsometer Complete! Press SPACE or R to Play Again"
        );
      }
    } else if (gameState === STATE.GAMEOVER) {
      drawOverlay(
        "TERRACES OVERFLOWED",
        `Level ${currentLevel} — Measured ${player.readings}/4 elevations  |  Score: ${player.score}`,
        "Press R or SPACE to Restart"
      );
    }
  }

  function loop(timestamp) {
    const dt = Math.min(0.05, (timestamp - lastTime) / 1000 || 0);
    lastTime = timestamp;

    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  initEnvironment();
  requestAnimationFrame(loop);
})();
