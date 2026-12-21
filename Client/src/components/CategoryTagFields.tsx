import { useId, useState } from 'react'
import { CategoryDot, Icon } from './ui'

type CategoryTagFieldsProps = {
  category: string
  tags: string[]
  onCategoryChange: (category: string) => void
  onTagsChange: (tags: string[]) => void
  categories: string[]
  suggestTags: (category: string, query: string, selected: string[]) => string[]
  getColor: (category?: string | null) => string
}

const CHOICE_CLASS = 'inline-flex h-8 items-center gap-1.5 rounded-lg border border-line px-2.5 text-xs text-soft hover:bg-hover hover:text-ink'

export const CategoryTagFields = ({ category, tags, onCategoryChange, onTagsChange, categories, suggestTags, getColor }: CategoryTagFieldsProps) => {
  const [tagQuery, setTagQuery] = useState('')
  const id = useId()
  const search = category.trim().toLocaleLowerCase()
  const known = categories.find(item => item.toLocaleLowerCase() === search)
  const categoryChoices = categories.filter(item => known ? item !== known : item.toLocaleLowerCase().includes(search)).slice(0, 6)

  const addTags = (value: string) => {
    const next = [...tags]
    value.split(',').map(tag => tag.trim().replace(/^#+/, '')).filter(Boolean).forEach(tag => {
      if (!next.some(item => item.toLocaleLowerCase() === tag.toLocaleLowerCase())) next.push(tag)
    })
    if (next.length !== tags.length) onTagsChange(next)
    setTagQuery('')
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div>
        <label htmlFor={`${id}-category`} className="mb-1.5 block text-sm font-semibold">카테고리</label>
        <input
          id={`${id}-category`}
          value={category}
          onChange={event => onCategoryChange(event.target.value)}
          onBlur={() => { if (known && known !== category) onCategoryChange(known) }}
          autoComplete="off"
          placeholder="고르거나 새로 입력"
          className="field"
        />
        <div className="mt-2 flex flex-wrap gap-1.5">
          {categoryChoices.map(item => (
            <button key={item} type="button" onClick={() => onCategoryChange(item)} className={CHOICE_CLASS}><CategoryDot color={getColor(item)} />{item}</button>
          ))}
        </div>
        {search && !known && <p className="mt-2 text-xs text-soft">새 카테고리로 추가됩니다.</p>}
      </div>
      <div>
        <label htmlFor={`${id}-tags`} className="mb-1.5 block text-sm font-semibold">태그</label>
        {tags.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {tags.map(tag => (
              <button key={tag} type="button" aria-label={`${tag} 태그 빼기`} onClick={() => onTagsChange(tags.filter(item => item !== tag))} className="inline-flex h-8 items-center gap-1 rounded-lg bg-accent-soft px-2.5 text-xs font-semibold text-accent-ink">
                #{tag}<Icon name="close" className="h-3.5 w-3.5" />
              </button>
            ))}
          </div>
        )}
        <input
          id={`${id}-tags`}
          value={tagQuery}
          onChange={event => event.target.value.includes(',') ? addTags(event.target.value) : setTagQuery(event.target.value)}
          onKeyDown={event => {
            if (event.key !== 'Enter' || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing || !tagQuery.trim()) return
            event.preventDefault()
            addTags(tagQuery)
          }}
          // 입력만 하고 Enter를 누르지 않은 태그도 빠뜨리지 않는다.
          onBlur={() => addTags(tagQuery)}
          autoComplete="off"
          placeholder="입력하고 Enter"
          className="field"
        />
        <div className="mt-2 flex flex-wrap gap-1.5">
          {suggestTags(category.trim(), tagQuery, tags).slice(0, 6).map(tag => (
            <button key={tag} type="button" onMouseDown={event => event.preventDefault()} onClick={() => addTags(tag)} className={CHOICE_CLASS}>#{tag}</button>
          ))}
        </div>
      </div>
    </div>
  )
}
