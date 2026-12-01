<div align="center">

<img src="web/static/icon-180.png" width="84" alt="DeskLink Plus icon">

# DeskLink Plus

**An extended edition of [DeskLink](https://github.com/Tunayblg/DeskLink) with an Agents tab: watch your AI agents work in a small isometric office, on your PC and on your phone.**

[![CI](https://github.com/Tunayblg/DeskLink-Plus/actions/workflows/ci.yml/badge.svg)](https://github.com/Tunayblg/DeskLink-Plus/actions/workflows/ci.yml)
![Platform](https://img.shields.io/badge/platform-Windows%2010%20%7C%2011-0078D4)
![Based on](https://img.shields.io/badge/based%20on-DeskLink%202.0.0-38bdf8)
![License](https://img.shields.io/badge/license-MIT-green)

<img src="docs/images/agents-office.jpg" alt="The Agents tab: three rooms with agents at their desks" width="80%">

</div>

## DeskLink Plus is a different project from DeskLink

DeskLink Plus is **not** the same program as [DeskLink](https://github.com/Tunayblg/DeskLink). It is a separate repository, built from a
snapshot of DeskLink 2.0.0, that adds one optional feature on top. The two have separate code, issues and releases.

| | [DeskLink](https://github.com/Tunayblg/DeskLink) | **DeskLink Plus** (this repo) |
|---|---|---|
| Phone as a control deck: media, games, mixer, brightness, trackpad, clock | yes | yes, unchanged |
| Developer mode, plan, sleep timer, Android app | yes | yes, unchanged |
| **Agents tab:** an isometric office that shows your AI agents at work, today's spending and a live activity feed | no | **yes (optional)** |
| **Command box** on the phone and on the PC dashboard that sends short text commands to your agents | no | **yes (optional)** |
| **Agents page** in the PC dashboard | no | **yes (optional)** |
| Prebuilt downloads | yes ([releases](https://github.com/Tunayblg/DeskLink/releases/latest)) | not yet: build it from source (below) |

**Which one should you use?** If you only want your spare phone to control your PC, use the original **DeskLink**: it is simpler, it
has ready-made downloads, and that is all most people need. Pick **DeskLink Plus** only if you run AI agents and want to see and command
them from the same place.

The Agents tab stays **off** until you add an `agents.json` file, so without it Plus behaves exactly like DeskLink. It talks to a small
local API of your own agent setup; the contract is in [docs/AGENTS.md](docs/AGENTS.md), so you can connect any backend that speaks it.
Plus is a snapshot and does not automatically follow later DeskLink releases.

### What the Agents tab shows

- Rooms with desks: an agent sleeps when idle, types when a job runs, and looks worried when something failed. While it works,
  its speech bubble says what it is doing (searching, reading, ...).
- **A camera:** tap an agent, on the picture or in the list, and the camera glides to that agent's office while the others
  darken like a spotlight. Tap again, the back button or Esc flies out. On a phone the info card becomes a thin strip so the
  office keeps the whole screen.
- **A modern side panel** with the day's spending as a ring and three tabs: *Agents* (a live roster that mirrors the office:
  tap a row to fly to that agent), *Activity* (a timeline of what the agents did) and *Console* (chat bubbles, a typing
  indicator and quick actions for the commands you use most).
- **Every agent is a little console robot** with its own colour, face and accessory (a bow tie, headphones, glasses, a cap, a
  flower). Its face follows its state: asleep, working, failed or not ready yet.

  <img src="docs/images/agent-robots.jpg" alt="The five agent robots in four states" width="80%">

- Each agent's model, runs, tokens and cost today, with a bar against its daily limit.
- The phone shows the same screen as the PC dashboard, in landscape or portrait.
- **The console opens as its own layer** in front of the whole screen: full screen on a phone, a centred card on the PC. It
  follows the on-screen keyboard, so the page never jumps while you type. Close it with the × button, Esc or a tap outside.
- Day and night windows, a clock that shows the real time, and small details that make it feel like a place.

#### On the phone

<table>
  <tr>
    <td width="40%"><img src="docs/images/phone-agents-landscape.jpg" alt="Agents tab on the phone, landscape"><br><b>Landscape:</b> the whole office, with the roster on the right</td>
    <td width="40%"><img src="docs/images/phone-agents-focus.jpg" alt="Camera focused on one agent"><br><b>Tap an agent</b> and the camera flies to its room</td>
    <td width="20%"><img src="docs/images/phone-agents-console.jpg" alt="Full-screen console on the phone"><br><b>Console:</b> full screen, one hand</td>
  </tr>
</table>

---

## DeskLink features (shared with the original)

Everything from here on describes DeskLink's features, which Plus keeps unchanged.

Media controls with cover art, a game launcher, per-app volume, screen brightness, mic mute and live CPU/GPU stats, on the phone that is already in your drawer.

> **No iPhone app required.** DeskLink runs directly in Safari — no App Store download or iOS app installation. Only your Windows PC needs DeskLink.

- 📱 **Works directly in Safari on iPhone.** Scan the QR code on the same Wi-Fi and open the panel in Safari. Add it to your home screen for quick access — no iOS app to install. Android gets a small app for true full screen.
- 🪶 **Featherweight.** One small `.exe`, roughly 20–50 MB of RAM and almost no CPU.
- 🎮 **Made for gaming.** Launch a game and the phone turns into a live hardware monitor.
- 🍿 **Watch mode.** PC volume, play/pause, jump back and forward, screen brightness and a shut down button, made for the couch.
- 🌙 **Sleep or shut down with a timer.** Now, or in 5, 15 or 30 minutes. Open the menu again to see the time left, and tap it to cancel.
- 🎧 **Switch the sound output.** Move the PC's sound between speakers, headphones and your monitor from the phone.
- 🧑‍💻 **Developer mode (beta).** Dictate or write a prompt on the phone and it is typed into Claude, Codex, ChatGPT, a terminal or your editor, live as you speak. See what the agent is doing (thinking, running a command, editing files, done), plus quick keys and a mini trackpad.
- 🎛️ **Make it yours.** Hide or reorder any tab and switch features on or off right on the phone. Calm mode turns every animation off.
- ⭐ **Six home screen tiles.** Each opens a game, Netflix, YouTube, any website or any program.
- 🎚️ **More than buttons.** A volume mixer for each program, one-tap mic mute, and a trackpad for your PC with a window switcher to bring any open program to the front.
- 🔒 **Private.** Stays on your Wi-Fi. No cloud, no account. Pair by scanning a QR code. The only request that leaves the PC is the clock's weather face, which sends the city name you typed to open-meteo.com.
- 🖥️ **Easy to manage.** A desktop dashboard for games, tiles and phones, with a built-in illustrated guide for iPhone and Android.
- 📲 **Phones and tablets.** Made for holding the phone sideways. The layout adapts to bigger screens, it runs on old devices too (built and tested on an iPhone 6s), and held upright it switches to a one-handed portrait layout.
- 🔌 **Android over a cable.** Plug it in with USB debugging on and it connects by itself, no Wi-Fi needed (the PC needs `adb`, see the [configuration guide](docs/CONFIG.md)).

## Screens

<table>
  <tr>
    <td width="50%"><img src="docs/images/home.png" alt="Home"><br><b>Now playing, six tiles and quick actions</b></td>
    <td width="50%"><img src="docs/images/watch.png" alt="Watch mode"><br><b>Watch mode</b> for the couch: volume, transport, brightness</td>
  </tr>
  <tr>
    <td><img src="docs/images/stats.png" alt="Game mode"><br><b>Game mode</b>: live gauges, a mixer and the batteries of your devices</td>
    <td><img src="docs/images/games.png" alt="Games"><br><b>Your games</b>, one tap away</td>
  </tr>
  <tr>
    <td><img src="docs/images/sleep.png" alt="Sleep and shut down"><br><b>Sleep or shut down</b>, now or after a timer</td>
    <td><img src="docs/images/clock.png" alt="Clock"><br><b>Desk clock</b>, a rev-counter dial with shift lights for the seconds</td>
  </tr>
  <tr>
    <td><img src="docs/images/launch.png" alt="Launch"><br><b>Launch animation</b></td>
    <td align="center"><img src="docs/images/portrait.png" alt="Portrait layout" height="330"><br><b>Portrait</b>, for one hand: the tabs move to the bottom</td>
  </tr>
</table>

## Developer mode

Prompt your AI coding agent from across the desk. DeskLink only types into developer apps, never into chat or other programs. Dictation and typing are still in beta, so expect a few rough edges.

<table>
  <tr>
    <td width="50%"><img src="docs/images/developer.png" alt="Developer mode"><br><b>Speak or type a prompt</b>, with the agent's status and plan usage on top</td>
    <td width="50%"><img src="docs/images/developer-targets.png" alt="Picking a window"><br><b>Pick where it goes</b>: Claude, ChatGPT, a terminal or your editor</td>
  </tr>
</table>

## Make it yours

<table>
  <tr>
    <td width="50%"><img src="docs/images/settings.png" alt="Settings"><br><b>Settings on the phone</b>: show, hide and reorder tabs, and turn live typing, usage, agent status and dictation options on or off</td>
    <td width="50%">

- **Tabs:** hide the ones you never use (Watch mode, Games...) and move the rest into your order. Slide a finger along the tab bar to jump between them.
- **Developer mode:** live typing, usage, agent status, send after dictation, dictation language.
- **Calm mode:** no animations at all.
- **Portrait layout:** on by default; turn it off if you only ever use the phone sideways.
- Saved on each phone, so every device can have its own layout.

Buttons, games and home screen tiles are set up on the PC, in the dashboard or the **[configuration file](docs/CONFIG.md)**.

</td>
  </tr>
</table>

## Manage it from your PC

A clean desktop dashboard lives in the tray. Add a phone by scanning a QR code, see who is connected, and set up your games and home screen tiles without touching a config file.

<table>
  <tr>
    <td width="50%"><img src="docs/images/dashboard-games.png" alt="Games and home screen tiles"><br><b>Games and home screen tiles</b>, shown on the phone instantly</td>
    <td width="50%"><img src="docs/images/dashboard-tile.png" alt="Picking a tile"><br><b>Pick a tile</b>: a game, Netflix, YouTube, any address or program</td>
  </tr>
  <tr>
    <td><img src="docs/images/dashboard-pair.png" alt="Pairing with a QR code"><br><b>Pair with a QR code</b>, the code changes every 30 s</td>
    <td><img src="docs/images/dashboard-guide.png" alt="The built-in guide"><br><b>A built-in guide</b>, a flip book for iPhone and one for Android</td>
  </tr>
</table>

## Get started

1. Build **desklink.exe** from source (Go 1.23 or newer, on Windows):
   ```
   go build -trimpath -ldflags "-s -w -H windowsgui" -o desklink.exe ./cmd/desklink
   ```
   Then run it. (Prefer a ready-made download? Use the original [DeskLink releases](https://github.com/Tunayblg/DeskLink/releases/latest), which do not have the Agents tab.)
2. Scan the QR code in the dashboard with your phone's camera (same Wi-Fi).
3. **iPhone:** add it to the home screen from Safari. **Android:** install **DeskLink.apk** (build it from the `android` folder, or take it from the original DeskLink releases). It scans the QR code, takes the address by hand, or connects over a USB cable by itself.
4. Done. Right-click the tray icon to have DeskLink start with Windows.

The dashboard's **Guide** walks through every step, with the address and firewall details if a phone cannot connect.

> Windows may warn about the download because the app is not code-signed. Choose **More info → Run anyway**. If Smart App Control blocks it, it has to be turned off in *Windows Security → App & browser control* (it cannot be turned back on later).

Want your own buttons and layouts? See the **[configuration guide](docs/CONFIG.md)**. How it works and how it is secured: **[architecture](docs/ARCHITECTURE.md)** and **[security model](docs/SECURITY.md)**.

<sub>Windows 10/11 · any modern phone or tablet browser · GPU stats need an NVIDIA card</sub>
