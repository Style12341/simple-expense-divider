package main

import (
	"log"
	"net/http"
	"os"

	"github.com/bmlp/simple-expense-divider/internal/api"
	"github.com/bmlp/simple-expense-divider/internal/db"
)

func main() {
	dsn := os.Getenv("SQLITE_PATH")
	if dsn == "" {
		dsn = "./expense-divider.db"
	}

	database, err := db.Open(dsn)
	if err != nil {
		log.Fatalf("failed to open database: %v", err)
	}
	defer database.Close()

	if err := db.RunMigrations(database); err != nil {
		log.Fatalf("failed to run migrations: %v", err)
	}

	router := api.NewRouter(database)

	listenAddr := os.Getenv("API_LISTEN")
	if listenAddr == "" {
		listenAddr = ":8080"
	}

	log.Printf("server listening on %s", listenAddr)
	if err := http.ListenAndServe(listenAddr, router); err != nil {
		log.Fatalf("server error: %v", err)
	}
}
