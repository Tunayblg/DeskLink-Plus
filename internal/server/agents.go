package server

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"time"

	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"

	"github.com/Tunayblg/DeskLink-Plus/internal/agents"
)

// The agents' office. The agent company runs on this PC and answers on a local
// API; this file only forwards what the panels need to see and short text
// commands. It is off (nil client) unless agents.json switches it on.

const (
	// agentsInterval is how often the office is refreshed while a phone shows it.
	agentsInterval = 2 * time.Second
	// agentReplyEvery and agentReplyFor bound how long a command's answer is awaited.
	agentReplyEvery = 1500 * time.Millisecond
	agentReplyFor   = 7 * time.Minute
	// agentMaxJobs is how many commands one phone may have waiting for an answer.
	agentMaxJobs = 3
)

// streamAgents sends the office's state until ctx is cancelled. The phone turns
// it on only while its Agents screen shows, so nothing is read otherwise.
func (s *Server) streamAgents(ctx context.Context, c *websocket.Conn) {
	if s.Agents == nil {
		return
	}
	t := time.NewTicker(agentsInterval)
	defer t.Stop()
	for {
		rctx, cancel := context.WithTimeout(ctx, 6*time.Second)
		snap := s.withDev(s.Agents.Snapshot(rctx))
		cancel()
		if err := wsjson.Write(ctx, c, serverMsg{Type: "agents", Agents: &snap}); err != nil {
			return
		}
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
	}
}

// runAgentCommand sends one command and streams its answer back to the phone
// as "agentreply" messages until the agents are done.
func (s *Server) runAgentCommand(ctx context.Context, c *websocket.Conn, text string) {
	sctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	id, err := s.Agents.Send(sctx, text)
	cancel()
	if err != nil {
		wsjson.Write(ctx, c, serverMsg{Type: "agentreply", Error: "unavailable", Done: true})
		return
	}
	deadline := time.After(agentReplyFor)
	t := time.NewTicker(agentReplyEvery)
	defer t.Stop()
	sent := 0
	for {
		select {
		case <-ctx.Done():
			return
		case <-deadline:
			wsjson.Write(ctx, c, serverMsg{Type: "agentreply", ID: id, Error: "timeout", Done: true})
			return
		case <-t.C:
		}
		rctx, rcancel := context.WithTimeout(ctx, 6*time.Second)
		r, err := s.Agents.Reply(rctx, id)
		rcancel()
		if err != nil {
			continue
		}
		if len(r.Messages) != sent || r.Done {
			sent = len(r.Messages)
			if wsjson.Write(ctx, c, serverMsg{Type: "agentreply", ID: id, Replies: r.Messages, Done: r.Done}) != nil {
				return
			}
		}
		if r.Done {
			return
		}
	}
}

// ---- the PC dashboard (loopback only, admin token) ---------------------

func (s *Server) handleAgentsSnapshot(w http.ResponseWriter, r *http.Request) {
	if s.Agents == nil {
		writeJSON(w, http.StatusOK, agents.Snapshot{})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 6*time.Second)
	defer cancel()
	writeJSON(w, http.StatusOK, s.withDev(s.Agents.Snapshot(ctx)))
}

func (s *Server) handleAgentsCmd(w http.ResponseWriter, r *http.Request) {
	if s.Agents == nil {
		http.Error(w, "agents are not set up", http.StatusNotFound)
		return
	}
	var in struct {
		Text string `json:"text"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16<<10)).Decode(&in); err != nil {
		http.Error(w, "bad request", http.StatusBadRequest)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()
	id, err := s.Agents.Send(ctx, in.Text)
	if err != nil {
		http.Error(w, "unavailable", http.StatusBadGateway)
		return
	}
	writeJSON(w, http.StatusAccepted, map[string]string{"id": id})
}

// withDev adds what the PC's coding assistant is doing (read from its own session logs) to the snapshot.
func (s *Server) withDev(snap agents.Snapshot) agents.Snapshot {
	if s.claudeUse == nil {
		return snap
	}
	u := s.claudeUse()
	if !u.Found || u.State == "" {
		return snap
	}
	agent := u.Agent
	if agent == "" {
		agent = "claude"
	}
	snap.Dev = &agents.Dev{Agent: agent, State: u.State, Doing: u.Doing, StateS: u.StateS, Today: u.Today, Replies: u.Block.Replies}
	return snap
}

var errNoAgents = errors.New("agents are not set up")

// setAgentPower starts or stops the agent company. Both are fixed actions; the
// caller only picks on or off.
func (s *Server) setAgentPower(ctx context.Context, on bool) error {
	if s.Agents == nil {
		return errNoAgents
	}
	if on {
		return s.Agents.Start(ctx)
	}
	return s.Agents.Stop(ctx)
}

func (s *Server) handleAgentsPower(w http.ResponseWriter, r *http.Request) {
	var in struct {
		On bool `json:"on"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<10)).Decode(&in); err != nil {
		http.Error(w, "bad request", http.StatusBadRequest)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	if err := s.setAgentPower(ctx, in.On); err != nil {
		http.Error(w, "unavailable", http.StatusBadGateway)
		return
	}
	writeJSON(w, http.StatusAccepted, map[string]bool{"on": in.On})
}

func (s *Server) handleAgentsReply(w http.ResponseWriter, r *http.Request) {
	if s.Agents == nil {
		http.Error(w, "agents are not set up", http.StatusNotFound)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	rep, err := s.Agents.Reply(ctx, r.URL.Query().Get("id"))
	if err != nil {
		http.Error(w, "no answer", http.StatusBadGateway)
		return
	}
	writeJSON(w, http.StatusOK, rep)
}
