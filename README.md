# Paddock

A desktop board for Linux and Windows that shows all your terminal AI agents (Claude Code, Codex, Gemini and others) on one screen.

[![Release](https://img.shields.io/github/v/release/vurix-research/paddock-ia-agent?style=flat-square&label=release)](https://github.com/vurix-research/paddock-ia-agent/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-black?style=flat-square)](LICENSE)

## Demo

![Paddock: six agents on one board; one needs you and a click opens its terminal](docs/img/demo.webp)

Every picture is the real app with sample data.

<table>
<tr>
<td width="50%" valign="top"><img src="docs/img/board.webp" alt="Board"><br><b>One board.</b> Each agent is a card with its name and state. Click to go to its window; Esc to come back.</td>
<td width="50%" valign="top"><img src="docs/img/states.webp" alt="States"><br><b>States.</b> Busy, needs you, done or stopped. Whatever needs attention stands out.</td>
</tr>
<tr>
<td width="50%" valign="top"><img src="docs/img/talk.webp" alt="Order bar"><br><b>Order bar.</b> <code>@name</code> sends to one agent, <code>@team</code> to a whole group.</td>
<td width="50%" valign="top"><img src="docs/img/team.webp" alt="Teams"><br><b>Teams.</b> Connected agents pass along what they are doing; one coordinates the rest.</td>
</tr>
<tr>
<td width="50%" valign="top"><img src="docs/img/voice.webp" alt="Dictation"><br><b>Dictation.</b> Hold Space, speak, release. The text goes to the agent.</td>
<td width="50%" valign="top"><img src="docs/img/any-agent.webp" alt="Any agent"><br><b>Any agent.</b> Claude Code, Codex, Gemini or a shell preset; fifteen more (Aider, OpenCode, Goose, Copilot CLI and others) one click away.</td>
</tr>
<tr>
<td width="50%" valign="top"><img src="docs/img/spaces.webp" alt="Spaces"><br><b>Spaces.</b> One workspace per project, arranged in 2, 4 or 6 in one click.</td>
<td width="50%" valign="top"><img src="docs/img/pit-wall.webp" alt="Pit wall"><br><b>Pit wall.</b> A map of every agent and team and how they connect.</td>
</tr>
<tr>
<td width="50%" valign="top"><img src="docs/img/group.webp" alt="Groups"><br><b>Groups.</b> Open three or four agents at once, already grouped as a team.</td>
<td width="50%" valign="top"><img src="docs/img/asks-before-deleting.webp" alt="Permissions"><br><b>Permissions.</b> When an agent asks before deleting something, answer from the board.</td>
</tr>
<tr>
<td width="50%" valign="top"><img src="docs/img/dock.webp" alt="Dock"><br><b>Dock.</b> Your apps, lit when open; one click focuses or launches them.</td>
<td width="50%" valign="top"><img src="docs/img/add-app.webp" alt="Add app"><br><b>Add app.</b> The + button lists installed apps with their icons.</td>
</tr>
<tr>
<td width="50%" valign="top"><img src="docs/img/whiteboard.webp" alt="Whiteboard"><br><b>Whiteboard.</b> Notes, checklists and a pencil next to your agents (optional).</td>
<td width="50%" valign="top"><img src="docs/img/preview.webp" alt="Preview"><br><b>Preview.</b> A page served on this computer shows up live next to the agent building it.</td>
</tr>
<tr>
<td width="50%" valign="top"><img src="docs/img/memory.webp" alt="Memory"><br><b>Memory.</b> Notes every new agent can start with, global or per project.</td>
<td width="50%" valign="top"><img src="docs/img/usage.webp" alt="Usage"><br><b>Usage.</b> How much of your Claude plan is used today and this week.</td>
</tr>
</table>

## Windows

This repository is the Windows build of Paddock. Download from the [latest release](https://github.com/vurix-research/paddock-win/releases/latest):

| File | What it is |
|---|---|
| `paddock-terminal-dashboard-setup-x64.exe` | Installer (per user, no admin rights; adds Start menu and desktop shortcuts) |
| `paddock-terminal-dashboard-win-x64.zip` | Portable: unzip and run `Paddock-Terminal-Dashboard.exe` |

The builds are not code-signed yet, so SmartScreen may warn the first time: **More info › Run anyway**.

What works on Windows: the board, consoles for every agent (ConPTY; the Shell agent is PowerShell), live Claude Code status through its hooks (run in PowerShell), notes, Git panel, voice, the `paddock` command inside Paddock consoles, opening an agent in Windows Terminal or cmd, Pause all (suspends each console's process tree), outside Claude Code sessions as cards and jumping to their window (Windows Terminal, cmd, PowerShell), the System widget (CPU, memory, disk, uptime) and the servers each agent opened (ports).
Not on Windows yet: the apps dock, `paddock-run`, the Now playing card, the plan meter (statusLine), and network speed, battery and temperature in the System widget.

## Installation (Linux)

One line for any x86_64 distro. It picks the right package (.deb, .rpm, an Arch package built from the release PKGBUILD, or the AppImage):

```sh
curl -fsSL https://github.com/vurix-research/paddock-ia-agent/releases/latest/download/install.sh | sh
```

Or download a package from the [latest release](https://github.com/vurix-research/paddock-ia-agent/releases/latest):

| Distro | File | Install |
|---|---|---|
| Ubuntu, Linux Mint, Debian, Pop!_OS, Zorin | `paddock-terminal-dashboard-amd64.deb` | `sudo apt install ./paddock-terminal-dashboard-amd64.deb` |
| Fedora, Nobara, RHEL | `paddock-terminal-dashboard-x86_64.rpm` | `sudo dnf install ./paddock-terminal-dashboard-x86_64.rpm` |
| openSUSE | `paddock-terminal-dashboard-x86_64.rpm` | `sudo zypper install --allow-unsigned-rpm ./paddock-terminal-dashboard-x86_64.rpm` |
| Arch, Manjaro, EndeavourOS, CachyOS | `PKGBUILD` | `makepkg -si` in the folder where you saved it |
| Anything else | `paddock-terminal-dashboard-x86_64.AppImage` | `chmod +x` and run it (needs `libfuse2`, or add `--appimage-extract-and-run`) |

If the AppImage or the `.tar.gz` starts with a notice that Chromium's sandbox is off: Ubuntu 24.04+ (and Mint 22+) block it through AppArmor and only the `.deb`/`.rpm` install the profile that fixes it. Install one of those, or run `sudo sysctl kernel.apparmor_restrict_unprivileged_userns=0` (until reboot).

From source:

```sh
npm install
npx electron-rebuild -f -w node-pty
npm start
```

## Why it exists

Running several terminal agents at once means switching windows to find out which one is waiting for you. Paddock puts them all on one board and tells you who is working, who needs you and who is done.

It is a monitor and a shortcut, not the host. Agents run in their own terminals; if Paddock is closed or crashes, they keep running. Clicking a card takes you to the real terminal.

## Cost

Paddock is free and MIT licensed. It ships no AI of its own: each agent is the CLI you already have installed and logged in, with your own subscription or API key.

There is no server, account, analytics or auto-update. Settings and boards stay in `~/.config/paddock-terminal-dashboard`. The only network use is optional: dictation through an OpenAI-compatible API you configure, Notion sync if you choose it, and the cover image of the track playing. Details in [SECURITY.md](SECURITY.md#privacy).

## Requirements

- x86_64 Linux with glibc 2.35 or newer (Ubuntu 22.04+, Linux Mint 21+, Debian 12+, Fedora 39+, openSUSE Leap 15.6 and Tumbleweed, Arch and derivatives).
- Wayland or X11.
- Optional: Claude Code for live agent status, Python 3 for `paddock-run`, `playerctl` for the Now playing card, a system keyring to store API keys encrypted.

The board works on every desktop. Window control (cards for agents in other terminals, jumping to their window, the apps dock) depends on the desktop:

| Desktop | Window control |
|---|---|
| Hyprland | Full (`hyprctl`; `grim` 1.5+ for live window pictures) |
| Sway / i3 | Yes (`swaymsg`) |
| KDE Plasma 6 (Wayland) | Yes (`kdotool`, bundled) |
| Any X11 session | Yes (`wmctrl`) |
| GNOME on Wayland | No; GNOME does not let apps focus other windows |

## Usage

Start Paddock, then start agents as usual or press **T** for a new Claude Code session. Claude Code sessions in other terminals appear on the board as cards. Click a card to jump to its terminal; use the order bar (`/`) to send `@name text`. Press `?` for all shortcuts.

Agents started with `paddock-run` accept orders from the board:

```sh
paddock-run claude
```

The `paddock` command talks to the running app (`paddock list`, `paddock send`, `paddock jump`, `paddock back`, `paddock key ...`). Run `paddock` with no arguments for the full list.

Every key, feature, command and setting is described in the [guide](docs/guide.md).

## License

MIT, Copyright (c) 2026 Vurix Research. See [LICENSE](LICENSE).

Bundled fonts: Mona Sans and JetBrains Mono, under the SIL Open Font License 1.1 (`renderer/fuentes/`).
