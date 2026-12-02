// @vitest-environment happy-dom
import type { WorkspaceLeaf } from 'obsidian'
import { describe, expect, it, vi } from 'vitest'

import { ChatView } from './ChatView'
import type ZhinengchuangzuoPlugin from './main'
import { makeTFile } from './test/fakes/fakeApp'
import type { MentionableBlockData } from './types/mentionable'

// The selection handoff is the only concern here; the React tree is irrelevant.
vi.mock('./components/chat-view/Chat', () => ({ default: () => null }))

const block = (startLine: number): MentionableBlockData => ({
  content: `line ${startLine}`,
  file: makeTFile('notes/a.md'),
  path: 'notes/a.md',
  startLine,
  endLine: startLine,
})

function createView() {
  const view = new ChatView({} as WorkspaceLeaf, {} as ZhinengchuangzuoPlugin)
  const chat = {
    addSelectionToChat: vi.fn(),
    startHandleStream: vi.fn(async () => {}),
    isStreaming: () => false,
  }
  ;(view as unknown as { chatRef: { current: typeof chat } }).chatRef.current =
    chat
  return { view, chat }
}

describe('ChatView selection handoff', () => {
  it('queues selections until the initial conversation is settled', () => {
    const { view, chat } = createView()
    const data = block(1)

    view.addSelectionToChat(data)
    expect(chat.addSelectionToChat).not.toHaveBeenCalled()

    view.settleInitialConversation()
    expect(chat.addSelectionToChat).toHaveBeenCalledTimes(1)
    expect(chat.addSelectionToChat).toHaveBeenCalledWith(data)
  })

  it('forwards selections once settled', () => {
    const { view, chat } = createView()
    view.settleInitialConversation()
    const data = block(2)

    view.addSelectionToChat(data)

    expect(chat.addSelectionToChat).toHaveBeenCalledWith(data)
  })

  it('drops queued selections when the view closes', async () => {
    const { view, chat } = createView()
    view.addSelectionToChat(block(1))

    await view.onClose()
    view.settleInitialConversation()

    expect(chat.addSelectionToChat).not.toHaveBeenCalled()
  })
})
