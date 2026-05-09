import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { checkCopilotKitStatus, checkSubagentHealth, generateIntro, generateStage, getConfig, requestSubagentPlan } from './api/client'
import { A2UIRenderer } from './a2ui/A2UIRenderer'
import {
  alienWikiSurface,
  bossWarningSurface,
  missionIntroSurface,
  modeSurface,
  powerUpSurface,
  runResultSurface,
  stagePreviewSurface,
  subagentAlertSurface,
} from './a2ui/surfaces'
import { PhaserGame } from './game/PhaserGame'
import { finalBossSeed } from './game/content/seedContent'
import { useGameStore } from './store/gameStore'
import type { A2UIMessage, GameMode, PowerUpOption } from './shared/schemas'

const modeOrder: GameMode[] = ['neutral', 'starmate', 'mastermind']
let runtimeIntroRequested = false

function a2uiSurfaceKey(messages: A2UIMessage[]) {
  for (const message of messages) {
    if ('beginRendering' in message) return message.beginRendering.surfaceId
    if ('surfaceUpdate' in message) return message.surfaceUpdate.surfaceId
  }
  return `surface-${messages.length}`
}

function App() {
  const {
    activeStage,
    aiMessages,
    codename,
    config,
    directorError,
    directorStatus,
    gameMessage,
    intro,
    latestAlienWiki,
    latestStageA2UI,
    latestSubagentA2UI,
    latestSubagentPlan,
    mode,
    nextStage,
    phase,
    playerProfile,
    selectedPowerUps,
    subagentError,
    subagentStatus,
    telemetry,
  } = useGameStore()
  const [codenameDraft, setCodenameDraft] = useState('Nova')
  const [debugOpen, setDebugOpen] = useState(false)
  const [copilotStatus, setCopilotStatus] = useState<{
    ok: boolean
    runtimeUrl: string
    provider: string
    mode: string
    a2ui: string
    agents: string[]
  } | null>(null)
  const requestedStageRef = useRef(new Set<number>())
  const lastTelemetryLine = useRef('')
  const feedRef = useRef<HTMLElement | null>(null)

  const buildNextStage = useCallback(async () => {
    const store = useGameStore.getState()
    store.setDirectorStatus('generating')
    store.appendAiMessage({
      speaker: 'Game Director',
      text: `Building Stage ${store.activeStage.stageNumber + 1}. I am reading aim, damage, movement, and mode before I shape the breach.`,
      tone: 'system',
    })
    try {
      const stage = await generateStage({
        playerProfile: store.playerProfile,
        currentLevel: store.activeStage.stageNumber,
        mode: store.mode,
      })
      store.setNextStage(stage.stage, stage.a2uiMessages, stage.source ?? 'runtime director')
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Director stage generation failed'
      store.setDirectorStatus('error', message)
      store.appendAiMessage({
        speaker: 'System',
        text: `Director link failed: ${message}`,
        tone: 'danger',
      })
    }
  }, [])

  useEffect(() => {
    getConfig()
      .then((payload) => {
        useGameStore.getState().setConfig(payload)
        useGameStore.getState().appendAiMessage({
          speaker: 'System',
          text: `Director config: ${payload.directorProvider}. Gemini model: ${payload.geminiModel}. Codex remains the fallback pilot.`,
          tone: 'system',
        })
        const qaMode = new URLSearchParams(window.location.search).get('qa')
        if (payload.geminiConfigured && !qaMode && !runtimeIntroRequested) {
          runtimeIntroRequested = true
          void generateIntro(`voidloop-${Date.now()}`)
            .then((introPlan) => {
              useGameStore.getState().setIntro(introPlan)
              useGameStore.getState().appendAiMessage({
                speaker: 'Game Director',
                text: `Gemini generated the mission intro: ${introPlan.missionTitle} over ${introPlan.planetName}.`,
                tone: 'system',
              })
            })
            .catch((error: unknown) => {
              useGameStore.getState().appendAiMessage({
                speaker: 'System',
                text: `Gemini intro generation fell back to seeded Earth comms: ${error instanceof Error ? error.message : 'unknown error'}`,
                tone: 'danger',
              })
            })
        }
      })
      .catch((error: unknown) => {
        useGameStore.getState().setDirectorStatus('error', error instanceof Error ? error.message : 'Config request failed')
      })

    checkSubagentHealth()
      .then((health) => {
        const message = health.ok ? `Blaxel link confirmed: ${health.message ?? 'ready'}.` : `Blaxel link warning: ${health.error ?? health.message ?? 'not ready'}.`
        useGameStore.getState().appendAiMessage({
          speaker: 'System',
          text: message,
          tone: health.ok ? 'system' : 'danger',
        })
      })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : 'Blaxel health check failed'
        useGameStore.getState().appendAiMessage({
          speaker: 'System',
          text: `Blaxel link warning: ${message}`,
          tone: 'danger',
        })
      })

    checkCopilotKitStatus()
      .then((status) => {
        setCopilotStatus(status)
        useGameStore.getState().appendAiMessage({
          speaker: 'System',
          text: `CopilotKit debug bridge mounted at ${status.runtimeUrl}; A2UI surfaces are fixed-schema and runtime-rendered.`,
          tone: 'system',
        })
      })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : 'CopilotKit status failed'
        useGameStore.getState().appendAiMessage({
          speaker: 'System',
          text: `CopilotKit debug bridge warning: ${message}`,
          tone: 'danger',
        })
      })
  }, [])

  useEffect(() => {
    if (!import.meta.env.DEV) return
    const qaParams = new URLSearchParams(window.location.search)
    const qaMode = qaParams.get('qa')
    if (!qaMode) return

    const store = useGameStore.getState()
    if (qaMode === 'boss') {
      const qaBossPhases = ['laser_sweep', 'drone_summon', 'gravity_pulse', 'shield_rotate'] as const
      const phaseParam = qaParams.get('phase')
      const qaPhase = qaBossPhases.find((phase) => phase === phaseParam)
      const qaBossStage = {
        ...finalBossSeed,
        stageId: 'qa_hive_core',
        enemyWaves: [
          {
            enemyType: 'swarm',
            count: 1,
            spawnPattern: 'top_rain',
            delayMs: 5000,
          },
        ],
        boss: {
          ...finalBossSeed.boss,
          phases: qaPhase ? [qaPhase] : finalBossSeed.boss.phases,
        },
      } satisfies typeof finalBossSeed
      useGameStore.setState({
        codename: 'QA Nova',
        activeStage: qaBossStage,
        nextStage: null,
        mode: 'neutral',
        phase: 'combat',
        latestAlienWiki: qaBossStage.alienWiki,
        selectedPowerUps: [
          { name: 'QA Orbit Drone', effect: 'orbit_drone', rarity: 'rare' },
          { name: 'QA Plasma Bloom', effect: 'plasma_burst', rarity: 'epic' },
          { name: 'QA Shield Surge', effect: 'shield_boost', rarity: 'epic' },
        ],
        pendingEffects: [
          { type: 'orbit_drone', intensity: 1.7, durationMs: 18000 },
          { type: 'plasma_burst', intensity: 2.4, durationMs: 18000 },
          { type: 'shield_pulse', intensity: 2.4, durationMs: 24000 },
          { type: 'support_fire', intensity: 1.4, durationMs: 30000 },
        ],
        stageVersion: store.stageVersion + 1,
        gameMessage: 'QA boss check route loaded. Hive Core breach incoming.',
      })
    }

    if (qaMode === 'defeat') {
      const defeatedTelemetry = { ...store.telemetry, damageTaken: 100 }
      useGameStore.setState({
        codename: 'QA Nova',
        activeStage: finalBossSeed,
        latestAlienWiki: finalBossSeed.alienWiki,
        phase: 'defeat',
        telemetry: defeatedTelemetry,
        gameMessage: 'Earth shield line failed. Reset the sim and run it back.',
      })
    }

    if (qaMode === 'victory') {
      useGameStore.setState({
        codename: 'QA Nova',
        activeStage: finalBossSeed,
        latestAlienWiki: finalBossSeed.alienWiki,
        phase: 'victory',
        gameMessage: 'Earth shield stabilized. VOIDLOOP demo complete.',
      })
    }
  }, [])

  useEffect(() => {
    const shouldBuild =
      phase === 'combat' &&
      activeStage.stageNumber < 3 &&
      !nextStage &&
      directorStatus !== 'generating' &&
      !requestedStageRef.current.has(activeStage.stageNumber) &&
      (telemetry.kills >= 6 || telemetry.timeSurvived >= 14)

    if (!shouldBuild) return
    requestedStageRef.current.add(activeStage.stageNumber)
    void buildNextStage()
  }, [activeStage.stageNumber, buildNextStage, directorStatus, nextStage, phase, telemetry.kills, telemetry.timeSurvived])

  useEffect(() => {
    if (phase === 'intro' && activeStage.stageNumber === 1 && !codename) {
      requestedStageRef.current.clear()
      lastTelemetryLine.current = ''
    }
  }, [activeStage.stageNumber, codename, phase])

  useEffect(() => {
    if (phase !== 'combat') return
    const line = `${activeStage.stageNumber}:${playerProfile.movementBias}:${playerProfile.weakness}:${Math.floor(telemetry.timeSurvived / 10)}`
    if (line === lastTelemetryLine.current || telemetry.timeSurvived < 4) return
    lastTelemetryLine.current = line
    useGameStore.getState().appendAiMessage({
      speaker: 'Game Director',
      text: telemetry.kills > 8
        ? `Great play. You are clearing the wave fast, so I am tuning the next breach upward without closing every escape lane.`
        : `I see the ship pattern: ${playerProfile.movementBias} movement, ${playerProfile.weakness} pressure. I will tune the next stage around that.`,
      tone: 'system',
    })
  }, [activeStage.stageNumber, phase, playerProfile.movementBias, playerProfile.weakness, telemetry.kills, telemetry.timeSurvived])

  useEffect(() => {
    const feed = feedRef.current
    if (!feed) return
    feed.scrollTop = feed.scrollHeight
  }, [aiMessages.length])

  async function setModeWithSubagent(nextMode: GameMode) {
    const store = useGameStore.getState()
    store.setMode(nextMode)
    if (nextMode === 'neutral') return

    store.setSubagentStatus('generating')
    try {
      const plan = await requestSubagentPlan({
        mode: nextMode,
        playerProfile: store.playerProfile,
        telemetry: store.telemetry,
        currentStageName: store.activeStage.stageName,
      })
      store.setSubagentPlan(plan.plan, plan.a2uiMessages)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Blaxel subagent request failed'
      store.setSubagentStatus('error', message)
      store.appendAiMessage({
        speaker: 'System',
        text: `Subagent link failed: ${message}`,
        tone: 'danger',
      })
    }
  }

  function cyclePowerMode() {
    const currentIndex = modeOrder.indexOf(mode)
    const nextMode = modeOrder[(currentIndex + 1) % modeOrder.length]
    void setModeWithSubagent(nextMode)
  }

  function confirmCodename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    useGameStore.getState().confirmCodename(codenameDraft)
  }

  function choosePowerUp(powerUp: PowerUpOption) {
    useGameStore.getState().choosePowerUp(powerUp)
  }

  const nextMode = modeOrder[(modeOrder.indexOf(mode) + 1) % modeOrder.length]
  const modeButtonLabel = nextMode === 'starmate' ? 'Power-up: Starmate' : nextMode === 'mastermind' ? 'Power-up: Voidmind' : 'Power-up: Neutral'
  const directorLabel = directorStatus === 'generating' ? 'running' : directorStatus
  const subagentLabel = subagentStatus === 'generating' ? 'thinking' : subagentStatus === 'error' ? 'check' : 'ready'
  const visibleAiMessages = aiMessages.slice(-3)
  const hull = Math.max(0, 100 - telemetry.damageTaken)
  const lives = Math.max(0, Math.ceil(hull / 34))
  const runResultMessages = phase === 'victory' || phase === 'defeat'
    ? runResultSurface(phase, activeStage, telemetry, codename)
    : null
  const a2uiSurfaceSets: A2UIMessage[][] = [
    missionIntroSurface(intro, codename),
    modeSurface(mode),
    alienWikiSurface(latestAlienWiki),
    nextStage
      ? latestStageA2UI.length > 0
        ? latestStageA2UI
        : stagePreviewSurface(nextStage, playerProfile)
      : stagePreviewSurface(directorStatus === 'generating' ? null : activeStage, playerProfile),
    ...(nextStage ? [powerUpSurface(nextStage.powerUps)] : []),
    ...(activeStage.boss.enabled && phase === 'combat' ? [bossWarningSurface(activeStage)] : []),
    ...(runResultMessages ? [runResultMessages] : []),
    latestSubagentA2UI.length > 0
      ? latestSubagentA2UI
      : subagentAlertSurface(latestSubagentPlan, subagentError),
  ]

  return (
    <main className="voidloop-shell">
      <aside className="agent-panel clean-agent-panel" aria-label="VOIDLOOP AI feedback">
        <div className="comms-header">
          <div>
            <p className="kicker">VOIDLOOP Comms</p>
            <h1>Agent Activity</h1>
          </div>
          <p>Readable ship dialogue, A2UI surfaces, and observable reasoning summaries. No chat input here; the cockpit stays in the game.</p>
          <button className="debug-toggle" type="button" onClick={() => setDebugOpen((value) => !value)}>
            {debugOpen ? 'Hide debug' : 'Debug: CopilotKit'}
          </button>
        </div>

        <section className="system-strip" aria-label="AI systems">
          <div className="system-pill">
            <span className={`signal-dot ${directorStatus}`} />
            <div>
              <strong>Director</strong>
              <span>{config?.directorProvider ?? 'loading'} · {directorLabel}</span>
            </div>
          </div>
          <div className="system-pill">
            <span className={`signal-dot ${subagentStatus}`} />
            <div>
              <strong>Subagent</strong>
              <span>{config?.blaxelConfigured ? 'Blaxel' : 'offline'} · {subagentLabel}</span>
            </div>
          </div>
          <div className="system-pill">
            <span className={`signal-dot ${mode}`} />
            <div>
              <strong>Mode</strong>
              <span>{mode}</span>
            </div>
          </div>
          <div className="system-pill">
            <span className="signal-dot ready" />
            <div>
              <strong>CopilotKit</strong>
              <span>{config?.copilotKitConfigured ? 'debug bridge' : 'loading'}</span>
            </div>
          </div>
          <div className="system-pill">
            <span className="signal-dot ready" />
            <div>
              <strong>Stage</strong>
              <span>{activeStage.stageNumber} · {activeStage.stageName}</span>
            </div>
          </div>
        </section>

        {debugOpen && (
          <section className="copilot-debug-panel" aria-label="CopilotKit debug activity">
            <div>
              <span>CopilotKit Runtime</span>
              <strong>{copilotStatus?.runtimeUrl ?? config?.copilotRuntimeUrl ?? '/api/copilotkit'}</strong>
            </div>
            <div>
              <span>Provider</span>
              <strong>{copilotStatus?.provider ?? 'CopilotKitProvider'}</strong>
            </div>
            <div>
              <span>A2UI stream</span>
              <strong>{a2uiSurfaceSets.length} active surfaces</strong>
            </div>
            <p>Debug mode is judge-facing only. The public demo keeps the panel clean and shows no chat input.</p>
          </section>
        )}

        <section className="feed-header" aria-label="Feed summary">
          <span>Live Feed</span>
          <strong>{directorStatus === 'generating' ? 'Building next stage' : subagentStatus === 'generating' ? 'Subagent deciding' : 'Standing by'}</strong>
        </section>

        <section className="ai-chat-feed" aria-label="AI feedback chat" ref={feedRef}>
          {visibleAiMessages.map((message) => (
            <article className={`ai-message tone-${message.tone}`} key={message.id}>
              <div className="message-meta">
                <span className="message-speaker">{message.speaker}</span>
                <span className="message-status">{message.tone}</span>
              </div>
              <p className="message-body">{message.text}</p>
            </article>
          ))}
          {(directorError || subagentError) && (
            <article className="ai-message tone-danger">
              <span>System</span>
              <p>{directorError ?? subagentError}</p>
            </article>
          )}
        </section>

        <section className="a2ui-stream" aria-label="A2UI generated surfaces">
          {a2uiSurfaceSets.map((messages) => {
            const renderKey = a2uiSurfaceKey(messages)
            return (
              <A2UIRenderer
                key={renderKey}
                messages={messages}
              />
            )
          })}
        </section>

        <section className="comms-footer" aria-label="Live readout">
          <div className="metric-line">
            <span>Telemetry</span>
            <strong>{Math.round(playerProfile.accuracy * 100)}% aim · {playerProfile.movementBias} movement</strong>
          </div>
          <div className="metric-line">
            <span>Pressure</span>
            <strong>{playerProfile.weakness}</strong>
          </div>
        </section>
      </aside>

      <section className="game-panel" aria-label="VOIDLOOP playable game">
        <div className="game-topbar">
          <span>Captain {codename || 'Unregistered'}</span>
          <span>Lives: {lives}</span>
          <span>Hull: {hull}%</span>
          <span>Score: {telemetry.kills * 100}</span>
          <span>Upgrades: {selectedPowerUps.length}</span>
          <span className="game-message">{gameMessage}</span>
          <button className={`power-mode-button ${mode}`} type="button" onClick={cyclePowerMode} disabled={phase !== 'combat'}>
            {modeButtonLabel}
          </button>
        </div>
        <div className="game-frame">
          <PhaserGame />
          {phase === 'intro' && (
            <div className="game-overlay">
              <div className="intro-console">
                <p className="section-label">{intro.commanderName}</p>
                <h2>{intro.missionTitle}</h2>
                <p>{intro.introDialogue[0]}</p>
                <p>{intro.introDialogue[1]}</p>
                <form onSubmit={confirmCodename}>
                  <label>
                    Pilot codename
                    <input value={codenameDraft} onChange={(event) => setCodenameDraft(event.target.value)} autoFocus />
                  </label>
                  <button type="submit">Enter combat</button>
                </form>
              </div>
            </div>
          )}
          {phase === 'transition' && nextStage && (
            <div className="game-overlay compact">
              <div className="intro-console stage-console">
                <p className="section-label">Game Director</p>
                <h2>{nextStage.stageName}</h2>
                <p>{nextStage.storyBeat}</p>
                <div className="stage-teaser-row">
                  <span>{nextStage.biome.replaceAll('_', ' ')}</span>
                  <span>Budget {nextStage.difficultyBudget}</span>
                  <span>{nextStage.boss.enabled ? `Boss: ${nextStage.boss.name}` : 'No boss signal'}</span>
                </div>
                <div className="game-power-grid">
                  {nextStage.powerUps.map((powerUp) => (
                    <button
                      type="button"
                      key={powerUp.name}
                      onClick={() => choosePowerUp(powerUp)}
                      disabled={selectedPowerUps.some((selected) => nextStage.powerUps.some((option) => option.name === selected.name))}
                    >
                      <strong>{powerUp.name}</strong>
                      <span>{powerUp.effect.replaceAll('_', ' ')}</span>
                    </button>
                  ))}
                </div>
                <button type="button" onClick={() => useGameStore.getState().activateNextStage()}>
                  Launch breach
                </button>
              </div>
            </div>
          )}
          {phase === 'defeat' && (
            <div className="game-overlay compact">
              <div className="intro-console end-console">
                {runResultMessages && <A2UIRenderer messages={runResultMessages} />}
                <button type="button" onClick={() => useGameStore.getState().resetRun()}>
                  Reset run
                </button>
              </div>
            </div>
          )}
          {phase === 'victory' && (
            <div className="game-overlay compact">
              <div className="intro-console end-console">
                {runResultMessages && <A2UIRenderer messages={runResultMessages} />}
                <button type="button" onClick={() => useGameStore.getState().resetRun()}>
                  Reset run
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
    </main>
  )
}

export default App
