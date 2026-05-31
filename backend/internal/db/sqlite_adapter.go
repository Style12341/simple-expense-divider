package db

import (
	"context"
	"database/sql"
	"fmt"
	"strings"

	"github.com/google/uuid"

	"github.com/bmlp/simple-expense-divider/internal/domain"
	generated "github.com/bmlp/simple-expense-divider/internal/db/generated"
)

type SQLiteAdapter struct {
	db *sql.DB
	q  *generated.Queries
}

func NewAdapter(database *sql.DB) *SQLiteAdapter {
	return &SQLiteAdapter{
		db: database,
		q:  generated.New(database),
	}
}

func (a *SQLiteAdapter) BeginTx(ctx context.Context) (domain.Tx, error) {
	tx, err := a.db.Begin()
	if err != nil {
		return nil, err
	}
	return &sqliteTx{
		tx: tx,
		q:  a.q.WithTx(tx),
		adapter: a,
	}, nil
}

type sqliteTx struct {
	tx      *sql.Tx
	q       *generated.Queries
	adapter *SQLiteAdapter
}

func (t *sqliteTx) Commit() error   { return t.tx.Commit() }
func (t *sqliteTx) Rollback() error { return t.tx.Rollback() }

func (a *SQLiteAdapter) HealthCheck(ctx context.Context) error {
	_, err := a.q.HealthCheck(ctx)
	return err
}

// --- Groups ---

func (a *SQLiteAdapter) CreateGroup(ctx context.Context, id, name, currency, createdAt, updatedAt string) (domain.Group, error) {
	row, err := a.q.CreateGroup(ctx, generated.CreateGroupParams{
		ID:              id,
		Name:            name,
		DefaultCurrency: currency,
		CreatedAt:       createdAt,
		UpdatedAt:       updatedAt,
	})
	if err != nil {
		return domain.Group{}, err
	}
	return mapDBGroup(row), nil
}

func (a *SQLiteAdapter) GetGroup(ctx context.Context, id string) (domain.Group, error) {
	row, err := a.q.GetGroup(ctx, id)
	if err != nil {
		return domain.Group{}, err
	}
	return mapDBGroup(row), nil
}

func (a *SQLiteAdapter) ListGroups(ctx context.Context) ([]domain.Group, error) {
	rows, err := a.q.ListGroups(ctx)
	if err != nil {
		return nil, err
	}
	groups := make([]domain.Group, len(rows))
	for i, row := range rows {
		groups[i] = mapDBGroup(row)
	}
	return groups, nil
}

func (a *SQLiteAdapter) UpdateGroup(ctx context.Context, id, name, currency, updatedAt string) (domain.Group, error) {
	row, err := a.q.UpdateGroup(ctx, generated.UpdateGroupParams{
		Name:            name,
		DefaultCurrency: currency,
		UpdatedAt:       updatedAt,
		ID:              id,
	})
	if err != nil {
		return domain.Group{}, err
	}
	return mapDBGroup(row), nil
}

func (a *SQLiteAdapter) SoftDeleteGroup(ctx context.Context, id string, deletedAt, updatedAt string) error {
	return a.q.SoftDeleteGroup(ctx, generated.SoftDeleteGroupParams{
		DeletedAt: &deletedAt,
		UpdatedAt: updatedAt,
		ID:        id,
	})
}

// --- People ---

func (a *SQLiteAdapter) CreatePerson(ctx context.Context, id, groupID, name string, email *string, createdAt, updatedAt string) (domain.Person, error) {
	row, err := a.q.CreatePerson(ctx, generated.CreatePersonParams{
		ID:        id,
		GroupID:   groupID,
		Name:      name,
		Email:     email,
		CreatedAt: createdAt,
		UpdatedAt: updatedAt,
	})
	if err != nil {
		return domain.Person{}, err
	}
	return mapDBPerson(row), nil
}

func (a *SQLiteAdapter) GetPerson(ctx context.Context, id string) (domain.Person, error) {
	row, err := a.q.GetPerson(ctx, id)
	if err != nil {
		return domain.Person{}, err
	}
	return mapDBPerson(row), nil
}

func (a *SQLiteAdapter) ListPeople(ctx context.Context, groupID string) ([]domain.Person, error) {
	rows, err := a.q.ListPeople(ctx, groupID)
	if err != nil {
		return nil, err
	}
	people := make([]domain.Person, len(rows))
	for i, row := range rows {
		people[i] = mapDBPerson(row)
	}
	return people, nil
}

