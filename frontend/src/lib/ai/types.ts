export type KenariChatContent =
  | string
  | Array<{ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }>;

export interface KenariChatMessage {
  role: "system" | "user";
  content: KenariChatContent;
}
