import { create } from 'zustand'
import { analyzePlayer } from '../game/content/playerAnalyzer'
import { seedIntro, stageOne } from '../game/content/seedContent'
import type {
  A2UIMessage,
  AlienWikiEntry,
  GameEffect,
  GameMode,
  IntroPlan,
  PlayerProfile,
  PowerUpEffect,
  PowerUpOption,
  StagePlan,
  SubagentPlan,
  TelemetrySnapshot,
} from '../shared/schemas'

type GamePhase = 'intro' | 'combat' | 'transition' | 'victory' | 'defeat'
type DirectorStatus = 'idle' | 'generating' | 'ready' | 'error'
const messageLimit = 10

const emptyTelemetry: TelemetrySnapshot = {
  shotsFired: 0,
  shotsHit: 0,
  damageTaken: 0,
  kills: 0,
  timeSurvived: 0,
  movementUp: 0,
  movementDown: 0,
  movementLeft: 0,
  movementRight: 0,
  powerUpsChosen: [],
}

export type VoidloopState = {
  codename: string
  intro: IntroPlan
  activeStage: StagePlan
  nextStage: StagePlan | null
  mode: GameMode
  phase: GamePhase
  directorStatus: DirectorStatus
  directorError: string | null
  subagentStatus: DirectorStatus
  subagentError: string | null
  telemetry: TelemetrySnapshot
  playerProfile: PlayerProfile
  selectedPowerUps: PowerUpOption[]
  latestAlienWiki: AlienWikiEntry
  latestSubagentPlan: SubagentPlan | null
  latestStageA2UI: A2UIMessage[]
  latestSubagentA2UI: A2UIMessage[]
  pendingEffects: GameEffect[]
  aiMessages: AiMessage[]
  stageVersion: number
  gameMessage: string
  config: {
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
  } | null
  setConfig: (config: VoidloopState['config']) => void
  setIntro: (intro: IntroPlan) => void
  confirmCodename: (codename: string) => void
  setDirectorStatus: (status: DirectorStatus, error?: string | null) => void
  setSubagentStatus: (status: DirectorStatus, error?: string | null) => void
  setNextStage: (stage: StagePlan, a2uiMessages?: A2UIMessage[], source?: string) => void
  activateNextStage: () => void
  setActiveStage: (stage: StagePlan) => void
  setMode: (mode: GameMode) => void
  setSubagentPlan: (plan: SubagentPlan, a2uiMessages?: A2UIMessage[]) => void
  choosePowerUp: (powerUp: PowerUpOption) => void
  updateTelemetry: (telemetry: TelemetrySnapshot) => void
  appendAiMessage: (message: Omit<AiMessage, 'id'>) => void
  consumeEffects: () => GameEffect[]
  setGameMessage: (message: string) => void
  resetRun: () => void
}

export type AiMessage = {
  id: string
  speaker: 'Earth Command' | 'Astra' | 'Game Director' | 'Starmate' | 'Voidmind' | 'AlienWiki' | 'System'
  text: string
  tone: 'neutral' | 'support' | 'danger' | 'system'
}