func (a *SQLiteAdapter) UpdatePerson(ctx context.Context, id, name string, email *string, updatedAt string) (domain.Person, error) {
	row, err := a.q.UpdatePerson(ctx, generated.UpdatePersonParams{
		Name:      name,
		Email:     email,
		UpdatedAt: updatedAt,
		ID:        id,
	})
	if err != nil {
		return domain.Person{}, err
	}
	return mapDBPerson(row), nil
}

func (a *SQLiteAdapter) SoftDeletePerson(ctx context.Context, id string, deletedAt, updatedAt string) error {
	return a.q.SoftDeletePerson(ctx, generated.SoftDeletePersonParams{
		DeletedAt: &deletedAt,
		UpdatedAt: updatedAt,
		ID:        id,
	})
}

func (a *SQLiteAdapter) ClaimPerson(ctx context.Context, id string, claimedByMemberID *string, updatedAt string) (domain.Person, error) {
	row, err := a.q.ClaimPerson(ctx, generated.ClaimPersonParams{
		ClaimedByMemberID: claimedByMemberID,
		UpdatedAt:         updatedAt,
		ID:                id,
	})
	if err != nil {
		return domain.Person{}, err
	}
	return mapDBPerson(row), nil
}

// --- Expenses ---

func (a *SQLiteAdapter) GetExpense(ctx context.Context, id string) (domain.Expense, error) {
	row, err := a.q.GetExpense(ctx, id)
	if err != nil {
		return domain.Expense{}, err
	}
	return mapDBExpense(row), nil
}

func (a *SQLiteAdapter) ListExpensesByGroup(ctx context.Context, groupID string) ([]domain.Expense, error) {
	rows, err := a.q.ListExpensesByGroup(ctx, groupID)
	if err != nil {
		return nil, err
	}
	expenses := make([]domain.Expense, len(rows))
	for i, row := range rows {
		expenses[i] = mapDBExpense(row)
	}
	return expenses, nil
}

func (a *SQLiteAdapter) SoftDeleteExpense(ctx context.Context, id string, deletedAt, updatedAt string) error {
	return a.q.SoftDeleteExpense(ctx, generated.SoftDeleteExpenseParams{
		DeletedAt: &deletedAt,
		UpdatedAt: updatedAt,
		ID:        id,
	})
}

func (a *SQLiteAdapter) GetExpenseVersion(ctx context.Context, id string) (*int64, error) {
	return a.q.GetExpenseVersion(ctx, id)
}

// --- Payers/Debtors (read) ---

func (a *SQLiteAdapter) ListExpensePayers(ctx context.Context, expenseID string) ([]domain.ExpensePayer, error) {
	rows, err := a.q.ListExpensePayers(ctx, expenseID)
	if err != nil {
		return nil, err
	}
	payers := make([]domain.ExpensePayer, len(rows))
	for i, row := range rows {
		payers[i] = domain.ExpensePayer{
			ExpenseID:  row.ExpenseID,
			PersonID:   row.PersonID,
			AmountPaid: row.AmountPaid,
		}
	}
	return payers, nil
}

func (a *SQLiteAdapter) ListExpenseDebtors(ctx context.Context, expenseID string) ([]domain.ExpenseDebtor, error) {
	rows, err := a.q.ListExpenseDebtors(ctx, expenseID)
	if err != nil {
		return nil, err
	}
	debtors := make([]domain.ExpenseDebtor, len(rows))
	for i, row := range rows {
		debtors[i] = domain.ExpenseDebtor{
			ExpenseID:  row.ExpenseID,
			PersonID:   row.PersonID,
			AmountOwed: row.AmountOwed,
			Source:     domain.DebtorSource(row.Source),
		}
	}
	return debtors, nil
}

func (a *SQLiteAdapter) ListPayersByExpenseIDs(ctx context.Context, expenseIDs []string) ([]domain.ExpensePayer, error) {
	if len(expenseIDs) == 0 {
		return nil, nil
	}
	placeholders := strings.Repeat("?,", len(expenseIDs))
	placeholders = placeholders[:len(placeholders)-1]
	query := fmt.Sprintf("SELECT expense_id, person_id, amount_paid FROM expense_payers WHERE expense_id IN (%s)", placeholders)
	args := make([]interface{}, len(expenseIDs))
	for i, id := range expenseIDs {
		args[i] = id
	}
	rows, err := a.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var payers []domain.ExpensePayer
	for rows.Next() {
		var p domain.ExpensePayer
		if err := rows.Scan(&p.ExpenseID, &p.PersonID, &p.AmountPaid); err != nil {
			return nil, err
		}
		payers = append(payers, p)
	}
	return payers, rows.Err()
}

