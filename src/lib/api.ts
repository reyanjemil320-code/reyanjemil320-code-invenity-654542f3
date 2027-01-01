const TOKEN_KEY = "invenity_session";

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string): void {
  try {
    localStorage.setItem(TOKEN_KEY, token);
  } catch {
    /* ignore */
  }
}

export function clearToken(): void {
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* ignore */
  }
}

export async function fetchJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, options);
  if (!res.ok) {
    let message = `${res.status} ${res.statusText}`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data?.error) message = data.error;
    } catch {
      /* keep default message */
    }
    // The HTTP status rides along on the error so callers can distinguish a
    // transient failure (5xx — worth one quiet retry) from a definite one
    // (401/429 — surface immediately).
    const err = new Error(message) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return (await res.json()) as T;
}

// The server's wording for "your session is gone". When a request sent WITH
// a token comes back with one of these, the token is dead (logged out
// elsewhere, banned, or the session store moved on): clear it immediately so
// the UI drops the zombie "signed-in" state instead of telling a signed-in
// visitor to "sign in first" on every action.
const DEAD_SESSION = /^(Sign in first|Not signed in|Sign in to)/i;

export async function fetchAuth<T>(url: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers = new Headers(options.headers ?? {});
  if (token) headers.set("Authorization", `Bearer ${token}`);
  try {
    return await fetchJson<T>(url, { ...options, headers });
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    if (token && DEAD_SESSION.test(message)) {
      clearToken();
      window.dispatchEvent(new CustomEvent("invenity:session-dead"));
    }
    throw err;
  }
}

export interface SiteStats {
  inventors: number;
  ideas: number;
  collabs: number;
}

export interface AuthUser {
  id: string;
  email: string;
  displayName: string | null;
  username?: string | null;
  avatar_url?: string | null;
  isAdmin: boolean;
}

/* ---------- Turso data types ---------- */

export interface Invention {
  id: string;
  user_id: string;
  title: string;
  description: string;
  category: string;
  status: string;
  location: string | null;
  // The technical explanation is private — present only when the viewer
  // is the inventor, an admin, or an approved requester.
  technical_details?: string | null;
  use_case?: string | null;
  industrial_application?: string | null;
  current_milestone?: string | null;
  patent_status: string | null;
  cover_image_url: string | null;
  video_url: string | null;
  gallery_urls: string[];
  views: number;
  // The invention was drafted by the AI Brainstorm engine ("AI brainstormed" badge).
  ai_brainstormed?: boolean;
  created_at: string;
  author?: { display_name: string | null; username: string | null };
}

export interface TechAccess {
  allowed: boolean;
  request_status: string | null;
  thread_id: string | null;
}

export interface InventionDetail {
  invention: Invention;
  author: {
    display_name: string | null;
    username: string | null;
    bio: string | null;
    location: string | null;
    avatar_url: string | null;
    whatsapp: string | null;
  } | null;
  related: Invention[];
  tech_access?: TechAccess;
}

export interface ProfileData {
  user_id: string;
  username: string | null;
  display_name: string | null;
  company: string | null;
  bio: string | null;
  location: string | null;
  website: string | null;
  twitter: string | null;
  whatsapp: string | null;
  avatar_url: string | null;
  created_at: string;
}

export interface AdminMember {
  user_id: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
  email: string | null;
  created_at: string;
  invention_count: number;
  isAdmin: boolean;
  banned: boolean;
}

export interface AdminPost {
  id: string;
  user_id: string;
  body: string;
  image_url: string | null;
  created_at: string;
  hidden: boolean;
  like_count: number;
  author_name: string | null;
  author_username: string | null;
}

export interface AdminOverview {
  members: AdminMember[];
  inventions: {
    id: string;
    user_id: string;
    title: string;
    category: string;
    created_at: string;
    hidden: boolean;
    has_video: boolean;
    has_image: boolean;
  }[];
  posts: AdminPost[];
  spark_posts: {
    id: string;
    user_id: string;
    title: string;
    video_url: string;
    created_at: string;
    author_name: string | null;
    author_username: string | null;
  }[];
  totals: { members: number; inventions: number; admins: number; posts: number; spark_posts: number };
}

/* ---------- Typed endpoint helpers ---------- */

