---
name: projectmind
description: >-
  Retrieves persistent project architecture, module context, and dependency impact
  through ProjectMind MCP tools, and synchronizes project memory after code edits.
  Use for tasks involving this repository's architecture, modules, APIs, database
  models, planning, debugging, or code changes. Skip for general questions unrelated
  to the repository.
---
# ProjectMind — Automatic Project Intelligence Skill

Prefer ProjectMind's MCP tools over scanning the whole repository or guessing from stale memory.
Clients may namespace tool names (for example `projectmind_get_relevant_context`,
`mcp__projectmind__get_relevant_context`, or `tools.projectmind.get_relevant_context`).

## Workflow

1. **Check state**: Call `get_project_status` (or `get_project_overview`) to check whether memory exists and is fresh.
2. **Initialize when needed**: If `initialized` is false, call `initialize_project`:
   - existing codebase: `mode: "existing"`
   - new project from a specification: `mode: "prompt"` with `promptText`
3. **Retrieve before planning or coding**: Call `get_relevant_context` with a concrete `taskDescription` and optional `targetFiles` or `targetModules`. Use `search_project_knowledge` for targeted lookups and `get_module_context` for a specific module. If the context reports staleness, call `sync_changed_files` before editing.
4. **Check impact before shared edits**: Call `analyze_change_impact` with `targets` when changing shared modules, schemas, or APIs. Use `find_dependencies` or `find_dependents` when you need the surrounding graph.
5. **Sync after edits**: Call `sync_changed_files` after adding, modifying, renaming, or deleting files. Call `record_architectural_decision` when you establish a lasting architectural choice.
6. **Skip unrelated work**: For general questions unrelated to this repository, do not call ProjectMind tools.

Treat verified memory as evidence and planned or unverified records as intent, not proof that code exists.
