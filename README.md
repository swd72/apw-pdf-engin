# APW PDF Engine (`apw-pdf`)

**ระบบสร้างเอกสาร PDF มาตรฐานงานสารบรรณราชการไทย (Thai Government Document PDF Engine)**  
A TypeScript monorepo that turns declarative JSON templates + data into PDF documents matching Microsoft Word's Thai government document layout (`ระเบียบสำนักนายกรัฐมนตรีว่าด้วยงานสารบรรณ`), usable from Node.js, React (Browser / Web Worker), CLI, and an MCP Server.

---

## โครงสร้างแพ็กเกจ (Packages)

| Package | คำอธิบาย (Description) |
|---|---|
| `@apw-pdf/core` | Pure TypeScript layout engine: units, schema, data binding/filters, HarfBuzz shaping, Thai segmentation, line breaking, Thai Distributed alignment, pagination, and `LayoutTree` generation (no `fs` or DOM). |
| `@apw-pdf/fonts` | SIPA Thai national fonts (`THSarabunNew`, `THSarabunPSK`) + manifest and Node path resolver. |
| `@apw-pdf/pdf` | Pure TypeScript PDF writer: retain-GID `hb-subset` Wasm font subsetting, `CIDFontType2` / `Identity-H` embedding, `/ToUnicode` CMap generation, and `pdf-lib` rendering. |
| `@apw-pdf/templates` | Builtin Thai government templates (`memo`, `external-letter`, `leave-sick-personal-maternity`, `leave-vacation`) with typed builders and JSON schemas. |
| `@apw-pdf/node` | Node.js renderer (`createRenderer`), filesystem/remote providers with path-traversal and SSRF guards, and `apw-pdf` CLI. |
| `@apw-pdf/react` | React hooks and components (`<ApwPdfProvider>`, `usePdf`, `<PdfPreview>`, `<PdfDownloadButton>`) with Web Worker rendering. |
| `@apw-pdf/raster` | PDF page rasterizer (`rasterizePage`) using `pdfjs-dist` + `@napi-rs/canvas` for visual regression and AI inspection. |
| `@apw-pdf/mcp` | Model Context Protocol (MCP) server for AI assistants to author, validate, render, and visually inspect Thai government PDFs. |

---

## การติดตั้ง (Installation)

เมื่อแพ็กเกจถูกเผยแพร่ขึ้น npm แล้ว สามารถติดตั้งผ่าน `pnpm add @apw-pdf/...` ได้โดยตรง (Once the packages are published to npm, `pnpm add @apw-pdf/...` works directly):

```bash
# Node.js / Backend / CLI
pnpm add @apw-pdf/node @apw-pdf/templates

# React / Browser
pnpm add @apw-pdf/react @apw-pdf/templates @apw-pdf/fonts react react-dom

# Monorepo Development
pnpm install
pnpm build
pnpm test
```

### Before publishing / local install

หากต้องการนำไปติดตั้งในโปรเจกต์อื่นในเครื่องก่อนเผยแพร่ขึ้น npm ให้บิลด์และแพ็กเป็นไฟล์ `.tgz` ดังนี้ (ต้องแพ็กและติดตั้ง tarball ของแพ็กเกจภายในที่เป็น dependency ทุกตัวด้วย เช่น `@apw-pdf/core`, `@apw-pdf/fonts`, `@apw-pdf/pdf`, `@apw-pdf/templates`):

```bash
# 1. Build all workspace packages
pnpm -r build

# 2. Pack the target package (and each internal workspace dependency it requires)
pnpm --filter @apw-pdf/core pack
pnpm --filter @apw-pdf/fonts pack
pnpm --filter @apw-pdf/pdf pack
pnpm --filter @apw-pdf/templates pack
pnpm --filter @apw-pdf/node pack

# 3. In your consumer project, install the packed tarballs
pnpm add ./path/to/apw-pdf-core-0.1.0.tgz \
  ./path/to/apw-pdf-fonts-0.1.0.tgz \
  ./path/to/apw-pdf-pdf-0.1.0.tgz \
  ./path/to/apw-pdf-templates-0.1.0.tgz \
  ./path/to/apw-pdf-node-0.1.0.tgz
```

---

## เริ่มต้นใช้งานตามสภาพแวดล้อม (Quick Start per Environment)

### 1. Node.js (`@apw-pdf/node`)

