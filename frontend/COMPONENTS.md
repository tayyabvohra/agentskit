# COMPONENTS

Check here before building a new screen. Reuse what exists. When you add a component, add one line to this file.

## Rules

1. Read this list first, then write code. Do not re-read or rewrite old files.
2. Checks run in code (`tableChecks.jsx` and `frameworks/*.json`). No AI calls for them.
3. Table data is never saved and never sent to AI. The token travels only in headers and is never stored.
4. Quality never runs by itself. Always ask the user first.
5. Screen components must not hard-code "Databricks". That word belongs only in `app/agents/<technology>/`.

## Theme

Dark teal `#0F5E55`, accent `#0F766E`, page `#F2F8F6`, border `#D3E5DF`, text `#0B3B34` and `#4C6B64`, amber `#9A5B0B`. Icons from `@tabler/icons-react`.

## Small parts (`components/ProjectParts.jsx`)

| Name | Purpose |
| --- | --- |
| `CARD`, `BTN_PRIMARY`, `BTN_OUTLINE` | Card and button styles |
| `Section {title}` | A titled block |
| `Row {label, value}` | A label and value line |
| `Tags {tags}`, `Notes {notes}` | Tags and notes |
| `Loading {text}`, `ErrorBox {message, onRetry}`, `EmptyNote {text}`, `Spinner` | State displays |
| `VerdictBox`, `GovBox {findings}`, `Bar {value}` | Verdict and progress |
| `fmt`, `plural`, `percent`, `typeLabel`, `stamp` | Small helpers |

## Journey (`components/JourneyParts.jsx`)

| Name | Purpose |
| --- | --- |
| `Progress {step, ready, onGo}` | Check, Results, Report steps |
| `AskCard {title, text, onCheck, onSkip}` | Ask "Check quality" or "Not now" |
| `SkippedNote {onCheck}` | Note shown after skipping |
| `Pill {tone, children, title}` | Small status tag |
| `ListRow {title, meta, pill, tone, selected, onClick}` | One row in a list |
| `MasterDetail`, `DetailPanel`, `FactRows` | List on the left, detail on the right |
| `ChecksCard`, `GlanceCard`, `ToggleRow` | Quality results |

## Checks

| Name | Where | Purpose |
| --- | --- | --- |
| `CheckList {rows, counts}` | `components/Regulations.jsx` | Counts card and status list (Look, OK, By hand). Used by Security and Regulations |
| `Regulations {data, quality}` | `components/Regulations.jsx` | Pick a regulation and see its checks |
| `securityChecks(data)` | `tableChecks.jsx` | Rows for the Security tab |
| `evaluateFramework(framework, data, quality)` | `tableChecks.jsx` | Runs the checks of one regulation |
| `personalColumns(columns)` | `tableChecks.jsx` | Finds possible personal data by column name |
| `REGULATIONS` | `frameworks/regulations.json` | All regulations and their controls |

To add a regulation, add one pack to `regulations.json`. No code change is needed. Check types: `personal`, `described`, `tabledesc`, `owner`, `access`, `classified`, `tag`, `fresh`, `naming`, `quality`, `hand`.

## Page

| Name | Purpose |
| --- | --- |
| `ProjectPage` | `TableList` on the left, `TablePanel` on the right |
| `TableList` | Table list, "Check all", search |
| `TablePanel` | Tabs: Quality, Metadata, Governance, Security, Preview |
| `QualityWizard`, `QualityReport`, `QualityFindings` | Quality journey, report, findings |
| `PreviewTable {columns, rows}` | First rows of a table |
| `Sidebar` | Projects and tables list |

## Data (hooks and api)

| Name | Purpose |
| --- | --- |
| `useProjects` | Projects and their tables |
| `useTableData` | Quality, details and preview per table. Key: `catalog.schema.table` |
| `api.jsx` | Fetchers that call the backend. They never throw |
| `qualityJourney.jsx` | `findingsOf`, `cleanQuality`, `reportMarkdown` |