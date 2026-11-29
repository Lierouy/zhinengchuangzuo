import { beforeEach, describe, expect, it, vi } from 'vitest'

import type ZhinengchuangzuoPlugin from '../main'
import { Notice } from '../test/mocks/obsidian'

import { handleCurrentFile } from './handleCurrentFile'

// Keeps the command's import graph away from the Chat component tree; this test
// only exercises the "no chat view" early return.
vi.mock('../ChatView', () => ({
  ChatView: class ChatView {
    isStreaming = () => false
  },
}))

function createPlugin(leaves: unknown[] = []) {
  const openChatView = vi.fn()
  const plugin = {
    app: {
      workspace: {
        getLeavesOfType: () => leaves,
        // The command must return before touching the active file.
        getActiveFile: () => {
          throw new Error('the active file must not be read')
        },
      },
    },
    handleInProgress: false,
    settings: {},
    openChatView,
  } as unknown as ZhinengchuangzuoPlugin
  return { plugin, openChatView }
}

describe('handleCurrentFile', () => {
  beforeEach(() => {
    Notice.messages.length = 0
  })

  it('does nothing while the chat view is closed', async () => {
    const { plugin, openChatView } = createPlugin()

    await handleCurrentFile(plugin)

    expect(plugin.handleInProgress).toBe(false)
    expect(openChatView).not.toHaveBeenCalled()
    expect(Notice.messages).toEqual([])
  })
})