```ts
import { createRenderer } from '@apw-pdf/node'

const renderer = await createRenderer()

const data = {
  agency: 'กองเทคโนโลยีดิจิทัล โทร. ๐ ๒๑๒๓ ๔๕๖๗',
  docNo: 'นร ๐๑๐๑/๑๒๓',
  date: '2026-10-31',
  subject: 'ขออนุมัติจัดซื้อวัสดุสำนักงาน',
  to: 'ผู้อำนวยการกองเทคโนโลยีดิจิทัล',
  body: [
    'ด้วยฝ่ายบริหารทั่วไปมีความจำเป็นต้องจัดซื้อวัสดุสำนักงานเพื่อใช้ในการปฏิบัติราชการประจำไตรมาสที่ ๑',
    'จึงเรียนมาเพื่อโปรดพิจารณาอนุมัติ',
  ],
  signer: {
    name: 'นายสมชาย ใจดี',
    positions: ['นักวิชาการคอมพิวเตอร์ชำนาญการ'],
  },
}

// Render to a Uint8Array
const pdfBytes = await renderer.render('memo', data)

// Or write directly to a file
await renderer.renderToFile('memo', data, './memo.pdf')
```

### 2. CLI (`apw-pdf`)

```bash
# ดูรายชื่อเทมเพลตมาตรฐาน
apw-pdf templates

# ตรวจสอบข้อมูลกับเทมเพลต
apw-pdf validate memo data.json

# เรนเดอร์เป็นไฟล์ PDF
apw-pdf render memo data.json -o out.pdf
```

### 3. React / Vite (`@apw-pdf/react`)

คัดลอกไฟล์ฟอนต์จาก `@apw-pdf/fonts/files/*.ttf` และ `harfbuzzjs/dist/harfbuzz-subset.wasm` ไปไว้ใน `public/` และตั้งค่า `optimizeDeps.exclude: ['harfbuzzjs']` ใน `vite.config.ts`:

```tsx
import { ApwPdfProvider, PdfPreview, PdfDownloadButton } from '@apw-pdf/react'
import { memo } from '@apw-pdf/templates'

export function MemoScreen() {
  return (
    <ApwPdfProvider fontBaseUrl="/fonts" wasmUrl="/harfbuzz-subset.wasm" worker>
      <PdfDownloadButton doc={memo.document} data={memo.example} fileName="memo.pdf">
        ดาวน์โหลด PDF
      </PdfDownloadButton>
      <PdfPreview doc={memo.document} data={memo.example} scale={1} />
    </ApwPdfProvider>
  )
}
```

### 4. MCP Server (`@apw-pdf/mcp`) สำหรับ Claude Desktop / Claude Code

เพิ่มการตั้งค่าใน `claude_desktop_config.json` หรือ `.mcp.json`:

- `APW_PDF_OUTPUT_DIR` *(required)*: โฟลเดอร์ที่อนุญาตให้ `render_pdf` เขียนไฟล์ PDF ออกไป
- `APW_PDF_TEMPLATE_DIR` *(optional)*: โฟลเดอร์สำหรับโหลดและบันทึกเทมเพลต `.json` เพิ่มเติม (เมื่อกำหนดค่านี้จะเปิดใช้งานเครื่องมือ `save_template`)

#### ใช้งานผ่าน `npx` (เมื่อเผยแพร่บน npm แล้ว)

```json
{
  "mcpServers": {
    "apw-pdf": {
      "command": "npx",
      "args": ["-y", "@apw-pdf/mcp"],
      "env": {
        "APW_PDF_OUTPUT_DIR": "C:/project/apw-pdf-engin/out",
        "APW_PDF_TEMPLATE_DIR": "C:/project/apw-pdf-engin/saved-templates"
      }
    }
  }
}
```

#### ใช้งานจากไฟล์ในเครื่อง (Local clone / build)

```json
{
  "mcpServers": {
    "apw-pdf": {
      "command": "node",
      "args": ["C:/project/apw-pdf-engin/packages/mcp/bin/apw-pdf-mcp.js"],
      "env": {
        "APW_PDF_OUTPUT_DIR": "C:/project/apw-pdf-engin/out",
        "APW_PDF_TEMPLATE_DIR": "C:/project/apw-pdf-engin/saved-templates"
      }
    }
  }
}
```

### 5. Template Designer (`apps/designer`)

เว็บแอปสำหรับสร้าง แก้ไข พรีวิวสด และบันทึก JSON PDF templates ในเครื่อง:

