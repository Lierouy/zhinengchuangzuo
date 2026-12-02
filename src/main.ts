import isEqual from 'lodash.isequal'
import {
  Editor,
  MarkdownFileInfo,
  MarkdownView,
  Notice,
  Plugin,
  normalizePath,
} from 'obsidian'

import { ChatView } from './ChatView'
import { handleCurrentFile } from './commands/handleCurrentFile'
import { CHAT_VIEW_TYPE } from './constants'
import { ROOT_DIR } from './database/constants'
import {
  ZhinengchuangzuoSettings,
  zhinengchuangzuoSettingsSchema,
} from './settings/schema/setting.types'
import { parseZhinengchuangzuoSettings } from './settings/schema/settings'
import { ZhinengchuangzuoSettingTab } from './settings/SettingTab'
import { MentionableBlockData } from './types/mentionable'
import { disposeSearchIndex } from './utils/fuzzy-search'
import { ensureFolderExists, getMentionableBlockData } from './utils/obsidian'
import { CONSOLE_HINT, reportError } from './utils/reportError'

const arrayLength = (value: unknown): number =>
  Array.isArray(value) ? value.length : 0

/** True when parsing dropped providers or models that the file still contained. */
function lostSettingsEntries(
  raw: Record<string, unknown>,
  parsed: ZhinengchuangzuoSettings,
): boolean {
  return (
    arrayLength(raw.providers) > parsed.providers.length ||
    arrayLength(raw.chatModels) > parsed.chatModels.length
  )
}

export default class ZhinengchuangzuoPlugin extends Plugin {
  override settings!: ZhinengchuangzuoSettings
  settingsChangeListeners: ((newSettings: ZhinengchuangzuoSettings) => void)[] =
    []
  private dataResetListeners: (() => void)[] = []
  handleInProgress = false

  private get settingsFilePath(): string {
    return normalizePath(`${ROOT_DIR}/config.json`)
  }

  override async onload() {
    await this.loadSettings()

    this.registerView(CHAT_VIEW_TYPE, (leaf) => new ChatView(leaf, this))

    // This creates an icon in the left ribbon.
    this.addRibbonIcon('brain', '智能创作', () => this.openChatView())

    // This adds a simple command that can be triggered anywhere
    this.addCommand({
      id: 'open-new-chat',
      name: '开启助手会话',
      callback: () => this.openChatView(),
    })

    this.addCommand({
      id: 'add-selection-to-chat',
      name: '提交选中文本',
      editorCallback: (
        editor: Editor,
        ctx: MarkdownView | MarkdownFileInfo,
      ) => {
        void this.addSelectionToChat(editor, ctx)
      },
    })

    // Command: Handle current file
    this.addCommand({
      id: 'handle-current-file',
      name: '单独处理当前文件',
      callback: () => handleCurrentFile(this),
    })
    // This adds a settings tab so the user can configure various aspects of the plugin
    this.addSettingTab(new ZhinengchuangzuoSettingTab(this.app, this))
  }

  override onunload() {
    // The mention search index keeps module-level vault listeners; without this
    // a plugin reload would leave them attached to the old app instance.
    disposeSearchIndex()
  }

  // Save settings in user_data folder instead of plugin root
  /** Raw settings file, or `null` when it does not exist. Throws on bad JSON. */
  private async readSettingsFile(): Promise<Record<string, unknown> | null> {
    const filePath = this.settingsFilePath
    if (!(await this.app.vault.adapter.exists(filePath))) return null
    const content = await this.app.vault.adapter.read(filePath)
    return JSON.parse(content) as Record<string, unknown>
  }

  /** Keeps the previous file so normalization can never destroy it silently. */
  private async backupSettingsFile(): Promise<void> {
    const filePath = this.settingsFilePath
    if (!(await this.app.vault.adapter.exists(filePath))) return
    const content = await this.app.vault.adapter.read(filePath)
    await this.app.vault.adapter.write(`${filePath}.bak`, content)
  }

  override async loadData(): Promise<Record<string, unknown>> {
    try {
      return (await this.readSettingsFile()) ?? {}
    } catch (e) {
      console.error('Failed to load settings', e)
      return {}
    }
  }

  override async saveData(data: Record<string, unknown>): Promise<void> {
    const filePath = this.settingsFilePath

    await ensureFolderExists(this.app, filePath.split('/').slice(0, -1))

    const content = JSON.stringify(data, null, 2)
    await this.app.vault.adapter.write(filePath, content)
  }

