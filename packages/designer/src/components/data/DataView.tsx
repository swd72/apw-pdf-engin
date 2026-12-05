import React, { useState, useEffect, useRef, useMemo } from 'react'
import type { Block, DocumentDef } from '@apw-pdf/core'
import {
  isUsableKey,
  renameKey,
  setAtPath,
  removeAtPath,
  addArrayItem,
  convertType,
  type DataPath,
  type PathInfo,
} from '../../editor/dataModel.js'
import {
  extractBoundDataPaths,
  type BoundDataLink,
} from '../../editor/bindings.js'
import type { BlockPath } from '../../editor/docModel.js'
import { Menu } from '../../ui/Menu.js'
import { Chip } from '../../ui/Chip.js'

export interface DataViewProps {
  data: unknown
  doc?: DocumentDef
  selectedPath?: BlockPath | null
  onChange(next: unknown): void
}

function segmentMatches(linkSeg: string, itemSeg: string): boolean {
  if (linkSeg === itemSeg) return true
  if (linkSeg === '*' && /^\d+$/.test(itemSeg)) return true
  return false
}

function matchDataPath(
  itemPathKey: string,
  links: BoundDataLink[],
): 'direct' | 'ancestor' | 'none' {
  if (!itemPathKey || links.length === 0) return 'none'
  const itemSegs = itemPathKey.split('.')

  for (const link of links) {
    const linkSegs = link.dataPath.split('.')
    if (
      linkSegs.length === itemSegs.length &&
      linkSegs.every((l, idx) => segmentMatches(l, itemSegs[idx]!))
    ) {
      return 'direct'
    }
  }

  for (const link of links) {
    const linkSegs = link.dataPath.split('.')
    if (
      itemSegs.length < linkSegs.length &&
      itemSegs.every((seg, idx) => segmentMatches(linkSegs[idx]!, seg))
    ) {
      return 'ancestor'
    }
  }

  return 'none'
}

function collectAncestorKeysForLinks(data: unknown, links: BoundDataLink[]): string[] {
  const keys = new Set<string>()
  if (!data || typeof data !== 'object' || links.length === 0) return []

  function walk(cur: unknown, segs: string[], segIdx: number, prefix: string[]) {
    if (segIdx >= segs.length - 1) return
    const seg = segs[segIdx]!
    if (seg === '*' && Array.isArray(cur)) {
      cur.forEach((child, idx) => {
        const nextPrefix = [...prefix, String(idx)]
        keys.add(nextPrefix.join('.'))
        walk(child, segs, segIdx + 1, nextPrefix)
      })
      return
    }
    if (cur && typeof cur === 'object' && !Array.isArray(cur) && seg in cur) {
      const nextPrefix = [...prefix, seg]
      keys.add(nextPrefix.join('.'))
      walk((cur as Record<string, unknown>)[seg], segs, segIdx + 1, nextPrefix)
    }
  }

  for (const link of links) {
    walk(data, link.dataPath.split('.'), 0, [])
  }
  return Array.from(keys)
}

function firstConcreteKey(data: unknown, dataPath: string): string {
  const segs = dataPath.split('.')
  let cur: unknown = data
  const out: string[] = []
  for (const seg of segs) {
    if (seg === '*' && Array.isArray(cur)) {
      out.push('0')
      cur = cur[0]
    } else {
      out.push(seg)
      cur =
        cur && typeof cur === 'object' && !Array.isArray(cur)
          ? (cur as Record<string, unknown>)[seg]
          : undefined
    }
  }
  return out.join('.')
}

