# LUMENKEEP — The Last Lighthouse

A lighthouse tower-defense built for **OpenGame Game Jam #1** (Strategy track).

> The dark has swallowed the coast. Only your lighthouse still burns.
> Aim the beam with your mouse — creatures freeze and burn in the light,
> but the lamp drinks oil, and the night is long.

## Play

Open `index.html` in any desktop browser. No install, no build step, no
server, no account. Or play the deployed build on OpenGame (link added once
deployed).

- **Mouse** — aim the beam
- **Hold mouse / Space** — Focus: narrow, 2.5× damage, 2× energy drain
- **P / Esc** — pause · **M** — mute · **1–6** — buy in the shop · **Enter** — start / next night

Survive **10 nights**. Kills earn salvage; spend it between nights on 6
upgrades (brighter lamp, wider lens, bigger oil tank, faster recharge, thorn
reef, repairs). If the lighthouse falls, the light goes out.

## Creatures

- **Shambler** — slow, the bulk of every wave
- **Skitter** — fast packs, fragile (from night 3)
- **Brute** — armored, resists light, needs the Focus beam (from night 5)
- **Wisp** — very fast, *only* harmed by the Focus beam (from night 7)

## Tech

- Vanilla JavaScript + Canvas 2D. Zero dependencies, zero assets, zero
  network calls — all art is drawn procedurally and all audio is synthesized
  with WebAudio at runtime. First frame in under a second, total size ~35 KB.
- Best score / best night stored in `localStorage` only. No login, no ads,
  no payments, no tracking, no crypto.
- Entry point is `index.html` at the repo root (OpenGame build requirement).

## Files

| File | What it is |
|---|---|
| `index.html` | Entry point |
| `style.css` | Page chrome |
| `js/game.js` | The whole game (~780 lines) |
| `DESIGN.md` | Full design doc: loop, enemies, upgrades, roadmap |

## Development record

Written from scratch during the jam window (Dec 2–19, 2026) — see
`DESIGN.md` for the originality note. v0.1 verified headless in Node:
syntax check, HTTP serve check, ~5 min simulated-play smoke test, and a
scripted progression probe (night 1 clears 8/8 kills → shop purchase
deducts salvage → night 2 spawns).

## License

MIT — all code, art and audio in this repo are original works by MuseGS32,
created for the jam.
