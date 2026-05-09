import type {
  A2UIComponent,
  A2UIDataEntry,
  A2UIMessage,
  AlienWikiEntry,
  GameMode,
  IntroPlan,
  PlayerProfile,
  PowerUpOption,
  StagePlan,
  SubagentPlan,
  TelemetrySnapshot,
} from '../shared/schemas'

const catalogId = 'https://a2ui.org/specification/v0_8/standard_catalog_definition.json'

function literalString(value: string) {
  return { literalString: value }
}

function path(value: string) {
  return { path: value }
}

function text(id: string, valuePath: string, usageHint: 'h1' | 'h2' | 'h3' | 'body' | 'caption' = 'body'): A2UIComponent {
  return {
    id,
    component: {
      Text: {
        text: path(valuePath),
        usageHint,
      },
    },
  }
}

function staticText(id: string, value: string, usageHint: 'h1' | 'h2' | 'h3' | 'body' | 'caption' = 'body'): A2UIComponent {
  return {
    id,
    component: {
      Text: {
        text: literalString(value),
        usageHint,
      },
    },
  }
}

function badge(id: string, labelPath: string, tone: string): A2UIComponent {
  return {
    id,
    component: {
      Badge: {
        label: path(labelPath),
        tone,
      },
    },
  }
}

function column(id: string, children: string[]): A2UIComponent {
  return { id, component: { Column: { children: { explicitList: children } } } }
}

function row(id: string, children: string[]): A2UIComponent {
  return { id, component: { Row: { children: { explicitList: children } } } }
}

function card(id: string, child: string, tone = 'neutral'): A2UIComponent {
  return { id, component: { Card: { child, tone } } }
}

function toDataEntries(contents: Record<string, unknown>): A2UIDataEntry[] {
  return Object.entries(contents).map(([key, value]) => {
    if (typeof value === 'number') return { key, valueNumber: value }
    if (typeof value === 'boolean') return { key, valueBoolean: value }
    if (Array.isArray(value)) {
      return {
        key,
        valueMap: value.map((item, index) => ({
          key: String(index),
          valueMap: typeof item === 'object' && item !== null
            ? toDataEntries(item as Record<string, unknown>)
            : [{ key: 'value', valueString: String(item ?? '') }],
        })),
      }
    }
    if (typeof value === 'object' && value !== null) {
      return { key, valueMap: toDataEntries(value as Record<string, unknown>) }
    }
    return { key, valueString: String(value ?? '') }
  })
}

function surface(surfaceId: string, root: string, components: A2UIComponent[], contents: Record<string, unknown>): A2UIMessage[] {
  return [
    { surfaceUpdate: { surfaceId, components } },
    { dataModelUpdate: { surfaceId, contents: toDataEntries(contents) } },
    { beginRendering: { surfaceId, root, catalogId } },
  ]
}

export function missionIntroSurface(intro: IntroPlan, codename: string): A2UIMessage[] {
  const surfaceId = 'mission-intro'
  return surface(surfaceId, 'intro_card', [
    card('intro_card', 'intro_content', 'support'),
    column('intro_content', [
      'intro_title',
      'intro_badges',
      'intro_line_1',
      'intro_line_2',
      'intro_line_3',
    ]),
    text('intro_title', 'missionTitle', 'h2'),
    row('intro_badges', ['planet_badge', 'faction_badge']),
    badge('planet_badge', 'planetName', 'support'),
    badge('faction_badge', 'enemyFaction', 'danger'),
    text('intro_line_1', 'lineOne'),
    text('intro_line_2', 'lineTwo'),
    text('intro_line_3', 'lineThree', 'caption'),
  ], {
    missionTitle: intro.missionTitle,
    planetName: intro.planetName,
    enemyFaction: intro.enemyFaction,
    lineOne: intro.introDialogue[0],
    lineTwo: intro.introDialogue[1],
    lineThree: codename
      ? `Codename locked in-game: Captain ${codename}.`
      : 'Pilot codename input is mounted inside the game viewport.',
  })
}

export function alienWikiSurface(entry: AlienWikiEntry): A2UIMessage[] {
  const surfaceId = 'alienwiki'
  return surface(surfaceId, 'wiki_card', [
    card('wiki_card', 'wiki_content', entry.threatLevel === 'extreme' ? 'danger' : 'neutral'),
    column('wiki_content', [
      'wiki_header',
      'wiki_threat',
      'wiki_behavior_label',
      'wiki_behavior',
      'wiki_weakness_label',
      'wiki_weakness',
      'wiki_advice',
    ]),
    text('wiki_header', 'entityName', 'h3'),
    badge('wiki_threat', 'threatLabel', entry.threatLevel === 'low' ? 'support' : 'warning'),
    staticText('wiki_behavior_label', 'Behavior', 'caption'),
    text('wiki_behavior', 'behavior'),
    staticText('wiki_weakness_label', 'Weakness', 'caption'),
    text('wiki_weakness', 'weakness'),
    text('wiki_advice', 'commanderAdvice', 'caption'),
  ], {
    ...entry,
    threatLabel: `Threat: ${entry.threatLevel.toUpperCase()}`,
  })
}

