package middleware

import (
	"github.com/gin-gonic/gin"

	"github.com/warmbly/warmbly/internal/pkg/generation"
)

// UserAIKeyHeader carries a user's own OpenAI key for the AI features run by
// that request.
const UserAIKeyHeader = "X-OpenAI-Key"

// UserAIKey moves a valid X-OpenAI-Key header into the request context, where
// the AI provider picks it up, and removes the header so nothing downstream
// (logs, proxies, error reports) can see it. A malformed key is dropped.
func UserAIKey() gin.HandlerFunc {
	return func(c *gin.Context) {
		key := c.GetHeader(UserAIKeyHeader)
		if key == "" {
			c.Next()
			return
		}
		c.Request.Header.Del(UserAIKeyHeader)
		c.Request = c.Request.WithContext(generation.WithUserKey(c.Request.Context(), key))
		c.Next()
	}
}