export async function fetchInventions(params: {
  category?: string;
  author?: string;
  sort?: "created_at" | "views";
  limit?: number;
}): Promise<Invention[]> {
  const qs = new URLSearchParams();
  if (params.category && params.category !== "all") qs.set("category", params.category);
  if (params.author) qs.set("author", params.author);
  if (params.sort) qs.set("sort", params.sort);
  if (params.limit) qs.set("limit", String(params.limit));
  const res = await fetchJson<{ inventions: Invention[] }>(`/api/inventions-list${qs.size ? `?${qs}` : ""}`);
  return res.inventions;
}

export async function fetchInvention(id: string): Promise<InventionDetail> {
  return fetchJson<InventionDetail>(`/api/inventions-get?id=${encodeURIComponent(id)}`);
}

export async function fetchVotesTally(): Promise<{ tally: Record<string, number>; mine: Array<[string, string]> }> {
  // fetchAuth, not fetchJson: the server attaches the viewer's own votes
  // ("mine") to the tally when a session is present, so the arena can rotate
  // to matchups the viewer has not decided yet.
  return fetchAuth("/api/votes-list");
}

export async function fetchProfile(): Promise<{ profile: ProfileData | null; counts: { inventions: number; votesCast: number }; email: string }> {
  return fetchAuth("/api/profiles-get");
}

export async function fetchAdminOverview(): Promise<AdminOverview> {
  return fetchAuth("/api/auth/admin-extra");
}

/* ---------- Feed social hydration ---------- */

export async function fetchLikesSummary(
  postIds: string[],
  authorIds: string[],
): Promise<{ likes: Record<string, number>; liked: string[]; following: string[] }> {
  const qs = new URLSearchParams();
  if (postIds.length) qs.set("posts", postIds.join(","));
  if (authorIds.length) qs.set("authors", authorIds.join(","));
  return fetchAuth(`/api/auth/likes-summary?${qs.toString()}`);
}

/* ---------- The Network (posts) ---------- */

export interface NetworkPost {
  id: string;
  user_id: string;
  body: string;
  image_url: string | null;
  video_url?: string | null;
  invention_id: string | null;
  created_at: string;
  hidden?: boolean;
  like_count?: number;
  liked_by_viewer?: boolean;
  viewer_follows_author?: boolean;
  author: {
    display_name: string | null;
    username: string | null;
    avatar_url: string | null;
  };
  invention: {
    id: string;
    title: string;
    cover_image_url: string | null;
    category: string;
  } | null;
}

export async function fetchNetworkPosts(params: { limit?: number; author?: string } = {}): Promise<NetworkPost[]> {
  const qs = new URLSearchParams();
  if (params.limit) qs.set("limit", String(params.limit));
  if (params.author) qs.set("author", params.author);
  const res = await fetchJson<{ posts: NetworkPost[] }>(`/api/network-list${qs.size ? `?${qs}` : ""}`);
  return res.posts;
}

export async function createNetworkPost(input: { body: string; image_url?: string | null; video_url?: string | null; invention_id?: string | null }): Promise<{ id: string }> {
  return fetchAuth("/api/network-create", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export async function deleteNetworkPost(id: string): Promise<void> {
  await fetchAuth(`/api/network-delete?id=${encodeURIComponent(id)}`, { method: "DELETE" });
}

/* ---------- Technical explanation permissions ---------- */

export interface TechRequestIncoming {
  id: string;
  invention_id: string;
  invention_title: string;
  invention_cover: string | null;
  requester_id: string;
  requester_name: string;
  requester_username: string | null;
  requester_avatar: string | null;
  status: string;
  created_at: string;
}

export interface TechRequestOutgoing {
  id: string;
  invention_id: string;
  invention_title: string;
  invention_cover: string | null;
  inventor_name: string;
  inventor_username: string | null;
  status: string;
  created_at: string;
}

export async function requestTechExplanation(inventionId: string): Promise<{ status: string; thread_id: string | null }> {
  const res = await fetchAuth<{ ok: boolean; status: string; thread_id: string | null }>("/api/tech-request-create", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ invention_id: inventionId }),
  });
  return { status: res.status, thread_id: res.thread_id };
}

export async function fetchTechRequests(): Promise<{ incoming: TechRequestIncoming[]; outgoing: TechRequestOutgoing[] }> {
  return fetchAuth("/api/tech-requests-list");
}

export async function decideTechRequest(requestId: string, approve: boolean): Promise<void> {
  await fetchAuth("/api/tech-request-decide", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ request_id: requestId, approve }),
  });
}

/* ---------- Private chat ---------- */

