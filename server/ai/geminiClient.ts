import { GoogleGenAI } from '@google/genai'
import { z } from 'zod'
import { env } from '../config/env'
import {
  AlienWikiEntrySchema,
  IntroPlanSchema,
  PlayerProfileSchema,
  PowerUpOptionSchema,
  StagePlanSchema,
  coerceJsonObject,
  type AlienWikiEntry,
  type GameMode,
  type IntroPlan,
  type PlayerProfile,
  type PowerUpOption,
  type StagePlan,
} from '../../src/shared/schemas'

const stringEnum = (values: string[]) => ({ type: 'string', enum: values })

const alienWikiJsonSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    entityName: { type: 'string' },
    entityType: stringEnum(['enemy', 'boss', 'hazard']),
    threatLevel: stringEnum(['low', 'medium', 'high', 'extreme']),
    behavior: { type: 'string' },
    weakness: { type: 'string' },
    commanderAdvice: { type: 'string' },
    lore: { type: 'string' },
  },
  required: ['entityName', 'entityType', 'threatLevel', 'behavior', 'weakness', 'commanderAdvice', 'lore'],
}

const powerUpJsonSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    name: { type: 'string' },
    effect: stringEnum([
      'split_shot',
      'shield_boost',
      'fire_rate',
      'dash_damage',
      'health_leech',
      'orbit_drone',
      'plasma_burst',
      'slow_field',
    ]),
    rarity: stringEnum(['common', 'rare', 'epic']),
    tradeoff: { type: 'string' },
  },
  required: ['name', 'effect', 'rarity'],
}

const stageJsonSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    stageId: { type: 'string' },
    stageNumber: { type: 'integer', minimum: 1, maximum: 9 },
    stageName: { type: 'string' },
    biome: stringEnum(['orbit_ruins', 'solar_wreckage', 'void_nebula', 'asteroid_belt', 'crystal_sector']),
    difficultyBudget: { type: 'number', minimum: 1, maximum: 100 },
    storyBeat: { type: 'string' },
    background: {
      type: 'object',
      additionalProperties: false,
      properties: {
        palette: stringEnum(['blue_neon', 'purple_void', 'orange_solar', 'green_toxic']),
        layers: {
          type: 'array',
          items: stringEnum(['stars', 'planet', 'nebula', 'asteroids', 'debris']),
          minItems: 1,
          maxItems: 4,
        },
      },
      required: ['palette', 'layers'],
    },
    enemyWaves: {
      type: 'array',
      minItems: 1,
      maxItems: 5,
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          enemyType: stringEnum(['swarm', 'tank', 'sniper', 'charger', 'shield']),
          count: { type: 'integer', minimum: 1, maximum: 20 },
          spawnPattern: stringEnum(['left_right', 'circle', 'top_rain', 'spiral', 'split']),
          delayMs: { type: 'integer', minimum: 300, maximum: 5000 },
        },
        required: ['enemyType', 'count', 'spawnPattern', 'delayMs'],
      },
    },
    boss: {
      type: 'object',
      additionalProperties: false,
      properties: {
        enabled: { type: 'boolean' },
        template: stringEnum(['orbital_titan', 'void_serpent', 'laser_fortress', 'hive_core']),
        name: { type: 'string' },
        phases: {
          type: 'array',
          items: stringEnum(['laser_sweep', 'drone_summon', 'gravity_pulse', 'shield_rotate']),
          maxItems: 3,
        },
        weakness: stringEnum(['spread_fire', 'dash_attack', 'close_range', 'weak_point']),
        runtime: {
          type: 'object',
          additionalProperties: false,
          properties: {
            health: { type: 'integer', minimum: 48, maximum: 140 },
            attackCadenceMs: { type: 'integer', minimum: 2600, maximum: 5200 },
            telegraphMs: { type: 'integer', minimum: 900, maximum: 1800 },
            weakPointWindowMs: { type: 'integer', minimum: 1400, maximum: 3000 },
            spawnDelayMs: { type: 'integer', minimum: 1200, maximum: 6500 },
          },
          required: ['health', 'attackCadenceMs', 'telegraphMs', 'weakPointWindowMs', 'spawnDelayMs'],
        },
      },
      required: ['enabled', 'template', 'name', 'phases', 'weakness', 'runtime'],
    },
    powerUps: {
      type: 'array',
      minItems: 3,
      maxItems: 3,
      items: powerUpJsonSchema,
    },
    alienWiki: alienWikiJsonSchema,
    hazards: {
      type: 'object',
      additionalProperties: false,
      properties: {
        asteroids: {
          type: 'object',
          additionalProperties: false,
          properties: {
            enabled: { type: 'boolean' },
            count: { type: 'integer', minimum: 0, maximum: 14 },
            speed: { type: 'integer', minimum: 45, maximum: 180 },
          },
          required: ['enabled', 'count', 'speed'],
        },
      },
      required: ['asteroids'],
    },
  },
  required: [
    'stageId',
    'stageNumber',
    'stageName',
    'biome',
    'difficultyBudget',
    'storyBeat',
    'background',
    'enemyWaves',
    'boss',
    'powerUps',
    'alienWiki',
    'hazards',
  ],
}

const introJsonSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    planetName: { type: 'string' },
    commanderName: { type: 'string' },
    enemyFaction: { type: 'string' },
    introDialogue: {
      type: 'array',
      items: { type: 'string' },
      minItems: 3,
      maxItems: 5,
    },
    firstEnemy: alienWikiJsonSchema,
    missionTitle: { type: 'string' },
  },
  required: ['planetName', 'commanderName', 'enemyFaction', 'introDialogue', 'firstEnemy', 'missionTitle'],
}

const powerUpsJsonSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    powerUps: {
      type: 'array',
      items: powerUpJsonSchema,
      minItems: 3,
      maxItems: 3,
    },
  },
  required: ['powerUps'],
}

export class GeminiGameDirectorClient {
  private readonly ai: GoogleGenAI | null

  constructor() {
    this.ai = env.geminiApiKey ? new GoogleGenAI({ apiKey: env.geminiApiKey }) : null
  }

  isConfigured() {
    return Boolean(this.ai)
  }

  async generateIntro(seed = 'voidloop'): Promise<IntroPlan> {
    return this.generateStructured(
      [
        'You are the VOIDLOOP Game Director.',
        'Generate only JSON for a short pixel-space intro.',
        'Commander Astra must ask for the pilot codename and introduce a first enemy.',
        `Seed: ${seed}`,
      ].join('\n'),
      introJsonSchema,
      IntroPlanSchema,
    )
  }

  async generateStage(params: {
    playerProfile: PlayerProfile
    currentLevel: number
    mode: GameMode
  }): Promise<StagePlan> {
    return this.generateStructured(
      [
        'You are the VOIDLOOP Game Director.',
        'Generate only valid JSON for the next stage. Do not generate code.',
        'Use fair, readable, arcade shooter rules. No unavoidable attacks.',
        'The stage must adapt to the player profile and current mode.',
        'Keep all prose fields concise: one sentence each, under 180 characters.',
        'Boss design rule: boss phases must be readable as warning -> attack -> recovery, never instant damage.',
        'Boss runtime rule: health should be killable in under 75 seconds; prefer 80-105 HP for the finale, telegraphMs 1100-1500, weakPointWindowMs 2000-2600.',
        'Hazard rule: include asteroid hazards as readable drifting obstacles; keep count fair and never more than 10 during boss stages.',
        'When boss.enabled is true, alienWiki.entityName must match boss.name and alienWiki.entityType must be boss.',
        params.currentLevel + 1 >= 3
          ? 'This is the demo finale: boss.enabled must be true, template should be hive_core, weakness should be weak_point, and phases should include laser_sweep plus drone_summon or gravity_pulse.'
          : 'This is a mid-run stage: boss.enabled may be false unless the profile strongly calls for one.',
        `Current level: ${params.currentLevel}`,
        `Next stage number: ${params.currentLevel + 1}`,
        `Mode: ${params.mode}`,
        `Player profile: ${JSON.stringify(PlayerProfileSchema.parse(params.playerProfile))}`,
      ].join('\n'),
      stageJsonSchema,
      StagePlanSchema,
    )
  }

  async generateAlienWiki(input: unknown): Promise<AlienWikiEntry> {
    return this.generateStructured(
      [
        'Generate only JSON for a VOIDLOOP AlienWiki entry.',
        'Keep it short, useful in combat, and game-like.',
        'Every prose field must be one sentence under 180 characters.',
        `Entity context: ${JSON.stringify(input)}`,
      ].join('\n'),
      alienWikiJsonSchema,
      AlienWikiEntrySchema,
    )
  }

  async generatePowerUps(input: unknown): Promise<PowerUpOption[]> {
    const response = await this.generateStructured(
      [
        'Generate exactly three VOIDLOOP power-up cards as JSON.',
        'Effects must come from the approved enum. Names should be punchy and readable.',
        'Keep tradeoffs under 80 characters.',
        `Context: ${JSON.stringify(input)}`,
      ].join('\n'),
      powerUpsJsonSchema,
      z.object({ powerUps: z.array(PowerUpOptionSchema).length(3) }),
    )
    return response.powerUps
  }

  private async generateStructured<TSchema extends z.ZodTypeAny>(
    prompt: string,
    responseJsonSchema: unknown,
    schema: TSchema,
  ): Promise<z.infer<TSchema>> {
    if (!this.ai) {
      throw new Error('GEMINI_API_KEY is not configured')
    }

    let lastError: unknown
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const response = await this.ai.models.generateContent({
        model: env.geminiModel,
        contents: attempt === 0 ? prompt : `${prompt}\nPrevious output failed validation: ${String(lastError)}\nReturn corrected JSON only.`,
        config: {
          responseMimeType: 'application/json',
          responseJsonSchema,
          temperature: 0.65,
        },
      })

      try {
        return schema.parse(coerceJsonObject(response.text ?? '{}'))
      } catch (error) {
        lastError = error
      }
    }

    throw lastError instanceof Error ? lastError : new Error('Gemini output failed validation')
  }
}
