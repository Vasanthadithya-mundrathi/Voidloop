import type { GameMode, PlayerProfile, StagePlan } from '../../src/shared/schemas'

export function createLocalStagePlan(input: {
  playerProfile: PlayerProfile
  currentLevel: number
  mode: GameMode
}): StagePlan {
  const stageNumber = Math.min(input.currentLevel + 1, 3)
  const isFinale = stageNumber >= 3
  const pressure = input.playerProfile.weakness === 'side_pressure' || input.mode === 'mastermind'

  return {
    stageId: isFinale ? 'codex_fallback_stage_3_hive_gate' : 'codex_fallback_stage_2_orbit_wreck',
    stageNumber,
    stageName: isFinale ? 'Hive Gate Last Stand' : 'Orbit Wreck Relay',
    biome: isFinale ? 'void_nebula' : 'solar_wreckage',
    difficultyBudget: isFinale ? 58 : 38,
    storyBeat: isFinale
      ? 'Earth Command finds the breach core. Astra clears the lane while you draw the Maw into firing range.'
      : 'Astra routes you through a wrecked relay line so the planet shield can breathe again.',
    background: {
      palette: isFinale ? 'purple_void' : 'orange_solar',
      layers: isFinale ? ['stars', 'planet', 'nebula', 'debris'] : ['stars', 'planet', 'asteroids', 'debris'],
    },
    enemyWaves: isFinale
      ? [
          { enemyType: 'shield', count: 4, spawnPattern: 'split', delayMs: 1100 },
          { enemyType: 'sniper', count: 5, spawnPattern: 'circle', delayMs: 1450 },
          { enemyType: pressure ? 'charger' : 'swarm', count: 12, spawnPattern: 'left_right', delayMs: 900 },
        ]
      : [
          { enemyType: pressure ? 'charger' : 'swarm', count: 8, spawnPattern: 'left_right', delayMs: 950 },
          { enemyType: 'tank', count: 3, spawnPattern: 'top_rain', delayMs: 1400 },
          { enemyType: 'sniper', count: 3, spawnPattern: 'split', delayMs: 1900 },
        ],
    boss: {
      enabled: isFinale,
      template: isFinale ? 'hive_core' : 'orbital_titan',
      name: isFinale ? 'The Earth-Eater Maw' : 'Relay Shadow',
      phases: isFinale ? ['drone_summon', 'laser_sweep', 'gravity_pulse'] : ['laser_sweep'],
      weakness: isFinale ? 'weak_point' : 'spread_fire',
      runtime: {
        health: isFinale ? 94 : 72,
        attackCadenceMs: isFinale ? 3600 : 4000,
        telegraphMs: isFinale ? 1250 : 1100,
        weakPointWindowMs: isFinale ? 2400 : 1800,
        spawnDelayMs: isFinale ? 3400 : 5200,
      },
    },
    powerUps: [
      { name: 'Starmate Pulse', effect: 'shield_boost', rarity: 'rare' },
      { name: 'Orbit Splitter', effect: 'split_shot', rarity: 'common' },
      { name: 'Earthfire Tempo', effect: 'fire_rate', rarity: isFinale ? 'epic' : 'rare' },
    ],
    alienWiki: {
      entityName: isFinale ? 'The Earth-Eater Maw' : 'Relay Shadow',
      entityType: isFinale ? 'boss' : 'enemy',
      threatLevel: isFinale ? 'extreme' : 'medium',
      behavior: isFinale
        ? 'A breach core that calls drones, opens beam lanes, and punishes still pilots.'
        : 'A relay parasite that hides inside wreckage and sends chargers through side lanes.',
      weakness: isFinale ? 'Hit the marked core after each warning pulse.' : 'Break the side pressure with spread fire.',
      commanderAdvice: isFinale
        ? 'Captain, wait for the warning flash, then burn the center.'
        : 'Keep the ship moving. The relay only wins if you stare at one lane.',
      lore: isFinale
        ? 'Earth Command calls it a living siege engine grown around a dead orbital gate.'
        : 'These shadows learned to mimic Earth relay pings before the first breach.',
    },
    hazards: {
      asteroids: {
        enabled: true,
        count: isFinale ? 10 : 7,
        speed: isFinale ? 118 : 88,
      },
    },
  }
}
