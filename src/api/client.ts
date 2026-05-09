import {
  IntroPlanSchema,
  StageGenerationResponseSchema,
  SubagentActionResponseSchema,
  type GameMode,
  type IntroPlan,
  type PlayerProfile,
  type StageGenerationResponse,
  type SubagentActionResponse,
  type TelemetrySnapshot,
} from '../shared/schemas'

type ConfigResponse = {
  geminiConfigured: boolean
  geminiModel: string
  codexConfigured: boolean
  directorProvider: string
  blaxelConfigured: boolean
  blaxelWorkspace: string
  blaxelModel: string
  blaxelDebug: boolean
  copilotKitConfigured: boolean
  copilotRuntimeUrl: string
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  })

  const text = await response.text()
  const payload = text ? JSON.parse(text) : {}
  if (!response.ok) {
    throw new Error(payload.error ?? `Request failed: ${response.status}`)
  }
  return payload as T
}

export async function getConfig(): Promise<ConfigResponse> {
  return requestJson<ConfigResponse>('/api/config')
}

export async function generateIntro(seed: string): Promise<IntroPlan> {
  const payload = await requestJson<unknown>('/api/generate-intro', {
    method: 'POST',
    body: JSON.stringify({ seed }),
  })
  return IntroPlanSchema.parse(payload)
}

export async function generateStage(input: {
  playerProfile: PlayerProfile
  currentLevel: number
  mode: GameMode
}): Promise<StageGenerationResponse> {
  const payload = await requestJson<unknown>('/api/generate-stage', {
    method: 'POST',
    body: JSON.stringify(input),
  })
  return StageGenerationResponseSchema.parse(payload)
}

export async function requestSubagentPlan(input: {
  mode: GameMode
  playerProfile: PlayerProfile
  telemetry: TelemetrySnapshot
  currentStageName?: string
}): Promise<SubagentActionResponse> {
  const endpoint =
    input.mode === 'mastermind'
      ? '/api/subagent/mastermind-action'
      : input.mode === 'starmate'
        ? '/api/subagent/starmate-action'
        : '/api/subagent/mode-action'

  const payload = await requestJson<unknown>(endpoint, {
    method: 'POST',
    body: JSON.stringify(input),
  })
  return SubagentActionResponseSchema.parse(payload)
}

export async function checkSubagentHealth() {
  return requestJson<{
    ok: boolean
    configured: boolean
    message?: string
    error?: string
  }>('/api/subagent/health')
}

export async function checkCopilotKitStatus() {
  return requestJson<{
    ok: boolean
    runtimeUrl: string
    provider: string
    mode: string
    a2ui: string
    agents: string[]
  }>('/api/copilotkit/status')
}
