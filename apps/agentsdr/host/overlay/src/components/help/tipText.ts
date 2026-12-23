// SmartVideo host layer: the words shown in SmartAgentSDR's tooltips. Links are matched by their address, buttons by their name.

/** Exact address -> what that place is for. */
export const LINK_TIPS: Record<string, string> = {
  "/analytics": "Sends, opens, replies and meetings over time across email, LinkedIn and WhatsApp.",
  "/crm/actions": "Your to-do queue: replies to review, AI drafts to approve and tasks that are due.",
  "/crm/pipeline": "Every deal in stage columns. Drag a card to move a lead along.",
  "/leads": "Your people and companies. Import from CSV or Excel, filter, and see each one's history.",
  "/crm/meetings": "Booked and recorded meetings. Connect Google Calendar or Fathom in Settings to fill it.",
  "/crm/sequences": "Timed follow-up steps for each stage. A sequence stops when the lead replies.",
  "/outreach/campaigns": "Multi-step email campaigns: write the steps, pick leads and mailboxes, then start.",
  "/outreach/inbox": "Replies from every connected mailbox, sorted by meaning, with a drafted answer to edit.",
  "/linkedin/campaigns": "Connection requests and messages sent as a sequence from your LinkedIn account.",
  "/linkedin/messages": "Your LinkedIn conversations.",
  "/linkedin/search": "Search LinkedIn for people and add them to your leads.",
  "/whatsapp/campaigns": "WhatsApp message sequences to leads that have a phone number.",
  "/calling/campaigns": "Call lists, dialled by you or by an AI voice agent.",
  "/calling/messages": "Your WhatsApp conversations.",
  "/tables": "Spreadsheet-style tables with AI and lookup columns that fill in missing details.",
  "/domains": "Company websites you have added to check.",
  "/campaigns": "Qualification runs: score a list of domains against your criteria.",
  "/linkedin/connections": "The LinkedIn connections of your accounts.",
  "/linkedin/jobs": "Background LinkedIn jobs and how each one went.",
  "/linkedin/webhooks": "LinkedIn events received from Unipile, for troubleshooting.",
  "/settings/organization": "Your workspace's name and general settings. Settings start here.",
  "/settings/members": "Who is in this workspace.",
  "/settings/teams": "Group members into teams.",
  "/settings/api-keys": "Keys for connecting your own tools to this workspace.",
  "/settings/ai-assistants": "Connect Claude or another MCP client to work your queue from a chat.",
  "/settings/email-accounts": "The mailboxes you send from. Connect one before starting an email campaign.",
  "/settings/email-connection": "The Google Workspace connection that lets the app send and read mail.",
  "/settings/email-rules": "Daily limits and sending hours for email.",
  "/settings/linkedin-accounts": "The LinkedIn accounts you send from.",
  "/settings/linkedin-connection": "Your Unipile keys, needed for LinkedIn.",
  "/settings/linkedin-rules": "Daily limits and sending hours for LinkedIn.",
  "/settings/whatsapp-accounts": "The WhatsApp numbers you message and call from.",
  "/settings/whatsapp-connection": "The services WhatsApp needs: Unipile, or GoLogin and storage.",
  "/settings/whatsapp-rules": "Daily limits and sending hours for WhatsApp.",
  "/settings/instructions": "How the AI should write: tone, rules and things to avoid.",
  "/settings/knowledge": "Facts about your offer. The AI can only use what you add here.",
  "/settings/ai": "Your AI provider key and the model used for drafting and sorting replies.",
  "/settings/lead-categories": "The stages a lead can be in, and what happens in each.",
  "/settings/meetings": "Connect Google Calendar and Fathom so meetings and recordings appear.",
  "/settings/columns": "Choose the extra details you keep about each lead.",
  "/settings/deal-fields": "Your own fields on a deal, such as plan or monthly value.",
  "/settings/appearance": "Light or dark theme.",
  "/outreach/campaigns/new": "Set up a new email campaign.",
  "/linkedin/campaigns/new": "Set up a new LinkedIn campaign.",
};

/** Button (or button-like link) name, lower case -> what pressing it does. Only unambiguous names belong here. */
export const BUTTON_TIPS: Record<string, string> = {
  "import": "Add records from a file.",
  "import people": "Add people from a CSV or Excel file.",
  "import csv or excel": "Upload a spreadsheet and match its columns before anything is saved.",
  "import spreadsheet": "Upload a CSV or Excel file and match its columns.",
  "import recent chats": "Bring in recent conversations from the connected account.",
  "export": "Download these records as a file.",
  "export csv": "Download these records as a CSV file.",
  "export leads": "Download these leads as a file.",
  "filter": "Show only the rows that match your conditions.",
  "add filter": "Add one more condition.",
  "add sort": "Order the rows by a column.",
  "add column": "Add a column, including AI and lookup columns that fill themselves in.",
  "add from people": "Pick leads you already have.",
  "add contact": "Add one person by hand.",
  "add urls": "Paste website addresses to add.",
  "add mailbox": "Connect an address to send from.",
  "add a mailbox": "Connect an address to send from.",
  "add email accounts": "Connect addresses to send from.",
  "add number": "Add a WhatsApp number.",
  "add document": "Give the AI a document to draw facts from.",
  "add instruction": "Add a rule the AI follows when it writes.",
  "connect an account": "Link an account so the app can send from it.",
  "connect my google calendar": "Show your meetings here and book them from replies.",
  "new campaign": "Set up a new campaign. Nothing is sent until you start it.",
  "start new campaign": "Set up a new campaign. Nothing is sent until you start it.",
  "create campaign": "Save this campaign. Check it, then start it when you are ready.",
  "create sequence": "Make a set of timed follow-up steps.",
  "new search": "Start a new people search.",
  "send test email": "Send yourself a copy to check how it looks.",
  "launch": "Start this now. Messages begin going out under your sending rules.",
};

const norm = (s: string) => s.replace(/\s+/g, " ").replace(/[\s+…]+$/, "").replace(/^[+\s]+/, "").trim().toLowerCase();

/** The tooltip for a control, or null. `href` is the address as written on the link. */
export function tipFor(control: { href?: string | null; name?: string | null }): string | null {
  const path = control.href?.startsWith("/") ? control.href.split(/[?#]/)[0].replace(/(.)\/$/, "$1") : "";
  if (path && LINK_TIPS[path]) return LINK_TIPS[path];
  const name = norm(control.name ?? "");
  return Object.hasOwn(BUTTON_TIPS, name) ? BUTTON_TIPS[name] : null;
}