function collectLoopVars(doc: DocumentDef | undefined): Map<string, string> {
  const map = new Map<string, string>()
  if (!doc || !Array.isArray(doc.blocks)) return map

  function walkBlocks(blocks: Block[]) {
    for (const block of blocks) {
      if (!block || typeof block !== 'object') continue
      switch (block.type) {
        case 'each': {
          if (block.as && block.of && !map.has(block.as)) {
            map.set(block.as, block.of)
          }
          if (Array.isArray(block.blocks)) {
            walkBlocks(block.blocks)
          }
          break
        }
        case 'if': {
          if (Array.isArray(block.then)) walkBlocks(block.then)
          if (Array.isArray(block.else)) walkBlocks(block.else)
          break
        }
        case 'columns': {
          if (Array.isArray(block.columns)) {
            for (const col of block.columns) {
              if (Array.isArray(col.blocks)) walkBlocks(col.blocks)
            }
          }
          break
        }
        case 'table': {
          if (Array.isArray(block.header)) {
            for (const row of block.header) {
              if (Array.isArray(row)) {
                for (const cell of row) {
                  if (Array.isArray(cell?.blocks)) walkBlocks(cell.blocks)
                }
              }
            }
          }
          if (Array.isArray(block.rows)) {
            for (const row of block.rows) {
              if (Array.isArray(row)) {
                for (const cell of row) {
                  if (Array.isArray(cell?.blocks)) walkBlocks(cell.blocks)
                }
              }
            }
          } else if (block.rows && typeof block.rows === 'object') {
            if (
              block.rows.as &&
              block.rows.each &&
              !map.has(block.rows.as)
            ) {
              map.set(block.rows.as, block.rows.each)
            }
            if (Array.isArray(block.rows.cells)) {
              for (const cell of block.rows.cells) {
                if (Array.isArray(cell?.blocks)) walkBlocks(cell.blocks)
              }
            }
          }
          if (Array.isArray(block.footer)) {
            for (const row of block.footer) {
              if (Array.isArray(row)) {
                for (const cell of row) {
                  if (Array.isArray(cell?.blocks)) walkBlocks(cell.blocks)
                }
              }
            }
          }
          break
        }
      }
    }
  }

  walkBlocks(doc.blocks)
  return map
}

const DATA_TYPES: PathInfo['type'][] = [
  'string',
  'number',
  'boolean',
  'null',
  'object',
  'array',
]

const SHORT_TYPE_LABELS: Record<PathInfo['type'], string> = {
  string: 'str',
  number: 'num',
  boolean: 'bool',
  null: 'null',
  object: 'obj',
  array: 'arr',
}

function getType(val: unknown): PathInfo['type'] {
  if (val === null) return 'null'
  if (Array.isArray(val)) return 'array'
  const t = typeof val
  if (t === 'string') return 'string'
  if (t === 'number') return 'number'
  if (t === 'boolean') return 'boolean'
  return 'object'
}

