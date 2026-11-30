// @vitest-environment jsdom
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from '@testing-library/react'
import { memo } from '@apw-pdf/templates'
import * as api from './lib/api.js'
import { App } from './App.js'

vi.mock('@apw-pdf/react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@apw-pdf/react')>()
  return {
    ...actual,
    ApwPdfProvider: ({ children }: { children: React.ReactNode }) => (
      <div data-testid="apw-pdf-provider">{children}</div>
    ),
    PdfPreview: () => <div data-testid="pdf-preview-stub" />,
    PdfDownloadButton: ({ children }: { children: React.ReactNode }) => (
      <button type="button">{children}</button>
    ),
  }
})

vi.mock('./lib/api.js', () => ({
  ApiError: class ApiError extends Error {
    status = 500
  },
  listTemplates: vi.fn(),
  getTemplate: vi.fn(),
  saveTemplate: vi.fn(),
  deleteTemplate: vi.fn(),
}))

describe('App', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    )
    vi.mocked(api.listTemplates).mockResolvedValue([
      {
        name: 'memo',
        description: 'บันทึกข้อความ',
        source: 'saved',
      },
    ])
    vi.mocked(api.getTemplate).mockResolvedValue({
      name: 'memo',
      description: 'บันทึกข้อความ',
      document: memo.document,
      dataSchema: memo.dataSchema ?? {},
      example: memo.example ?? {},
      source: 'saved',
    })
    vi.mocked(api.saveTemplate).mockResolvedValue({ ok: true, name: 'memo' })
    vi.mocked(api.deleteTemplate).mockResolvedValue(undefined)
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
    vi.unstubAllGlobals()
  })

  it('lists memo and saving inside designer calls saveTemplate(record, true) for saved templates', async () => {
    render(<App />)

    // Template list shows memo
    await waitFor(() => {
      expect(screen.getByText('memo')).toBeTruthy()
    })

    // Wait for template record to load into TemplateDesigner
    await waitFor(() => {
      expect(api.getTemplate).toHaveBeenCalledWith('memo')
    })
    await waitFor(() => {
      const nameInput = screen.getByLabelText('ชื่อเทมเพลต') as HTMLInputElement
      expect(nameInput.value).toBe('memo')
      expect(nameInput.disabled).toBe(true)
    })

    fireEvent.click(screen.getByRole('button', { name: 'บันทึก' }))

    await waitFor(() => {
      expect(api.saveTemplate).toHaveBeenCalledTimes(1)
    })
    expect(api.saveTemplate).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'memo',
        document: memo.document,
      }),
      true,
    )
  })
})
