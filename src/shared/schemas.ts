import { z } from 'zod'

export const GameModeSchema = z.enum(['neutral', 'mastermind', 'starmate'])
export type GameMode = z.infer<typeof GameModeSchema>

export const EnemyTypeSchema = z.enum([
  'swarm',
  'tank',
  'sniper',
  'charger',
  'shield',
])
export type EnemyType = z.infer<typeof EnemyTypeSchema>

export const PowerUpEffectSchema = z.enum([
  'split_shot',
  'shield_boost',
  'fire_rate',
  'dash_damage',
  'health_leech',
  'orbit_drone',
  'plasma_burst',
  'slow_field',
])
export type PowerUpEffect = z.infer<typeof PowerUpEffectSchema>

export const PlayerProfileSchema = z.object({
  accuracy: z.number().min(0).max(1),
  damageTaken: z.number().min(0),
  movementBias: z.enum(['vertical', 'horizontal', 'balanced', 'stationary']),
  aggression: z.enum(['low', 'medium', 'high']),
  weakness: z.enum(['swarm', 'tank', 'sniper', 'boss_burst', 'hazards', 'side_pressure']),
  preferredUpgrade: z.enum(['damage', 'fire_rate', 'shield', 'speed', 'utility']),
  recommendation: z.string().max(220),
})
export type PlayerProfile = z.infer<typeof PlayerProfileSchema>

export const TelemetrySnapshotSchema = z.object({
  shotsFired: z.number().int().min(0),
  shotsHit: z.number().int().min(0),
  damageTaken: z.number().min(0),
  kills: z.number().int().min(0),
  timeSurvived: z.number().min(0),
  movementUp: z.number().min(0),
  movementDown: z.number().min(0),
  movementLeft: z.number().min(0),
  movementRight: z.number().min(0),
  powerUpsChosen: z.array(PowerUpEffectSchema).max(12),
})
export type TelemetrySnapshot = z.infer<typeof TelemetrySnapshotSchema>

export const AlienWikiEntrySchema = z.object({
  entityName: z.string().min(1).max(48),
  entityType: z.enum(['enemy', 'boss', 'hazard']),
  threatLevel: z.enum(['low', 'medium', 'high', 'extreme']),
  behavior: z.string().min(1).max(320),
  weakness: z.string().min(1).max(240),
  commanderAdvice: z.string().min(1).max(280),
  lore: z.string().min(1).max(360),
})
export type AlienWikiEntry = z.infer<typeof AlienWikiEntrySchema>

export const PowerUpOptionSchema = z.object({
  name: z.string().min(1).max(32),
  effect: PowerUpEffectSchema,
  rarity: z.enum(['common', 'rare', 'epic']),
  tradeoff: z.string().max(90).optional(),
})
export type PowerUpOption = z.infer<typeof PowerUpOptionSchema>

export const BossRuntimeSchema = z.object({
  health: z.number().int().min(48).max(140),
  attackCadenceMs: z.number().int().min(2600).max(5200),
  telegraphMs: z.number().int().min(900).max(1800),
  weakPointWindowMs: z.number().int().min(1400).max(3000),
  spawnDelayMs: z.number().int().min(1200).max(6500),
})
export type BossRuntime = z.infer<typeof BossRuntimeSchema>

export const HazardPlanSchema = z.object({
  asteroids: z.object({
    enabled: z.boolean(),
    count: z.number().int().min(0).max(14),
    speed: z.number().int().min(45).max(180),
  }),
})
export type HazardPlan = z.infer<typeof HazardPlanSchema>

