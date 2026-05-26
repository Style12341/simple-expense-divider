package api

import (
	"database/sql"
	"encoding/json"
	"net/http"

	"github.com/go-chi/chi/v5"

	db "github.com/bmlp/simple-expense-divider/internal/db/generated"
)

// Server holds dependencies for HTTP handlers.
type Server struct {
	DB      *sql.DB
	Queries *db.Queries
}

// NewRouter creates a Chi router with all API routes mounted.
func NewRouter(database *sql.DB) http.Handler {
	srv := &Server{
		DB:      database,
		Queries: db.New(database),
	}

	r := chi.NewRouter()
	r.Use(Middleware)

	// Health
	r.Get("/health", srv.HealthCheck)

	// API v1
	r.Route("/api/v1", func(r chi.Router) {
		// Groups
		r.Post("/groups", srv.CreateGroup)
		r.Get("/groups", srv.ListGroups)
		r.Get("/groups/{id}", srv.GetGroup)
		r.Put("/groups/{id}", srv.UpdateGroup)
		r.Delete("/groups/{id}", srv.DeleteGroup)

		// People
		r.Post("/groups/{id}/people", srv.CreatePerson)
		r.Get("/groups/{id}/people", srv.ListPeople)
		r.Put("/groups/{id}/people/{pid}", srv.UpdatePerson)
		r.Delete("/groups/{id}/people/{pid}", srv.DeletePerson)

		// Person claiming
		r.Post("/groups/{id}/people/{pid}/claim", srv.ClaimPerson)

		// Expenses
		r.Post("/groups/{id}/expenses", srv.CreateExpense)
		r.Get("/groups/{id}/expenses", srv.ListExpenses)
		r.Get("/groups/{id}/expenses/{eid}", srv.GetExpense)
		r.Put("/groups/{id}/expenses/{eid}", srv.UpdateExpense)
		r.Delete("/groups/{id}/expenses/{eid}", srv.DeleteExpense)

		// Balances + Settlement
		r.Get("/groups/{id}/balances", srv.GetBalances)
		r.Get("/groups/{id}/settlement", srv.GetSettlement)

		// Sync
		r.Post("/groups/{id}/sync/push", srv.SyncPush)
		r.Get("/groups/{id}/sync/pull", srv.SyncPull)
	})

	return r
}

// HealthCheck returns {"status":"ok"}.
func (s *Server) HealthCheck(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

// writeJSON marshals v as JSON and writes it to the response.
func writeJSON(w http.ResponseWriter, status int, v interface{}) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(v); err != nil {
		http.Error(w, `{"error":"failed to encode response"}`, http.StatusInternalServerError)
	}
}

// writeError writes a JSON error response.
func writeError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]string{"error": message})
}
