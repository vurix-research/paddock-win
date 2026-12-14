# Paddock guide

Keys, features, the command line and settings in detail. Installation and requirements are in the [README](../README.md).

## Usage

Start the app, start agents as you normally do (or press **T**), and they appear on the board. Use the order bar to talk to them, and click a card to go to its terminal. Claude Code sessions in other terminals show up on the board as a card.

Right-click an icon in the dock and pick **Show on the board** to turn any open app (Spotify, a browser, another agent) into a live block on the board; right-click the block to send it back to the dock.

### Board keys (no Super, no Ctrl)

With the keyboard on the board (not in a terminal, input, dialog or the order bar), plain keys act on the focused card. Inside a terminal only Ctrl+Shift shortcuts (plus Ctrl T, Ctrl , and Ctrl Tab) work, so your typing is never hijacked.

| Keys | Action |
|---|---|
| T · Ctrl T | New Claude Code in the current folder, in the background |
| Shift T | New plain shell in the current folder (a real terminal, shown as a Shell card) |
| A · G · P | Agent panel · Group panel (several terminals at once) · pencil |
| Ctrl Shift T | New console with the picker (agent and folder) |
| Arrows or H J K L | Focus the nearest card (Shift moves it one step) |
| Enter | Outside card: jump to its real terminal. Console: put the keyboard in its terminal |
| Q | Close the focused card (asks first; never closes the app) |
| D · F | Focus mode (card fills the window) · back to the board. Shift F enlarges a card |
| 1...9 | Focus card number n. Tab and Shift Tab: next and previous card |
| N · O | Next card that needs you · next outside card that needs you |
| Ctrl K · Ctrl Shift E | Search everything (command palette; Ctrl Shift E also inside a terminal) |
| / · Ctrl Shift B | Order bar |
| M | Pit wall |
| 0 · + · - | Fit everything · zoom |
| Ctrl G | Group selected consoles into a team |
| Ctrl W | Close the focused console |
| Ctrl Tab | Next workspace |
| Ctrl Shift Esc | From a console back to the board |
| Ctrl , | Settings |
| ? | All shortcuts |
| Hold Space | Dictation (outside a terminal) |

Shortcuts that also work from inside a terminal (Ctrl Shift): Ctrl Shift F (focus mode), Ctrl Shift T (picker), Ctrl Shift H J K L or arrows (nearest card), Ctrl Shift 1…9 (card number n), Ctrl Shift O (outside card that needs you), Ctrl Shift N, Ctrl Shift M. On an outside card, PgUp PgDn scroll its live view. `paddock jump` and `paddock back` do the same from any terminal.

The picker (Ctrl Shift T) has an **Inside Paddock** switch: with it on, Claude Code opens as a console in the board instead of a real terminal. In Settings, **Agents workspace** (auto or a number) chooses where outside terminals open.

### Hyprland keys

When the app is the focused window, Hyprland does not hand it `Super` keys. Bind them with a Hyprland snippet to `paddock key`, which acts on the running board and exits 0 when handled, 1 when not (for example no card in that direction) and 2 when the app is not running, so the bind can fall back to Hyprland's own action:

```
bind = SUPER, left, exec, sh -c '/path/to/paddock key focus left || hyprctl dispatch movefocus l'
```

| Command | Suggested keys |
|---|---|
| `paddock key focus <dir>` | Super + arrows |
| `paddock key move <dir>` | Super Shift + arrows |
| `paddock key close` | Super Q |
| `paddock key full` | Super D |
| `paddock key new` | Super Return |
| `paddock key jump` | Super Shift Return |

## All features

