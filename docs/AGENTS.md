# Agents tab (DeskLink Plus)

DeskLink Plus adds an **Agents** tab to the phone panel and an **Agents** page to the PC dashboard. It draws your agent
company as a small isometric office: every agent sits at a desk, sleeps when idle, works when a job runs, and shows
today's spending. A command box sends short text commands to the agents.

It is off unless `agents.json` exists next to `config.json` (see `agents.example.json`). Without it DeskLink behaves
exactly like the original.

## Setup

1. Run the agent company on the same PC (its local API listens on `127.0.0.1:8797`).
2. Copy `agents.example.json` to `agents.json` (next to `config.json`) and set `env_file` to the agent company's `.env`.
   DeskLink reads only the line `OFIS_API_ANAHTARI` from it. The key is never stored in DeskLink's own files and is
   never sent to a phone.
3. Restart DeskLink. The tab shows on phones once they reconnect (it can be hidden in the phone's settings).

## What goes over the wire

| Direction | Message | Meaning |
|---|---|---|
| phone -> PC | `{"type":"agents","on":true}` | stream the office while the Agents screen is open (nothing is read otherwise) |
| phone -> PC | `{"type":"agentcmd","text":"..."}` | one command, at most 2000 characters, control characters removed, one per second, at most three waiting |
| PC -> phone | `agents` | agents with their state, today's spending, and the latest events |
| PC -> phone | `agentreply` | the answer to a command, as it arrives |

## Security notes

- The bridge only talks to this PC: `agents.json` is refused if `url` is not a loopback address.
- A command is plain text for the agent company's own command gate. There is no shell, file or program action.
- Events contain metadata only (which agent ran, model, duration, cost), never message or output text.
- As with the rest of DeskLink, traffic on the local network is not encrypted. A stolen phone token can send commands
  to the agents; remove the phone in the dashboard and its token stops working at once.
- The dashboard's content security policy allows scripts and styles from the dashboard's own origin (`'self'`) so the
  shared drawing code (`agents.js`) can load; inline scripts still need the per-request nonce.