```bash
npx pnpm@9 --filter designer dev
```

เปิดบราวเซอร์ที่ `http://localhost:5173/` สามารถกำหนดโฟลเดอร์เก็บเทมเพลตผ่านตัวแปรสภาพแวดล้อม `APW_PDF_TEMPLATE_DIR` เพื่อแชร์เทมเพลตร่วมกับ MCP Server ได้:

```bash
# แชร์โฟลเดอร์เทมเพลตร่วมกับ MCP Server
APW_PDF_TEMPLATE_DIR="C:/project/apw-pdf-engin/saved-templates" npx pnpm@9 --filter designer dev
```

#### ฟีเจอร์หลัก (Key Features)

- **Playground Layout (Visual tab)**: หน้าจอแก้ไขเทมเพลตแบบ 3 แผงที่ปรับขนาดและพับเก็บได้ — แผงซ้ายสลับระหว่าง **โครงสร้าง (Outline)** / **ข้อมูล (Data)** / **เทมเพลต (Templates)**, แผงกลางแสดงหน้ากระดาษ **PDF Preview** จากเอนจินจริงแบบเรียลไทม์ และแผงขวาแสดง **คุณสมบัติ (Properties)** ของบล็อกที่เลือกหรือการตั้งค่าเอกสาร:
  - **On-Paper Editing**: โต้ตอบและแก้ไขบล็อกบนหน้ากระดาษ PDF ได้โดยตรง:
    - **Hover & Click to Select**: ชี้เมาส์บนกระดาษเพื่อดูเส้นประและป้ายชนิดบล็อก คลิกเพื่อเลือกบล็อก (ซิงก์กับโครงสร้างและแผงคุณสมบัติ) หรือคลิกพื้นที่ว่างเพื่อกลับไปตั้งค่าเอกสาร
    - **Floating Toolbar**: แถบเครื่องมือลอยเหนือบล็อกที่เลือก (`เลื่อนขึ้น`, `เลื่อนลง`, `ทำสำเนา`, `ลบ`, `ย้ายเข้าบล็อกก่อนหน้า`, `ย้ายออกนอกกลุ่ม`, `แก้ JSON`) พร้อมระบบป้องกันการย้ายบล็อกที่อ้างอิงตัวแปรลูปออกนอกขอบเขตลูป
    - **Inline Text Editing**: ดับเบิลคลิกหรือกด `Enter` บนย่อหน้าข้อความหรือเซลล์ตารางเพื่อเปิดช่องแก้ไขข้อความพร้อมโทเค็น `{{ }}` ทับตำแหน่งจริงบนกระดาษ กด `Ctrl+Enter` (หรือคลิกนอกกรอบ) เพื่อบันทึก และกด `Esc` เพื่อยกเลิก
    - **Undo / Redo & Margin Guides**: รองรับ `Ctrl+Z` (ย้อนกลับ) และ `Ctrl+Shift+Z` / `Ctrl+Y` (ทำซ้ำ) โดยรวมการพิมพ์ต่อเนื่องเป็นขั้นเดียว พร้อมปุ่มเปิด/ปิดเส้นขอบกระดาษ (Margin guides) บนแถบเครื่องมือพรีวิว และแถบแจ้งเตือน `PDF ไม่ได้อัปเดต` เมื่อการเรนเดอร์ล้มเหลว
  - **Thai Government Presets (`สำเร็จรูป`)**: เมนู `+ เพิ่ม` มีชุดบล็อกสำเร็จรูปมาตรฐานราชการไทย (`หัวบันทึกข้อความ`, `หัวหนังสือภายนอก`, `บล็อกอนุมัติ 2 ฝั่ง`, `ตารางรายการพร้อมยอดรวม`) ที่แทรกกลุ่มบล็อกพร้อมเติมคีย์ข้อมูลตัวอย่างที่ยังขาดให้อัตโนมัติโดยไม่เขียนทับค่าเดิม
  - **Outline / Data / Properties**: จัดลำดับและลากวางบล็อกในโครงสร้าง (พร้อมป้องกันการลากบล็อกที่ใช้ตัวแปรลูปออกนอกลูป), แก้ไขข้อมูล JSON แบบอิสระในแผงข้อมูล และปรับแต่งค่าเฉพาะของแต่ละบล็อกอย่างละเอียด (เช่น `thaiDistributed`, ตาราง `each`, บล็อกลายเซ็น) ในแผงคุณสมบัติ
  - **Length Input (`LengthInput`)**: Every `Length` field in the Properties panel uses a numeric input paired with a unit selector (`pt`, `mm`, `cm`, `in`) that supports keyboard stepping (`ArrowUp`/`ArrowDown` and `Shift` ×10) and automatic unit conversion while preserving physical distance.
