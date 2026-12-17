
## UI/UX porting tasks (UI-01 to UI-05)

Matching IDs in both repositories. Colours stay per repo (OpenHiggsBolt cyan, remix-new-editor lime); layout, typography and structure follow upstream Décroche.

| ID | Task | OpenHiggsBolt impl | OpenHiggsBolt browser check | remix impl | remix browser check | Parity | Evidence / notes |
|----|------|--------------------|-----------------------------|------------|---------------------|--------|------------------|
| UI-01 | Navigation and standalone workspace (one sidebar, All screens menu, full workspace, fullscreen exit) | Implemented (`8eacb9ec2`, PR #437) | Verified in Chromium on a production build against the local hosted app at 1440/1280/820/390 px | Implemented (`a863c5831`, PR #594) | Verified in Chromium on a production build at 1440/1280/820/390 px | Same behaviour, adapted per architecture (React component vs plain-JS page) | Hosted app runs locally with signed test tokens, not live Clerk/Beam. Side-by-side upstream screenshot comparison for UI-01 not yet done. |
| UI-02 | Visual design consistency | Not started | Not started | Not started | Not started | | |
| UI-03 | Telephone experience | Not started | Not started | Not started | Not started | | |
| UI-04 | Coaching and customer workspace | Not started | Not started | Not started | Not started | | |
| UI-05 | Team management and responsive design | Not started | Not started | Not started | Not started | | |
