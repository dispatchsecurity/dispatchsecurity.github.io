# NULL home pages, split by platform — PREVIEW ONLY, not live

Branch: `dot/endpoint-service-home-split`, from main `0fbe2f78` (main advanced by one commit, "Sign-out goes to the standalone sign-in page", while this preview was being built).
Files: `preview/null-endpoint-home.html`, `preview/null-service-home.html`.
Live app files are NOT changed by this preview. Do not merge without Miah's preview approval.

## The split

NULL Endpoint and NULL Service are two completely independent software
platforms under the NULL parent brand, not two workspaces in one app.
This preview builds two dedicated home pages, one per platform, each
with its own login entry point in the design. There is no merged
Command Center home here, and no launcher, portal, new URL, or pricing
was invented.

## Reference clarification applied Dec 10, 19:03 EST

- Endpoint primary reference: the Endpoint Central functional reference
  file in `~/workspace/user/files/Endpoint_Central_Features_0_7wp7.html`
  (16 areas, read Dec 8, 2026) and the approved home layout in
  `IMG_3818.png`. Primary accent Jade `#A0BA9F` (darker Jade used for
  text, buttons, and active-tab underlines, for contrast). The approved
  login layout `IMG_3817.png` was supplied Dec 10, 19:10 EST and is
  now applied to BOTH logins, see "Login layout, both platforms" below.
- Service primary reference: the ServiceNow functional reference file
  in `~/workspace/user/files/ServiceNow_Features.html` (16 areas, read
  Dec 9, 2026). Primary accent Sakura `#DDB2BC` (darker Sakura used for
  text, buttons, and active-tab underlines, for contrast). The Service
  login and dashboard in this preview are original NULL designs in
  that accent; no reference text or numbers were copied.
- No vendor names and no copied numbers appear in either home page.
  The reference files were used only to list the 16 functional areas
  per platform and to follow the layout pattern.

## Login layout, both platforms — applied Dec 10, 19:10 EST

Miah supplied `IMG_3817.png` and said keep this layout for both.
Both logins now follow it, layout pattern only, NULL branding only:
dark top band with the NULL wordmark left and a Help link right, a
grey middle band, headline with a device diagram on the left (central
server icon in the platform accent, connected by dotted lines to a
desktop, phone, tablet, and laptop, drawn in NULL style), and a dark
sign-in card on the right with username, password, organization
dropdown (NULL Release Test / Default Organization), Sign In button
in the platform accent-deep, and a Forgot password link. Footer reads
"NULL Endpoint" / "NULL Service — Control the complexity. Preview
only, not live."
- Endpoint headline, kept from the reference: "Unified Endpoint
  Management & Security Solution". Accent Jade `#A0BA9F`, button Jade-deep.
- Service headline, adapted in the same style (wording choice, not in
  the reference): "Unified IT Service Management Solution". Accent
  Sakura `#DDB2BC`, button Sakura-deep.
- Deliberately NOT included: Login with Duo, the vendor version /
  support email / phone from the screenshot, the county logo, and any
  vendor name. Sign-in lands on that platform's own home page; sign
  out returns to that platform's login. Demo only, any password signs in.

### Endpoint 16-area map (from the functional reference file)

Security: Patch and update management; Endpoint detection and response;
Vulnerability remediation; Next-generation antivirus; Browser security;
Application control and privilege management; Data security (DLP,
device control, encryption); Zero Trust Network Access.
Management: Asset management; Application distribution; Digital
employee experience; Remote access and troubleshooting; Mobile device
management; OS imaging and deployment; Configuration management;
Reporting and auditing.
This home page covers the Summary view only. All 16 areas still need
their own modules, built from the reference file, before Endpoint is
complete. The reference file is also needed for: patch deployment
windows and approval flows, EDR detection and containment, CIS/STIG
hardening rules, NGAV and browser policy details, DLP and encryption
controls, ZTNA access rules, asset and DEX data models, OS imaging,
and reporting/audit formats.

### Service 16-area map (from the functional reference file)

