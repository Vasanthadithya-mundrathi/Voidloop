import type { PlayerProfile, TelemetrySnapshot } from '../../shared/schemas'

export function analyzePlayer(telemetry: TelemetrySnapshot): PlayerProfile {
  const accuracy = telemetry.shotsFired === 0 ? 0 : telemetry.shotsHit / telemetry.shotsFired
  const vertical = telemetry.movementUp + telemetry.movementDown
  const horizontal = telemetry.movementLeft + telemetry.movementRight
  const movementBias =
    vertical < 5 && horizontal < 5
      ? 'stationary'
      : Math.abs(vertical - horizontal) < 12
        ? 'balanced'
        : vertical > horizontal
          ? 'vertical'
          : 'horizontal'

  const killsPerMinute = telemetry.timeSurvived > 0 ? telemetry.kills / (telemetry.timeSurvived / 60) : 0
  const aggression = killsPerMinute > 16 ? 'high' : killsPerMinute > 7 ? 'medium' : 'low'
  const preferredUpgrade =
    telemetry.powerUpsChosen.includes('fire_rate')
      ? 'fire_rate'
      : telemetry.powerUpsChosen.includes('shield_boost')
        ? 'shield'
        : telemetry.powerUpsChosen.includes('dash_damage')
          ? 'speed'
          : telemetry.powerUpsChosen.includes('slow_field')
            ? 'utility'
            : 'damage'

  const weakness =
    telemetry.damageTaken > 40
      ? 'boss_burst'
      : movementBias === 'vertical'
        ? 'side_pressure'
        : accuracy < 0.35
          ? 'swarm'
          : telemetry.kills < 8 && telemetry.timeSurvived > 35
            ? 'tank'
            : 'hazards'

  return {
    accuracy: Number(accuracy.toFixed(2)),
    damageTaken: telemetry.damageTaken,
    movementBias,
    aggression,
    weakness,
    preferredUpgrade,
    recommendation: recommendationFor({ movementBias, weakness, accuracy, damageTaken: telemetry.damageTaken }),
  }
}

function recommendationFor(input: {
  movementBias: PlayerProfile['movementBias']
  weakness: PlayerProfile['weakness']
  accuracy: number
  damageTaken: number
}) {
  if (input.weakness === 'side_pressure') {
    return 'Add horizontal pressure, but keep escape lanes visible.'
  }
  if (input.damageTaken > 30) {
    return 'Offer a shield route and telegraph boss attacks earlier.'
  }
  if (input.accuracy < 0.35) {
    return 'Use swarm lanes and offer spread fire as a recovery pick.'
  }
  if (input.movementBias === 'stationary') {
    return 'Nudge the pilot out of corners with slow hazards.'
  }
  return 'Escalate with mixed enemies and reward precise shooting.'
}
