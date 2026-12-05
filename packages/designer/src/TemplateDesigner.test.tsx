// @vitest-environment jsdom
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  act,
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from '@testing-library/react'
import type { DocumentDef } from '@apw-pdf/core'
import { TemplateDesigner, type TemplateRecord } from './index.js'

const providerSpy = vi.hoisted(() => vi.fn())

vi.mock('@apw-pdf/react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@apw-pdf/react')>()
  return {
    ...actual,
    ApwPdfProvider: (props: {
      children: React.ReactNode
      assets?: Record<string, string>
    }) => {
      providerSpy(props)
      return <div data-testid="apw-pdf-provider">{props.children}</div>
    },
    PdfPreview: () => <div data-testid="pdf-preview-stub" />,
    PdfDownloadButton: ({ children }: { children: React.ReactNode }) => (
      <button type="button">{children}</button>
    ),
  }
})

function makeDoc(text: string): DocumentDef {
  return {
    version: 1,
    page: {
      size: 'A4',
      margin: { top: '2cm', bottom: '2cm', left: '3cm', right: '2cm' },
    },
    font: { family: 'THSarabunNew', size: '16pt' },
    blocks: [{ type: 'paragraph', text }],
  }
}

function makeRecord(overrides?: Partial<TemplateRecord>): TemplateRecord {
  return {
    name: 'pr-memo',
    description: 'Initial memo description',
    document: makeDoc('Hello {{title}}'),
    dataSchema: {},
    example: { title: 'World' },
    ...overrides,
  }
}

