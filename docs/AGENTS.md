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
   Optionally set `dir` to the agent company's folder (the one with `ana.py`). Then the panels get a **Start / Stop** button, so
   you can switch the company off from the phone to free RAM and wake it again later. Start runs a fixed command
   (`pythonw ana.py` in that folder); Stop calls `POST /api/kapat`. Nothing a phone sends reaches the command line.
   With `"autostart": true` (and `dir`) DeskLink owns the company: it starts it when DeskLink starts and stops it when DeskLink
   quits, so nothing runs (and no memory is used) while DeskLink is closed. Do not also start the company with Windows.
3. Restart DeskLink. The tab shows on phones once they reconnect (it can be hidden in the phone's settings).

## What goes over the wire

| Direction | Message | Meaning |
|---|---|---|
| phone -> PC | `{"type":"agents","on":true}` | stream the office while the Agents screen is open (nothing is read otherwise) |
| phone -> PC | `{"type":"agentcmd","text":"..."}` | one command, at most 2000 characters, control characters removed, one per second, at most three waiting |
| phone -> PC | `{"type":"agentpower","on":true}` | start (`on`) or stop the agent company; needs `dir` in `agents.json`, one request per 2 seconds |
| PC -> phone | `agents` | agents with their state, today's spending, and the latest events |

The `agents` message and the dashboard's `/admin/api/agents` also carry `dev`, which is DeskLink's own reading of the PC's coding assistant (Claude Code or Codex) from its session logs: `{"agent":"claude"|"codex","state":"working"|"idle","doing":"<tool>","state_s":<seconds>,"today":<tokens>,"replies":<n>}`. It is not part of the agent company's API and holds no text. The office shows it as one more desk in a "Code" room.
| PC -> phone | `agentreply` | the answer to a command, as it arrives |

## Security notes

- The bridge only talks to this PC: `agents.json` is refused if `url` is not a loopback address.
- A command is plain text for the agent company's own command gate. There is no shell, file or program action.
- Events contain metadata only (which agent ran, model, duration, cost), never message or output text.
- As with the rest of DeskLink, traffic on the local network is not encrypted. A stolen phone token can send commands
  to the agents; remove the phone in the dashboard and its token stops working at once.
- The dashboard's content security policy allows scripts and styles from the dashboard's own origin (`'self'`) so the
  shared drawing code (`agents.js`) can load; inline scripts still need the per-request nonce.

## The API your agent setup must speak

DeskLink Plus only needs a local HTTP API (loopback address, e.g. `http://127.0.0.1:8797`). Every request carries the header
`X-Ofis-Anahtar: <key>`; the key is read from the `OFIS_API_ANAHTARI` line of the file named by `env_file`. Field names are in Turkish
because the reference implementation is.

| Request | Answer |
|---|---|
| `GET /api/ajanlar` | `{"ofisler":[{"id","ad"}], "ajanlar":[{"id","ad","ofis","model","aciklama","hazir","durum","son","durum_ts","arac","hedef","bugun":{"kosu","girdi","cikti","maliyet_usd"},"sinir_usd"}], "toplam":{"harcanan_usd","sinir_usd"}, "tarama_acik", "paylasim_modu", "kuyruk"}`. `durum` is `calisiyor` (working) or `uyuyor` (asleep); `son` may be `hata` or `limit`; `hazir` false draws the agent greyed out. Optional live progress: while working, `arac` is the tool the agent is using now (`WebSearch`, `Read`, ...) and `hedef` a short safe target (a file name, a host); both are `null` otherwise. |
| `GET /api/olaylar?son=N` | a list of events `{"zaman","ts","tur","ajan","model","sure_sn","maliyet_usd","kaynak","arac","hedef"}`; `tur` is `devir` (the manager handed work to an agent: `kimden`, `kime`; the panels draw a link between the two), `basladi`, `ilerledi` (the agent used a tool: `arac`, `hedef`), `bitti`, `hata`, `limit` or `komut`. Metadata only: never message text, search queries or file contents. |
| `POST /api/komut` with `{"metin": "..."}` | `202 {"id": "..."}` |
| `GET /api/yanit?id=...` | `{"mesajlar":["..."], "bitti": true}` |

| `POST /api/kapat` | `202`, then the company exits. Used by the panels' **Stop** button. |

Answer `403` to a missing or wrong key. If the API is not running, the Agents screen shows "offline".
