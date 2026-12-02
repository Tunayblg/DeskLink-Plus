// Package agents is the bridge to the agent company: a small client for its
// local-only API (127.0.0.1). DeskLink Plus uses it to show the agents' office
// on the PC and on paired phones and to forward short text commands.
//
// Nothing here can run a program or touch files: a command is plain text that
// the agent company's own command gate understands (it routes to agents).
package agents

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"
	"unicode"
)

// MaxText is the longest command a phone may send, in characters.
const MaxText = 2000

const (
	keyName    = "OFIS_API_ANAHTARI"
	keyHeader  = "X-Ofis-Anahtar"
	maxBody    = 1 << 20 // the largest reply read from the API
	defaultURL = "http://127.0.0.1:8797"
)

// Config is agents.json, kept next to config.json. It holds no secret: the API
// key is read from the agent company's own .env file (EnvFile).
type Config struct {
	Enabled bool   `json:"enabled"`
	URL     string `json:"url"`
	EnvFile string `json:"env_file"`
	// Dir is the agent company's folder (the one with ana.py). Optional: with it
	// the panels can start the company when it is off. Stopping needs no folder.
	Dir string `json:"dir"`
	// AutoStart ties the company to DeskLink: it is started when DeskLink starts and stopped when DeskLink quits, so it
	// uses no memory while DeskLink is closed. Needs Dir.
	AutoStart bool `json:"autostart"`
}

// Client talks to the agent company's local API.
type Client struct {
	base    *url.URL
	envFile string
	dir     string
	auto    bool
	hc      *http.Client

	mu  sync.Mutex
	key string
}

