import { useEffect, useRef } from 'react'
import Phaser from 'phaser'
import { CombatScene } from './scenes/CombatScene'

export function PhaserGame() {
  const parentRef = useRef<HTMLDivElement | null>(null)
  const gameRef = useRef<Phaser.Game | null>(null)

  useEffect(() => {
    if (!parentRef.current || gameRef.current) return

    gameRef.current = new Phaser.Game({
      type: Phaser.AUTO,
      parent: parentRef.current,
      width: 960,
      height: 640,
      backgroundColor: '#030615',
      pixelArt: true,
      audio: {
        noAudio: true,
      },
      physics: {
        default: 'arcade',
        arcade: {
          debug: false,
        },
      },
      scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
      },
      scene: [CombatScene],
    })

    return () => {
      gameRef.current?.destroy(true)
      gameRef.current = null
    }
  }, [])

  return <div className="game-canvas-shell" ref={parentRef} />
}
