# Changelog

## 0.1.1

- **feat:** Add explicit MCP `ToolAnnotations` (`title`, `readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`) across all 7 tools (`describe_schema`, `list_templates`, `get_template`, `validate_document`, `render_pdf`, `render_page_png`, `save_template`), dynamically setting `openWorldHint` on render tools when `APW_PDF_ALLOW_REMOTE_IMAGES` is configured.
- **feat:** Add JSON Schema parameter descriptions on all 7 tools and implement `resources/list` for `apw-pdf://templates/{name}`.
- **fix:** Return `SCHEMA_INVALID` instead of `INTERNAL_ERROR` / raw `ENOENT` for missing or malformed saved templates and out-of-range page numbers in `render_page_png`.
- **security:** Upgrade `zod` to `^4.6.6` (`4.6.7`) to address `GHSA-mrhx-c7xc-m3w5`, update `vitest` to `^4.1.12`, and apply `pnpm.overrides` for transitive `hono`, `@hono/node-server`, and `cross-spawn` advisories.