- **Variable Binding (`{{ }}`) & Filters**:
  - เมื่อพิมพ์ `{{` ในช่องข้อความ ระบบจะแนะนำ path ของตัวแปรจาก Data Panel และ loop variables ในขอบเขตของบล็อกนั้นโดยอัตโนมัติ
  - เมื่อพิมพ์ `|` จะแสดงรายชื่อตัวกรองมาตรฐานจาก `@apw-pdf/core` (`thaiDate`, `thaiNum`, `baht`, `number`, `prefix`, `default`, `upper`, `lower`)
  - มีการแจ้งเตือน unresolved variables เมื่อมีการอ้างถึงตัวแปรที่ยังไม่มีอยู่ในข้อมูล
- **Sync ระหว่าง Visual และ JSON Tab**:
  - แก้ไขบน state เอกสารและข้อมูล (`doc` / `data`) ชุดเดียวกัน
  - สลับจาก **Visual → JSON** ได้เสมอโดยจัดรูปแบบ Pretty JSON ให้ทันที แม้โครงสร้างเอกสารจะยังไม่ครบถ้วน
  - สลับจาก **JSON → Visual** จะตรวจสอบความถูกต้องผ่าน `parseDocument` หาก JSON หรือ schema ไม่ถูกต้อง ระบบจะคงอยู่ที่แท็บ JSON และแสดงรายการ validation issues เพื่อให้แก้ไขก่อน
- **Save Format**:
  - บันทึกในรูปแบบ `TemplateRecord` มาตรฐาน (`name`, `description`, `document`, `dataSchema`, `example`)
  - สร้าง `dataSchema` จากข้อมูลปัจจุบันให้อัตโนมัติผ่าน `inferJsonSchema(data)` และบันทึก `example` เป็นข้อมูลชุดปัจจุบัน เพื่อให้พร้อมใช้งานร่วมกับ MCP Server, CLI และ `@apw-pdf/react` ทันที

---

## คู่มือการเขียนเทมเพลต (Template Authoring Guide)

### หน่วยวัด (Units)
- รองรับ `"pt"`, `"mm"`, `"cm"`, `"in"` หรือตัวเลขล้วน (หมายถึง `pt`)
- `1 in = 72 pt`, `1 cm = 28.346456692913385 pt`, `1 mm = 2.8346456692913385 pt`
- กระดาษ A4 = `595.28 × 841.89 pt`

### ชนิดของบล็อก (Blocks)
- `paragraph`: ย่อหน้าข้อความ (`text` หรือ `runs`), รองรับ `align` (`left`, `center`, `right`, `justify`, `thaiDistributed`), `firstLineIndent`, `indentLeft`, `indentRight`, `spaceBefore`, `spaceAfter`, `lineSpacing`, `keepWithNext`, `keepLinesTogether`, `tabs` หรือ `style` (ชื่อสไตล์ที่กำหนดใน `styles`)
- `image`: รูปภาพ (`src: "asset:garuda"` หรือ data URL / path ภายใต้ `baseDir`), กำหนด `width`/`height` และ `align`
- `columns`: แบ่งคอลัมน์ซ้าย-ขวา เช่น ที่หนังสือและสถานที่ตั้งส่วนราชการในหนังสือภายนอก
- `table`: ตารางข้อมูล รองรับ `columns` (% หรือความยาว), `header`, `repeatHeader: true` เมื่อตารางข้ามหน้า, เส้นขอบและ padding
- `signature`: บล็อกลงนาม (`name`, `positions`, `startAt`, `linesBefore`, `minLinesBefore: 3` ป้องกันลายเซ็นหลุดเดี่ยวไปหน้าถัดไป, `image`)
- `spacer`: เว้นระยะแนวตั้ง กำหนด `height` เป็นความยาว (เช่น `"12pt"`), `{ "lines": 2 }`, หรือ `"fill"` (ขยายเต็มพื้นที่ว่างที่เหลือในหน้าเพื่อดันบล็อกถัดไปให้ชิดขอบล่าง; หากมี `"fill"` หลายตัวในหน้าเดียวกันจะแบ่งพื้นที่เท่า ๆ กัน; หากบล็อกถัดไปไม่พอดีหน้าหรืออยู่ในเซลล์ตาราง/คอลัมน์จะมีค่าเป็น `0`)
- `line`, `pageBreak`, `each` (วนลูปอาร์เรย์), `if` (เงื่อนไขปลอดภัย ไม่ใช้ `eval`)

