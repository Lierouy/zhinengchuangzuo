import type { Editor, MarkdownView, PluginManifest } from 'obsidian'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { CHAT_VIEW_TYPE } from './constants'
import ZhinengchuangzuoPlugin from './main'
import { createFakeApp, makeTFile } from './test/fakes/fakeApp'
import { Notice } from './test/mocks/obsidian'

const mocks = vi.hoisted(() => {
  class FakeChatView {
    leaf = { id: 'chat-leaf' }
    addSelectionToChat = vi.fn()
  }
  return { FakeChatView }
})

// Keeps the plugin's import graph away from the Chat component tree.
vi.mock('./ChatView', () => ({ ChatView: mocks.FakeChatView }))
vi.mock('./settings/SettingTab', () => ({
  ZhinengchuangzuoSettingTab: class {},
}))

type FakeLeaf = {
  view: unknown
  setViewState: (state: unknown) => Promise<void>
}

function setup() {
  const { app } = createFakeApp()
  const workspace = app.workspace as unknown as {
    getLeavesOfType: () => FakeLeaf[]
    revealLeaf: (leaf: unknown) => Promise<void>
    getActiveViewOfType: () => MarkdownView | null
    getRightLeaf: (create: boolean) => FakeLeaf | null
  }

  let leaves: FakeLeaf[] = []
  let activeView: MarkdownView | null = null
  let rightLeaf: FakeLeaf | null = null
  const revealLeaf = vi.fn(async () => {})
  workspace.getLeavesOfType = () => leaves
  workspace.revealLeaf = revealLeaf
  workspace.getActiveViewOfType = () => activeView
  workspace.getRightLeaf = () => rightLeaf

  const plugin = new ZhinengchuangzuoPlugin(app, {} as PluginManifest)
  return {
    plugin,
    revealLeaf,
    setLeaves: (next: FakeLeaf[]) => {
      leaves = next
    },
    setActiveView: (next: MarkdownView | null) => {
      activeView = next
    },
    setRightLeaf: (next: FakeLeaf | null) => {
      rightLeaf = next
    },
  }
}

function createEditor(getSelection: () => string = () => 'hello'): Editor {
  return {
    getSelection,
    getCursor: () => ({ line: 0, col: 0 }),
    getValue: () => 'hello\nworld',
  } as unknown as Editor
}

const view = { file: makeTFile('notes/a.md') } as unknown as MarkdownView

const openLeaf = (view: unknown): FakeLeaf => ({
  view,
  setViewState: vi.fn(async () => {}),
})

describe('addSelectionToChat', () => {
  beforeEach(() => {
    Notice.messages.length = 0
  })

  it('does nothing while the chat view is closed', async () => {
    const { plugin, revealLeaf } = setup()

    await plugin.addSelectionToChat(createEditor(), view)

    expect(revealLeaf).not.toHaveBeenCalled()
    expect(Notice.messages).toEqual([])
  })

  it('reveals the open chat view and adds the selection', async () => {
    const { plugin, revealLeaf, setLeaves } = setup()
    const chatView = new mocks.FakeChatView()
    setLeaves([openLeaf(chatView)])

    await plugin.addSelectionToChat(createEditor(), view)

    expect(revealLeaf).toHaveBeenCalledWith(chatView.leaf)
    expect(chatView.addSelectionToChat).toHaveBeenCalledWith(
      expect.objectContaining({
        content: 'hello',
        path: 'notes/a.md',
        startLine: 1,
        endLine: 1,
      }),
    )
  })

  it('drops the selection when the view closes while reading it', async () => {
    const { plugin, revealLeaf, setLeaves } = setup()
    const chatView = new mocks.FakeChatView()
    setLeaves([openLeaf(chatView)])
    const editor = createEditor(() => {
      setLeaves([])
      return 'hello'
    })

    await plugin.addSelectionToChat(editor, view)

    expect(revealLeaf).not.toHaveBeenCalled()
    expect(chatView.addSelectionToChat).not.toHaveBeenCalled()
  })

  it('adds the selection through activateChatView (ribbon entry)', async () => {
    const { plugin, revealLeaf, setLeaves } = setup()
    const chatView = new mocks.FakeChatView()
    const leaf = openLeaf(chatView)
    setLeaves([leaf])
    const data = {
      content: 'hello',
      file: makeTFile('notes/a.md'),
      path: 'notes/a.md',
      startLine: 1,
      endLine: 1,
    }

    await plugin.activateChatView(data)

    expect(chatView.addSelectionToChat).toHaveBeenCalledWith(data)
    expect(revealLeaf).toHaveBeenCalledWith(chatView.leaf)
  })

  it('reports a failure instead of rejecting', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { plugin, setLeaves } = setup()
    const chatView = new mocks.FakeChatView()
    setLeaves([openLeaf(chatView)])
    ;(
      plugin.app.workspace as unknown as {
        revealLeaf: () => Promise<void>
      }
    ).revealLeaf = vi.fn(async () => {
      throw new Error('boom')
    })

    await expect(
      plugin.addSelectionToChat(createEditor(), view),
    ).resolves.toBeUndefined()

    expect(Notice.messages[0]).toContain('Failed to add the selection')
    consoleError.mockRestore()
  })
})

describe('openChatView', () => {
  beforeEach(() => {
    Notice.messages.length = 0
  })

  it('creates the view in the right sidebar when it is closed', async () => {
    const { plugin, revealLeaf, setLeaves, setRightLeaf } = setup()
    const chatView = new mocks.FakeChatView()
    const leaf: FakeLeaf = {
      view: null,
      setViewState: vi.fn(async () => {
        leaf.view = chatView
        setLeaves([leaf])
      }),
    }
    setRightLeaf(leaf)

    await plugin.openChatView()

    expect(leaf.setViewState).toHaveBeenCalledWith({
      type: CHAT_VIEW_TYPE,
      active: true,
    })
    expect(revealLeaf).toHaveBeenCalledWith(chatView.leaf)
  })

  it('does not recreate a view that is already open', async () => {
    const { plugin, revealLeaf, setLeaves, setRightLeaf } = setup()
    const chatView = new mocks.FakeChatView()
    const leaf = openLeaf(chatView)
    setLeaves([leaf])
    const spareLeaf = openLeaf(new mocks.FakeChatView())
    setRightLeaf(spareLeaf)

    await plugin.openChatView()

    expect(leaf.setViewState).not.toHaveBeenCalled()
    expect(spareLeaf.setViewState).not.toHaveBeenCalled()
    expect(revealLeaf).toHaveBeenCalledWith(chatView.leaf)
  })

  it('reports when no sidebar leaf can host the view', async () => {
    const { plugin, revealLeaf } = setup()

    await plugin.openChatView()

    expect(revealLeaf).not.toHaveBeenCalled()
    expect(Notice.messages[0]).toContain('no sidebar leaf')
  })

  it('reports a failure instead of rejecting', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { plugin, setRightLeaf } = setup()
    setRightLeaf({
      view: null,
      setViewState: vi.fn(async () => {
        throw new Error('boom')
      }),
    })

    await expect(plugin.openChatView()).resolves.toBeUndefined()

    expect(Notice.messages[0]).toContain('Failed to open the chat view')
    consoleError.mockRestore()
  })
})
