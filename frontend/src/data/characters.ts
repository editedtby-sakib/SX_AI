import type { AppIconId, CharacterId } from "../services/api";
// 768 px images (sharp on big monitors). Square, the face centred.
import sxCore from "../assets/characters/sx-core.webp";
import lisa from "../assets/characters/lisa.webp";
import aaron from "../assets/characters/aaron.webp";
import nexus from "../assets/characters/nexus.webp";
import eva from "../assets/characters/eva.webp";
import buddy from "../assets/characters/buddy.webp";

/**
 * Characters are visual identities + personality profiles for the SAME AI system.
 * They are not separate AI models and never require a paid model.
 */
export interface Character {
  id: CharacterId;
  name: string;
  role: string;
  personality: string;
  tone: string;
  image: string;
  hero: string;
  accent: string;
  /** Where the mouth is in the square image (fractions of width/height) and how it "talks". */
  mouth: Mouth;
}

export interface Mouth {
  x: number;
  y: number;
  w: number;
  kind: "lips" | "led" | "visor";
}

export const CHARACTERS: Character[] = [
  { id: "sx-core", name: "SX Core", role: "Main Assistant", image: sxCore, hero: sxCore, mouth: { x: 0.5, y: 0.448, w: 0.1, kind: "lips" },
    accent: "#60a5fa", tone: "Calm, precise, helpful",
    personality: "The default SX AI identity. Balanced and professional; plans carefully and explains clearly." },
  { id: "lisa", name: "LISA", role: "Personal Assistant", image: lisa, hero: lisa, mouth: { x: 0.5, y: 0.454, w: 0.1, kind: "lips" }, accent: "#e879f9",
    tone: "Warm, organized, encouraging",
    personality: "Keeps your day on track: tasks, reminders and planning, with a friendly touch." },
  { id: "aaron", name: "AARON", role: "Technical Assistant", image: aaron, hero: aaron, mouth: { x: 0.5, y: 0.443, w: 0.1, kind: "lips" }, accent: "#38bdf8",
    tone: "Direct, technical, efficient",
    personality: "Focused on computers, code and troubleshooting. Short answers, exact steps." },
  { id: "nexus", name: "NEXUS", role: "Research Specialist", image: nexus, hero: nexus, mouth: { x: 0.5, y: 0.29, w: 0.26, kind: "visor" }, accent: "#a5b4fc",
    tone: "Analytical, thorough, neutral",
    personality: "Digs into topics, compares sources and always cites where information came from." },
  { id: "eva", name: "EVA", role: "Creative Partner", image: eva, hero: eva, mouth: { x: 0.5, y: 0.472, w: 0.08, kind: "lips" }, accent: "#22d3ee",
    tone: "Imaginative, energetic, visual",
    personality: "Helps with content ideas, scripts, thumbnails and creative direction for videos." },
  { id: "buddy", name: "BUDDY", role: "Friendly Companion", image: buddy, hero: buddy, mouth: { x: 0.5, y: 0.37, w: 0.12, kind: "led" }, accent: "#67e8f9",
    tone: "Casual, cheerful, patient",
    personality: "A relaxed companion for conversation practice, learning and everyday chat." },
];

export const CHARACTER_BY_ID = Object.fromEntries(CHARACTERS.map((c) => [c.id, c])) as Record<CharacterId, Character>;

/** App icons (Settings → Appearance). Files in public/app-icons: .webp to show, .ico for Windows. */
export const APP_ICONS: { id: AppIconId; name: string }[] = [
  { id: "sx-ai", name: "SX AI" }, { id: "lisa", name: "LISA" }, { id: "aaron", name: "AARON" },
  { id: "nexus", name: "NEXUS" }, { id: "eva", name: "EVA" }, { id: "buddy", name: "BUDDY" },
];
export const appIconSrc = (id: AppIconId | undefined) => `/app-icons/${id ?? "sx-ai"}.webp`;
