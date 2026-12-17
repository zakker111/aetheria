// 2.5D Moving Entities Pass: Wildlife, Naval Vessels, Agents, Tanks, Aircraft & Thought Bubbles.

const ENT_LUT_STEPS = 16;
function makeEntLut(rgb) {
  const arr = new Array(ENT_LUT_STEPS);
  for (let i = 0; i < ENT_LUT_STEPS; i++) {
    arr[i] = `rgba(${rgb}, ${(i / (ENT_LUT_STEPS - 1)).toFixed(2)})`;
  }
  return arr;
}
function entLut(lut, alpha) {
  const idx = alpha <= 0 ? 0 : alpha >= 1 ? ENT_LUT_STEPS - 1 : ((alpha * (ENT_LUT_STEPS - 1) + 0.5) | 0);
  return lut[idx];
}
const LUT_WAKE = makeEntLut("186, 230, 253");
const LUT_IRON_PUFF = makeEntLut("148, 163, 184");
const LUT_PLASMA = makeEntLut("168, 85, 247");
const LUT_JET_FLAME = makeEntLut("249, 115, 22");
const LUT_STEAM_PUFF = makeEntLut("226, 232, 240");

/**
 * 2.5D Wildlife Graphics: Stags, Boars, and Wolves.
 */
export function render25DAnimal(r, a, screen, elev) {
  const ctx = r.ctx;
  const zoom = r.camera.zoom;
  const s = Math.max(2, zoom * 0.42);

  if (zoom < 5.5) {
    ctx.fillStyle = a.species === "deer" ? "#b45309" : a.species === "boar" ? "#57534e" : "#94a3b8";
    ctx.fillRect(screen.x - s * 0.7, screen.y - s * 0.85, s * 1.4, s * 0.7);
    return;
  }

  ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
  ctx.beginPath();
  ctx.ellipse(screen.x, screen.y + 1, s * 0.8, s * 0.32, 0, 0, Math.PI * 2);
  ctx.fill();

  const aFromX = a._fromX ?? a.x;
  const aFromY = a._fromY ?? a.y;
  const aMoveX = a.x - aFromX;
  const aMoveY = a.y - aFromY;
  const aMoveSq = aMoveX * aMoveX + aMoveY * aMoveY;
  const now = r._frameNow;

  if (aMoveSq > 0.0001) {
    a._movingHoldUntil = now + 140;
    const screenDx = aMoveX - aMoveY;
    if (Math.abs(screenDx) > 0.002) {
      a._facing = screenDx < 0 ? -1 : 1;
    }
  }
  const isAnimalMoving = r._simSpeed > 0 && now < (a._movingHoldUntil || 0);
  if (r._simSpeed > 0) {
    const rate = isAnimalMoving ? 9.5 * Math.min(2.2, Math.max(0.85, r._simSpeed)) : 2.0;
    a._animCycle = (a._animCycle || 0) + r._frameDtSec * rate;
  }
  const hop = isAnimalMoving ? Math.abs(Math.sin(a._animCycle || 0)) * -2.2 : Math.sin(a._animCycle || 0) * 0.5;

  const flipped = (a._facing || 1) === -1;
  if (flipped) {
    ctx.save();
    ctx.translate(screen.x, screen.y);
    ctx.scale(-1, 1);
    ctx.translate(-screen.x, -screen.y);
  }

  if (a.species === "deer") {
    ctx.fillStyle = "#b45309";
    ctx.beginPath();
    ctx.ellipse(screen.x, screen.y - s * 0.6 + hop, s * 0.85, s * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(screen.x + s * 0.6, screen.y - s * 1.1 + hop, s * 0.35, s * 0.45, 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#78350f";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(screen.x + s * 0.6, screen.y - s * 1.3 + hop);
    ctx.lineTo(screen.x + s * 0.4, screen.y - s * 1.7 + hop);
    ctx.moveTo(screen.x + s * 0.7, screen.y - s * 1.3 + hop);
    ctx.lineTo(screen.x + s * 0.9, screen.y - s * 1.7 + hop);
    ctx.stroke();
  } else if (a.species === "boar") {
    ctx.fillStyle = "#57534e";
    ctx.beginPath();
    ctx.ellipse(screen.x, screen.y - s * 0.5 + hop, s * 0.9, s * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(screen.x + s * 0.7, screen.y - s * 0.6 + hop, 2, 3);
  } else {
    ctx.fillStyle = "#94a3b8";
    ctx.beginPath();
    ctx.ellipse(screen.x, screen.y - s * 0.55 + hop, s * 0.9, s * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(screen.x + s * 0.75, screen.y - s * 0.6 + hop, s * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ef4444";
    ctx.fillRect(screen.x + s * 0.8, screen.y - s * 0.75 + hop, 2, 2);
  }

  if (flipped) {
    ctx.restore();
  }
}

/**
 * 2.5D Naval Vessels: Fishing Boats, River Barges, and Amphibious Raid Longboats.
 */
export function render25DVessel(r, v, screen, elev) {
  const ctx = r.ctx;
  const zoom = r.camera.zoom;
  const now = r._frameNow;
  const s = Math.max(4, zoom * 0.56);
  const bob = zoom >= 5.5 ? Math.sin(now * 0.006 + (v.id || 0) * 1.7) * 1.6 : 0;
  const facing = v.facing || 1;

  if (zoom >= 5.5) {
    const wakePulse = 0.28 + 0.14 * Math.sin(now * 0.008 + (v.id || 0));
    ctx.strokeStyle = entLut(LUT_WAKE, wakePulse);
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.ellipse(screen.x, screen.y + 1, s * 1.15, s * 0.48, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (facing === -1) {
    ctx.save();
    ctx.translate(screen.x, screen.y);
    ctx.scale(-1, 1);
    ctx.translate(-screen.x, -screen.y);
  }

  if (v.kind === "warship") {
    const tier = v.warshipTier || (v.eraId >= 8 ? "destroyer" : v.eraId >= 7 ? "ironclad" : v.eraId >= 6 ? "frigate" : v.eraId >= 3 ? "galley" : "longship");
    const scaleMult = tier === "destroyer" ? 1.32 : tier === "ironclad" ? 1.24 : tier === "frigate" ? 1.22 : tier === "galley" ? 1.12 : 1.05;
    const ws = s * scaleMult;
    const vy = screen.y - ws * 0.24 + bob;
    const banner = v.bannerColor || "#38bdf8";

    if (tier === "destroyer") {
      // Sleek steel hull, stealth bridge, twin missile/rail turret + radar mast
      ctx.fillStyle = "#1e293b";
      ctx.beginPath();
      ctx.moveTo(screen.x - ws * 1.25, vy - ws * 0.08);
      ctx.lineTo(screen.x - ws * 0.95, vy + ws * 0.36);
      ctx.lineTo(screen.x + ws * 0.92, vy + ws * 0.36);
      ctx.lineTo(screen.x + ws * 1.38, vy - ws * 0.14);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#475569";
      ctx.fillRect(screen.x - ws * 0.48, vy - ws * 0.56, ws * 0.72, ws * 0.48);
      ctx.fillStyle = "#334155";
      ctx.fillRect(screen.x + ws * 0.36, vy - ws * 0.34, ws * 0.34, ws * 0.24);
      ctx.fillStyle = "#94a3b8";
      ctx.fillRect(screen.x + ws * 0.68, vy - ws * 0.28, ws * 0.44, Math.max(2, ws * 0.09));

      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(screen.x - ws * 0.15, vy - ws * 0.56);
      ctx.lineTo(screen.x - ws * 0.15, vy - ws * 1.15);
      ctx.stroke();

      ctx.fillStyle = banner;
      ctx.fillRect(screen.x - ws * 0.14, vy - ws * 1.1, ws * 0.42, ws * 0.22);
    } else if (tier === "ironclad") {
      // Riveted iron hull, central gun casemate, smokestack with animated plume
      ctx.fillStyle = "#334155";
      ctx.beginPath();
      ctx.moveTo(screen.x - ws * 1.18, vy - ws * 0.08);
      ctx.lineTo(screen.x - ws * 0.88, vy + ws * 0.38);
      ctx.lineTo(screen.x + ws * 0.88, vy + ws * 0.38);
      ctx.lineTo(screen.x + ws * 1.24, vy - ws * 0.12);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#475569";
      ctx.fillRect(screen.x - ws * 0.55, vy - ws * 0.48, ws * 1.05, ws * 0.38);
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(screen.x - ws * 0.12, vy - ws * 1.05, ws * 0.22, ws * 0.58);
      const puff = ((now * 0.004 + (v.id || 0)) % 1);
      ctx.fillStyle = entLut(LUT_IRON_PUFF, 0.5 * (1 - puff));
      ctx.beginPath();
      ctx.arc(screen.x - ws * (0.04 + puff * 0.55), vy - ws * (1.15 + puff * 0.55), ws * (0.16 + puff * 0.24), 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = banner;
      ctx.fillRect(screen.x - ws * 0.5, vy - ws * 0.32, ws * 0.95, ws * 0.11);
    } else if (tier === "frigate") {
      // Tall timber warship, gunport stripe & twin billowing sails
      ctx.fillStyle = "#7c2d12";
      ctx.beginPath();
      ctx.moveTo(screen.x - ws * 1.15, vy - ws * 0.1);
      ctx.lineTo(screen.x - ws * 0.82, vy + ws * 0.38);
      ctx.lineTo(screen.x + ws * 0.82, vy + ws * 0.38);
      ctx.lineTo(screen.x + ws * 1.22, vy - ws * 0.18);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#f59e0b";
      ctx.fillRect(screen.x - ws * 0.72, vy + ws * 0.04, ws * 1.44, ws * 0.1);

      ctx.strokeStyle = "#451a03";
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.moveTo(screen.x - ws * 0.25, vy);
      ctx.lineTo(screen.x - ws * 0.25, vy - ws * 1.45);
      ctx.moveTo(screen.x + ws * 0.32, vy);
      ctx.lineTo(screen.x + ws * 0.32, vy - ws * 1.62);
      ctx.stroke();

      ctx.fillStyle = "#f8fafc";
      ctx.beginPath();
      ctx.moveTo(screen.x - ws * 0.25, vy - ws * 1.38);
      ctx.quadraticCurveTo(screen.x + ws * 0.22, vy - ws * 1.0, screen.x + ws * 0.08, vy - ws * 0.45);
      ctx.lineTo(screen.x - ws * 0.25, vy - ws * 0.48);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = banner;
      ctx.beginPath();
      ctx.moveTo(screen.x + ws * 0.32, vy - ws * 1.56);
      ctx.quadraticCurveTo(screen.x + ws * 0.88, vy - ws * 1.08, screen.x + ws * 0.7, vy - ws * 0.42);
      ctx.lineTo(screen.x + ws * 0.32, vy - ws * 0.48);
      ctx.closePath();
      ctx.fill();
    } else if (tier === "galley") {
      // Bronze-rammed galley with oar strokes & square war sail
      ctx.fillStyle = "#6d2809";
      ctx.beginPath();
      ctx.moveTo(screen.x - ws * 1.08, vy - ws * 0.08);
      ctx.lineTo(screen.x - ws * 0.8, vy + ws * 0.34);
      ctx.lineTo(screen.x + ws * 0.84, vy + ws * 0.34);
      ctx.lineTo(screen.x + ws * 1.24, vy + ws * 0.12);
      ctx.lineTo(screen.x + ws * 0.96, vy - ws * 0.12);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#d97706";
      ctx.fillRect(screen.x + ws * 0.94, vy - ws * 0.04, ws * 0.3, ws * 0.16);

      ctx.strokeStyle = "#5c2c16";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(screen.x, vy);
      ctx.lineTo(screen.x, vy - ws * 1.42);
      ctx.stroke();

      ctx.fillStyle = banner;
      ctx.fillRect(screen.x - ws * 0.04, vy - ws * 1.36, ws * 0.65, ws * 0.68);
    } else {
      // War Longship with carved prow & shields
      ctx.fillStyle = "#451a03";
      ctx.beginPath();
      ctx.moveTo(screen.x - ws * 1.12, vy - ws * 0.1);
      ctx.lineTo(screen.x - ws * 0.82, vy + ws * 0.35);
      ctx.lineTo(screen.x + ws * 0.82, vy + ws * 0.35);
      ctx.lineTo(screen.x + ws * 1.18, vy - ws * 0.18);
      ctx.lineTo(screen.x + ws * 0.96, vy - ws * 0.38);
      ctx.lineTo(screen.x + ws * 0.72, vy);
      ctx.lineTo(screen.x - ws * 0.75, vy);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = "#78350f";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(screen.x, vy);
      ctx.lineTo(screen.x, vy - ws * 1.45);
      ctx.stroke();

      ctx.fillStyle = banner;
      ctx.beginPath();
      ctx.moveTo(screen.x, vy - ws * 1.38);
      ctx.quadraticCurveTo(screen.x + ws * 0.74, vy - ws * 0.95, screen.x + ws * 0.54, vy - ws * 0.42);
      ctx.lineTo(screen.x, vy - ws * 0.48);
      ctx.closePath();
      ctx.fill();
    }
  } else if (v.kind === "raid") {
    const vy = screen.y - s * 0.25 + bob;
    ctx.fillStyle = "#451a03";
    ctx.beginPath();
    ctx.moveTo(screen.x - s * 1.1, vy - s * 0.1);
    ctx.lineTo(screen.x - s * 0.85, vy + s * 0.35);
    ctx.lineTo(screen.x + s * 0.85, vy + s * 0.35);
    ctx.lineTo(screen.x + s * 1.15, vy - s * 0.15);
    ctx.lineTo(screen.x + s * 0.95, vy - s * 0.35);
    ctx.lineTo(screen.x + s * 0.72, vy);
    ctx.lineTo(screen.x - s * 0.75, vy);
    ctx.closePath();
    ctx.fill();

    const shieldColors = ["#dc2626", "#f59e0b", "#cbd5e1", "#dc2626"];
    for (let k = 0; k < 4; k++) {
      ctx.fillStyle = shieldColors[k];
      ctx.beginPath();
      ctx.arc(screen.x - s * 0.55 + k * s * 0.36, vy + s * 0.08, s * 0.14, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = "#78350f";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(screen.x, vy);
    ctx.lineTo(screen.x, vy - s * 1.45);
    ctx.stroke();

    ctx.fillStyle = "#dc2626";
    ctx.beginPath();
    ctx.moveTo(screen.x, vy - s * 1.38);
    ctx.quadraticCurveTo(screen.x + s * 0.72, vy - s * 0.95, screen.x + s * 0.52, vy - s * 0.42);
    ctx.lineTo(screen.x, vy - s * 0.48);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#fef2f2";
    ctx.fillRect(screen.x + s * 0.1, vy - s * 1.15, s * 0.18, s * 0.52);
  } else if (v.kind === "barge") {
    const vy = screen.y - s * 0.22 + bob;
    ctx.fillStyle = "#78350f";
    ctx.beginPath();
    ctx.moveTo(screen.x - s * 1.0, vy - s * 0.1);
    ctx.lineTo(screen.x - s * 0.78, vy + s * 0.34);
    ctx.lineTo(screen.x + s * 0.78, vy + s * 0.34);
    ctx.lineTo(screen.x + s * 1.0, vy - s * 0.1);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#d97706";
    ctx.fillRect(screen.x - s * 0.52, vy - s * 0.38, s * 0.42, s * 0.32);
    ctx.fillStyle = "#eab308";
    ctx.fillRect(screen.x + s * 0.02, vy - s * 0.32, s * 0.38, s * 0.26);

    ctx.strokeStyle = "#451a03";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(screen.x - s * 0.05, vy - s * 0.1);
    ctx.lineTo(screen.x - s * 0.05, vy - s * 1.25);
    ctx.stroke();

    ctx.fillStyle = v.bannerColor || "#38bdf8";
    ctx.beginPath();
    ctx.moveTo(screen.x - s * 0.05, vy - s * 1.22);
    ctx.lineTo(screen.x + s * 0.58, vy - s * 0.92);
    ctx.lineTo(screen.x - s * 0.05, vy - s * 0.58);
    ctx.closePath();
    ctx.fill();
  } else {
    const vy = screen.y - s * 0.2 + bob;
    ctx.fillStyle = "#92400e";
    ctx.beginPath();
    ctx.moveTo(screen.x - s * 0.75, vy - s * 0.08);
    ctx.lineTo(screen.x - s * 0.52, vy + s * 0.26);
    ctx.lineTo(screen.x + s * 0.52, vy + s * 0.26);
    ctx.lineTo(screen.x + s * 0.78, vy - s * 0.08);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = "#5c2c16";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(screen.x, vy);
    ctx.lineTo(screen.x, vy - s * 1.15);
    ctx.stroke();

    ctx.fillStyle = v.cargo?.amount > 0 ? "#fef08a" : "#f8fafc";
    ctx.beginPath();
    ctx.moveTo(screen.x, vy - s * 1.12);
    ctx.lineTo(screen.x + s * 0.55, vy - s * 0.32);
    ctx.lineTo(screen.x, vy - s * 0.28);
    ctx.closePath();
    ctx.fill();
  }

  if (facing === -1) {
    ctx.restore();
  }

  // Health bar for warships and any damaged vessels
  if (v.hp != null && v.maxHp > 0 && (v.kind === "warship" || v.hp < v.maxHp)) {
    const barW = Math.max(16, s * 1.5);
    const ratio = Math.max(0, Math.min(1, v.hp / v.maxHp));
    const barY = screen.y - s * 1.9 + bob;
    ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
    ctx.fillRect(screen.x - barW * 0.5 - 1, barY - 1, barW + 2, 4.5);
    ctx.fillStyle = ratio > 0.5 ? "#38bdf8" : ratio > 0.25 ? "#f59e0b" : "#ef4444";
    ctx.fillRect(screen.x - barW * 0.5, barY, barW * ratio, 2.5);
  }
}

export function drawThoughtIcon(r, x, y, icon, facing = 1) {
  const floatBob = Math.sin(r._frameNow * 0.005 + x) * 2.2;
  const ctx = r.ctx;
  ctx.font = "12px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (facing === -1) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(-1, 1);
    ctx.fillText(icon, 0, floatBob);
    ctx.restore();
  } else {
    ctx.fillText(icon, x, y + floatBob);
  }
}

/**
 * 2.5D Humanoid Character, Tank & Strike Aircraft Graphics.
 */
export function render25DAgent(r, agent, screen, elev) {
  const ctx = r.ctx;
  const zoom = r.camera.zoom;
  const now = r._frameNow;
  const s = Math.max(3, zoom * 0.48);
  const isSelected = Boolean(r.selectedEntity && (r.selectedEntity.id === agent.id || r.selectedEntity.entity?.id === agent.id));
  const combatRole = agent.combatRole || agent.combat?.weaponType;
  const weaponType = agent.combat?.weaponType;
  const isFlying = combatRole === "plane" || weaponType === "plane" || weaponType === "drone" || weaponType === "orbital_striker" || Boolean(agent.combat?.isFlying);

  // Strategic zoom (< 5.5): render lightweight faction/role pips for background citizens
  // while preserving tanks, aircraft, monarchs, and selected units at full clarity.
  if (zoom < 5.5 && !isSelected && !agent.isMonarch && combatRole !== "tank" && !isFlying) {
    let pipColor = "#fbbf24";
    if (agent.isExternalRaider) pipColor = "#7f1d1d";
    else if (weaponType === "exo_trooper") pipColor = "#e2e8f0";
    else if (agent.militaryDuty || agent.job === "soldier") pipColor = "#dc2626";
    else if (agent.role === "scholar" || agent.job === "scholar") pipColor = "#6366f1";
    else if (agent.role === "priest" || agent.job === "priest") pipColor = "#f59e0b";
    else if (agent.role === "builder" || agent.job === "builder") pipColor = "#b45309";
    else if (agent.role === "lumberjack" || agent.job === "lumberjack") pipColor = "#15803d";
    else if (agent.role === "hunter" || agent.job === "hunter") pipColor = "#047857";
    else if (agent.role === "miner" || agent.job === "miner") pipColor = "#475569";
    else if (agent.role === "farmer" || agent.job === "farmer") pipColor = "#84cc16";
    if (agent.visuals && agent.visuals.flashRed > 0) {
      agent.visuals.flashRed--;
      pipColor = "#f87171";
    }
    ctx.fillStyle = pipColor;
    ctx.fillRect(screen.x - s * 0.36, screen.y - s * 1.15, s * 0.72, s * 0.9);
    ctx.fillStyle = "#fed7aa";
    ctx.fillRect(screen.x - s * 0.24, screen.y - s * 1.55, s * 0.48, s * 0.38);
    if (agent.militaryDuty) {
      const curHealth = agent.combat?.health ?? agent.health ?? 100;
      const maxHealth = agent.combat?.maxHealth ?? agent.maxHealth ?? 100;
      if (curHealth < maxHealth) {
        const barW = Math.max(8, s * 1.1);
        const ratio = Math.max(0, Math.min(1, curHealth / maxHealth));
        ctx.fillStyle = ratio > 0.5 ? "#22c55e" : ratio > 0.25 ? "#f59e0b" : "#ef4444";
        ctx.fillRect(screen.x - barW * 0.5, screen.y - s * 1.9, barW * ratio, 2);
      }
    }
    return;
  }

  ctx.fillStyle = "rgba(0, 0, 0, 0.32)";
  ctx.beginPath();
  ctx.ellipse(screen.x, screen.y + 1, s * 0.7, s * 0.3, 0, 0, Math.PI * 2);
  ctx.fill();

  if (isSelected) {
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(screen.x, screen.y - s * 0.9, s * 1.5, 0, Math.PI * 2);
    ctx.stroke();
  }

  const fromX = agent._fromX ?? agent.x;
  const fromY = agent._fromY ?? agent.y;
  const stepDx = agent.x - fromX;
  const stepDy = agent.y - fromY;
  const stepSq = stepDx * stepDx + stepDy * stepDy;
  const hasPath = Boolean(agent.path && agent.path.length > 0);
  const actType = typeof agent.currentAction === "string" ? agent.currentAction : agent.currentAction?.type;

  if (stepSq > 0.0001) {
    agent._movingHoldUntil = now + 150;
    const screenDx = stepDx - stepDy;
    if (Math.abs(screenDx) > 0.002) {
      agent._facing = screenDx < 0 ? -1 : 1;
    }
  } else if (hasPath) {
    agent._movingHoldUntil = now + 100;
  }

  const isMoving = r._simSpeed > 0 && (now < (agent._movingHoldUntil || 0) || hasPath);

  if (isMoving) {
    const walkRate = 9.5 * Math.min(2.4, Math.max(0.85, r._simSpeed || 1));
    agent._walkCycle = (agent._walkCycle || 0) + r._frameDtSec * walkRate;
  } else if (r._simSpeed > 0 && agent._walkCycle) {
    const mod = agent._walkCycle % (Math.PI * 2);
    if (mod > 0.18 && mod < Math.PI * 2 - 0.18) {
      agent._walkCycle += r._frameDtSec * 10;
    } else {
      agent._walkCycle = 0;
    }
  }

  const walk = Math.sin(agent._walkCycle || 0);
  const isWounded = Boolean(agent.wounded);
  const isAttacking = Boolean(agent.combat?.isAttacking || (agent.combat?.attackFlashTicks || 0) > 0);
  const isHitRecoil = Boolean((agent.combat?.recoilTicks || 0) > 0 || (agent.visuals?.flashRed || 0) > 0);
  if (isAttacking && agent.combat?.strikeDir !== undefined) {
    const strikeRad = ((agent.combat.strikeDir & 0xf) / 16) * Math.PI * 2;
    const sDx = Math.cos(strikeRad) - Math.sin(strikeRad);
    if (Math.abs(sDx) > 0.08) agent._facing = sDx < 0 ? -1 : 1;
  }
  const limpBob = isWounded ? Math.sin(now * 0.01 + (agent.id || 0)) * 2.2 : 0;
  const lungeOffset = isAttacking ? s * 0.24 : 0;
  const recoilOffset = isHitRecoil ? -s * 0.2 : 0;
  const headBob = (isMoving ? Math.abs(walk) * -1.8 : 0) + limpBob + (isAttacking ? -s * 0.08 : 0);

  const facing = agent._facing || 1;

  if (combatRole === "tank") {
    const ts = Math.max(5, s * 1.45);
    const bob = isMoving ? Math.sin(now * 0.03 + (agent.id || 0)) * 0.8 : 0;
    if (facing === -1) {
      ctx.save();
      ctx.translate(screen.x, screen.y);
      ctx.scale(-1, 1);
      ctx.translate(-screen.x, -screen.y);
    }

    ctx.fillStyle = "#1e293b";
    ctx.beginPath();
    ctx.roundRect(screen.x - ts * 0.85, screen.y - ts * 0.42 + bob, ts * 1.7, ts * 0.44, ts * 0.16);
    ctx.fill();
    ctx.fillStyle = "#475569";
    for (let w = -2; w <= 2; w++) {
      ctx.beginPath();
      ctx.arc(screen.x + w * ts * 0.3, screen.y - ts * 0.18 + bob, ts * 0.11, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = agent.visuals?.flashRed > 0 ? "#f87171" : "#3f6212";
    if (agent.visuals?.flashRed > 0) agent.visuals.flashRed--;
    ctx.beginPath();
    ctx.moveTo(screen.x - ts * 0.78, screen.y - ts * 0.38 + bob);
    ctx.lineTo(screen.x - ts * 0.62, screen.y - ts * 0.78 + bob);
    ctx.lineTo(screen.x + ts * 0.72, screen.y - ts * 0.74 + bob);
    ctx.lineTo(screen.x + ts * 0.82, screen.y - ts * 0.38 + bob);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = agent.factionColor || "#dc2626";
    ctx.fillRect(screen.x - ts * 0.5, screen.y - ts * 0.62 + bob, ts * 0.9, ts * 0.12);

    ctx.fillStyle = "#4d7c0f";
    ctx.beginPath();
    ctx.roundRect(screen.x - ts * 0.36, screen.y - ts * 1.12 + bob, ts * 0.72, ts * 0.38, 3);
    ctx.fill();
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(screen.x + ts * 0.28, screen.y - ts * 0.97 + bob, ts * 0.92, Math.max(2.2, ts * 0.13));

    if (facing === -1) ctx.restore();

    const curHealth = agent.combat?.health ?? agent.health ?? 220;
    const maxHealth = agent.combat?.maxHealth ?? agent.maxHealth ?? 220;
    const barW = Math.max(16, ts * 1.4);
    const hpRatio = Math.max(0, Math.min(1, curHealth / maxHealth));
    ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
    ctx.fillRect(screen.x - barW / 2 - 1, screen.y - ts * 1.45 - 1, barW + 2, 4.5);
    ctx.fillStyle = hpRatio > 0.5 ? "#22c55e" : hpRatio > 0.25 ? "#f59e0b" : "#ef4444";
    ctx.fillRect(screen.x - barW / 2, screen.y - ts * 1.45, barW * hpRatio, 2.5);
    return;
  }

  if (isFlying) {
    const ps = Math.max(5.5, s * 1.4);
    const airLift = Math.max(22, zoom * 2.15) + Math.sin(now * 0.008 + (agent.id || 0)) * 2.5;
    const airY = screen.y - airLift;

    ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
    ctx.beginPath();
    ctx.ellipse(screen.x + ps * 0.2, screen.y + 2, ps * 0.85, ps * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();

    if (facing === -1) {
      ctx.save();
      ctx.translate(screen.x, airY);
      ctx.scale(-1, 1);
      ctx.translate(-screen.x, -airY);
    }

    if (weaponType === "drone") {
      // Autonomous Stealth Combat Drone
      ctx.fillStyle = agent.visuals?.flashRed > 0 ? "#f87171" : "#1e293b";
      if (agent.visuals?.flashRed > 0) agent.visuals.flashRed--;
      ctx.beginPath();
      ctx.moveTo(screen.x + ps * 0.85, airY);
      ctx.lineTo(screen.x - ps * 0.55, airY - ps * 0.65);
      ctx.lineTo(screen.x - ps * 0.35, airY);
      ctx.lineTo(screen.x - ps * 0.55, airY + ps * 0.65);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#22d3ee";
      ctx.beginPath();
      ctx.arc(screen.x + ps * 0.42, airY, ps * 0.14, 0, Math.PI * 2);
      ctx.fill();
    } else if (weaponType === "orbital_striker") {
      // Orbital Aerospace Gunship
      const plasma = 0.7 + 0.3 * Math.sin(now * 0.05 + (agent.id || 0));
      ctx.fillStyle = entLut(LUT_PLASMA, 0.85 * plasma);
      ctx.beginPath();
      ctx.moveTo(screen.x - ps * 0.75, airY - ps * 0.1);
      ctx.lineTo(screen.x - ps * 1.35, airY);
      ctx.lineTo(screen.x - ps * 0.75, airY + ps * 0.1);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = agent.visuals?.flashRed > 0 ? "#f87171" : "#f8fafc";
      if (agent.visuals?.flashRed > 0) agent.visuals.flashRed--;
      ctx.beginPath();
      ctx.moveTo(screen.x + ps * 1.05, airY);
      ctx.lineTo(screen.x - ps * 0.65, airY - ps * 0.6);
      ctx.lineTo(screen.x - ps * 0.8, airY);
      ctx.lineTo(screen.x - ps * 0.65, airY + ps * 0.6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#a855f7";
      ctx.beginPath();
      ctx.ellipse(screen.x + ps * 0.32, airY, ps * 0.28, ps * 0.12, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const flame = 0.7 + 0.3 * Math.sin(now * 0.04 + (agent.id || 0));
      ctx.fillStyle = entLut(LUT_JET_FLAME, 0.8 * flame);
      ctx.beginPath();
      ctx.moveTo(screen.x - ps * 0.75, airY - ps * 0.08);
      ctx.lineTo(screen.x - ps * (1.2 + flame * 0.35), airY);
      ctx.lineTo(screen.x - ps * 0.75, airY + ps * 0.08);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = agent.visuals?.flashRed > 0 ? "#f87171" : "#64748b";
      if (agent.visuals?.flashRed > 0) agent.visuals.flashRed--;
      ctx.beginPath();
      ctx.moveTo(screen.x + ps * 0.15, airY);
      ctx.lineTo(screen.x - ps * 0.55, airY - ps * 0.72);
      ctx.lineTo(screen.x - ps * 0.78, airY - ps * 0.62);
      ctx.lineTo(screen.x - ps * 0.35, airY);
      ctx.lineTo(screen.x - ps * 0.78, airY + ps * 0.62);
      ctx.lineTo(screen.x - ps * 0.55, airY + ps * 0.72);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#cbd5e1";
      ctx.beginPath();
      ctx.moveTo(screen.x + ps * 1.0, airY);
      ctx.lineTo(screen.x - ps * 0.78, airY - ps * 0.18);
      ctx.lineTo(screen.x - ps * 0.85, airY);
      ctx.lineTo(screen.x - ps * 0.78, airY + ps * 0.18);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#38bdf8";
      ctx.beginPath();
      ctx.ellipse(screen.x + ps * 0.38, airY, ps * 0.24, ps * 0.1, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = agent.factionColor || "#dc2626";
      ctx.beginPath();
      ctx.arc(screen.x - ps * 0.45, airY - ps * 0.42, ps * 0.1, 0, Math.PI * 2);
      ctx.arc(screen.x - ps * 0.45, airY + ps * 0.42, ps * 0.1, 0, Math.PI * 2);
      ctx.fill();
    }

    if (facing === -1) ctx.restore();

    const curHealth = agent.combat?.health ?? agent.health ?? 145;
    const maxHealth = agent.combat?.maxHealth ?? agent.maxHealth ?? 145;
    const barW = Math.max(15, ps * 1.3);
    const hpRatio = Math.max(0, Math.min(1, curHealth / maxHealth));
    ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
    ctx.fillRect(screen.x - barW / 2 - 1, airY - ps * 0.9 - 1, barW + 2, 4.5);
    ctx.fillStyle = hpRatio > 0.5 ? "#38bdf8" : hpRatio > 0.25 ? "#f59e0b" : "#ef4444";
    ctx.fillRect(screen.x - barW / 2, airY - ps * 0.9, barW * hpRatio, 2.5);
    return;
  }

  ctx.save();
  if (facing === -1) {
    ctx.translate(screen.x, screen.y);
    ctx.scale(-1, 1);
    ctx.translate(-screen.x, -screen.y);
  }
  if (lungeOffset !== 0 || recoilOffset !== 0) {
    const shiftX = lungeOffset + recoilOffset;
    const tilt = isAttacking ? 0.14 : isHitRecoil ? -0.18 : 0;
    ctx.translate(screen.x + shiftX, screen.y);
    if (tilt !== 0) ctx.rotate(tilt);
    ctx.translate(-screen.x, -screen.y);
  }

  if (!agent.embarked) {
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = Math.max(1.5, s * 0.2);
    ctx.beginPath();
    ctx.moveTo(screen.x - s * 0.25, screen.y - s * 0.5);
    ctx.lineTo(screen.x - s * 0.25 + (isWounded ? walk * 1.5 : walk * 3), screen.y);
    ctx.moveTo(screen.x + s * 0.25, screen.y - s * 0.5);
    ctx.lineTo(screen.x + s * 0.25 - (isWounded ? walk * 0.5 : walk * 3), screen.y);
    ctx.stroke();
  }

  let tunicColor = "#fbbf24";
  if (agent.isExternalRaider) tunicColor = "#7f1d1d";
  else if (weaponType === "exo_trooper") tunicColor = "#e2e8f0";
  else if (agent.militaryDuty || agent.job === "soldier") tunicColor = "#dc2626";
  else if (agent.role === "scholar" || agent.job === "scholar") tunicColor = "#6366f1";
  else if (agent.role === "priest" || agent.job === "priest") tunicColor = "#f59e0b";
  else if (agent.role === "builder" || agent.job === "builder") tunicColor = "#b45309";
  else if (agent.role === "lumberjack" || agent.job === "lumberjack") tunicColor = "#15803d";
  else if (agent.role === "hunter" || agent.job === "hunter") tunicColor = "#047857";
  else if (agent.role === "miner" || agent.job === "miner") tunicColor = "#475569";
  else if (agent.role === "farmer" || agent.job === "farmer") tunicColor = "#84cc16";

  if (agent.visuals && agent.visuals.flashRed > 0) {
    agent.visuals.flashRed--;
    tunicColor = "#f87171";
  }

  ctx.fillStyle = tunicColor;
  ctx.beginPath();
  ctx.roundRect(screen.x - s * 0.35, screen.y - s * 1.25 + headBob, s * 0.7, s * 0.75, 3);
  ctx.fill();

  ctx.fillStyle = "#451a03";
  ctx.fillRect(screen.x - s * 0.35, screen.y - s * 0.75 + headBob, s * 0.7, 2);

  if (isWounded) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(screen.x + s * 0.1, screen.y - s * 1.05 + headBob, 4.5, 3.5);
    ctx.fillStyle = "#ef4444";
    ctx.fillRect(screen.x + s * 0.1 + 1.5, screen.y - s * 1.05, 1.5, 3.5);
    ctx.fillRect(screen.x + s * 0.1, screen.y - s * 1.05 + 1, 4.5, 1.5);
  }

  ctx.fillStyle = "#fed7aa";
  ctx.beginPath();
  ctx.arc(screen.x, screen.y - s * 1.5 + headBob, s * 0.32, 0, Math.PI * 2);
  ctx.fill();

  if (agent.isMonarch) {
    ctx.fillStyle = "#f59e0b";
    const cy = screen.y - s * 1.82 + headBob;
    ctx.beginPath();
    ctx.moveTo(screen.x - s * 0.3, cy + 2);
    ctx.lineTo(screen.x - s * 0.25, cy - 4);
    ctx.lineTo(screen.x - s * 0.08, cy);
    ctx.lineTo(screen.x, cy - 5);
    ctx.lineTo(screen.x + s * 0.08, cy);
    ctx.lineTo(screen.x + s * 0.25, cy - 4);
    ctx.lineTo(screen.x + s * 0.3, cy + 2);
    ctx.closePath();
    ctx.fill();
  } else if (agent.militaryDuty || agent.job === "soldier") {
    const wt = agent.combat?.weaponType;
    const isModern = wt === "rifle" || wt === "artillery" || wt === "musket" || wt === "cannon" || wt === "exo_trooper";
    ctx.fillStyle = agent.isExternalRaider ? "#1e293b" : wt === "exo_trooper" ? "#f8fafc" : (wt === "rifle" || wt === "artillery" ? "#334155" : "#94a3b8");
    ctx.beginPath();
    ctx.arc(screen.x, screen.y - s * 1.62 + headBob, s * 0.36, Math.PI, 0);
    ctx.fill();
    if (wt === "exo_trooper") {
      ctx.fillStyle = "#38bdf8";
      ctx.fillRect(screen.x - s * 0.16, screen.y - s * 1.56 + headBob, s * 0.36, s * 0.12);
    } else if (agent.isExternalRaider) {
      ctx.fillStyle = "#e2e8f0";
      ctx.beginPath();
      ctx.moveTo(screen.x - s * 0.32, screen.y - s * 1.68 + headBob);
      ctx.lineTo(screen.x - s * 0.45, screen.y - s * 2.02 + headBob);
      ctx.lineTo(screen.x - s * 0.16, screen.y - s * 1.80 + headBob);
      ctx.moveTo(screen.x + s * 0.32, screen.y - s * 1.68 + headBob);
      ctx.lineTo(screen.x + s * 0.45, screen.y - s * 2.02 + headBob);
      ctx.lineTo(screen.x + s * 0.16, screen.y - s * 1.80 + headBob);
      ctx.fill();
    } else if (!isModern) {
      ctx.fillStyle = agent.isRebel ? "#f59e0b" : "#ef4444";
      ctx.fillRect(screen.x - 1, screen.y - s * 2.05 + headBob, 3, 5);
    }
  } else if (agent.job === "scholar") {
    ctx.fillStyle = "#312e81";
    ctx.fillRect(screen.x - s * 0.42, screen.y - s * 1.8 + headBob, s * 0.84, s * 0.14);
  } else if (agent.job === "farmer") {
    ctx.fillStyle = "#fef08a";
    ctx.beginPath();
    ctx.ellipse(screen.x, screen.y - s * 1.7 + headBob, s * 0.55, s * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const curHealth = agent.combat?.health ?? agent.health ?? 100;
  const maxHealth = agent.combat?.maxHealth ?? agent.maxHealth ?? 100;
  if (curHealth < maxHealth || agent.militaryDuty) {
    const barW = Math.max(12, s * 1.3);
    const barH = 2.5;
    const hpRatio = Math.max(0, Math.min(1, curHealth / maxHealth));
    const barX = screen.x - barW / 2;
    const barY = screen.y - s * 2.15 + headBob;
    ctx.fillStyle = "rgba(15, 23, 42, 0.8)";
    ctx.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);
    ctx.fillStyle = hpRatio > 0.5 ? "#22c55e" : hpRatio > 0.25 ? "#f59e0b" : "#ef4444";
    ctx.fillRect(barX, barY, barW * hpRatio, barH);
  }

  if (actType === "chop_wood") {
    const swing = Math.sin(now * 0.016 + agent.id);
    ctx.strokeStyle = "#78350f";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(screen.x + s * 0.35, screen.y - s * 0.8);
    ctx.lineTo(screen.x + s * 0.8 + swing * 4, screen.y - s * 1.4);
    ctx.stroke();
    ctx.fillStyle = "#94a3b8";
    ctx.fillRect(screen.x + s * 0.75 + swing * 4, screen.y - s * 1.5, 4, 3);
  } else if (actType === "mine_ore") {
    const swing = Math.sin(now * 0.018 + agent.id);
    ctx.strokeStyle = "#52525b";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(screen.x + s * 0.35, screen.y - s * 0.8);
    ctx.lineTo(screen.x + s * 0.85 + swing * 4, screen.y - s * 1.4);
    ctx.stroke();
  } else if (agent.militaryDuty || agent.job === "soldier") {
    const wt = agent.combat?.weaponType;
    if (wt === "catapult" || wt === "trebuchet") {
      // Wooden siege engine frame & beam
      ctx.fillStyle = "#78350f";
      ctx.fillRect(screen.x - s * 0.55, screen.y - s * 0.65, s * 1.1, s * 0.25);
      ctx.strokeStyle = "#92400e";
      ctx.lineWidth = Math.max(2, s * 0.22);
      ctx.beginPath();
      ctx.moveTo(screen.x - s * 0.15, screen.y - s * 0.65);
      ctx.lineTo(screen.x + s * 0.28, screen.y - s * (wt === "trebuchet" ? 1.9 : 1.55));
      ctx.stroke();
      ctx.fillStyle = "#451a03";
      ctx.beginPath();
      ctx.arc(screen.x - s * 0.35, screen.y - s * 0.35, s * 0.2, 0, Math.PI * 2);
      ctx.arc(screen.x + s * 0.35, screen.y - s * 0.35, s * 0.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (wt === "knight" || wt === "cavalry") {
      // Warhorse silhouette (chestnut for light/medium cavalry, dark barded charger for knights) + lance/sabre
      const isHeavyKnight = wt === "knight";
      ctx.fillStyle = isHeavyKnight ? "#475569" : "#92400e";
      ctx.beginPath();
      ctx.ellipse(screen.x, screen.y - s * 0.44 + headBob, s * (isHeavyKnight ? 0.74 : 0.68), s * 0.33, 0, 0, Math.PI * 2);
      ctx.fill();
      if (!isHeavyKnight) {
        ctx.fillStyle = "#78350f";
        ctx.beginPath();
        ctx.arc(screen.x + s * 0.56, screen.y - s * 0.68 + headBob, s * 0.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = isHeavyKnight ? "#e2e8f0" : "#cbd5e1";
      ctx.lineWidth = isHeavyKnight ? 2.1 : 1.7;
      ctx.beginPath();
      ctx.moveTo(screen.x + s * 0.15, screen.y - s * 0.92 + headBob);
      ctx.lineTo(screen.x + s * 1.15, screen.y - s * 1.34 + headBob);
      ctx.stroke();
    } else if (wt === "pike") {
      // Extended long-hafted anti-cavalry pike + steel tip
      ctx.strokeStyle = "#78350f";
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(screen.x + s * 0.2, screen.y - s * 0.45);
      ctx.lineTo(screen.x + s * 1.05, screen.y - s * 2.15);
      ctx.stroke();
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(screen.x + s * 0.94, screen.y - s * 1.92);
      ctx.lineTo(screen.x + s * 1.12, screen.y - s * 2.28);
      ctx.stroke();
    } else if (wt === "bow" || wt === "crossbow") {
      ctx.strokeStyle = wt === "crossbow" ? "#334155" : "#92400e";
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      if (wt === "crossbow") {
        ctx.moveTo(screen.x + s * 0.22, screen.y - s * 0.92 + headBob);
        ctx.lineTo(screen.x + s * 0.88, screen.y - s * 1.05 + headBob);
        ctx.moveTo(screen.x + s * 0.72, screen.y - s * 1.32 + headBob);
        ctx.lineTo(screen.x + s * 0.72, screen.y - s * 0.78 + headBob);
      } else {
        ctx.arc(screen.x + s * 0.46, screen.y - s * 1.02 + headBob, s * 0.44, -Math.PI * 0.45, Math.PI * 0.45);
      }
      ctx.stroke();
    } else if (wt === "cannon" || wt === "artillery") {
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(screen.x + s * 0.25, screen.y - s * 1.0 + headBob, s * 0.75, 4);
      ctx.fillStyle = "#78350f";
      ctx.beginPath();
      ctx.arc(screen.x + s * 0.35, screen.y - s * 0.7 + headBob, s * 0.24, 0, Math.PI * 2);
      ctx.fill();
    } else if (wt === "exo_trooper") {
      ctx.strokeStyle = "#a855f7";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(screen.x + s * 0.2, screen.y - s * 0.85 + headBob);
      ctx.lineTo(screen.x + s * 1.05, screen.y - s * 1.08 + headBob);
      ctx.stroke();
    } else if (wt === "rifle" || wt === "musket") {
      ctx.strokeStyle = wt === "rifle" ? "#334155" : "#78350f";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(screen.x + s * 0.15, screen.y - s * 0.85 + headBob);
      ctx.lineTo(screen.x + s * 0.95, screen.y - s * 1.05 + headBob);
      ctx.stroke();
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(screen.x + s * 0.5, screen.y - s * 0.95 + headBob);
      ctx.lineTo(screen.x + s * 1.05, screen.y - s * 1.08 + headBob);
      ctx.stroke();
    } else if (wt === "sling") {
      ctx.strokeStyle = "#a16207";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(screen.x + s * 0.42, screen.y - s * 1.15 + headBob, s * 0.28, 0, Math.PI * 1.5);
      ctx.stroke();
    } else {
      ctx.strokeStyle = wt === "axe" ? "#94a3b8" : "#cbd5e1";
      ctx.lineWidth = wt === "spear" ? 1.6 : 1.9;
      ctx.beginPath();
      ctx.moveTo(screen.x + s * 0.35, screen.y - s * 0.7);
      ctx.lineTo(screen.x + s * (wt === "spear" ? 0.82 : 0.7), screen.y - s * (wt === "spear" ? 1.72 : 1.5));
      ctx.stroke();
      if (wt === "axe") {
        ctx.fillStyle = "#cbd5e1";
        ctx.fillRect(screen.x + s * 0.62, screen.y - s * 1.55, s * 0.26, s * 0.24);
      }
      if (agent.hasShield) {
        const isTower = agent.combatRole === "shieldbearer";
        ctx.fillStyle = isTower ? "#1e40af" : "#1e3a8a";
        ctx.beginPath();
        ctx.ellipse(screen.x - s * 0.46, screen.y - s * 0.95, s * (isTower ? 0.30 : 0.22), s * (isTower ? 0.56 : 0.42), 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = isTower ? "#fbbf24" : "#f59e0b";
        ctx.lineWidth = isTower ? 1.4 : 1;
        ctx.stroke();
      }
    }
  } else if (agent.job === "hunter" || actType === "hunt") {
    ctx.strokeStyle = "#92400e";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(screen.x + s * 0.45, screen.y - s * 1.0, s * 0.42, -Math.PI * 0.45, Math.PI * 0.45);
    ctx.stroke();
  }

  const inv = agent.inventory;
  if (inv && !agent.militaryDuty) {
    const logs = (inv.wood_log || 0) + (inv.plank || 0);
    const ores = (inv.ore_iron || 0) + (inv.iron_ingot || 0) + (inv.uranium || 0);
    const foodCarry = (inv.wheat || 0) + (inv.bread || 0) + (inv.meat || 0);
    if (logs > 0) {
      ctx.fillStyle = "#78350f";
      ctx.fillRect(screen.x - s * 0.62, screen.y - s * 1.15, s * 0.34, s * 0.55);
      ctx.fillStyle = "#b45309";
      ctx.fillRect(screen.x - s * 0.58, screen.y - s * 1.1, s * 0.22, s * 0.45);
    } else if (ores > 0) {
      ctx.fillStyle = (inv.uranium || 0) > 0 ? "#84cc16" : "#64748b";
      ctx.beginPath();
      ctx.arc(screen.x - s * 0.48, screen.y - s * 0.92, s * 0.24, 0, Math.PI * 2);
      ctx.fill();
    } else if (foodCarry >= 2) {
      ctx.fillStyle = "#eab308";
      ctx.beginPath();
      ctx.ellipse(screen.x - s * 0.48, screen.y - s * 0.92, s * 0.2, s * 0.3, 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const hasActiveQuip = Boolean(agent._quipId > 0 && (agent._quipUntilTick ?? Number.MAX_SAFE_INTEGER) > (r._currentSimTick ?? 0));
  if (zoom >= 8.5 && !hasActiveQuip) {
    if (actType === "reproduce") {
      drawThoughtIcon(r, screen.x, screen.y - s * 2.2, "❤️", facing);
    } else if (actType === "gather_at_hearth") {
      drawThoughtIcon(r, screen.x, screen.y - s * 2.2, "🔥", facing);
    } else if (actType === "visit_market") {
      drawThoughtIcon(r, screen.x, screen.y - s * 2.2, "🛍️", facing);
    } else if (actType === "pray_at_temple") {
      drawThoughtIcon(r, screen.x, screen.y - s * 2.2, "🙏", facing);
    } else if (actType === "conjure_fallen") {
      drawThoughtIcon(r, screen.x, screen.y - s * 2.2, "👻", facing);
    } else if (actType === "watch_crafts") {
      drawThoughtIcon(r, screen.x, screen.y - s * 2.2, "🔨", facing);
    } else if (actType === "train_at_barracks" || actType === "patrol_settlement") {
      drawThoughtIcon(r, screen.x, screen.y - s * 2.2, "🛡️", facing);
    } else if (actType === "play_in_town") {
      drawThoughtIcon(r, screen.x, screen.y - s * 2.2, "🪁", facing);
    } else if (actType === "fetch_town_water") {
      drawThoughtIcon(r, screen.x, screen.y - s * 2.2, "🪣", facing);
    } else if (actType === "tend_town_farm" || actType === "farm" || actType === "gather_food") {
      drawThoughtIcon(r, screen.x, screen.y - s * 2.2, "🌾", facing);
    } else if (actType === "chop_wood") {
      drawThoughtIcon(r, screen.x, screen.y - s * 2.2, "🪵", facing);
    } else if (actType === "mine_ore") {
      drawThoughtIcon(r, screen.x, screen.y - s * 2.2, "⛏️", facing);
    } else if (actType === "deposit_to_stockpile") {
      drawThoughtIcon(r, screen.x, screen.y - s * 2.2, "📦", facing);
    } else if (actType === "eat_from_stockpile" || actType === "eat_from_inventory") {
      drawThoughtIcon(r, screen.x, screen.y - s * 2.2, "🍞", facing);
    } else if (actType === "visit_neighbor" || actType === "wander_to_town" || actType === "socialize") {
      drawThoughtIcon(r, screen.x, screen.y - s * 2.2, "💬", facing);
    } else if (actType === "combat") {
      drawThoughtIcon(r, screen.x, screen.y - s * 2.2, "⚔️", facing);
    } else if (actType === "rest" || actType === "go_home_and_rest") {
      drawThoughtIcon(r, screen.x, screen.y - s * 2.2, "💤", facing);
    }
  }

  if (isAttacking) {
    const wt = weaponType || "unarmed";
    const isGun = wt === "musket" || wt === "rifle" || wt === "cannon" || wt === "artillery" || wt === "exo_trooper";
    if (isGun) {
      ctx.fillStyle = wt === "exo_trooper" ? "rgba(56, 189, 248, 0.9)" : "rgba(254, 240, 138, 0.95)";
      ctx.beginPath();
      ctx.arc(screen.x + s * 1.12, screen.y - s * 1.05 + headBob, s * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(screen.x + s * 1.12, screen.y - s * 1.05 + headBob, s * 0.13, 0, Math.PI * 2);
      ctx.fill();
    } else if (wt !== "bow" && wt !== "crossbow" && wt !== "sling") {
      ctx.strokeStyle = "rgba(254, 249, 195, 0.92)";
      ctx.lineWidth = Math.max(1.8, s * 0.24);
      ctx.beginPath();
      ctx.arc(screen.x + s * 0.35, screen.y - s * 0.95 + headBob, s * 1.08, -Math.PI * 0.42, Math.PI * 0.36);
      ctx.stroke();
      ctx.strokeStyle = "rgba(251, 191, 36, 0.72)";
      ctx.lineWidth = Math.max(1.1, s * 0.12);
      ctx.beginPath();
      ctx.arc(screen.x + s * 0.35, screen.y - s * 0.95 + headBob, s * 0.88, -Math.PI * 0.35, Math.PI * 0.28);
      ctx.stroke();
    }
  }

  ctx.restore();
}

/**
 * 2.5D Rail Freight Convoy: Steam Locomotive (Era 7-8) & Electric Maglev (Era 9-10).
 */
export function render25DTrain(r, c, screen, elev) {
  if (!c) return;
  const ctx = r.ctx;
  const zoom = r.camera.zoom;
  const now = r._frameNow;
  const s = Math.max(4, zoom * 0.56);
  const eraId = c.eraId || 7;
  const isElectric = eraId >= 9;

  const sdx = (c.vx || 0) - (c.vy || 0);
  const facing = Math.abs(sdx) > 0.002 ? (sdx < 0 ? -1 : 1) : 1;
  const chugBob = r._simSpeed > 0 ? Math.sin(now * 0.025 + (c.id || 0)) * 0.7 : 0;

  if (zoom < 5.0) {
    ctx.fillStyle = isElectric ? "#38bdf8" : "#f59e0b";
    ctx.fillRect(screen.x - s * 0.9, screen.y - s * 0.5, s * 1.8, s * 0.9);
    return;
  }

  // Subtle railway sleeper ties under the locomotive
  ctx.strokeStyle = "rgba(30, 41, 59, 0.7)";
  ctx.lineWidth = Math.max(1.5, s * 0.25);
  ctx.beginPath();
  ctx.moveTo(screen.x - s * 1.6, screen.y + 2);
  ctx.lineTo(screen.x + s * 1.6, screen.y + 2);
  ctx.stroke();

  // Drop shadow
  ctx.fillStyle = "rgba(0, 0, 0, 0.34)";
  ctx.beginPath();
  ctx.ellipse(screen.x, screen.y + 1, s * 1.35, s * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();

  if (facing === -1) {
    ctx.save();
    ctx.translate(screen.x, screen.y);
    ctx.scale(-1, 1);
    ctx.translate(-screen.x, -screen.y);
  }

  // Trailing freight car behind locomotive
  const carColor = c.cargoType === "ore" ? "#64748b" : c.cargoType === "food" ? "#ca8a04" : c.cargoType === "wood" ? "#92400e" : "#0284c7";
  ctx.fillStyle = "#334155";
  ctx.fillRect(screen.x - s * 1.55, screen.y - s * 0.65 + chugBob, s * 0.95, s * 0.5);
  ctx.fillStyle = carColor;
  ctx.fillRect(screen.x - s * 1.5, screen.y - s * 0.9 + chugBob, s * 0.85, s * 0.32);

  // Coupling bar
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(screen.x - s * 0.62, screen.y - s * 0.35 + chugBob, s * 0.24, s * 0.14);

  if (isElectric) {
    // Sleek High-Speed Electric/Maglev Engine
    ctx.fillStyle = "#e2e8f0";
    ctx.beginPath();
    ctx.moveTo(screen.x - s * 0.45, screen.y - s * 0.22 + chugBob);
    ctx.lineTo(screen.x - s * 0.45, screen.y - s * 0.95 + chugBob);
    ctx.lineTo(screen.x + s * 0.55, screen.y - s * 0.92 + chugBob);
    ctx.lineTo(screen.x + s * 1.08, screen.y - s * 0.3 + chugBob);
    ctx.lineTo(screen.x + s * 1.0, screen.y - s * 0.22 + chugBob);
    ctx.closePath();
    ctx.fill();

    // Faction stripe & cockpit glass
    ctx.fillStyle = c.factionColor || "#38bdf8";
    ctx.fillRect(screen.x - s * 0.4, screen.y - s * 0.56 + chugBob, s * 1.32, s * 0.16);
    ctx.fillStyle = "#0ea5e9";
    ctx.beginPath();
    ctx.moveTo(screen.x + s * 0.52, screen.y - s * 0.84 + chugBob);
    ctx.lineTo(screen.x + s * 0.92, screen.y - s * 0.46 + chugBob);
    ctx.lineTo(screen.x + s * 0.52, screen.y - s * 0.46 + chugBob);
    ctx.closePath();
    ctx.fill();
  } else {
    // Classic Iron Steam Locomotive
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(screen.x - s * 0.44, screen.y - s * 0.45 + chugBob, s * 1.35, s * 0.32);
    // Boiler
    ctx.fillStyle = "#334155";
    ctx.beginPath();
    ctx.roundRect(screen.x - s * 0.1, screen.y - s * 0.96 + chugBob, s * 0.98, s * 0.55, 3);
    ctx.fill();
    // Cab
    ctx.fillStyle = c.factionColor || "#b45309";
    ctx.fillRect(screen.x - s * 0.44, screen.y - s * 1.15 + chugBob, s * 0.42, s * 0.72);
    ctx.fillStyle = "#fef08a";
    ctx.fillRect(screen.x - s * 0.34, screen.y - s * 1.0 + chugBob, s * 0.22, s * 0.2);
    // Smokestack & steam plume
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(screen.x + s * 0.58, screen.y - s * 1.24 + chugBob, s * 0.18, s * 0.34);
    const puff = ((now * 0.004 + (c.id || 0) * 0.7) % 1);
    ctx.fillStyle = entLut(LUT_STEAM_PUFF, 0.55 * (1 - puff));
    ctx.beginPath();
    ctx.arc(screen.x + s * 0.65 - puff * s * 0.85, screen.y - s * 1.32 - puff * s * 0.7, s * (0.16 + puff * 0.26), 0, Math.PI * 2);
    ctx.fill();
  }

  // Wheels
  ctx.fillStyle = "#111827";
  for (let w = -2; w <= 2; w++) {
    ctx.beginPath();
    ctx.arc(screen.x + w * s * 0.38 - s * 0.28, screen.y - s * 0.14 + chugBob, s * 0.14, 0, Math.PI * 2);
    ctx.fill();
  }

  // Front headlamp
  ctx.fillStyle = isElectric ? "#67e8f9" : "#fef08a";
  ctx.beginPath();
  ctx.arc(screen.x + s * 0.95, screen.y - s * 0.5 + chugBob, s * 0.13, 0, Math.PI * 2);
  ctx.fill();

  if (facing === -1) {
    ctx.restore();
  }

  // Health bar when damaged
  if (c.hp < c.maxHp) {
    const barW = Math.max(16, s * 1.8);
    const hpRatio = Math.max(0, Math.min(1, c.hp / Math.max(1, c.maxHp)));
    ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
    ctx.fillRect(screen.x - barW / 2 - 1, screen.y - s * 1.5 - 1, barW + 2, 4);
    ctx.fillStyle = hpRatio > 0.5 ? "#f59e0b" : "#ef4444";
    ctx.fillRect(screen.x - barW / 2, screen.y - s * 1.5, barW * hpRatio, 2.2);
  }
}

// ============================================================================
// Adaptive Crowd Batch Renderer (Zoomed-Out & High-Density 4,000-Agent Path)
// Batches background citizens into ~12 fill() calls total instead of 40,000+.
// ============================================================================

export const CROWD_BUCKET_COLORS = [
  "#fbbf24", // 0: default citizen
  "#7f1d1d", // 1: external raider
  "#e2e8f0", // 2: exo_trooper
  "#dc2626", // 3: soldier / militaryDuty
  "#6366f1", // 4: scholar
  "#f59e0b", // 5: priest
  "#b45309", // 6: builder
  "#15803d", // 7: lumberjack
  "#047857", // 8: hunter
  "#475569", // 9: miner
  "#84cc16", // 10: farmer
  "#f87171", // 11: wounded flashRed
];

// Matches JOB_ENUM / WEAPON_ENUM indices in src/worker/frameBuffer.ts
const PACKED_JOB_TO_BUCKET = {
  1: 10, // farmer
  3: 8,  // hunter
  4: 7,  // lumberjack
  5: 9,  // miner
  6: 6,  // builder
  8: 3,  // soldier
  9: 4,  // scholar
  10: 5, // priest
};

export function getCrowdBucketFromFlags(flags0) {
  if (((flags0 >>> 12) & 0xf) > 0) return 11;
  if ((flags0 & (1 << 3)) !== 0) return 1; // isExternalRaider
  const weaponIdx = (flags0 >>> 21) & 0x1f;
  if (weaponIdx === 18) return 2; // exo_trooper
  const jobIdx = (flags0 >>> 16) & 0x1f;
  if ((flags0 & (1 << 2)) !== 0 || jobIdx === 8) return 3; // militaryDuty / soldier
  return PACKED_JOB_TO_BUCKET[jobIdx] ?? 0;
}

export function getCrowdBucketFromAgent(agent) {
  if (agent.visuals && agent.visuals.flashRed > 0) return 11;
  if (agent.isExternalRaider) return 1;
  const weaponType = agent.combat?.weaponType;
  if (weaponType === "exo_trooper") return 2;
  if (agent.militaryDuty || agent.job === "soldier") return 3;
  const role = agent.role || agent.job;
  if (role === "scholar") return 4;
  if (role === "priest") return 5;
  if (role === "builder") return 6;
  if (role === "lumberjack") return 7;
  if (role === "hunter") return 8;
  if (role === "miner") return 9;
  if (role === "farmer") return 10;
  return 0;
}

export function createCrowdBatchPool() {
  const bucketCount = CROWD_BUCKET_COLORS.length;
  const bufs = new Array(bucketCount);
  for (let i = 0; i < bucketCount; i++) {
    bufs[i] = new Float32Array(1024);
  }
  return {
    counts: new Int32Array(bucketCount),
    bufs,
    headCount: 0,
    headBuf: new Float32Array(1024),
  };
}

export function resetCrowdBatchPool(pool) {
  pool.counts.fill(0);
  pool.headCount = 0;
}

export function pushCrowdBatchPip(pool, bucket, sx, sy, includeHead) {
  const count = pool.counts[bucket];
  let buf = pool.bufs[bucket];
  const writeIdx = count * 2;
  if (writeIdx + 1 >= buf.length) {
    const next = new Float32Array(buf.length * 2);
    next.set(buf);
    buf = next;
    pool.bufs[bucket] = buf;
  }
  buf[writeIdx] = sx;
  buf[writeIdx + 1] = sy;
  pool.counts[bucket] = count + 1;

  if (includeHead) {
    const hCount = pool.headCount;
    let hBuf = pool.headBuf;
    const hIdx = hCount * 2;
    if (hIdx + 1 >= hBuf.length) {
      const next = new Float32Array(hBuf.length * 2);
      next.set(hBuf);
      hBuf = next;
      pool.headBuf = hBuf;
    }
    hBuf[hIdx] = sx;
    hBuf[hIdx + 1] = sy;
    pool.headCount = hCount + 1;
  }
}

export function flushCrowdBatch(ctx, pool, zoom, is25D = true) {
  const s = Math.max(2.0, zoom * 0.48);
  const bodyW = Math.max(2, s * 0.72);
  const bodyH = Math.max(2.5, s * 0.88);
  const bodyHalfW = bodyW * 0.5;
  const bodyOffsetY = is25D ? s * 1.15 : s * 0.7;

  // Ground shadow pass (single path when reasonably zoomed in)
  if (zoom >= 5.0 && pool.headCount > 0) {
    const hBuf = pool.headBuf;
    const n2 = pool.headCount * 2;
    const shW = Math.max(2, s * 0.9);
    const shH = Math.max(1.2, s * 0.34);
    const shHalfW = shW * 0.5;
    ctx.fillStyle = "rgba(0, 0, 0, 0.22)";
    ctx.beginPath();
    for (let i = 0; i < n2; i += 2) {
      ctx.rect(hBuf[i] - shHalfW, hBuf[i + 1] - shH * 0.3, shW, shH);
    }
    ctx.fill();
  }

  // Color-bucketed tunic pass (at most 12 fill() calls total)
  const bucketCount = CROWD_BUCKET_COLORS.length;
  for (let b = 0; b < bucketCount; b++) {
    const c = pool.counts[b];
    if (c <= 0) continue;
    const buf = pool.bufs[b];
    const n2 = c * 2;
    ctx.fillStyle = CROWD_BUCKET_COLORS[b];
    ctx.beginPath();
    for (let i = 0; i < n2; i += 2) {
      ctx.rect(buf[i] - bodyHalfW, buf[i + 1] - bodyOffsetY, bodyW, bodyH);
    }
    ctx.fill();
  }

  // Batched heads (1 single fill() call)
  if (zoom >= 4.2 && pool.headCount > 0) {
    const hBuf = pool.headBuf;
    const n2 = pool.headCount * 2;
    const headW = Math.max(1.8, s * 0.48);
    const headH = Math.max(1.8, s * 0.42);
    const headHalfW = headW * 0.5;
    const headOffsetY = bodyOffsetY + headH * 0.9;
    ctx.fillStyle = "#fed7aa";
    ctx.beginPath();
    for (let i = 0; i < n2; i += 2) {
      ctx.rect(hBuf[i] - headHalfW, hBuf[i + 1] - headOffsetY, headW, headH);
    }
    ctx.fill();
  }
}

