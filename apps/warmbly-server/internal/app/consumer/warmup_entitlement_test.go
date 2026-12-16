package jobs

import (
	"context"
	"encoding/json"
	"errors"
	"testing"

	"github.com/google/uuid"
	"github.com/warmbly/warmbly/internal/models"
	"github.com/warmbly/warmbly/internal/repository"
)

// entitlementStub answers the SmartVideo paid-access gate.
type entitlementStub struct {
	allowed bool
	err     error
	asked   int
}

func (g *entitlementStub) MailboxAllowed(context.Context, uuid.UUID) (bool, error) {
	g.asked++
	return g.allowed, g.err
}

func engagedRecipient() *models.Email {
	mode := models.TestParticipationDiagnostic
	worker := uuid.New()
	return &models.Email{ID: uuid.New(), WorkerID: &worker, TestMode: &mode, TestReceiveEnabled: true, Status: "active"}
}

func arrivedWarmup(recipient *models.Email) *models.JobEventNewEmail {
	return &models.JobEventNewEmail{UserID: uuid.New(), Message: &models.EmailMessageStoreData{
		ID: uuid.New(), EmailID: recipient.ID, MessageID: "<warm@test.local>", FolderPath: "Junk",
	}}
}

// The immediate leg (filing, spam rescue) and an undelayed read/important/star
// are published straight from arrival, so they need the gate as much as the
// poller's delayed leg does.
func TestWarmupActionsOnArrivalAreHeldWithoutPaidAccess(t *testing.T) {
	for name, gate := range map[string]*entitlementStub{
		"refused":         {allowed: false},
		"unreadable gate": {allowed: true, err: errors.New("db down")},
	} {
		t.Run(name, func(t *testing.T) {
			recipient := engagedRecipient()
			pub := &backfillPublisher{}
			s := &JobsService{Publisher: pub, Entitlement: gate}

			rescued := s.performWarmupActions(context.Background(), arrivedWarmup(recipient), recipient, false, true)
			if len(pub.actions) != 0 || rescued {
				t.Fatalf("published %d warmup actions (rescued=%v) for a workspace without access", len(pub.actions), rescued)
			}
			if gate.asked == 0 {
				t.Fatal("gate was never consulted")
			}
		})
	}
}

func TestWarmupActionsOnArrivalStillRunWithPaidAccess(t *testing.T) {
	recipient := engagedRecipient()
	pub := &backfillPublisher{}
	s := &JobsService{Publisher: pub, Entitlement: &entitlementStub{allowed: true}}

	s.performWarmupActions(context.Background(), arrivedWarmup(recipient), recipient, false, true)
	if len(pub.actions) == 0 {
		t.Fatal("an entitled workspace's warmup actions were held")
	}
}

func TestDelayedWarmupEngagementIsHeldWithoutPaidAccess(t *testing.T) {
	account := engagedRecipient()
	payload, err := json.Marshal(models.WarmupEmailAction{EmailID: account.ID, Actions: []string{models.WarmupActionMarkRead}, DelaySeconds: 60})
	if err != nil {
		t.Fatal(err)
	}
	pending := &pendingEngagementStub{due: []repository.PendingEngagement{{ID: uuid.New(), EmailAccountID: account.ID, Payload: payload}}}
	pub := &backfillPublisher{}
	s := JobsService{WarmupEngagementRepo: pending, Publisher: pub, EmailRepository: backfillEmailRepo{account: account},
		Entitlement: &entitlementStub{allowed: false}}
	if err := s.drainDueEngagements(t.Context()); err != nil {
		t.Fatal(err)
	}
	if len(pub.actions) != 0 {
		t.Fatal("delayed engagement published for a workspace without access", pub.actions)
	}
}

func TestWarmupFilingRetryIsHeldWithoutPaidAccess(t *testing.T) {
	account := engagedRecipient()
	recovery := &recoveryStub{queued: []models.WarmupEmailAction{{EmailID: account.ID, FilingID: uuid.New().String(), Actions: []string{models.WarmupActionFile}}}}
	pub := &backfillPublisher{}
	s := &JobsService{WarmupRecoveryRepo: recovery, Publisher: pub, EmailRepository: backfillEmailRepo{account: account},
		Entitlement: &entitlementStub{allowed: false}}
	if err := s.retryWarmupFilings(context.Background()); err != nil {
		t.Fatal(err)
	}
	if len(pub.actions) != 0 || len(recovery.completed) != 0 {
		t.Fatalf("filing retry published=%d completed=%d for a workspace without access; want it held", len(pub.actions), len(recovery.completed))
	}
}