// Load reads agents.json from dir. It returns (nil, nil) when the file is
// missing or the feature is switched off, so the rest of DeskLink behaves
// exactly as before.
func Load(dir string) (*Client, error) {
	raw, err := os.ReadFile(filepath.Join(dir, "agents.json"))
	if errors.Is(err, os.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var c Config
	if err := json.Unmarshal(raw, &c); err != nil {
		return nil, fmt.Errorf("agents.json: %w", err)
	}
	if !c.Enabled {
		return nil, nil
	}
	return New(c)
}

// New builds a client. The address must be this PC: the API key is never sent
// anywhere else.
func New(c Config) (*Client, error) {
	if c.URL == "" {
		c.URL = defaultURL
	}
	u, err := url.Parse(c.URL)
	if err != nil || u.Scheme != "http" || u.Host == "" {
		return nil, errors.New("agents.json: url must be http://127.0.0.1:<port>")
	}
	host := u.Hostname()
	if ip := net.ParseIP(host); host != "localhost" && (ip == nil || !ip.IsLoopback()) {
		return nil, errors.New("agents.json: url must point to this PC (127.0.0.1)")
	}
	if c.EnvFile == "" {
		return nil, errors.New("agents.json: env_file is required (the agent company's .env)")
	}
	cl := &Client{base: u, envFile: c.EnvFile, dir: c.Dir, auto: c.AutoStart && c.Dir != "", hc: &http.Client{Timeout: 10 * time.Second}}
	if _, err := cl.readKey(); err != nil {
		return nil, err
	}
	return cl, nil
}

// readKey loads the API key from the env file.
func (c *Client) readKey() (string, error) {
	raw, err := os.ReadFile(c.envFile)
	if err != nil {
		return "", fmt.Errorf("agents: cannot read env_file: %w", err)
	}
	for _, line := range strings.Split(string(raw), "\n") {
		line = strings.TrimSpace(line)
		if k, v, ok := strings.Cut(line, "="); ok && strings.TrimSpace(k) == keyName {
			v = strings.TrimSpace(v)
			if v == "" {
				break
			}
			c.mu.Lock()
			c.key = v
			c.mu.Unlock()
			return v, nil
		}
	}
	return "", fmt.Errorf("agents: %s is not set in env_file", keyName)
}

func (c *Client) currentKey() string {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.key
}

// do sends one request. On 403 it re-reads the key once (the company may have
// been set up again) and retries.
func (c *Client) do(ctx context.Context, method, path string, body []byte) ([]byte, int, error) {
	for attempt := 0; ; attempt++ {
		var rd io.Reader
		if body != nil {
			rd = bytes.NewReader(body)
		}
		ref, err := url.Parse(path)
		if err != nil {
			return nil, 0, err
		}
		req, err := http.NewRequestWithContext(ctx, method, c.base.ResolveReference(ref).String(), rd)
		if err != nil {
			return nil, 0, err
		}
		req.Header.Set(keyHeader, c.currentKey())
		if body != nil {
			req.Header.Set("Content-Type", "application/json")
		}
		resp, err := c.hc.Do(req)
		if err != nil {
			return nil, 0, err
		}
		data, err := io.ReadAll(io.LimitReader(resp.Body, maxBody))
		resp.Body.Close()
		if err != nil {
			return nil, resp.StatusCode, err
		}
		if resp.StatusCode == http.StatusForbidden && attempt == 0 {
			if _, kerr := c.readKey(); kerr == nil {
				continue
			}
		}
		return data, resp.StatusCode, nil
	}
}

func (c *Client) get(ctx context.Context, path string) (json.RawMessage, error) {
	data, code, err := c.do(ctx, http.MethodGet, path, nil)
	if err != nil {
		return nil, err
	}
	if code != http.StatusOK {
		return nil, fmt.Errorf("agents: API answered %d", code)
	}
	if !json.Valid(data) {
		return nil, errors.New("agents: API sent invalid JSON")
	}
	return data, nil
}

// Overview is the offices, the agents with their state and today's spending.
func (c *Client) Overview(ctx context.Context) (json.RawMessage, error) {
	return c.get(ctx, "/api/ajanlar")
}

// Events are the latest metadata events (which agent ran, model, cost).
func (c *Client) Events(ctx context.Context, n int) (json.RawMessage, error) {
	if n < 1 || n > 100 {
		n = 20
	}
	return c.get(ctx, fmt.Sprintf("/api/olaylar?son=%d", n))
}

// Dev is what the PC's own coding assistant (Claude Code or Codex) is doing, so the office can show it next to the agents.
// It comes from DeskLink's own reading of the session logs, never from the agent company. No text, only a state.
type Dev struct {
	Agent   string `json:"agent"`           // "claude" or "codex"
	State   string `json:"state,omitempty"` // "working", "idle" or "" (no recent session)
	Doing   string `json:"doing,omitempty"` // the tool it is running while working ("Bash", "Edit"...)
	StateS  int64  `json:"state_s"`         // seconds since its session log was written
	Today   int64  `json:"today"`           // tokens today
	Replies int    `json:"replies"`         // replies in the current five-hour window
}

// Snapshot is what the panels draw from, in one message.
type Snapshot struct {
	Dev      *Dev            `json:"dev,omitempty"`
	OK       bool            `json:"ok"`
	Power    bool            `json:"power,omitempty"` // the company can be started from the panels
	Overview json.RawMessage `json:"ov,omitempty"`
	Events   json.RawMessage `json:"ev,omitempty"`
}

// Snapshot reads the overview and the events together. When the agent company
// is not running, OK is false and the panels show it as offline.
func (c *Client) Snapshot(ctx context.Context) Snapshot {
	ov, err := c.Overview(ctx)
	if err != nil {
		return Snapshot{Power: c.CanStart()}
	}
	ev, err := c.Events(ctx, 15)
	if err != nil {
		ev = json.RawMessage("[]")
	}
	return Snapshot{OK: true, Power: true, Overview: ov, Events: ev}
}

// Owned reports whether DeskLink starts and stops the company with itself (agents.json "autostart").
func (c *Client) Owned() bool { return c.auto }

// CanStart reports whether a folder is set, so the company can be started.
func (c *Client) CanStart() bool { return c.dir != "" }

// Start launches the agent company (pythonw ana.py, no window) from the folder
// named in agents.json. It is a no-op if it already answers. The program run is
// fixed: nothing a phone sends reaches the command line.
func (c *Client) Start(ctx context.Context) error {
	if c.dir == "" {
		return errors.New("agents: dir is not set in agents.json")
	}
	if st, err := os.Stat(filepath.Join(c.dir, "ana.py")); err != nil || st.IsDir() {
		return errors.New("agents: ana.py not found in dir")
	}
	if _, err := c.Overview(ctx); err == nil {
		return nil // already running
	}
	py, err := exec.LookPath("pythonw")
	if err != nil {
		if py, err = exec.LookPath("python"); err != nil {
			return errors.New("agents: python was not found")
		}
	}
	cmd := exec.Command(py, "ana.py")
	cmd.Dir = c.dir
	if err := cmd.Start(); err != nil {
		return err
	}
	go cmd.Wait() // reap it; the company keeps running on its own
	return nil
}

// Stop asks the agent company to exit (its local API, with the key).
func (c *Client) Stop(ctx context.Context) error {
	_, code, err := c.do(ctx, http.MethodPost, "/api/kapat", []byte("{}"))
	if err != nil {
		return err
	}
	if code != http.StatusAccepted {
		return fmt.Errorf("agents: the company did not accept the stop (%d)", code)
	}
	return nil
}

// Send hands a command to the agent company and returns the id of its answer.
func (c *Client) Send(ctx context.Context, text string) (string, error) {
	text = CleanText(text)
	if text == "" {
		return "", errors.New("empty command")
	}
	body, _ := json.Marshal(map[string]string{"metin": text})
	data, code, err := c.do(ctx, http.MethodPost, "/api/komut", body)
	if err != nil {
		return "", err
	}
	var out struct {
		ID string `json:"id"`
	}
	if code != http.StatusAccepted || json.Unmarshal(data, &out) != nil || out.ID == "" {
		return "", fmt.Errorf("agents: the command was not accepted (%d)", code)
	}
	return out.ID, nil
}

// Reply is what the agents have answered so far and whether they are done.
type Reply struct {
	Messages []string `json:"mesajlar"`
	Done     bool     `json:"bitti"`
}

// Reply reads the answer to a command sent with Send.
func (c *Client) Reply(ctx context.Context, id string) (Reply, error) {
	if id == "" || len(id) > 64 || strings.ContainsAny(id, "/?&# ") {
		return Reply{}, errors.New("bad id")
	}
	data, code, err := c.do(ctx, http.MethodGet, "/api/yanit?id="+url.QueryEscape(id), nil)
	if err != nil {
		return Reply{}, err
	}
	var r Reply
	if code != http.StatusOK || json.Unmarshal(data, &r) != nil {
		return Reply{}, fmt.Errorf("agents: no answer (%d)", code)
	}
	return r, nil
}

// CleanText prepares a command: control characters become spaces, the ends are
// trimmed and the text is cut to MaxText characters.
func CleanText(s string) string {
	var b strings.Builder
	n := 0
	for _, r := range s {
		if n >= MaxText {
			break
		}
		if unicode.IsControl(r) {
			r = ' '
		}
		b.WriteRune(r)
		n++
	}
	return strings.TrimSpace(b.String())
}
