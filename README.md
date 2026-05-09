# VOIDLOOP: Planet Defender

VOIDLOOP is a Generative UI Global Hackathon vertical slice: a pixel-space survival game where the AI builds the next challenge while the player survives the current one, then enters the fight as either **Starmate** or **Voidmind**.

The playable game runs in Phaser. The surrounding AI layer is React, Zustand, Express, Gemini, Blaxel, Codex fallback, CopilotKit debug wiring, and A2UI-style generated surfaces.

## Pitch

**No fixed levels. No fixed UI. The agent becomes the game director.**

The player defends Earth orbit as a named pilot. The game watches accuracy, damage taken, movement bias, kill speed, and upgrade choices. That telemetry is sent to the backend, where AI systems generate structured stage plans, AlienWiki entries, power-up cards, boss warnings, and subagent actions.

## What Is Working

- Three-stage demo flow: codename -> Level 1 -> generated Stage 2 -> generated Stage 3 boss.
- Phaser shooter with movement, shooting, enemies, waves, collisions, health, score, power-ups, boss attacks, game-over screen, and victory screen.
- Clean left-side AI comms feed with no user input.
- Codename input, power-up choice, reset, lives, and mode button live inside the cockpit/game viewport.
- A2UI mission, AlienWiki, power-up, stage preview, boss warning, mode, victory, defeat, and subagent surfaces.
- Gemini Game Director for structured stage/story/boss/power-up generation.
- Codex headless director fallback for demo safety when Gemini is unavailable or overloaded.
- Blaxel Subagent for Starmate and Voidmind mode decisions.
- CopilotKit runtime/provider mounted as a hidden judge/debug bridge.
- Zod validation before generated content is applied to gameplay.

## Architecture

```text
React + Zustand App
|
|-- Left AI Comms Panel
|   |-- AI feed: Earth Command, Astra, Game Director, AlienWiki, Starmate, Voidmind
|   |-- A2UI renderer for generated surfaces
|   |-- compact system status and debug toggle
|
|-- Phaser Game Canvas
|   |-- codename input overlay
|   |-- player ship, enemies, bullets, boss, power-ups
|   |-- cockpit power button: Neutral -> Starmate -> Voidmind
|   |-- transition, defeat, and victory overlays
|
|-- Express Backend
|   |-- /api/config
|   |-- /api/generate-stage
|   |-- /api/subagent/health
|   |-- /api/subagent/starmate-action
|   |-- /api/subagent/mastermind-action
|   |-- /api/copilotkit
|
|-- AI Providers
|   |-- Gemini: stage, story, boss, AlienWiki, power-up JSON
|   |-- Codex: local headless fallback stage JSON
|   |-- Blaxel: Starmate/Voidmind action JSON
```

## How Generation Works

VOIDLOOP uses a locked generation pipeline:

1. Phaser records telemetry during combat: shots fired, shots hit, damage taken, kills, survival time, movement direction, and selected upgrades.
2. Zustand derives a player profile: accuracy, movement bias, aggression, weakness, preferred upgrade, and recommendation.
3. The frontend asks the backend for the next stage through `/api/generate-stage`.
4. Gemini receives the player profile, current level, and current mode, then returns JSON only.
5. The backend validates the response with Zod using the stage schema, including boss runtime tuning and asteroid hazards.
6. The backend enforces demo rules, including Stage 3 always having a killable boss with warning windows.
7. If Gemini fails or gets overloaded, Codex runs headless with a JSON schema and returns a fallback stage. If that fails, a local deterministic stage factory is used.
8. The backend returns the validated `stage`, the generation `source`, and generated `a2uiMessages`.
9. React renders the A2UI surface on the left panel and passes the stage to Phaser through Zustand.
10. Phaser applies only approved gameplay values: enemy types, spawn patterns, boss phases, background palette, and power-up effects.

The important rule is:

```text
AI decides design. The game engine enforces rules.
```

## A2UI In This Project

The project uses A2UI v0.8 JSONL-style message ordering, not a static hardcoded panel. Each generated surface is delivered as:

- `surfaceUpdate`: component tree definition.
- `dataModelUpdate`: typed adjacency-list data entries for that surface.
- `beginRendering`: tells the client which component root to render.

Current A2UI surfaces:

- Mission intro.
- AlienWiki card.
- Power-up readout.
- Mode switch status.
- Next-stage preview.
- Boss warning.
- Victory result.
- Game-over result.
- Starmate/Voidmind subagent alert.

The renderer is intentionally small and fixed-schema for demo reliability, but the data and surface messages are produced at runtime.

## Gemini Game Director

Gemini is used for structured JSON generation only. It does not write or execute code during gameplay.

Gemini generates:

- mission intro, planet, faction, and first AlienWiki entry
- stage name and biome
- story beat
- background palette and layers
- enemy waves
- boss template, name, phases, weakness, and runtime tuning
- asteroid hazard count and speed
- three power-ups
- AlienWiki entry
- A2UI stage preview data

All Gemini output must pass `StagePlanSchema` before it touches the game.

## Blaxel Subagent

Blaxel powers the agent-entry layer. The backend calls the Blaxel Chat Completions-compatible endpoint with server-side credentials only.

Blaxel returns validated JSON:

- `mode`
- `voiceLine`
- `reason`
- `gameEffects`
- `a2uiSurfaceIntent`
- `fairnessNotes`

In **Starmate** mode, Blaxel can request support actions such as shield pulse, weak-point marker, warning timing, or support fire.

In **Voidmind/Mastermind** mode, Blaxel can request fair pressure such as laser gates, side pressure, shield drones, or boss phase mutation.

The game still enforces fairness. Starmate cannot win alone, and Voidmind cannot create unavoidable attacks.

## Codex Fallback

Codex is not used as a player-facing chatbot. It is used as a demo-safe local director fallback through `codex exec` in headless mode.

If Gemini is unavailable, the backend can ask Codex to generate one stage JSON file using the same schema. Codex runs with a read-only sandbox, no file edits, and strict structured output.

## CopilotKit

CopilotKit is mounted as a debug/judge bridge at `/api/copilotkit`.

The visible product is not a chatbot. The debug toggle shows runtime/provider status for judges and testing, while the player-facing left panel remains a clean AI feedback feed.

## Game Rules

- Boss attacks follow: warning -> attack -> recovery.
- Stage 3 always has a boss.
- Bosses include validated runtime tuning: health, cadence, telegraph, weak-point window, and spawn delay.
- Asteroids are generated as readable hazards, not only background decoration.
- Voidmind can add pressure but must leave safe lanes.
- Starmate can shield, mark weak points, warn, or assist fire, but cannot make the player invincible.
- Power-ups must visibly change gameplay quickly.
- AI lines are deduplicated in the recent feed.
- Generated outputs are validated before use.
- API keys stay on the backend.

## Demo Path

1. Open the app and enter a codename inside the game cockpit.
2. Fight Level 1 while the AI comms feed explains what it observes.
3. The Game Director generates Stage 2 in the background.
4. Pick one generated power-up from the cockpit transition overlay.
5. Launch the next breach.
6. Press the cockpit power button to cycle:
   - Neutral
   - Starmate
   - Voidmind
   - Neutral
7. Reach Stage 3 and fight the Hive Core boss.
8. Show either the A2UI victory or A2UI game-over overlay.

## Run Locally

```bash
npm install
cp .env.example .env
npm run dev
```

Open:

```text
http://localhost:5173
```

Backend:

```text
http://localhost:8787
```

## Environment

```bash
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.1-flash-lite
DIRECTOR_PROVIDER=gemini

CODEX_DIRECTOR_ENABLED=true
CODEX_COMMAND=codex
CODEX_MODEL=
CODEX_TIMEOUT_MS=55000

BLAXEL_API_KEY=
BLAXEL_WORKSPACE=vasanthfeb13
BLAXEL_MODEL=sandbox-openai
BLAXEL_DEBUG=true

COPILOT_RUNTIME_URL=/api/copilotkit
PORT=8787
```

Do not commit `.env`. Use `.env.example` for setup reference.

## Useful Checks

```bash
npm run lint -- --max-warnings=0
npm run build
curl -sS http://localhost:8787/api/config
curl -sS http://localhost:8787/api/subagent/health
```

## Demo QA Routes

In development only, the app supports fast QA routes:

```text
http://localhost:5173/?qa=boss
http://localhost:5173/?qa=boss&phase=laser_sweep
http://localhost:5173/?qa=boss&phase=drone_summon
http://localhost:5173/?qa=boss&phase=gravity_pulse
http://localhost:5173/?qa=defeat
http://localhost:5173/?qa=victory
```

These routes are not part of the public game loop; they exist to test boss health, attacks, defeat, and victory quickly.

## Tech Stack

- Vite
- React
- TypeScript
- Phaser 3
- Zustand
- Zod
- Express
- Gemini API
- Blaxel model gateway
- Codex CLI fallback
- CopilotKit runtime/provider
- A2UI v0.8 JSONL-style surfaces

## Assets

The project includes Kenney Space Shooter Redux assets in `public/assets/vendor/space-shooter-redux`.

Kenney assets are commonly distributed as CC0. See the included vendor license file:

```text
public/assets/vendor/space-shooter-redux/license.txt
```

## Project Structure

```text
src/
|-- App.tsx                    # React shell, AI comms panel, overlays
|-- api/client.ts              # frontend API client + validation
|-- a2ui/                      # fixed-schema A2UI renderer and surfaces
|-- game/                      # Phaser host, scenes, seeded content
|-- shared/schemas.ts          # Zod contracts shared by client/server
|-- store/gameStore.ts         # Zustand bridge between React and Phaser

server/
|-- index.ts                   # Express routes and CopilotKit endpoint
|-- ai/geminiClient.ts         # structured Gemini director
|-- ai/blaxelSubagentClient.ts # Blaxel Starmate/Voidmind subagent
|-- ai/codexDirectorClient.ts  # headless Codex fallback
|-- ai/localStageFactory.ts    # deterministic final fallback
|-- config/env.ts              # server-only environment config
```

## Submission Summary

VOIDLOOP is not a chatbot wrapper. The agent generates UI surfaces and game plans, while Phaser makes them playable. The demo moment is simple:

**The AI studies how you play, builds the next stage, then enters the game as your teammate or your enemy.**