describe('TemplateDesigner', () => {
  beforeEach(() => {
    providerSpy.mockClear()
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    )
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('renders value document and calls onSave with buildSaveRecord output', async () => {
    const value = makeRecord()
    const onSave = vi.fn(async () => {})

    render(
      <TemplateDesigner
        value={value}
        onSave={onSave}
        fontBaseUrl="/fonts"
        wasmUrl="/harfbuzz-subset.wasm"
      />,
    )

    // Edit description
    const descInput = screen.getByLabelText('คำอธิบายเทมเพลต')
    fireEvent.change(descInput, { target: { value: 'Updated memo description' } })

    // Edit block text in Visual mode
    fireEvent.click(screen.getByRole('treeitem'))
    const textInput = screen.getByDisplayValue('Hello {{title}}')
    fireEvent.change(textInput, { target: { value: 'Edited {{title}}' } })

    fireEvent.click(screen.getByRole('button', { name: 'บันทึก' }))

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    const saved = onSave.mock.calls[0]![0]
    expect(saved.name).toBe(value.name)
    expect(saved.description).toBe('Updated memo description')
    expect(saved.document).toEqual(makeDoc('Edited {{title}}'))
  })

  it('onSave rejection shows error and keeps dirty', async () => {
    const value = makeRecord()
    const onSave = vi.fn(async () => {
      throw new Error('boom')
    })
    const onDirtyChange = vi.fn()

    render(
      <TemplateDesigner
        value={value}
        onSave={onSave}
        onDirtyChange={onDirtyChange}
        fontBaseUrl="/fonts"
        wasmUrl="/harfbuzz-subset.wasm"
      />,
    )

    const descInput = screen.getByLabelText('คำอธิบายเทมเพลต')
    fireEvent.change(descInput, { target: { value: 'Changed' } })

    fireEvent.click(screen.getByRole('button', { name: 'บันทึก' }))

    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toContain('boom')
    })
    const calls = onDirtyChange.mock.calls
    expect(calls.length).toBeGreaterThan(0)
    expect(calls[calls.length - 1]![0]).toBe(true)
  })

  it('invalid JSON blocks save', async () => {
    const value = makeRecord()
    const onSave = vi.fn(async () => {})

    render(
      <TemplateDesigner
        value={value}
        onSave={onSave}
        fontBaseUrl="/fonts"
        wasmUrl="/harfbuzz-subset.wasm"
      />,
    )

    fireEvent.click(screen.getByRole('tab', { name: 'JSON' }))
    const pane = screen.getByTestId('json-editor-pane') as any
    const view = pane._cmView
    act(() => {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: '{' },
      })
    })

    fireEvent.click(screen.getByRole('button', { name: 'บันทึก' }))

    await waitFor(() => {
      const items = document.querySelectorAll('.warnings-strip__list li')
      expect(items.length).toBeGreaterThan(0)
    })
    expect(onSave).not.toHaveBeenCalled()
  })

  it('new value resets editor and history', async () => {
    const value1 = makeRecord({
      name: 'tpl-1',
      document: makeDoc('Doc One'),
    })
    const value2 = makeRecord({
      name: 'tpl-2',
      document: makeDoc('Doc Two'),
    })
    const onSave = vi.fn(async () => {})

    const { rerender } = render(
      <TemplateDesigner
        value={value1}
        onSave={onSave}
        fontBaseUrl="/fonts"
        wasmUrl="/harfbuzz-subset.wasm"
      />,
    )

    // Edit doc1 to push undo history
    fireEvent.click(screen.getByRole('treeitem'))
    fireEvent.change(screen.getByDisplayValue('Doc One'), {
      target: { value: 'Doc One Edited' },
    })

    // Switch to value2
    rerender(
      <TemplateDesigner
        value={value2}
        onSave={onSave}
        fontBaseUrl="/fonts"
        wasmUrl="/harfbuzz-subset.wasm"
      />,
    )

    // Blur input if focused so window Ctrl+Z is handled, then press Ctrl+Z
    ;(document.activeElement as HTMLElement | null)?.blur?.()
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true })

    fireEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(onSave.mock.calls[0]![0].name).toBe('tpl-2')
    expect(onSave.mock.calls[0]![0].document).toEqual(value2.document)
  })

  it('readOnlyName disables name input', () => {
    render(
      <TemplateDesigner
        value={makeRecord()}
        onSave={async () => {}}
        readOnlyName={true}
        fontBaseUrl="/fonts"
        wasmUrl="/harfbuzz-subset.wasm"
      />,
    )

    const nameInput = screen.getByLabelText('ชื่อเทมเพลต') as HTMLInputElement
    expect(nameInput.disabled || nameInput.readOnly).toBe(true)
  })

  it('keeps host dataSchema', async () => {
    const hostSchema = {
      type: 'object',
      properties: { x: { type: 'string' } },
    }
    const value = makeRecord({ dataSchema: hostSchema })
    const onSave = vi.fn(async () => {})

    render(
      <TemplateDesigner
        value={value}
        onSave={onSave}
        fontBaseUrl="/fonts"
        wasmUrl="/harfbuzz-subset.wasm"
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'บันทึก' }))

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(onSave.mock.calls[0]![0].dataSchema).toEqual(hostSchema)
  })

  it('passes host-provided assets merged over placeholder garuda and defaults to placeholder when omitted', () => {
    render(
      <TemplateDesigner
        value={makeRecord()}
        onSave={async () => {}}
        fontBaseUrl="/fonts"
        wasmUrl="/harfbuzz-subset.wasm"
      />,
    )

    expect(providerSpy).toHaveBeenCalled()
    expect(providerSpy.mock.calls[0]![0].assets).toEqual({
      garuda: '/assets/garuda-placeholder.png',
    })

    providerSpy.mockClear()

    render(
      <TemplateDesigner
        value={makeRecord()}
        onSave={async () => {}}
        fontBaseUrl="/fonts"
        wasmUrl="/harfbuzz-subset.wasm"
        assets={{ garuda: '/x/g.png', logo: '/x/l.png' }}
      />,
    )

    expect(providerSpy).toHaveBeenCalled()
    const receivedAssets = providerSpy.mock.calls[0]![0].assets
    expect(receivedAssets).toEqual({
      garuda: '/x/g.png',
      logo: '/x/l.png',
    })
    expect(receivedAssets.garuda).toBe('/x/g.png')
  })
})
