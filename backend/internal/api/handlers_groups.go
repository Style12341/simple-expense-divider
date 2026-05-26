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

// CreateGroup handles POST /api/v1/groups.
func (s *Server) CreateGroup(w http.ResponseWriter, r *http.Request) {
	var req domain.CreateGroupRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if req.Name == "" {
		writeError(w, http.StatusBadRequest, "name is required")
		return
	}
	if req.DefaultCurrency == "" {
		req.DefaultCurrency = "USD"
	}

	now := time.Now().UTC().Format(time.RFC3339)
	id := uuid.New().String()

	row, err := s.Queries.CreateGroup(context.Background(), db.CreateGroupParams{
		ID:              id,
		Name:            req.Name,
		DefaultCurrency: req.DefaultCurrency,
		CreatedAt:       now,
		UpdatedAt:       now,
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to create group")
		return
	}

	group := domain.Group{
		ID:              row.ID,
		Name:            row.Name,
		DefaultCurrency: row.DefaultCurrency,
		ShareEnabled:    row.ShareEnabled != nil && *row.ShareEnabled != 0,
		ShareCode:       stringPtr(row.ShareCode),
		ShareTokenHash:  stringPtr(row.ShareTokenHash),
		CreatedAt:       row.CreatedAt,
		UpdatedAt:       row.UpdatedAt,
		DeletedAt:       stringPtr(row.DeletedAt),
	}
	writeJSON(w, http.StatusCreated, group)
}

func stringPtr(s *string) *string { return s }

// ListGroups handles GET /api/v1/groups.
func (s *Server) ListGroups(w http.ResponseWriter, r *http.Request) {
	rows, err := s.Queries.ListGroups(context.Background())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to list groups")
		return
	}

	groups := make([]domain.Group, len(rows))
	for i, row := range rows {
		groups[i] = domain.Group{
			ID:              row.ID,
			Name:            row.Name,
			DefaultCurrency: row.DefaultCurrency,
			ShareEnabled:    row.ShareEnabled != nil && *row.ShareEnabled != 0,
			ShareCode:       stringPtr(row.ShareCode),
			ShareTokenHash:  stringPtr(row.ShareTokenHash),
			CreatedAt:       row.CreatedAt,
			UpdatedAt:       row.UpdatedAt,
			DeletedAt:       stringPtr(row.DeletedAt),
		}
	}
	writeJSON(w, http.StatusOK, groups)
}

// GetGroup handles GET /api/v1/groups/{id}.
func (s *Server) GetGroup(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	row, err := s.Queries.GetGroup(context.Background(), id)
	if err != nil {
		writeError(w, http.StatusNotFound, "group not found")
		return
	}
	group := domain.Group{
		ID:              row.ID,
		Name:            row.Name,
		DefaultCurrency: row.DefaultCurrency,
		ShareEnabled:    row.ShareEnabled != nil && *row.ShareEnabled != 0,
		ShareCode:       stringPtr(row.ShareCode),
		ShareTokenHash:  stringPtr(row.ShareTokenHash),
		CreatedAt:       row.CreatedAt,
		UpdatedAt:       row.UpdatedAt,
		DeletedAt:       stringPtr(row.DeletedAt),
	}
	writeJSON(w, http.StatusOK, group)
}

// UpdateGroup handles PUT /api/v1/groups/{id}.
func (s *Server) UpdateGroup(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	var req domain.UpdateGroupRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	now := time.Now().UTC().Format(time.RFC3339)
	row, err := s.Queries.UpdateGroup(context.Background(), db.UpdateGroupParams{
		Name:            req.Name,
		DefaultCurrency: req.DefaultCurrency,
		UpdatedAt:       now,
		ID:              id,
	})
	if err != nil {
		writeError(w, http.StatusNotFound, "group not found")
		return
	}
	group := domain.Group{
		ID:              row.ID,
		Name:            row.Name,
		DefaultCurrency: row.DefaultCurrency,
		ShareEnabled:    row.ShareEnabled != nil && *row.ShareEnabled != 0,
		ShareCode:       stringPtr(row.ShareCode),
		ShareTokenHash:  stringPtr(row.ShareTokenHash),
		CreatedAt:       row.CreatedAt,
		UpdatedAt:       row.UpdatedAt,
		DeletedAt:       stringPtr(row.DeletedAt),
	}
	writeJSON(w, http.StatusOK, group)
}

// DeleteGroup handles DELETE /api/v1/groups/{id}.
func (s *Server) DeleteGroup(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	now := time.Now().UTC().Format(time.RFC3339)
	err := s.Queries.SoftDeleteGroup(context.Background(), db.SoftDeleteGroupParams{
		DeletedAt: &now,
		UpdatedAt: now,
		ID:        id,
	})
	if err != nil {
		writeError(w, http.StatusNotFound, "group not found")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
