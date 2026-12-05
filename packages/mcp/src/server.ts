import fs from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { ApwPdfError, parseDocument, type TemplateDef } from '@apw-pdf/core'
import { createRenderer } from '@apw-pdf/node'
import { rasterizePage } from '@apw-pdf/raster'
import { templates as builtinTemplates } from '@apw-pdf/templates'
import {
  PathNotAllowedError,
  resolveInside,
  validatePdfFileName,
  validateTemplateName,
} from './paths.js'
import {
  STANDARDS_SECTION,
  formatToolError,
  getSchemaGuide,
} from './tools.js'

export interface ServerOptions {
  outputDir: string
  templateDir?: string
  imageBaseDir?: string | null
  allowRemoteImages?: string[]
}

const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const

interface SavedTemplateRecord {
  name: string
  description: string
  document: unknown
  dataSchema: object
  example: unknown
}

interface TemplateListEntry {
  name: string
  description: string
  source: 'builtin' | 'saved'
}

interface TemplatePayload {
  template: unknown
  dataSchema: object
  example: unknown
}

async function readSavedTemplate(
  templateDir: string,
  name: string,
): Promise<SavedTemplateRecord> {
  validateTemplateName(name)
  const filePath = resolveInside(templateDir, `${name}.json`)
  let raw: string
  try {
    raw = await fs.readFile(filePath, 'utf8')
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
      throw new ApwPdfError('SCHEMA_INVALID', `Unknown template: ${name}`, {
        path: 'name',
      })
    }
    throw err
  }
  let parsed: Record<string, unknown>
  try {
    parsed = JSON.parse(raw) as Record<string, unknown>
  } catch {
    throw new ApwPdfError(
      'SCHEMA_INVALID',
      `Saved template "${name}" contains invalid JSON`,
      { path: 'name' },
    )
  }
  if (parsed && typeof parsed === 'object' && 'document' in parsed) {
    return {
      name,
      description:
        typeof parsed.description === 'string'
          ? parsed.description
          : `Saved template ${name}`,
      document: parsed.document,
      dataSchema:
        parsed.dataSchema && typeof parsed.dataSchema === 'object'
          ? parsed.dataSchema
          : {},
      example: parsed.example ?? {},
    }
  }
  return {
    name,
    description: `Saved template ${name}`,
    document: parsed,
    dataSchema: {},
    example: {},
  }
}

async function listAllTemplates(
  templateDir?: string,
): Promise<TemplateListEntry[]> {
  const result: TemplateListEntry[] = Object.values(builtinTemplates).map(
    (tpl) => ({
      name: tpl.name,
      description: tpl.description,
      source: 'builtin',
    }),
  )

  if (templateDir) {
    try {
      const entries = await fs.readdir(templateDir)
      for (const entry of entries) {
        if (!entry.endsWith('.json')) continue
        const baseName = entry.slice(0, -5)
        try {
          const saved = await readSavedTemplate(templateDir, baseName)
          result.push({
            name: saved.name,
            description: saved.description,
            source: 'saved',
          })
        } catch {
          // ignore malformed files
        }
      }
    } catch {
      // templateDir may not exist yet
    }
  }

  return result
}

async function loadTemplateRecord(
  name: string,
  templateDir?: string,
): Promise<{
  payload: TemplatePayload
  resourceBody: unknown
}> {
  const builtin = Object.hasOwn(builtinTemplates, name)
    ? (builtinTemplates as Record<string, TemplateDef | undefined>)[name]
    : undefined
  if (builtin) {
    return {
      payload: {
        template: builtin.document,
        dataSchema: builtin.dataSchema,
        example: builtin.example,
      },
      resourceBody: builtin,
    }
  }
  if (templateDir) {
    const saved = await readSavedTemplate(templateDir, name)
    return {
      payload: {
        template: saved.document,
        dataSchema: saved.dataSchema,
        example: saved.example,
      },
      resourceBody: saved,
    }
  }
  throw new ApwPdfError('SCHEMA_INVALID', `Unknown template: ${name}`, {
    path: 'name',
  })
}

