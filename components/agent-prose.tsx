'use client'

import { Fragment, type ReactNode } from 'react'

type Block =
  | { type: 'h2'; content: string }
  | { type: 'list'; ordered: boolean; items: string[] }
  | { type: 'p'; content: string }

function isListLine(line: string): { ordered: boolean } | null {
  if (/^\s*[-*]\s+/.test(line)) return { ordered: false }
  if (/^\s*\d+\.\s+/.test(line)) return { ordered: true }
  return null
}

function parseBlocks(text: string): Block[] {
  const lines = text.split('\n')
  const blocks: Block[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]

    // Skip blank lines between blocks
    if (line.trim() === '') {
      i++
      continue
    }

    // Heading
    if (line.startsWith('## ')) {
      blocks.push({ type: 'h2', content: line.slice(3).trim() })
      i++
      continue
    }

    // List (consecutive list-prefixed lines)
    const listKind = isListLine(line)
    if (listKind) {
      const items: string[] = []
      while (i < lines.length && isListLine(lines[i])) {
        items.push(lines[i].replace(/^\s*(?:[-*]|\d+\.)\s+/, '').trim())
        i++
      }
      blocks.push({ type: 'list', ordered: listKind.ordered, items })
      continue
    }

    // Paragraph (collect consecutive content lines)
    const buf: string[] = []
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].startsWith('## ') &&
      !isListLine(lines[i])
    ) {
      buf.push(lines[i].trim())
      i++
    }
    blocks.push({ type: 'p', content: buf.join(' ') })
  }

  return blocks
}

/**
 * Inline emphasis: **bold**. Graceful fallback for unmatched `**` during
 * mid-stream — incomplete pairs render as literal text and resolve when
 * the closing token arrives.
 */
function renderInline(text: string): ReactNode {
  const nodes: ReactNode[] = []
  let remaining = text
  let key = 0
  while (remaining.length > 0) {
    const m = remaining.match(/\*\*([^*\n]+)\*\*/)
    if (!m || m.index === undefined) {
      nodes.push(<Fragment key={key++}>{remaining}</Fragment>)
      break
    }
    if (m.index > 0) {
      nodes.push(
        <Fragment key={key++}>{remaining.slice(0, m.index)}</Fragment>,
      )
    }
    nodes.push(
      <strong key={key++} className="font-medium text-ink">
        {m[1]}
      </strong>,
    )
    remaining = remaining.slice(m.index + m[0].length)
  }
  return nodes
}

type Props = {
  text: string
  variant?: 'agent' | 'synthesis'
}

export function AgentProse({ text, variant = 'agent' }: Props) {
  if (!text.trim()) return null
  const blocks = parseBlocks(text)

  const headingClass =
    variant === 'synthesis'
      ? 'mt-7 first:mt-0 font-mono text-[10px] uppercase tracking-widest text-accent'
      : 'mt-6 first:mt-0 font-mono text-[10px] uppercase tracking-widest text-accent'

  const bodyClass =
    variant === 'synthesis'
      ? 'font-mono text-[14px] leading-[1.75] text-ink-dim'
      : 'font-mono text-[13.5px] leading-[1.7] text-ink-dim'

  return (
    <div className="space-y-3.5">
      {blocks.map((b, idx) => {
        if (b.type === 'h2') {
          return (
            <h3 key={idx} className={headingClass}>
              {b.content}
            </h3>
          )
        }
        if (b.type === 'list') {
          const Tag = b.ordered ? 'ol' : 'ul'
          return (
            <Tag
              key={idx}
              className={`${bodyClass} space-y-1.5 pl-5 ${
                b.ordered ? 'list-decimal' : 'list-disc'
              } marker:text-muted`}
            >
              {b.items.map((item, j) => (
                <li key={j}>{renderInline(item)}</li>
              ))}
            </Tag>
          )
        }
        return (
          <p key={idx} className={bodyClass}>
            {renderInline(b.content)}
          </p>
        )
      })}
    </div>
  )
}