### ตัวกรองข้อมูล (Filters)
- `{{date | thaiDate:'long'}}` → `31 ตุลาคม 2569` (`'short'` เดือนย่อ `31 ต.ค. 69`, `'monthYear'` เดือนและปี `ตุลาคม 2569`)
- `{{amount | baht}}` → จำนวนเงินตัวอักษรไทย (`หนึ่งร้อยบาทถ้วน`)
- `{{amount | number:2}}` → `1,234.50`
- `{{text | thaiNum}}` → แปลงตัวเลขอารบิกเป็นเลขไทย ๐-๙
- `{{val | default:'-'}}` → ค่าเริ่มต้นเมื่อตัวแปรว่าง
- `{{val | prefix:'ที่ '}}` → เติมคำนำหน้าเมื่อมีค่า

### จุดอ้างอิงแนวตั้งข้ามบรรทัด (Anchors `@name` & Tabs)
ในบันทึกข้อความราชการ คำว่า **"วันที่"** ต้องมีตำแหน่งแนวนอน (`x`) ตรงกับตัวอักษร **"ข"** ของคำว่า **"ข้อความ"** ในหัวเรื่อง `"บันทึกข้อความ"` สามารถกำหนด `anchors: [{ name: "kho", index: 6, edge: "start" }]` บนตัวอักษร "ข" ในข้อความ แล้วตั้งค่า `tabs: [{ at: "@kho", align: "left" }]` ร่วมกับ `{ "tab": true }` ในบรรทัด `"ที่ ... วันที่ ..."` ได้โดยตรง:

```json
{
  "version": 1,
  "page": {
    "size": "A4",
    "margin": { "top": "1.5cm", "bottom": "2cm", "left": "3cm", "right": "2cm" }
  },
  "font": { "family": "THSarabunNew", "size": "16pt" },
  "pageNumber": { "from": 2, "format": "- {n} -", "size": "15pt", "offset": "1.25cm" },
  "blocks": [
    {
      "type": "columns",
      "columns": [
        {
          "width": "2cm",
          "blocks": [{ "type": "image", "src": "asset:garuda", "height": "1.5cm", "align": "left" }]
        },
        {
          "width": "12cm",
          "blocks": [
            {
              "type": "paragraph",
              "align": "center",
              "spaceBefore": "13.5pt",
              "runs": [
                {
                  "text": "บันทึกข้อความ",
                  "bold": true,
                  "size": "29pt",
                  "anchors": [{ "name": "kho", "index": 6, "edge": "start" }]
                }
              ]
            }
          ]
        },
        { "width": "2cm", "blocks": [] }
      ]
    },
    {
      "type": "paragraph",
      "runs": [
        { "text": "ส่วนราชการ ", "bold": true, "size": "20pt" },
        { "fill": "{{agency}}", "width": "toEnd", "leader": "dots" }
      ]
    },
    {
      "type": "paragraph",
      "tabs": [{ "at": "@kho", "align": "left" }],
      "runs": [
        { "text": "ที่ ", "bold": true, "size": "20pt" },
        { "fill": "{{docNo}}", "width": "toTab", "leader": "dots" },
        { "tab": true },
        { "text": "วันที่ ", "bold": true, "size": "20pt" },
        { "fill": "{{date | thaiDate:'long'}}", "width": "toEnd", "leader": "dots" }
      ]
    }
  ]
}
```

---

## ตารางค่ามาตรฐานงานสารบรรณราชการไทย (§3 Standards Table)

