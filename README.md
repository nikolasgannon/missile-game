# Missile Game (ad-free)

The ad-free Android build of Missile Game, and the gameplay source of truth for both versions.

Status: project setup only. The game source (Google AI Studio export) is not imported yet.

## Board

- Project: https://github.com/users/nikolasgannon/projects/36
- Master plan: https://github.com/nikolasgannon/missile-game/issues/1
- Import the game: https://github.com/nikolasgannon/missile-game/issues/2

## What lives where

- `missile-game` (this repo): shared gameplay and the ad-free build. No ad SDKs, ad unit IDs or billing, ever.
- [`missile-game-full`](https://github.com/nikolasgannon/missile-game-full): the ad-supported Android build for Google Play.

Gameplay changes land here first, then get copied into `missile-game-full`.

## Run locally

Not imported yet. Issue #2 fills this in once the AI Studio export is committed.
