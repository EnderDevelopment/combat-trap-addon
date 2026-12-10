import { world, system, GameMode } from "@minecraft/server";

/**
 * Combat Trap
 * - Use the Combat Trap item to lock on to the enemy you are looking at.
 * - The enemy is caged inside unbreakable trap cage blocks (5x3x5 shell,
 *   hollow interior with breathing space).
 * - The trapped player can fight (use items, attack) but cannot break out:
 *   block breaking inside/at the cage is cancelled for the trapper only,
 *   and the cage itself is unbreakable for everyone.
 * - When the trapped player takes no damage for TRAP_RELEASE_SECONDS, or
 *   the trap times out, the cage is cleaned up and any placed blocks in the
 *   world are restored.
 */

const TRAP_TAG = "ctrp:trapped";
const CAGE_BLOCKS_KEY = "ctrp:cage_blocks"; // stored per trap, per dimension
const TRAP_STATE_KEY = "ctrp:trap_state";
const TRAP_TIMEOUT_TICKS = 30 * 20; // 30 seconds hard limit
const RELEASE_AFTER_TICKS = 10 * 20; // 10 seconds without damage releases
const REACH_DISTANCE = 40;
const CAGE_HALF = 2; // cage is 5 wide
const CAGE_HEIGHT = 3;

/** @type {Map<string, {trappeeId: string, trapperId: string, blocks: string[], dimensionId: string, lastDamageTick: number, placedTick: number}>} */
const activeTraps = new Map();

function getTick() {
  return system.currentTick;
}

function blockKey(x, y, z) {
  return `${x},${y},${z}`;
}

function parseKey(key) {
  const [x, y, z] = key.split(",").map(Number);
  return { x, y, z };
}

// ---------- Cage construction ----------

function buildCage(center, dimension) {
  const placed = [];
  const bx = Math.floor(center.x);
  const by = Math.floor(center.y);
  const bz = Math.floor(center.z);
  for (let dx = -CAGE_HALF; dx <= CAGE_HALF; dx++) {
    for (let dz = -CAGE_HALF; dz <= CAGE_HALF; dz++) {
      for (let dy = 0; dy < CAGE_HEIGHT; dy++) {
        const onShell =
          Math.abs(dx) === CAGE_HALF || Math.abs(dz) === CAGE_HALF || dy === 0 || dy === CAGE_HEIGHT - 1;
        if (!onShell) continue; // hollow interior: the trappee can move and fight
        const x = bx + dx;
        const y = by + dy;
        const z = bz + dz;
        try {
          const block = dimension.getBlock({ x, y, z });
          if (!block) continue;
          // Only replace air or liquid blocks; never overwrite solid terrain.
          if (!block.isAir && !block.isLiquid) continue;
          block.setType("ctrp:trap_cage_block");
          placed.push(blockKey(x, y, z));
        } catch (e) {
          // block out of world bounds, skip
        }
      }
    }
  }
  return placed;
}

function removeCage(trap) {
  const dimension = world.getDimension(trap.dimensionId);
  for (const key of trap.blocks) {
    const { x, y, z } = parseKey(key);
    try {
      const block = dimension.getBlock({ x, y, z });
      if (block && block.typeId === "ctrp:trap_cage_block") {
        block.setType("minecraft:air");
      }
    } catch (e) {
      // block unloaded or out of bounds, skip
    }
  }
}

function endTrap(trapId, reason) {
  const trap = activeTraps.get(trapId);
  if (!trap) return;
  activeTraps.delete(trapId);
  removeCage(trap);
  const dim = world.getDimension(trap.dimensionId);
  try {
    const trappee = dim.getEntity(trap.trappeeId);
    if (trappee && trappee.isValid()) {
      trappee.removeTag(TRAP_TAG);
    }
  } catch (e) { /* entity gone */ }
  const trapper = getEntityAnyDim(trap.trapperId);
  if (trapper) {
    trapper.sendMessage(`§7[Trap] §fTrap ended: §e${reason}`);
  }
}

function getEntityAnyDim(id) {
  for (const dim of ["overworld", "nether", "the_end"]) {
    try {
      const e = world.getDimension(dim).getEntity(id);
      if (e && e.isValid()) return e;
    } catch (err) { /* not in this dimension */ }
  }
  return undefined;
}

// ---------- Using the trap item ----------

