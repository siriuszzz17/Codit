export {
  hasPublicCustomizationSchema,
  mergeSelfPublicProfileFallback,
  normalizePublicProfileRow,
  SocialServiceError,
  SocialValidationError,
  type BlockedUserItem,
  type CommunityFeedCursor,
  type CommunityFeedSort,
  type CommunityProjectCard,
  type CommunityProjectsPage,
  type FriendshipListItem,
  type FriendshipRelationStatus,
  type ProjectCommentWithAuthor,
  type PublicProfileBundle,
  type RawPublicProfileDbRow,
  type SocialRelationSummary,
  type SocialServiceErrorDetails,
  type UserFriendshipsBundle,
} from "@/modules/social/social-types";

export {
  getProfileFriendCount,
  getPublicProfileBundle,
  getPublicProfileById,
  getPublicProfileByUsername,
  searchCommunityUsers,
} from "@/modules/social/social-profiles-service";

export {
  acceptFriendRequest,
  listUserFriendships,
  removeFriendship,
  resolveRelationStatus,
  sendFriendRequest,
} from "@/modules/social/social-friendships-service";

export {
  cloneProjectToMySandbox,
  createProjectComment,
  deleteProjectComment,
  getCommunityProjectById,
  getCommunityProjectCardById,
  listCommunityProjects,
  listProjectComments,
  listVisibleProjectsByAuthor,
  toggleProjectLike,
} from "@/modules/social/social-projects-service";

export {
  blockUser,
  checkUsersBlocked,
  listBlockedUsers,
  submitModerationReport,
  unblockUser,
} from "@/modules/social/social-moderation-service";
