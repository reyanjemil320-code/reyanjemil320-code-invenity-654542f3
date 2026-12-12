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
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export async function fetchAuth<T>(url: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers = new Headers(options.headers ?? {});
  if (token) headers.set("Authorization", `Bearer ${token}`);
  return fetchJson<T>(url, { ...options, headers });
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
}

export interface AdminOverview {
  members: AdminMember[];
  inventions: { id: string; user_id: string; title: string; category: string; created_at: string }[];
  totals: { members: number; inventions: number; admins: number };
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

export async function fetchVotesTally(): Promise<Record<string, number>> {
  const res = await fetchJson<{ tally: Record<string, number> }>("/api/votes-list");
  return res.tally;
}

export async function fetchProfile(): Promise<{ profile: ProfileData | null; counts: { inventions: number; votesCast: number }; email: string }> {
  return fetchAuth("/api/profiles-get");
}

export async function fetchAdminOverview(): Promise<AdminOverview> {
  return fetchAuth("/api/admin-overview");
}

/* ---------- The Network (posts) ---------- */

export interface NetworkPost {
  id: string;
  user_id: string;
  body: string;
  image_url: string | null;
  invention_id: string | null;
  created_at: string;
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

export async function createNetworkPost(input: { body: string; image_url?: string | null; invention_id?: string | null }): Promise<{ id: string }> {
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

/* ---------- AI brainstorm ---------- */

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
}

export async function brainstormIdea(idea: string): Promise<BrainstormConcept> {
  const res = await fetchJson<{ concept: BrainstormConcept }>("/api/brainstorm", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idea }),
  });
  return res.concept;
}
