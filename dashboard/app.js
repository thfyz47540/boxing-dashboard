const els = {
  connectionStatus: document.querySelector("#connectionStatus"),
  statusLine: document.querySelector("#statusLine"),
  totalForce: document.querySelector("#totalForce"),
  coordX: document.querySelector("#coordX"),
  coordY: document.querySelector("#coordY"),
  eccentricity: document.querySelector("#eccentricity"),
  punchType: document.querySelector("#punchType"),
  quality: document.querySelector("#quality"),
  qualityMetric: document.querySelector("#quality").closest(".metric"),
  hitCount: document.querySelector("#hitCount"),
  sampleRate: document.querySelector("#sampleRate"),
  peakForce: document.querySelector("#peakForce"),
  lastTime: document.querySelector("#lastTime"),
  forceValues: [
    document.querySelector("#forceF1"),
    document.querySelector("#forceF2"),
    document.querySelector("#forceF3"),
    document.querySelector("#forceF4"),
  ],
  forceBars: [
    document.querySelector("#barF1"),
    document.querySelector("#barF2"),
    document.querySelector("#barF3"),
    document.querySelector("#barF4"),
  ],
  heatCanvas: document.querySelector("#heatmapCanvas"),
  trendCanvas: document.querySelector("#trendCanvas"),
  connectSerial: document.querySelector("#connectSerial"),
  connectCloud: document.querySelector("#connectCloud"),
  toggleSim: document.querySelector("#toggleSim"),
  clearData: document.querySelector("#clearData"),
  manualInput: document.querySelector("#manualInput"),
  parseManual: document.querySelector("#parseManual"),
  loadSample: document.querySelector("#loadSample"),
  logBody: document.querySelector("#logBody"),
};

const state = {
  hits: [],
  history: [],
  lastEvent: null,
  peakForce: 0,
  serialPort: null,
  serialReader: null,
  eventSource: null,
  simTimer: null,
  parsedTimes: [],
};

const MAX_HITS = 500;
const MAX_HISTORY = 100;
const MAX_LOG_ROWS = 30;

const punchLabels = {
  straight: "直拳",
  jab: "直拳",
  cross: "直拳",
  hook: "摆拳",
  swing: "摆拳",
  uppercut: "上勾拳",
  upper: "上勾拳",
  "直拳": "直拳",
  "摆拳": "摆拳",
  "上勾拳": "上勾拳",
};

