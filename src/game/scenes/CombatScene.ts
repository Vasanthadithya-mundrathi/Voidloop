import Phaser from 'phaser'
import { spriteAssets } from '../phaser/assetManifest'
import { useGameStore } from '../../store/gameStore'
import type { EnemyType, GameEffect, PowerUpEffect, StagePlan, TelemetrySnapshot } from '../../shared/schemas'

type EnemySprite = Phaser.Physics.Arcade.Sprite & {
  hp: number
  enemyType: EnemyType
  fireAt?: number
}

type BossSprite = Phaser.Physics.Arcade.Sprite & {
  hp: number
  maxHp: number
  fireAt: number
  phaseIndex: number
  weakUntil: number
}

type HazardSprite = Phaser.Physics.Arcade.Sprite & {
  hazardKind?: 'asteroid' | 'laser_gate'
}

type BossRuntimeDesign = {
  hp: number
  scale: number
  tint: number
  coreColor: number
  accentColor: number
  telegraphMs: number
  phaseCadenceMs: number
  recoveryMs: number
  spawnDelayMs: number
}

const width = 960
const height = 640

export class CombatScene extends Phaser.Scene {
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys
  private wasd!: Record<'up' | 'down' | 'left' | 'right', Phaser.Input.Keyboard.Key>
  private fireKey!: Phaser.Input.Keyboard.Key
  private player!: Phaser.Physics.Arcade.Sprite
  private bullets!: Phaser.Physics.Arcade.Group
  private enemyBullets!: Phaser.Physics.Arcade.Group
  private enemies!: Phaser.Physics.Arcade.Group
  private hazards!: Phaser.Physics.Arcade.Group
  private stars!: Phaser.GameObjects.Group
  private backgroundDecor!: Phaser.GameObjects.Group
  private bossParts!: Phaser.GameObjects.Group
  private starmate?: Phaser.Physics.Arcade.Sprite
  private orbitDrone?: Phaser.Physics.Arcade.Sprite
  private boss?: BossSprite
  private bossHull?: Phaser.GameObjects.Container
  private weakPoint?: Phaser.GameObjects.Arc
  private shieldRing?: Phaser.GameObjects.Arc
  private bossHpBar?: Phaser.GameObjects.Graphics
  private bossPhaseLabel?: Phaser.GameObjects.Text
  private warningText?: Phaser.GameObjects.Text
  private coreOpenText?: Phaser.GameObjects.Text
  private phaseTelegraph?: Phaser.GameObjects.GameObject
  private weakPointTween?: Phaser.Tweens.Tween
  private shieldTween?: Phaser.Tweens.Tween
  private bossPartAngle = 0
  private currentStageVersion = -1
  private fireAt = 0
  private starmateFireAt = 0
  private starmateSupportUntil = 0
  private orbitDroneFireAt = 0
  private orbitDroneAngle = 0
  private plasmaBurstUntil = 0
  private waveTimers: Phaser.Time.TimerEvent[] = []
  private stageStartedAt = 0
  private nextTelemetryPush = 0
  private telemetry: TelemetrySnapshot = {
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

  constructor() {
    super('combat')
  }

  preload() {
    Object.entries(spriteAssets).forEach(([key, path]) => {
      this.load.image(key, path)
    })
  }

  create() {
    this.physics.world.setBounds(0, 0, width, height)
    this.cameras.main.setBackgroundColor('#030615')
    this.createStarfield()
    this.bossParts = this.add.group()

    this.cursors = this.input.keyboard!.createCursorKeys()
    this.wasd = {
      up: this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.W),
      down: this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.S),
      left: this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.A),
      right: this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.D),
    }
    this.fireKey = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE)

    this.bullets = this.physics.add.group({ classType: Phaser.Physics.Arcade.Sprite })
    this.enemyBullets = this.physics.add.group({ classType: Phaser.Physics.Arcade.Sprite })
    this.enemies = this.physics.add.group({ classType: Phaser.Physics.Arcade.Sprite })
    this.hazards = this.physics.add.group({ classType: Phaser.Physics.Arcade.Sprite })

    this.player = this.physics.add.sprite(width / 2, height - 92, 'player')
    this.player.setScale(0.58)
    this.player.setCollideWorldBounds(true)
    this.player.setDepth(10)
    this.player.body!.setSize(54, 54)

    this.physics.add.overlap(this.bullets, this.enemies, this.onBulletHitsEnemy as Phaser.Types.Physics.Arcade.ArcadePhysicsCallback, undefined, this)
    this.physics.add.overlap(this.bullets, this.enemyBullets, this.onBulletClearsEnemyBullet as Phaser.Types.Physics.Arcade.ArcadePhysicsCallback, undefined, this)
    this.physics.add.overlap(this.player, this.enemies, this.onPlayerDamaged as Phaser.Types.Physics.Arcade.ArcadePhysicsCallback, undefined, this)
    this.physics.add.overlap(this.player, this.enemyBullets, this.onPlayerDamaged as Phaser.Types.Physics.Arcade.ArcadePhysicsCallback, undefined, this)
    this.physics.add.overlap(this.player, this.hazards, this.onPlayerDamaged as Phaser.Types.Physics.Arcade.ArcadePhysicsCallback, undefined, this)

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.shieldTween?.stop()
      this.weakPointTween?.stop()
      this.tweens.killAll()
      this.time.removeAllEvents()
    })

    this.syncStageVersion()
  }

  update(time: number, delta: number) {
    this.scrollStars(delta)
    this.syncStageVersion()
    this.applyPendingEffects()

    const store = useGameStore.getState()
    if (store.phase === 'intro' || store.phase === 'transition' || store.phase === 'victory' || store.phase === 'defeat') {
      this.player.setVelocity(0)
      return
    }

    this.updatePlayer(delta)
    this.updateEnemies(time)
    this.updateHazards()
    this.updateBoss(time)
    this.updateStarmate(time)
    this.updateOrbitDrone(time, delta)
    this.checkStageCompletion()

    if (time > this.nextTelemetryPush) {
      this.telemetry.timeSurvived = Math.round((time - this.stageStartedAt) / 1000)
      this.telemetry.powerUpsChosen = store.telemetry.powerUpsChosen
      store.updateTelemetry({ ...this.telemetry })
      this.nextTelemetryPush = time + 600
    }
  }

  private createStarfield() {
    this.stars = this.add.group()
    this.backgroundDecor = this.add.group()
    for (let index = 0; index < 140; index += 1) {
      const star = this.add.rectangle(
        Phaser.Math.Between(0, width),
        Phaser.Math.Between(0, height),
        Phaser.Math.Between(1, 3),
        Phaser.Math.Between(1, 3),
        Phaser.Math.RND.pick([0x9adfff, 0xffffff, 0x8f5cff, 0x5fffd7]),
        Phaser.Math.FloatBetween(0.35, 0.9),
      )
      star.setData('speed', Phaser.Math.FloatBetween(18, 80))
      this.stars.add(star)
    }
  }

  private scrollStars(delta: number) {
    this.stars.getChildren().forEach((item) => {
      const star = item as Phaser.GameObjects.Rectangle
      star.y += (star.getData('speed') as number) * (delta / 1000)
      if (star.y > height + 4) {
        star.y = -4
        star.x = Phaser.Math.Between(0, width)
      }
    })
  }

  private syncStageVersion() {
    const store = useGameStore.getState()
    if (store.phase === 'combat' && store.stageVersion !== this.currentStageVersion) {
      this.startStage(store.activeStage)
    }
  }

  private startStage(stage: StagePlan) {
    this.currentStageVersion = useGameStore.getState().stageVersion
    this.stageStartedAt = this.time.now
    this.player.setPosition(width / 2, height - 92)
    this.player.clearTint()

    this.telemetry = {
      kills: 0,
      timeSurvived: 0,
      damageTaken: 0,
      shotsFired: 0,
      shotsHit: 0,
      movementUp: 0,
      movementDown: 0,
      movementLeft: 0,
      movementRight: 0,
      powerUpsChosen: useGameStore.getState().telemetry.powerUpsChosen,
    }

    this.clearGroups()
    this.boss?.destroy()
    this.boss = undefined
    this.clearBossVisuals()

    useGameStore.getState().setGameMessage(`Stage ${stage.stageNumber}: ${stage.stageName}`)
    this.tintStage(stage)
    this.renderStageBackdrop(stage)
    this.scheduleWaves(stage)
    this.scheduleAsteroids(stage)

    if (stage.boss.enabled) {
      const spawnDelay = stage.boss.runtime?.spawnDelayMs ?? this.bossDesign(stage).spawnDelayMs
      this.time.delayedCall(spawnDelay, () => this.spawnBoss(stage))
    }
  }

  private clearGroups() {
    this.waveTimers.forEach((timer) => timer.remove(false))
    this.waveTimers = []
    this.enemies.clear(true, true)
    this.enemyBullets.clear(true, true)
    this.bullets.clear(true, true)
    this.hazards.clear(true, true)
  }

  private clearBossVisuals() {
    this.warningText?.destroy()
    this.warningText = undefined
    this.coreOpenText?.destroy()
    this.coreOpenText = undefined
    this.phaseTelegraph?.destroy()
    this.phaseTelegraph = undefined
    this.weakPointTween?.stop()
    this.weakPointTween = undefined
    this.weakPoint?.destroy()
    this.weakPoint = undefined
    this.bossHpBar?.destroy()
    this.bossHpBar = undefined
    this.bossPhaseLabel?.destroy()
    this.bossPhaseLabel = undefined
    this.bossHull?.destroy()
    this.bossHull = undefined
    this.bossParts.clear(true, true)
  }

  private tintStage(stage: StagePlan) {
    const color = {
      blue_neon: '#030615',
      purple_void: '#090315',
      orange_solar: '#160805',
      green_toxic: '#03140d',
    }[stage.background.palette]
    this.cameras.main.setBackgroundColor(color)
  }

  private renderStageBackdrop(stage: StagePlan) {
    this.backgroundDecor.clear(true, true)
    const palette = {
      blue_neon: { planet: 0x1e6aff, accent: 0x8ee7ff, haze: 0x234f9a },
      purple_void: { planet: 0x6f3dff, accent: 0xff70c8, haze: 0x35145f },
      orange_solar: { planet: 0xf97316, accent: 0xffd166, haze: 0x6f1d08 },
      green_toxic: { planet: 0x16a34a, accent: 0x7dffb2, haze: 0x063b2c },
    }[stage.background.palette]

    if (stage.background.layers.includes('nebula')) {
      for (let index = 0; index < 4; index += 1) {
        const haze = this.add.ellipse(
          Phaser.Math.Between(120, width - 120),
          Phaser.Math.Between(80, height - 120),
          Phaser.Math.Between(180, 340),
          Phaser.Math.Between(70, 150),
          palette.haze,
          0.08,
        ).setDepth(0)
        this.backgroundDecor.add(haze)
      }
    }

    if (stage.background.layers.includes('planet')) {
      const planet = this.add.circle(width - 128, 118, 86, palette.planet, 0.42)
        .setStrokeStyle(4, palette.accent, 0.6)
        .setDepth(0)
      const glint = this.add.circle(width - 96, 95, 22, 0xffffff, 0.08).setDepth(0)
      this.backgroundDecor.addMultiple([planet, glint])
    }

    if (stage.background.layers.includes('asteroids') || stage.background.layers.includes('debris')) {
      for (let index = 0; index < 12; index += 1) {
        const rock = this.add.sprite(
          Phaser.Math.Between(30, width - 30),
          Phaser.Math.Between(20, height - 20),
          'meteor',
        )
        rock.setScale(Phaser.Math.FloatBetween(0.18, 0.38))
        rock.setAlpha(stage.background.layers.includes('asteroids') ? 0.32 : 0.18)
        rock.setDepth(1)
        this.backgroundDecor.add(rock)
      }
    }
  }

  private scheduleWaves(stage: StagePlan) {
    let offset = 800
    stage.enemyWaves.forEach((wave) => {
      const timer = this.time.delayedCall(offset, () => {
        for (let index = 0; index < wave.count; index += 1) {
          this.time.delayedCall(index * Math.max(90, wave.delayMs / 3), () => {
            this.spawnEnemy(wave.enemyType, wave.spawnPattern, index)
          })
        }
      })
      this.waveTimers.push(timer)
      offset += wave.count * 220 + wave.delayMs
    })
  }

  private scheduleAsteroids(stage: StagePlan) {
    const plan = stage.hazards?.asteroids
    if (!plan?.enabled || plan.count <= 0) return
    const startDelay = stage.stageNumber >= 3 ? 1800 : 2600
    for (let index = 0; index < plan.count; index += 1) {
      const timer = this.time.delayedCall(startDelay + index * Phaser.Math.Between(700, 1250), () => {
        if (useGameStore.getState().phase !== 'combat') return
        this.spawnAsteroid(plan.speed)
      })
      this.waveTimers.push(timer)
    }
  }

  private spawnAsteroid(speed: number) {
    const asteroid = this.hazards.get(Phaser.Math.Between(58, width - 58), -48, 'meteor') as HazardSprite
    asteroid.hazardKind = 'asteroid'
    asteroid.setActive(true).setVisible(true).setDepth(6)
    asteroid.setScale(Phaser.Math.FloatBetween(0.32, 0.58))
    asteroid.setAlpha(0.9)
    asteroid.setVelocity(Phaser.Math.Between(-28, 28), speed + Phaser.Math.Between(-12, 28))
    asteroid.setAngularVelocity(Phaser.Math.Between(-90, 90))
    asteroid.body!.setSize(54, 54)
    asteroid.setData('hazardKind', 'asteroid')
  }

  private updatePlayer(delta: number) {
    const speed = this.hasPowerUp('dash_damage') ? 330 : 280
    const velocity = new Phaser.Math.Vector2(0, 0)
    if (this.cursors.left?.isDown || this.wasd.left.isDown) {
      velocity.x -= 1
      this.telemetry.movementLeft += delta / 1000
    }
    if (this.cursors.right?.isDown || this.wasd.right.isDown) {
      velocity.x += 1
      this.telemetry.movementRight += delta / 1000
    }
    if (this.cursors.up?.isDown || this.wasd.up.isDown) {
      velocity.y -= 1
      this.telemetry.movementUp += delta / 1000
    }
    if (this.cursors.down?.isDown || this.wasd.down.isDown) {
      velocity.y += 1
      this.telemetry.movementDown += delta / 1000
    }
    velocity.normalize().scale(speed)
    this.player.setVelocity(velocity.x, velocity.y)

    if (this.fireKey.isDown || this.input.activePointer.isDown) {
      this.fire()
    }
  }

  private fire() {
    const store = useGameStore.getState()
    const hasFireRate = store.selectedPowerUps.some((powerUp) => powerUp.effect === 'fire_rate')
    const cooldown = hasFireRate ? 120 : 190
    if (this.time.now < this.fireAt) return
    this.fireAt = this.time.now + cooldown
    this.telemetry.shotsFired += 1

    const splitShot = store.selectedPowerUps.some((powerUp) => powerUp.effect === 'split_shot')
    const plasmaBurst = store.selectedPowerUps.some((powerUp) => powerUp.effect === 'plasma_burst') || this.time.now < this.plasmaBurstUntil
    const offsets = splitShot ? [-18, 0, 18] : [0]
    offsets.forEach((offset) => {
      const bullet = this.bullets.get(this.player.x + offset, this.player.y - 36, 'bullet') as Phaser.Physics.Arcade.Sprite
      bullet.setActive(true).setVisible(true).setScale(0.65).setDepth(8)
      bullet.setData('plasmaBurst', plasmaBurst)
      if (plasmaBurst) bullet.setTint(0xfff28f)
      else bullet.clearTint()
      bullet.setVelocity(offset * 5, -560)
      bullet.body!.setSize(10, 28)
    })
  }

  private spawnEnemy(enemyType: EnemyType, pattern: string, index: number) {
    const key = {
      swarm: 'enemySwarm',
      tank: 'enemyTank',
      sniper: 'enemySniper',
      charger: 'enemyCharger',
      shield: 'enemyShield',
    }[enemyType]

    const position = this.spawnPosition(pattern, index)
    const enemy = this.enemies.get(position.x, position.y, key) as EnemySprite
    enemy.setActive(true).setVisible(true).setDepth(7).setScale(enemyType === 'tank' ? 0.62 : 0.5)
    enemy.enemyType = enemyType
    enemy.hp = enemyType === 'tank' ? 5 : enemyType === 'shield' ? 4 : enemyType === 'sniper' ? 2 : 1
    enemy.fireAt = this.time.now + Phaser.Math.Between(800, 2200)
    enemy.body!.setSize(58, 42)

    const speed = enemyType === 'charger' ? 175 : enemyType === 'tank' ? 62 : 105
    this.physics.moveTo(enemy, this.player.x, this.player.y + Phaser.Math.Between(-80, 140), speed)
  }

  private spawnPosition(pattern: string, index: number) {
    if (pattern === 'left_right') {
      return { x: index % 2 === 0 ? -40 : width + 40, y: Phaser.Math.Between(80, 360) }
    }
    if (pattern === 'circle') {
      const angle = (index / 12) * Math.PI * 2
      return { x: width / 2 + Math.cos(angle) * 430, y: height / 2 + Math.sin(angle) * 260 }
    }
    if (pattern === 'split') {
      return { x: index % 2 === 0 ? Phaser.Math.Between(60, 240) : Phaser.Math.Between(720, 900), y: -40 }
    }
    if (pattern === 'spiral') {
      return { x: 120 + ((index * 90) % 720), y: -40 - index * 8 }
    }
    return { x: Phaser.Math.Between(80, width - 80), y: -40 }
  }

  private updateEnemies(time: number) {
    this.enemies.getChildren().forEach((item) => {
      const enemy = item as EnemySprite
      if (!enemy.active) return
      if (enemy.y > height + 80 || enemy.x < -120 || enemy.x > width + 120) {
        enemy.destroy()
        return
      }
      if ((enemy.enemyType === 'sniper' || enemy.enemyType === 'shield') && enemy.fireAt && time > enemy.fireAt) {
        this.enemyShoot(enemy)
        enemy.fireAt = time + Phaser.Math.Between(1500, 2500)
      }
    })
  }

  private updateHazards() {
    this.hazards.getChildren().forEach((item) => {
      const hazard = item as HazardSprite
      if (!hazard.active || hazard.getData('hazardKind') !== 'asteroid') return
      if (hazard.y > height + 80 || hazard.x < -120 || hazard.x > width + 120) {
        hazard.destroy()
      }
    })
  }

  private enemyShoot(enemy: Phaser.Physics.Arcade.Sprite) {
    const bullet = this.enemyBullets.get(enemy.x, enemy.y + 24, 'enemyBullet') as Phaser.Physics.Arcade.Sprite
    bullet.setActive(true).setVisible(true).setScale(0.52).setDepth(8)
    this.physics.moveTo(bullet, this.player.x, this.player.y, 260)
    bullet.body!.setSize(10, 28)
  }

  private bossDesign(stage: StagePlan): BossRuntimeDesign {
    const templateBase = {
      hive_core: { hp: 112, scale: 1.55, tint: 0xff5aa7, coreColor: 0xfff28f, accentColor: 0xff70c8 },
      orbital_titan: { hp: 96, scale: 1.48, tint: 0x8ff8ff, coreColor: 0xffffff, accentColor: 0x3fe7ff },
      laser_fortress: { hp: 104, scale: 1.52, tint: 0xffd166, coreColor: 0xfff28f, accentColor: 0xff5a3d },
      void_serpent: { hp: 90, scale: 1.42, tint: 0x9f7dff, coreColor: 0xff70c8, accentColor: 0x8f5cff },
    }[stage.boss.template]

    const pressure = Math.round(stage.difficultyBudget * 0.45) + stage.boss.phases.length * 8
    const runtime = stage.boss.runtime
    const hp = stage.stageId.startsWith('qa_')
      ? 58
      : Phaser.Math.Clamp(runtime?.health ?? templateBase.hp + pressure, 58, 140)
    return {
      hp,
      scale: templateBase.scale,
      tint: templateBase.tint,
      coreColor: templateBase.coreColor,
      accentColor: templateBase.accentColor,
      telegraphMs: runtime?.telegraphMs ?? (stage.boss.template === 'hive_core' ? 1180 : 980),
      phaseCadenceMs: runtime?.attackCadenceMs ?? (stage.boss.template === 'hive_core' ? 3600 : 3300),
      recoveryMs: runtime?.weakPointWindowMs ?? (stage.boss.weakness === 'weak_point' ? 2300 : 1600),
      spawnDelayMs: runtime?.spawnDelayMs ?? (stage.boss.template === 'hive_core' ? 3600 : 5200),
    }
  }

  private currentBossDesign(): BossRuntimeDesign {
    const design = this.boss?.getData('design') as BossRuntimeDesign | undefined
    return design ?? this.bossDesign(useGameStore.getState().activeStage)
  }

  private createBossPresentation(stage: StagePlan, design: BossRuntimeDesign) {
    this.clearBossVisuals()
    if (!this.boss) return

    const ring = this.add.circle(0, 0, 54, design.coreColor, 0.08)
      .setStrokeStyle(3, design.accentColor, 0.78)
    const core = this.add.circle(0, 0, 18, design.coreColor, 0.46)
      .setStrokeStyle(2, 0xffffff, 0.72)
    const leftClaw = this.add.rectangle(-72, 12, 42, 12, design.accentColor, 0.72)
    const rightClaw = this.add.rectangle(72, 12, 42, 12, design.accentColor, 0.72)
    const topCrown = this.add.rectangle(0, -46, 88, 9, design.accentColor, 0.62)
    const parts: Phaser.GameObjects.GameObject[] = [ring, core, leftClaw, rightClaw, topCrown]

    if (stage.boss.template === 'hive_core') {
      for (let index = 0; index < 6; index += 1) {
        const angle = (index / 6) * Math.PI * 2
        const node = this.add.circle(Math.cos(angle) * 74, Math.sin(angle) * 42, 9, design.accentColor, 0.72)
          .setStrokeStyle(2, design.coreColor, 0.9)
        node.setData('orbitIndex', index)
        parts.push(node)
      }
    }

    this.bossHull = this.add.container(this.boss.x, this.boss.y, parts)
      .setDepth(13)
    parts.forEach((part) => this.bossParts.add(part))

    this.bossHpBar = this.add.graphics().setDepth(32)
    this.bossPhaseLabel = this.add.text(width / 2, 78, `${stage.boss.name} / BREACH CORE`, {
      color: '#dff7ff',
      fontFamily: 'monospace',
      fontSize: '13px',
      backgroundColor: 'rgba(3, 6, 18, 0.68)',
      padding: { x: 8, y: 4 },
    }).setOrigin(0.5).setDepth(33)
    this.drawBossHealth()
  }

  private updateBossPresentation(time: number) {
    if (!this.boss?.active || !this.bossHull) return
    this.bossPartAngle += 0.012
    this.bossHull.setPosition(this.boss.x, this.boss.y)
    this.bossHull.setRotation(Math.sin(time / 900) * 0.05)
    this.coreOpenText?.setPosition(this.boss.x, this.boss.y + 46)

    this.bossParts.getChildren().forEach((part) => {
      const orbitIndex = part.getData('orbitIndex') as number | undefined
      if (orbitIndex === undefined || !(part instanceof Phaser.GameObjects.Arc)) return
      const angle = this.bossPartAngle + (orbitIndex / 6) * Math.PI * 2
      part.setPosition(Math.cos(angle) * 78, Math.sin(angle) * 46)
    })
  }

  private drawBossHealth() {
    if (!this.boss?.active || !this.bossHpBar) return
    const design = this.currentBossDesign()
    const barWidth = 320
    const x = width / 2 - barWidth / 2
    const y = 94
    const pct = Phaser.Math.Clamp(this.boss.hp / this.boss.maxHp, 0, 1)
    this.bossHpBar.clear()
    this.bossHpBar.fillStyle(0x050816, 0.82).fillRoundedRect(x - 4, y - 4, barWidth + 8, 18, 4)
    this.bossHpBar.lineStyle(1, design.accentColor, 0.92).strokeRoundedRect(x - 4, y - 4, barWidth + 8, 18, 4)
    this.bossHpBar.fillStyle(design.coreColor, 0.92).fillRect(x, y, barWidth * pct, 10)
    this.bossHpBar.fillStyle(0xffffff, 0.5)
    for (let index = 1; index < 8; index += 1) {
      this.bossHpBar.fillRect(x + (barWidth / 8) * index, y, 1, 10)
    }
  }

  private drawPhaseTelegraph(phase: string, design: BossRuntimeDesign) {
    this.phaseTelegraph?.destroy()
    if (phase === 'laser_sweep') {
      this.phaseTelegraph = this.add.text(width / 2, 132, 'SAFE LANES BETWEEN RED GATES', {
        color: '#fff2bf',
        fontFamily: 'monospace',
        fontSize: '13px',
        backgroundColor: 'rgba(60, 8, 20, 0.68)',
        padding: { x: 8, y: 4 },
      }).setOrigin(0.5).setDepth(29)
      return
    }

    if (phase === 'gravity_pulse' && this.boss) {
      const ring = this.add.circle(this.boss.x, this.boss.y, 74, design.coreColor, 0.06)
        .setStrokeStyle(3, design.coreColor, 0.85)
        .setDepth(15)
      this.phaseTelegraph = ring
      this.tweens.add({ targets: ring, radius: 180, alpha: 0.22, duration: design.telegraphMs, ease: 'Sine.easeOut' })
      return
    }

    if (phase === 'drone_summon') {
      const markerGroup = this.add.container(0, 0).setDepth(15)
      for (let index = 0; index < 5; index += 1) {
        const x = index % 2 === 0 ? 170 + index * 80 : width - 170 - index * 70
        const marker = this.add.circle(x, 88 + index * 18, 18, design.accentColor, 0.08)
          .setStrokeStyle(2, design.accentColor, 0.9)
        markerGroup.add(marker)
      }
      this.phaseTelegraph = markerGroup
      return
    }

    const shield = this.add.rectangle(width / 2, 140, 300, 18, design.accentColor, 0.18)
      .setStrokeStyle(2, design.accentColor, 0.78)
      .setDepth(15)
    this.phaseTelegraph = shield
  }

  private spawnBoss(stage: StagePlan) {
    if (this.boss || useGameStore.getState().phase !== 'combat') return
    const design = this.bossDesign(stage)
    useGameStore.getState().setGameMessage(`Boss breach: ${stage.boss.name}`)
    this.boss = this.physics.add.sprite(width / 2, 108, 'boss') as BossSprite
    this.boss.setScale(design.scale).setDepth(9).setTint(design.tint)
    this.boss.hp = design.hp
    this.boss.maxHp = this.boss.hp
    this.boss.fireAt = this.time.now + 1400
    this.boss.phaseIndex = 0
    this.boss.weakUntil = 0
    this.boss.setData('design', design)
    this.boss.setData('enraged', false)
    this.boss.body!.setSize(86, 58)
    this.physics.add.overlap(this.bullets, this.boss, this.onBulletHitsBoss as Phaser.Types.Physics.Arcade.ArcadePhysicsCallback, undefined, this)
    this.tweens.add({ targets: this.boss, x: width / 2 + 180, duration: 1800, yoyo: true, repeat: -1, ease: 'Sine.inOut' })
    this.createBossPresentation(stage, design)
    this.runBossPhase()
  }

  private updateBoss(time: number) {
    if (!this.boss?.active) return
    this.updateBossPresentation(time)
    this.drawBossHealth()
    if (!this.boss.getData('enraged') && this.boss.hp <= this.boss.maxHp * 0.36) {
      this.boss.setData('enraged', true)
      this.boss.setTint(0xff70c8)
      this.cameras.main.shake(260, 0.007)
      useGameStore.getState().setGameMessage(`${useGameStore.getState().activeStage.boss.name} enters its breach-heart phase.`)
    }
    if (time > this.boss.fireAt) {
      this.runBossPhase()
    }
    this.weakPoint?.setPosition(this.boss.x, this.boss.y)
  }

  private runBossPhase() {
    if (!this.boss?.active) return
    const design = this.currentBossDesign()
    const stage = useGameStore.getState().activeStage
    const phases = stage.boss.phases.length > 0 ? stage.boss.phases : ['laser_sweep']
    const phase = phases[this.boss.phaseIndex % phases.length]
    this.boss.phaseIndex += 1
    this.showBossWarning(stage, phase, design)
    const enrageBonus = this.boss.getData('enraged') ? -360 : 0
    this.boss.fireAt = this.time.now + design.phaseCadenceMs + enrageBonus
    this.time.delayedCall(design.telegraphMs, () => {
      if (!this.boss?.active || useGameStore.getState().phase !== 'combat') return
      if (phase === 'drone_summon') this.bossDroneSummon()
      else if (phase === 'gravity_pulse') this.bossGravityPulse()
      else if (phase === 'shield_rotate') this.bossShieldRotate()
      else this.bossLaserSweep()
      this.openBossWeakWindow(design)
    })
  }

  private showBossWarning(stage: StagePlan, phase: string, design: BossRuntimeDesign) {
    const label = phase.replaceAll('_', ' ').toUpperCase()
    useGameStore.getState().setGameMessage(`WARNING: ${stage.boss.name} is charging ${label}.`)
    this.warningText?.destroy()
    this.warningText = this.add.text(width / 2, 48, `WARNING: ${label}`, {
      color: '#fff2bf',
      fontFamily: 'monospace',
      fontSize: '22px',
      backgroundColor: 'rgba(60, 8, 20, 0.74)',
      padding: { x: 10, y: 6 },
    }).setOrigin(0.5).setDepth(30)
    this.bossPhaseLabel?.setText(`${stage.boss.name} / ${label}`)
    this.drawPhaseTelegraph(phase, design)
    this.time.delayedCall(design.telegraphMs + 220, () => {
      this.phaseTelegraph?.destroy()
      this.phaseTelegraph = undefined
    })
    this.tweens.add({
      targets: this.warningText,
      alpha: 0.2,
      yoyo: true,
      repeat: 3,
      duration: 120,
      onComplete: () => {
        this.warningText?.destroy()
        this.warningText = undefined
      },
    })
    this.cameras.main.shake(220, 0.006)
  }

  private bossVolley(speed = 270) {
    if (!this.boss) return
    for (let index = -2; index <= 2; index += 1) {
      const bullet = this.enemyBullets.get(this.boss.x + index * 28, this.boss.y + 30, 'enemyBullet') as Phaser.Physics.Arcade.Sprite
      bullet.setActive(true).setVisible(true).setScale(0.72).setDepth(8)
      bullet.setVelocity(index * 48, speed)
    }
  }

  private bossLaserSweep() {
    const bossName = useGameStore.getState().activeStage.boss.name
    this.createLaserGates(1600, `${bossName} sweeps laser gates. Stay between the red lanes.`)
    this.bossVolley(250)
  }

  private bossDroneSummon() {
    useGameStore.getState().setGameMessage(`${useGameStore.getState().activeStage.boss.name} opens drone pods. Clear the escorts before they box you in.`)
    for (let index = 0; index < 5; index += 1) {
      this.time.delayedCall(index * 160, () => this.spawnEnemy(index % 2 === 0 ? 'swarm' : 'charger', 'split', index))
    }
  }

  private bossGravityPulse() {
    if (!this.boss) return
    useGameStore.getState().setGameMessage(`${useGameStore.getState().activeStage.boss.name} releases a gravity pulse. Slip through the open wedge.`)
    const pulse = this.add.circle(this.boss.x, this.boss.y, 38, 0xfff28f, 0.16)
      .setStrokeStyle(3, 0xfff28f, 0.9)
      .setDepth(16)
    this.tweens.add({
      targets: pulse,
      radius: 150,
      alpha: 0,
      duration: 520,
      onComplete: () => pulse.destroy(),
    })
    for (let index = 0; index < 12; index += 1) {
      if (index === 3 || index === 4) continue
      const angle = (index / 12) * Math.PI * 2
      const bullet = this.enemyBullets.get(this.boss.x, this.boss.y + 12, 'enemyBullet') as Phaser.Physics.Arcade.Sprite
      bullet.setActive(true).setVisible(true).setScale(0.62).setDepth(8)
      bullet.setVelocity(Math.cos(angle) * 190, Math.sin(angle) * 190)
    }
  }

  private bossShieldRotate() {
    useGameStore.getState().setGameMessage(`${useGameStore.getState().activeStage.boss.name} rotates shields and calls guards.`)
    for (let index = 0; index < 3; index += 1) this.spawnEnemy('shield', 'circle', index)
    this.bossVolley(220)
  }

  private openBossWeakWindow(design = this.currentBossDesign()) {
    if (!this.boss?.active) return
    this.boss.weakUntil = this.time.now + design.recoveryMs
    this.markWeakPoint()
    this.coreOpenText?.destroy()
    this.coreOpenText = this.add.text(this.boss.x, this.boss.y + 46, 'CORE OPEN', {
      color: '#fff2bf',
      fontFamily: 'monospace',
      fontSize: '14px',
      backgroundColor: 'rgba(5, 8, 18, 0.78)',
      padding: { x: 8, y: 4 },
    }).setOrigin(0.5).setDepth(31)
    this.time.delayedCall(design.recoveryMs, () => {
      this.coreOpenText?.destroy()
      this.coreOpenText = undefined
      this.weakPointTween?.stop()
      this.weakPoint?.destroy()
      this.weakPoint = undefined
    })
  }

  private updateStarmate(time: number) {
    if (!this.starmate?.active) return
    this.starmate.setPosition(
      Phaser.Math.Linear(this.starmate.x, this.player.x - 54, 0.08),
      Phaser.Math.Linear(this.starmate.y, this.player.y + 22, 0.08),
    )
    if (time < this.starmateSupportUntil || this.boss?.active) {
      this.supportFire()
    }
  }

  private supportFire() {
    if (!this.starmate || this.time.now < this.starmateFireAt) return
    const target = this.boss ?? (this.enemies.getFirstAlive() as Phaser.Physics.Arcade.Sprite | null)
    if (!target) return
    this.starmateFireAt = this.time.now + 650
    const bullet = this.bullets.get(this.starmate.x, this.starmate.y - 20, 'bullet') as Phaser.Physics.Arcade.Sprite
    bullet.setTint(0x7dffb2).setData('plasmaBurst', false).setActive(true).setVisible(true).setScale(0.45).setDepth(8)
    this.physics.moveTo(bullet, target.x, target.y, 420)
  }

  private updateOrbitDrone(time: number, delta: number) {
    if (!this.orbitDrone?.active) return
    this.orbitDroneAngle += delta / 650
    this.orbitDrone.setPosition(
      this.player.x + Math.cos(this.orbitDroneAngle) * 72,
      this.player.y + Math.sin(this.orbitDroneAngle) * 48,
    )
    if (time < this.orbitDroneFireAt) return
    this.orbitDroneFireAt = time + 820
    const target = this.boss ?? (this.enemies.getFirstAlive() as Phaser.Physics.Arcade.Sprite | null)
    if (!target) return
    const bullet = this.bullets.get(this.orbitDrone.x, this.orbitDrone.y, 'bullet') as Phaser.Physics.Arcade.Sprite
    bullet.setTint(0x8ff8ff).setData('plasmaBurst', false).setActive(true).setVisible(true).setScale(0.42).setDepth(8)
    this.physics.moveTo(bullet, target.x, target.y, 380)
  }

  private onBulletHitsEnemy(rawBullet: Phaser.GameObjects.GameObject, rawEnemy: Phaser.GameObjects.GameObject) {
    const bullet = rawBullet as Phaser.Physics.Arcade.Sprite
    const enemy = rawEnemy as EnemySprite
    const plasmaBurst = Boolean(bullet.getData('plasmaBurst'))
    bullet.destroy()
    enemy.hp -= 1
    this.telemetry.shotsHit += 1
    if (enemy.hp <= 0) {
      this.telemetry.kills += 1
      if (this.hasPowerUp('health_leech')) {
        this.telemetry.damageTaken = Math.max(0, this.telemetry.damageTaken - 2)
      }
      this.smallExplosion(enemy.x, enemy.y)
      if (plasmaBurst) this.plasmaExplosion(enemy.x, enemy.y)
      enemy.destroy()
    } else {
      enemy.setTint(0xffffff)
      this.time.delayedCall(80, () => enemy.clearTint())
    }
  }

  private onBulletHitsBoss(rawBullet: Phaser.GameObjects.GameObject, rawBoss: Phaser.GameObjects.GameObject) {
    const boss = rawBoss as BossSprite
    const bullet = rawBullet as Phaser.Physics.Arcade.Sprite
    const plasmaBurst = Boolean(bullet.getData('plasmaBurst'))
    bullet.destroy()
    const weakHit = this.time.now < boss.weakUntil
    const damage = weakHit
      ? plasmaBurst || this.hasPowerUp('plasma_burst') ? 4 : 3
      : plasmaBurst || this.hasPowerUp('plasma_burst') ? 2 : 1
    boss.hp -= damage
    this.telemetry.shotsHit += 1
    boss.setTint(0xffd7f5)
    this.time.delayedCall(70, () => {
      if (!boss.active) return
      if (boss.getData('enraged')) boss.setTint(0xff70c8)
      else boss.setTint(this.currentBossDesign().tint)
    })
    if (boss.hp <= 0) {
      this.smallExplosion(boss.x, boss.y, 1.9)
      boss.destroy()
      this.boss = undefined
      this.clearBossVisuals()
      useGameStore.getState().updateTelemetry({ ...this.telemetry })
      useGameStore.getState().setGameMessage('Earth shield stabilized. VOIDLOOP demo complete.')
      useGameStore.setState({ phase: 'victory' })
    } else if (plasmaBurst) {
      this.plasmaExplosion(boss.x, boss.y)
    }
  }

  private onBulletClearsEnemyBullet(rawBullet: Phaser.GameObjects.GameObject, rawEnemyBullet: Phaser.GameObjects.GameObject) {
    rawBullet.destroy()
    rawEnemyBullet.destroy()
  }

  private onPlayerDamaged(_rawPlayer: Phaser.GameObjects.GameObject, rawThreat: Phaser.GameObjects.GameObject) {
    const store = useGameStore.getState()
    const shielded = this.shieldRing?.active
    rawThreat.destroy()
    if (shielded) {
      this.shieldRing?.destroy()
      this.shieldRing = undefined
      this.shieldTween?.stop()
      this.shieldTween = undefined
      return
    }
    this.telemetry.damageTaken += 8
    store.updateTelemetry({ ...this.telemetry })
    this.cameras.main.shake(180, 0.005)
    store.setGameMessage('Hull breach warning. Keep moving.')
    this.player.setTint(0xff6b6b)
    this.time.delayedCall(130, () => this.player.clearTint())
    if (this.telemetry.damageTaken >= 100) {
      store.setGameMessage('Earth shield line failed. Reset the sim and run it back.')
      useGameStore.setState({ phase: 'defeat' })
    }
  }

  private smallExplosion(x: number, y: number, scale = 1) {
    const burst = this.add.circle(x, y, 10 * scale, 0x8ff8ff, 0.8).setDepth(20)
    this.tweens.add({
      targets: burst,
      radius: 34 * scale,
      alpha: 0,
      duration: 260,
      onComplete: () => burst.destroy(),
    })
  }

  private applyPendingEffects() {
    const effects = useGameStore.getState().consumeEffects()
    effects.forEach((effect) => this.applyEffect(effect))
  }

  private applyEffect(effect: GameEffect) {
    if (effect.type === 'side_pressure') {
      for (let index = 0; index < 6 + effect.intensity * 2; index += 1) {
        this.time.delayedCall(index * 160, () => this.spawnEnemy('charger', 'left_right', index))
      }
    }
    if (effect.type === 'laser_gates') {
      this.createLaserGates(effect.durationMs || 4500)
    }
    if (effect.type === 'shield_drones') {
      for (let index = 0; index < 3; index += 1) this.spawnEnemy('shield', 'split', index)
    }
    if (effect.type === 'boss_phase_mutation') {
      this.runBossPhase()
      useGameStore.getState().setGameMessage('Voidmind mutates the boss phase.')
    }
    if (effect.type === 'shield_pulse') {
      this.createShield(effect.durationMs || 7000)
    }
    if (effect.type === 'weak_point_marker') {
      this.markWeakPoint(true)
    }
    if (effect.type === 'support_fire') {
      this.ensureStarmate()
      this.starmateSupportUntil = this.time.now + Math.max(effect.durationMs, 5000)
    }
    if (effect.type === 'warning_timing') {
      useGameStore.getState().setGameMessage('Starmate warning: beam lanes incoming.')
    }
    if (effect.type === 'orbit_drone') {
      this.createOrbitDrone(effect.durationMs || 16000)
    }
    if (effect.type === 'plasma_burst') {
      this.plasmaBurstUntil = this.time.now + Math.max(effect.durationMs, 8000)
      useGameStore.getState().setGameMessage('Plasma Burst armed. Your shots now pop on contact.')
    }
    if (effect.type === 'slow_field') {
      this.createSlowField(effect.durationMs || 8000)
    }
    if (effect.type === 'split_shot_ready') {
      useGameStore.getState().setGameMessage('Split shot online. Your cannon now opens three lanes.')
    }
    if (effect.type === 'fire_rate_ready') {
      useGameStore.getState().setGameMessage('Fire-rate tempo online. Cannon cycling accelerated.')
    }
  }

  private createLaserGates(durationMs: number, message = 'Voidmind deploys horizontal laser gates.') {
    useGameStore.getState().setGameMessage(message)
    const lanes = [180, 320, 460]
    lanes.forEach((y, index) => {
      const telegraph = this.add.rectangle(width / 2, y, width, 8, 0xff4d7d, 0.25).setDepth(4)
      this.tweens.add({ targets: telegraph, alpha: 0.75, yoyo: true, repeat: 4, duration: 120 })
      this.time.delayedCall(700 + index * 160, () => {
        const gate = this.hazards.get(width / 2, y, 'enemyBullet') as HazardSprite
        gate.hazardKind = 'laser_gate'
        gate.setDisplaySize(width, 12).setActive(true).setVisible(true).setDepth(6).setTint(0xff2d55)
        gate.body!.setSize(width, 12)
        gate.setData('hazardKind', 'laser_gate')
        telegraph.destroy()
        this.time.delayedCall(durationMs, () => gate.destroy())
      })
    })
  }

  private createShield(durationMs = 7000) {
    this.ensureStarmate()
    this.shieldTween?.stop()
    this.shieldRing?.destroy()
    this.shieldRing = this.add.circle(this.player.x, this.player.y, 54, 0x3fe7ff, 0.18).setStrokeStyle(3, 0x8ff8ff, 0.9)
    this.shieldRing.setDepth(12)
    this.shieldTween = this.tweens.add({
      targets: this.shieldRing,
      radius: 68,
      alpha: 0.34,
      yoyo: true,
      repeat: -1,
      duration: 360,
    })
    this.time.addEvent({
      delay: 16,
      repeat: 360,
      callback: () => this.shieldRing?.setPosition(this.player.x, this.player.y),
    })
    this.time.delayedCall(durationMs, () => {
      this.shieldTween?.stop()
      this.shieldRing?.destroy()
      this.shieldRing = undefined
      this.shieldTween = undefined
    })
  }

  private ensureStarmate() {
    if (this.starmate?.active) return
    this.starmate = this.physics.add.sprite(this.player.x - 54, this.player.y + 28, 'starmate')
    this.starmate.setScale(0.42).setDepth(11)
    useGameStore.getState().setGameMessage('Starmate protocol active. Cover ship deployed.')
  }

  private createOrbitDrone(durationMs: number) {
    this.orbitDrone?.destroy()
    this.orbitDrone = this.physics.add.sprite(this.player.x + 64, this.player.y, 'power')
    this.orbitDrone.setScale(0.62).setDepth(12).setTint(0x8ff8ff)
    this.orbitDroneFireAt = this.time.now + 300
    useGameStore.getState().setGameMessage('Orbit Drone deployed. It will fire under cooldown.')
    this.time.delayedCall(durationMs, () => {
      this.orbitDrone?.destroy()
      this.orbitDrone = undefined
    })
  }

  private createSlowField(durationMs: number) {
    const field = this.add.circle(this.player.x, this.player.y, 92, 0x7dffb2, 0.1)
      .setStrokeStyle(2, 0x7dffb2, 0.7)
      .setDepth(5)
    const follow = this.time.addEvent({
      delay: 16,
      repeat: Math.ceil(durationMs / 16),
      callback: () => {
        field.setPosition(this.player.x, this.player.y)
        this.enemies.getChildren().forEach((item) => {
          const enemy = item as Phaser.Physics.Arcade.Sprite
          if (!enemy.active) return
          if (Phaser.Math.Distance.Between(enemy.x, enemy.y, this.player.x, this.player.y) < 120) {
            enemy.setVelocity(enemy.body!.velocity.x * 0.92, enemy.body!.velocity.y * 0.92)
          }
        })
      },
    })
    this.tweens.add({
      targets: field,
      radius: 108,
      alpha: 0.18,
      yoyo: true,
      repeat: -1,
      duration: 380,
    })
    this.time.delayedCall(durationMs, () => {
      follow.remove(false)
      field.destroy()
    })
    useGameStore.getState().setGameMessage('Slow Field active. Enemies entering the ring lose momentum.')
  }

  private markWeakPoint(requireStarmate = false) {
    if (requireStarmate) this.ensureStarmate()
    if (!this.boss?.active) return
    this.weakPointTween?.stop()
    this.weakPoint?.destroy()
    this.weakPoint = this.add.circle(this.boss.x, this.boss.y, 20, 0xfff28f, 0.18)
    this.weakPoint.setStrokeStyle(3, 0xfff28f, 1).setDepth(14)
    this.weakPointTween = this.tweens.add({ targets: this.weakPoint, scale: 1.35, yoyo: true, repeat: -1, duration: 420 })
  }

  private plasmaExplosion(x: number, y: number) {
    this.smallExplosion(x, y, 1.25)
    this.enemies.getChildren().forEach((item) => {
      const enemy = item as EnemySprite
      if (!enemy.active) return
      if (Phaser.Math.Distance.Between(enemy.x, enemy.y, x, y) < 74) {
        enemy.hp -= 1
        if (enemy.hp <= 0) {
          this.telemetry.kills += 1
          enemy.destroy()
        }
      }
    })
  }

  private hasPowerUp(effect: PowerUpEffect) {
    return useGameStore.getState().selectedPowerUps.some((powerUp) => powerUp.effect === effect)
  }

  private checkStageCompletion() {
    const store = useGameStore.getState()
    const stage = store.activeStage
    const enemyCount = this.enemies.countActive(true)
    const enoughKills = this.telemetry.kills >= stage.enemyWaves.reduce((sum, wave) => sum + Math.min(wave.count, 12), 0)
    if (stage.stageNumber === 1 && enoughKills && enemyCount === 0 && !store.nextStage && store.directorStatus === 'idle') {
      store.setGameMessage('First wave cleared. Gemini Director can build the next stage.')
    }
    if (stage.stageNumber === 2 && enoughKills && enemyCount === 0 && !store.nextStage && store.directorStatus === 'idle') {
      store.setGameMessage('Second breach cleared. Gemini Director can build the finale.')
    }
  }
}
