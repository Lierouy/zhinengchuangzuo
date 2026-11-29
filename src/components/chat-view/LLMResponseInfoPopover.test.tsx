// @vitest-environment happy-dom
import { render } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'

import type { ResponseUsage } from '../../types/response'

import LLMResponseInfoPopover, {
  formatTimestamp,
} from './LLMResponseInfoPopover'

/**
 * Radix renders `Popover.Content` only after the trigger is opened. The rows are
 * what this file asserts on, so the parts are flattened into plain elements.
 */
vi.mock('@radix-ui/react-popover', () => ({
  Root: ({ children }: { children: ReactNode }) => <>{children}</>,
  Trigger: ({ children }: { children: ReactNode }) => <>{children}</>,
  Content: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}))

type PopoverProps = {
  usage?: ResponseUsage | null
  model?: string | null
  createdAt?: number
}

function renderPopover(props: PopoverProps = {}): HTMLElement {
  return render(<LLMResponseInfoPopover usage={null} model={null} {...props} />)
    .container
}

const labelsOf = (container: HTMLElement): string[] =>
  Array.from(
    container.querySelectorAll(
      '.zncz-llm-info-token-row, .zncz-llm-info-footer-row',
    ),
  ).map((row) => row.querySelector('span')?.textContent ?? '')

const valuesOf = (container: HTMLElement): string[] =>
  Array.from(
    container.querySelectorAll(
      '.zncz-llm-info-token-value, .zncz-llm-info-footer-value',
    ),
  ).map((value) => value.textContent ?? '')

describe('formatTimestamp', () => {
  it('formats a local timestamp on a 24-hour clock, down to the second', () => {
    // Built from local parts so the assertion does not depend on the time zone.
    const timestamp = new Date(2026, 10, 14, 23, 52, 4).getTime()

    expect(formatTimestamp(timestamp)).toBe('2026-11-14 / 23:52:04')
  })

  it('pads single-digit parts', () => {
    const timestamp = new Date(2026, 0, 5, 9, 8, 7).getTime()

    expect(formatTimestamp(timestamp)).toBe('2026-01-05 / 09:08:07')
  })

  it('keeps midnight on the 24-hour clock', () => {
    const timestamp = new Date(2026, 0, 1, 0, 0, 0).getTime()

    expect(formatTimestamp(timestamp)).toBe('2026-01-01 / 00:00:00')
  })
})

describe('LLMResponseInfoPopover rows', () => {
  it('keeps every label and leaves the values empty without usage', () => {
    const container = renderPopover()

    expect(labelsOf(container)).toEqual([
      '输入：',
      '输出：',
      '时间：',
      '模型：',
    ])
    expect(valuesOf(container)).toEqual(['', '', '', ''])
  })

  it('renders the counts when usage is present', () => {
    const container = renderPopover({
      usage: { prompt_tokens: 938, completion_tokens: 4570 },
    })

    expect(valuesOf(container)).toEqual(['938', '4570', '', ''])
  })

  it('blanks a zero count instead of showing it', () => {
    const container = renderPopover({
      usage: { prompt_tokens: 0, completion_tokens: 12 },
    })

    expect(valuesOf(container)).toEqual(['', '12', '', ''])
  })

  it('renders the time next to the counts', () => {
    const createdAt = new Date(2026, 10, 15, 0, 27, 35).getTime()
    const container = renderPopover({
      usage: { prompt_tokens: 938, completion_tokens: 4570 },
      createdAt,
    })

    expect(valuesOf(container)).toEqual([
      '938',
      '4570',
      '2026-11-15 / 00:27:35',
      '',
    ])
  })

  it('renders the model name when there is one', () => {
    const container = renderPopover({ model: 'deepseek-v4.1-flash-1017' })

    expect(valuesOf(container)).toEqual([
      '',
      '',
      '',
      'deepseek-v4.1-flash-1017',
    ])
  })
})
