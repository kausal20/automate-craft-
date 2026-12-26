"use client";

import { ChatContainer } from "@/components/chat/ChatContainer";
import { ChatErrorBoundary } from "@/components/chat/ChatErrorBoundary";
import { CreditNotice } from "@/components/chat/CreditNotice";

interface ChatWrapperProps {
  chatId: string;
  initialPrompt?: string;
  ultraThinking?: boolean;
}

export function ChatWrapper({ chatId, initialPrompt, ultraThinking }: ChatWrapperProps) {
  return (
    <ChatErrorBoundary>
      <div className="flex h-full min-w-0 flex-1 flex-col">
        <CreditNotice />
        <div className="flex min-h-0 min-w-0 flex-1">
          <ChatContainer chatId={chatId} initialPrompt={initialPrompt} ultraThinking={ultraThinking} />
        </div>
      </div>
    </ChatErrorBoundary>
  );
}
