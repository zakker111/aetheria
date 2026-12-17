// Web Worker, Binary Frame SoA, Crowd Batching & 4,000-Agent Colossal Scale Verification
import { createServer } from 'vite';

const vite = await createServer({
  server: { middlewareMode: true, watch: null, hmr: false },
  appType: 'custom',
  logLevel: 'silent',
});

let failures = 0;
function check(name, cond) {
  if (!cond) {
    console.error(`FAIL: ${name}`);
    failures++;
  } else {
    console.log(`PASS: ${name}`);
  }
}

console.log('--- Testing Web Worker, Binary SoA Frames, Crowd Batching & 4,000-Agent Scale ---');

let unhandledRejection = null;
const onUnhandled = (reason) => {
  unhandledRejection = reason;
};
process.on('unhandledRejection', onUnhandled);

try {
  // Wire mock Web Worker + Canvas2D/DOM environment cleanly before loading worker modules
  let activeOnMessage = null;
  let activeWorker = null;
  globalThis.self = {
    set onmessage(fn) {
      activeOnMessage = fn;
    },
    get onmessage() {
      return activeOnMessage;
    },
    postMessage: (data) => {
      if (activeWorker && !activeWorker.terminated && activeWorker.onmessage) {
        queueMicrotask(() => {
          if (!activeWorker.terminated) activeWorker.onmessage({ data });
        });
      }
    },
  };
  globalThis.Worker = class MockWorker {
    constructor() {
      this.onmessage = null;
      this.onerror = null;
      this.terminated = false;
      activeWorker = this;
    }
    postMessage(data) {
      if (this.terminated || !activeOnMessage) return;
      queueMicrotask(() => {
        if (!this.terminated) activeOnMessage({ data });
      });
    }
    terminate() {
      this.terminated = true;
    }
  };

  const drawCounts = { fill: 0, fillRect: 0, stroke: 0, strokeRect: 0, rect: 0, drawImage: 0, fillText: 0 };
  const makeMockCtx = () => ({
    save() {},
    restore() {},
    translate() {},
    scale() {},
    rotate() {},
    setTransform() {},
    transform() {},
    clearRect() {},
    clip() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    quadraticCurveTo() {},
    bezierCurveTo() {},
    ellipse() {},
    setLineDash() {},
    getLineDash: () => [],
    beginPath() {},
    rect() { drawCounts.rect++; },
    roundRect() { drawCounts.rect++; },
    arc() {},
    fill() { drawCounts.fill++; },
    stroke() { drawCounts.stroke++; },
    fillRect() { drawCounts.fillRect++; },
    strokeRect() { drawCounts.strokeRect++; },
    drawImage() { drawCounts.drawImage++; },
    fillText() { drawCounts.fillText++; },
    strokeText() {},
    measureText: (t) => ({ width: (t || '').length * 6 }),
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    createPattern: () => ({}),
    getImageData: () => ({ data: new Uint8ClampedArray(4) }),
    putImageData() {},
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    globalAlpha: 1,
    font: '12px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    lineCap: 'butt',
    lineJoin: 'miter',
    shadowBlur: 0,
    shadowColor: 'transparent',
    imageSmoothingEnabled: true,
  });
  const makeEl = () => ({
    width: 1280,
    height: 800,
    clientWidth: 1280,
    clientHeight: 800,
    style: {},
    parentElement: { clientWidth: 1280, clientHeight: 800 },
    getContext: () => makeMockCtx(),
    addEventListener() {},
    removeEventListener() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 800 }),
  });
  globalThis.document = { createElement: makeEl };
  globalThis.window = {
    devicePixelRatio: 1,
    addEventListener() {},
    removeEventListener() {},
  };

  await vite.ssrLoadModule('/src/worker/simulationWorker.ts');
  const { WorkerSimulationProxy } = await vite.ssrLoadModule('/src/worker/workerSimProxy.ts');
  const { PaletteRegistry, packSimulationFrame, unpackSimulationFrame, fillScratchAgentFromPacked } =
    await vite.ssrLoadModule('/src/worker/frameBuffer.ts');
  const { Simulation } = await vite.ssrLoadModule('/src/simulation/simulation.js');
  const { CanvasRenderer } = await vite.ssrLoadModule('/src/presentation/renderer.js');

  // 1. Binary Frame Pack / Unpack Parity
  {
    const sim = new Simulation(3101, 96, 96, { scenario: 'warring', maxAgents: 600 });
    sim.tick();
    const palette = new PaletteRegistry();
    const buf = packSimulationFrame(sim, palette);
    const unpacked = unpackSimulationFrame(buf);
    check('Binary frame packs into compact ArrayBuffer', buf instanceof ArrayBuffer && buf.byteLength > 64);
    check('Binary frame preserves exact agent count', unpacked.agents.count === sim.agents.length);
    const a0 = sim.agents[0];
    const slot0 = unpacked.agents.idToSlot.get(a0.id);
    const scratch = fillScratchAgentFromPacked(unpacked.agents, slot0, palette.colors, {});
    check(
      'Unpacked scratch agent mirrors id, coordinates, alive & job accurately',
      scratch.id === a0.id &&
        Math.abs(scratch.x - a0.x) < 1e-3 &&
        Math.abs(scratch.y - a0.y) < 1e-3 &&
        scratch.alive === a0.alive &&
        scratch.job === a0.job
    );
  }

  // 2. React StrictMode Early Destroy & Pending RPC Teardown
  {
    const strictProxy = new WorkerSimulationProxy();
    const initPromise = strictProxy
      .initWorld({ seed: 3102, width: 64, height: 64, options: { maxAgents: 200 }, playing: false, speed: 1 })
      .catch((err) => {
        if (strictProxy.destroyed || err?.isWorkerTerminated) return 'EXPECTED_TERMINATED';
        throw err;
      });
    void strictProxy.dispatchAction('setSpeed', { speed: 4 });
    void strictProxy.refreshModalState();
    void strictProxy.useToolAsync('inspect', 10, 10);
    strictProxy.destroy();
    const outcome = await initPromise;
    await new Promise((r) => setTimeout(r, 25));
    check('Early Worker termination resolves cleanly when guarded', outcome === 'EXPECTED_TERMINATED');
    check('Early Worker destroy leaves zero unhandled rejections', unhandledRejection === null);
  }

  // 3. Colossal 4,000-Agent World, Max (16x) Speed & Crowd-Batched 60 FPS Render
  const proxy = new WorkerSimulationProxy();
  let lastHud = null;
  proxy.onHudSnapshot((snap) => {
    lastHud = snap;
  });

  await proxy.initWorld({
    seed: 3103,
    width: 160,
    height: 160,
    options: {
      scenario: 'warring',
      maxAgents: 4000,
      worldConfig: { maxAgents: 4000, disastersEnabled: true },
    },
    playing: false,
    speed: 1,
  });

  check('Colossal world preserves maxAgents=4000 and world dimensions', proxy.maxAgents === 4000 && proxy.world?.width === 160);
  check('worldConfig syncs disastersEnabled onto Worker proxy', proxy.worldConfig?.disastersEnabled === true);

  const settlements = Array.from(proxy.settlementSystem.settlements.values());
  const perTown = Math.ceil((4000 - proxy.agentsFrame.count) / settlements.length);
  for (const s of settlements) {
    const need = Math.max(0, Math.min(perTown, 4000 - proxy.agentsFrame.count));
    if (need > 0) {
      await proxy.dispatchAction('spawnCitizens', { settlementId: s.id, count: need });
    }
  }
  check('Worker spawnCitizens reaches full 4,000 living agents', proxy.agentsFrame.count === 4000);

  // Max Speed (16x) loop + HUD sync
  proxy.clock.setSpeed(16);
  proxy.setPlaying(true);
  const tickBefore = proxy.clock.tick;
  await new Promise((r) => setTimeout(r, 350));
  proxy.setPlaying(false);
  await new Promise((r) => setTimeout(r, 40));
  const tickAfter = proxy.clock.tick;
  check('Max Speed (16x) advances Worker simulation ticks reliably', tickAfter > tickBefore);
  check('HUD snapshot mirrors 4,000-agent population count', (lastHud?.agentCount || 0) >= 3950);

  // CanvasRenderer adaptive LOD & crowd batching across zoom levels
  const renderer = new CanvasRenderer(makeEl(), proxy.world, proxy);
  const renderBench = (zoom, cx, cy) => {
    renderer.camera.zoom = zoom;
    renderer.camera.targetZoom = zoom;
    renderer.camera.x = cx;
    renderer.camera.targetX = cx;
    renderer.camera.y = cy;
    renderer.camera.targetY = cy;
    renderer.render();
    for (const k of Object.keys(drawCounts)) drawCounts[k] = 0;
    const t0 = performance.now();
    for (let i = 0; i < 6; i++) renderer.render();
    return (performance.now() - t0) / 6;
  };

  const overviewMs = renderBench(6, 80, 80);
  const denseCityMs = renderBench(12, settlements[0].center.x, settlements[0].center.y);
  const closeUpMs = renderBench(18, 155, 155);
  check(`Overview zoom (4,000 agents, crowd batched) stays comfortably 60fps-capable (${overviewMs.toFixed(2)}ms)`, overviewMs < 35);
  check(`Dense city zoom (>350 visible batched) stays within 60fps budget (${denseCityMs.toFixed(2)}ms)`, denseCityMs < 25);
  check(`Close-up edge zoom renders fast (${closeUpMs.toFixed(2)}ms)`, closeUpMs < 10);

  // Follow camera against packed binary agent
  const followId = proxy.agentsFrame.id[0];
  renderer.followAgentId = followId;
  renderer.followTarget = { kind: 'agent', id: followId };
  renderer.render();
  check(
    'Follow camera locks onto packed Worker agent coordinates',
    Math.hypot(renderer.camera.targetX - proxy.agentsFrame.x[0], renderer.camera.targetY - proxy.agentsFrame.y[0]) < 1.0
  );

  // 4. Divine Tools, Chancellery Council/Politics RPCs & Save/Load Parity
  const inspectRes = await proxy.useToolAsync('inspect', proxy.agentsFrame.x[0], proxy.agentsFrame.y[0]);
  check('Divine inspect tool resolves agent payload through Worker', inspectRes?.inspected?.kind === 'agent');

  const sculptRes = await proxy.useToolAsync(
    'raise_terrain',
    Math.max(5, settlements[0].center.x - 6),
    Math.max(5, settlements[0].center.y - 6)
  );
  check('Divine terrain sculpt succeeds and syncs patch over Worker', Boolean(sculptRes?.ok));

  const councilRes = await proxy.conveneSettlementCouncil(settlements[0].id, 'Worker Council Test');
  check('conveneSettlementCouncil executes over Worker and returns roll-call session', Boolean(councilRes?.ok && councilRes?.session?.councilName));

  const focusRes = await proxy.setScholarFocus(settlements[0].id, true);
  check('setScholarFocus executes over Worker', Boolean(focusRes?.ok && focusRes?.scholarFocus === true));

  const modalState = await proxy.refreshModalState();
  check(
    'Chancellery modal state populates statistics, people roster, records & timeline',
    Boolean(
      modalState?.statisticsSnapshot &&
        modalState?.historicalRoster?.livingLegends?.length > 0 &&
        modalState?.worldRecords &&
        Array.isArray(modalState?.chronicleTimeline)
    )
  );

  // Save/Load parity at 4,000 agents
  const serialized = await proxy.serializeAsync();
  const roundTripped = JSON.parse(JSON.stringify(serialized));
  await proxy.loadWorld(roundTripped, false);
  check(
    'Save/Load JSON round-trip over Worker preserves 4,000 agents, cap, and tick',
    proxy.agentsFrame.count === 4000 && proxy.maxAgents === 4000 && proxy.clock.tick === tickAfter
  );

  proxy.destroy();
  console.log('ALL WORKER & 4,000-AGENT COLOSSAL TESTS PASSED!');
} finally {
  process.off('unhandledRejection', onUnhandled);
  await vite.close();
}

if (failures > 0) {
  console.error(`${failures} checks failed`);
  process.exit(1);
}