export const StagePlanSchema = z.object({
  stageId: z.string().min(1).max(40),
  stageNumber: z.number().int().min(1).max(9),
  stageName: z.string().min(1).max(48),
  biome: z.enum([
    'orbit_ruins',
    'solar_wreckage',
    'void_nebula',
    'asteroid_belt',
    'crystal_sector',
  ]),
  difficultyBudget: z.number().min(1).max(100),
  storyBeat: z.string().min(1).max(260),
  background: z.object({
    palette: z.enum(['blue_neon', 'purple_void', 'orange_solar', 'green_toxic']),
    layers: z.array(z.enum(['stars', 'planet', 'nebula', 'asteroids', 'debris'])).min(1).max(4),
  }),
  enemyWaves: z.array(
    z.object({
      enemyType: EnemyTypeSchema,
      count: z.number().int().min(1).max(20),
      spawnPattern: z.enum(['left_right', 'circle', 'top_rain', 'spiral', 'split']),
      delayMs: z.number().int().min(300).max(5000),
    }),
  ).min(1).max(5),
  boss: z.object({
    enabled: z.boolean(),
    template: z.enum(['orbital_titan', 'void_serpent', 'laser_fortress', 'hive_core']),
    name: z.string().min(1).max(40),
    phases: z.array(z.enum(['laser_sweep', 'drone_summon', 'gravity_pulse', 'shield_rotate'])).max(3),
    weakness: z.enum(['spread_fire', 'dash_attack', 'close_range', 'weak_point']),
    runtime: BossRuntimeSchema.optional(),
  }),
  powerUps: z.array(PowerUpOptionSchema).length(3),
  alienWiki: AlienWikiEntrySchema,
  hazards: HazardPlanSchema.optional(),
})
export type StagePlan = z.infer<typeof StagePlanSchema>

export const IntroPlanSchema = z.object({
  planetName: z.string().min(1).max(36),
  commanderName: z.string().min(1).max(36),
  enemyFaction: z.string().min(1).max(42),
  introDialogue: z.array(z.string().min(1).max(180)).min(3).max(5),
  firstEnemy: AlienWikiEntrySchema,
  missionTitle: z.string().min(1).max(48),
})
export type IntroPlan = z.infer<typeof IntroPlanSchema>

export const GameEffectSchema = z.object({
  type: z.enum([
    'side_pressure',
    'laser_gates',
    'shield_drones',
    'boss_phase_mutation',
    'shield_pulse',
    'weak_point_marker',
    'powerup_recommendation',
    'warning_timing',
    'support_fire',
    'orbit_drone',
    'plasma_burst',
    'slow_field',
    'split_shot_ready',
    'fire_rate_ready',
    'neutralize',
  ]),
  intensity: z.number().min(0).max(3),
  durationMs: z.number().int().min(0).max(20000),
  payload: z.record(z.string(), z.unknown()).optional(),
})
export type GameEffect = z.infer<typeof GameEffectSchema>

export const A2UISurfaceIntentSchema = z.object({
  surfaceId: z.string().min(1).max(48),
  title: z.string().min(1).max(80),
  tone: z.enum(['neutral', 'danger', 'support', 'reward', 'warning']),
  components: z.array(z.enum([
    'mission_intro',
    'alienwiki_card',
    'powerup_cards',
    'mode_switch',
    'stage_preview',
    'boss_warning',
    'subagent_alert',
  ])).min(1).max(4),
})
export type A2UISurfaceIntent = z.infer<typeof A2UISurfaceIntentSchema>

export const SubagentPlanSchema = z.object({
  mode: GameModeSchema,
  voiceLine: z.string().min(1).max(220),
  reason: z.string().min(1).max(220),
  gameEffects: z.array(GameEffectSchema).min(1).max(4),
  a2uiSurfaceIntent: A2UISurfaceIntentSchema,
  fairnessNotes: z.array(z.string().min(1).max(280)).min(1).max(4),
})
export type SubagentPlan = z.infer<typeof SubagentPlanSchema>

export const BoundStringSchema = z.union([
  z.object({ literalString: z.string() }),
  z.object({ path: z.string() }),
])
export type BoundString = z.infer<typeof BoundStringSchema>