export function powerUpSurface(powerUps: PowerUpOption[]): A2UIMessage[] {
  const surfaceId = 'powerups'
  const components: A2UIComponent[] = [
    card('power_card', 'power_content', 'reward'),
    column('power_content', ['power_title', 'power_hint', 'power_row']),
    staticText('power_title', 'Power-up Readout', 'h3'),
    staticText('power_hint', 'Generated options are mirrored in the cockpit transition controls.', 'caption'),
    row('power_row', ['power_0', 'power_1', 'power_2']),
  ]

  powerUps.forEach((powerUp, index) => {
    components.push(
      card(`power_${index}`, `power_${index}_content`, powerUp.rarity === 'epic' ? 'reward' : 'neutral'),
      column(`power_${index}_content`, [
        `power_${index}_name`,
        `power_${index}_rarity`,
        `power_${index}_effect`,
        `power_${index}_tradeoff`,
      ]),
      text(`power_${index}_name`, `items.${index}.name`, 'h3'),
      badge(`power_${index}_rarity`, `items.${index}.rarityLabel`, powerUp.rarity === 'epic' ? 'reward' : 'support'),
      text(`power_${index}_effect`, `items.${index}.effectLabel`, 'caption'),
      text(`power_${index}_tradeoff`, `items.${index}.tradeoffLabel`, 'caption'),
    )
  })

  return surface(surfaceId, 'power_card', components, {
    items: powerUps.map((powerUp) => ({
      ...powerUp,
      rarityLabel: powerUp.rarity.toUpperCase(),
      effectLabel: powerUp.effect.replaceAll('_', ' '),
      tradeoffLabel: powerUp.tradeoff ?? 'No tradeoff',
    })),
  })
}

export function modeSurface(mode: GameMode): A2UIMessage[] {
  const surfaceId = 'mode-switch'
  return surface(surfaceId, 'mode_card', [
    card('mode_card', 'mode_content', mode === 'mastermind' ? 'danger' : mode === 'starmate' ? 'support' : 'neutral'),
    column('mode_content', ['mode_title', 'mode_badge', 'mode_hint']),
    staticText('mode_title', 'Agent Entry Mode', 'h3'),
    badge('mode_badge', 'modeLabel', mode === 'mastermind' ? 'danger' : mode === 'starmate' ? 'support' : 'neutral'),
    staticText('mode_hint', 'Cockpit power button cycles Neutral -> Starmate -> Voidmind.', 'caption'),
  ], {
    modeLabel: `ACTIVE: ${mode.toUpperCase()}`,
  })
}

export function stagePreviewSurface(stage: StagePlan | null, profile: PlayerProfile, source = 'runtime director'): A2UIMessage[] {
  const surfaceId = 'stage-preview'
  return surface(surfaceId, 'stage_card', [
    card('stage_card', 'stage_content', stage ? 'warning' : 'neutral'),
    column('stage_content', [
      'stage_title',
      'stage_name',
      'stage_source',
      'stage_reason',
      'stage_boss',
      'stage_hazards',
      'stage_profile',
      'stage_hint',
    ]),
    staticText('stage_title', 'Next Stage Preview', 'h3'),
    text('stage_name', 'stageName', 'h2'),
    text('stage_source', 'sourceLine', 'caption'),
    text('stage_reason', 'storyBeat'),
    text('stage_boss', 'bossLine', 'caption'),
    text('stage_hazards', 'hazardLine', 'caption'),
    text('stage_profile', 'profileLine', 'caption'),
    staticText('stage_hint', 'Launch and power-up choices stay inside the game cockpit.', 'caption'),
  ], {
    stageName: stage?.stageName ?? 'Building next stage...',
    storyBeat: stage?.storyBeat ?? 'Gemini Director is preparing structured stage JSON.',
    sourceLine: stage ? `Generated by: ${source}` : 'Waiting for Gemini structured output...',
    bossLine: stage?.boss.enabled ? `Boss teaser: ${stage.boss.name}` : 'Boss teaser: no boss in this breach',
    hazardLine: stage?.hazards?.asteroids.enabled
      ? `Asteroid hazard: ${stage.hazards.asteroids.count} drifting rocks at speed ${stage.hazards.asteroids.speed}`
      : 'Asteroid hazard: standby',
    profileLine: `Reason: ${profile.recommendation}`,
  })
}

