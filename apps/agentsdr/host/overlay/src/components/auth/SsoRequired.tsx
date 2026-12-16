"use client";

import { useEffect, useState } from "react";
import { AuthShell } from "@/components/auth/AuthShell";

/**
 * Stands in for the sign-in, sign-up, password-reset and first-run setup pages (host layer, see host/README.md).
 * There is no login here: SmartAgentSDR opens from inside SmartVideo with the customer's own account. When this page is
 * shown inside the SmartVideo frame it asks the parent page for a fresh sign-in; opened on its own it only explains.
 */
export function SsoRequired() {
  const [framed, setFramed] = useState(false);
  const [denied, setDenied] = useState(false);

  useEffect(() => {
    const inFrame = window.parent !== window;
    setFramed(inFrame);
    setDenied(new URLSearchParams(window.location.search).get("sso") === "denied");
    // No identity in the message: the parent only learns that this frame needs a new sign-in, and decides for itself.
    if (inFrame) window.parent.postMessage({ type: "smartagentsdr:reauth" }, "*");
  }, []);

  return (
    <AuthShell
      title="Open SmartAgentSDR from SmartVideo"
      subtitle={
        denied
          ? "SmartVideo could not sign you in to SmartAgentSDR. Go back to SmartVideo and open it again."
          : "SmartAgentSDR uses your SmartVideo account. There is no separate sign-in."
      }
      footer={framed ? "Reconnecting with your SmartVideo account…" : "Sign in to SmartVideo and open SmartAgentSDR from the Apps page."}
    >
      {framed && (
        <button
          type="button"
          onClick={() => window.parent.postMessage({ type: "smartagentsdr:reauth" }, "*")}
          className="h-11 w-full rounded-xl bg-white text-sm font-medium text-black transition hover:bg-zinc-200"
        >
          Reconnect
        </button>
      )}
    </AuthShell>
  );
}
