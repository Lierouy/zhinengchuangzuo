import { Notice } from 'obsidian'
import { useCallback } from 'react'

import { ChatUserMessage } from '../../types/chat'
import { MentionableBlock, MentionableBlockData } from '../../types/mentionable'
import {
  getMentionableKey,
  serializeMentionable,
} from '../../utils/chat/mentionable'
import { MAX_BLOCK_COUNT } from '../chat-input/ChatUserInput'

type UseMentionablesParams = {
  inputMessage: ChatUserMessage
  setInputMessage: React.Dispatch<React.SetStateAction<ChatUserMessage>>
  highlightMentionable: (key: string | null) => void
}

type UseMentionables = {
  /** Adds an editor selection as a quoted excerpt to the input box. */
  addSelectionToChat: (selectedBlock: MentionableBlockData) => void
}

function countBlocks(message: ChatUserMessage): number {
  return message.mentionables.filter((m) => m.type === 'block').length
}

/**
 * Adds a selected text block to the input box. Duplicates and the excerpt limit
 * are enforced here so every entry point behaves the same.
 */
export function useMentionables({
  inputMessage,
  setInputMessage,
  highlightMentionable,
}: UseMentionablesParams): UseMentionables {
  const addSelectionToChat = useCallback(
    (selectedBlock: MentionableBlockData) => {
      const mentionable: MentionableBlock = {
        type: 'block',
        ...selectedBlock,
      }
      const mentionableKey = getMentionableKey(
        serializeMentionable(mentionable),
      )

      const exists = inputMessage.mentionables.some(
        (m) => getMentionableKey(serializeMentionable(m)) === mentionableKey,
      )
      if (exists) return

      if (countBlocks(inputMessage) >= MAX_BLOCK_COUNT) {
        new Notice(`Up to ${MAX_BLOCK_COUNT} excerpts are allowed to be added`)
        return
      }

      setInputMessage((prev) => ({
        ...prev,
        mentionables: [...prev.mentionables, mentionable],
      }))
      highlightMentionable(mentionableKey)
    },
    [highlightMentionable, inputMessage, setInputMessage],
  )

  return { addSelectionToChat }
}
