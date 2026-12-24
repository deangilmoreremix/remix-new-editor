// SmartVideo host layer: the fuller explanation of each feature, shown on its menu entry and by the "?" button on its page.
// What the feature is comes from LINK_TIPS (tipText.ts); this adds its name, how to use it and what it needs first.
export type Feature = { name: string; use: string; needs?: string };

export const FEATURES: Record<string, Feature> = {
  "/analytics": { name: "Analytics", use: "Pick a date range and a channel tab to see what is working before you change anything.", needs: "Campaigns that have sent." },
  "/crm/actions": { name: "Action required", use: "Work from the top: open a reply, check the drafted answer, then send, change or put it aside.", needs: "Replies from a running campaign." },
  "/crm/pipeline": { name: "Funnel", use: "Filter to the stages you care about, open a card for its history, and save the filters as a view.", needs: "Leads that are in a stage." },
  "/leads": { name: "Leads", use: "Import or add people, filter the list, and open someone to see every message with them.", needs: "A CSV or Excel file, or people added by hand." },
  "/crm/meetings": { name: "Meetings", use: "Check upcoming meetings, say whether past ones happened, and link any that have no lead.", needs: "Google Calendar, Fathom or Cal.com connected." },
  "/crm/sequences": { name: "Sequences", use: "Create one, write its steps and waits, publish it, then assign it to a stage in Lead categories.", needs: "Lead categories to assign it to." },
  "/outreach/campaigns": { name: "Email campaigns", use: "Create a campaign, add leads, write each step, review, then launch.", needs: "A connected mailbox and leads with email addresses." },
  "/outreach/inbox": { name: "Email inbox", use: "Open a conversation, edit the drafted reply and send it. Tasks and Notes are at the top.", needs: "A connected mailbox receiving replies." },
  "/outreach/tasks": { name: "Tasks", use: "Add a task with a due date, open one to read or change it, and tick it off when done." },
  "/linkedin/campaigns": { name: "LinkedIn campaigns", use: "Choose senders, add leads, write the steps and start. Watch how many accept and reply.", needs: "A LinkedIn account connected through Unipile." },
  "/linkedin/messages": { name: "LinkedIn messages", use: "Filter to those needing a reply, open one and answer it here.", needs: "A connected LinkedIn account." },
  "/linkedin/search": { name: "LinkedIn search", use: "Start a search from a LinkedIn search link or a spreadsheet, then add the people to your leads.", needs: "A connected LinkedIn account." },
  "/whatsapp/campaigns": { name: "WhatsApp message campaigns", use: "Pick numbers and leads, write the messages and waits, then launch.", needs: "A linked WhatsApp number and leads with phone numbers." },
  "/calling/campaigns": { name: "Call campaigns", use: "Make a list for your own team to dial, or one for an AI voice agent.", needs: "A linked number; AI calls also need an AI provider." },
  "/calling/messages": { name: "WhatsApp messages", use: "Open a chat to read and reply.", needs: "A linked WhatsApp number." },
  "/tables": { name: "Tables", use: "Make a table, bring in rows, then add AI or lookup columns and run them.", needs: "Keys for any data providers you use." },
  "/domains": { name: "All domains", use: "Filter the list by country, category or sales, then send a set to a qualification campaign.", needs: "Websites added to the list." },
  "/campaigns": { name: "Qualification campaigns", use: "Choose domains and the job titles wanted, then run it and review the results.", needs: "Domains in your list." },
  "/linkedin/connections": { name: "Connections", use: "See who accepted, from which campaign and account.", needs: "Accepted invitations." },
  "/linkedin/jobs": { name: "Job history", use: "Check this when LinkedIn activity is not happening as expected.", needs: "LinkedIn jobs that have run." },
  "/linkedin/webhooks": { name: "LinkedIn webhooks", use: "Check whether new replies and acceptances are arriving.", needs: "The LinkedIn connection set up." },
  "/settings/organization": { name: "General settings", use: "Set your workspace name, time zone and country." },
  "/settings/members": { name: "Members", use: "Invite a teammate with a role, or remove one.", needs: "Owner or admin rights." },
  "/settings/teams": { name: "Teams", use: "Create a team and add members to it." },
  "/settings/api-keys": { name: "API keys", use: "Create a key, copy it straight away, and revoke it when no longer used." },
  "/settings/ai-assistants": { name: "AI assistants", use: "Copy the server address into your assistant and follow the steps shown.", needs: "Claude or another MCP client." },
  "/settings/email-accounts": { name: "Mailboxes", use: "Add each address, then set its daily limit and sending hours.", needs: "The Google Workspace connection." },
  "/settings/email-connection": { name: "Email connection", use: "Follow How to connect, then upload the service account key.", needs: "Google Workspace admin access." },
  "/settings/email-rules": { name: "Email sending rules", use: "Set daily limits, gaps and hours. Keep new mailboxes low." },
  "/settings/linkedin-accounts": { name: "LinkedIn accounts", use: "Connect each account and reconnect any that need attention.", needs: "The LinkedIn connection (Unipile)." },
  "/settings/linkedin-connection": { name: "LinkedIn connection", use: "Enter your Unipile details and save.", needs: "A Unipile subscription." },
  "/settings/linkedin-rules": { name: "LinkedIn sending rules", use: "Set daily invitation and search limits and sending hours." },
  "/settings/whatsapp-accounts": { name: "WhatsApp numbers", use: "Add a number, then link it with the code typed on the phone.", needs: "The WhatsApp services connected." },
  "/settings/whatsapp-connection": { name: "WhatsApp connection", use: "Enter the keys for the services shown and save.", needs: "Accounts with those services." },
  "/settings/whatsapp-rules": { name: "WhatsApp sending rules", use: "Set warm-up, daily limits, gaps and hours to protect your numbers." },
  "/settings/instructions": { name: "AI instructions", use: "Add one rule at a time for drafting, sorting replies or calls." },
  "/settings/knowledge": { name: "Knowledge base", use: "Add documents about your product, pricing and objections.", needs: "Text about your offer." },
  "/settings/ai": { name: "AI provider", use: "Paste your provider key, pick a default model and save.", needs: "A key from an AI provider." },
  "/settings/lead-categories": { name: "Lead categories", use: "Edit stages, give each a sequence and owner, and add pipelines." },
  "/settings/meetings": { name: "Meetings and calls", use: "Connect your calendar and Fathom, then press Sync now.", needs: "Google Calendar or a Fathom key." },
  "/settings/columns": { name: "Lead columns", use: "Add fields for people or companies and choose their type." },
  "/settings/deal-fields": { name: "Deal fields", use: "Add fields such as plan or value; they appear on each lead. A field's type cannot be changed later." },
  "/settings/appearance": { name: "Appearance", use: "Choose light, dark or your computer's setting." },
};

/** The feature a page belongs to: its own address, or the closest one above it. Settings' first page is General. */
export function featureFor(path: string): (Feature & { href: string }) | null {
  let at = path === "/settings" ? "/settings/organization" : path.startsWith("/crm/records") ? "/crm/actions" : path;
  while (at) {
    if (Object.hasOwn(FEATURES, at)) return { ...FEATURES[at], href: at };
    at = at.slice(0, at.lastIndexOf("/"));
  }
  return null;
}
