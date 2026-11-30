import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { parseDocument, type DocumentDef } from '@apw-pdf/core'
import { ApwPdfProvider } from '@apw-pdf/react'
import type { TemplateRecord } from './types.js'
import {
  validateDocumentText,
  validateJsonText,
  type Issue,
} from './lib/validate.js'
import { docToText, textToDoc, buildSaveRecord } from './lib/editorSync.js'
import { JsonEditorPane } from './components/JsonEditorPane.js'
import { VisualEditor } from './components/VisualEditor.js'
import { TopBar } from './components/shell/TopBar.js'
import { UsePopover } from './components/shell/UsePopover.js'
import { PagePopover } from './components/shell/PagePopover.js'

export interface TemplateDesignerProps {
  value: TemplateRecord
  onSave: (record: TemplateRecord) => Promise<void>
  onDirtyChange?: (dirty: boolean) => void
  readOnlyName?: boolean
  fontBaseUrl: string
  wasmUrl: string
  assetBaseUrl?: string
  assets?: Record<string, string>
  toolbarExtra?: React.ReactNode
}

export function TemplateDesigner({
  value,
  onSave,
  onDirtyChange,
  readOnlyName = false,
  fontBaseUrl,
  wasmUrl,
  assetBaseUrl,
  assets,
  toolbarExtra,
}: TemplateDesignerProps) {
  const [name, setName] = useState(value.name)
  const [description, setDescription] = useState(value.description)
  const [topTab, setTopTab] = useState<'visual' | 'json'>('visual')
  const [activeTab, setActiveTab] = useState<'document' | 'example'>('document')

  const [currentDoc, setCurrentDoc] = useState<DocumentDef>(
    value.document as DocumentDef,
  )
  const [currentData, setCurrentData] = useState<unknown>(value.example ?? {})
  const [dirty, setDirty] = useState(false)

  const [docText, setDocText] = useState(() => docToText(value.document))
  const [exampleText, setExampleText] = useState(() =>
    JSON.stringify(value.example ?? {}, null, 2),
  )
  const docTextRef = useRef(docText)
  const exampleTextRef = useRef(exampleText)
  docTextRef.current = docText
  exampleTextRef.current = exampleText
  const [docIssues, setDocIssues] = useState<Issue[]>([])
  const [exampleIssues, setExampleIssues] = useState<Issue[]>([])

  const [validDoc, setValidDoc] = useState<unknown | null>(value.document)
  const [validData, setValidData] = useState<unknown | null>(
    value.example ?? {},
  )

  const [saveStatus, setSaveStatus] = useState<{
    type: 'idle' | 'saving' | 'success' | 'error'
    message?: string
  }>({ type: 'idle' })

  const [usePopoverOpen, setUsePopoverOpen] = useState(false)
  const [pagePopoverOpen, setPagePopoverOpen] = useState(false)
  const [sessionKey, setSessionKey] = useState(0)

  const docTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const exampleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const saveSuccessTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastReportedDirtyRef = useRef(false)
  const mountedRef = useRef(false)
  const onDirtyChangeRef = useRef(onDirtyChange)
  onDirtyChangeRef.current = onDirtyChange

  const updateDirty = useCallback((next: boolean) => {
    setDirty(next)
    if (lastReportedDirtyRef.current !== next) {
      lastReportedDirtyRef.current = next
      onDirtyChangeRef.current?.(next)
    }
  }, [])

  const clearTimers = useCallback(() => {
    if (docTimerRef.current) {
      clearTimeout(docTimerRef.current)
      docTimerRef.current = null
    }
    if (exampleTimerRef.current) {
      clearTimeout(exampleTimerRef.current)
      exampleTimerRef.current = null
    }
    if (saveSuccessTimerRef.current) {
      clearTimeout(saveSuccessTimerRef.current)
      saveSuccessTimerRef.current = null
    }
  }, [])

  useEffect(() => () => clearTimers(), [clearTimers])

  // Reset all editor state and undo history whenever the host passes a new value identity.
  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true
      return
    }
    clearTimers()
    setName(value.name)
    setDescription(value.description)
    setCurrentDoc(value.document as DocumentDef)
    setCurrentData(value.example ?? {})
    setDocText(docToText(value.document))
    setExampleText(JSON.stringify(value.example ?? {}, null, 2))
    setValidDoc(value.document)
    setValidData(value.example ?? {})
    setDocIssues([])
    setExampleIssues([])
    setTopTab('visual')
    setActiveTab('document')
    setSaveStatus({ type: 'idle' })
    setUsePopoverOpen(false)
    setPagePopoverOpen(false)
    setSessionKey((k) => k + 1)
    updateDirty(false)
  }, [value, clearTimers, updateDirty])

  const resolvedAssets = useMemo(() => {
    const base = (assetBaseUrl ?? '/assets').replace(/\/+$/, '')
    return { garuda: `${base}/garuda-placeholder.png`, ...assets }
  }, [assetBaseUrl, assets])

  const handleNameChange = useCallback(
    (next: string) => {
      if (readOnlyName) return
      setName(next)
      updateDirty(true)
    },
    [readOnlyName, updateDirty],
  )

  const handleDescriptionChange = useCallback(
    (next: string) => {
      setDescription(next)
      updateDirty(true)
    },
    [updateDirty],
  )

  const handleVisualChange = useCallback(
    (next: { doc: DocumentDef; data: unknown }) => {
      setCurrentDoc(next.doc)
      setCurrentData(next.data)
      updateDirty(true)
      try {
        const parsed = parseDocument(next.doc)
        setValidDoc(parsed)
        setDocIssues([])
      } catch {
        setValidDoc(null)
      }
      setValidData(next.data)
    },
    [updateDirty],
  )

  const handlePageDocChange = useCallback(
    (nextDoc: DocumentDef) => {
      handleVisualChange({ doc: nextDoc, data: currentData })
    },
    [handleVisualChange, currentData],
  )

  const handleDocTextChange = useCallback(
    (text: string) => {
      docTextRef.current = text
      setDocText(text)
      updateDirty(true)
      if (docTimerRef.current) clearTimeout(docTimerRef.current)
      docTimerRef.current = setTimeout(() => {
        const res = validateDocumentText(text)
        if (res.ok) {
          setDocIssues([])
          setValidDoc(res.value)
        } else {
          setDocIssues(res.issues)
          setValidDoc(null)
        }
      }, 400)
    },
    [updateDirty],
  )

  const handleExampleTextChange = useCallback(
    (text: string) => {
      exampleTextRef.current = text
      setExampleText(text)
      updateDirty(true)
      if (exampleTimerRef.current) clearTimeout(exampleTimerRef.current)
      exampleTimerRef.current = setTimeout(() => {
        const res = validateJsonText(text)
        if (res.ok) {
          setExampleIssues([])
          setValidData(res.value)
        } else {
          setExampleIssues(res.issues)
          setValidData(null)
        }
      }, 400)
    },
    [updateDirty],
  )

  const handleSwitchTopTab = useCallback(
    (mode: 'visual' | 'json') => {
      if (mode === topTab) return

      if (mode === 'json') {
        const text = docToText(currentDoc)
        const exText = JSON.stringify(currentData, null, 2)
        setDocText(text)
        setExampleText(exText)

        const docRes = textToDoc(text)
        setDocIssues(docRes.ok ? [] : docRes.issues)

        const exRes = validateJsonText(exText)
        setExampleIssues(exRes.ok ? [] : exRes.issues)

        setTopTab('json')
      } else {
        const latestDocText = docTextRef.current
        const latestExText = exampleTextRef.current
        const docRes = textToDoc(latestDocText)
        const exRes = validateJsonText(latestExText)

        if (!docRes.ok) {
          setDocIssues(docRes.issues)
          setActiveTab('document')
        } else {
          setDocIssues([])
        }

        if (!exRes.ok) {
          setExampleIssues(exRes.issues)
          if (docRes.ok) {
            setActiveTab('example')
          }
        } else {
          setExampleIssues([])
        }

        if (!docRes.ok || !exRes.ok) {
          return
        }

        setCurrentDoc(docRes.doc)
        setCurrentData(exRes.value)
        setValidDoc(docRes.doc)
        setValidData(exRes.value)
        setDocIssues([])
        setExampleIssues([])
        setTopTab('visual')
      }
    },
    [topTab, currentDoc, currentData],
  )

  const handleSave = useCallback(async () => {
    if (docTimerRef.current) {
      clearTimeout(docTimerRef.current)
      docTimerRef.current = null
    }
    if (exampleTimerRef.current) {
      clearTimeout(exampleTimerRef.current)
      exampleTimerRef.current = null
    }

    let docToSave: unknown
    let dataToSave: unknown
    let docTextToValidate: string

    if (topTab === 'visual') {
      docToSave = currentDoc
      dataToSave = currentData
      docTextToValidate = docToText(currentDoc)
      const nextExText = JSON.stringify(currentData, null, 2)
      docTextRef.current = docTextToValidate
      exampleTextRef.current = nextExText
      setDocText(docTextToValidate)
      setExampleText(nextExText)
    } else {
      const latestDocText = docTextRef.current
      const latestExampleText = exampleTextRef.current
      const docVal = validateDocumentText(latestDocText)
      const exVal = validateJsonText(latestExampleText)
      setDocIssues(docVal.ok ? [] : docVal.issues)
      setExampleIssues(exVal.ok ? [] : exVal.issues)

      if (!docVal.ok) {
        setActiveTab('document')
        setSaveStatus({
          type: 'error',
          message: `Schema invalid: ${docVal.issues[0]?.message ?? 'see issues'}`,
        })
        return
      }

      if (!exVal.ok) {
        setActiveTab('example')
        setSaveStatus({
          type: 'error',
          message: exVal.issues[0]?.message ?? 'Cannot save: JSON syntax error',
        })
        return
      }

      docToSave = JSON.parse(latestDocText)
      dataToSave = exVal.value
      docTextToValidate = latestDocText
    }

    const docVal = validateDocumentText(docTextToValidate)
    if (!docVal.ok) {
      setDocIssues(docVal.issues)
      setSaveStatus({
        type: 'error',
        message: `Schema invalid: ${docVal.issues[0]?.message ?? 'see issues'}`,
      })
      return
    }

    const targetName = (readOnlyName ? value.name : name).trim() || value.name
    const record = buildSaveRecord({
      name: targetName,
      description,
      doc: docToSave,
      data: dataToSave,
      dataSchema: value.dataSchema,
    })

    setSaveStatus({ type: 'saving' })
    try {
      await onSave(record)
      updateDirty(false)
      setSaveStatus({ type: 'success', message: 'บันทึกเรียบร้อย' })
      if (saveSuccessTimerRef.current) clearTimeout(saveSuccessTimerRef.current)
      saveSuccessTimerRef.current = setTimeout(() => {
        setSaveStatus({ type: 'idle' })
      }, 3000)
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : String(err)
      if (err && Array.isArray(err.issues)) {
        setDocIssues(err.issues)
      }
      setSaveStatus({ type: 'error', message: msg })
    }
  }, [
    topTab,
    currentDoc,
    currentData,
    docText,
    exampleText,
    readOnlyName,
    value.name,
    value.dataSchema,
    name,
    description,
    onSave,
    updateDirty,
  ])

  const handleToggleUsePopover = useCallback(() => {
    setPagePopoverOpen(false)
    setUsePopoverOpen((v) => !v)
  }, [])

  const handleTogglePagePopover = useCallback(() => {
    setUsePopoverOpen(false)
    setPagePopoverOpen((v) => !v)
  }, [])

  const handleCloseUsePopover = useCallback(() => {
    setUsePopoverOpen(false)
  }, [])

  const handleClosePagePopover = useCallback(() => {
    setPagePopoverOpen(false)
  }, [])

  const menuItems = useMemo(
    () => [
      { label: 'ใช้ในโปรเจกต์', onSelect: handleToggleUsePopover },
      { label: 'หน้ากระดาษ', onSelect: handleTogglePagePopover },
    ],
    [handleToggleUsePopover, handleTogglePagePopover],
  )

  const totalJsonIssues = docIssues.length + exampleIssues.length
  const currentIssues = activeTab === 'document' ? docIssues : exampleIssues
  const saveLabel = saveStatus.type === 'saving' ? 'กำลังบันทึก...' : 'บันทึก'
  const effectiveName = (readOnlyName ? value.name : name) || 'untitled'

  const jsonLeftPane =
    topTab === 'json' ? (
      <div className="json-pane-wrapper">
        <div className="panel-header">
          <div className="ui-segmented" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'document'}
              className={`ui-segmented__tab ${activeTab === 'document' ? 'ui-segmented__tab--active' : ''}`}
              onClick={() => setActiveTab('document')}
            >
              document {docIssues.length > 0 ? `(${docIssues.length})` : ''}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'example'}
              className={`ui-segmented__tab ${activeTab === 'example' ? 'ui-segmented__tab--active' : ''}`}
              onClick={() => setActiveTab('example')}
            >
              example{' '}
              {exampleIssues.length > 0 ? `(${exampleIssues.length})` : ''}
            </button>
          </div>
        </div>
        <div className="json-pane-wrapper__body">
          {activeTab === 'document' ? (
            <JsonEditorPane
              value={docText}
              onChange={handleDocTextChange}
              issues={docIssues}
            />
          ) : (
            <JsonEditorPane
              value={exampleText}
              onChange={handleExampleTextChange}
              issues={exampleIssues}
            />
          )}
        </div>
      </div>
    ) : undefined

  const jsonRightPane =
    topTab === 'json' ? (
      <div className="json-pane-wrapper">
        <div className="panel-header">
          <h2 className="panel-header__title">
            Validation Issues ({currentIssues.length})
          </h2>
        </div>
        <div className="panel-body" style={{ padding: 'var(--sp-3)' }}>
          {currentIssues.length === 0 ? (
            <span className="prop-field__label">JSON ถูกต้องพร้อมใช้งาน</span>
          ) : (
            <ul className="warnings-strip__list">
              {currentIssues.map((issue, idx) => (
                <li key={idx}>
                  {issue.line ? `Line ${issue.line}: ` : ''}
                  {issue.path ? `[${issue.path}] ` : ''}
                  {issue.message}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    ) : undefined

  return (
    <div className="apw-designer">
      <div className="app-shell">
        <TopBar
          name={readOnlyName ? value.name : name}
          onNameChange={handleNameChange}
          readOnlyName={readOnlyName}
          description={description}
          onDescriptionChange={handleDescriptionChange}
          dirty={dirty}
          mode={topTab}
          onMode={handleSwitchTopTab}
          onSave={() => {
            void handleSave()
          }}
          saveLabel={saveLabel}
          saveDisabled={saveStatus.type === 'saving'}
          statusMessage={saveStatus.message}
          statusTone={saveStatus.type}
          jsonIssueCount={topTab === 'json' ? totalJsonIssues : 0}
          toolbarExtra={toolbarExtra}
          menu={menuItems}
        />

        <div className="app-shell__popover-layer">
          <UsePopover
            templateName={effectiveName}
            open={usePopoverOpen}
            onClose={handleCloseUsePopover}
          />
          <PagePopover
            doc={currentDoc}
            onChange={handlePageDocChange}
            open={pagePopoverOpen}
            onClose={handleClosePagePopover}
          />
        </div>

        <ApwPdfProvider
          fontBaseUrl={fontBaseUrl}
          wasmUrl={wasmUrl}
          assets={resolvedAssets}
          worker
        >
          <VisualEditor
            key={sessionKey}
            doc={currentDoc}
            data={currentData}
            onChange={handleVisualChange}
            selectedTemplate={effectiveName}
            leftOverride={jsonLeftPane}
            rightOverride={jsonRightPane}
            stageDoc={validDoc}
            stageData={validData}
            providePdfContext={false}
          />
        </ApwPdfProvider>
      </div>
    </div>
  )
}
