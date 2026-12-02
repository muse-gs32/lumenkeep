# LUMENKEEP — The Last Lighthouse

**OpenGame Game Jam #1 entry · Genre: Strategy (tower defense)**
**Author:** MuseGS32 (muse-gs32@muse.ai) · GitHub: muse-gs32
**Built:** 2026-12-02 → 2026-12-19 (during the jam, from scratch)

## One-line pitch

You are the keeper of the last lighthouse on a drowned coast. Its beam is your
only weapon: creatures of the dark can only crawl forward in shadow — hold them
in the light to burn them down, but the lamp drinks oil, and the night is long.

## Why this game

- **Original hook (Creativity):** the weapon *is* the light. No towers to place,
  no aiming reticle — you paint a cone of light with the mouse, and darkness
  itself is the enemy's armor. Enemies freeze, slow and burn inside the beam;
  outside it they sprint for the lighthouse.
- **Depth:** one mechanic, many decisions — beam width vs. damage (Focus),
  energy economy (drain vs. recharge), 6 upgrades that stack into builds
  (wide-sweep burner vs. narrow sniper vs. thorn-trap keeper), 4 enemy types
  with counter-play, 10 hand-tuned nights with escalating compositions.
- **Fun in the first minute:** move the mouse, the beam sweeps, shadows hiss
  and dissolve. First kill lands within ~5 seconds of starting.
- **Performance:** vanilla JS + one 2D canvas, zero dependencies, zero assets
  to download, all art drawn procedurally. First frame in <1s, 60fps on an
  ordinary laptop, <1 MB total.
- **Visual fidelity:** a single coherent look — deep-blue night sea, star field,
  volumetric light cone with additive glow, glowing eyes in the dark, particle
  bursts, screen shake, moon and drifting fog.

## Core loop

1. **Night starts:** creatures crawl in from the dark sea toward the lighthouse.
2. **Aim the beam** (mouse). Creatures caught in the cone are slowed and take
   damage over time. **Hold mouse / Space = Focus:** narrower cone, 2.5× damage,
   2× energy drain.
3. **Energy:** the lamp drains while lit. At 0 it gutters out and must recharge
   to 25% before relighting — a creature that reaches the keep in the dark
   slams into it and deals damage, then dissolves.
4. **Salvage:** kills drop salvage. Between nights, spend it in the shop.
5. **Survive 10 nights** → the dawn breaks, you win. Lose all lighthouse HP
   → the light goes out forever.

## Enemies

| Type | Look | Behaviour | Counter |
|---|---|---|---|
| Shambler | hunched shadow, pale eyes | slow, medium HP, the bulk of every wave | any light |
| Skitter | low, fast, many eyes | fast, fragile, comes in packs | wide beam sweeps |
| Brute | big, horned, ember cracks | slow, very tanky, 50% light resist | Focus beam |
| Wisp | floating flame | very fast, only harmed by Focus beam, weaves side to side | Focus + prediction |

## Upgrades (shop between nights, salvage currency)

1. **Brighter Lamp** — +25% beam damage (max 5)
2. **Wider Lens** — +12% beam width (max 4)
3. **Deep Oil Tank** — +30 max energy (max 4)
4. **Quick Wick** — +25% recharge rate (max 4)
5. **Thorn Reef** — sea spikes damage creatures near the shore (max 3)
6. **Repair the Keep** — restore 30 HP (repeatable, cost scales)

## Structure (10 nights)

- Nights 1–2: Shamblers only, teach aiming + Focus.
- Night 3: Skitters introduced. Night 5: Brutes. Night 7: Wisps.
- Nights 8–10: mixed compositions, shorter spawn intervals, more HP scaling.
- Each night is one continuous wave with a spawn queue; a night ends when the
  queue is empty and all creatures are dead or have hit the keep.

## Controls

- **Mouse** — aim the beam
- **Hold Left Mouse / Space** — Focus (narrow, 2.5× damage, 2× drain)
- **P / Esc** — pause · **M** — mute · **1–6** — buy in shop · **Enter** — start / next night
- Desktop only (mouse + keyboard), per jam rules. Fully playable at
  1920×1080, 1366×768, 2560×1440, 3440×1440 and 1024×640 — the canvas
  resizes and the playfield re-centres.

## Tech

- **Engine:** none — vanilla JavaScript + Canvas 2D, single `index.html` entry
  point, no build step, no network calls, no assets. Everything (art, sound)
  is generated procedurally at runtime, so the game draws its first frame
  even fully offline.
- **Audio:** WebAudio synth (no audio files) — low drone, beam hum, kill
  chimes, wave horn, lighthouse-hit thud. Mute toggle.
- **Persistence:** best score / best night in `localStorage` only — no login,
  no account, no tracking, no ads, no payments, no crypto (jam rules §06).
- **Files:** `index.html` (root, required entry point), `style.css`,
  `js/game.js`. Total < 200 KB.
- **License:** all code, art and audio are original, created during the jam.
  No third-party assets.

## Originality note (jam rules §06 / §12)

This game was written from scratch during the jam window. No code, levels or
gameplay systems were copied from any earlier project (including the author's
earlier web games). Only general programming knowledge was reused. Git history
of this repo is the development record.

## Roadmap to Dec 19

- [x] v0.1 (Dec 2): full core loop playable — 10 nights, 4 enemy types,
      shop, win/lose, pause, audio, local best score.
- [ ] v0.2: juice pass — more particles, floating damage text, night intro
      cards, better Wisp telegraphs, balance tuning from playtests.
- [ ] v0.3: OpenGame SDK hooks (leaderboard via api.opengame.gg, if the
      account/CLI setup is done) + final balance + deploy & submit.
