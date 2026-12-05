import React from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, fireEvent, cleanup } from '@testing-library/react'
import type { DocumentDef } from '@apw-pdf/core'
import { DataView } from './DataView.js'

afterEach(() => {
  cleanup()
})

describe('DataView', () => {
  it('DataView adds a key', () => {
    const onChange = vi.fn()
    const data = { title: 'Report' }
    const { getByRole } = render(<DataView data={data} onChange={onChange} />)

    const addBtn = getByRole('button', { name: /Add field|Add key/i })
    fireEvent.click(addBtn)

    expect(onChange).toHaveBeenCalledTimes(1)
    const calledWith = onChange.mock.calls[0]![0] as Record<string, unknown>
    expect(Object.keys(calledWith).length).toBe(2)
  })

  it('DataView renames a key and rejects a duplicate with an inline message', () => {
    const onChange = vi.fn()
    const data = { first: 'A', second: 'B' }
    const { getAllByLabelText, getByText } = render(
      <DataView data={data} onChange={onChange} />,
    )

    const keyInputs = getAllByLabelText('Key')
    fireEvent.change(keyInputs[1]!, { target: { value: 'first' } })
    expect(getByText(/duplicate/i)).not.toBeNull()
    expect(onChange).not.toHaveBeenCalled()

    fireEvent.change(keyInputs[1]!, { target: { value: 'third' } })
    expect(onChange).toHaveBeenCalledWith({ first: 'A', third: 'B' })
  })

  it('DataView changes type string to number only when lossless', () => {
    const onChange = vi.fn()
    const data = { age: '25', text: 'hello' }
    const { getAllByLabelText, getByRole, getByText } = render(
      <DataView data={data} onChange={onChange} />,
    )

    const typeButtons = getAllByLabelText('Type')
    fireEvent.click(typeButtons[0]!)
    fireEvent.click(getByRole('menuitem', { name: 'number' }))
    expect(onChange).toHaveBeenCalledWith({ age: 25, text: 'hello' })

    onChange.mockClear()
    fireEvent.click(typeButtons[1]!)
    fireEvent.click(getByRole('menuitem', { name: 'number' }))
    expect(getByText(/cannot convert/i)).not.toBeNull()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('DataView adds an array item copying the first row shape', () => {
    const onChange = vi.fn()
    const data = {
      items: [{ name: 'Pen', count: 10 }],
    }
    const { getByRole } = render(<DataView data={data} onChange={onChange} />)

    const addItemBtn = getByRole('button', { name: /Add item/i })
    fireEvent.click(addItemBtn)

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({
      items: [
        { name: 'Pen', count: 10 },
        { name: '', count: 0 },
      ],
    })
  })

  it('DataView removes an item', () => {
    const onChange = vi.fn()
    const data = { a: 'first', b: 'second' }
    const { getAllByLabelText, getByLabelText } = render(
      <DataView data={data} onChange={onChange} />,
    )

    const menuButtons = getAllByLabelText('ตัวเลือกข้อมูล')
    fireEvent.click(menuButtons[0]!)
    fireEvent.click(getByLabelText('Remove'))

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({ b: 'second' })
  })

  it('DataView collapses a nested object', () => {
    const onChange = vi.fn()
    const data = { author: { name: 'Somchai' } }
    const { getByLabelText, queryByDisplayValue } = render(
      <DataView data={data} onChange={onChange} />,
    )

    expect(queryByDisplayValue('Somchai')).not.toBeNull()

    const toggleBtn = getByLabelText('Toggle author')
    fireEvent.click(toggleBtn)
    expect(queryByDisplayValue('Somchai')).toBeNull()

    fireEvent.click(toggleBtn)
    expect(queryByDisplayValue('Somchai')).not.toBeNull()
  })

  it('DataView shows warning chip for root key matching each.as or table rows.as', () => {
    const onChange = vi.fn()
    const doc: DocumentDef = {
      version: 1,
      page: {
        size: 'A4',
        margin: { top: '2cm', bottom: '2cm', left: '3cm', right: '2cm' },
      },
      font: { family: 'Sarabun', size: '16pt' },
      blocks: [
        {
          type: 'each',
          of: 'body',
          as: 'p',
          blocks: [{ type: 'paragraph', text: '{{p}}' }],
        },
        {
          type: 'table',
          columns: [{ width: '*' }],
          rows: {
            each: 'items',
            as: 'item',
            cells: [{ text: '{{item.name}}' }],
          },
        },
      ],
    }
    const data = {
      p: 'ไม่มีผล',
      item: 'ซ้ำกับตาราง',
      subject: 'เรื่องปกติ',
    }

    const { getAllByText } = render(
      <DataView data={data} doc={doc} onChange={onChange} />,
    )

    const chips = getAllByText('ชื่อซ้ำกับตัวแปรวนซ้ำ')
    expect(chips.length).toBe(2)
    expect(chips[0]!.getAttribute('title')).toBe(
      'ไม่มีผลในลูป — ข้อความในลูปมาจากรายการของ body',
    )
    expect(chips[1]!.getAttribute('title')).toBe(
      'ไม่มีผลในลูป — ข้อความในลูปมาจากรายการของ items',
    )
  })

  it('DataView highlights and auto-expands linked data fields for selectedPath', () => {
    const onChange = vi.fn()
    const doc: DocumentDef = {
      version: 1,
      page: {
        size: 'A4',
        margin: { top: '2cm', bottom: '2cm', left: '3cm', right: '2cm' },
      },
      font: { family: 'Sarabun', size: '16pt' },
      blocks: [
        {
          type: 'columns',
          columns: [
            { width: '*', blocks: [{ type: 'paragraph', text: 'ที่ {{ref_no}}' }] },
            { width: '*', blocks: [{ type: 'paragraph', text: 'หน่วยงาน {{unit.name}}' }] },
          ],
        },
        {
          type: 'table',
          columns: [{ width: '*' }],
          rows: {
            each: 'lines',
            as: 'line',
            cells: [{ text: '{{line.title}}' }],
          },
        },
      ],
    }
    const data = {
      ref_no: 'สน.001',
      unit: { name: 'กลุ่มงานพัสดุ', phone: '2108' },
      lines: [{ title: 'ถุงมือ' }],
    }

    const { container, getByLabelText, getByRole, rerender } = render(
      <DataView data={data} doc={doc} selectedPath={null} onChange={onChange} />,
    )

    // Collapse unit branch first
    fireEvent.click(getByLabelText('Toggle unit'))

    // Select columns block -> auto-expands unit and highlights ref_no + unit.name
    rerender(
      <DataView data={data} doc={doc} selectedPath={['blocks', 0]} onChange={onChange} />,
    )

    const refRow = container.querySelector('[data-path="ref_no"]')
    const unitNameRow = container.querySelector('[data-path="unit.name"]')
    const unitRow = container.querySelector('[data-path="unit"]')
    expect(refRow?.getAttribute('data-linked')).toBe('direct')
    expect(unitNameRow?.getAttribute('data-linked')).toBe('direct')
    expect(unitRow?.getAttribute('data-linked')).toBe('ancestor')
    expect(getByRole('button', { name: 'unit.name' })).not.toBeNull()

    // Select loop cell -> highlights lines.*.title -> lines.0.title
    rerender(
      <DataView
        data={data}
        doc={doc}
        selectedPath={['blocks', 1, 'rows', 'cells', 0]}
        onChange={onChange}
      />,
    )
    const lineTitleRow = container.querySelector('[data-path="lines.0.title"]')
    expect(lineTitleRow?.getAttribute('data-linked')).toBe('direct')
    expect(getByRole('button', { name: 'lines[].title' })).not.toBeNull()
  })
})
