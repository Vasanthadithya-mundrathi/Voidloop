import type { AlienWikiEntry, IntroPlan, StagePlan } from '../../shared/schemas'

export const firstEnemyEntry: AlienWikiEntry = {
  entityName: 'Rift Mosquito',
  entityType: 'enemy',
  threatLevel: 'low',
  behavior: 'Fast swarm scout that zig-zags through orbital lanes.',
  weakness: 'Spread fire and calm lane control.',
  commanderAdvice: 'Do not chase one target. Control the group.',
  lore: 'Rift Mosquitoes hatch inside tiny fractures in the Void Belt.',
}

export const seedIntro: IntroPlan = {
  planetName: 'Earth',
  commanderName: 'Commander Astra',
  enemyFaction: 'Void Swarm',
  missionTitle: 'Earth Orbit Hold',
  introDialogue: [
    'Pilot, this is Commander Astra. Our planet is under attack by the Void Swarm.',
    'Before we enter combat, tell me your codename.',
    'We have one task: protect the planet and kick the butts of those ugly space crawlers.',
    'Speak of the devils... here they come.',
  ],
  firstEnemy: firstEnemyEntry,
}

export const stageOne: StagePlan = {
  stageId: 'stage_1_orbit_hold',
  stageNumber: 1,
  stageName: 'Orbit Hold',
  biome: 'orbit_ruins',
  difficultyBudget: 18,
  storyBeat: 'The first cracks open above Earth. Hold the orbit until Astra clears the relay.',
  background: {
    palette: 'blue_neon',
    layers: ['stars', 'planet', 'debris'],
  },
  enemyWaves: [
    {
      enemyType: 'swarm',
      count: 8,
      spawnPattern: 'top_rain',
      delayMs: 850,
    },
    {
      enemyType: 'charger',
      count: 4,
      spawnPattern: 'left_right',
      delayMs: 1450,
    },
  ],
  boss: {
    enabled: false,
    template: 'orbital_titan',
    name: 'Dormant Signal',
    phases: [],
    weakness: 'spread_fire',
    runtime: {
      health: 64,
      attackCadenceMs: 3600,
      telegraphMs: 1000,
      weakPointWindowMs: 1700,
      spawnDelayMs: 5200,
    },
  },
  powerUps: [
    {
      name: 'Nova Splitter',
      effect: 'split_shot',
      rarity: 'rare',
    },
    {
      name: 'Pulse Tempo',
      effect: 'fire_rate',
      rarity: 'common',
    },
    {
      name: 'Astra Shield',
      effect: 'shield_boost',
      rarity: 'common',
    },
  ],
  alienWiki: firstEnemyEntry,
  hazards: {
    asteroids: {
      enabled: true,
      count: 5,
      speed: 72,
    },
  },
}

export const finalBossSeed: StagePlan = {
  stageId: 'stage_3_hive_core',
  stageNumber: 3,
  stageName: 'Hive Core Breach',
  biome: 'void_nebula',
  difficultyBudget: 52,
  storyBeat: 'Voidmind exposes the core route. Astra warns that the next breach will decide the planet shield.',
  background: {
    palette: 'purple_void',
    layers: ['stars', 'planet', 'nebula', 'debris'],
  },
  enemyWaves: [
    {
      enemyType: 'shield',
      count: 3,
      spawnPattern: 'split',
      delayMs: 1200,
    },
    {
      enemyType: 'sniper',
      count: 4,
      spawnPattern: 'circle',
      delayMs: 1600,
    },
    {
      enemyType: 'swarm',
      count: 12,
      spawnPattern: 'spiral',
      delayMs: 900,
    },
  ],
  boss: {
    enabled: true,
    template: 'hive_core',
    name: 'The Ion Maw',
    phases: ['laser_sweep', 'drone_summon', 'gravity_pulse'],
    weakness: 'weak_point',
    runtime: {
      health: 92,
      attackCadenceMs: 3600,
      telegraphMs: 1250,
      weakPointWindowMs: 2300,
      spawnDelayMs: 3600,
    },
  },
  powerUps: [
    {
      name: 'Orbit Drone',
      effect: 'orbit_drone',
      rarity: 'rare',
    },
    {
      name: 'Plasma Bloom',
      effect: 'plasma_burst',
      rarity: 'epic',
      tradeoff: 'Slower shot speed',
    },
    {
      name: 'Shield Surge',
      effect: 'shield_boost',
      rarity: 'common',
    },
  ],
  alienWiki: {
    entityName: 'The Ion Maw',
    entityType: 'boss',
    threatLevel: 'extreme',
    behavior: 'A shielded hive core that alternates beam lanes and drone floods.',
    weakness: 'Expose the central core during the warning pulse.',
    commanderAdvice: 'Wait for the telegraph, then fire into the marked center.',
    lore: 'The Maw is a living gate, grown around abandoned orbital machinery.',
  },
  hazards: {
    asteroids: {
      enabled: true,
      count: 9,
      speed: 104,
    },
  },
}