export async function createServer(opts: ServerOptions): Promise<McpServer> {
  const renderer = await createRenderer({
    imageBaseDir: opts.imageBaseDir ?? null,
    allowRemoteImages: opts.allowRemoteImages,
  })

  const openWorld = (opts.allowRemoteImages?.length ?? 0) > 0

  const server = new McpServer({
    name: '@apw-pdf/mcp',
    version: '0.1.1',
  })

  async function resolveTargetTemplate(
    template: unknown,
    templateName?: string,
  ): Promise<unknown> {
    if (template !== undefined) {
      return template
    }
    if (!templateName) {
      throw new ApwPdfError(
        'SCHEMA_INVALID',
        'Either template or templateName is required',
        { path: 'templateName' },
      )
    }
    const builtin = Object.hasOwn(builtinTemplates, templateName)
      ? (builtinTemplates as Record<string, TemplateDef | undefined>)[
          templateName
        ]
      : undefined
    if (builtin) {
      // Resolved by name in the renderer so template build() options apply.
      return templateName
    }
    if (opts.templateDir) {
      const saved = await readSavedTemplate(opts.templateDir, templateName)
      return saved.document
    }
    throw new ApwPdfError(
      'SCHEMA_INVALID',
      `Unknown template: ${templateName}`,
      { path: 'templateName' },
    )
  }

  // 1. describe_schema
  server.registerTool(
    'describe_schema',
    {
      title: 'Describe PDF Schema',
      description:
        'Describe the APW PDF document JSON schema, inline runs, filters, and Thai government document standards.',
      inputSchema: {
        topic: z
          .enum(['blocks', 'inline', 'filters', 'standards'])
          .optional()
          .describe('Optional section to return; omits to return the full guide.'),
      },
      annotations: {
        title: 'Describe PDF Schema',
        ...READ_ONLY_ANNOTATIONS,
      },
    },
    async ({ topic }) => ({
      content: [
        {
          type: 'text',
          text: getSchemaGuide(topic),
        },
      ],
    }),
  )

  // 2. list_templates
  server.registerTool(
    'list_templates',
    {
      title: 'List Templates',
      description: 'List all builtin and saved templates.',
      inputSchema: {},
      annotations: {
        title: 'List Templates',
        ...READ_ONLY_ANNOTATIONS,
      },
    },
    async () => {
      const result = await listAllTemplates(opts.templateDir)
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(result),
          },
        ],
      }
    },
  )

  // 3. get_template
  server.registerTool(
    'get_template',
    {
      title: 'Get Template',
      description:
        'Get a builtin or saved template definition, its dataSchema, and example data.',
      inputSchema: {
        name: z
          .string()
          .describe('Template name (builtin or saved in APW_PDF_TEMPLATE_DIR).'),
      },
      annotations: {
        title: 'Get Template',
        ...READ_ONLY_ANNOTATIONS,
      },
    },
    async ({ name }) => {
      try {
        const { payload } = await loadTemplateRecord(name, opts.templateDir)
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(payload),
            },
          ],
        }
      } catch (err) {
        return formatToolError(err)
      }
    },
  )

  // 4. validate_document
  server.registerTool(
    'validate_document',
    {
      title: 'Validate Document',
      description: 'Validate a document or template name against input data.',
      inputSchema: {
        template: z
          .unknown()
          .optional()
          .describe('Inline APW PDF document JSON object (provide either template or templateName).'),
        templateName: z
          .string()
          .optional()
          .describe('Name of a builtin or saved template (provide either template or templateName).'),
        data: z
          .unknown()
          .describe('Input data object bound into template {{expressions}}.'),
      },
      annotations: {
        title: 'Validate Document',
        ...READ_ONLY_ANNOTATIONS,
      },
    },
    async ({ template, templateName, data }) => {
      try {
        const doc = await resolveTargetTemplate(template, templateName)
        const validation = renderer.validate(doc, data)
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(validation),
            },
          ],
        }
      } catch (err) {
        return formatToolError(err)
      }
    },
  )

  // 5. render_pdf
  server.registerTool(
    'render_pdf',
    {
      title: 'Render PDF to File',
      description:
        'Render a document or template with data to a PDF file inside APW_PDF_OUTPUT_DIR (may overwrite an existing file with the same fileName).',
      inputSchema: {
        template: z
          .unknown()
          .optional()
          .describe('Inline APW PDF document JSON object (provide either template or templateName).'),
        templateName: z
          .string()
          .optional()
          .describe('Name of a builtin or saved template (provide either template or templateName).'),
        data: z
          .unknown()
          .describe('Input data object bound into template {{expressions}}.'),
        fileName: z
          .string()
          .optional()
          .describe('Output PDF filename inside APW_PDF_OUTPUT_DIR (must end with .pdf; defaults to a timestamped name).'),
      },
      annotations: {
        title: 'Render PDF to File',
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: openWorld,
      },
    },
    async ({ template, templateName, data, fileName }) => {
      try {
        const safeName = validatePdfFileName(
          fileName ?? `${templateName ?? 'document'}-${Date.now()}.pdf`,
        )
        const targetPath = resolveInside(opts.outputDir, safeName)
        const doc = await resolveTargetTemplate(template, templateName)
        await fs.mkdir(opts.outputDir, { recursive: true })
        const { pageCount, warnings } = await renderer.renderToFile(
          doc,
          data,
          targetPath,
        )
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                path: targetPath,
                pageCount,
                warnings,
              }),
            },
          ],
        }
      } catch (err) {
        return formatToolError(err)
      }
    },
  )

  // 6. render_page_png
  server.registerTool(
    'render_page_png',
    {
      title: 'Render Page Preview (PNG)',
      description:
        'Render a specific page of a document or template to PNG (up to 200 DPI) for visual inspection.',
      inputSchema: {
        template: z
          .unknown()
          .optional()
          .describe('Inline APW PDF document JSON object (provide either template or templateName).'),
        templateName: z
          .string()
          .optional()
          .describe('Name of a builtin or saved template (provide either template or templateName).'),
        data: z
          .unknown()
          .describe('Input data object bound into template {{expressions}}.'),
        page: z
          .number()
          .int()
          .min(1)
          .optional()
          .describe('1-based page number to rasterize (defaults to 1).'),
        dpi: z
          .number()
          .min(36)
          .max(200)
          .optional()
          .describe('Rasterization DPI between 36 and 200 (defaults to 150).'),
      },
      annotations: {
        title: 'Render Page Preview (PNG)',
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: openWorld,
      },
    },
    async ({ template, templateName, data, page, dpi }) => {
      try {
        const doc = await resolveTargetTemplate(template, templateName)
        const pdfBytes = await renderer.render(doc, data)
        let pngBytes: Uint8Array
        try {
          pngBytes = await rasterizePage(pdfBytes, page ?? 1, {
            dpi: dpi ?? 150,
          })
        } catch (err) {
          if (err instanceof RangeError) {
            throw new ApwPdfError('SCHEMA_INVALID', err.message, {
              path: 'page',
            })
          }
          throw err
        }
        return {
          content: [
            {
              type: 'image',
              mimeType: 'image/png',
              data: Buffer.from(pngBytes).toString('base64'),
            },
          ],
        }
      } catch (err) {
        return formatToolError(err)
      }
    },
  )

  // 7. save_template
  server.registerTool(
    'save_template',
    {
      title: 'Save Custom Template',
      description:
        'Validate and save a custom JSON template into APW_PDF_TEMPLATE_DIR (can replace an existing template when overwrite is true).',
      inputSchema: {
        name: z
          .string()
          .describe('Template name (1-64 lowercase alphanumeric or hyphen characters).'),
        template: z
          .unknown()
          .describe('APW PDF document JSON definition to validate and save.'),
        description: z
          .string()
          .optional()
          .describe('Human-readable description for the saved template.'),
        dataSchema: z
          .record(z.string(), z.unknown())
          .optional()
          .describe('Optional JSON Schema describing the expected input data.'),
        example: z
          .unknown()
          .optional()
          .describe('Optional example data object for the template.'),
        overwrite: z
          .boolean()
          .optional()
          .describe('Set true to replace an existing saved template with the same name.'),
      },
      annotations: {
        title: 'Save Custom Template',
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ name, template, description, dataSchema, example, overwrite }) => {
      try {
        if (!opts.templateDir) {
          throw new PathNotAllowedError('APW_PDF_TEMPLATE_DIR is not configured')
        }
        validateTemplateName(name)
        if (Object.hasOwn(builtinTemplates, name)) {
          throw new ApwPdfError(
            'SCHEMA_INVALID',
            `Cannot overwrite builtin template "${name}"`,
            { path: 'name' },
          )
        }
        const parsedDoc = parseDocument(template)
        const payload = JSON.stringify(
          {
            name,
            description: description ?? `Saved template ${name}`,
            document: parsedDoc,
            dataSchema: dataSchema ?? {},
            example: example ?? {},
          },
          null,
          2,
        )
        if (Buffer.byteLength(payload, 'utf8') > 1024 * 1024) {
          throw new ApwPdfError(
            'LIMIT_EXCEEDED',
            'Saved template payload exceeds 1 MB limit',
          )
        }
        const targetPath = resolveInside(opts.templateDir, `${name}.json`)
        await fs.mkdir(opts.templateDir, { recursive: true })
        try {
          await fs.writeFile(targetPath, payload, {
            encoding: 'utf8',
            flag: overwrite ? 'w' : 'wx',
          })
        } catch (err: any) {
          if (err && err.code === 'EEXIST') {
            throw new ApwPdfError(
              'SCHEMA_INVALID',
              `Template "${name}" already exists (pass overwrite: true to replace)`,
              { path: 'name' },
            )
          }
          throw err
        }
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({ path: targetPath }),
            },
          ],
        }
      } catch (err) {
        return formatToolError(err)
      }
    },
  )

  // Resource 1: apw-pdf://standards
  server.registerResource(
    'standards',
    'apw-pdf://standards',
    {
      description: 'Thai government document layout standards (§3)',
      mimeType: 'text/markdown',
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: 'text/markdown',
          text: STANDARDS_SECTION,
        },
      ],
    }),
  )

  // Resource 2: apw-pdf://templates/{name}
  server.registerResource(
    'template',
    new ResourceTemplate('apw-pdf://templates/{name}', {
      list: async () => {
        const templates = await listAllTemplates(opts.templateDir)
        return {
          resources: templates.map((tpl) => ({
            uri: `apw-pdf://templates/${tpl.name}`,
            name: tpl.name,
            description: tpl.description,
            mimeType: 'application/json',
          })),
        }
      },
    }),
    {
      description: 'Template JSON definition by name',
      mimeType: 'application/json',
    },
    async (uri, variables) => {
      const name = String(variables.name ?? '')
      const { resourceBody } = await loadTemplateRecord(name, opts.templateDir)
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify(resourceBody, null, 2),
          },
        ],
      }
    },
  )

  return server
}

export function resolveServerOptionsFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): ServerOptions {
  const outputDir = env.APW_PDF_OUTPUT_DIR?.trim()
  if (!outputDir) {
    throw new Error('APW_PDF_OUTPUT_DIR environment variable is required')
  }
  const templateDir = env.APW_PDF_TEMPLATE_DIR?.trim() || undefined
  const imageBaseDir = env.APW_PDF_IMAGE_BASE_DIR?.trim() || undefined
  const allowRemoteImages = env.APW_PDF_ALLOW_REMOTE_IMAGES
    ? env.APW_PDF_ALLOW_REMOTE_IMAGES.split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : undefined

  return {
    outputDir: path.resolve(outputDir),
    templateDir: templateDir ? path.resolve(templateDir) : undefined,
    imageBaseDir: imageBaseDir ? path.resolve(imageBaseDir) : null,
    allowRemoteImages,
  }
}

export async function runStdioServer(
  env: NodeJS.ProcessEnv = process.env,
): Promise<McpServer> {
  const server = await createServer(resolveServerOptionsFromEnv(env))
  const transport = new StdioServerTransport()
  await server.connect(transport)
  return server
}