  /**
   * Loads and normalizes the settings. The file is only rewritten when parsing
   * actually changed something, and never without keeping a backup first: the
   * schema replaces invalid arrays wholesale, so an unconditional write could
   * silently drop providers or models.
   */
  async loadSettings() {
    let raw: Record<string, unknown> | null = null
    let unreadable = false
    try {
      raw = await this.readSettingsFile()
    } catch (error) {
      unreadable = true
      console.error('Failed to parse settings', error)
    }

    const parsed = parseZhinengchuangzuoSettings(raw ?? {})
    this.settings = parsed

    if (unreadable) {
      await this.backupSettingsFile()
      await this.saveData(parsed)
      new Notice(
        'The settings file could not be read, backup was saved as config.json.bak',
      )
      return
    }

    // First run: create the file so it is easy to find and edit.
    if (raw === null) {
      await this.saveData(parsed)
      return
    }

    // Key order is irrelevant: only a real change should touch the file.
    if (isEqual(parsed, raw)) return

    await this.backupSettingsFile()
    await this.saveData(parsed)

    if (lostSettingsEntries(raw, parsed)) {
      new Notice(
        'Providers or models could not be read and were removed, backup was saved as config.json.bak',
      )
    }
  }

  async setSettings(newSettings: ZhinengchuangzuoSettings) {
    const validationResult =
      zhinengchuangzuoSettingsSchema.safeParse(newSettings)

    if (!validationResult.success) {
      new Notice(
        `Invalid settings: ${validationResult.error.issues.map((v) => v.message).join(', ')}`,
      )
      return
    }

    this.settings = newSettings
    await this.saveData(newSettings)
    this.settingsChangeListeners.forEach((listener) => listener(newSettings))
  }

  addSettingsChangeListener(
    listener: (newSettings: ZhinengchuangzuoSettings) => void,
  ) {
    this.settingsChangeListeners.push(listener)
    return () => {
      this.settingsChangeListeners = this.settingsChangeListeners.filter(
        (l) => l !== listener,
      )
    }
  }

  /** Subscribes to the "all user data was deleted" reset. */
  onDataReset(listener: () => void): () => void {
    this.dataResetListeners.push(listener)
    return () => {
      this.dataResetListeners = this.dataResetListeners.filter(
        (l) => l !== listener,
      )
    }
  }

  /** Tells open views that their cached data no longer exists on disk. */
  emitDataReset(): void {
    for (const listener of [...this.dataResetListeners]) {
      try {
        listener()
      } catch (error) {
        console.error('Data reset listener failed', error)
      }
    }
  }

  async openChatView() {
    try {
      // The editor always exists on a `MarkdownView`; only the view itself can be
      // missing (no note open, or a non-markdown leaf is active).
      const view = this.app.workspace.getActiveViewOfType(MarkdownView)
      if (!view) {
        await this.activateChatView()
        return
      }
      const selectedBlockData = await getMentionableBlockData(view.editor, view)
      await this.activateChatView(selectedBlockData ?? undefined)
    } catch (error) {
      reportError(`Failed to open the chat view, ${CONSOLE_HINT}`, error)
    }
  }

  /**
   * Focuses the chat view, creating it in the right sidebar when it is not open
   * yet, and adds the current selection to the input. A newly created view
   * queues the selection until its conversation list has loaded, because the
   * automatic "most recent conversation" load replaces the input box.
   */
  async activateChatView(selectedBlock?: MentionableBlockData) {
    let chatView = this.findChatView()

    if (!chatView) {
      const leaf = this.app.workspace.getRightLeaf(false)
      if (!leaf) {
        new Notice('Failed to open the chat view, no sidebar leaf is available')
        return
      }
      await leaf.setViewState({ type: CHAT_VIEW_TYPE, active: true })
      // Re-acquire after setViewState (React may have remounted the component)
      chatView = this.findChatView()
      if (!chatView) return
    }

    if (selectedBlock) {
      chatView.addSelectionToChat(selectedBlock)
    }
    await this.app.workspace.revealLeaf(chatView.leaf)
  }

  /** The open chat view, or null when its leaf is closed. */
  private findChatView(): ChatView | null {
    const leaf = this.app.workspace
      .getLeavesOfType(CHAT_VIEW_TYPE)
      .find((candidate) => candidate.view instanceof ChatView)
    const view = leaf?.view
    return view instanceof ChatView ? view : null
  }

  async addSelectionToChat(editor: Editor, view: MarkdownFileInfo) {
    try {
      // The selection is inserted into the chat view, so a closed view makes the
      // command a no-op instead of opening it and stealing focus.
      if (!this.findChatView()) return

      const data = await getMentionableBlockData(editor, view)
      if (!data) return

      // The view may have been closed while the selection was read.
      const chatView = this.findChatView()
      if (!chatView) return

      // bring leaf to foreground (uncollapse sidebar if it's collapsed)
      await this.app.workspace.revealLeaf(chatView.leaf)
      chatView.addSelectionToChat(data)
    } catch (error) {
      reportError(
        `Failed to add the selection to the chat, ${CONSOLE_HINT}`,
        error,
      )
    }
  }
}
