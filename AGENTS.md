# Missile Game (ad-free) agent instructions

This repo is the ad-free Android build of Missile Game and the gameplay source of truth for both versions.

Shared agent rules live at `/Users/admin/.agents/AGENTS.md` and apply here. Read that first.

## Start here

1. Read `/Users/admin/.agents/AGENTS.md`.
2. Open the [Missile Game board](https://github.com/users/nikolasgannon/projects/36), then the master plan (#1) and your assigned card.
3. Work only inside the card's Allowed files and meet its Acceptance before calling it done.
4. Record evidence on the card. Put session handoffs in `/Users/admin/.agents/handoffs/`.

## Boundaries

- This repo never contains ad SDKs, ad unit IDs, tracking or billing code.
- Gameplay changes land here first, then get copied to `missile-game-full`. Ad files never come back here.
- Never commit keystores, API keys or store credentials.
- Google Play submission, signing keys and money decisions belong to Nik.

## Evidence gates

- Done means the card's acceptance checks were run on the actual build and the command and result are recorded on the card.
- Local run steps live in `README.md` and must stay true.
