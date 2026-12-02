// @vitest-environment happy-dom
import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { makeTFile } from '../../test/fakes/fakeApp'
import { Notice } from '../../test/mocks/obsidian'
import { ChatUserMessage } from '../../types/chat'
import { MentionableBlock, MentionableBlockData } from '../../types/mentionable'
import { MAX_BLOCK_COUNT } from '../chat-input/ChatUserInput'

import { useMentionables } from './useMentionables'

const selection = (startLine = 1): MentionableBlockData => ({
  content: `line ${startLine}`,
  file: makeTFile('notes/a.md'),
  path: 'notes/a.md',
  startLine,
  endLine: startLine,
})

const block = (startLine: number): MentionableBlock => ({
  type: 'block',
  ...selection(startLine),
})

const emptyInput = (
  mentionables: ChatUserMessage['mentionables'] = [],
): ChatUserMessage => ({
  role: 'user',
  content: null,
  promptContent: null,
  id: 'input',
  mentionables,
})

const setup = (mentionables: ChatUserMessage['mentionables'] = []) => {
  const inputMessage = emptyInput(mentionables)
  const setInputMessage = vi.fn()
  const highlightMentionable = vi.fn()
  const hook = renderHook(() =>
    useMentionables({ inputMessage, setInputMessage, highlightMentionable }),
  )
  return { ...hook, inputMessage, setInputMessage, highlightMentionable }
}

describe('useMentionables', () => {
  beforeEach(() => {
    Notice.messages.length = 0
  })

  it('adds the selection to the input box', () => {
    const { result, inputMessage, setInputMessage, highlightMentionable } =
      setup()

    act(() => result.current.addSelectionToChat(selection()))

    expect(setInputMessage).toHaveBeenCalledTimes(1)
    const updater = setInputMessage.mock.calls[0][0] as (
      prev: ChatUserMessage,
    ) => ChatUserMessage
    const next = updater(inputMessage)
    expect(next.mentionables).toHaveLength(1)
    expect(next.mentionables[0]).toMatchObject({
      type: 'block',
      path: 'notes/a.md',
      startLine: 1,
      endLine: 1,
      content: 'line 1',
    })
    expect(highlightMentionable).toHaveBeenCalledTimes(1)
  })

  it('ignores a selection that is already in the input', () => {
    const data = selection()
    const { result, setInputMessage, highlightMentionable } = setup([block(1)])

    act(() => result.current.addSelectionToChat(data))

    expect(setInputMessage).not.toHaveBeenCalled()
    expect(highlightMentionable).not.toHaveBeenCalled()
  })

  it('stops at the excerpt limit with a notice', () => {
    const existing = Array.from({ length: MAX_BLOCK_COUNT }, (_, index) =>
      block(index + 1),
    )
    const { result, setInputMessage } = setup(existing)

    act(() => result.current.addSelectionToChat(selection(99)))

    expect(setInputMessage).not.toHaveBeenCalled()
    expect(Notice.messages).toEqual([
      `Up to ${MAX_BLOCK_COUNT} excerpts are allowed to be added`,
    ])
  })
})
