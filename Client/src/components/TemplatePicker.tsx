import { useMemo } from 'react'
import { renderDocumentHtml } from '../lib/document'
import { DOCUMENT_TEMPLATES, fillTemplate } from '../lib/templates'

type TemplatePickerProps = { value: string; onChange: (id: string) => void; includeBlank?: boolean }

// 왼쪽에서 고르면 오른쪽에 실제 문서 모양으로 미리 보여 준다.
export const TemplatePicker = ({ value, onChange, includeBlank = true }: TemplatePickerProps) => {
  const templates = includeBlank ? DOCUMENT_TEMPLATES : DOCUMENT_TEMPLATES.filter(template => template.content)
  const selected = templates.find(template => template.id === value) || templates[0]
  const previewHtml = useMemo(() => selected.content ? renderDocumentHtml(fillTemplate(selected)) : '', [selected])

  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 text-sm font-semibold">템플릿</legend>
      <div className="grid gap-3 sm:grid-cols-[210px_minmax(0,1fr)]">
        <div className="flex min-w-0 gap-1 overflow-x-auto p-0.5 sm:flex-col sm:overflow-visible">
          {templates.map(template => (
            <label key={template.id} className={`touch-row relative flex shrink-0 cursor-pointer flex-col justify-center rounded-lg px-3 py-1.5 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent ${template.id === selected.id ? 'bg-accent-soft text-accent-ink' : 'text-ink hover:bg-hover'}`}>
              <input type="radio" name="document-template" value={template.id} checked={template.id === selected.id} onChange={() => onChange(template.id)} className="sr-only" />
              <span className="whitespace-nowrap text-sm font-semibold">{template.label}</span>
              <span className={`hidden text-xs sm:block ${template.id === selected.id ? '' : 'text-soft'}`}>{template.description}</span>
            </label>
          ))}
        </div>
        <div aria-label={`${selected.label} 미리보기`} role="region" tabIndex={0} className="h-64 overflow-y-auto rounded-lg border border-line bg-page p-4 sm:h-[22rem]">
          {previewHtml
            // 미리보기의 체크박스와 링크는 눌리지 않아야 한다.
            ? <div inert className="prose prose-compact" dangerouslySetInnerHTML={{ __html: previewHtml }} />
            : <p className="text-sm text-soft">빈 화면에서 바로 쓰기 시작합니다.</p>}
        </div>
      </div>
    </fieldset>
  )
}
