# Changelog

## [0.1.5](https://github.com/shelltime/claude-code-mods/compare/v0.1.4...v0.1.5) (2026-12-29)


### Features

* **last-session:** open a new session on where you left off ([04dc269](https://github.com/shelltime/claude-code-mods/commit/04dc269cfb4accfc335f0dd87531c9839f1721a1))
* **last-session:** open a new session on where you left off ([805bcce](https://github.com/shelltime/claude-code-mods/commit/805bcce145ab8bc8d6f658735aa2ffd4a1110b8b))
* **statusline:** link pull requests opened with gh api and GitHub MCP ([b5c320c](https://github.com/shelltime/claude-code-mods/commit/b5c320c9bbdf1d204d723a9f2a5a6af6958ef70e))
* **statusline:** link pull requests opened with gh api and GitHub MCP ([caf56fe](https://github.com/shelltime/claude-code-mods/commit/caf56fe7966edaf382f432cb7f71639549dae555))
* **usage:** add the /shelltime usage pane and limit warnings ([5b32aa5](https://github.com/shelltime/claude-code-mods/commit/5b32aa58bfa37cae95d0b9d6f5f19af98932252d))
* **usage:** add the /shelltime usage pane and limit warnings ([9be2a20](https://github.com/shelltime/claude-code-mods/commit/9be2a2085f7aea8b063fe607b16e2cfe9690768f))
* **vault-guard:** keep keys out of the conversation ([052665d](https://github.com/shelltime/claude-code-mods/commit/052665dd12117bbb02b734195ce0511a353d6175))
* **vault-guard:** keep keys out of the conversation ([df7583b](https://github.com/shelltime/claude-code-mods/commit/df7583bdf5b6ceaf45505c3ed594c95ec6f68bf2))


### Bug Fixes

* **ci:** load the inline comment tool up front so Claude reviews post their findings ([#17](https://github.com/shelltime/claude-code-mods/issues/17)) ([5956c63](https://github.com/shelltime/claude-code-mods/commit/5956c63c4d8d094c99283b8dc9c351bc6e84551b))
* **statusline:** end here-documents and read gh api endpoints exactly ([44bff09](https://github.com/shelltime/claude-code-mods/commit/44bff09d71b46d9400ba0b0d7f0285ad862e3545))
* **statusline:** find gh behind shell flags, not among a command's words ([d2b84c7](https://github.com/shelltime/claude-code-mods/commit/d2b84c75d6e133f98759b6fc990d05573ac55172))
* **statusline:** find pr create behind gh's repository flag ([4a9682f](https://github.com/shelltime/claude-code-mods/commit/4a9682fdfcd9a22df73cbfd06a36549cf78d506b))
* **statusline:** link PRs from tool.call so cc-plugin-sec-default can't skip it ([28abb1f](https://github.com/shelltime/claude-code-mods/commit/28abb1f76ed9e2ed6a80e0ecc1a781e15708904b))
* **statusline:** link PRs from tool.call so cc-plugin-sec-default can't skip it ([7950d77](https://github.com/shelltime/claude-code-mods/commit/7950d7722cc96fc4b94259bd7f2036457fc95e1e))
* **statusline:** read gh calls the way the shell does ([7c9232c](https://github.com/shelltime/claude-code-mods/commit/7c9232cea944e902436d0aa60da961c44463b624))
* **statusline:** show the 7-day quota alone when the plan has no 5-hour limit ([#18](https://github.com/shelltime/claude-code-mods/issues/18)) ([3109c58](https://github.com/shelltime/claude-code-mods/commit/3109c58a6bb494af05e388f3c5bdfcc8e8e85fba))
* **usage:** drop a project's old numbers after five minutes without new ones ([743ca30](https://github.com/shelltime/claude-code-mods/commit/743ca305f1e7bad23840b45fd5038242c5d78658))
* **usage:** keep a project's old numbers only for the same folder and account ([289d9d2](https://github.com/shelltime/claude-code-mods/commit/289d9d270b940774210efb94f015597f829c5545))
* **usage:** keep the project's numbers when only its request fails ([e2a4234](https://github.com/shelltime/claude-code-mods/commit/e2a4234798e78c1bb8b22719a1460d13d968bba3))
* **usage:** retry a warning another session raced, key the rows ([7ec5be8](https://github.com/shelltime/claude-code-mods/commit/7ec5be8c4812937b502df245a70d55ade0e1f3b8))
* **vault-guard:** check what a search shows, and heed --exclude-dir and rg's globs ([d78b728](https://github.com/shelltime/claude-code-mods/commit/d78b7283ea21e40d7e5c9ea3243ad74e485ff910))
* **vault-guard:** know a bare $HOME as the home folder ([905c7a1](https://github.com/shelltime/claude-code-mods/commit/905c7a1f9951943c950d00e2f7ea55c411e7da5d))
* **vault-guard:** know when rg reads hidden files ([1429bd6](https://github.com/shelltime/claude-code-mods/commit/1429bd63cd5401881cf7892ba7644d95b5b936d2))
* **vault-guard:** read clustered env and sudo flags and escaped globs ([0da4eb5](https://github.com/shelltime/claude-code-mods/commit/0da4eb5b38577c4f6ba032482b67bfbf67846e21))
* **vault-guard:** read every way grep takes its pattern ([63e3305](https://github.com/shelltime/claude-code-mods/commit/63e330569d1b2d6cfa713c8df93372e127154d13))
* **vault-guard:** read quoted braces, -g and -- the way grep does ([932b676](https://github.com/shelltime/claude-code-mods/commit/932b6763ba7694898d8840773364e27cad449a08))
* **vault-guard:** read sudo -A, env -S and searches from the top folder ([c88c5a1](https://github.com/shelltime/claude-code-mods/commit/c88c5a1e75cf4621f4fb93e590a13a74c4973f5a))
* **vault-guard:** read what a failed search and rg --heading show ([4f54a66](https://github.com/shelltime/claude-code-mods/commit/4f54a6654d55cfbd1313664a9addc9b36c3f989d))
* **vault-guard:** stop searches that reach a secret in a folder below ([433c0da](https://github.com/shelltime/claude-code-mods/commit/433c0da31c8d85f2490703a5ee32fe7107f7ef5c))
* **vault-guard:** stop searches that reach a secret in a folder below ([263ed51](https://github.com/shelltime/claude-code-mods/commit/263ed5199d70916db8f0e66bff1ba0d998722ac4))
* **vault-guard:** take what follows -- as it is ([19f03c5](https://github.com/shelltime/claude-code-mods/commit/19f03c5d9df36add8bfc90052804047bee4546c7))
* **vault-guard:** withhold a found secret even without a folder to name it from ([e250f7f](https://github.com/shelltime/claude-code-mods/commit/e250f7fd4a860b2b6faec112beb49a16260d7467))


### Documentation

* **statusline:** explain links that show the full URL in the terminal ([db0048f](https://github.com/shelltime/claude-code-mods/commit/db0048ff853652aacb04fdd5ec41d07df95bda75))


### Miscellaneous Chores

* **agents:** install shelltime hooks for agy and cursor ([#19](https://github.com/shelltime/claude-code-mods/issues/19)) ([eac805d](https://github.com/shelltime/claude-code-mods/commit/eac805d68ce27e131b71d68bfc9fb6164b1f92d2))


### Continuous Integration

* run Claude review with the built-in code-review command ([#14](https://github.com/shelltime/claude-code-mods/issues/14)) ([73adb5a](https://github.com/shelltime/claude-code-mods/commit/73adb5abfa9706a6bce1f564dee025645f2acade))


### Tests

* **statusline:** fix type errors the newest Claude Code reports ([014d489](https://github.com/shelltime/claude-code-mods/commit/014d489f1ec4d733b59a3c9ad3e4e2ad8a779161))

## [0.1.4](https://github.com/shelltime/claude-code-mods/compare/v0.1.3...v0.1.4) (2026-10-10)


### Features

* **statusline:** report session end so ShellTime summarizes it right away ([0ef5c14](https://github.com/shelltime/claude-code-mods/commit/0ef5c142b7697d30e8278b88a3cd1b8de2f429d6))
* **statusline:** report session end so ShellTime summarizes it right away ([efdff72](https://github.com/shelltime/claude-code-mods/commit/efdff72304c224e1789b4f30869f977ca79ae98a))

## [0.1.3](https://github.com/shelltime/claude-code-mods/compare/v0.1.2...v0.1.3) (2026-10-08)


### Features

* **statusline:** link PRs from gh pr create to the session ([c00dd73](https://github.com/shelltime/claude-code-mods/commit/c00dd734c7957ef2bb7585d4d713fb425ff17d88))
* **statusline:** link PRs from gh pr create to the session ([36fb0bf](https://github.com/shelltime/claude-code-mods/commit/36fb0bfe5845a9b5a9ec8217d82ad2695b0bea93))


### Documentation

* **readme:** add plugin update steps ([3de30f6](https://github.com/shelltime/claude-code-mods/commit/3de30f62d0feeded7309321dec414fc5e05611d2))
* **readme:** add plugin update steps ([7026ea5](https://github.com/shelltime/claude-code-mods/commit/7026ea5d14f464d97f24c4596d454b537fa3ed6d))
* **statusline:** describe the session cost comment on linked PRs ([fbef93d](https://github.com/shelltime/claude-code-mods/commit/fbef93dbca500f0555ac44e06e1a48cc286c6108))
* **statusline:** describe the session cost comment on linked PRs ([4009be3](https://github.com/shelltime/claude-code-mods/commit/4009be3586658b58b7dae9f27042255beda199aa))

## [0.1.2](https://github.com/shelltime/claude-code-mods/compare/v0.1.1...v0.1.2) (2026-10-04)


### Features

* **statusline:** flatten the desktop band and use Claude theme colors ([eeca466](https://github.com/shelltime/claude-code-mods/commit/eeca4666a616b7562ce7e774b2d60e2e9e69040e))
* **statusline:** flatten the desktop band, Claude theme colors, Storybook + Vitest ([4b5d148](https://github.com/shelltime/claude-code-mods/commit/4b5d14893b03f832f8ed7068e3a68afb68572311))


### Documentation

* **readme:** show what the statusline looks like ([f1a23d5](https://github.com/shelltime/claude-code-mods/commit/f1a23d5a8c03df5058b53a8d7841d8d606e1ffad))
* **readme:** show what the statusline looks like ([4f23a28](https://github.com/shelltime/claude-code-mods/commit/4f23a28d61b2b1c6c05d872cf67455b04d03c34b))


### Build System

* **storybook:** add Storybook and Vitest UI preview for mods ([a872bb9](https://github.com/shelltime/claude-code-mods/commit/a872bb9d455c9bcb5cb490a5db88e6c4b0957a99))

## [0.1.1](https://github.com/shelltime/claude-code-mods/compare/v0.1.0...v0.1.1) (2026-10-04)


### Features

* **statusline:** add shelltime statusline mod ([897778b](https://github.com/shelltime/claude-code-mods/commit/897778bde00bb2c28db5d787e7a2fdd32e15ab39))
* **statusline:** draw the desktop band as pills with quota and context bars ([6d6a52b](https://github.com/shelltime/claude-code-mods/commit/6d6a52bcc00d18d17ed401b49f46446f6791b12a))
* **statusline:** draw the desktop band as pills with quota and context bars ([14fafd9](https://github.com/shelltime/claude-code-mods/commit/14fafd9404afd18c659c360c41d8533e19ceb4a4))


### Continuous Integration

* **release:** add release-please and plugin CI workflows ([f6adc2d](https://github.com/shelltime/claude-code-mods/commit/f6adc2d59ec6b470976519d3a096c3316afcd2bd))
* **release:** add release-please and plugin CI workflows ([78798b5](https://github.com/shelltime/claude-code-mods/commit/78798b5cc11322d7819c5876f8bfb6c973f10076))