func (a *SQLiteAdapter) ListDebtorsByExpenseIDs(ctx context.Context, expenseIDs []string) ([]domain.ExpenseDebtor, error) {
	if len(expenseIDs) == 0 {
		return nil, nil
	}
	placeholders := strings.Repeat("?,", len(expenseIDs))
	placeholders = placeholders[:len(placeholders)-1]
	query := fmt.Sprintf("SELECT expense_id, person_id, amount_owed, source FROM expense_debtors WHERE expense_id IN (%s)", placeholders)
	args := make([]interface{}, len(expenseIDs))
	for i, id := range expenseIDs {
		args[i] = id
	}
	rows, err := a.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var debtors []domain.ExpenseDebtor
	for rows.Next() {
		var d domain.ExpenseDebtor
		var source string
		if err := rows.Scan(&d.ExpenseID, &d.PersonID, &d.AmountOwed, &source); err != nil {
			return nil, err
		}
		d.Source = domain.DebtorSource(source)
		debtors = append(debtors, d)
	}
	return debtors, rows.Err()
}

// --- Manual Payments ---

func (a *SQLiteAdapter) ListManualPayments(ctx context.Context, groupID string) ([]domain.ManualPayment, error) {
	rows, err := a.q.ListManualPayments(ctx, groupID)
	if err != nil {
		return nil, err
	}
	payments := make([]domain.ManualPayment, len(rows))
	for i, row := range rows {
		payments[i] = mapDBManualPayment(row)
	}
	return payments, nil
}

// --- Sync ---

func (a *SQLiteAdapter) PullOperations(ctx context.Context, groupID string, after int64) ([]domain.SyncOperation, error) {
	rows, err := a.q.PullOperations(ctx, generated.PullOperationsParams{
		GroupID:        groupID,
		ServerSequence: &after,
	})
	if err != nil {
		return nil, err
	}
	ops := make([]domain.SyncOperation, len(rows))
	for i, row := range rows {
		ops[i] = mapDBSyncOp(row)
	}
	return ops, nil
}

func (a *SQLiteAdapter) GetSyncState(ctx context.Context, groupID string) (*domain.SyncState, error) {
	var state domain.SyncState
	err := a.db.QueryRowContext(ctx,
		"SELECT COALESCE(MAX(server_sequence), 0), COUNT(*) FROM sync_operations WHERE group_id = ?",
		groupID,
	).Scan(&state.LatestSequence, &state.OperationCount)
	if err != nil {
		return nil, err
	}
	return &state, nil
}

// --- Tx methods ---

func (t *sqliteTx) CreateExpense(ctx context.Context, id, groupID, description, currency, date, splitMode string, amount int64, notes *string, createdAt, updatedAt string) (domain.Expense, error) {
	row, err := t.q.CreateExpense(ctx, generated.CreateExpenseParams{
		ID:          id,
		GroupID:     groupID,
		Description: description,
		Amount:      amount,
		Currency:    currency,
		Date:        date,
		SplitMode:   splitMode,
		Notes:       notes,
		CreatedAt:   createdAt,
		UpdatedAt:   updatedAt,
	})
	if err != nil {
		return domain.Expense{}, err
	}
	return mapDBExpense(row), nil
}

func (t *sqliteTx) CreateExpensePayer(ctx context.Context, expenseID, personID string, amountPaid int64) error {
	return t.q.CreateExpensePayer(ctx, generated.CreateExpensePayerParams{
		ExpenseID:  expenseID,
		PersonID:   personID,
		AmountPaid: amountPaid,
	})
}

func (t *sqliteTx) CreateExpenseDebtor(ctx context.Context, expenseID, personID string, amountOwed int64, source string) error {
	return t.q.CreateExpenseDebtor(ctx, generated.CreateExpenseDebtorParams{
		ExpenseID:  expenseID,
		PersonID:   personID,
		AmountOwed: amountOwed,
		Source:     source,
	})
}

func (t *sqliteTx) UpdateExpense(ctx context.Context, id, description, date, splitMode string, amount int64, notes *string, baseVersion int64, updatedAt string) (domain.Expense, error) {
	bv := baseVersion
	row, err := t.q.UpdateExpense(ctx, generated.UpdateExpenseParams{
		ID:          id,
		Description: description,
		Amount:      amount,
		Date:        date,
		SplitMode:   splitMode,
		Notes:       notes,
		BaseVersion: &bv,
		UpdatedAt:   updatedAt,
	})
	if err != nil {
		return domain.Expense{}, err
	}
	return mapDBExpense(row), nil
}

