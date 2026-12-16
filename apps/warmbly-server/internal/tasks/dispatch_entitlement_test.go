package tasks

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/warmbly/warmbly/internal/errx"
	"github.com/warmbly/warmbly/internal/repository"
	"github.com/warmbly/warmbly/internal/tasks/proto"
)

// oneTask answers GetTask with a single due, pending task.
type oneTask struct {
	repository.TaskRepository
	task *repository.Task
}

func (o oneTask) GetTask(context.Context, uuid.UUID) (*repository.Task, error) { return o.task, nil }

type mailboxGate struct {
	allowed bool
	err     error
	asked   []uuid.UUID
}

func (g *mailboxGate) MailboxAllowed(_ context.Context, id uuid.UUID) (bool, error) {
	g.asked = append(g.asked, id)
	return g.allowed, g.err
}

func dueTask() *repository.Task {
	past := time.Now().Add(-time.Minute)
	// An unknown type: a task that reaches the type switch answers BadRequest,
	// so a held task is told apart from one that ran.
	return &repository.Task{ID: uuid.New(), TaskType: "not-a-type", EmailAccountID: uuid.New(), Status: "pending", ScheduledAt: &past}
}

func TestHandleTaskHoldsTasksOfUnentitledWorkspaces(t *testing.T) {
	task := dueTask()
	gate := &mailboxGate{allowed: false}
	s := &tasksService{taskRepo: oneTask{task: task}}
	s.SetEntitlement(gate)

	if xerr := s.HandleTask(&proto.ProcessTask{TaskId: task.ID.String()}); xerr != nil {
		t.Fatalf("a held task must not fail (it would count as a dispatch failure): %v", xerr)
	}
	if len(gate.asked) != 1 || gate.asked[0] != task.EmailAccountID {
		t.Fatalf("gate asked about %v, want the task's mailbox %s", gate.asked, task.EmailAccountID)
	}
}

func TestHandleTaskRunsTasksOfEntitledWorkspaces(t *testing.T) {
	task := dueTask()
	s := &tasksService{taskRepo: oneTask{task: task}}
	s.SetEntitlement(&mailboxGate{allowed: true})
	if xerr := s.HandleTask(&proto.ProcessTask{TaskId: task.ID.String()}); xerr == nil || xerr.Code != errx.BadRequest {
		t.Fatalf("an entitled task must reach its handler, got %v", xerr)
	}
}

// An unknown answer fails the attempt (retried later) and never runs the task.
func TestHandleTaskFailsClosedWhenTheGateCannotAnswer(t *testing.T) {
	task := dueTask()
	s := &tasksService{taskRepo: oneTask{task: task}}
	s.SetEntitlement(&mailboxGate{err: errors.New("db down")})
	if xerr := s.HandleTask(&proto.ProcessTask{TaskId: task.ID.String()}); xerr == nil || xerr.Code != errx.Internal {
		t.Fatalf("got %v, want an internal error", xerr)
	}
}
