export interface ChatMedia {
  id: string;
  originalName: string;
  mimeType: string;
  kind: 'IMAGE' | 'AUDIO';
  size: number;
  createdAt: string;
}
export interface ChatMessageData {
  id: string;
  channelId: string;
  sequence: number;
  content: string;
  pinned: boolean;
  createdAt: string;
  author: { id: string; icName: string; rankId: number; rank: { name: string } };
  attachment: ChatMedia | null;
}
export interface ChatSummary {
  id: string;
  key: string;
  kind: 'GROUP' | 'DIRECT';
  name: string;
  description: string;
  rank: number | null;
  available: boolean;
  unread: number;
  lastMessage: { content: string; createdAt: string; attachment: { kind: string } | null } | null;
}
export interface ChatInbox {
  items: ChatSummary[];
  unread: number;
}
export interface ChatEvent {
  id: string;
  sequence: number;
  channelId: string;
  channelKey: string;
  kind: 'GROUP' | 'DIRECT';
  name: string;
  authorName: string;
  preview?: string;
}
export interface ChatEvents {
  items: ChatEvent[];
  cursor: number;
  hasMore: boolean;
}
export interface ChatMessages {
  items: ChatMessageData[];
  nextCursor: string | null;
  hasMore: boolean;
}
