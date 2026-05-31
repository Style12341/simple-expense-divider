package api

import (
	"context"
	"encoding/json"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/bmlp/simple-expense-divider/internal/domain"
)

func (s *Server) CreatePerson(w http.ResponseWriter, r *http.Request) {
	groupID := chi.URLParam(r, "id")

	if !s.groupExists(groupID) {
		writeError(w, http.StatusNotFound, "group not found")
		return
	}

	var req domain.CreatePersonRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	if req.Name == "" {
		writeError(w, http.StatusBadRequest, "name is required")
		return
	}

	now := time.Now().UTC().Format(time.RFC3339)
	id := uuid.New().String()

	person, err := s.Repo.CreatePerson(context.Background(), id, groupID, req.Name, req.Email, now, now)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to create person")
		return
	}

	writeJSON(w, http.StatusCreated, person)
}

func (s *Server) ListPeople(w http.ResponseWriter, r *http.Request) {
	groupID := chi.URLParam(r, "id")

	people, err := s.Repo.ListPeople(context.Background(), groupID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to list people")
		return
	}

	writeJSON(w, http.StatusOK, people)
}

func (s *Server) UpdatePerson(w http.ResponseWriter, r *http.Request) {
	pid := chi.URLParam(r, "pid")

	var req domain.UpdatePersonRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	now := time.Now().UTC().Format(time.RFC3339)
	person, err := s.Repo.UpdatePerson(context.Background(), pid, req.Name, req.Email, now)
	if err != nil {
		writeError(w, http.StatusNotFound, "person not found")
		return
	}

	writeJSON(w, http.StatusOK, person)
}

func (s *Server) DeletePerson(w http.ResponseWriter, r *http.Request) {
	pid := chi.URLParam(r, "pid")

	_, err := s.Repo.GetPerson(context.Background(), pid)
	if err != nil {
		writeError(w, http.StatusNotFound, "person not found")
		return
	}

	now := time.Now().UTC().Format(time.RFC3339)
	err = s.Repo.SoftDeletePerson(context.Background(), pid, now, now)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to delete person")
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) groupExists(groupID string) bool {
	_, err := s.Repo.GetGroup(context.Background(), groupID)
	return err == nil
}