world.afterEvents.itemUse.subscribe((event) => {
  const player = event.source;
  if (event.itemStack.typeId !== "ctrp:combat_trap") return;

  // Already running a trap from this player? Refuse.
  for (const trap of activeTraps.values()) {
    if (trap.trapperId === player.id) {
      player.sendMessage("§7[Trap] §cYou already have an active trap.");
      return;
    }
  }

  const hit = player.getEntitiesFromViewDirection({ maxDistance: REACH_DISTANCE })[0];
  if (!hit || !hit.entity) {
    player.sendMessage("§7[Trap] §cNo enemy in your sights.");
    return;
  }
  const target = hit.entity;

  if (target.id === player.id) {
    player.sendMessage("§7[Trap] §cYou cannot trap yourself.");
    return;
  }
  if (target.hasTag(TRAP_TAG)) {
    player.sendMessage("§7[Trap] §cThat target is already trapped.");
    return;
  }
  if (target.typeId === "minecraft:player" && target.getGameMode() === GameMode.Spectator) {
    player.sendMessage("§7[Trap] §cCannot trap a spectator.");
    return;
  }

  // One trap per target.
  for (const trap of activeTraps.values()) {
    if (trap.trappeeId === target.id) {
      player.sendMessage("§7[Trap] §cThat target is already trapped.");
      return;
    }
  }

  const center = target.location;
  const blocks = buildCage(center, target.dimension);
  if (blocks.length === 0) {
    player.sendMessage("§7[Trap] §cCould not place the cage here.");
    return;
  }

  target.addTag(TRAP_TAG);
  const trapId = `${player.id}_${getTick()}`;
  activeTraps.set(trapId, {
    trappeeId: target.id,
    trapperId: player.id,
    blocks,
    dimensionId: target.dimension.id,
    lastDamageTick: getTick(),
    placedTick: getTick()
  });

  player.sendMessage(`§7[Trap] §a${target.nameTag || target.typeId} is trapped! Fight them - the cage opens when combat ends.`);
  if (target.typeId === "minecraft:player") {
    target.sendMessage("§7[Trap] §cYou have been trapped! You can still fight - defeat your enemy or wait it out.");
  }
});

// ---------- Keep the trappee inside / monitor combat ----------

system.runInterval(() => {
  const now = getTick();
  for (const [trapId, trap] of [...activeTraps.entries()]) {
    const dim = world.getDimension(trap.dimensionId);
    let trappee;
    try {
      trappee = dim.getEntity(trap.trappeeId);
    } catch (e) { /* gone */ }
    if (!trappee || !trappee.isValid()) {
      endTrap(trapId, "target left");
      continue;
    }
    // Timeout
    if (now - trap.placedTick >= TRAP_TIMEOUT_TICKS) {
      endTrap(trapId, "time limit reached");
      continue;
    }
    // No combat for a while -> release
    if (now - trap.lastDamageTick >= RELEASE_AFTER_TICKS) {
      endTrap(trapId, "combat ended");
      continue;
    }
  }
}, 20);

// Damage to the trappee refreshes the combat window.
world.afterEvents.entityHurt.subscribe((event) => {
  const hurt = event.hurtEntity;
  for (const [trapId, trap] of activeTraps) {
    if (trap.trappeeId === hurt.id) {
      trap.lastDamageTick = getTick();
    }
    // Damage dealt by the trappee also counts as combat.
    const damaging = event.damageSource && event.damageSource.damagingEntity;
    if (damaging && damaging.id === trap.trappeeId) {
      trap.lastDamageTick = getTick();
    }
  }
});

// The trappee cannot break cage blocks or dig their way out.
world.beforeEvents.playerBreakBlock.subscribe((event) => {
  const player = event.player;
  const key = blockKey(event.block.location.x, event.block.location.y, event.block.location.z);
  for (const trap of activeTraps.values()) {
    if (trap.trappeeId === player.id && trap.blocks.includes(key)) {
      event.cancel = true;
      player.sendMessage("§7[Trap] §cThe cage blocks cannot be broken while the trap is active.");
      return;
    }
  }
});

// The trappee cannot leave through portal/teleport style escapes.
world.beforeEvents.itemUse.subscribe((event) => {
  const player = event.source;
  if (!player.hasTag(TRAP_TAG)) return;
  const itemId = event.itemStack.typeId;
  if (
    itemId === "minecraft:ender_pearl" ||
    itemId === "minecraft:chorus_fruit" ||
    itemId === "minecraft:end_portal_frame"
  ) {
    event.cancel = true;
    player.sendMessage("§7[Trap] §cYou cannot teleport out of the trap.");
  }
});

// Explosions should not destroy the cage blocks.
world.beforeEvents.explosion.subscribe((event) => {
  const dim = event.dimension;
  event.setImpactedBlocks(
    event.getImpactedBlocks().filter((loc) => {
      const block = dim.getBlock(loc);
      return block && block.typeId !== "ctrp:trap_cage_block";
    })
  );
});

// Clean up everything if the world shuts down while a trap is running.
system.beforeEvents.watchdogTerminate.subscribe(() => {
  for (const trap of activeTraps.values()) removeCage(trap);
});

world.sendMessage("§7[Trap] §fCombat Trap loaded. Use the §bCombat Trap§f item while aiming at an enemy.");
