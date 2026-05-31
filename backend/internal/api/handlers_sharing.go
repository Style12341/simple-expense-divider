package api

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/bmlp/simple-expense-divider/internal/domain"
)

func hashToken(raw string) string {
	h := sha256.Sum256([]byte(raw))
	return hex.EncodeToString(h[:])
}

func (s *Server) EnableShare(w http.ResponseWriter, r *http.Request) {
	groupID := chi.URLParam(r, "id")

	group, err := s.Repo.GetGroup(context.Background(), groupID)
	if err != nil {
		writeError(w, http.StatusNotFound, "group not found")
		return
	}
	_ = group

	now := time.Now().UTC().Format(time.RFC3339)

	rawToken := uuid.New().String()
	tokenHash := hashToken(rawToken)
	code := "123456" // TODO: generate random 6-digit alphanumeric code

	codePtr := &code

	if _, err := s.Repo.CreateShareLink(context.Background(), groupID, tokenHash, codePtr, now); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to create share link")
		return
	}

	hashPtr := &tokenHash
	updated, err := s.Repo.EnableShare(context.Background(), groupID, codePtr, hashPtr, now)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to enable sharing")
		return
	}

	shareURL := "http://" + r.Host + "/join/" + rawToken

	writeJSON(w, http.StatusOK, domain.EnableShareResponse{
		ShareURL: shareURL,
		Code:     *updated.ShareCode,
	})
}

func (s *Server) DisableShare(w http.ResponseWriter, r *http.Request) {
	groupID := chi.URLParam(r, "id")

	if !s.groupExists(groupID) {
		writeError(w, http.StatusNotFound, "group not found")
		return
	}

	now := time.Now().UTC().Format(time.RFC3339)
	if _, err := s.Repo.DisableShare(context.Background(), groupID, now); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to disable sharing")
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) JoinInfo(w http.ResponseWriter, r *http.Request) {
	rawToken := chi.URLParam(r, "token")
	tokenHash := hashToken(rawToken)

	info, err := s.Repo.GetShareLinkByTokenHash(context.Background(), tokenHash)
	if err != nil {
		writeError(w, http.StatusNotFound, "invalid or expired share link")
		return
	}

	writeJSON(w, http.StatusOK, info)
}

func (s *Server) JoinGroup(w http.ResponseWriter, r *http.Request) {
	rawToken := chi.URLParam(r, "token")
	tokenHash := hashToken(rawToken)

	linkInfo, err := s.Repo.GetShareLinkByTokenHash(context.Background(), tokenHash)
	if err != nil {
		writeError(w, http.StatusNotFound, "invalid or expired share link")
		return
	}

	var req domain.JoinRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if req.DisplayName == "" {
		writeError(w, http.StatusBadRequest, "display_name is required")
		return
	}
	if req.DeviceID == "" {
		writeError(w, http.StatusBadRequest, "device_id is required")
		return
	}

	now := time.Now().UTC().Format(time.RFC3339)
	memberID := uuid.New().String()

	member, err := s.Repo.CreateGroupMember(context.Background(), memberID, linkInfo.GroupID, req.DisplayName, req.ClaimPersonID, req.DeviceID, now, now)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to create member")
		return
	}

	if req.ClaimPersonID != nil && *req.ClaimPersonID != "" {
		_, err := s.Repo.ClaimPerson(context.Background(), *req.ClaimPersonID, &memberID, now)
		if err != nil {
			// Don't fail the join if claim fails — member was created
		}
	}

	writeJSON(w, http.StatusCreated, member)
}

func (s *Server) UnclaimPerson(w http.ResponseWriter, r *http.Request) {
	pid := chi.URLParam(r, "pid")

	now := time.Now().UTC().Format(time.RFC3339)
	person, err := s.Repo.UnclaimPerson(context.Background(), pid, now)
	if err != nil {
		writeError(w, http.StatusNotFound, "person not found")
		return
	}

	writeJSON(w, http.StatusOK, person)
}
