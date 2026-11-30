import React, { useCallback, useEffect, useState } from 'react'
import {
  TemplateDesigner,
  TemplatesView,
  newTemplateRecord,
  type TemplateRecord,
} from '@apw-pdf/designer'
import { memo } from '@apw-pdf/templates'
import type { TemplateSummary } from '../server/templateStore.js'
import {
  listTemplates,
  getTemplate,
  saveTemplate,
  deleteTemplate,
} from './lib/api.js'

const INITIAL_RECORD: TemplateRecord = {
  name: 'memo',
  description: memo.description ?? 'memo',
  document: memo.document,
  dataSchema: memo.dataSchema ?? {},
  example: memo.example ?? {},
}

export function App() {
  const [templates, setTemplates] = useState<TemplateSummary[]>([])
  const [selectedName, setSelectedName] = useState<string | null>(null)
  const [record, setRecord] = useState<TemplateRecord>(INITIAL_RECORD)
  const [isBuiltin, setIsBuiltin] = useState(false)
  const [isNew, setIsNew] = useState(false)
  const [listError, setListError] = useState<string | null>(null)

  const refreshList = useCallback(
    async (selectTarget?: string) => {
      try {
        const list = await listTemplates()
        setTemplates(list)
        setListError(null)
        if (selectTarget) {
          setSelectedName(selectTarget)
        } else if (!selectedName && list.length > 0) {
          const defaultTpl = list.find((t) => t.name === 'memo') ?? list[0]!
          setSelectedName(defaultTpl.name)
        }
      } catch (err: any) {
        setListError(err?.message ?? 'Failed to load template list')
      }
    },
    [selectedName],
  )

  useEffect(() => {
    void refreshList()
  }, [])

  useEffect(() => {
    if (!selectedName || isNew) return

    let cancelled = false
    void (async () => {
      try {
        const loaded = await getTemplate(selectedName)
        if (cancelled) return
        setRecord({
          name: loaded.name,
          description: loaded.description,
          document: loaded.document,
          dataSchema: loaded.dataSchema,
          example: loaded.example,
        })
        setIsBuiltin(loaded.source === 'builtin')
        setListError(null)
      } catch (err: any) {
        if (!cancelled) {
          setListError(err?.message ?? 'Failed to load template')
        }
      }
    })()

    return () => {
      cancelled = true
    }
  }, [selectedName, isNew])

  const handleSelect = useCallback((name: string) => {
    setIsNew(false)
    setSelectedName(name)
  }, [])

  const handleNew = useCallback(() => {
    const raw = window.prompt('Enter new template name (a-z, 0-9, dashes):')
    if (!raw) return
    const name = raw.trim().toLowerCase()
    try {
      const starter = newTemplateRecord(name)
      setSelectedName(name)
      setIsNew(true)
      setIsBuiltin(false)
      setRecord(starter)
    } catch (err: any) {
      window.alert(`Invalid template name: ${err?.message ?? 'unknown'}`)
    }
  }, [])

  const handleDuplicate = useCallback(() => {
    const baseName = selectedName ?? record.name ?? 'template'
    const raw = window.prompt(
      'Enter duplicate template name:',
      `${baseName}-copy`,
    )
    if (!raw) return
    const name = raw.trim().toLowerCase()
    setSelectedName(name)
    setIsNew(true)
    setIsBuiltin(false)
    setRecord({
      ...JSON.parse(JSON.stringify(record)),
      name,
      description: `Copy of ${baseName}`,
    })
  }, [selectedName, record])

  const handleDelete = useCallback(async () => {
    if (!selectedName || isBuiltin) return
    if (
      !window.confirm(
        `Are you sure you want to delete template "${selectedName}"?`,
      )
    ) {
      return
    }
    try {
      await deleteTemplate(selectedName)
      setIsNew(false)
      setSelectedName(null)
      await refreshList()
    } catch (err: any) {
      window.alert(`Failed to delete: ${err?.message ?? 'unknown error'}`)
    }
  }, [selectedName, isBuiltin, refreshList])

  const handleSave = useCallback(
    async (nextRecord: TemplateRecord) => {
      let targetRecord = nextRecord
      let overwrite = !isNew

      if (isBuiltin && nextRecord.name === selectedName) {
        const raw = window.prompt(
          'Builtin templates are read-only. Enter a new name to save as a copy:',
          `${nextRecord.name}-custom`,
        )
        if (!raw) {
          throw new Error('ยกเลิกการบันทึกสำเนา')
        }
        const copyName = raw.trim().toLowerCase()
        targetRecord = { ...nextRecord, name: copyName }
        overwrite = false
      }

      await saveTemplate(targetRecord, overwrite)
      setIsNew(false)
      setIsBuiltin(false)
      setRecord(targetRecord)
      await refreshList(targetRecord.name)
    },
    [isNew, isBuiltin, selectedName, refreshList],
  )

  const toolbarExtra = (
    <>
      <button
        type="button"
        className="ui-btn ui-btn--ghost"
        onClick={handleDuplicate}
        disabled={!selectedName}
      >
        ทำซ้ำ
      </button>
      <button
        type="button"
        className="ui-btn ui-btn--ghost"
        onClick={() => {
          void handleDelete()
        }}
        disabled={!selectedName || isBuiltin}
      >
        ลบ
      </button>
    </>
  )

  return (
    <div
      style={{
        display: 'flex',
        width: '100vw',
        height: '100vh',
        overflow: 'hidden',
      }}
    >
      <aside
        className="apw-designer"
        style={{
          width: '240px',
          flexShrink: 0,
          borderRight: '1px solid var(--c-border)',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {listError && (
          <div
            role="alert"
            style={{
              padding: '8px 12px',
              fontSize: '12px',
              color: 'var(--c-danger)',
              backgroundColor: 'var(--c-danger-bg)',
            }}
          >
            {listError}
          </div>
        )}
        <TemplatesView
          items={templates}
          selected={selectedName}
          onSelect={handleSelect}
          onNew={handleNew}
        />
      </aside>

      <main style={{ flex: 1, minWidth: 0, height: '100%' }}>
        <TemplateDesigner
          value={record}
          onSave={handleSave}
          readOnlyName={!isNew && !isBuiltin}
          fontBaseUrl="/fonts"
          wasmUrl="/harfbuzz-subset.wasm"
          assetBaseUrl="/assets"
          toolbarExtra={toolbarExtra}
        />
      </main>
    </div>
  )
}
