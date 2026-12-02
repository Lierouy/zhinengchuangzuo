import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ItemView, WorkspaceLeaf } from 'obsidian'
import React from 'react'
import { Root, createRoot } from 'react-dom/client'

import Chat, { ChatRef } from './components/chat-view/Chat'
import { CHAT_VIEW_TYPE } from './constants'
import { AppProvider } from './contexts/app-context'
import { ChatViewProvider } from './contexts/chat-view-context'
import { PluginProvider } from './contexts/plugin-context'
import { SettingsProvider } from './contexts/settings-context'
import ZhinengchuangzuoPlugin from './main'
import { HandleStreamInput } from './types/chat'
import { MentionableBlockData } from './types/mentionable'

export class ChatView extends ItemView {
  private root: Root | null = null
  private queryClient: QueryClient | null = null
  private chatRef: React.RefObject<ChatRef | null> = React.createRef()
  /**
   * Selections that arrived before the conversation list finished loading. The
   * automatic "most recent conversation" load replaces the input box, so
   * applying them earlier would lose them.
   */
  private pendingSelections: MentionableBlockData[] = []
  private initialConversationSettled = false

  constructor(
    leaf: WorkspaceLeaf,
    private plugin: ZhinengchuangzuoPlugin,
  ) {
    super(leaf)
  }

  getViewType() {
    return CHAT_VIEW_TYPE
  }

  override getIcon() {
    return 'user-round-pen'
  }

  getDisplayText() {
    return '创作助手'
  }

  override async onOpen() {
    // A reopened view mounts a new Chat that loads the most recent conversation
    // again, so selections have to wait for that load.
    this.pendingSelections = []
    this.initialConversationSettled = false
    this.render()
  }

  override async onClose() {
    this.pendingSelections = []
    this.initialConversationSettled = false
    this.root?.unmount()
    this.root = null
    this.queryClient?.clear()
    this.queryClient = null
  }

  private render() {
    // `onOpen` is the only caller and `onClose` always disposes the previous
    // root, so the tree is always built on a fresh container.
    this.contentEl.empty()
    this.root = createRoot(this.contentEl)
    this.queryClient = new QueryClient({
      defaultOptions: {
        queries: {
          gcTime: 0, // Immediately garbage collect queries. It prevents memory leak on ChatView close.
        },
        mutations: {
          gcTime: 0, // Immediately garbage collect mutations. It prevents memory leak on ChatView close.
        },
      },
    })

    this.root.render(
      <ChatViewProvider chatView={this}>
        <PluginProvider plugin={this.plugin}>
          <AppProvider app={this.app}>
            <SettingsProvider
              settings={this.plugin.settings}
              setSettings={(newSettings) =>
                this.plugin.setSettings(newSettings)
              }
              addSettingsChangeListener={(listener) =>
                this.plugin.addSettingsChangeListener(listener)
              }
            >
              <QueryClientProvider client={this.queryClient}>
                <React.StrictMode>
                  <Chat
                    ref={this.chatRef}
                    onInitialConversationSettled={
                      this.settleInitialConversation
                    }
                  />
                </React.StrictMode>
              </QueryClientProvider>
            </SettingsProvider>
          </AppProvider>
        </PluginProvider>
      </ChatViewProvider>,
    )
  }

  async startHandleStream(input: HandleStreamInput) {
    await this.chatRef.current?.startHandleStream(input)
  }

  isStreaming(): boolean {
    return this.chatRef.current?.isStreaming() ?? false
  }

  /**
   * Marks the initial conversation load as finished and applies the selections
   * that arrived while it was running.
   */
  settleInitialConversation = (): void => {
    this.initialConversationSettled = true
    const pending = this.pendingSelections
    this.pendingSelections = []
    for (const block of pending) {
      this.chatRef.current?.addSelectionToChat(block)
    }
  }

  addSelectionToChat(selectedBlock: MentionableBlockData) {
    if (!this.initialConversationSettled) {
      this.pendingSelections.push(selectedBlock)
      return
    }
    this.chatRef.current?.addSelectionToChat(selectedBlock)
  }
}
