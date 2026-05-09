import { env } from '../config/env'
import {
  GameModeSchema,
  PlayerProfileSchema,
  SubagentPlanSchema,
  TelemetrySnapshotSchema,
  coerceJsonObject,
  type GameMode,
  type PlayerProfile,
  type SubagentPlan,
  type TelemetrySnapshot,
} from '../../src/shared/schemas'

type ChatMessage = {
  role: 'system' | 'user' | 'assistant'
  content: string
}

type BlaxelChatResponse = {
  choices?: Array<{
    message?: {
      content?: string
    }
  }>
}

export class BlaxelSubagentClient {
  isConfigured() {
    return Boolean(env.blaxelApiKey)
  }

  async health() {
    if (!this.isConfigured()) {
      return {
        ok: false,
        configured: false,
        message: 'BLAXEL_API_KEY is not configured',
      }
    }

    const text = await this.chat([
      { role: 'system', content: 'Reply with exactly: VOIDLOOP_BLAXEL_OK' },
      { role: 'user', content: 'Hello!' },
    ])

    const ok = text.trim().includes('VOIDLOOP_BLAXEL_OK')

    return {
      ok,
      configured: true,
      message: ok ? 'VOIDLOOP_BLAXEL_OK' : `Unexpected Blaxel health response: ${text.slice(0, 180)}`,
    }
  }

  async planModeAction(input: {
    mode: GameMode
    playerProfile: PlayerProfile
    telemetry: TelemetrySnapshot
    currentStageName?: string
  }): Promise<SubagentPlan> {
    const mode = GameModeSchema.parse(input.mode)
    const playerProfile = PlayerProfileSchema.parse(input.playerProfile)
    const telemetry = TelemetrySnapshotSchema.parse(input.telemetry)

    const system = [
      'You are the VOIDLOOP runtime subagent.',
      'Return JSON only. No markdown. No code fences.',
      'You may enter as Voidmind in mastermind mode or AlienWiki/Starmate in starmate mode.',
      'Never create unavoidable attacks, spawn directly on the player, or make the player invincible.',
      'Keep every string concise. voiceLine, reason, and fairnessNotes must each be under 180 characters.',
      'Your JSON must match this shape:',
      '{"mode":"neutral|mastermind|starmate","voiceLine":"string","reason":"string","gameEffects":[{"type":"side_pressure|laser_gates|shield_drones|boss_phase_mutation|shield_pulse|weak_point_marker|powerup_recommendation|warning_timing|support_fire|neutralize","intensity":0,"durationMs":0,"payload":{}}],"a2uiSurfaceIntent":{"surfaceId":"string","title":"string","tone":"neutral|danger|support|reward|warning","components":["subagent_alert"]},"fairnessNotes":["string"]}',
    ].join('\n')

    const user = JSON.stringify({
      requestedMode: mode,
      currentStageName: input.currentStageName,
      playerProfile,
      telemetry,
      desiredBehavior:
        mode === 'mastermind'
          ? 'Create a fair counter-plan that visibly pressures the player.'
          : mode === 'starmate'
            ? 'Create a support-plan that helps within game rules.'
            : 'Create a neutral observation update.',
    })

    let lastError: unknown
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const text = await this.chat([
        { role: 'system', content: system },
        {
          role: 'user',
          content: attempt === 0
            ? user
            : `${user}\nPrevious JSON failed validation: ${String(lastError)}\nReturn corrected JSON only. Keep all strings shorter.`,
        },
      ])

      try {
        return SubagentPlanSchema.parse(coerceJsonObject(text))
      } catch (error) {
        lastError = error
      }
    }

    throw lastError instanceof Error ? lastError : new Error('Blaxel output failed validation')
  }

  private async chat(messages: ChatMessage[]): Promise<string> {
    if (!env.blaxelApiKey) {
      throw new Error('BLAXEL_API_KEY is not configured')
    }

    const debug = env.blaxelDebug ? '?debug=true' : ''
    const url = `https://run.blaxel.ai/${env.blaxelWorkspace}/models/${env.blaxelModel}/v1/chat/completions${debug}`
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Blaxel-Workspace': env.blaxelWorkspace,
        'X-Blaxel-Authorization': `Bearer ${env.blaxelApiKey}`,
      },
      body: JSON.stringify({
        messages,
        temperature: 0.45,
      }),
    })

    if (!response.ok) {
      throw new Error(`Blaxel request failed: ${response.status} ${await response.text()}`)
    }

    const json = (await response.json()) as BlaxelChatResponse
    const content = json.choices?.[0]?.message?.content
    if (!content) {
      throw new Error('Blaxel response did not include message content')
    }
    return content
  }
}
