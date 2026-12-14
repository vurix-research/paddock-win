# Security

Paddock runs only on your computer: there is no server, no account and no telemetry. See [Privacy](#privacy) below for everything it reads, writes and sends.

## Reporting a vulnerability

Please do not open a public issue for a security problem. Write to **contact@vurix.site** with the steps to reproduce it, the Paddock version (the release you downloaded) and your distro. We aim to answer within a week and to ship a fix in the next release with credit if you want it.

## Supported versions

Only the [latest release](https://github.com/vurix-research/paddock-ia-agent/releases/latest) gets security fixes.

## Privacy

There is no server, no account, no analytics and no auto-update. Paddock never sends your code, prompts or notes anywhere.

**What it reads on your machine:** Claude Code session logs (`~/.claude/projects`) for the live view and the token chart, your notes folder (only if you pick one) or the local copy of your Notion pages, `git status` / `git log` of the folders you open, the window list from the desktop, and the system numbers shown by the System widget (`/proc`, `/sys`).

**What it writes:** only its own folder, `~/.config/paddock-terminal-dashboard` (settings, board, presets, pasted images, memory notes). Claude hooks are passed per session; your global Claude settings are never touched. Delete that folder to forget everything.

**Network, and only in these cases:**
- **Dictation**, if you set it up with an API (OpenAI-compatible). The audio goes to the URL you typed. A local command needs no network.
- **Now playing** downloads the cover image your music player reports. Without `playerctl`, or with nothing playing, nothing is fetched.
- **Notion**, only if you choose it as your second brain and paste a secret: Paddock calls `api.notion.com` to list and read the pages you shared with your connection (at start, every 30 minutes and on "Sync now"). It never writes to Notion.
- **Preview cards** load only pages served on this computer (`localhost`, `127.0.0.1`, `[::1]`) or a local `.html` file's folder. They run in their own in-memory session with no Node, no preload, sandbox on and every permission denied. Links to other addresses open in your browser.
- Links you click open in your own browser.

**Keys:** the dictation API key and the Notion secret are encrypted with your system keyring (Electron `safeStorage`), stay in the main process and are never shown again. Agent CLIs keep their own logins; Paddock never sees them.