Core processes: Incident Management; Major Incident Management;
On-Call Management; Problem Management; Change Management; Request
Management and Service Catalog; Service Level Management.
Self-service and AI: Employee Center; Knowledge Center; Virtual
Agent; AI Assistant.
Data and platform: CMDB; Asset Management; Platform Analytics;
Workflow Automation; Mobile.
This home page covers the Workspace Overview only. All 16 areas still
need their own modules, built from the reference file, before Service
is complete. The reference file is also needed for: incident lifecycle
states and calculated priority, major incident workbench and
communications, on-call schedules and escalation, problem states and
known errors, change approval and risk and CAB flows, request
fulfilment (Request, Requested Items, Catalog Tasks), SLA timers and
breach warnings, Employee Center portal structure, Knowledge Center
authoring and feedback, Virtual Agent handoff, CMDB health, asset
records, Platform Analytics dashboards, Workflow Studio patterns, and
mobile technician flows.

### NULL Endpoint — `preview/null-endpoint-home.html`

- Own login: "Sign in to NULL Endpoint", now in the approved IMG_3817 layout (headline, device diagram, dark sign-in card). Any password signs in, demo only.
- Home after login: Endpoint Console.
- Primary accent: Jade. Horizontal console nav: Home, Configurations,
  Threats and Patches, Software Deployment, Inventory, MDM, Security,
  Tools, Agent, Reports.
- Tab row (layout pattern only): Summary, Security Dashboard, Insights,
  Useful Links. "Insights" is kept as the analysis tab name, not the
  vendor's product name.
- Endpoint data only, demo data only: 2 Managed endpoints, 2 Compliant
  endpoints, macOS 26.6.2 x1, iOS 27.3 x1. Configuration Summary counts
  are 0, Recently Added/Modified Configurations is empty, Software
  Summary has no inventory and no license data, Network Patch Status
  has no patch data, Open Vulnerabilities has no vulnerability data.
  Nothing from Service appears on this page.

### NULL Service — `preview/null-service-home.html`

- Own login: "Sign in to NULL Service", now in the approved IMG_3817 layout with the Service headline "Unified IT Service Management Solution". Any password signs in, demo only.
- Home after login: Service Workspace.
- Primary accent: Sakura. Workspace nav: Home, Incidents, Requests,
  Problems, Changes, Service Catalog, Knowledge, CMDB, Workflows,
  Analytics.
- Tab row: Overview, Incidents, Requests, Changes, Analytics. This is
  a design choice for the Service workspace, not copied from the
  Endpoint tab row.
- Service data only, demo data only: 1 Open ticket (INC-52941, Test,
  Normal, SLA 8h 00m, Just now), 1 assigned ticket, 0 scheduled
  changes, no open requests, no changes in demo, analytics not
  available yet. Nothing from Endpoint appears on this page.

### Enterprise Suite

Suite is a bundled commercial subscription only, not a third platform.
Approved pricing is recorded in memory, not shown on these home pages.
Shared sign-on, synchronized assets, automated ticket creation, and
cross-platform remediation are optional integrations via documented
authenticated APIs, not part of these home pages.

## What was checked

- No vendor names and no copied numbers in either file (checked by
  text search for the reference vendor names and their published
  counts).
- JS in both files passes `node --check`.
- Both files serve HTTP 200 locally and contain their home titles.
- NOT checked in a live browser by the subagent that built this
  preview: login flow, tab switching, overflow on desktop and mobile,
  and theme behaviour still need a live browser check by the parent
  agent before Miah approves it.

## Repo inspection before any restructuring

The proposed split repos (null-endpoint, null-endpoint-api,
null-endpoint-platform, null-service, null-service-api,
null-service-platform, null-identity, null-integrations,
null-development) do NOT exist yet. Existing nullitsm repos found by
search are only: null-endpoint-agent (public, Go, created Dec 5,
empty), null-platform, null-itsm-api (private), and
nullitsm.github.io. No repository was deleted, renamed, or migrated
in this preview.

## Migration / plan work still needed before any repo restructuring

1. Miah's decision on entry: separate home pages per platform, separate
   apps/URLs, or a simple platform switcher. This preview shows two
   separate pages and does not choose for her.
2. An approved migration plan, with a file-by-file inventory of what
   moves from nullitsm.github.io and null-itsm-api into the new
   Endpoint and Service repos, what stays as shared brand assets, and
   how the existing backend, auth, and demo data are split without
   breaking verified functionality.
3. Separate backend/API/database plans per platform, separate
   deployment and release lifecycles, and separate test plans.
4. A decision on the existing merged Command Center: keep it as a
   legacy preview, retire it, or replace it with links to the two
   platform homes, only after the two platforms are live.
5. Live browser verification of this preview, then Miah's approval
   before anything goes live.