function messageId() {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `msg-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

function normalizedMessage(message: Pick<AiMessage, 'speaker' | 'text'>) {
  return `${message.speaker}:${message.text.replace(/\s+/g, ' ').trim().toLowerCase()}`
}

function appendMessage(messages: AiMessage[], message: Omit<AiMessage, 'id'>) {
  const key = normalizedMessage(message)
  if (messages.slice(-8).some((item) => normalizedMessage(item) === key)) {
    return messages
  }
  return [
    ...messages,
    {
      ...message,
      id: messageId(),
    },
  ].slice(-messageLimit)
}

function appendMessages(messages: AiMessage[], nextMessages: Omit<AiMessage, 'id'>[]) {
  return nextMessages.reduce((feed, message) => appendMessage(feed, message), messages)
}

export const useGameStore = create<VoidloopState>((set, get) => ({
  codename: '',
  intro: seedIntro,
  activeStage: stageOne,
  nextStage: null,
  mode: 'neutral',
  phase: 'intro',
  directorStatus: 'idle',
  directorError: null,
  subagentStatus: 'idle',
  subagentError: null,
  telemetry: emptyTelemetry,
  playerProfile: analyzePlayer(emptyTelemetry),
  selectedPowerUps: [],
  latestAlienWiki: stageOne.alienWiki,
  latestSubagentPlan: null,
  latestStageA2UI: [],
  latestSubagentA2UI: [],
  pendingEffects: [],
  aiMessages: [
    {
      id: 'seed-1',
      speaker: 'Earth Command',
      text: 'Pilot signal acquired. Enter your codename in the cockpit console and hold for Astra.',
      tone: 'support',
    },
    {
      id: 'seed-2',
      speaker: 'Game Director',
      text: 'Director online. I will summarize what I observe: aim, movement, damage, and upgrade choices.',
      tone: 'system',
    },
  ],
  stageVersion: 1,
  gameMessage: 'Astra is waiting for your codename.',
  config: null,
  setConfig: (config) => set({ config }),
  setIntro: (intro) => set({ intro, latestAlienWiki: intro.firstEnemy }),
  confirmCodename: (codename) =>
    set({
      codename: codename.trim() || 'Nova',
      phase: 'combat',
      gameMessage: `Codename confirmed: Captain ${codename.trim() || 'Nova'}. Hold the defensive line.`,
      aiMessages: appendMessage(get().aiMessages, {
          speaker: 'Astra',
          text: `Codename confirmed: Captain ${codename.trim() || 'Nova'}. Earth is behind you. I am moving ahead for backup; hold the orbit.`,
          tone: 'support',
      }),
    }),
  setDirectorStatus: (directorStatus, directorError = null) => set({ directorStatus, directorError }),
  setSubagentStatus: (subagentStatus, subagentError = null) => set({ subagentStatus, subagentError }),
  setNextStage: (stage, latestStageA2UI = [], source = 'runtime director') =>
    set({
      nextStage: stage,
      directorStatus: 'ready',
      directorError: null,
      latestAlienWiki: stage.alienWiki,
      latestStageA2UI,
      phase: 'transition',
      gameMessage: `Next stage built: ${stage.stageName}`,
      aiMessages: appendMessages(get().aiMessages, [
        {
          speaker: 'Game Director',
          text: `Stage ${stage.stageNumber} built by ${source}: ${stage.stageName}. Reasoning summary: ${stage.storyBeat}`,
          tone: 'system',
        },
        {
          speaker: 'AlienWiki',
          text: `${stage.alienWiki.entityName}: ${stage.alienWiki.behavior} Weakness: ${stage.alienWiki.weakness}`,
          tone: stage.alienWiki.threatLevel === 'extreme' ? 'danger' : 'neutral',
        },
      ]),
    }),
  activateNextStage: () => {
    const nextStage = get().nextStage
    if (!nextStage) return
    set({
      activeStage: nextStage,
      nextStage: null,
      phase: 'combat',
      stageVersion: get().stageVersion + 1,
      latestAlienWiki: nextStage.alienWiki,
      gameMessage: `Entering ${nextStage.stageName}`,
      aiMessages: appendMessage(get().aiMessages, {
        speaker: 'Astra',
        text: `Stage ${nextStage.stageNumber}: ${nextStage.stageName}. Keep Earth below your tail and the breach in front of your guns.`,
        tone: 'support',
      }),
    })
  },
  setActiveStage: (activeStage) =>
    set({
      activeStage,
      latestAlienWiki: activeStage.alienWiki,
      stageVersion: get().stageVersion + 1,
    }),
  setMode: (mode) =>
    set({
      mode,
      latestSubagentPlan: mode === 'neutral' ? null : get().latestSubagentPlan,
      latestSubagentA2UI: mode === 'neutral' ? [] : get().latestSubagentA2UI,
      subagentError: mode === 'neutral' ? null : get().subagentError,
      gameMessage: `Mode changed: ${mode.toUpperCase()}`,
      aiMessages: appendMessage(get().aiMessages, {
        speaker: mode === 'mastermind' ? 'Voidmind' : mode === 'starmate' ? 'Starmate' : 'System',
        text:
          mode === 'mastermind'
            ? 'Voidmind channel opening. I will counter your habits, but I will leave a readable escape lane.'
            : mode === 'starmate'
              ? 'Starmate power routed. I am on your wing: shield, mark, warn, assist. You still fly.'
              : 'Neutral director restored. I will observe and tune the next stage quietly.',
        tone: mode === 'mastermind' ? 'danger' : mode === 'starmate' ? 'support' : 'system',
      }),
    }),
  setSubagentPlan: (plan, latestSubagentA2UI = []) =>
    set({
      latestSubagentPlan: plan,
      latestSubagentA2UI,
      mode: plan.mode,
      pendingEffects: [...get().pendingEffects, ...plan.gameEffects],
      subagentStatus: 'ready',
      subagentError: null,
      gameMessage: plan.voiceLine,
      aiMessages: appendMessage(get().aiMessages, {
        speaker: plan.mode === 'mastermind' ? 'Voidmind' : plan.mode === 'starmate' ? 'Starmate' : 'System',
        text: `${plan.voiceLine} ${plan.reason}`,
        tone: plan.mode === 'mastermind' ? 'danger' : plan.mode === 'starmate' ? 'support' : 'system',
      }),
    }),
  choosePowerUp: (powerUp) => {
    const state = get()
    const transitionPowerUpNames = new Set(state.nextStage?.powerUps.map((item) => item.name) ?? [])
    const alreadyPickedThisStage =
      state.phase === 'transition' &&
      state.selectedPowerUps.some((item) => transitionPowerUpNames.has(item.name))

    if (alreadyPickedThisStage) {
      set({ gameMessage: 'One upgrade is already routed for this breach.' })
      return
    }

    const effectByPowerUp: Record<PowerUpEffect, GameEffect> = {
      split_shot: {
        type: 'split_shot_ready',
        intensity: powerUp.rarity === 'epic' ? 2.4 : powerUp.rarity === 'rare' ? 1.7 : 1,
        durationMs: 3000,
        payload: { powerUp: powerUp.effect },
      },
      fire_rate: {
        type: 'fire_rate_ready',
        intensity: powerUp.rarity === 'epic' ? 2.4 : powerUp.rarity === 'rare' ? 1.7 : 1,
        durationMs: 3000,
        payload: { powerUp: powerUp.effect },
      },
      shield_boost: {
        type: 'shield_pulse',
        intensity: powerUp.rarity === 'epic' ? 2.4 : powerUp.rarity === 'rare' ? 1.7 : 1,
        durationMs: 7000,
        payload: { powerUp: powerUp.effect },
      },
      dash_damage: {
        type: 'support_fire',
        intensity: 1.2,
        durationMs: 5000,
        payload: { powerUp: powerUp.effect },
      },
      health_leech: {
        type: 'support_fire',
        intensity: 1,
        durationMs: 5000,
        payload: { powerUp: powerUp.effect },
      },
      orbit_drone: {
        type: 'orbit_drone',
        intensity: powerUp.rarity === 'epic' ? 2.4 : powerUp.rarity === 'rare' ? 1.7 : 1,
        durationMs: 16000,
        payload: { powerUp: powerUp.effect },
      },
      plasma_burst: {
        type: 'plasma_burst',
        intensity: powerUp.rarity === 'epic' ? 2.4 : powerUp.rarity === 'rare' ? 1.7 : 1,
        durationMs: 12000,
        payload: { powerUp: powerUp.effect },
      },
      slow_field: {
        type: 'slow_field',
        intensity: powerUp.rarity === 'epic' ? 2.4 : powerUp.rarity === 'rare' ? 1.7 : 1,
        durationMs: 8000,
        payload: { powerUp: powerUp.effect },
      },
    }

    set({
      selectedPowerUps: [...get().selectedPowerUps, powerUp],
      telemetry: {
        ...get().telemetry,
        powerUpsChosen: [...get().telemetry.powerUpsChosen, powerUp.effect as PowerUpEffect],
      },
      pendingEffects: [...get().pendingEffects, effectByPowerUp[powerUp.effect as PowerUpEffect]],
      gameMessage: `${powerUp.name} installed.`,
      aiMessages: appendMessage(get().aiMessages, {
        speaker: 'Starmate',
        text: `${powerUp.name} installed. Visible effect is online now; check your ship response.`,
        tone: 'support',
      }),
    })
  },
  updateTelemetry: (telemetry) => set({ telemetry, playerProfile: analyzePlayer(telemetry) }),
  appendAiMessage: (message) =>
    set({
      aiMessages: appendMessage(get().aiMessages, message),
    }),
  consumeEffects: () => {
    const effects = get().pendingEffects
    set({ pendingEffects: [] })
    return effects
  },
  setGameMessage: (gameMessage) => set({ gameMessage }),
  resetRun: () =>
    set({
      codename: '',
      activeStage: stageOne,
      nextStage: null,
      mode: 'neutral',
      phase: 'intro',
      directorStatus: 'idle',
      directorError: null,
      subagentStatus: 'idle',
      subagentError: null,
      telemetry: emptyTelemetry,
      playerProfile: analyzePlayer(emptyTelemetry),
      selectedPowerUps: [],
      latestAlienWiki: stageOne.alienWiki,
      latestSubagentPlan: null,
      latestStageA2UI: [],
      latestSubagentA2UI: [],
      pendingEffects: [],
      aiMessages: [
        {
          id: messageId(),
          speaker: 'Earth Command',
          text: 'Pilot signal reacquired. Enter your codename in the cockpit console and hold for Astra.',
          tone: 'support',
        },
      ],
      stageVersion: 1,
      gameMessage: 'Astra is waiting for your codename.',
    }),
}))
