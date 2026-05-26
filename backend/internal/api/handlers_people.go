package api

import (
	"context"
	"encoding/json"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/bmlp/simple-expense-divider/internal/domain"
	db "github.com/bmlp/simple-expense-divider/internal/db/generated"
)

// CreatePerson handles POST /api/v1/groups/{id}/people.
func (s *Server) CreatePerson(w http.ResponseWriter, r *http.Request) {
	groupID := chi.URLParam(r, "id")

	// Verify group exists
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

	row, err := s.Queries.CreatePerson(context.Background(), db.CreatePersonParams{
		ID:        id,
		GroupID:   groupID,
		Name:      req.Name,
		Email:     req.Email,
		CreatedAt: now,
		UpdatedAt: now,
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to create person")
		return
	}

	person := domain.Person{
		ID:                row.ID,
		GroupID:           row.GroupID,
		Name:              row.Name,
		Email:             row.Email,
		ClaimStatus:       derefString(row.ClaimStatus),
		ClaimedByMemberID: row.ClaimedByMemberID,
		CreatedAt:         row.CreatedAt,
		UpdatedAt:         row.UpdatedAt,
	}
	writeJSON(w, http.StatusCreated, person)
}

// ListPeople handles GET /api/v1/groups/{id}/people.
func (s *Server) ListPeople(w http.ResponseWriter, r *http.Request) {
	groupID := chi.URLParam(r, "id")

	rows, err := s.Queries.ListPeople(context.Background(), groupID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to list people")
		return
	}

	people := make([]domain.Person, len(rows))
	for i, row := range rows {
		people[i] = domain.Person{
			ID:                row.ID,
			GroupID:           row.GroupID,
			Name:              row.Name,
			Email:             row.Email,
			ClaimStatus:       derefString(row.ClaimStatus),
			ClaimedByMemberID: row.ClaimedByMemberID,
			CreatedAt:         row.CreatedAt,
			UpdatedAt:         row.UpdatedAt,
			DeletedAt:         row.DeletedAt,
		}
	}
	writeJSON(w, http.StatusOK, people)
}

// UpdatePerson handles PUT /api/v1/groups/{id}/people/{pid}.
func (s *Server) UpdatePerson(w http.ResponseWriter, r *http.Request) {
	pid := chi.URLParam(r, "pid")

	var req domain.UpdatePersonRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	now := time.Now().UTC().Format(time.RFC3339)
	row, err := s.Queries.UpdatePerson(context.Background(), db.UpdatePersonParams{
		Name:      req.Name,
		Email:     req.Email,
		UpdatedAt: now,
		ID:        pid,
	})
	if err != nil {
		writeError(w, http.StatusNotFound, "person not found")
		return
	}

	person := domain.Person{
		ID:                row.ID,
		GroupID:           row.GroupID,
		Name:              row.Name,
		Email:             row.Email,
		ClaimStatus:       derefString(row.ClaimStatus),
		ClaimedByMemberID: row.ClaimedByMemberID,
		CreatedAt:         row.CreatedAt,
		UpdatedAt:         row.UpdatedAt,
		DeletedAt:         row.DeletedAt,
	}
	writeJSON(w, http.StatusOK, person)
}

// DeletePerson handles DELETE /api/v1/groups/{id}/people/{pid}.
func (s *Server) DeletePerson(w http.ResponseWriter, r *http.Request) {
	pid := chi.URLParam(r, "pid")

	// Check person exists and is not already deleted
	_, err := s.Queries.GetPerson(context.Background(), pid)
	if err != nil {
		writeError(w, http.StatusNotFound, "person not found")
		return
	}

	now := time.Now().UTC().Format(time.RFC3339)
	err = s.Queries.SoftDeletePerson(context.Background(), db.SoftDeletePersonParams{
		DeletedAt: &now,
		UpdatedAt: now,
		ID:        pid,
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to delete person")
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

// groupExists checks if a non-deleted group exists.
func (s *Server) groupExists(groupID string) bool {
	_, err := s.Queries.GetGroup(context.Background(), groupID)
	return err == nil
}

// derefString returns the string value from a pointer, or empty string if nil.
func derefString(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}