| รายการ | ค่ามาตรฐาน |
|---|---|
| กระดาษ | A4 (`210 × 297 mm` = `595.28 × 841.89 pt`) |
| ขอบกระดาษ | บน `2.5 cm` (หน้าแรกที่มีครุฑเริ่มที่ `1.5 cm`), ล่าง `2 cm`, ซ้าย `3 cm`, ขวา `2 cm` |
| ฟอนต์มาตรฐาน | `THSarabunNew` / `THSarabunPSK` ขนาด `16 pt` |
| ครุฑ (บันทึกข้อความ) | สูง `1.5 cm` (`42.52 pt`) ชิดซ้าย (`x = 85.04 pt`, `y = 42.52 pt`) |
| ครุฑ (หนังสือภายนอก) | สูง `3 cm` (`85.04 pt`) กึ่งกลางหน้า (`x + w/2 = 311.81 pt`, `y = 42.52 pt`) |
| หัวเรื่อง "บันทึกข้อความ" | `29 pt` หนา กึ่งกลาง ฐานตัวอักษรระดับเดียวกับฐานครุฑ |
| หัวข้อ ส่วนราชการ/ที่/วันที่/เรื่อง | `20 pt` หนา; ข้อความข้อมูล `16 pt` |
| ย่อหน้าเนื้อหา | ย่อหน้าบรรทัดแรก `2.5 cm` (`70.87 pt`), จัดกระจายแบบไทย (`thaiDistributed`) |
| คำลงท้าย (หนังสือภายนอก) | `"ขอแสดงความนับถือ"` ที่กึ่งกลางพื้นที่พิมพ์ (`x = 311.81 pt`), `spaceBefore: 12pt` |
| บล็อกลายเซ็น | เว้นบรรทัดว่างก่อนชื่อผู้ลงนาม, `minLinesBefore: 3` |
| หมายเลขหน้า | `"- {n} -"` ขนาด `15 pt` กึ่งกลางด้านบน ห่างขอบบน `1.25 cm` เริ่มหน้า 2 |

---

## ข้อจำกัดที่ทราบ (Known Limitation)

- **การตัดคำภาษาไทยเทียบกับ Microsoft Word**: ระบบใช้ `Intl.Segmenter('th', { granularity: 'word' })` ร่วมกับกฎวรรคตอนราชการไทยและพจนานุกรมคำเฉพาะต่อเอกสาร (`document.dictionary`) ในบางกรณีที่พบได้ยาก พจนานุกรมภายในของ Microsoft Word อาจตัดคำต่างจาก `Intl.Segmenter` เล็กน้อย สามารถระบุคำเฉพาะเพิ่มเติมในฟิลด์ `dictionary: ["คำเฉพาะ"]` ของเทมเพลตเพื่อบังคับไม่ให้แยกคำได้

---

## ขั้นตอนการปรับเทียบระยะบรรทัดกับ Microsoft Word (Line-Height Calibration Procedure)

หากต้องการปรับเทียบระยะบรรทัด (`Single` line spacing) กับฟอนต์ใหม่ให้ตรงกับ Microsoft Word ระดับ `0.01 pt`:

1. เปิด Microsoft Word ตั้งค่าหน้ากระดาษ A4 ขอบบน `2.5 cm` ซ้าย `3 cm` ฟอนต์เป้าหมายขนาด `16 pt` ระยะบรรทัด `Single` (`spaceBefore = 0`, `spaceAfter = 0`)
2. พิมพ์ข้อความทดสอบ 5 บรรทัดแล้วส่งออกเป็นไฟล์ PDF จาก Word
3. อ่านค่าพิกัด `y` ของ baseline แต่ละบรรทัดจากไฟล์ PDF ของ Word เพื่อคำนวณระยะห่างระหว่างบรรทัด ($\Delta y$)
4. ตรวจสอบและปรับสูตรอ่านค่า `usWinAscent`, `usWinDescent`, `sTypoLineGap` ในไฟล์ [`packages/core/src/fonts/metrics.ts`](packages/core/src/fonts/metrics.ts) (`readFontMetrics` และ `lineBox`) แล้วรันชุดทดสอบ `pnpm -F @apw-pdf/core test`

---

## การเผยแพร่แพ็กเกจขึ้น npm (Publishing — Maintainers)

สำหรับการเผยแพร่แพ็กเกจทั้งหมดใน workspace ขึ้นสู่ npm registry (ดำเนินการจากกิ่ง `master` เท่านั้น):

```bash
# 1. Authenticate with npm
npm login

# 2. Verify build, tests, and package contents with a dry run
pnpm -r build
pnpm -r test
pnpm publish -r --dry-run

# 3. Publish all non-private workspace packages from master
pnpm publish -r
```

