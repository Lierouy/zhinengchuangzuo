import { App, TFile } from 'obsidian'
import { useCallback, useEffect } from 'react'

import { ChatUserMessage } from '../../types/chat'
import { getOpenFiles } from '../../utils/obsidian'

type UseCurrentFileSyncParams = {
  app: App
  /**
   * Null while nothing is focused, e.g. right after a data reset, which leaves
   * the input untouched.
   */
  focusedMessageId: string | null
  setInputMessage: React.Dispatch<React.SetStateAction<ChatUserMessage>>
}

type Mentionables = ChatUserMessage['mentionables']

const withoutCurrentFile = (mentionables: Mentionables): Mentionables =>
  mentionables.some((m) => m.type === 'current-file')
    ? mentionables.filter((m) => m.type !== 'current-file')
    : mentionables

/**
 * Puts `file` first and drops any other current-file entry. Returns the same
 * array when nothing would change: a new array identity would mark the whole
 * conversation dirty and trigger a disk read + deep compare for nothing.
 */
function withCurrentFile(
  mentionables: Mentionables,
  file: TFile,
): Mentionables {
  const head = mentionables[0]
  const tail =
    head?.type === 'current-file'
      ? mentionables.slice(1)
      : mentionables.filter((m) => m.type !== 'current-file')
  const tailHasCurrentFile = tail.some((m) => m.type === 'current-file')

  if (
    head?.type === 'current-file' &&
    head.file?.path === file.path &&
    !tailHasCurrentFile
  ) {
    return mentionables
  }

  return [
    { type: 'current-file', file },
    ...tail.filter((m) => m.type !== 'current-file'),
  ]
}

/**
 * Keeps the `current-file` mentionable of the input box in sync with the active
 * editor: removed when no real file is open, otherwise replaced at position 0.
 */
export function useCurrentFileSync({
  app,
  focusedMessageId,
  setInputMessage,
}: UseCurrentFileSyncParams): void {
  const handleActiveLeafChange = useCallback(() => {
    const activeFile = app.workspace.getActiveFile()

    // If there's no active file or no open markdown files, remove any
    // existing `current-file` mentionables from the input.
    const openFiles = getOpenFiles(app)
    const noRealFileOpen = !activeFile || openFiles.length === 0

    if (noRealFileOpen) {
      setInputMessage((prev) => {
        const mentionables = withoutCurrentFile(prev.mentionables)
        return mentionables === prev.mentionables
          ? prev
          : { ...prev, mentionables }
      })
      return
    }

    if (!focusedMessageId) return

    setInputMessage((prev) => {
      const mentionables = withCurrentFile(prev.mentionables, activeFile)
      return mentionables === prev.mentionables
        ? prev
        : { ...prev, mentionables }
    })
  }, [app, focusedMessageId, setInputMessage])

  useEffect(() => {
    const workspace = app.workspace
    workspace.on('active-leaf-change', handleActiveLeafChange)
    workspace.on('layout-change', handleActiveLeafChange)
    return () => {
      workspace.off('active-leaf-change', handleActiveLeafChange)
      workspace.off('layout-change', handleActiveLeafChange)
    }
  }, [app.workspace, handleActiveLeafChange])
}