export interface ChatThread {
  id: string;
  invention_id: string;
  invention_title: string;
  invention_cover: string | null;
  other_name: string;
  other_username: string | null;
  other_avatar: string | null;
  am_inventor: boolean;
  last_body: string | null;
  last_sender_id: string | null;
  message_count: number;
  last_message_at: string | null;
  created_at: string;
}

export interface ChatMessage {
  id: string;
  sender_id: string;
  sender_name: string | null;
  body: string;
  created_at: string;
  mine: boolean;
}

export async function fetchChatThreads(): Promise<ChatThread[]> {
  const res = await fetchAuth<{ threads: ChatThread[] }>("/api/chats-list");
  return res.threads;
}

export async function fetchChatMessages(threadId: string): Promise<ChatMessage[]> {
  const res = await fetchAuth<{ messages: ChatMessage[] }>(`/api/chats-messages?thread_id=${encodeURIComponent(threadId)}`);
  return res.messages;
}

export async function sendChatMessage(threadId: string, body: string): Promise<void> {
  await fetchAuth("/api/chats-send", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ thread_id: threadId, body }),
  });
}

/* ---------- Invention editing ---------- */

export interface InventionUpdateInput {
  id: string;
  title?: string;
  description?: string;
  category?: string;
  status?: string;
  location?: string;
  technical_details?: string;
  use_case?: string;
  industrial_application?: string;
  patent_status?: string;
  current_milestone?: string;
  cover_image_url?: string;
  video_url?: string;
  gallery_urls?: string[];
}

export async function updateInvention(input: InventionUpdateInput): Promise<void> {
  await fetchAuth("/api/inventions-update", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

/* ---------- Password change (every member, the admin included) ---------- */

export async function changePassword(input: { current_password: string; new_password: string }): Promise<void> {
  await fetchAuth("/api/auth/password-change", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

/* ---------- Social: likes + follows ---------- */

export async function toggleLike(postId: string): Promise<{ liked: boolean; count: number }> {
  return fetchAuth("/api/auth/likes-toggle", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ post_id: postId }),
  });
}

export async function toggleFollow(userId: string): Promise<{ following: boolean; followers: number }> {
  return fetchAuth("/api/auth/follow-toggle", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ user_id: userId }),
  });
}

/* ---------- Admin controller ---------- */

export async function adminBan(userId: string, ban: boolean): Promise<{ banned: boolean }> {
  const res = await fetchAuth<{ ok: boolean; banned: boolean }>("/api/auth/admin-ban", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ user_id: userId, ban }),
  });
  return { banned: res.banned };
}

export async function adminModerate(input: {
  type: "invention" | "post" | "spark";
  id: string;
  action: "delete" | "clear_video";
}): Promise<void> {
  await fetchAuth("/api/auth/admin-moderate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

/* ---------- Live-preview slides (admin-managed) ---------- */

export interface DeckSlide {
  image: string;
  video?: string | null;
  title: string;
  desc: string;
  tag: string;
  to: string;
}

export async function fetchSlides(): Promise<DeckSlide[] | null> {
  const res = await fetchJson<{ slides: DeckSlide[] | null }>("/api/auth/slides-get");
  return res.slides;
}

export async function saveSlides(slides: DeckSlide[]): Promise<void> {
  await fetchAuth("/api/auth/slides-set", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ slides }),
  });
}

/* ---------- Spark: direct video clips (no invention needed) ---------- */

export interface SparkPost {
  id: string;
  user_id: string;
  video_url: string;
  title: string;
  caption: string | null;
  created_at: string;
  comment_count?: number;
  author: { display_name: string | null; username: string | null; avatar_url?: string | null };
}

export async function fetchSparkPosts(): Promise<SparkPost[]> {
  const res = await fetchJson<{ posts: SparkPost[] }>("/api/auth/spark-list");
  return res.posts ?? [];
}

export async function createSparkPost(input: {
  video_url: string;
  title: string;
  caption?: string;
}): Promise<{ id: string }> {
  return fetchAuth<{ id: string }>("/api/auth/spark-create", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export async function deleteSparkPost(id: string): Promise<void> {
  await fetchAuth(`/api/auth/spark-delete?id=${encodeURIComponent(id)}`, { method: "DELETE" });
}

/* ---------- Comments on reel clips (spark_comments) ---------- */

export interface SparkComment {
  id: string;
  spark_id: string;
  user_id: string;
  body: string;
  created_at: string;
  author: { display_name: string | null; username: string | null; avatar_url: string | null };
}

export async function fetchSparkComments(sparkId: string): Promise<SparkComment[]> {
  const res = await fetchJson<{ comments: SparkComment[] }>(
    `/api/auth/spark-comments?spark_id=${encodeURIComponent(sparkId)}`,
  );
  return res.comments ?? [];
}

export async function addSparkComment(sparkId: string, body: string): Promise<SparkComment> {
  const res = await fetchAuth<{ comment: SparkComment }>("/api/auth/spark-comment", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ spark_id: sparkId, body }),
  });
  return res.comment;
}