function TypeChipMenu({
  type,
  onSelectType,
}: {
  type: PathInfo['type']
  onSelectType(next: PathInfo['type']): void
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open) return

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
      }
    }

    const handlePointerDown = (e: MouseEvent) => {
      if (ref.current && e.target instanceof Node && !ref.current.contains(e.target)) {
        setOpen(false)
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    document.addEventListener('mousedown', handlePointerDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.removeEventListener('mousedown', handlePointerDown)
    }
  }, [open])

  return (
    <div ref={ref} className="ui-menu data-view__type-menu">
      <button
        type="button"
        aria-label="Type"
        title={`Type: ${type}`}
        aria-haspopup="menu"
        aria-expanded={open}
        className="ui-chip ui-chip--neutral data-view__type-chip"
        onClick={() => setOpen((v) => !v)}
      >
        {SHORT_TYPE_LABELS[type]}
      </button>
      {open && (
        <div role="menu" aria-label="Type" className="ui-menu__panel">
          {DATA_TYPES.map((t) => (
            <button
              key={t}
              type="button"
              role="menuitem"
              aria-label={t}
              className="ui-menu__item"
              onClick={() => {
                onSelectType(t)
                setOpen(false)
              }}
            >
              {t}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function DataView({ data, doc, selectedPath, onChange }: DataViewProps) {
  const [renameErrors, setRenameErrors] = useState<Record<string, string>>({})
  const [convertErrors, setConvertErrors] = useState<Record<string, string>>({})
  const [keyDrafts, setKeyDrafts] = useState<Record<string, string>>({})
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const bodyRef = useRef<HTMLDivElement | null>(null)
  const keyInputRefs = useRef<Record<string, HTMLInputElement | null>>({})
  const valueRefs = useRef<Record<string, HTMLElement | null>>({})
  const rowRefs = useRef<Record<string, HTMLDivElement | null>>({})
  const loopVars = useMemo(() => collectLoopVars(doc), [doc])
  const linkedItems = useMemo(
    () => extractBoundDataPaths(doc, selectedPath),
    [doc, selectedPath],
  )
  const selectedKey = selectedPath ? selectedPath.join('.') : ''
  const linkedSig = `${selectedKey}|${linkedItems.map((l) => l.dataPath).join(',')}`
  const prevSigRef = useRef<string>('')

  useEffect(() => {
    if (linkedItems.length === 0) {
      prevSigRef.current = linkedSig
      return
    }
    const ancestorKeys = collectAncestorKeysForLinks(data, linkedItems)
    if (ancestorKeys.length > 0) {
      setCollapsed((prev) => {
        let changed = false
        const next = { ...prev }
        for (const k of ancestorKeys) {
          if (next[k]) {
            delete next[k]
            changed = true
          }
        }
        return changed ? next : prev
      })
    }
    if (prevSigRef.current !== linkedSig) {
      prevSigRef.current = linkedSig
      const raf =
        typeof requestAnimationFrame === 'function'
          ? requestAnimationFrame
          : (cb: FrameRequestCallback) => setTimeout(cb, 0)
      raf(() => {
        const el = bodyRef.current?.querySelector<HTMLElement>('[data-linked="direct"]')
        if (el && typeof el.scrollIntoView === 'function') {
          el.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
        }
      })
    }
  }, [linkedSig, linkedItems, data])

  const focusLinkedPath = (link: BoundDataLink) => {
    const targetKey = firstConcreteKey(data, link.dataPath)
    const segs = targetKey.split('.')
    const expandKeys: string[] = []
    for (let i = 1; i < segs.length; i++) {
      expandKeys.push(segs.slice(0, i).join('.'))
    }
    if (expandKeys.length > 0) {
      setCollapsed((prev) => {
        let changed = false
        const next = { ...prev }
        for (const k of expandKeys) {
          if (next[k]) {
            delete next[k]
            changed = true
          }
        }
        return changed ? next : prev
      })
    }
    const raf =
      typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame
        : (cb: FrameRequestCallback) => setTimeout(cb, 0)
    raf(() => {
      const rowEl = rowRefs.current[targetKey]
      if (rowEl && typeof rowEl.scrollIntoView === 'function') {
        rowEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
      }
      const valEl = valueRefs.current[targetKey] ?? keyInputRefs.current[targetKey]
      valEl?.focus()
    })
  }

  const toggleCollapse = (pathKey: string) => {
    setCollapsed((prev) => ({ ...prev, [pathKey]: !prev[pathKey] }))
  }

  const handleAddKey = (path: DataPath, targetObj: Record<string, unknown>) => {
    let i = 1
    while (Object.prototype.hasOwnProperty.call(targetObj, `key_${i}`)) {
      i++
    }
    const newKey = `key_${i}`
    const nextObj = { ...targetObj, [newKey]: '' }
    const nextData = path.length === 0 ? nextObj : setAtPath(data, path, nextObj)
    onChange(nextData)
  }

  const handleDuplicateKey = (
    parentPath: DataPath,
    targetObj: Record<string, unknown>,
    key: string,
    val: unknown,
  ) => {
    let candidate = `${key}_copy`
    let i = 2
    while (Object.prototype.hasOwnProperty.call(targetObj, candidate)) {
      candidate = `${key}_copy_${i}`
      i++
    }
    const nextObj: Record<string, unknown> = {}
    for (const k of Object.keys(targetObj)) {
      nextObj[k] = targetObj[k]
      if (k === key) {
        nextObj[candidate] = structuredClone(val)
      }
    }
    const nextData =
      parentPath.length === 0 ? nextObj : setAtPath(data, parentPath, nextObj)
    onChange(nextData)
  }

  const handleDuplicateArrayItem = (
    parentPath: DataPath,
    arr: unknown[],
    idx: number,
  ) => {
    const copyItem = structuredClone(arr[idx])
    const nextArr = [...arr.slice(0, idx + 1), copyItem, ...arr.slice(idx + 1)]
    const nextData =
      parentPath.length === 0 ? nextArr : setAtPath(data, parentPath, nextArr)
    onChange(nextData)
  }

  const handleAddItem = (path: DataPath) => {
    const next = addArrayItem(data, path)
    onChange(next)
  }

  const handleRemove = (path: DataPath) => {
    const next = removeAtPath(data, path)
    onChange(next)
  }

  const handleKeyChange = (path: DataPath, oldKey: string, newKey: string) => {
    const pathKey = path.join('.')
    if (newKey === oldKey) {
      if (renameErrors[pathKey]) {
        setRenameErrors((prev) => {
          const copy = { ...prev }
          delete copy[pathKey]
          return copy
        })
      }
      return
    }

    const res = renameKey(data, path, newKey)
    if (!res.ok) {
      const msg =
        res.reason === 'duplicate' ? 'Duplicate key' : 'Invalid key name'
      setRenameErrors((prev) => ({ ...prev, [pathKey]: msg }))
    } else {
      if (renameErrors[pathKey]) {
        setRenameErrors((prev) => {
          const copy = { ...prev }
          delete copy[pathKey]
          return copy
        })
      }
      setKeyDrafts((prev) => {
        const copy = { ...prev }
        delete copy[pathKey]
        return copy
      })
      onChange(res.data)
    }
  }

  const handleTypeChange = (
    path: DataPath,
    val: unknown,
    newType: PathInfo['type'],
  ) => {
    const pathKey = path.join('.')
    const res = convertType(val, newType)
    if (!res.ok) {
      setConvertErrors((prev) => ({
        ...prev,
        [pathKey]: `Cannot convert ${typeof val} to ${newType}`,
      }))
    } else {
      if (convertErrors[pathKey]) {
        setConvertErrors((prev) => {
          const copy = { ...prev }
          delete copy[pathKey]
          return copy
        })
      }
      onChange(setAtPath(data, path, res.value))
    }
  }

  const renderScalarValue = (
    val: unknown,
    path: DataPath,
    type: PathInfo['type'],
  ) => {
    const pathKey = path.join('.')
    switch (type) {
      case 'string': {
        const strVal = val as string
        return (
          <textarea
            ref={(el) => {
              valueRefs.current[pathKey] = el
            }}
            aria-label="Value"
            rows={1}
            title={strVal}
            className="ui-input data-view__value-input data-view__value-textarea"
            value={strVal}
            onChange={(e) => onChange(setAtPath(data, path, e.target.value))}
          />
        )
      }
      case 'number':
        return (
          <input
            ref={(el) => {
              valueRefs.current[pathKey] = el
            }}
            aria-label="Value"
            type="number"
            className="ui-input data-view__value-input"
            value={val as number}
            onChange={(e) => {
              const num = Number(e.target.value)
              onChange(
                setAtPath(data, path, Number.isNaN(num) ? e.target.value : num),
              )
            }}
          />
        )
      case 'boolean':
        return (
          <select
            ref={(el) => {
              valueRefs.current[pathKey] = el
            }}
            aria-label="Value"
            className="ui-select data-view__value-input"
            value={String(val)}
            onChange={(e) =>
              onChange(setAtPath(data, path, e.target.value === 'true'))
            }
          >
            <option value="true">true</option>
            <option value="false">false</option>
          </select>
        )
      case 'null':
        return <span className="data-view__null">null</span>
      case 'object': {
        const count = Object.keys((val as Record<string, unknown>) ?? {}).length
        return <span className="data-view__collection-summary">{`{${count}}`}</span>
      }
      case 'array': {
        const count = Array.isArray(val) ? val.length : 0
        return <span className="data-view__collection-summary">{`[${count}]`}</span>
      }
      default:
        return null
    }
  }

  const renderObject = (obj: Record<string, unknown>, path: DataPath) => {
    const keys = Object.keys(obj)
    return (
      <div className="data-view__group">
        {keys.map((k) => {
          const itemPath: DataPath = [...path, k]
          const itemPathKey = itemPath.join('.')
          const itemVal = obj[k]
          const itemType = getType(itemVal)
          const isCollection = itemType === 'object' || itemType === 'array'
          const isCollapsed = Boolean(collapsed[itemPathKey])
          const usable = isUsableKey(k)
          const loopOf = path.length === 0 ? loopVars.get(k) : undefined
          const renameErr = renameErrors[itemPathKey]
          const convertErr = convertErrors[itemPathKey]
          const draftKey = keyDrafts[itemPathKey] ?? k
          const linkState = matchDataPath(itemPathKey, linkedItems)

          const menuItems = [
            {
              label: 'Rename',
              onSelect: () => {
                keyInputRefs.current[itemPathKey]?.focus()
              },
            },
            {
              label: 'Duplicate',
              onSelect: () => handleDuplicateKey(path, obj, k, itemVal),
            },
            {
              label: 'Remove',
              danger: true,
              onSelect: () => handleRemove(itemPath),
            },
          ]

          return (
            <div key={k} className="data-view__node">
              <div
                ref={(el) => {
                  rowRefs.current[itemPathKey] = el
                }}
                data-path={itemPathKey}
                data-linked={linkState === 'none' ? undefined : linkState}
                className={`data-view__row ${
                  linkState === 'direct'
                    ? 'data-view__row--linked'
                    : linkState === 'ancestor'
                      ? 'data-view__row--linked-parent'
                      : ''
                }`}
              >
                <div className="data-view__key-cell">
                  {isCollection ? (
                    <button
                      type="button"
                      className="data-view__caret"
                      aria-label={`Toggle ${k}`}
                      aria-expanded={!isCollapsed}
                      onClick={() => toggleCollapse(itemPathKey)}
                    >
                      {isCollapsed ? '▸' : '▾'}
                    </button>
                  ) : (
                    <span className="data-view__caret-spacer" />
                  )}

                  <input
                    ref={(el) => {
                      keyInputRefs.current[itemPathKey] = el
                    }}
                    aria-label="Key"
                    type="text"
                    title={draftKey}
                    className="ui-input data-view__key-input"
                    value={draftKey}
                    onChange={(e) => {
                      const nextKey = e.target.value
                      setKeyDrafts((prev) => ({
                        ...prev,
                        [itemPathKey]: nextKey,
                      }))
                      handleKeyChange(itemPath, k, nextKey)
                    }}
                    onBlur={(e) => handleKeyChange(itemPath, k, e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        handleKeyChange(
                          itemPath,
                          k,
                          (e.target as HTMLInputElement).value,
                        )
                      }
                    }}
                  />

                  {!usable && (
                    <Chip tone="warn">not usable in {'{{ }}'}</Chip>
                  )}

                  {loopOf !== undefined && (
                    <span
                      className="ui-chip ui-chip--warn"
                      title={`ไม่มีผลในลูป — ข้อความในลูปมาจากรายการของ ${loopOf}`}
                    >
                      ชื่อซ้ำกับตัวแปรวนซ้ำ
                    </span>
                  )}
                </div>

                <div className="data-view__val-cell">
                  <TypeChipMenu
                    type={itemType}
                    onSelectType={(nextType) =>
                      handleTypeChange(itemPath, itemVal, nextType)
                    }
                  />
                  {renderScalarValue(itemVal, itemPath, itemType)}
                  {linkState === 'direct' && (
                    <span className="data-view__link-badge" title="เชื่อมกับบล็อกที่เลือก">
                      ลิงค์
                    </span>
                  )}
                </div>

                <div className="data-view__actions-cell">
                  <Menu label="ตัวเลือกข้อมูล" items={menuItems} />
                </div>
              </div>

              {renameErr && (
                <div role="alert" className="data-view__error">
                  {renameErr}
                </div>
              )}

              {convertErr && (
                <div role="alert" className="data-view__error">
                  {convertErr}
                </div>
              )}

              {isCollection && !isCollapsed && (
                <div className="data-view__nested">
                  {itemType === 'object'
                    ? renderObject(itemVal as Record<string, unknown>, itemPath)
                    : renderArray(itemVal as unknown[], itemPath)}
                </div>
              )}
            </div>
          )
        })}

        <div className="data-view__footer">
          <button
            type="button"
            aria-label="Add field"
            className="ui-btn ui-btn--ghost data-view__add-btn"
            onClick={() => handleAddKey(path, obj)}
          >
            + Add field
          </button>
        </div>
      </div>
    )
  }

  const renderArray = (arr: unknown[], path: DataPath) => {
    return (
      <div className="data-view__group">
        {arr.map((item, idx) => {
          const itemPath: DataPath = [...path, idx]
          const itemPathKey = itemPath.join('.')
          const itemType = getType(item)
          const isCollection = itemType === 'object' || itemType === 'array'
          const isCollapsed = Boolean(collapsed[itemPathKey])
          const convertErr = convertErrors[itemPathKey]
          const linkState = matchDataPath(itemPathKey, linkedItems)

          const menuItems = [
            {
              label: 'Duplicate',
              onSelect: () => handleDuplicateArrayItem(path, arr, idx),
            },
            {
              label: 'Remove',
              danger: true,
              onSelect: () => handleRemove(itemPath),
            },
          ]

          return (
            <div key={idx} className="data-view__node">
              <div
                ref={(el) => {
                  rowRefs.current[itemPathKey] = el
                }}
                data-path={itemPathKey}
                data-linked={linkState === 'none' ? undefined : linkState}
                className={`data-view__row ${
                  linkState === 'direct'
                    ? 'data-view__row--linked'
                    : linkState === 'ancestor'
                      ? 'data-view__row--linked-parent'
                      : ''
                }`}
              >
                <div className="data-view__key-cell">
                  {isCollection ? (
                    <button
                      type="button"
                      className="data-view__caret"
                      aria-label={`Toggle [${idx}]`}
                      aria-expanded={!isCollapsed}
                      onClick={() => toggleCollapse(itemPathKey)}
                    >
                      {isCollapsed ? '▸' : '▾'}
                    </button>
                  ) : (
                    <span className="data-view__caret-spacer" />
                  )}
                  <span className="data-view__index-label">[{idx}]</span>
                </div>

                <div className="data-view__val-cell">
                  <TypeChipMenu
                    type={itemType}
                    onSelectType={(nextType) =>
                      handleTypeChange(itemPath, item, nextType)
                    }
                  />
                  {renderScalarValue(item, itemPath, itemType)}
                </div>

                <div className="data-view__actions-cell">
                  <Menu label="ตัวเลือกข้อมูล" items={menuItems} />
                </div>
              </div>

              {convertErr && (
                <div role="alert" className="data-view__error">
                  {convertErr}
                </div>
              )}

              {isCollection && !isCollapsed && (
                <div className="data-view__nested">
                  {itemType === 'object'
                    ? renderObject(item as Record<string, unknown>, itemPath)
                    : renderArray(item as unknown[], itemPath)}
                </div>
              )}
            </div>
          )
        })}

        <div className="data-view__footer">
          <button
            type="button"
            aria-label="Add item"
            className="ui-btn ui-btn--ghost data-view__add-btn"
            onClick={() => handleAddItem(path)}
          >
            + Add item
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="data-panel">
      <div className="panel-header">
        <h2 className="panel-header__title">ข้อมูล</h2>
        {selectedPath && linkedItems.length > 0 && (
          <span className="data-view__header-count">
            ลิงค์ {linkedItems.length} จุด
          </span>
        )}
      </div>

      {selectedPath && (
        <div className="data-view__focus-bar" aria-label="ข้อมูลที่เชื่อมโยงกับบล็อกที่เลือก">
          {linkedItems.length > 0 ? (
            <div className="data-view__focus-chips">
              {linkedItems.map((item) => (
                <button
                  key={item.dataPath}
                  type="button"
                  title={`โฟกัสไปที่ ${item.displayPath} (${item.expr})`}
                  className="data-view__focus-chip"
                  onClick={() => focusLinkedPath(item)}
                >
                  {item.displayPath}
                </button>
              ))}
            </div>
          ) : (
            <span className="data-view__focus-empty">
              บล็อกที่เลือกยังไม่ได้เชื่อมตัวแปร
            </span>
          )}
        </div>
      )}

      <div ref={bodyRef} className="panel-body data-view">
        {data === null || typeof data !== 'object' ? (
          <div className="data-view__empty">
            <p className="data-view__empty-text">ยังไม่มีข้อมูลตัวอย่าง</p>
            <button
              type="button"
              className="ui-btn"
              onClick={() => onChange({})}
            >
              สร้างข้อมูลเริ่มต้น
            </button>
          </div>
        ) : Array.isArray(data) ? (
          renderArray(data, [])
        ) : (
          renderObject(data as Record<string, unknown>, [])
        )}
      </div>
    </div>
  )
}
