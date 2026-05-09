import cors from 'cors'
import express from 'express'
import { BuiltInAgent, CopilotRuntime } from '@copilotkit/runtime/v2'
import { createCopilotEndpointSingleRouteExpress } from '@copilotkit/runtime/v2/express'
import { z } from 'zod'
import { GeminiGameDirectorClient } from './ai/geminiClient'
import { BlaxelSubagentClient } from './ai/blaxelSubagentClient'
import { CodexDirectorClient } from './ai/codexDirectorClient'
import { createLocalStagePlan } from './ai/localStageFactory'
import { env, publicConfig } from './config/env'
import { stagePreviewSurface, subagentAlertSurface } from '../src/a2ui/surfaces'
import {
  A2UIMessagesSchema,
  GameModeSchema,
  PlayerProfileSchema,
  StagePlanSchema,
  SubagentPlanSchema,
  TelemetrySnapshotSchema,
  type StagePlan,
} from '../src/shared/schemas'

const app = express()
const gemini = new GeminiGameDirectorClient()
const blaxel = new BlaxelSubagentClient()
const codexDirector = new CodexDirectorClient()
const copilotRuntime = new CopilotRuntime({
  agents: {
    default: new BuiltInAgent({
      model: 'google/gemini-2.5-flash-lite',
      apiKey: env.geminiApiKey || undefined,
      maxSteps: 1,
      temperature: 0.35,
      prompt: [
        'You are the VOIDLOOP judge/debug CopilotKit agent.',
        'Keep responses short and explain only observable AI/game activity.',
        'Do not claim to control gameplay unless the user uses the in-game Starmate/Voidmind button.',
        'The real gameplay loop uses Phaser, Zustand, Gemini structured stage JSON, Blaxel subagent JSON, and A2UI surfaces.',
      ].join('\n'),
    }),
  },
  openGenerativeUI: true,
  a2ui: { injectA2UITool: false },
})

app.use(cors())
app.use(express.json({ limit: '1mb' }))

const StageRequestSchema = z.object({
  playerProfile: PlayerProfileSchema,
  currentLevel: z.number().int().min(1).max(8),
  mode: GameModeSchema,
})
type StageRequest = z.infer<typeof StageRequestSchema>

const SubagentRequestSchema = z.object({
  mode: GameModeSchema,
  playerProfile: PlayerProfileSchema,
  telemetry: TelemetrySnapshotSchema,
  currentStageName: z.string().optional(),
})

function asyncRoute<TRequest, TResponse>(
  handler: (body: TRequest) => Promise<TResponse>,
) {
  return async (request: express.Request, response: express.Response) => {
    try {
      response.json(await handler(request.body as TRequest))
    } catch (error) {
      const status = error instanceof Error && error.message.includes('not configured') ? 503 : 400
      response.status(status).json({
        error: error instanceof Error ? error.message : 'Unknown server error',
      })
    }
  }
}

function enforceStageContract(stage: StagePlan, request: StageRequest): StagePlan {
  const nextStageNumber = Math.min(request.currentLevel + 1, 3)
  const candidate: StagePlan = structuredClone(stage)
  candidate.stageNumber = nextStageNumber

  candidate.hazards ??= {
    asteroids: {
      enabled: true,
      count: nextStageNumber >= 3 ? 9 : 6,
      speed: nextStageNumber >= 3 ? 112 : 84,
    },
  }

  if (nextStageNumber >= 3) {
    candidate.boss.enabled = true
    candidate.boss.template = 'hive_core'
    candidate.boss.weakness = 'weak_point'
    candidate.difficultyBudget = Math.max(candidate.difficultyBudget, 54)
    candidate.boss.runtime = {
      health: Math.min(candidate.boss.runtime?.health ?? 94, 108),
      attackCadenceMs: candidate.boss.runtime?.attackCadenceMs ?? 3600,
      telegraphMs: candidate.boss.runtime?.telegraphMs ?? 1250,
      weakPointWindowMs: candidate.boss.runtime?.weakPointWindowMs ?? 2350,
      spawnDelayMs: candidate.boss.runtime?.spawnDelayMs ?? 3400,
    }
    candidate.hazards.asteroids.count = Math.min(candidate.hazards.asteroids.count, 10)
    candidate.hazards.asteroids.speed = Math.min(candidate.hazards.asteroids.speed, 130)
    if (candidate.boss.phases.length < 2) {
      candidate.boss.phases = ['drone_summon', 'laser_sweep', 'gravity_pulse'] satisfies StagePlan['boss']['phases']
    }
    if (!candidate.boss.phases.includes('laser_sweep')) {
      candidate.boss.phases = [candidate.boss.phases[0] ?? 'drone_summon', 'laser_sweep', 'gravity_pulse'].slice(0, 3) as StagePlan['boss']['phases']
    }
  }

  if (candidate.boss.enabled) {
    candidate.boss.runtime ??= {
      health: 82,
      attackCadenceMs: 3900,
      telegraphMs: 1150,
      weakPointWindowMs: 1900,
      spawnDelayMs: 4800,
    }
    candidate.alienWiki.entityName = candidate.boss.name
    candidate.alienWiki.entityType = 'boss'
    candidate.alienWiki.threatLevel = nextStageNumber >= 3 ? 'extreme' : candidate.alienWiki.threatLevel
    candidate.alienWiki.weakness = candidate.alienWiki.weakness || `Exploit ${candidate.boss.weakness.replaceAll('_', ' ')} windows.`
  }

  return StagePlanSchema.parse(candidate)
}

