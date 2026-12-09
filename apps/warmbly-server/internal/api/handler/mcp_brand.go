package handler

import (
	"os"
	"regexp"
	"strings"

	"github.com/warmbly/warmbly/internal/config"
)

// SmartWarmupAI addition (apps/warmbly-server/UPSTREAM.md, "MCP server and consent branding"): what an MCP client and
// its person see of this server uses the deployment's brand (EMAIL_BRAND_NAME) rather than upstream's name. Technical
// identifiers stay as they are: the `warmbly` CLI, X-Warmbly-* headers and every lowercase word.

const upstreamBrandName = "Warmbly"

// brandMCPText replaces the product name in text shown to people and agents. A deployment with no brand set is unchanged.
func brandMCPText(s string) string {
	name := config.Brand().Name
	if name == "" || name == upstreamBrandName {
		return s
	}
	const header = "\x00xwarmbly\x00" // X-Warmbly-Tools is a header name a client sends back exactly
	s = strings.ReplaceAll(s, "X-"+upstreamBrandName, header)
	s = strings.ReplaceAll(s, upstreamBrandName, name)
	return strings.ReplaceAll(s, header, "X-"+upstreamBrandName)
}

var nonSlug = regexp.MustCompile(`[^a-z0-9]+`)

// mcpServerIdentity is the serverInfo an MCP client lists the server under: a slug for its configuration and a title.
func mcpServerIdentity() (name, title string) {
	brand := config.Brand().Name
	if brand == "" || brand == upstreamBrandName {
		return "warmbly", upstreamBrandName
	}
	if slug := strings.Trim(nonSlug.ReplaceAllString(strings.ToLower(brand), "-"), "-"); slug != "" {
		return slug, brand
	}
	return "warmbly", brand
}

// mcpDocumentationURL is where the MCP metadata sends a reader. MCP_DOCUMENTATION_URL overrides upstream's page.
func mcpDocumentationURL() string {
	if u := strings.TrimSpace(os.Getenv("MCP_DOCUMENTATION_URL")); u != "" {
		return u
	}
	return "https://docs.warmbly.com/api/mcp/"
}

// oauthAuthorizationEndpoint is where a client sends the person to approve it. OAUTH_AUTHORIZE_URL names a page elsewhere
// (the SmartVideo studio hosts this deployment's consent screen); otherwise it is the dashboard's own, under APP_URL.
func oauthAuthorizationEndpoint() string {
	if u := strings.TrimSpace(os.Getenv("OAUTH_AUTHORIZE_URL")); u != "" {
		return u
	}
	return strings.TrimRight(os.Getenv("APP_URL"), "/") + "/oauth/authorize"
}
