package api

import (
	"database/sql"
	"encoding/json"
	"net/http"

	"github.com/go-chi/chi/v5"

	"github.com/bmlp/simple-expense-divider/internal/db"
	"github.com/bmlp/simple-expense-divider/internal/domain"
)

type Server struct {
	Repo domain.Repository
}

func NewRouter(database *sql.DB) http.Handler {
	return NewRouterWithRepo(db.NewAdapter(database))
}

func NewRouterWithRepo(repo domain.Repository) http.Handler {
	srv := &Server{
		Repo: repo,
	}

	r := chi.NewRouter()
	r.Use(Middleware)

	r.Get("/health", srv.HealthCheck)

	r.Route("/api/v1", func(r chi.Router) {
		r.Post("/groups", srv.CreateGroup)
		r.Get("/groups", srv.ListGroups)
		r.Get("/groups/{id}", srv.GetGroup)
		r.Put("/groups/{id}", srv.UpdateGroup)
		r.Delete("/groups/{id}", srv.DeleteGroup)

		r.Post("/groups/{id}/people", srv.CreatePerson)
		r.Get("/groups/{id}/people", srv.ListPeople)
		r.Put("/groups/{id}/people/{pid}", srv.UpdatePerson)
		r.Delete("/groups/{id}/people/{pid}", srv.DeletePerson)

		r.Post("/groups/{id}/people/{pid}/claim", srv.ClaimPerson)
		r.Post("/groups/{id}/people/{pid}/unclaim", srv.UnclaimPerson)

		r.Post("/groups/{id}/share", srv.EnableShare)
		r.Delete("/groups/{id}/share", srv.DisableShare)

		r.Get("/join/{token}", srv.JoinInfo)
		r.Post("/join/{token}", srv.JoinGroup)

		r.Post("/groups/{id}/expenses", srv.CreateExpense)
		r.Get("/groups/{id}/expenses", srv.ListExpenses)
		r.Get("/groups/{id}/expenses/{eid}", srv.GetExpense)
		r.Put("/groups/{id}/expenses/{eid}", srv.UpdateExpense)
		r.Delete("/groups/{id}/expenses/{eid}", srv.DeleteExpense)

		r.Post("/groups/{id}/expenses/{eid}/items", srv.CreateItem)
		r.Get("/groups/{id}/expenses/{eid}/items", srv.ListItems)
		r.Delete("/groups/{id}/expenses/{eid}/items/{iid}", srv.DeleteItem)

		r.Get("/groups/{id}/balances", srv.GetBalances)
		r.Get("/groups/{id}/settlement", srv.GetSettlement)

		r.Post("/groups/{id}/sync/push", srv.SyncPush)
		r.Get("/groups/{id}/sync/pull", srv.SyncPull)
		r.Get("/groups/{id}/sync/state", srv.SyncState)
	})

	return r
}

func (s *Server) HealthCheck(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

func writeJSON(w http.ResponseWriter, status int, v interface{}) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(v); err != nil {
		http.Error(w, `{"error":"failed to encode response"}`, http.StatusInternalServerError)
	}
}

func writeError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]string{"error": message})
}