app.get('/api/config', (_request, response) => {
  response.json(publicConfig())
})

app.get('/api/copilotkit/status', (_request, response) => {
  response.json({
    ok: true,
    runtimeUrl: '/api/copilotkit',
    provider: 'CopilotKitProvider',
    mode: 'debug-only',
    a2ui: 'fixed-schema surfaces',
    agents: ['default'],
  })
})

app.post('/api/generate-intro', asyncRoute(async (body: { seed?: string }) => {
  return gemini.generateIntro(body.seed)
}))

app.post('/api/generate-stage', asyncRoute(async (body: unknown) => {
  const request = StageRequestSchema.parse(body)
  let stage
  let source: 'gemini' | 'codex' | 'local' = 'local'
  if (env.directorProvider === 'gemini') {
    try {
      stage = await gemini.generateStage(request)
      source = 'gemini'
    } catch (error) {
      console.warn(`Gemini director failed; trying Codex/local fallback: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  if (!stage && codexDirector.isConfigured()) {
    stage = await codexDirector.generateStage(request)
    source = 'codex'
  }

  if (!stage && gemini.isConfigured()) {
    stage = await gemini.generateStage(request)
    source = 'gemini'
  }

  if (!stage) {
    stage = createLocalStagePlan(request)
    source = 'local'
  }

  const parsedStage = enforceStageContract(StagePlanSchema.parse(stage), request)
  return {
    stage: parsedStage,
    source,
    a2uiMessages: A2UIMessagesSchema.parse(stagePreviewSurface(parsedStage, request.playerProfile, source)),
  }
}))

app.post('/api/generate-stage-legacy', asyncRoute(async (body: unknown) => {
  const request = StageRequestSchema.parse(body)
  if (env.directorProvider === 'gemini') {
    try {
      return enforceStageContract(await gemini.generateStage(request), request)
    } catch (error) {
      console.warn(`Gemini director failed; trying Codex/local fallback: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  if (codexDirector.isConfigured()) {
    return enforceStageContract(await codexDirector.generateStage(request), request)
  }

  if (gemini.isConfigured()) {
    return enforceStageContract(await gemini.generateStage(request), request)
  }

  return enforceStageContract(createLocalStagePlan(request), request)
}))

app.post('/api/generate-alienwiki', asyncRoute(async (body: unknown) => {
  return gemini.generateAlienWiki(body)
}))

app.post('/api/generate-powerups', asyncRoute(async (body: unknown) => {
  return { powerUps: await gemini.generatePowerUps(body) }
}))

app.get('/api/subagent/health', async (_request, response) => {
  try {
    response.json(await blaxel.health())
  } catch (error) {
    response.status(502).json({
      ok: false,
      configured: blaxel.isConfigured(),
      error: error instanceof Error ? error.message : 'Blaxel health check failed',
    })
  }
})

app.post('/api/subagent/mode-action', asyncRoute(async (body: unknown) => {
  const plan = SubagentPlanSchema.parse(await blaxel.planModeAction(SubagentRequestSchema.parse(body)))
  return {
    plan,
    a2uiMessages: A2UIMessagesSchema.parse(subagentAlertSurface(plan, null)),
  }
}))

app.post('/api/subagent/mastermind-action', asyncRoute(async (body: unknown) => {
  const request = SubagentRequestSchema.parse({ ...(body as object), mode: 'mastermind' })
  const plan = SubagentPlanSchema.parse(await blaxel.planModeAction(request))
  return {
    plan,
    a2uiMessages: A2UIMessagesSchema.parse(subagentAlertSurface(plan, null)),
  }
}))

app.post('/api/subagent/starmate-action', asyncRoute(async (body: unknown) => {
  const request = SubagentRequestSchema.parse({ ...(body as object), mode: 'starmate' })
  const plan = SubagentPlanSchema.parse(await blaxel.planModeAction(request))
  return {
    plan,
    a2uiMessages: A2UIMessagesSchema.parse(subagentAlertSurface(plan, null)),
  }
}))

app.use(createCopilotEndpointSingleRouteExpress({
  runtime: copilotRuntime,
  basePath: '/api/copilotkit',
}))

app.listen(env.port, () => {
  console.log(`VOIDLOOP backend listening on http://localhost:${env.port}`)
  console.log(`Director provider: ${env.directorProvider}`)
  console.log(`Codex director enabled: ${codexDirector.isConfigured() ? 'yes' : 'no'}`)
  console.log(`Gemini configured: ${gemini.isConfigured() ? 'yes' : 'no'}`)
  console.log(`Blaxel configured: ${blaxel.isConfigured() ? 'yes' : 'no'}`)
})
