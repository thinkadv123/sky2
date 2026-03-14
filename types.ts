
export interface Lead {
  name: string;
  email: string;
  phone: string;
}

export type CallStatus = 'idle' | 'connecting' | 'active' | 'summarizing' | 'completed';

export interface SummaryData {
  overview: string;
  intent: string;
  nextSteps: string[];
  sentiment: string;
}

// Message interface used by ChatBubble component
export interface Message {
  id: string;
  text: string;
  timestamp: number;
  userId: string;
  userName: string;
  isSystem?: boolean;
}

// User interface used by CooldownOverlay component
export interface User {
  status: 'active' | 'cooldown' | 'banned_permanent';
  cooldownEndTime?: number;
  banReason?: string;
}

export const KINDNESS_TIPS: string[] = [
  "Kindness is a gift everyone can afford to give.",
  "Your words have power. Use them for good.",
  "Treat others how you want to be treated.",
  "A small act of kindness can change someone's day.",
  "Before you speak, think: Is it true? Is it kind? Is it necessary?"
];