export async function deleteSparkComment(id: string): Promise<void> {
  await fetchAuth(`/api/auth/spark-comment-delete?id=${encodeURIComponent(id)}`, { method: "DELETE" });
}

/* Send a spark to an Invenity member: the recipients are exactly the people
   the viewer follows AND already chats with — real connections only. */
export interface SparkRecipient {
  user_id: string;
  display_name: string;
  username: string | null;
  avatar_url: string | null;
  thread_id: string | null;
}

export async function fetchSparkRecipients(): Promise<SparkRecipient[]> {
  const res = await fetchAuth<{ recipients: SparkRecipient[] }>("/api/auth/spark-recipients", { method: "POST" });
  return res.recipients ?? [];
}

export async function sendSparkToThread(sparkId: string, threadId: string): Promise<void> {
  await fetchAuth("/api/auth/spark-share", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ spark_id: sparkId, thread_id: threadId }),
  });
}

/* ---------- Notifications (bell): follows, inbox, likes, views ---------- */

export interface NotificationItem {
  id: string;
  type: "follow" | "message" | "post_like" | "spark_like" | "view" | "tech_request" | string;
  ref_id: string | null;
  body: string | null;
  read: boolean;
  created_at: string;
  actor: { id: string; name: string; username: string | null; avatar: string | null };
}

export async function fetchNotifications(): Promise<{ items: NotificationItem[]; unread: number }> {
  return fetchAuth<{ items: NotificationItem[]; unread: number }>("/api/notifications-list", { method: "POST" });
}

export async function markNotificationsRead(id?: string): Promise<void> {
  await fetchAuth("/api/notifications-read", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(id ? { id } : {}),
  });
}

/* ---------- Friends (your inbox contacts) + direct messages ----------
 * Someone following you is auto-added to your inbox, and when you follow
 * back you are added to theirs — friends-list is exactly that graph. */

export interface Friend {
  id: string;
  name: string;
  username: string | null;
  avatar: string | null;
  follows_me: boolean;
  i_follow: boolean;
}

export async function fetchFriends(): Promise<Friend[]> {
  const res = await fetchAuth<{ friends: Friend[] }>("/api/friends-list", { method: "POST" });
  return res.friends ?? [];
}

export interface DmThread {
  thread_id: string;
  other: { id: string; name: string; avatar: string | null };
}

export async function openDm(userId: string): Promise<DmThread> {
  return fetchAuth<DmThread>("/api/dms-open", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ user_id: userId }),
  });
}

export interface DmMessage {
  id: string;
  mine: boolean;
  body: string;
  created_at: string;
}

export async function fetchDmMessages(threadId: string): Promise<DmMessage[]> {
  const res = await fetchAuth<{ messages: DmMessage[] }>(
    `/api/dms-messages?thread_id=${encodeURIComponent(threadId)}`,
    { method: "POST" },
  );
  return res.messages ?? [];
}

export async function sendDmMessage(threadId: string, body: string): Promise<void> {
  await fetchAuth("/api/dms-send", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ thread_id: threadId, body }),
  });
}

/* ---------- Group chats (inbox) ---------- */

export interface GroupThread {
  id: string;
  name: string;
  is_creator: boolean;
  members: number;
  last_body: string | null;
  last_message_at: string | null;
  created_at: string;
}

export async function fetchGroups(): Promise<GroupThread[]> {
  const res = await fetchAuth<{ groups: GroupThread[] }>("/api/groups-list", { method: "POST" });
  return res.groups ?? [];
}

export async function createGroup(name: string, memberIds: string[]): Promise<{ thread_id: string }> {
  return fetchAuth<{ thread_id: string }>("/api/groups-create", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, member_ids: memberIds }),
  });
}

export interface GroupMessage {
  id: string;
  mine: boolean;
  body: string;
  created_at: string;
  sender_id: string;
  sender_name: string;
  sender_avatar: string | null;
}

