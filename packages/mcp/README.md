# @apw-pdf/mcp

Model Context Protocol (MCP) server exposing `@apw-pdf` to MCP-compatible AI assistants (Claude Desktop, Claude Code, etc.). Lets an assistant list templates, inspect schemas, validate documents, render PDFs, preview pages as PNG, and save custom templates.

## Installation

Run directly via `npx` once published:

```bash
npx -y @apw-pdf/mcp
```

Or install into a project:

```bash
pnpm add @apw-pdf/mcp
```

## Minimal Usage (Claude Desktop / Claude Code Config)

```json
{
  "mcpServers": {
    "apw-pdf": {
      "command": "npx",
      "args": ["-y", "@apw-pdf/mcp"],
      "env": {
        "APW_PDF_OUTPUT_DIR": "D:/pdfs",
        "APW_PDF_TEMPLATE_DIR": "D:/templates"
      }
    }
  }
}
```

- `APW_PDF_OUTPUT_DIR` *(required)*: Directory where `render_pdf` may write output `.pdf` files.
- `APW_PDF_TEMPLATE_DIR` *(optional)*: Directory for custom `.json` templates (required to use `save_template`).
- `APW_PDF_IMAGE_BASE_DIR` *(optional)*: Base directory for resolving relative local image paths.
- `APW_PDF_ALLOW_REMOTE_IMAGES` *(optional)*: Comma-separated list of allowed remote image hostnames. When non-empty, `render_pdf` and `render_page_png` advertise `openWorldHint: true`.

## Exposed Tools

- `describe_schema` — Describe the APW PDF document JSON schema, inline runs, filters, and Thai government document standards.
- `list_templates` — List all built-in and saved templates.
- `get_template` — Get a built-in or saved template definition, its `dataSchema`, and example data.
- `validate_document` — Validate a document or template name against input data.
- `render_pdf` — Render a document or template with data to a PDF file inside `APW_PDF_OUTPUT_DIR` (may overwrite an existing file with the same `fileName`).
- `render_page_png` — Render a specific page of a document or template to PNG (up to 200 DPI) for visual inspection.
- `save_template` — Validate and save a custom JSON template into `APW_PDF_TEMPLATE_DIR` (can replace an existing template when `overwrite` is `true`).

## Tool Safety Annotations

All 7 tools declare the 4 standard MCP boolean hint annotations (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`):

| Tool | `readOnlyHint` | `destructiveHint` | `idempotentHint` | `openWorldHint` | Notes |
|---|---|---|---|---|---|
| `describe_schema` | `true` | `false` | `true` | `false` | Static schema & standards guide |
| `list_templates` | `true` | `false` | `true` | `false` | Reads template directory only |
| `get_template` | `true` | `false` | `true` | `false` | Reads single template only |
| `validate_document` | `true` | `false` | `true` | `false` | Pure in-memory validation |
| `render_page_png` | `true` | `false` | `true` | `false` / `true`* | Returns base64 PNG in memory without writing to disk |
| `render_pdf` | `false` | `true` | `false` | `false` / `true`* | Writes `.pdf` to `APW_PDF_OUTPUT_DIR`; can overwrite same `fileName` or create timestamped files |
| `save_template` | `false` | `true` | `true` | `false` | Writes `.json` to `APW_PDF_TEMPLATE_DIR`; replaces existing template when `overwrite: true` |

*\*`openWorldHint` is `false` by default and becomes `true` for `render_pdf` and `render_page_png` only when `APW_PDF_ALLOW_REMOTE_IMAGES` is configured.*

## Documentation

See the [main repository README](https://github.com/swd72/apw-pdf-engin#readme) for full documentation.

## License

MIT
