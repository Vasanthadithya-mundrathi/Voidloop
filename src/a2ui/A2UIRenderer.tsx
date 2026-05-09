import { useMemo } from 'react'
import type { ReactNode } from 'react'
import type { A2UIComponent, A2UIDataEntry, A2UIMessage, BoundString } from '../shared/schemas'

type A2UIRendererProps = {
  messages: A2UIMessage[]
}

type RenderState = {
  root: string
  components: Map<string, A2UIComponent>
  data: Record<string, unknown>
}

export function A2UIRenderer({ messages }: A2UIRendererProps) {
  const renderState = useMemo(() => parseMessages(messages), [messages])

  if (!renderState) return null

  const resolve = (value: BoundString): string => {
    if ('literalString' in value) return value.literalString
    const parts = value.path.split('.')
    let cursor: unknown = renderState.data
    for (const part of parts) {
      if (typeof cursor !== 'object' || cursor === null) return ''
      cursor = (cursor as Record<string, unknown>)[part]
    }
    return String(cursor ?? '')
  }

  const renderComponent = (id: string): ReactNode => {
    const item = renderState.components.get(id)
    if (!item) return null
    const component = item.component

    if ('Card' in component) {
      return (
        <section className={`a2ui-card tone-${component.Card.tone ?? 'neutral'}`} key={id}>
          {renderComponent(component.Card.child)}
        </section>
      )
    }

    if ('Column' in component) {
      return (
        <div className="a2ui-column" key={id}>
          {component.Column.children.explicitList.map(renderComponent)}
        </div>
      )
    }

    if ('Row' in component) {
      return (
        <div className="a2ui-row" key={id}>
          {component.Row.children.explicitList.map(renderComponent)}
        </div>
      )
    }

    if ('Text' in component) {
      const Tag = component.Text.usageHint === 'h2' ? 'h2' : component.Text.usageHint === 'h3' ? 'h3' : 'p'
      return (
        <Tag className={`a2ui-text usage-${component.Text.usageHint ?? 'body'}`} key={id}>
          {resolve(component.Text.text)}
        </Tag>
      )
    }

    if ('Badge' in component) {
      return (
        <span className={`a2ui-badge tone-${component.Badge.tone ?? 'neutral'}`} key={id}>
          {resolve(component.Badge.label)}
        </span>
      )
    }

    if ('Button' in component) {
      return (
        <span
          className={`a2ui-action-chip tone-${component.Button.tone ?? 'neutral'}`}
          key={id}
        >
          {resolve(component.Button.label)}
        </span>
      )
    }

    if ('TextInput' in component) {
      return (
        <div className="a2ui-input a2ui-readonly-input" key={id}>
          <span>{resolve(component.TextInput.label)}</span>
          <strong>{resolve({ path: component.TextInput.path }) || component.TextInput.placeholder || 'Cockpit input'}</strong>
        </div>
      )
    }

    return <hr className="a2ui-divider" key={id} />
  }

  return <>{renderComponent(renderState.root)}</>
}

function parseMessages(messages: A2UIMessage[]): RenderState | null {
  const components = new Map<string, A2UIComponent>()
  let data: Record<string, unknown> = {}
  let root = ''

  for (const message of messages) {
    if ('surfaceUpdate' in message) {
      for (const component of message.surfaceUpdate.components) {
        components.set(component.id, component)
      }
    }
    if ('dataModelUpdate' in message) {
      data = { ...data, ...dataEntriesToObject(message.dataModelUpdate.contents) }
    }
    if ('beginRendering' in message) {
      root = message.beginRendering.root
    }
  }

  if (!root) return null
  return { root, components, data }
}

function dataEntriesToObject(entries: A2UIDataEntry[]): Record<string, unknown> {
  const data: Record<string, unknown> = {}
  for (const entry of entries) {
    if (entry.valueMap) {
      data[entry.key] = dataEntriesToObject(entry.valueMap)
    } else if (entry.valueNumber !== undefined) {
      data[entry.key] = entry.valueNumber
    } else if (entry.valueBoolean !== undefined) {
      data[entry.key] = entry.valueBoolean
    } else {
      data[entry.key] = entry.valueString ?? ''
    }
  }
  return data
}
