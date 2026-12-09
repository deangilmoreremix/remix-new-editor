package handler

import "testing"

func TestBrandMCPText(t *testing.T) {
	t.Setenv("EMAIL_BRAND_NAME", "SmartWarmupAI")
	in := "Search every Warmbly tool. Send X-Warmbly-Tools: all and run `warmbly campaigns list`."
	want := "Search every SmartWarmupAI tool. Send X-Warmbly-Tools: all and run `warmbly campaigns list`."
	if got := brandMCPText(in); got != want {
		t.Fatalf("got %q want %q", got, want)
	}
	t.Setenv("EMAIL_BRAND_NAME", "Warmbly")
	if got := brandMCPText(in); got != in {
		t.Fatalf("upstream brand must leave text unchanged, got %q", got)
	}
}

func TestMCPServerIdentity(t *testing.T) {
	t.Setenv("EMAIL_BRAND_NAME", "SmartWarmupAI")
	if n, title := mcpServerIdentity(); n != "smartwarmupai" || title != "SmartWarmupAI" {
		t.Fatalf("got %q %q", n, title)
	}
	t.Setenv("EMAIL_BRAND_NAME", "")
	if n, title := mcpServerIdentity(); n != "warmbly" || title != "Warmbly" {
		t.Fatalf("default: got %q %q", n, title)
	}
}

func TestOAuthEndpointsOverride(t *testing.T) {
	t.Setenv("APP_URL", "https://x.test/app/")
	t.Setenv("OAUTH_AUTHORIZE_URL", "")
	if got := oauthAuthorizationEndpoint(); got != "https://x.test/app/oauth/authorize" {
		t.Fatalf("default: %q", got)
	}
	t.Setenv("OAUTH_AUTHORIZE_URL", "https://x.test/connect")
	if got := oauthAuthorizationEndpoint(); got != "https://x.test/connect" {
		t.Fatalf("override: %q", got)
	}
	t.Setenv("MCP_DOCUMENTATION_URL", "")
	if got := mcpDocumentationURL(); got != "https://docs.warmbly.com/api/mcp/" {
		t.Fatalf("docs default: %q", got)
	}
	t.Setenv("MCP_DOCUMENTATION_URL", "https://x.test/help/api/mcp/")
	if got := mcpDocumentationURL(); got != "https://x.test/help/api/mcp/" {
		t.Fatalf("docs override: %q", got)
	}
}
