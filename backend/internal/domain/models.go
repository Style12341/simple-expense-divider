// Package domain defines shared Go structs matching the frontend TypeScript types.
// Money fields use int64 (integer minor units). IDs are UUID v4 strings.
// Field names in snake_case for JSON serialization parity.
package domain

// Group represents an expense-splitting group.
type Group struct {
	ID              string  `json:"id"`
	Name            string  `json:"name"`
	DefaultCurrency string  `json:"default_currency"`
	ShareEnabled    bool    `json:"share_enabled"`
	ShareCode       *string `json:"share_code,omitempty"`
	ShareTokenHash  *string `json:"share_token_hash,omitempty"`
	CreatedAt       string  `json:"created_at"`
	UpdatedAt       string  `json:"updated_at"`
	DeletedAt       *string `json:"deleted_at,omitempty"`
}

// Person is a participant in a group.
type Person struct {
	ID               string  `json:"id"`
	GroupID          string  `json:"group_id"`
	Name             string  `json:"name"`
	Email            *string `json:"email,omitempty"`
	ClaimStatus      string  `json:"claim_status"`
	ClaimedByMemberID *string `json:"claimed_by_member_id,omitempty"`
	CreatedAt        string  `json:"created_at"`
	UpdatedAt        string  `json:"updated_at"`
	DeletedAt        *string `json:"deleted_at,omitempty"`
}

// GroupMember represents a device/session identity that joined a shared group.
type GroupMember struct {
	ID             string  `json:"id"`
	GroupID        string  `json:"group_id"`
	DisplayName    string  `json:"display_name"`
	LinkedPersonID *string `json:"linked_person_id,omitempty"`
	DeviceID       string  `json:"device_id"`
	CreatedAt      string  `json:"created_at"`
	LastSeenAt     string  `json:"last_seen_at"`
}

// SplitMode is either expense-level or itemized.
type SplitMode string

const (
	SplitModeExpenseLevel SplitMode = "expense_level"
	SplitModeItemized     SplitMode = "itemized"
)

// Expense represents a bill to split.
type Expense struct {
	ID          string    `json:"id"`
	GroupID     string    `json:"group_id"`
	Description string    `json:"description"`
	Amount      int64     `json:"amount"`
	Currency    string    `json:"currency"`
	Date        string    `json:"date"`
	SplitMode   SplitMode `json:"split_mode"`
	Notes       *string   `json:"notes,omitempty"`
	BaseVersion int64     `json:"base_version"`
	CreatedAt   string    `json:"created_at"`
	UpdatedAt   string    `json:"updated_at"`
	DeletedAt   *string   `json:"deleted_at,omitempty"`
}

// ExpensePayer records who paid how much.
type ExpensePayer struct {
	ExpenseID string `json:"expense_id"`
	PersonID  string `json:"person_id"`
	AmountPaid int64 `json:"amount_paid"`
}

// DebtorSource indicates how a debtor amount was derived.
type DebtorSource string

const (
	DebtorSourceDirect         DebtorSource = "direct"
	DebtorSourceDerivedFromItems DebtorSource = "derived_from_items"
)

// ExpenseDebtor records who owes how much.
type ExpenseDebtor struct {
	ExpenseID  string       `json:"expense_id"`
	PersonID   string       `json:"person_id"`
	AmountOwed int64        `json:"amount_owed"`
	Source     DebtorSource `json:"source"`
}

// ExpenseItem is a line item within an itemized expense.
type ExpenseItem struct {
	ID          string  `json:"id"`
	ExpenseID   string  `json:"expense_id"`
	Description string  `json:"description"`
	Amount      int64   `json:"amount"`
	Kind        string  `json:"kind"`
	Position    int64   `json:"position"`
	CreatedAt   string  `json:"created_at"`
	UpdatedAt   string  `json:"updated_at"`
	DeletedAt   *string `json:"deleted_at,omitempty"`
}

// ExpenseItemDebtor records who owes part of an item.
type ExpenseItemDebtor struct {
	ExpenseItemID string   `json:"expense_item_id"`
	PersonID      string   `json:"person_id"`
	AmountOwed    int64    `json:"amount_owed"`
	Weight        *float64 `json:"weight,omitempty"`
	Percentage    *float64 `json:"percentage,omitempty"`
}

// SettlementTransaction is a computed payment to settle balances.
type SettlementTransaction struct {
	ID           string `json:"id"`
	GroupID      string `json:"group_id"`
	FromPersonID string `json:"from_person_id"`
	ToPersonID   string `json:"to_person_id"`
	Amount       int64  `json:"amount"`
	Currency     string `json:"currency"`
	Status       string `json:"status"`
	CreatedAt    string `json:"created_at"`
	PaidAt       *string `json:"paid_at,omitempty"`
}

// ManualPayment records a real-world cash transfer between people.
type ManualPayment struct {
	ID           string  `json:"id"`
	GroupID      string  `json:"group_id"`
	FromPersonID string  `json:"from_person_id"`
	ToPersonID   string  `json:"to_person_id"`
	Amount       int64   `json:"amount"`
	Currency     string  `json:"currency"`
	Date         string  `json:"date"`
	Notes        *string `json:"notes,omitempty"`
	CreatedAt    string  `json:"created_at"`
	UpdatedAt    string  `json:"updated_at"`
	DeletedAt    *string `json:"deleted_at,omitempty"`
	SyncStatus   string  `json:"sync_status"`
}