> **หมายเหตุ:** ก่อนเผยแพร่เวอร์ชันถัดไปทุกครั้ง ให้ปรับเลข `"version"` ใน `packages/*/package.json` ให้เรียบร้อยก่อนรัน `pnpm publish -r` (`pnpm` จะแปลง dependency ที่เป็น `"workspace:*"` ให้เป็นเลขเวอร์ชันจริงใน tarball โดยอัตโนมัติขณะ publish)

---

## Embedding the designer (`@apw-pdf/designer`)

`@apw-pdf/designer` ships the visual + JSON template editor as an embeddable React component (`<TemplateDesigner>`) with storage delegated to the host application (`value` + `onSave`). All CSS rules are scoped under `.apw-designer` so they do not leak into host styles (e.g. Tailwind Preflight).

### 1. Pack and install via `file:` tarballs

From this repository, pack the 6 browser/designer tarballs and runtime assets into a directory (for example `../consumer-vendor`):

```bash
pnpm pack:consumer ../consumer-vendor
```

This builds all packages and writes:

- `apw-pdf-core-0.1.0.tgz`
- `apw-pdf-fonts-0.1.0.tgz`
- `apw-pdf-pdf-0.1.0.tgz`
- `apw-pdf-react-0.1.0.tgz`
- `apw-pdf-templates-0.1.0.tgz`
- `apw-pdf-designer-0.1.0.tgz`
- `assets/fonts/*.ttf`
- `assets/harfbuzz-subset.wasm`
- `assets/garuda-placeholder.png`

Copy the tarballs into your consumer repo (e.g. `vendor/apw-pdf/`) and install them using `file:` dependencies in `package.json`:

```json
{
  "dependencies": {
    "@apw-pdf/core": "file:./vendor/apw-pdf/apw-pdf-core-0.1.0.tgz",
    "@apw-pdf/fonts": "file:./vendor/apw-pdf/apw-pdf-fonts-0.1.0.tgz",
    "@apw-pdf/pdf": "file:./vendor/apw-pdf/apw-pdf-pdf-0.1.0.tgz",
    "@apw-pdf/react": "file:./vendor/apw-pdf/apw-pdf-react-0.1.0.tgz",
    "@apw-pdf/templates": "file:./vendor/apw-pdf/apw-pdf-templates-0.1.0.tgz",
    "@apw-pdf/designer": "file:./vendor/apw-pdf/apw-pdf-designer-0.1.0.tgz"
  }
}
```

### 2. Copy static assets to `public/`

Copy `assets/fonts/*.ttf` to `public/fonts/`, `assets/harfbuzz-subset.wasm` to `public/harfbuzz-subset.wasm`, and (if using `asset:garuda`) `assets/garuda-placeholder.png` to `public/assets/garuda-placeholder.png`.

### 3. Vite configuration (`optimizeDeps.exclude`)

Exclude `harfbuzzjs` from Vite dependency pre-bundling in `vite.config.ts`:

```ts
export default defineConfig({
  optimizeDeps: {
    exclude: ['harfbuzzjs'],
  },
})
```

### 4. Stylesheet, pdf.js worker setup, and mounting `<TemplateDesigner>`

Import `@apw-pdf/designer/styles.css` and configure `GlobalWorkerOptions.workerSrc` once at app startup (or before mounting the designer):

```tsx
import { GlobalWorkerOptions } from 'pdfjs-dist'
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import '@apw-pdf/designer/styles.css'
import { TemplateDesigner, type TemplateRecord } from '@apw-pdf/designer'

GlobalWorkerOptions.workerSrc = workerSrc

export function TemplateEditorPage({
  record,
  onSave,
}: {
  record: TemplateRecord
  onSave: (next: TemplateRecord) => Promise<void>
}) {
  return (
    <div style={{ height: '100vh' }}>
      <TemplateDesigner
        value={record}
        onSave={onSave}
        readOnlyName
        fontBaseUrl="/fonts"
        wasmUrl="/harfbuzz-subset.wasm"
        assetBaseUrl="/assets"
        // Optional: map `asset:<code>` keys to URLs (overrides default garuda placeholder)
        assets={{ garuda: '/api/assets/garuda', logo: '/api/assets/logo' }}
      />
    </div>
  )
}
```

Pass `assets?: Record<string, string>` to override or add `asset:<code>` image URLs (merged over `{ garuda: '<assetBaseUrl>/garuda-placeholder.png' }`, where host values win).
