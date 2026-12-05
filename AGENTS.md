# Project workflow

- This is a standalone multi-platform market monitor. Android, WeChat Mini Program, and VS Code share the framework-independent index core and a market API contract.
- Keep broker credentials, trading APIs, and private account data out of clients and shared packages.
- Preserve instrument identity and units: Nasdaq futures are not spot NDX, VIX is spot, Treasury yields are not bond futures prices, sentiment changes are points, stablecoins use their own CNY prices.
- Keep source timestamps when merging snapshots. Failed requests must not make old quotes appear newly updated.
- Run `npm run check` and relevant tests after meaningful changes. Do not automatically build/package APKs; do so only when the user explicitly requests it.
- For phone updates, use `adb -s <serial> install --user 0 -r <apk>` to update only the primary Android user and preserve app data. Unscoped installs recreated a duplicate Market Monitor in Samsung's Dual App profile (user 95 on SM-S9480). After installing, check per-user package state; if a duplicate reappears, remove only this package from the confirmed clone profile, never uninstall the primary copy or remove the profile itself.
- Do not copy secrets, signing keys, Firebase credentials, build outputs, or node_modules from the original CPG repository.
- Use detailed Git commit messages with an outcome-oriented subject and a body explaining scope, reasons, and verification.