// SyncOperation is a mutation queued for server sync.
type SyncOperation struct {
	ID               string  `json:"id"`
	GroupID          string  `json:"group_id"`
	EntityType       string  `json:"entity_type"`
	EntityID         string  `json:"entity_id"`
	Action           string  `json:"action"`
	Payload          string  `json:"payload"`
	ClientCreatedAt  string  `json:"client_created_at"`
	DeviceID         string  `json:"device_id"`
	MemberID         *string `json:"member_id,omitempty"`
	BaseVersion      *int64  `json:"base_version,omitempty"`
	ServerSequence   *int64  `json:"server_sequence,omitempty"`
	ServerReceivedAt *string `json:"server_received_at,omitempty"`
}

// SyncState provides a lightweight status of the operation log for a group.
type SyncState struct {
	LatestSequence int64 `json:"latest_sequence"`
	OperationCount int64 `json:"operation_count"`
}

// CreateGroupRequest is the request body for POST /groups.
type CreateGroupRequest struct {
	Name            string `json:"name"`
	DefaultCurrency string `json:"default_currency"`
}

// UpdateGroupRequest is the request body for PUT /groups/:id.
type UpdateGroupRequest struct {
	Name            string `json:"name"`
	DefaultCurrency string `json:"default_currency"`
}

// CreatePersonRequest is the request body for POST /groups/:id/people.
type CreatePersonRequest struct {
	Name  string  `json:"name"`
	Email *string `json:"email,omitempty"`
}

// UpdatePersonRequest is the request body for PUT /groups/:id/people/:pid.
type UpdatePersonRequest struct {
	Name  string  `json:"name"`
	Email *string `json:"email,omitempty"`
}

// ExpenseAggregate bundles an expense with its payers and debtors for full validation.
type ExpenseAggregate struct {
	Expense Expense          `json:"expense"`
	Payers  []ExpensePayer   `json:"payers"`
	Debtors []ExpenseDebtor  `json:"debtors"`
}

// CreateExpenseRequest is the request body for POST /groups/:id/expenses.
type CreateExpenseRequest struct {
	Description string          `json:"description"`
	Amount      int64           `json:"amount"`
	Currency    string          `json:"currency"`
	Date        string          `json:"date"`
	SplitMode   string          `json:"split_mode"`
	Notes       *string         `json:"notes,omitempty"`
	Payers      []ExpensePayer  `json:"payers"`
	Debtors     []ExpenseDebtor `json:"debtors"`
}

// UpdateExpenseRequest is the request body for PUT /groups/:id/expenses/:eid.
type UpdateExpenseRequest struct {
	Description string          `json:"description"`
	Amount      int64           `json:"amount"`
	Currency    string          `json:"currency"`
	Date        string          `json:"date"`
	SplitMode   string          `json:"split_mode"`
	Notes       *string         `json:"notes,omitempty"`
	Payers      []ExpensePayer  `json:"payers"`
	Debtors     []ExpenseDebtor `json:"debtors"`
	BaseVersion int64           `json:"base_version"`
}

// SyncPushRequest is the body for POST /sync/push.
type SyncPushRequest struct {
	Operations []SyncOperation `json:"operations"`
}

// ShareLink is a share invitation for a group.
type ShareLink struct {
	ID        string  `json:"id"`
	GroupID   string  `json:"group_id"`
	TokenHash string  `json:"token_hash"`
	Code      *string `json:"code,omitempty"`
	CreatedAt string  `json:"created_at"`
	ExpiresAt *string `json:"expires_at,omitempty"`
}

// ShareLinkJoinInfo bundles share link data with group metadata for the join page.
type ShareLinkJoinInfo struct {
	GroupID       string   `json:"group_id"`
	GroupName     string   `json:"group_name"`
	GroupCurrency string   `json:"group_currency"`
	People        []Person `json:"people"`
}

// EnableShareResponse is the response from enabling sharing.
type EnableShareResponse struct {
	ShareURL string `json:"share_url"`
	Code     string `json:"code"`
}

// JoinRequest is the body for POST /join/:token.
type JoinRequest struct {
	DisplayName    string  `json:"display_name"`
	DeviceID       string  `json:"device_id"`
	ClaimPersonID  *string `json:"claim_person_id,omitempty"`
}

// CreateShareRequest has no body — sharing is toggled by request existence.
type CreateShareRequest struct{}

// CreateExpenseItemRequest is the body for creating an expense item.
type CreateExpenseItemRequest struct {
	Description string                 `json:"description"`
	Amount      int64                  `json:"amount"`
	Kind        string                 `json:"kind"`
	Position    int64                  `json:"position"`
	Debtors     []ExpenseItemDebtor    `json:"debtors,omitempty"`
}

// UpdateExpenseItemRequest is the body for updating an expense item.
type UpdateExpenseItemRequest struct {
	Description string              `json:"description"`
	Amount      int64               `json:"amount"`
	Kind        string              `json:"kind"`
	Position    int64               `json:"position"`
	Debtors     []ExpenseItemDebtor `json:"debtors,omitempty"`
}

// ErrorResponse is the standard error envelope.
type ErrorResponse struct {
	Error string `json:"error"`
}