**Mirror of what runs on your computer**
- Claude Code sessions in any terminal appear as cards: number, name, folder, state (Working, Needs you, Ready) and a live, read-only view built from the session transcript (your prompts, Claude's text, one line per tool call, and a highlighted block when it asks a question or a permission).
- Cards of agents started with `paddock-run` (every agent Paddock opens) have a line at the bottom to write to the agent without leaving the board: Enter sends, Up / Down bring back what you sent, a pasted picture or dropped files go in as paths, and the microphone dictates. When the agent asks for permission or asks a question, answer it with buttons on the card. Shift+Enter writes several lines. Big cards show what you asked and what the agent does now, and every card shows how full its context is (ctx %). Clicking a "needs you" notification opens that card.
- `@all text` in the order bar sends the same text to every console and every outside agent that takes orders.
- Plain shell terminals appear as "Shell" cards (window title, folder, workspace), without a live view.
- Cards are grouped by project: a new card is placed next to the cards of the same project (git root or folder). Positions you set by dragging are saved and never moved automatically.
- Click a card (header or body) to jump to its real terminal and maximize it. Drag to move it. Double-click a name to rename it. `paddock back` returns you to the board.
- Agents also get a short invented name (Kira, Vex, Nox...), stable per session, and a header that says what they are working on.

**Order bar**
- Type `@name` (or `@team`) and a text to send an order to that agent. This works for agents started with `paddock-run`; other cards are read-only and the bar says so.
- If the target is asking you something (Needs you), the bar answers it: a single digit 1-9, or `y` / `n`, is sent as one key press with no Enter; any other text is typed and submitted.

**Open agents without leaving what you are doing**
- Press **T** (or Ctrl T) to open Claude Code in a new terminal in the background, without taking focus. A "Starting..." card appears right away and becomes the real session card when Claude registers it.
- New agents can also open inside the board as consoles (real terminals with xterm.js and node-pty) if you prefer.

**Apps dock**
- A row of app icons at the bottom left, lit when the app runs and dim when it does not, with a workspace badge. The first time, it suggests the common apps you already have installed (browsers, VS Code, Discord, Slack, Telegram, Spotify, Obsidian); edit the list in Settings › Apps.
- Any other app with an open window appears in the dock on its own, with its icon taken from its `.desktop` file.
- Click an icon: a hidden app is brought to the current workspace, an open one is focused where it is, a closed one is launched. `paddock back` (or your own key bind) sends it back.
- **Board blocks:** an app can live on the board as a block, next to your agents, with a live picture of its window (needs `grim` 1.5+). Click it to bring the app to you. Turn it on for any app with "Board block" in Settings (App icons). While open, a block app is not in the dock.
- Add, remove or disable icons in Settings (App icons).

**Board and consoles**
- Infinite canvas with pan, pinch and wheel zoom, workspaces as tabs, presets.
- Consoles: Claude Code, Codex, Gemini and Shell are preset. **Add agent…** in the picker adds a known terminal agent in one click (GitHub Copilot CLI, Aider, OpenCode, Amp, Factory Droid, Cline, Kilo Code, Qwen Code, Kimi Code, Crush, Auggie, Kiro CLI, Mistral Vibe, Goose, Freebuff) and shows its official install command when it is missing; anything else is your own command in Settings. State comes from Claude's own per-session hooks (your global Claude settings are never touched) or from terminal output for other agents. Sessions come back when you reopen the app.
- Teams (Shift-select consoles, Ctrl G), pit wall (**M**), orchestrator consoles that drive other consoles with `paddock`, relay between consoles, and laps (repeat an instruction every N minutes, when Ready, or on a pattern; a round cap is required).
- Optional whiteboard: notes, checklists, kanban, pencil, images (turn on "Show whiteboard tools" in Settings), repo diagrams exported to PNG or `.excalidraw`, and a cloud of notes from an Obsidian vault or any folder of `.md` files.
- Claude plan meter (5-hour and weekly usage), a token chart read from your local logs, profiles for two accounts of the same CLI, and a Git chip per console (Pull, Commit, Push, always with confirmation).
- Checkpoints per turn: when a Claude agent in a git folder finishes a turn, Paddock saves a snapshot of the working tree without touching it (`git stash create` + a ref under `refs/paddock/checkpoints/<agent>/<time>`; nothing is saved when nothing changed; if only HEAD moved, a reference to HEAD is kept; at most 20 per agent). Snapshots hold the files git **tracks**: new files git does not know yet (untracked) are not included and are never deleted by a restore. Open **Checkpoints…** from the Git chip panel to see each one with the files that differ from now, **Show diff** (the diff viewer) and **Restore…**. Restore asks first, saves your current state as a new checkpoint, then runs `git checkout <checkpoint> -- .` (tracked files only; no reset, no clean, no commit).
- CI light: next to the Git chip (and in the Git widget) a dot shows the last GitHub Actions run of the current branch (green passed, red failed, amber running, grey unknown). It needs the GitHub CLI (`gh`) signed in; without it the dot is grey with a hint, never an error. It refreshes every 2 minutes while the window is visible and right after a Push from Paddock. Click it to open the run on GitHub.
- Memory notes and dictation (hold **Space** outside a terminal; the transcriber is a local command or your own OpenAI-compatible key, stored encrypted).
- **Now playing:** while something plays, the start of the app dock shows its cover, title and previous / play-pause / next; a click on it (or Widgets › Now playing) puts a big card with the artist and progress too. Works with whatever is playing (Spotify, a browser, mpv: any MPRIS player, through `playerctl`).
- **While you were away:** come back after 3 minutes or more and a small card (bottom right, not modal) lists one line per agent of what happened: finished, waits for you (with its question), failed, looks stuck, sub-agents done. Click a line to jump to that card; Esc or × closes it, and it closes by itself after 20 seconds untouched. If nothing happened, it does not show.
- **Resume:** a Claude card whose session ended shows a Resume button in its header: it opens `claude --resume <session>` in a new background terminal in the same folder, and the new session takes the old card's place and name.
- When a new card shows up outside the view (a new agent, a terminal, an app block), a small pill on the edge points at it; one click takes you there.
- **Preview:** a live card of a page served on this computer (`localhost`, `127.0.0.1` or `[::1]`, any port) or of a local `.html` file (type `~/site/index.html` or press Open file…; it reloads by itself when a file of its folder changes), with address field, Back, Reload, Open in the browser and the inspector (DevTools). When a console prints a local address (`Local: http://localhost:5173/`) or an existing `.html` file, its header offers "Preview :5173" (nothing opens by itself); an agent can open one with `paddock preview 5173` or `paddock preview site/index.html`. A preview opened from a console is linked to it by a thin red thread. Add one from the right-click menu or the widgets drawer. Other addresses are refused; links to the internet open in your browser.
- **Servers per agent:** when an agent (a console or an outside Claude session) starts a dev server, its card header shows a chip per local port it listens on (`:5173`, up to 3 and `+N`). Click a chip for Open preview, Open in browser or Stop (asks first, then sends SIGTERM to that server only; the agent itself is never touched). Detected from `/proc` every 5 seconds while the window is in sight; Linux only.

**Widgets and your own screen**
- A drawer on the right edge puts widgets on the board: Agents (who needs you, who is working; click to jump), Git (branch, changes, last commits), Focus (your one thing for today), Countdown, Clock (any time zone, 12/24 h), Timer, Calendar, System and Network. Each has its own options (the ⋯ button or a right click) and grows with its card.
- **Customize** (the brush): hide any block, reorder tools and buttons, and drag the floating bars (Spaces, dock, order bar, zoom) anywhere; they never land on top of each other.
- **Profiles:** save the screen as "Code", "Study" or anything, and switch with one click (or right-click the brush).
- A short welcome on first start (second brain, agents and terminal, how much you want on screen, starter widgets) and a guided tour you can replay from Shortcuts (`?`).

**Your tools, your choice**
- **Second brain:** any folder of `.md` notes (Obsidian, Logseq, Foam, a Dropbox or iCloud folder) or **Notion** (read-only: the pages you share with your own Notion connection are copied as `.md` into a local folder, at start and every 30 minutes).
- **Open notes with** Obsidian, the system's default app, VS Code, the file manager or your own command (`logseq {file}`).
- **Memory for every new agent** (optional): new agents start knowing your Global memory and the memory of their folder.
- **Agents:** any command-line agent (add it in Settings › Agents). **Terminal:** `auto` picks the first one installed (alacritty, kitty, ghostty, foot, wezterm, konsole, GNOME Terminal…); on macOS Terminal or iTerm, on Windows Windows Terminal or cmd.

## Command line

`paddock` talks to the running app. `send`, `read`, `create`, `wait`, `preview` and `list` run from a console of the board (the app sets `PADDOCK_SOCKET`); the rest work from any terminal while the app is running.

```
paddock list                                   consoles connected to this one
paddock send @name|@team "text"                type an order and press Enter (use -- before text starting with a dash)
paddock read @name [--lines 60]                last lines of a console as plain text (1-500)
paddock create <agent> [--folder X] [--name Y] open a new console, connected to you
paddock wait @name [--timeout 600]             block until Ready or Needs you (1-3600 s)
paddock preview <url|port|file>                show a local page (5173, localhost:3000/app…) or .html file in a Preview linked to you
paddock dictate "text"                         put text in the order bar without sending it
paddock dictate --send "text"                  send it to the focused card only
paddock dictate --send @name|@team "text"      send it to that console or team
paddock outside                                outside Claude sessions: number, state, workspace, folder
paddock jump [n]                               jump to outside session n and maximize it (no n: next that needs you)
paddock back                                   un-maximize what the app maximized and return to the app
paddock key focus|move <left|right|up|down>    board focus / move the focused card
paddock key close|full|new|jump                close card, focus mode, new Claude Code, jump to its terminal
```

Most commands accept `--json`. Set `PADDOCK_CLAUDE_DIR` if your Claude folder is not `~/.claude`.

`paddock-run <command> [args]` (Python 3) runs a command in its own pty inside the terminal you are in, fully transparent (raw mode, size, signals, exit code). It also listens on a private unix socket (`$XDG_RUNTIME_DIR/paddock-run/<pid>.sock`, folder mode 0700, socket 0600) so the board can type orders into it. It does not need the app: if the app is closed, the agent keeps running.

```sh
paddock-run claude
```

Agents started this way show an "orders" badge on their card; others show "read-only".

## Configuration

Settings (Ctrl ,) are saved in `~/.config/paddock-terminal-dashboard/ajustes.json` (or under `$XDG_CONFIG_HOME`). Notable options: where notes come from (a folder or Notion) and which app opens them, memory for every new agent, how new agents open (outside or inside the board), the Agents workspace (auto or a number), the terminal emulator (`auto` or a name), terminal window classes treated as Shell cards, app icons for the dock, whiteboard tools, agents, accent color and the transcriber. Board layout and other state live in the same folder.