func (t *sqliteTx) DeleteExpensePayers(ctx context.Context, expenseID string) error {
	return t.q.DeleteExpensePayers(ctx, expenseID)
}

func (t *sqliteTx) DeleteExpenseDebtors(ctx context.Context, expenseID string) error {
	return t.q.DeleteExpenseDebtors(ctx, expenseID)
}

func (t *sqliteTx) PushOperation(ctx context.Context, id, groupID, entityType, entityID, action, payload, clientCreatedAt, deviceID string, memberID *string, baseVersion, serverSequence *int64, serverReceivedAt *string) (domain.SyncOperation, error) {
	row, err := t.q.PushOperation(ctx, generated.PushOperationParams{
		ID:               id,
		GroupID:          groupID,
		EntityType:       entityType,
		EntityID:         entityID,
		Action:           action,
		Payload:          payload,
		ClientCreatedAt:  clientCreatedAt,
		DeviceID:         deviceID,
		MemberID:         memberID,
		BaseVersion:      baseVersion,
		ServerSequence:   serverSequence,
		ServerReceivedAt: serverReceivedAt,
	})
	if err != nil {
		return domain.SyncOperation{}, err
	}
	return mapDBSyncOp(row), nil
}

func (t *sqliteTx) GetMaxSequence(ctx context.Context, groupID string) (int64, error) {
	val, err := t.q.GetMaxSequence(ctx, groupID)
	if err != nil {
		return 0, err
	}
	switch v := val.(type) {
	case int64:
		return v, nil
	case float64:
		return int64(v), nil
	default:
		return 0, nil
	}
}

func (t *sqliteTx) GetExpenseVersionTx(ctx context.Context, id string) (*int64, error) {
	return t.q.GetExpenseVersion(ctx, id)
}

// --- Mapping helpers ---

func mapDBGroup(row generated.Group) domain.Group {
	return domain.Group{
		ID:              row.ID,
		Name:            row.Name,
		DefaultCurrency: row.DefaultCurrency,
		ShareEnabled:    row.ShareEnabled != nil && *row.ShareEnabled != 0,
		ShareCode:       row.ShareCode,
		ShareTokenHash:  row.ShareTokenHash,
		CreatedAt:       row.CreatedAt,
		UpdatedAt:       row.UpdatedAt,
		DeletedAt:       row.DeletedAt,
	}
}