const qualityLabels = {
  good: "优秀",
  excellent: "优秀",
  ok: "合格",
  pass: "合格",
  normal: "合格",
  bad: "需改进",
  poor: "需改进",
  improve: "需改进",
  "优秀": "优秀",
  "合格": "合格",
  "需改进": "需改进",
};

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function toNumber(value) {
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function setStatus(text, mode = "idle") {
  els.statusLine.textContent = text;
  els.connectionStatus.classList.toggle("online", mode === "online");
  els.connectionStatus.classList.toggle("warn", mode === "warn");
  if (mode === "online") els.connectionStatus.textContent = "接收中";
  if (mode === "warn") els.connectionStatus.textContent = "需处理";
  if (mode === "idle") els.connectionStatus.textContent = "未连接";
}

function getApiBase() {
  const params = new URLSearchParams(window.location.search);
  const api = params.get("api");
  if (api) return api.replace(/\/+$/, "");
  if (window.location.protocol === "http:" || window.location.protocol === "https:") {
    return window.location.origin;
  }
  return "";
}

function normalizePunch(value) {
  if (!value) return "--";
  const key = String(value).trim().toLowerCase();
  return punchLabels[key] || String(value).trim();
}

function inferQuality(total, eccentricity) {
  if (total > 150 && eccentricity < 0.3) return "优秀";
  if (total < 50 || eccentricity > 0.75) return "需改进";
  return "合格";
}

function normalizeQuality(value, total, eccentricity) {
  if (!value) return inferQuality(total, eccentricity);
  const key = String(value).trim().toLowerCase();
  return qualityLabels[key] || String(value).trim();
}

function qualityClass(value) {
  if (value === "优秀") return "good";
  if (value === "合格") return "pass";
  if (value === "需改进") return "bad";
  return "neutral";
}

function estimateForces(total, x, y) {
  const nx = clamp(x, -1, 1);
  const ny = clamp(y, -1, 1);
  return [
    total * ((1 - nx) * (1 - ny)) / 4,
    total * ((1 + nx) * (1 - ny)) / 4,
    total * ((1 - nx) * (1 + ny)) / 4,
    total * ((1 + nx) * (1 + ny)) / 4,
  ];
}

function normalizeEvent(input) {
  let raw = input;
  if (typeof input === "string") {
    raw = input.trim();
    if (!raw) return null;
    if (raw.startsWith("{")) {
      try {
        raw = JSON.parse(raw);
      } catch {
        raw = parseKeyValueLine(raw);
      }
    } else {
      raw = parseKeyValueLine(raw);
    }
  }

  const fArray = Array.isArray(raw.f) ? raw.f : Array.isArray(raw.forces) ? raw.forces : null;
  let forces = [
    toNumber(raw.f1 ?? raw.F1 ?? raw.ch1 ?? raw.CH1 ?? fArray?.[0]),
    toNumber(raw.f2 ?? raw.F2 ?? raw.ch2 ?? raw.CH2 ?? fArray?.[1]),
    toNumber(raw.f3 ?? raw.F3 ?? raw.ch3 ?? raw.CH3 ?? fArray?.[2]),
    toNumber(raw.f4 ?? raw.F4 ?? raw.ch4 ?? raw.CH4 ?? fArray?.[3]),
  ];

  let total =
    toNumber(raw.total ?? raw.TOTAL ?? raw.fTotal ?? raw.F_TOTAL ?? raw.F ?? raw.force) ??
    forces.reduce((sum, value) => sum + (value ?? 0), 0);

  if (!Number.isFinite(total) || total < 0) total = 0;

  let x = toNumber(raw.x ?? raw.X);
  let y = toNumber(raw.y ?? raw.Y);

  const hasAllForces = forces.every((value) => value !== null);
  if ((x === null || y === null) && hasAllForces && total > 0) {
    x = (forces[1] + forces[3] - forces[0] - forces[2]) / total;
    y = (forces[2] + forces[3] - forces[0] - forces[1]) / total;
  }

  x = clamp(x ?? 0, -1.2, 1.2);
  y = clamp(y ?? 0, -1.2, 1.2);

  if (!hasAllForces) {
    forces = estimateForces(total, x, y);
  } else {
    forces = forces.map((value) => Math.max(0, value ?? 0));
  }

  const eccentricity = toNumber(raw.eccentricity ?? raw.ecc ?? raw.E) ?? Math.sqrt(x * x + y * y);
  const punch = normalizePunch(raw.type ?? raw.TYPE ?? raw.punch ?? raw.PUNCH ?? raw.label ?? raw.LABEL);
  const quality = normalizeQuality(raw.quality ?? raw.QUALITY ?? raw.q ?? raw.Q, total, eccentricity);
  const timestamp = toNumber(raw.ts ?? raw.TS ?? raw.timestamp ?? raw.time) ?? Date.now();

  return {
    timestamp,
    total,
    x,
    y,
    eccentricity,
    forces,
    punch,
    quality,
    raw: typeof input === "string" ? input.trim() : JSON.stringify(input),
  };
}

function parseKeyValueLine(line) {
  const data = {};
  const matches = line.matchAll(/([A-Za-z][A-Za-z0-9_]*)\s*[:=]\s*([^,;\s]+)/g);
  for (const match of matches) {
    const key = match[1];
    const value = match[2];
    const numeric = toNumber(value);
    data[key] = numeric ?? value;
  }
  return data;
}

function ingest(input, source = "manual") {
  const event = normalizeEvent(input);
  if (!event) return false;

  state.lastEvent = event;
  state.hits.push(event);
  state.history.push(event);
  state.peakForce = Math.max(state.peakForce, event.total);
  state.parsedTimes.push(performance.now());

  if (state.hits.length > MAX_HITS) state.hits.shift();
  if (state.history.length > MAX_HISTORY) state.history.shift();
  state.parsedTimes = state.parsedTimes.filter((time) => performance.now() - time < 1000);

  render();
  setStatus(`${source}：已接收 ${event.raw}`, "online");
  return true;
}

function render() {
  const event = state.lastEvent;
  if (!event) {
    drawHeatmap();
    drawTrend();
    return;
  }

  els.totalForce.textContent = event.total.toFixed(1);
  els.coordX.textContent = event.x.toFixed(2);
  els.coordY.textContent = event.y.toFixed(2);
  els.eccentricity.textContent = event.eccentricity.toFixed(2);
  els.punchType.textContent = event.punch;
  els.quality.textContent = event.quality;
  els.hitCount.textContent = `${state.hits.length} hits`;
  els.sampleRate.textContent = `${state.parsedTimes.length} Hz`;
  els.peakForce.textContent = `峰值 ${state.peakForce.toFixed(1)} kgf`;
  els.lastTime.textContent = formatTime(event.timestamp);

  const qClass = qualityClass(event.quality);
  els.qualityMetric.classList.remove("good", "pass", "bad");
  if (qClass !== "neutral") els.qualityMetric.classList.add(qClass);

  const maxForce = Math.max(100, ...event.forces) * 1.15;
  event.forces.forEach((force, index) => {
    els.forceValues[index].textContent = force.toFixed(1);
    els.forceBars[index].style.width = `${clamp((force / maxForce) * 100, 0, 100)}%`;
  });

  drawHeatmap();
  drawTrend();
  renderLog();
}

function setupCanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const width = Math.max(320, Math.floor(rect.width));
  const height = Math.max(220, Math.floor(rect.height));
  if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
    canvas.width = width * dpr;
    canvas.height = height * dpr;
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, width, height };
}

