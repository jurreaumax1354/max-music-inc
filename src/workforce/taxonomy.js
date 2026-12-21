// WP012-A role taxonomy: evidence standards, never credentials or tool grants.
export const taxonomy=[
  {
    "code": "B1",
    "name": "Music Business Manager",
    "mode": "human",
    "competency": "Reconcile a project budget and check invoices",
    "evidence": "Cost classification; balance a seeded ledger",
    "environment": "Budget workbook",
    "prohibition": "Variance sheet totals reconcile; no funds movement",
    "oversight": "Finance lead; independent check of related suppliers"
  },
  {
    "code": "B2",
    "name": "Artist Manager",
    "mode": "human",
    "competency": "Coordinate an artist plan and evaluate opportunities",
    "evidence": "Mandate limits; defend two options in a mock negotiation",
    "environment": "Mandate register",
    "prohibition": "Options memo cites authority and dates; no signing",
    "oversight": "Artist principal; disclose dual representation"
  },
  {
    "code": "B3",
    "name": "A&R Research",
    "mode": "ai-icv",
    "competency": "Screen briefs and compare repertoire fit",
    "evidence": "Genre literacy; blind shortlist with counterexamples",
    "environment": "Cleared demo index",
    "prohibition": "Shortlist with cited clips and uncertainties; no offers",
    "oversight": "A&R lead; recuse linked acts"
  },
  {
    "code": "B4",
    "name": "Label Operations",
    "mode": "human-plus-tool",
    "competency": "Coordinate roster, catalog deadlines and exceptions",
    "evidence": "Release dependencies; resolve a mock schedule collision",
    "environment": "Roster calendar",
    "prohibition": "Owner and due date on every exception; no rights edits",
    "oversight": "Label head; flag preferential scheduling"
  },
  {
    "code": "B5",
    "name": "Music Project Manager",
    "mode": "human-plus-tool",
    "competency": "Plan resources, scope and changes",
    "evidence": "Critical path; replan a delayed session",
    "environment": "Task board",
    "prohibition": "Milestone plan accounts for all blockers; no budget approval",
    "oversight": "Sponsor; separate estimate from acceptance"
  },
  {
    "code": "B6",
    "name": "Release Manager",
    "mode": "human-plus-tool",
    "competency": "Coordinate metadata freeze and delivery readiness",
    "evidence": "Manifest comparison; catch a stale master",
    "environment": "Release checklist",
    "prohibition": "Go/no-go packet with matching pins; no publication",
    "oversight": "Release lead; cannot clear own exception"
  },
  {
    "code": "R1",
    "name": "Music Rights Research",
    "mode": "supervised",
    "competency": "Trace work, master and sample claims",
    "evidence": "Source ranking; distinguish conflicting claims in a case",
    "environment": "Evidence index",
    "prohibition": "Claim chart links each source and gap; no title finding",
    "oversight": "Rights supervisor; recuse claimant ties"
  },
  {
    "code": "R2",
    "name": "Copyright Administration",
    "mode": "human-plus-tool",
    "competency": "Prepare work registrations and credit corrections",
    "evidence": "Party disambiguation; resolve a namesake case",
    "environment": "Work register",
    "prohibition": "Draft with contributor confirmations; no filing or advice",
    "oversight": "Publishing lead; escalate disputed authorship to counsel"
  },
  {
    "code": "R3",
    "name": "Publishing Administration",
    "mode": "human-plus-tool",
    "competency": "Map works to recordings and reconcile reported shares",
    "evidence": "Split arithmetic; identify an unmatched usage",
    "environment": "Split worksheet",
    "prohibition": "Exception list reconciles totals by basis; no reassignment",
    "oversight": "Publisher controller; no own-catalog approval"
  },
  {
    "code": "R4",
    "name": "Licensing Operations",
    "mode": "human",
    "competency": "Compare requested use to supplied license terms",
    "evidence": "Territory and window analysis; spot an excluded use",
    "environment": "Restricted agreement viewer",
    "prohibition": "Scope matrix flags ambiguity; no grant or legal opinion",
    "oversight": "Rights lead and counsel; independent counterparty review"
  },
  {
    "code": "R5",
    "name": "Royalty Audit",
    "mode": "human-plus-tool",
    "competency": "Reconcile synthetic usage reports against a rate schedule",
    "evidence": "Sampling and reconciliation; detect a duplicated line",
    "environment": "Read-only statement sandbox",
    "prohibition": "Reproducible variance and assumptions; no assurance or payout",
    "oversight": "Independent finance reviewer; exclude preparer"
  },
  {
    "code": "R6",
    "name": "Music Metadata Verification",
    "mode": "software",
    "competency": "Validate identifiers, credit structure and links",
    "evidence": "Schema rules; reject broken foreign references",
    "environment": "Fixture validator",
    "prohibition": "Field diagnostics reproduce on rerun; no self-correction",
    "oversight": "Catalog steward; rule author cannot waive failures"
  },
  {
    "code": "P1",
    "name": "Music Producer",
    "mode": "human",
    "competency": "Direct interpretation, takes and arrangement",
    "evidence": "Musical direction; defend a mock take selection",
    "environment": "Session player and DAW",
    "prohibition": "Take map tied to brief and artist feedback; no unilateral release",
    "oversight": "Creative director; disclose producer stake"
  },
  {
    "code": "P2",
    "name": "Recording Engineer",
    "mode": "human-plus-tool",
    "competency": "Plan signal chain and capture isolated takes",
    "evidence": "Gain staging; diagnose a clipped test take",
    "environment": "DAW and calibrated interface",
    "prohibition": "Take log with format, routing and overload checks; no overwrite",
    "oversight": "Chief engineer; second ear for disputed capture"
  },
  {
    "code": "P3",
    "name": "Mixing Engineer",
    "mode": "human-plus-tool",
    "competency": "Balance tracks and automate space and dynamics",
    "evidence": "Phase and routing; blind comparison across outputs",
    "environment": "DAW and reference monitors",
    "prohibition": "Mix and stems align at common start; no final mastering signoff",
    "oversight": "Producer; separate mix approval"
  },
  {
    "code": "P4",
    "name": "Mastering Engineer",
    "mode": "human-plus-tool",
    "competency": "Sequence and finish accepted mixes",
    "evidence": "Dynamics and translation; test peaks against delivery brief",
    "environment": "Metering and monitoring suite",
    "prohibition": "Pinned master and measured QC report; no delivery release",
    "oversight": "Independent QC lead; cannot waive own defects"
  },
  {
    "code": "P5",
    "name": "Sound Designer",
    "mode": "human-plus-tool",
    "competency": "Create timbres and edit effects to cues",
    "evidence": "Synthesis and editing; rebuild an original cue",
    "environment": "Sampler and cue timeline",
    "prohibition": "Cue bank names sources and loop points; no uncleared samples",
    "oversight": "Audio director; disclose sample-library interest"
  },
  {
    "code": "P6",
    "name": "Composition Assistant",
    "mode": "supervised",
    "competency": "Prepare score variants and cue annotations",
    "evidence": "Notation and harmony; transpose a supplied synthetic theme",
    "environment": "Notation editor",
    "prohibition": "Traceable draft with bar references; no authorship assignment",
    "oversight": "Composer; disclose source reuse"
  },
  {
    "code": "P7",
    "name": "Production Coordinator",
    "mode": "human-plus-tool",
    "competency": "Coordinate bookings, dependencies and session paperwork",
    "evidence": "Scheduling and confidentiality; resolve conflicting calls",
    "environment": "Private call sheet",
    "prohibition": "Confirmed slots and minimum contact fields; no spend",
    "oversight": "Line producer; disclose vendor ties"
  },
  {
    "code": "M1",
    "name": "Music Marketing Strategist",
    "mode": "supervised",
    "competency": "Compare positioning and channel options",
    "evidence": "Segmentation; defend a synthetic experiment",
    "environment": "Aggregated campaign sandbox",
    "prohibition": "Plan names baseline, KPI and stop rule; no ad buys",
    "oversight": "Marketing director; disclose channel commissions"
  },
  {
    "code": "M2",
    "name": "Artist Brand Development",
    "mode": "human-plus-tool",
    "competency": "Translate artist direction into visual and editorial rules",
    "evidence": "Design literacy; adapt one approved concept to three formats",
    "environment": "Mood board and style kit",
    "prohibition": "Accessible examples with source log; no likeness release",
    "oversight": "Artist principal; disclose brand ties"
  },
  {
    "code": "M3",
    "name": "Campaign Manager",
    "mode": "human-plus-tool",
    "competency": "Coordinate assets, reviews and rollout calendar",
    "evidence": "Dependency management; reschedule a rejected asset",
    "environment": "Campaign board",
    "prohibition": "All slots have owner and approval state; no live posts",
    "oversight": "Marketing lead; separate buyer and reviewer"
  },
  {
    "code": "M4",
    "name": "Audience Research",
    "mode": "supervised",
    "competency": "Analyze consented aggregate preferences",
    "evidence": "Survey design; identify sampling bias in test responses",
    "environment": "Deidentified tables",
    "prohibition": "Methods memo includes uncertainty and suppression; no profiling individuals",
    "oversight": "Research lead; declare sponsor bias"
  },
  {
    "code": "M5",
    "name": "Music Market Analyst",
    "mode": "ai-icv",
    "competency": "Compare market patterns and alternatives",
    "evidence": "Cohort reasoning; correct a denominator trap",
    "environment": "Synthetic trend workbook",
    "prohibition": "Reproducible comparison with caveats; no investment advice",
    "oversight": "Insights lead; disclose vendor incentives"
  },
  {
    "code": "M6",
    "name": "Partnership Development",
    "mode": "human",
    "competency": "Screen collaborations and draft options",
    "evidence": "Fit and diligence; identify exclusivity conflict",
    "environment": "Partner register",
    "prohibition": "Nonbinding shortlist with conflict notes; no outreach or signature",
    "oversight": "Commercial lead; related-party recusal"
  },
  {
    "code": "T1",
    "name": "Catalog Intelligence",
    "mode": "supervised",
    "competency": "Propose duplicate clusters and missing relationships",
    "evidence": "Entity resolution; score a labeled collision set",
    "environment": "Catalog projection",
    "prohibition": "Candidate pairs with precision and recall; no merges",
    "oversight": "Data steward; exclude self-approved changes"
  },
  {
    "code": "T2",
    "name": "Music Data Analyst",
    "mode": "human-plus-tool",
    "competency": "Compute usage indicators and reconcile totals",
    "evidence": "Query design; reproduce an aggregate with late events",
    "environment": "Read-only analytical sandbox",
    "prohibition": "Versioned query and reconciled counts; no raw identities",
    "oversight": "Analytics lead; independent metric review"
  },
  {
    "code": "T3",
    "name": "Audio Quality Control",
    "mode": "software",
    "competency": "Check decode, channels, level and truncation",
    "evidence": "DSP rules; catch bad WAV and clipped fixtures",
    "environment": "PCM inspector and meters",
    "prohibition": "Per-version results tied to thresholds; no rights waiver",
    "oversight": "QC engineer; independent threshold review"
  },
  {
    "code": "T4",
    "name": "Distribution Operations",
    "mode": "human-plus-tool",
    "competency": "Prepare delivery messages and triage acknowledgements",
    "evidence": "Release metadata mapping; handle a duplicate rejection",
    "environment": "Offline ERN validator",
    "prohibition": "Dry-run manifest matches scope and version; no transmission",
    "oversight": "Distribution lead; disallow producer self-release"
  },
  {
    "code": "T5",
    "name": "Music Discovery Research",
    "mode": "ai-icv",
    "competency": "Evaluate catalog groupings and discovery relevance",
    "evidence": "Ranking evaluation; identify exposure bias on seeded data",
    "environment": "Offline relevance set",
    "prohibition": "Ranked rationale and diversity comparison; no paid placement",
    "oversight": "Editorial lead; disclose label interests"
  },
  {
    "code": "T6",
    "name": "Streaming Operations",
    "mode": "human-plus-tool",
    "competency": "Observe stalls, ranges and denied playback",
    "evidence": "HTTP diagnosis; isolate simulated range failure",
    "environment": "Local traces and player harness",
    "prohibition": "Incident timeline with reproduction; no policy override",
    "oversight": "Service owner; separate incident closure"
  },
  {
    "code": "V1",
    "name": "3D Environment Designer",
    "mode": "human-plus-tool",
    "competency": "Plan navigable spaces and sightlines",
    "evidence": "Scale and composition; block out an accessible room",
    "environment": "Scene editor",
    "prohibition": "Blockout plus keyboard-equivalent route; no publication",
    "oversight": "Art director; disclose asset vendor"
  },
  {
    "code": "V2",
    "name": "3D Artist",
    "mode": "human-plus-tool",
    "competency": "Model, texture and optimize objects",
    "evidence": "Topology and UV mapping; supply two detail levels",
    "environment": "DCC modeller and glTF viewer",
    "prohibition": "Portable mesh within texture budget; no unlicensed imports",
    "oversight": "Asset lead; independent license check"
  },
  {
    "code": "V3",
    "name": "Technical Artist",
    "mode": "human-plus-tool",
    "competency": "Build shader and asset validation workflows",
    "evidence": "Color pipelines; diagnose a mobile shader failure",
    "environment": "Material editor and validator",
    "prohibition": "Portable material with tested fallback; no runtime code injection",
    "oversight": "Rendering lead; separate validation author"
  },
  {
    "code": "V4",
    "name": "Character and Animation Specialist",
    "mode": "human-plus-tool",
    "competency": "Rig original characters and author movement",
    "evidence": "Rigging and timing; test a loop and reduced-motion pose",
    "environment": "Rig editor and timeline",
    "prohibition": "Clean deformation and motion consent record; no unauthorized likeness",
    "oversight": "Animation lead; independent performer consent check"
  },
  {
    "code": "V5",
    "name": "Virtual Production Designer",
    "mode": "human-plus-tool",
    "competency": "Align virtual camera, set and shot continuity",
    "evidence": "Camera calibration; match two test plates",
    "environment": "Previsualization stage",
    "prohibition": "Shot package with transform and timecode; no filming clearance",
    "oversight": "Director; disclose stage supplier"
  },
  {
    "code": "V6",
    "name": "Stage and Venue Designer",
    "mode": "human",
    "competency": "Plan virtual stage layout, audience views and cues",
    "evidence": "Spatial design; validate occlusion from multiple seats",
    "environment": "Venue CAD and cue sheet",
    "prohibition": "Sightline report with safe visual alternative; no physical rig certification",
    "oversight": "Event producer; external safety referral for physical work"
  },
  {
    "code": "V7",
    "name": "Spatial Audio Production Specialist",
    "mode": "human-plus-tool",
    "competency": "Place audio objects and check stereo translation",
    "evidence": "Localization and fold-down; compare binaural and stereo fixtures",
    "environment": "Spatial workstation and headphones",
    "prohibition": "Position map and listening notes with stereo fallback; no new use grant",
    "oversight": "Audio lead; independent listening panel"
  },
  {
    "code": "V8",
    "name": "Real-time Rendering Specialist",
    "mode": "human-plus-tool",
    "competency": "Profile frames and implement scalable rendering",
    "evidence": "GPU resource control; reproduce context loss and recovery",
    "environment": "Browser profiler and test scenes",
    "prohibition": "Frame-time trace and verified 2D fallback; no permission changes",
    "oversight": "Engineering lead; independent device test"
  }
];