func mapDBPerson(row generated.Person) domain.Person {
	return domain.Person{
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

func mapDBExpense(row generated.Expense) domain.Expense {
	return domain.Expense{
		ID:          row.ID,
		GroupID:     row.GroupID,
		Description: row.Description,
		Amount:      row.Amount,
		Currency:    row.Currency,
		Date:        row.Date,
		SplitMode:   domain.SplitMode(row.SplitMode),
		Notes:       row.Notes,
		BaseVersion: derefInt64(row.BaseVersion),
		CreatedAt:   row.CreatedAt,
		UpdatedAt:   row.UpdatedAt,
		DeletedAt:   row.DeletedAt,
	}
}

func mapDBManualPayment(row generated.ManualPayment) domain.ManualPayment {
	return domain.ManualPayment{
		ID:           row.ID,
		GroupID:      row.GroupID,
		FromPersonID: row.FromPersonID,
		ToPersonID:   row.ToPersonID,
		Amount:       row.Amount,
		Currency:     row.Currency,
		Date:         row.Date,
		Notes:        row.Notes,
		CreatedAt:    row.CreatedAt,
		UpdatedAt:    row.UpdatedAt,
		DeletedAt:    row.DeletedAt,
	}
}

func mapDBSyncOp(row generated.SyncOperation) domain.SyncOperation {
	return domain.SyncOperation{
		ID:               row.ID,
		GroupID:          row.GroupID,
		EntityType:       row.EntityType,
		EntityID:         row.EntityID,
		Action:           row.Action,
		Payload:          row.Payload,
		ClientCreatedAt:  row.ClientCreatedAt,
		DeviceID:         row.DeviceID,
		MemberID:         row.MemberID,
		BaseVersion:      row.BaseVersion,
		ServerSequence:   row.ServerSequence,
		ServerReceivedAt: row.ServerReceivedAt,
	}
}

// --- Sharing ---

func (a *SQLiteAdapter) EnableShare(ctx context.Context, groupID string, shareCode, shareTokenHash *string, updatedAt string) (domain.Group, error) {
	var sc, sth interface{}
	if shareCode != nil {
		sc = *shareCode
	}
	if shareTokenHash != nil {
		sth = *shareTokenHash
	}
	_, err := a.db.ExecContext(ctx, `UPDATE groups SET share_enabled = 1, share_code = ?, share_token_hash = ?, updated_at = ? WHERE id = ?`, sc, sth, updatedAt, groupID)
	if err != nil {
		return domain.Group{}, err
	}
	return a.GetGroup(ctx, groupID)
}

func (a *SQLiteAdapter) DisableShare(ctx context.Context, groupID string, updatedAt string) (domain.Group, error) {
	_, err := a.db.ExecContext(ctx, `DELETE FROM share_links WHERE group_id = ?`, groupID)
	if err != nil {
		return domain.Group{}, err
	}
	_, err = a.db.ExecContext(ctx, `UPDATE groups SET share_enabled = 0, share_code = NULL, share_token_hash = NULL, updated_at = ? WHERE id = ?`, updatedAt, groupID)
	if err != nil {
		return domain.Group{}, err
	}
	return a.GetGroup(ctx, groupID)
}

func (a *SQLiteAdapter) CreateShareLink(ctx context.Context, groupID, tokenHash string, code *string, createdAt string) (domain.ShareLink, error) {
	row, err := a.q.CreateShareLink(ctx, generated.CreateShareLinkParams{
		ID:        uuid.New().String(),
		GroupID:   groupID,
		TokenHash: tokenHash,
		Code:      code,
		CreatedAt: createdAt,
	})
	if err != nil {
		return domain.ShareLink{}, err
	}
	return domain.ShareLink{
		ID:        row.ID,
		GroupID:   row.GroupID,
		TokenHash: row.TokenHash,
		Code:      row.Code,
		CreatedAt: row.CreatedAt,
		ExpiresAt: row.ExpiresAt,
	}, nil
}

func (a *SQLiteAdapter) GetShareLinkByTokenHash(ctx context.Context, tokenHash string) (*domain.ShareLinkJoinInfo, error) {
	row, err := a.q.GetShareLinkByTokenHash(ctx, tokenHash)
	if err != nil {
		return nil, err
	}
	people, err := a.ListPeople(ctx, row.GroupID)
	if err != nil {
		return nil, err
	}
	// Filter to unclaimed only
	var unclaimed []domain.Person
	for _, p := range people {
		if p.ClaimStatus == "unclaimed" || p.ClaimStatus == "" {
			unclaimed = append(unclaimed, p)
		}
	}
	return &domain.ShareLinkJoinInfo{
		GroupID:       row.GroupID,
		GroupName:     row.GroupName,
		GroupCurrency: row.GroupCurrency,
		People:        unclaimed,
	}, nil
}

func (a *SQLiteAdapter) DeleteShareLinks(ctx context.Context, groupID string) error {
	return a.q.DisableShareLinks(ctx, groupID)
}

func (a *SQLiteAdapter) CreateGroupMember(ctx context.Context, id, groupID, displayName string, linkedPersonID *string, deviceID, createdAt, lastSeenAt string) (domain.GroupMember, error) {
	_, err := a.db.ExecContext(ctx,
		`INSERT INTO group_members (id, group_id, display_name, linked_person_id, device_id, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
		id, groupID, displayName, linkedPersonID, deviceID, createdAt, lastSeenAt)
	if err != nil {
		return domain.GroupMember{}, err
	}
	return domain.GroupMember{
		ID:             id,
		GroupID:        groupID,
		DisplayName:    displayName,
		LinkedPersonID: linkedPersonID,
		DeviceID:       deviceID,
		CreatedAt:      createdAt,
		LastSeenAt:     lastSeenAt,
	}, nil
}

func (a *SQLiteAdapter) UnclaimPerson(ctx context.Context, id string, updatedAt string) (domain.Person, error) {
	_, err := a.db.ExecContext(ctx, `UPDATE people SET claim_status = 'unclaimed', claimed_by_member_id = NULL, updated_at = ? WHERE id = ?`, updatedAt, id)
	if err != nil {
		return domain.Person{}, err
	}
	return a.GetPerson(ctx, id)
}

// --- Items ---

func (a *SQLiteAdapter) CreateExpenseItem(ctx context.Context, id, expenseID, description string, amount int64, kind string, position int64, createdAt, updatedAt string) (domain.ExpenseItem, error) {
	row, err := a.q.CreateExpenseItem(ctx, generated.CreateExpenseItemParams{
		ID:          id,
		ExpenseID:   expenseID,
		Description: description,
		Amount:      amount,
		Kind:        kind,
		Position:    position,
		CreatedAt:   createdAt,
		UpdatedAt:   updatedAt,
	})
	if err != nil {
		return domain.ExpenseItem{}, err
	}
	return domain.ExpenseItem{
		ID:          row.ID,
		ExpenseID:   row.ExpenseID,
		Description: row.Description,
		Amount:      row.Amount,
		Kind:        row.Kind,
		Position:    row.Position,
		CreatedAt:   row.CreatedAt,
		UpdatedAt:   row.UpdatedAt,
		DeletedAt:   row.DeletedAt,
	}, nil
}

func (a *SQLiteAdapter) ListExpenseItems(ctx context.Context, expenseID string) ([]domain.ExpenseItem, error) {
	rows, err := a.q.ListExpenseItems(ctx, expenseID)
	if err != nil {
		return nil, err
	}
	items := make([]domain.ExpenseItem, len(rows))
	for i, row := range rows {
		items[i] = domain.ExpenseItem{
			ID:          row.ID,
			ExpenseID:   row.ExpenseID,
			Description: row.Description,
			Amount:      row.Amount,
			Kind:        row.Kind,
			Position:    row.Position,
			CreatedAt:   row.CreatedAt,
			UpdatedAt:   row.UpdatedAt,
			DeletedAt:   row.DeletedAt,
		}
	}
	return items, nil
}

func (a *SQLiteAdapter) SoftDeleteExpenseItem(ctx context.Context, id string, deletedAt, updatedAt string) error {
	return a.q.SoftDeleteExpenseItem(ctx, generated.SoftDeleteExpenseItemParams{
		DeletedAt: &deletedAt,
		UpdatedAt: updatedAt,
		ID:        id,
	})
}

func (a *SQLiteAdapter) DeleteExpenseItemsByExpenseID(ctx context.Context, expenseID string) error {
	return a.q.DeleteExpenseItems(ctx, expenseID)
}

// Item debtor direct methods (not in Repository interface — used internally by handlers)

func (a *SQLiteAdapter) CreateItemDebtorDirect(ctx context.Context, itemID, personID string, amountOwed int64, weight, percentage *float64) error {
	return a.q.CreateItemDebtor(ctx, generated.CreateItemDebtorParams{
		ExpenseItemID: itemID,
		PersonID:      personID,
		AmountOwed:    amountOwed,
		Weight:        weight,
		Percentage:    percentage,
	})
}

func (a *SQLiteAdapter) ListItemDebtorsDirect(ctx context.Context, itemID string) ([]domain.ExpenseItemDebtor, error) {
	rows, err := a.q.ListItemDebtors(ctx, itemID)
	if err != nil {
		return nil, err
	}
	debtors := make([]domain.ExpenseItemDebtor, len(rows))
	for i, row := range rows {
		debtors[i] = domain.ExpenseItemDebtor{
			ExpenseItemID: row.ExpenseItemID,
			PersonID:      row.PersonID,
			AmountOwed:    row.AmountOwed,
			Weight:        row.Weight,
			Percentage:    row.Percentage,
		}
	}
	return debtors, nil
}

func (a *SQLiteAdapter) DeleteItemDebtorsDirect(ctx context.Context, itemID string) error {
	return a.q.DeleteItemDebtors(ctx, itemID)
}

func (a *SQLiteAdapter) ListAllItemDebtorsForExpenseDirect(ctx context.Context, expenseID string) ([]domain.ExpenseItemDebtor, error) {
	rows, err := a.q.ListAllItemDebtorsForExpense(ctx, expenseID)
	if err != nil {
		return nil, err
	}
	debtors := make([]domain.ExpenseItemDebtor, len(rows))
	for i, row := range rows {
		debtors[i] = domain.ExpenseItemDebtor{
			ExpenseItemID: row.ExpenseItemID,
			PersonID:      row.PersonID,
			AmountOwed:    row.AmountOwed,
			Weight:        row.Weight,
			Percentage:    row.Percentage,
		}
	}
	return debtors, nil
}

func derefString(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

func derefInt64(v *int64) int64 {
	if v == nil {
		return 0
	}
	return *v
}
