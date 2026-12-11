package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"

	"github.com/warmbly/warmbly/internal/pkg/generation"
)

func TestUserAIKeyMovesHeaderIntoContext(t *testing.T) {
	gin.SetMode(gin.TestMode)
	const key = "sk-test-0123456789abcdefghij"
	for name, tc := range map[string]struct {
		header string
		want   bool
	}{"valid": {key, true}, "malformed": {"not-a-key", false}, "absent": {"", false}} {
		t.Run(name, func(t *testing.T) {
			r := gin.New()
			r.Use(UserAIKey())
			var gotKey string
			var gotOK bool
			var headerLeft string
			r.GET("/", func(c *gin.Context) {
				gotKey, gotOK = generation.UserKey(c.Request.Context())
				headerLeft = c.GetHeader(UserAIKeyHeader)
				c.Status(http.StatusNoContent)
			})
			req := httptest.NewRequest(http.MethodGet, "/", nil)
			if tc.header != "" {
				req.Header.Set(UserAIKeyHeader, tc.header)
			}
			r.ServeHTTP(httptest.NewRecorder(), req)
			if gotOK != tc.want || (tc.want && gotKey != key) {
				t.Fatalf("key in context = %q, %v", gotKey, gotOK)
			}
			if headerLeft != "" {
				t.Fatalf("header still readable downstream: %q", headerLeft)
			}
		})
	}
}