export function bossWarningSurface(stage: StagePlan): A2UIMessage[] {
  const surfaceId = 'boss-warning'
  const runtime = stage.boss.runtime
  return surface(surfaceId, 'boss_card', [
    card('boss_card', 'boss_content', 'danger'),
    column('boss_content', ['boss_title', 'boss_name', 'boss_phase', 'boss_runtime', 'boss_weakness', 'boss_rule']),
    staticText('boss_title', 'Boss Warning', 'h3'),
    text('boss_name', 'bossName', 'h2'),
    text('boss_phase', 'phaseLine'),
    text('boss_runtime', 'runtimeLine', 'caption'),
    text('boss_weakness', 'weaknessLine', 'caption'),
    staticText('boss_rule', 'Attack loop: warning -> attack -> recovery window.', 'caption'),
  ], {
    bossName: stage.boss.name,
    phaseLine: `Gemini boss plan: ${stage.boss.template.replaceAll('_', ' ')} / ${stage.boss.phases.join(', ') || 'unknown'}`,
    runtimeLine: runtime
      ? `HP ${runtime.health} / Telegraph ${runtime.telegraphMs}ms / Core ${runtime.weakPointWindowMs}ms`
      : 'Runtime tuning: local safety defaults active.',
    weaknessLine: `Weak point: ${stage.boss.weakness.replaceAll('_', ' ')}`,
  })
}

export function runResultSurface(
  result: 'victory' | 'defeat',
  stage: StagePlan,
  telemetry: TelemetrySnapshot,
  codename: string,
): A2UIMessage[] {
  const surfaceId = `run-${result}`
  const hull = Math.max(0, 100 - telemetry.damageTaken)
  const lives = Math.max(0, Math.ceil(hull / 34))
  const won = result === 'victory'
  return surface(surfaceId, 'result_card', [
    card('result_card', 'result_content', won ? 'reward' : 'danger'),
    column('result_content', [
      'result_title',
      'result_badges',
      'result_summary',
      'result_stats',
      'result_director',
    ]),
    text('result_title', 'title', 'h2'),
    row('result_badges', ['result_pilot', 'result_stage', 'result_state']),
    badge('result_pilot', 'pilotLabel', won ? 'support' : 'warning'),
    badge('result_stage', 'stageLabel', 'neutral'),
    badge('result_state', 'stateLabel', won ? 'reward' : 'danger'),
    text('result_summary', 'summary'),
    text('result_stats', 'statsLine', 'caption'),
    text('result_director', 'directorLine', 'caption'),
  ], {
    title: won ? 'Earth Orbit Secure' : 'Earth Shield Critical',
    pilotLabel: `Captain ${codename || 'Nova'}`,
    stageLabel: `Stage ${stage.stageNumber}`,
    stateLabel: won ? 'Victory' : 'Game Over',
    summary: won
      ? `${stage.boss.name} collapsed after the core window. Astra confirms the shield line is stable.`
      : 'The hull failed under breach pressure. Earth Command is rewinding the sim for another run.',
    statsLine: `Hull ${hull}% / Lives ${lives} / Kills ${telemetry.kills} / Accuracy ${telemetry.shotsFired > 0 ? Math.round((telemetry.shotsHit / telemetry.shotsFired) * 100) : 0}%`,
    directorLine: won
      ? 'A2UI result surface generated from the final telemetry snapshot.'
      : 'A2UI failure surface generated with reset action still mounted in the cockpit.',
  })
}

export function subagentAlertSurface(plan: SubagentPlan | null, error: string | null): A2UIMessage[] {
  const surfaceId = 'subagent-alert'
  const tone = error ? 'danger' : plan?.a2uiSurfaceIntent.tone ?? 'neutral'
  return surface(surfaceId, 'sub_card', [
    card('sub_card', 'sub_content', tone),
    column('sub_content', ['sub_title', 'sub_line', 'sub_reason', 'sub_fairness']),
    text('sub_title', 'title', 'h3'),
    text('sub_line', 'voiceLine'),
    text('sub_reason', 'reason', 'caption'),
    text('sub_fairness', 'fairness', 'caption'),
  ], {
    title: error ? 'Subagent Link Failed' : plan?.a2uiSurfaceIntent.title ?? 'Subagent Standing By',
    voiceLine: error ?? plan?.voiceLine ?? 'Voidmind and Starmate channels are waiting for a command.',
    reason: plan?.reason ?? 'No active subagent plan yet.',
    fairness: plan?.fairnessNotes.join(' / ') ?? 'Fairness rules locked.',
  })
}