export const A2UIComponentSchema = z.union([
  z.object({
    id: z.string(),
    component: z.object({
      Card: z.object({ child: z.string(), tone: z.string().optional() }),
    }),
  }),
  z.object({
    id: z.string(),
    component: z.object({
      Column: z.object({
        children: z.object({ explicitList: z.array(z.string()) }),
      }),
    }),
  }),
  z.object({
    id: z.string(),
    component: z.object({
      Row: z.object({
        children: z.object({ explicitList: z.array(z.string()) }),
      }),
    }),
  }),
  z.object({
    id: z.string(),
    component: z.object({
      Text: z.object({
        text: BoundStringSchema,
        usageHint: z.enum(['h1', 'h2', 'h3', 'body', 'caption']).optional(),
      }),
    }),
  }),
  z.object({
    id: z.string(),
    component: z.object({
      Button: z.object({
        label: BoundStringSchema,
        action: z.object({
          name: z.string(),
          context: z.record(z.string(), z.unknown()).optional(),
        }),
        tone: z.string().optional(),
      }),
    }),
  }),
  z.object({
    id: z.string(),
    component: z.object({
      TextInput: z.object({
        label: BoundStringSchema,
        path: z.string(),
        placeholder: z.string().optional(),
        action: z.object({
          name: z.string(),
          context: z.record(z.string(), z.unknown()).optional(),
        }).optional(),
      }),
    }),
  }),
  z.object({
    id: z.string(),
    component: z.object({
      Badge: z.object({ label: BoundStringSchema, tone: z.string().optional() }),
    }),
  }),
  z.object({
    id: z.string(),
    component: z.object({ Divider: z.record(z.string(), z.never()) }),
  }),
])

export type A2UIComponent =
  | { id: string; component: { Card: { child: string; tone?: string } } }
  | { id: string; component: { Column: { children: { explicitList: string[] } } } }
  | { id: string; component: { Row: { children: { explicitList: string[] } } } }
  | { id: string; component: { Text: { text: BoundString; usageHint?: 'h1' | 'h2' | 'h3' | 'body' | 'caption' } } }
  | { id: string; component: { Button: { label: BoundString; action: { name: string; context?: Record<string, unknown> }; tone?: string } } }
  | { id: string; component: { TextInput: { label: BoundString; path: string; placeholder?: string; action?: { name: string; context?: Record<string, unknown> } } } }
  | { id: string; component: { Badge: { label: BoundString; tone?: string } } }
  | { id: string; component: { Divider: Record<string, never> } }

export type A2UIDataEntry = {
  key: string
  valueString?: string
  valueNumber?: number
  valueBoolean?: boolean
  valueMap?: A2UIDataEntry[]
}

export const A2UIDataEntrySchema: z.ZodType<A2UIDataEntry> = z.lazy(() => z.object({
  key: z.string(),
  valueString: z.string().optional(),
  valueNumber: z.number().optional(),
  valueBoolean: z.boolean().optional(),
  valueMap: z.array(A2UIDataEntrySchema).optional(),
}))

export type A2UIMessage =
  | { surfaceUpdate: { surfaceId: string; components: A2UIComponent[] } }
  | { dataModelUpdate: { surfaceId: string; contents: A2UIDataEntry[] } }
  | { beginRendering: { surfaceId: string; root: string; catalogId?: string } }
  | { deleteSurface: { surfaceId: string } }

export const A2UIMessageSchema = z.union([
  z.object({
    surfaceUpdate: z.object({
      surfaceId: z.string(),
      components: z.array(A2UIComponentSchema),
    }),
  }),
  z.object({
    dataModelUpdate: z.object({
      surfaceId: z.string(),
      contents: z.array(A2UIDataEntrySchema),
    }),
  }),
  z.object({
    beginRendering: z.object({
      surfaceId: z.string(),
      root: z.string(),
      catalogId: z.string().optional(),
    }),
  }),
  z.object({
    deleteSurface: z.object({ surfaceId: z.string() }),
  }),
])

export const A2UIMessagesSchema = z.array(A2UIMessageSchema)

export const StageGenerationResponseSchema = z.object({
  stage: StagePlanSchema,
  a2uiMessages: A2UIMessagesSchema,
  source: z.enum(['gemini', 'codex', 'local']).optional(),
})
export type StageGenerationResponse = z.infer<typeof StageGenerationResponseSchema>

export const SubagentActionResponseSchema = z.object({
  plan: SubagentPlanSchema,
  a2uiMessages: A2UIMessagesSchema,
})
export type SubagentActionResponse = z.infer<typeof SubagentActionResponseSchema>

export const ApiErrorSchema = z.object({
  error: z.string(),
  details: z.unknown().optional(),
})
export type ApiError = z.infer<typeof ApiErrorSchema>

export function coerceJsonObject(text: string): unknown {
  const trimmed = text.trim()
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)
  return JSON.parse(fenced ? fenced[1] : trimmed)
}