function drawHeatmap() {
  const { ctx, width, height } = setupCanvas(els.heatCanvas);
  ctx.clearRect(0, 0, width, height);

  const pad = Math.min(width, height) * 0.08;
  const bag = {
    x: pad,
    y: pad * 0.75,
    w: width - pad * 2,
    h: height - pad * 1.5,
  };

  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(0, 0, width, height);

  drawRoundedRect(ctx, bag.x, bag.y, bag.w, bag.h, 22, "#ffffff", "#cfd8e3");

  if (state.hits.length) {
    const cell = Math.max(10, Math.min(22, Math.floor(Math.min(bag.w, bag.h) / 28)));
    let maxDensity = 0;
    const densities = [];
    for (let y = bag.y; y < bag.y + bag.h; y += cell) {
      for (let x = bag.x; x < bag.x + bag.w; x += cell) {
        const cx = x + cell / 2;
        const cy = y + cell / 2;
        let density = 0;
        for (const hit of state.hits) {
          const point = hitToCanvas(hit, bag);
          const dx = cx - point.x;
          const dy = cy - point.y;
          density += Math.exp(-(dx * dx + dy * dy) / (2 * 42 * 42));
        }
        maxDensity = Math.max(maxDensity, density);
        densities.push({ x, y, density });
      }
    }

    for (const item of densities) {
      const level = maxDensity > 0 ? item.density / maxDensity : 0;
      if (level < 0.05) continue;
      ctx.fillStyle = heatColor(level, 0.60);
      ctx.fillRect(item.x, item.y, cell + 1, cell + 1);
    }
  }

  ctx.save();
  ctx.strokeStyle = "rgba(22,32,42,0.16)";
  ctx.lineWidth = 1;
  ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.moveTo(bag.x + bag.w / 2, bag.y + 16);
  ctx.lineTo(bag.x + bag.w / 2, bag.y + bag.h - 16);
  ctx.moveTo(bag.x + 16, bag.y + bag.h / 2);
  ctx.lineTo(bag.x + bag.w - 16, bag.y + bag.h / 2);
  ctx.stroke();
  ctx.restore();

  drawTargetRings(ctx, bag);
  drawQuadrantLabels(ctx, bag);

  for (const hit of state.hits.slice(-60)) {
    const point = hitToCanvas(hit, bag);
    ctx.beginPath();
    ctx.arc(point.x, point.y, 3, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(15, 23, 42, 0.32)";
    ctx.fill();
  }

  if (state.lastEvent) {
    const point = hitToCanvas(state.lastEvent, bag);
    ctx.beginPath();
    ctx.arc(point.x, point.y, 10, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(225, 29, 72, 0.92)";
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = "rgba(255,255,255,0.95)";
    ctx.stroke();
  }
}

function drawTrend() {
  const { ctx, width, height } = setupCanvas(els.trendCanvas);
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#f7f9fc";
  ctx.fillRect(0, 0, width, height);

  const pad = 24;
  const points = state.history;
  const max = Math.max(100, state.peakForce);

  ctx.strokeStyle = "rgba(100, 116, 139, 0.22)";
  ctx.lineWidth = 1;
  for (let i = 0; i < 4; i++) {
    const y = pad + ((height - pad * 2) * i) / 3;
    ctx.beginPath();
    ctx.moveTo(pad, y);
    ctx.lineTo(width - pad, y);
    ctx.stroke();
  }

  if (points.length < 2) return;

  ctx.beginPath();
  points.forEach((point, index) => {
    const x = pad + ((width - pad * 2) * index) / (MAX_HISTORY - 1);
    const y = height - pad - (point.total / max) * (height - pad * 2);
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = "#2563eb";
  ctx.lineWidth = 2.5;
  ctx.stroke();

  const latest = points[points.length - 1];
  const x = pad + ((width - pad * 2) * (points.length - 1)) / (MAX_HISTORY - 1);
  const y = height - pad - (latest.total / max) * (height - pad * 2);
  ctx.beginPath();
  ctx.arc(x, y, 5, 0, Math.PI * 2);
  ctx.fillStyle = "#e11d48";
  ctx.fill();
}

function drawRoundedRect(ctx, x, y, w, h, radius, fill, stroke) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawTargetRings(ctx, bag) {
  const cx = bag.x + bag.w / 2;
  const cy = bag.y + bag.h / 2;
  const base = Math.min(bag.w, bag.h) * 0.16;
  ctx.save();
  ctx.strokeStyle = "rgba(37, 99, 235, 0.55)";
  ctx.lineWidth = 2;
  for (let i = 1; i <= 3; i++) {
    ctx.beginPath();
    ctx.arc(cx, cy, base * i, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawQuadrantLabels(ctx, bag) {
  const labels = [
    ["F3", bag.x + 26, bag.y + 30],
    ["F4", bag.x + bag.w - 48, bag.y + 30],
    ["F1", bag.x + 26, bag.y + bag.h - 22],
    ["F2", bag.x + bag.w - 48, bag.y + bag.h - 22],
  ];
  ctx.save();
  ctx.fillStyle = "rgba(22,32,42,0.58)";
  ctx.font = "600 13px 'Segoe UI', sans-serif";
  for (const [label, x, y] of labels) ctx.fillText(label, x, y);
  ctx.restore();
}

function hitToCanvas(hit, bag) {
  return {
    x: bag.x + bag.w / 2 + clamp(hit.x, -1, 1) * bag.w * 0.42,
    y: bag.y + bag.h / 2 - clamp(hit.y, -1, 1) * bag.h * 0.42,
  };
}

function heatColor(level, alpha) {
  const hue = 200 - clamp(level, 0, 1) * 200;
  const light = 58 - clamp(level, 0, 1) * 8;
  return `hsla(${hue}, 88%, ${light}%, ${alpha})`;
}

function renderLog() {
  const rows = state.history.slice(-MAX_LOG_ROWS).reverse();
  const fragment = document.createDocumentFragment();
  for (const row of rows) {
    const tr = document.createElement("tr");
    const tagClass = qualityClass(row.quality);
    tr.innerHTML = `
      <td>${formatTime(row.timestamp)}</td>
      <td>${row.total.toFixed(1)}</td>
      <td>${row.x.toFixed(2)}</td>
      <td>${row.y.toFixed(2)}</td>
      <td>${row.punch}</td>
      <td><span class="tag ${tagClass}">${row.quality}</span></td>
    `;
    fragment.appendChild(tr);
  }
  els.logBody.replaceChildren(fragment);
}

function formatTime(timestamp) {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "--";
  return date.toLocaleTimeString("zh-CN", { hour12: false });
}

function parseManualInput() {
  const lines = els.manualInput.value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  let ok = 0;
  for (const line of lines) {
    if (ingest(line, "文本")) ok += 1;
  }
  if (!ok) setStatus("没有解析到有效数据", "warn");
}

function loadSampleInput() {
  els.manualInput.value = [
    "F1:42,F2:61,F3:39,F4:88,TYPE:hook,QUALITY:good",
    "F:126.5,X:-0.22,Y:0.31,TYPE:straight,QUALITY:pass",
    '{"f":[18,44,27,36],"punch":"uppercut","quality":"bad"}',
  ].join("\n");
}

function clearData() {
  state.hits = [];
  state.history = [];
  state.lastEvent = null;
  state.peakForce = 0;
  state.parsedTimes = [];
  els.logBody.replaceChildren();
  els.totalForce.textContent = "0.0";
  els.coordX.textContent = "0.00";
  els.coordY.textContent = "0.00";
  els.eccentricity.textContent = "0.00";
  els.punchType.textContent = "--";
  els.quality.textContent = "--";
  els.hitCount.textContent = "0 hits";
  els.sampleRate.textContent = "0 Hz";
  els.peakForce.textContent = "峰值 0.0 kgf";
  els.lastTime.textContent = "--";
  els.forceValues.forEach((el) => {
    el.textContent = "0.0";
  });
  els.forceBars.forEach((el) => {
    el.style.width = "0%";
  });
  els.qualityMetric.classList.remove("good", "pass", "bad");
  drawHeatmap();
  drawTrend();
  setStatus("已清空", state.serialPort || state.simTimer ? "online" : "idle");
}

function connectCloud() {
  if (state.eventSource) {
    disconnectCloud();
    return;
  }

  const apiBase = getApiBase();
  if (!apiBase) {
    setStatus("当前页面没有云端地址；请用公网地址打开或添加 ?api=https://服务器地址", "warn");
    return;
  }

  const eventsUrl = `${apiBase}/events`;
  const eventSource = new EventSource(eventsUrl);
  state.eventSource = eventSource;
  els.connectCloud.textContent = "断开云端";
  els.connectCloud.classList.add("primary");
  setStatus("正在连接云端实时数据", "online");

  eventSource.addEventListener("open", () => {
    setStatus("云端已连接，等待硬件上传数据", "online");
  });

  eventSource.addEventListener("hello", () => {
    setStatus("云端通道已就绪", "online");
  });

  eventSource.addEventListener("hit", (event) => {
    const lines = event.data
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    for (const line of lines) ingest(line, "云端");
  });

  eventSource.addEventListener("error", () => {
    if (state.eventSource === eventSource) {
      setStatus("云端连接中断，浏览器正在自动重试", "warn");
    }
  });
}

function disconnectCloud() {
  if (state.eventSource) {
    state.eventSource.close();
    state.eventSource = null;
  }
  els.connectCloud.textContent = "连接云端";
  els.connectCloud.classList.remove("primary");
  setStatus("云端已断开", state.serialPort || state.simTimer ? "online" : "idle");
}

async function maybeAutoConnectCloud() {
  const params = new URLSearchParams(window.location.search);
  const shouldTry =
    params.has("api") ||
    params.get("cloud") === "1" ||
    window.location.pathname === "/" ||
    window.location.pathname.endsWith("/index.html");

  if (!shouldTry || state.eventSource) return;

  try {
    const response = await fetch(`${getApiBase()}/health`, { cache: "no-store" });
    if (response.ok) connectCloud();
  } catch {
    // Static-only hosting has no cloud endpoint; the manual controls still work.
  }
}

async function connectSerial() {
  if (!("serial" in navigator)) {
    setStatus("当前浏览器不支持Web Serial；请用Chrome或Edge打开localhost地址", "warn");
    return;
  }

  if (state.serialPort) {
    await disconnectSerial();
    return;
  }

  try {
    const port = await navigator.serial.requestPort();
    await port.open({ baudRate: 115200 });
    state.serialPort = port;
    els.connectSerial.textContent = "断开串口";
    els.connectSerial.classList.add("primary");
    setStatus("串口已连接，等待ESP32输出", "online");
    readSerialLoop(port);
  } catch (error) {
    setStatus(`串口连接失败：${error.message}`, "warn");
  }
}

async function disconnectSerial() {
  try {
    if (state.serialReader) {
      await state.serialReader.cancel();
      state.serialReader.releaseLock();
      state.serialReader = null;
    }
    if (state.serialPort) {
      await state.serialPort.close();
      state.serialPort = null;
    }
  } catch {
    state.serialReader = null;
    state.serialPort = null;
  }
  els.connectSerial.textContent = "连接串口";
  els.connectSerial.classList.remove("primary");
  setStatus("串口已断开", state.simTimer ? "online" : "idle");
}

async function readSerialLoop(port) {
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (port.readable && state.serialPort === port) {
      const reader = port.readable.getReader();
      state.serialReader = reader;
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            if (line.trim()) ingest(line, "串口");
          }
        }
      } finally {
        reader.releaseLock();
      }
    }
  } catch (error) {
    if (state.serialPort === port) setStatus(`串口读取中断：${error.message}`, "warn");
  }
}

function toggleSimulation() {
  if (state.simTimer) {
    clearInterval(state.simTimer);
    state.simTimer = null;
    els.toggleSim.textContent = "开始模拟";
    els.toggleSim.classList.remove("active");
    setStatus("模拟已停止", state.serialPort ? "online" : "idle");
    return;
  }

  state.simTimer = setInterval(() => ingest(generateSimulatedLine(), "模拟"), 620);
  els.toggleSim.textContent = "停止模拟";
  els.toggleSim.classList.add("active");
  setStatus("模拟数据运行中", "online");
}

function generateSimulatedLine() {
  const punches = ["straight", "hook", "uppercut"];
  const punch = punches[Math.floor(Math.random() * punches.length)];
  const xBias = punch === "hook" ? randomBetween(-0.55, 0.55) : randomBetween(-0.22, 0.22);
  const yBias = punch === "uppercut" ? randomBetween(0.05, 0.55) : randomBetween(-0.28, 0.28);
  const x = clamp(xBias + randomBetween(-0.12, 0.12), -0.95, 0.95);
  const y = clamp(yBias + randomBetween(-0.12, 0.12), -0.95, 0.95);
  const total = randomBetween(45, 220);
  const baseForces = estimateForces(total, x, y);
  const forces = baseForces.map((force) => Math.max(0, force * randomBetween(0.88, 1.12)));
  const fixedTotal = forces.reduce((sum, force) => sum + force, 0);
  const eccentricity = Math.sqrt(x * x + y * y);
  const quality = inferQuality(fixedTotal, eccentricity);
  return [
    `F1:${forces[0].toFixed(1)}`,
    `F2:${forces[1].toFixed(1)}`,
    `F3:${forces[2].toFixed(1)}`,
    `F4:${forces[3].toFixed(1)}`,
    `X:${x.toFixed(2)}`,
    `Y:${y.toFixed(2)}`,
    `TYPE:${punch}`,
    `QUALITY:${quality}`,
  ].join(",");
}

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

function boot() {
  els.connectCloud.addEventListener("click", connectCloud);
  els.connectSerial.addEventListener("click", connectSerial);
  els.toggleSim.addEventListener("click", toggleSimulation);
  els.clearData.addEventListener("click", clearData);
  els.parseManual.addEventListener("click", parseManualInput);
  els.loadSample.addEventListener("click", loadSampleInput);
  window.addEventListener("resize", render);
  drawHeatmap();
  drawTrend();
  maybeAutoConnectCloud();
}

boot();