export async function fetchGroupMessages(threadId: string): Promise<GroupMessage[]> {
  const res = await fetchAuth<{ messages: GroupMessage[] }>(
    `/api/groups-messages?thread_id=${encodeURIComponent(threadId)}`,
    { method: "POST" },
  );
  return res.messages ?? [];
}

export async function sendGroupMessage(threadId: string, body: string): Promise<void> {
  await fetchAuth("/api/groups-send", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ thread_id: threadId, body }),
  });
}

/* ---------- Device video uploads (chunked, up to 200MB) ----------
 * The clip is sliced in the browser into ~2.4MB base64 pieces, uploaded to
 * the media endpoints and served back from /api/media/:id with Range
 * support, so a multi-MB clip actually streams instead of choking a single
 * request body. Feed/spark posts cap at 100MB, every other upload at 200MB. */
export const MAX_UPLOAD_BYTES = 200_000_000;
export const FEED_UPLOAD_BYTES = 100_000_000;
export interface UploadProgress {
  sent: number;
  total: number;
}

export async function uploadMediaChunked(
  file: File,
  onProgress?: (p: UploadProgress) => void,
  maxBytes: number = MAX_UPLOAD_BYTES,
): Promise<string> {
  const isVideo = file.type.startsWith("video/");
  const isImage = file.type.startsWith("image/");
  if (!isVideo && !isImage) throw new Error("Only videos and photos can be uploaded this way");
  if (file.size > maxBytes) {
    throw new Error(`Uploads can be up to ${Math.round(maxBytes / 1_000_000)}MB — this file is ${Math.round(file.size / 1_000_000)}MB`);
  }
  if (file.size < 1) throw new Error("That file is empty");

  const CHUNK_BYTES = 2_400_000; // raw bytes per piece
  const chunkCount = Math.max(1, Math.ceil(file.size / CHUNK_BYTES));

  // The server used to re-derive the piece size as ceil(size/chunks), which
  // disagreed with this fixed 2.4MB slicing for almost every multi-chunk
  // upload — the reassembled clip was misaligned and came back garbled or
  // black. Sending the plan along makes both sides agree.
  const begin = await fetchAuth<{ id: string }>("/api/media-begin", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mime: file.type, size: file.size, chunks: chunkCount, chunk_bytes: CHUNK_BYTES }),
  });

  const buf = new Uint8Array(await file.arrayBuffer());
  for (let i = 0; i < chunkCount; i++) {
    const slice = buf.subarray(i * CHUNK_BYTES, Math.min((i + 1) * CHUNK_BYTES, buf.length));
    let binary = "";
    const step = 0x8000;
    for (let j = 0; j < slice.length; j += step) {
      binary += String.fromCharCode(...slice.subarray(j, j + step));
    }
    const data = btoa(binary);
    await fetchAuth<{ ok: boolean; received: number }>("/api/media-chunk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: begin.id, index: i, data }),
    });
    onProgress?.({ sent: i + 1, total: chunkCount });
  }

  const done = await fetchAuth<{ url: string }>("/api/media-finish", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: begin.id }),
  });
  return done.url;
}

/* Public account card: who this member is + their counters (ideas, posts,
   sparks, followers, following). Powers /inventor/:userId. */
export interface MemberCard {
  user_id: string;
  username: string | null;
  display_name: string | null;
  company: string | null;
  bio: string | null;
  location: string | null;
  website: string | null;
  twitter: string | null;
  whatsapp: string | null;
  avatar_url: string | null;
  member_since: string;
  counts: { inventions: number; posts: number; sparks: number; followers: number; following: number };
}

export async function fetchMember(userId: string): Promise<MemberCard> {
  const res = await fetchJson<{ member: MemberCard }>(`/api/member-get?id=${encodeURIComponent(userId)}`);
  return res.member;
}

/* Whether a real model is wired into the brainstorm endpoint (HF key set in
   the environment). Never exposes the key — just the fact and the model. */
export async function fetchAiStatus(): Promise<{ configured: boolean; provider: string; model: string }> {
  // fetchAuth, not fetchJson: the auth lives in a Bearer token header, and
  // fetchJson sends none — so this call went out anonymous and the server
  // answered "Sign in first" to a signed-in admin.
  return fetchAuth("/api/ai-status");
}

/* The signed-in inventor's OWN AI usage for the current month — powers the
   "AI usage" card on the profile page. The monthly limit is deliberately
   enormous (100M tokens by default, AI_MONTHLY_TOKEN_LIMIT on the server); it
   only trips after a runaway loop, and then the AI endpoints answer with a
   calm "limit reached — try again later" until the month rolls over. */
