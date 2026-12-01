package server

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"testing/fstest"
	"time"

	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"

	"github.com/Tunayblg/DeskLink-Plus/internal/agents"
	"github.com/Tunayblg/DeskLink-Plus/internal/auth"
	"github.com/Tunayblg/DeskLink-Plus/internal/claude"
	"github.com/Tunayblg/DeskLink-Plus/internal/config"
)

// fakeCompany stands in for the agent company's local API.
type fakeCompany struct {
	mu       sync.Mutex
	commands []string
	badKeys  int
}

func newFakeCompany(t *testing.T) (*fakeCompany, *httptest.Server) {
	t.Helper()
	fc := &fakeCompany{}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("X-Ofis-Anahtar") != "test-key" {
			fc.mu.Lock()
			fc.badKeys++
			fc.mu.Unlock()
			w.WriteHeader(http.StatusForbidden)
			return
		}
		switch r.URL.Path {
		case "/api/ajanlar":
			io.WriteString(w, `{"ofisler":[{"id":"genel","ad":"Genel"}],"ajanlar":[{"id":"yardimci","ad":"Yardımcı","ofis":"genel","durum":"uyuyor"}],"toplam":{"harcanan_usd":0,"sinir_usd":1}}`)
		case "/api/olaylar":
			io.WriteString(w, `[{"tur":"bitti","ajan":"yardimci","ts":1}]`)
		case "/api/komut":
			var in struct{ Metin string }
			json.NewDecoder(r.Body).Decode(&in)
			fc.mu.Lock()
			fc.commands = append(fc.commands, in.Metin)
			fc.mu.Unlock()
			w.WriteHeader(http.StatusAccepted)
			io.WriteString(w, `{"id":"job1"}`)
		case "/api/yanit":
			fc.mu.Lock()
			last := ""
			if n := len(fc.commands); n > 0 {
				last = fc.commands[n-1]
			}
			fc.mu.Unlock()
			b, _ := json.Marshal(map[string]any{"mesajlar": []string{"ok:" + last}, "bitti": true})
			w.Write(b)
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	t.Cleanup(srv.Close)
	return fc, srv
}

func (fc *fakeCompany) sent() []string {
	fc.mu.Lock()
	defer fc.mu.Unlock()
	return append([]string(nil), fc.commands...)
}

func agentClient(t *testing.T, url string) *agents.Client {
	t.Helper()
	env := filepath.Join(t.TempDir(), ".env")
	if err := os.WriteFile(env, []byte("OFIS_API_ANAHTARI=test-key\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	c, err := agents.New(agents.Config{Enabled: true, URL: url, EnvFile: env})
	if err != nil {
		t.Fatal(err)
	}
	return c
}

func newAgentsServer(t *testing.T, withAgents bool) (*Server, *httptest.Server, *fakeCompany) {
	t.Helper()
	cfg, err := config.Parse([]byte(config.Default))
	if err != nil {
		t.Fatal(err)
	}
	store, err := auth.Open(filepath.Join(t.TempDir(), "devices.json"))
	if err != nil {
		t.Fatal(err)
	}
	s := New(cfg, store, fstest.MapFS{"index.html": {Data: []byte("ok")}}, nil)
	fc, company := newFakeCompany(t)
	if withAgents {
		s.Agents = agentClient(t, company.URL)
	}
	ts := httptest.NewServer(s.Handler())
	t.Cleanup(ts.Close)
	return s, ts, fc
}

// pairedSocket pairs a phone and opens its WebSocket; the layout is read and returned.
func pairedSocket(t *testing.T, s *Server, ts *httptest.Server) (*websocket.Conn, context.Context, serverMsg) {
	t.Helper()
	resp, err := http.Post(ts.URL+"/api/pair", "application/json", bytes.NewBufferString(`{"code":"`+s.auth.Current().Digits+`","name":"Test phone"}`))
	if err != nil {
		t.Fatal(err)
	}
	var paired struct{ Token string }
	if err := readJSON(resp, &paired); err != nil || paired.Token == "" {
		t.Fatalf("pair: %v", err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 12*time.Second)
	t.Cleanup(cancel)
	c, _, err := websocket.Dial(ctx, "ws"+strings.TrimPrefix(ts.URL, "http")+"/ws", nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { c.CloseNow() })
	wsjson.Write(ctx, c, clientMsg{Type: "auth", Token: paired.Token})
	var layout serverMsg
	if err := wsjson.Read(ctx, c, &layout); err != nil || layout.Type != "layout" {
		t.Fatalf("layout: %v %+v", err, layout)
	}
	return c, ctx, layout
}

func readUntil(t *testing.T, ctx context.Context, c *websocket.Conn, typ string) serverMsg {
	t.Helper()
	for {
		var m serverMsg
		if err := wsjson.Read(ctx, c, &m); err != nil {
			t.Fatalf("waiting for %q: %v", typ, err)
		}
		if m.Type == typ {
			return m
		}
	}
}

func TestAgentsOffByDefault(t *testing.T) {
	s, ts, fc := newAgentsServer(t, false)
	c, ctx, layout := pairedSocket(t, s, ts)
	if layout.AgentsOn {
		t.Fatal("the Agents tab must stay off without agents.json")
	}
	wsjson.Write(ctx, c, clientMsg{Type: "agentcmd", Text: "/maliyet"})
	wsjson.Write(ctx, c, clientMsg{Type: "ping"})
	readUntil(t, ctx, c, "pong")
	if len(fc.sent()) != 0 {
		t.Fatal("a command must not reach the company when agents are off")
	}
}

func TestAgentsStreamAndCommand(t *testing.T) {
	s, ts, fc := newAgentsServer(t, true)
	c, ctx, layout := pairedSocket(t, s, ts)
	if !layout.AgentsOn {
		t.Fatal("layout must tell the phone that agents are connected")
	}

	wsjson.Write(ctx, c, clientMsg{Type: "agents", On: true})
	m := readUntil(t, ctx, c, "agents")
	if m.Agents == nil || !m.Agents.OK || !strings.Contains(string(m.Agents.Overview), "Yardımcı") {
		t.Fatalf("snapshot: %+v", m.Agents)
	}
	wsjson.Write(ctx, c, clientMsg{Type: "agents", On: false})

	// Control characters are cleaned; two commands inside a second count as one.
	wsjson.Write(ctx, c, clientMsg{Type: "agentcmd", Text: "  /maliyet\x00\n  "})
	wsjson.Write(ctx, c, clientMsg{Type: "agentcmd", Text: "/ajanlar"})
	r := readUntil(t, ctx, c, "agentreply")
	for !r.Done {
		r = readUntil(t, ctx, c, "agentreply")
	}
	if len(r.Replies) != 1 || r.Replies[0] != "ok:/maliyet" {
		t.Fatalf("reply: %+v", r)
	}
	if got := fc.sent(); len(got) != 1 || got[0] != "/maliyet" {
		t.Fatalf("the company got %q, want one cleaned command", got)
	}
}

func TestAgentsAdminAPI(t *testing.T) {
	s, ts, fc := newAgentsServer(t, true)
	do := func(method, path, token, body string) (int, []byte) {
		req, _ := http.NewRequest(method, ts.URL+path, strings.NewReader(body))
		if token != "" {
			req.Header.Set("X-Admin-Token", token)
		}
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		b, _ := io.ReadAll(resp.Body)
		return resp.StatusCode, b
	}
	if code, _ := do("GET", "/admin/api/agents", "", ""); code != http.StatusForbidden {
		t.Fatalf("no admin token: %d", code)
	}
	code, b := do("GET", "/admin/api/agents", s.adminToken, "")
	if code != http.StatusOK || !strings.Contains(string(b), `"ok":true`) {
		t.Fatalf("snapshot: %d %s", code, b)
	}
	code, b = do("POST", "/admin/api/agents/cmd", s.adminToken, `{"text":"/maliyet"}`)
	if code != http.StatusAccepted || !strings.Contains(string(b), "job1") {
		t.Fatalf("command: %d %s", code, b)
	}
	code, b = do("GET", "/admin/api/agents/reply?id=job1", s.adminToken, "")
	if code != http.StatusOK || !strings.Contains(string(b), "ok:/maliyet") {
		t.Fatalf("reply: %d %s", code, b)
	}
	if code, _ := do("GET", "/admin/api/agents/reply?id=../etc", s.adminToken, ""); code != http.StatusBadGateway {
		t.Fatalf("a path in the id must be refused: %d", code)
	}
	if got := fc.sent(); len(got) != 1 {
		t.Fatalf("commands: %q", got)
	}
}

func TestWithDevAddsTheCodingAssistantState(t *testing.T) {
	s := &Server{}
	if got := s.withDev(agents.Snapshot{OK: true}); got.Dev != nil {
		t.Fatal("no reader: no dev state")
	}
	s.claudeUse = func() claude.Usage {
		return claude.Usage{Found: true, State: "working", Doing: "Edit", StateS: 3, Today: 1234, Agent: "codex", Block: claude.Block{Replies: 7}}
	}
	got := s.withDev(agents.Snapshot{OK: true}).Dev
	if got == nil || got.Agent != "codex" || got.State != "working" || got.Doing != "Edit" || got.Today != 1234 || got.Replies != 7 {
		t.Fatalf("dev = %+v", got)
	}
	s.claudeUse = func() claude.Usage { return claude.Usage{Found: true} } // no recent session
	if s.withDev(agents.Snapshot{OK: true}).Dev != nil {
		t.Fatal("no session: no dev state")
	}
	s.claudeUse = func() claude.Usage { return claude.Usage{Found: true, State: "idle"} }
	if d := s.withDev(agents.Snapshot{OK: true}).Dev; d == nil || d.Agent != "claude" {
		t.Fatalf("an empty agent name means claude: %+v", d)
	}
}
