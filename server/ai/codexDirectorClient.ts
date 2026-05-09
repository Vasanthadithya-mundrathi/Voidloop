import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { env } from '../config/env'
import { createLocalStagePlan } from './localStageFactory'
import {
  PlayerProfileSchema,
  StagePlanSchema,
  coerceJsonObject,
  type GameMode,
  type PlayerProfile,
  type StagePlan,
} from '../../src/shared/schemas'

const schemaPath = fileURLToPath(new URL('./codexStage.schema.json', import.meta.url))

export class CodexDirectorClient {
  isConfigured() {
    return env.codexDirectorEnabled && Boolean(env.codexCommand)
  }

  async generateStage(input: {
    playerProfile: PlayerProfile
    currentLevel: number
    mode: GameMode
  }): Promise<StagePlan> {
    if (!this.isConfigured()) {
      throw new Error('Codex director is not enabled')
    }

    const playerProfile = PlayerProfileSchema.parse(input.playerProfile)
    const nextStageNumber = Math.min(input.currentLevel + 1, 3)
    const prompt = [
      'You are the VOIDLOOP local Codex Game Director.',
      'You are running headless for a live hackathon demo. Generate JSON only.',
      'Do not edit files. Do not run shell commands. Do not explain anything.',
      'Generate one stage plan for an existing Phaser space shooter.',
      'The story voice is clear ship comms from Earth Command, Commander Astra, Starmate, or Voidmind.',
      'The player defends Earth orbit. Keep dialogue short, cinematic, and readable.',
      'Fairness rules: no unavoidable attacks, no enemy spawn on the player, boss attacks need warning.',
      'Boss phases are interpreted by Phaser as warning -> attack -> recovery. Pick readable phase names from the schema.',
      'Boss runtime should be killable for a demo: finale health 80-105, telegraph 1100-1500ms, weak point window 2000-2600ms.',
      'Hazards must include readable asteroid drift, but keep it fair during boss fights.',
      'Approved gameplay values are enforced by the JSON schema.',
      'Each powerUp must include tradeoff. Use an empty string when there is no tradeoff.',
      'boss.name must always be a non-empty string, even when boss.enabled is false.',
      `Current level: ${input.currentLevel}`,
      `Next stage number: ${nextStageNumber}`,
      `Current mode: ${input.mode}`,
      nextStageNumber >= 3
        ? 'This must be the finale. boss.enabled must be true, template should be hive_core, weakness should be weak_point, and boss.phases should contain laser_sweep plus drone_summon or gravity_pulse.'
        : 'This is a middle stage. boss.enabled should normally be false.',
      `Player profile: ${JSON.stringify(playerProfile)}`,
    ].join('\n')

    try {
      return await this.runCodex(prompt)
    } catch (error) {
      console.warn(`Codex director failed; using local stage plan: ${error instanceof Error ? error.message : String(error)}`)
      return createLocalStagePlan(input)
    }
  }

  private async runCodex(prompt: string): Promise<StagePlan> {
    const tempDir = await mkdtemp(path.join(tmpdir(), 'voidloop-codex-'))
    const outputPath = path.join(tempDir, 'stage.json')
    const args = [
      'exec',
      '--sandbox',
      'read-only',
      '--cd',
      process.cwd(),
      '--skip-git-repo-check',
      '--ephemeral',
      '--output-schema',
      schemaPath,
      '-o',
      outputPath,
    ]

    if (env.codexModel) {
      args.push('--model', env.codexModel)
    }
    args.push('-')

    try {
      await runProcess(env.codexCommand, args, prompt, env.codexTimeoutMs)
      const raw = await readFile(outputPath, 'utf8')
      return StagePlanSchema.parse(normalizeStageCandidate(coerceJsonObject(raw)))
    } finally {
      await rm(tempDir, { recursive: true, force: true })
    }
  }
}

function normalizeStageCandidate(value: unknown): unknown {
  if (!value || typeof value !== 'object') return value
  const candidate = value as Record<string, unknown>
  const boss = candidate.boss
  if (boss && typeof boss === 'object') {
    const bossRecord = boss as Record<string, unknown>
    if (typeof bossRecord.name !== 'string' || bossRecord.name.trim().length === 0) {
      bossRecord.name = bossRecord.enabled === true ? 'The Breach Maw' : 'No Boss Signal'
    }
  }
  return candidate
}

function runProcess(command: string, args: string[], input: string, timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: process.cwd(),
      stdio: ['pipe', 'pipe', 'pipe'],
    })

    let stdout = ''
    let stderr = ''
    const timer = setTimeout(() => {
      child.kill('SIGTERM')
      reject(new Error(`Codex director timed out after ${timeoutMs}ms`))
    }, timeoutMs)

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString()
    })
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString()
    })
    child.on('error', (error) => {
      clearTimeout(timer)
      reject(error)
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      if (code === 0) {
        resolve()
      } else {
        reject(new Error(`Codex exited with ${code}: ${stderr || stdout}`))
      }
    })

    child.stdin.end(input)
  })
}
