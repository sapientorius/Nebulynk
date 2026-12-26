// Only the snapshot was shared. Later edits to the source may be private.
export function hideForwardSource(message) {
  const snippet = message.forward_source_snapshot?.source_message_snippet
  const forwarded = message.forward_source_message_id || message.forward_preview
  message.forward_preview = forwarded ? {
    can_access_source: false,
    source_message_id: null,
    source_channel_id: null,
    source_channel_name: null,
    source_author_display_name: null,
    source_message_snippet: snippet?.slice(0, 160) || null,
    source_url: null
  } : null
  delete message.forward_source_message_id
  delete message.forward_source_channel_id
  delete message.forward_source_snapshot
  return message
}
