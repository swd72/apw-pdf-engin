export {
  TemplateDesigner,
  type TemplateDesignerProps,
} from './TemplateDesigner.js'
export type { TemplateRecord } from './types.js'
export {
  validateDocumentText,
  validateJsonText,
  type Issue,
} from './lib/validate.js'
export { buildSaveRecord, docToText, textToDoc } from './lib/editorSync.js'
export { newTemplateRecord } from './lib/starter.js'
export {
  TemplatesView,
  type TemplatesViewProps,
  type TemplateItem,
} from './components/templates/TemplatesView.js'
