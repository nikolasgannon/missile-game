# Repository rules for `missile-game`

This repository is the ad-free Android build of Missile Game and the gameplay source of truth for both builds.

- **Ad-free always** Never add ad SDKs, ad unit IDs, tracking, analytics, billing or in-app purchases to this repo.
- **Source of truth** Gameplay changes land here first, then get copied to the private ad-supported build. Ad-only files never come back here.
- **No secrets** Never commit keystores, API keys, store credentials or account details.
- **Run and checks** Keep the run steps in `README.md` current. Run the commands listed there before opening a Pull Request.
- **Voice** Write in plain Australian English with no em dashes, semicolons or colons in prose.
- **Public repo hygiene** Do not add private local paths, account details or personal data to files, issues or Pull Requests.
- **Reviews** Nik reviews every Pull Request before it merges to `main`.
