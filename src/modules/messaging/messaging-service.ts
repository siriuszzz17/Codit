// Fachada de compatibilidade: a lógica vive em messaging-service-*.ts.
export type {
  ChatMemberProfile,
  ConversationSummary,
  ChatMessageReplyPreview,
  ChatMessageItem,
  ListConversationMessagesOptions,
  MessagingServiceErrorDetails,
} from "@/modules/messaging/messaging-service-core";
export {
  MessagingValidationError,
  MessagingServiceError,
} from "@/modules/messaging/messaging-service-core";
export {
  listUserConversations,
  getOrCreateDirectConversation,
  createGroupConversation,
  addGroupMembers,
  leaveOrRemoveGroupMember,
  renameGroupConversation,
  updateSendReadReceiptsPreference,
  markConversationRead,
  notifyIncomingCall,
  touchUserLastSeen,
  setConversationPinnedMessage,
} from "@/modules/messaging/messaging-conversations-service";
export {
  listConversationMessages,
  sendConversationMessage,
  softDeleteConversationMessage,
  editConversationMessage,
  toggleMessageReaction,
  searchConversationMessages,
} from "@/modules/messaging/messaging-messages-service";
export {
  sendCodeConversationMessage,
  sendImageConversationMessage,
  sendFileConversationMessage,
  sendAudioConversationMessage,
  getSignedChatAttachmentUrl,
  sendProjectShareConversationMessage,
} from "@/modules/messaging/messaging-attachments-service";