export interface AiUsage {
  month: string;
  used: number;
  limit: number;
  remaining: number;
  pct: number;
  limitReached: boolean;
}

export async function fetchAiUsage(): Promise<AiUsage> {
  // fetchAuth, not fetchJson: same Bearer-token reason as fetchAiStatus.
  const res = await fetchAuth<{ usage: AiUsage }>("/api/ai-usage");
  return res.usage;
}

/* ---------- AI account dashboard: the controller's network overview -------
 * Same payload the admin "report" chat command builds, but as data: month
 * totals, the last-14-days series and the top inventors. Served by the
 * catch-all routes table (no extra serverless function — Hobby ceiling). */
export interface AdminAiUsage {
  month: string;
  limit: number;
  totals: {
    calls: number;
    tokens: number;
    fails: number;
    activeUsers: number;
    reportCalls: number;
    chatCalls: number;
    reportCmdCalls: number;
    monthTokens: number;
    monthUsers: number;
  };
  byDay: { day: string; calls: number; tokens: number; fails: number }[];
  topUsers: { user_id: string; label: string; calls: number; tokens: number; last_seen: string }[];
}

export async function fetchAdminAiUsage(): Promise<AdminAiUsage> {
  return fetchAuth<AdminAiUsage>("/api/admin-ai-usage");
}

/* ---------- AI brainstorm ---------- */

/* One section of the AI-designed report. The MODEL decides the headings and
   what goes inside — the structure definition lives in api/_lib/ai.ts, and
   the page renders whatever sections come back, so no two reports share a
   pre-made form. Older/template drafts carry no sections and render the
   fixed blocks instead. */
export interface BrainstormSection {
  heading: string;
  intro: string;
  points: string[];
}

export interface BrainstormConcept {
  headline: string;
  category: string;
  pitch: string;
  problem: string;
  solution: string;
  how_it_works: string[];
  key_features: string[];
  components: string[];
  challenges: string[];
  next_steps: string[];
  questions: string[];
  // The invention-form fields: present on reports generated after the
  // structured-posting upgrade; older drafts prefill from pitch/fallbacks.
  use_case?: string;
  industrial_application?: string;
  current_milestone?: string;
  sections?: BrainstormSection[];
}

export interface BrainstormResult {
  concept: BrainstormConcept;
  // The honest report about the model. The server discloses it to the admin
  // only; for every other signed-in inventor the fields are absent from the
  // payload entirely, and the client represents that as null. A null engine
  // means "not disclosed", NOT "template".
  engine: "ai" | "template" | null;
  ai_error: string | null;
}

export async function brainstormIdea(idea: string): Promise<BrainstormResult> {
  // fetchAuth, not fetchJson: same reason as fetchAiStatus — without the
  // Authorization header the server sees an anonymous caller and returns
  // 401 "Sign in first" even for a signed-in admin.
  const res = await fetchAuth<BrainstormResult & { engine?: "ai" | "template" }>("/api/brainstorm", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idea }),
  });
  // Only the admin response carries engine/ai_error; anything else is
  // treated as undisclosed and stays null on the client.
  const disclosed = res.engine === "ai" || res.engine === "template";
  return {
    concept: res.concept,
    engine: disclosed ? res.engine : null,
    ai_error: disclosed ? (res.ai_error ?? null) : null,
  };
}

/* ---------- Brainstorm conversation: keep talking with the AI ----------
 * The structured report is one shot; this keeps the conversation going in
 * plain talk about that report. STATELESS: the whole local history goes to
 * the server on every turn (oldest first, last turn = the newest message —
 * or, after a failed call, the message that did not get an answer yet, so
 * retrying just re-sends the same history). Nothing about the chat is
 * stored server-side. The concept report rides along as grounding context.
 * Which engine answered comes back on the admin response only — the same
 * disclosure rule as the structured report. */

export interface BrainstormChatTurn {
  role: "user" | "assistant";
  content: string;
}

export async function brainstormChat(
  concept: BrainstormConcept | null,
  messages: BrainstormChatTurn[],
): Promise<{ reply: string; engine: "ai" | null }> {
  // fetchAuth, not fetchJson: same reason as brainstormIdea — the auth must
  // ride in the Bearer header or the endpoint answers 401 "Sign in first".
  const res = await fetchAuth<{ reply: string; engine?: "ai" }>("/api/brainstorm-chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ concept, messages }),
  });
  return { reply: res.reply, engine: res.engine === "ai" ? "ai" : null };
}
