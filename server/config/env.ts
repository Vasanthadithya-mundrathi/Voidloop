import dotenv from 'dotenv'

dotenv.config({ override: true })

export const env = {
  port: Number(process.env.PORT ?? 8787),
  directorProvider: process.env.DIRECTOR_PROVIDER ?? 'codex',
  geminiApiKey: process.env.GEMINI_API_KEY ?? '',
  geminiModel: process.env.GEMINI_MODEL ?? 'gemini-3.1-flash-lite',
  codexDirectorEnabled: (process.env.CODEX_DIRECTOR_ENABLED ?? 'true') === 'true',
  codexCommand: process.env.CODEX_COMMAND ?? 'codex',
  codexModel: process.env.CODEX_MODEL ?? '',
  codexTimeoutMs: Number(process.env.CODEX_TIMEOUT_MS ?? 55000),
  blaxelApiKey: process.env.BLAXEL_API_KEY ?? '',
  blaxelWorkspace: process.env.BLAXEL_WORKSPACE ?? 'vasanthfeb13',
  blaxelModel: process.env.BLAXEL_MODEL ?? 'sandbox-openai',
  blaxelDebug: (process.env.BLAXEL_DEBUG ?? 'true') === 'true',
  copilotRuntimeUrl: process.env.COPILOT_RUNTIME_URL ?? '/api/copilotkit',
}

export function publicConfig() {
  return {
    geminiConfigured: Boolean(env.geminiApiKey),
    geminiModel: env.geminiModel,
    codexConfigured: env.codexDirectorEnabled,
    directorProvider: env.directorProvider,
    blaxelConfigured: Boolean(env.blaxelApiKey),
    blaxelWorkspace: env.blaxelWorkspace,
    blaxelModel: env.blaxelModel,
    blaxelDebug: env.blaxelDebug,
    copilotKitConfigured: true,
    copilotRuntimeUrl: env.copilotRuntimeUrl,
  }
}
