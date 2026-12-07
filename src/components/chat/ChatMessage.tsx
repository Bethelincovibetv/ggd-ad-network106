
import React, { useState } from 'react';
import { User } from "lucide-react";
import { Message } from '@/types/chat';
import MessageStatusIndicator from './MessageStatusIndicator';
import { StructuredChatMessage } from './StructuredChatMessage';
import { InlineMessageEditor, MessageActionButtons } from './MessageEditAndCopyControls';

interface ChatMessageProps {
  message: Message;
  onEditMessage?: (messageId: string, nextText: string) => boolean | void | Promise<boolean | void>;
}

const ChatMessage = ({ message, onEditMessage }: ChatMessageProps) => {
  const isUser = message.sender === 'user';
  const effectiveStatus = message.status || (isUser ? 'seen' : 'delivered');
  const [isEditing, setIsEditing] = useState(false);

  const canEdit = isUser && typeof onEditMessage === 'function' && message.text.trim().length > 0;

  return (
    <div className={`flex gap-3 w-full min-w-0 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}>
      <div className="flex-shrink-0">
        {message.sender === 'ai' ? (
          <img loading="lazy" 
            src="/lovable-uploads/8ddaf624-8a87-493f-998f-d39c2965eb7d.png" 
            alt="GGD AI" 
            className="w-8 h-8 rounded-full bg-purple-100 p-1"
          />
        ) : (
          <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center">
            <User className="h-4 w-4 text-white" />
          </div>
        )}
      </div>
      
      <div className={`flex-1 min-w-0 max-w-[78%] sm:max-w-[70%] flex flex-col ${isUser ? 'items-end text-right' : 'items-start text-left'}`}>
        <div
          className={`max-w-full min-w-0 overflow-hidden p-3 rounded-2xl [overflow-wrap:anywhere] break-words ${
            isUser
              ? 'bg-blue-500 text-white rounded-br-sm'
              : 'bg-white text-gray-800 shadow-sm border rounded-bl-sm'
          }`}
        >
          {isEditing ? (
            <InlineMessageEditor
              initialText={message.text}
              onSave={(nextText) => onEditMessage?.(message.id, nextText)}
              onCancel={() => setIsEditing(false)}
            />
          ) : (
            <StructuredChatMessage text={message.text} isMine={isUser} />
          )}
        </div>
        <div className={`flex items-center gap-1.5 mt-1 px-1 ${isUser ? 'justify-end' : 'justify-start'}`}>
          {isUser ? (
            <MessageStatusIndicator
              status={effectiveStatus}
              timestamp={message.timestamp}
              seenAt={message.seenAt}
              variant="on-light"
              size="xs"
            />
          ) : (
            <span className="text-[10px] text-gray-500">
              {message.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
          )}
          <MessageActionButtons
            messageText={message.text}
            canCopy={Boolean(message.text?.trim())}
            canEdit={canEdit}
            isEdited={Boolean(message.edited)}
            isEditing={isEditing}
            onStartEdit={() => setIsEditing(true)}
            tone="on-light"
          />
        </div>
      </div>
    </div>
  );
};

export default ChatMessage;

