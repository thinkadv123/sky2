import React from 'react';
import { Message } from '../types';

interface ChatBubbleProps {
  message: Message;
  isCurrentUser: boolean;
}

const ChatBubble: React.FC<ChatBubbleProps> = ({ message, isCurrentUser }) => {
  if (message.isSystem) {
    return (
      <div className="flex justify-center my-4">
        <span className="bg-[#182229] text-[#8696a0] text-xs px-4 py-1.5 rounded-lg shadow-sm font-medium uppercase tracking-wide border border-[#2a3942]">
          {message.text}
        </span>
      </div>
    );
  }

  return (
    <div className={`flex w-full mt-1 px-4 md:px-10 ${isCurrentUser ? 'justify-end' : 'justify-start'}`}>
      <div 
        className={`relative px-3 py-2 shadow-sm max-w-[85%] md:max-w-[60%] rounded-lg text-[15px] leading-relaxed break-words ${
        isCurrentUser 
          ? 'bg-[#005c4b] text-[#e9edef] rounded-tr-none' 
          : 'bg-[#202c33] text-[#e9edef] rounded-tl-none'
      }`}>
         {!isCurrentUser && (
           <p className={`text-xs font-bold mb-1 ${
             ['text-orange-400', 'text-pink-400', 'text-purple-400', 'text-blue-400'][message.userId.length % 4]
           }`}>
             {message.userName}
           </p>
         )}
        <p className="mr-8">{message.text}</p>
        <span className={`text-[10px] absolute bottom-1 right-2 ${isCurrentUser ? 'text-[#8696a0]' : 'text-[#8696a0]'}`}>
          {new Date(message.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true })}
        </span>
        
        {/* Tail SVGs for bubble effect */}
        {isCurrentUser ? (
          <svg viewBox="0 0 8 13" height="13" width="8" className="absolute top-0 -right-2 fill-[#005c4b] block">
            <path d="M5.188 1H0v11.193l6.467-8.625C7.526 2.156 6.958 1 5.188 1z"></path>
          </svg>
        ) : (
          <svg viewBox="0 0 8 13" height="13" width="8" className="absolute top-0 -left-2 fill-[#202c33] block flip-x" style={{transform: 'scaleX(-1)'}}>
             <path d="M5.188 1H0v11.193l6.467-8.625C7.526 2.156 6.958 1 5.188 1z"></path>
          </svg>
        )}
      </div>
    </div>
  );
};

export default ChatBubble;