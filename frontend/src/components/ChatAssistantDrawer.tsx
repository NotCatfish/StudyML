import React, { useRef, useEffect, useState } from 'react';
import { RetrievalMode, LLMProvider, ChatMessage, ChatSession } from '../types';
import { MarkdownRenderer } from './MarkdownRenderer';
import {
  Send,
  StopCircle,
  Copy,
  Check,
  RotateCcw,
  PanelRightClose,
  FileText,
  BookOpen,
  Award,
  TrendingUp,
  Calculator,
  Scale,
  Plus,
  History,
  MessageSquare,
  Trash2,
  Pencil,
  X,
} from 'lucide-react';

interface ChatAssistantDrawerProps {
  activeContextText: string;
  query: string;
  onQueryChange: (q: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  messages: ChatMessage[];
  streamingText: string;
  isStreaming: boolean;
  isRetrieving: boolean;
  error: string | null;
  mode: RetrievalMode;
  onModeChange: (m: RetrievalMode) => void;
  provider: LLMProvider;
  isVaultUnlocked: boolean;
  onOpenVault: () => void;
  onStopStreaming: () => void;
  onClearChat: () => void;
  onOpenFileByTitle?: (title: string) => void;
  sessions?: ChatSession[];
  activeSessionId?: string | null;
  isHistoryOpen?: boolean;
  onToggleHistory?: () => void;
  onSelectSession?: (sessionId: string) => void;
  onRenameSession?: (sessionId: string, newTitle: string) => void;
  onNewChat?: () => void;
  onDeleteSession?: (sessionId: string) => void;
  onClearAllSessions?: () => void;
  width?: number;
  isOpen?: boolean;
  onClose?: () => void;
}

export const ChatAssistantDrawer: React.FC<ChatAssistantDrawerProps> = ({
  activeContextText,
  query,
  onQueryChange,
  onSubmit,
  messages,
  streamingText,
  isStreaming,
  isRetrieving,
  error,
  mode,
  onModeChange,
  provider,
  isVaultUnlocked,
  onOpenVault,
  onStopStreaming,
  onClearChat,
  onOpenFileByTitle,
  sessions = [],
  activeSessionId,
  isHistoryOpen = false,
  onToggleHistory,
  onSelectSession,
  onRenameSession,
  onNewChat,
  onDeleteSession,
  onClearAllSessions,
  width = 384,
  isOpen = true,
  onClose,
}) => {
  if (!isOpen) return null;
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Chat session rename state
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState<string>('');
  const editInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editingSessionId && editInputRef.current) {
      editInputRef.current.focus();
      editInputRef.current.select();
    }
  }, [editingSessionId]);

  const handleStartRename = (e: React.MouseEvent, sess: ChatSession) => {
    e.stopPropagation();
    setEditingSessionId(sess.id);
    setEditingTitle(sess.title);
  };

  const handleSaveRename = (e: React.MouseEvent | React.FormEvent, sessionId: string) => {
    e.stopPropagation();
    e.preventDefault();
    if (editingTitle.trim()) {
      onRenameSession?.(sessionId, editingTitle.trim());
    }
    setEditingSessionId(null);
    setEditingTitle('');
  };

  const handleCancelRename = (e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingSessionId(null);
    setEditingTitle('');
  };

  // Strictly filter out any empty sessions (0 messages sent)
  const validSessions = sessions.filter((s) => s.messages && s.messages.length > 0);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingText, isRetrieving]);

  const handleCopy = (id: string, text: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (query.trim() && !isRetrieving && !isStreaming) {
        onSubmit(e);
      }
    }
  };

  return (
    <aside
      className="h-screen flex flex-col bg-[#000000] text-zinc-300 font-sans flex-shrink-0"
      style={{ width }}
    >
      {/* Top Header */}
      <div className="h-[60px] px-4 border-b border-zinc-800/80 flex items-center justify-between bg-zinc-950/80 backdrop-blur-sm flex-shrink-0 select-none">
        <div className="flex items-center space-x-2">
          <h3 className="font-semibold text-xs text-zinc-100 tracking-wider uppercase font-mono">StudyML Assistant</h3>
        </div>

        <div className="flex items-center space-x-1.5">
          {/* New Chat Button */}
          {onNewChat && (
            <button
              onClick={onNewChat}
              title="Start New Chat"
              className="p-1.5 rounded-md text-zinc-400 hover:text-yellow-300 hover:bg-zinc-900 border border-transparent hover:border-zinc-800 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          )}

          {/* History Button */}
          {onToggleHistory && (
            <button
              onClick={onToggleHistory}
              title={isHistoryOpen ? "Close History" : "View Chat History"}
              className={`flex items-center space-x-1 px-2 py-1 rounded-md border text-[11px] font-mono transition-colors ${
                isHistoryOpen
                  ? 'bg-yellow-400/15 border-yellow-400/40 text-yellow-300'
                  : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <History className="w-3 h-3" />
              <span>History</span>
              {validSessions.length > 0 && (
                <span className="text-[10px] text-zinc-500 font-mono">({validSessions.length})</span>
              )}
            </button>
          )}

          <button
            onClick={onOpenVault}
            title={isVaultUnlocked ? `${provider.toUpperCase()} Key Unlocked` : 'Configure BYOK Key'}
            className={`flex items-center px-2 py-1 rounded-md border text-[11px] font-mono transition-colors ${
              isVaultUnlocked
                ? 'bg-yellow-950/40 border-yellow-500/50 text-yellow-300'
                : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <span className="uppercase">{provider}</span>
          </button>

          <button
            onClick={onClearChat}
            title="Reset assistant conversation"
            className="p-1 rounded-md text-zinc-500 hover:text-zinc-300 hover:bg-zinc-900 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          {onClose && (
            <button
              onClick={onClose}
              title="Hide StudyML Assistant"
              className="p-1 rounded-md text-zinc-500 hover:text-zinc-300 hover:bg-zinc-900 transition-colors"
            >
              <PanelRightClose className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Active Context Banner - EXACT h-[36px] aligned with Center Table Header */}
      <div className="px-4 h-[36px] border-b border-zinc-800/80 bg-zinc-950/60 backdrop-blur-sm text-[11px] font-mono text-zinc-400 flex items-center justify-between flex-shrink-0">
        <div className="flex items-center truncate">
          <span className="truncate text-zinc-300">
            <span className="text-zinc-500 uppercase tracking-wider text-[10px] font-semibold mr-1.5">Context:</span>
            {activeContextText}
          </span>
        </div>
      </div>

      {isHistoryOpen ? (
        /* Chat History View (like Gemini / Antigravity) */
        <div className="flex-1 overflow-y-auto p-4 flex flex-col justify-between bg-zinc-950/95 select-none font-sans">
          <div className="space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-zinc-800">
              <span className="text-xs font-mono font-semibold text-zinc-200 uppercase tracking-wider">
                Saved Chats ({validSessions.length})
              </span>
              {onNewChat && (
                <button
                  type="button"
                  onClick={onNewChat}
                  className="flex items-center space-x-1 px-2.5 py-1 rounded bg-yellow-400 hover:bg-yellow-300 text-zinc-950 text-[11px] font-mono font-semibold transition-colors shadow-sm"
                >
                  <Plus className="w-3 h-3" />
                  <span>New Chat</span>
                </button>
              )}
            </div>

            {validSessions.length === 0 ? (
              <div className="py-16 text-center text-zinc-500 text-xs">
                <p className="font-medium text-zinc-400">No previous conversations</p>
                <p className="text-[11px] text-zinc-600 mt-1">Chats stay loaded in your browser cache once you send a message.</p>
              </div>
            ) : (
              <div className="space-y-1.5">
                {validSessions.map((sess) => {
                  const isActive = sess.id === activeSessionId;
                  const isEditing = editingSessionId === sess.id;
                  const dateStr = new Date(sess.updatedAt).toLocaleDateString(undefined, {
                    month: 'short',
                    day: 'numeric',
                  });

                  return (
                    <div
                      key={sess.id}
                      onClick={() => {
                        if (!isEditing) onSelectSession?.(sess.id);
                      }}
                      className={`group flex items-center justify-between p-2.5 rounded-xl border text-xs cursor-pointer transition-all ${
                        isActive
                          ? 'bg-yellow-400/10 border-yellow-400/40 text-yellow-300 shadow-sm'
                          : 'bg-zinc-900/40 border-zinc-800/80 hover:bg-zinc-900/80 hover:border-zinc-700 text-zinc-300'
                      }`}
                    >
                      <div className="flex-1 min-w-0 pr-2">
                        {isEditing ? (
                          <form
                            onSubmit={(e) => handleSaveRename(e, sess.id)}
                            onClick={(e) => e.stopPropagation()}
                            className="flex items-center space-x-1.5 py-0.5"
                          >
                            <input
                              ref={editInputRef}
                              type="text"
                              value={editingTitle}
                              onChange={(e) => setEditingTitle(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Escape') {
                                  e.stopPropagation();
                                  setEditingSessionId(null);
                                }
                              }}
                              className="flex-1 bg-zinc-900 border border-yellow-400/80 rounded px-2 py-1 text-xs text-zinc-100 focus:outline-none font-sans"
                            />
                            <button
                              type="submit"
                              title="Save title"
                              className="p-1 rounded bg-yellow-400/20 text-yellow-300 hover:bg-yellow-400/30 transition-colors"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={handleCancelRename}
                              title="Cancel rename"
                              className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 transition-colors"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </form>
                        ) : (
                          <>
                            <div className="flex items-center space-x-2">
                              <MessageSquare className={`w-3.5 h-3.5 flex-shrink-0 ${isActive ? 'text-yellow-400' : 'text-zinc-500'}`} />
                              <span className="font-medium truncate block">{sess.title}</span>
                              {onRenameSession && (
                                <button
                                  type="button"
                                  onClick={(e) => handleStartRename(e, sess)}
                                  title="Rename chat"
                                  className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-zinc-800 text-zinc-500 hover:text-yellow-300 transition-all flex-shrink-0"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                            <div className="flex items-center space-x-2 mt-1 text-[10px] text-zinc-500 font-mono">
                              <span className="truncate">{sess.context || 'General'}</span>
                              <span>•</span>
                              <span>{sess.messages.length} msgs</span>
                              <span>•</span>
                              <span>{dateStr}</span>
                            </div>
                          </>
                        )}
                      </div>

                      {/* Delete Individual Chat Option */}
                      {!isEditing && onDeleteSession && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteSession(sess.id);
                          }}
                          title="Delete chat from browser cache"
                          className="opacity-0 group-hover:opacity-100 p-1.5 rounded hover:bg-rose-950/60 text-zinc-500 hover:text-rose-400 transition-all flex-shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {validSessions.length > 0 && onClearAllSessions && (
            <div className="pt-3 border-t border-zinc-800/80 flex items-center justify-between text-[11px] text-zinc-500 font-mono">
              <span>Saved in local browser cache</span>
              <button
                type="button"
                onClick={onClearAllSessions}
                className="hover:text-rose-400 transition-colors flex items-center space-x-1"
              >
                <Trash2 className="w-3 h-3" />
                <span>Delete all chats</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Messages Scroll Area */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs font-sans">
        {/* Welcome Empty State with Interactive Academic Prompts */}
        {messages.length === 0 && !streamingText && !isRetrieving && (
          <div className="py-2 px-1 select-none space-y-4">
            <div className="space-y-1">
              <h4 className="font-semibold text-xs text-zinc-200 tracking-tight">Where should we start?</h4>
              <p className="text-[11px] text-zinc-500">
                Grounded in <span className="text-yellow-400/90 font-mono">{activeContextText}</span>
              </p>
            </div>

            {/* 5 Glassmorphism High-Yield Prompt Cards */}
            <div className="space-y-2">
              {[
                {
                  tag: 'UNIT REVISION',
                  icon: <BookOpen className="w-3.5 h-3.5 text-yellow-400" />,
                  title: 'Teach Each Unit: Comprehensive Revision',
                  desc: 'High-yield breakdown of core definitions, theorems & concepts across all units.',
                  query: `Teach me a complete high-yield exam revision of each unit for ${activeContextText}, covering core definitions, working intuition, and essential formulas.`,
                },
                {
                  tag: 'HIGHEST MARKS',
                  icon: <Award className="w-3.5 h-3.5 text-yellow-400" />,
                  title: 'Solve Highest Marks Questions & Solutions',
                  desc: 'Step-by-step solutions for high-weightage (10-15 mark) university questions.',
                  query: `Find and solve the highest-weightage (10 to 15 marks) university exam questions in ${activeContextText}. Show step-by-step derivations, diagrams, and complete rubric answers.`,
                },
                {
                  tag: 'EXAM TRENDS',
                  icon: <TrendingUp className="w-3.5 h-3.5 text-yellow-400" />,
                  title: 'What Are the Highest Marks Questions?',
                  desc: 'Breakdown of recurring questions, topic weightage, and high-stakes trends.',
                  query: `What are the most frequent highest-marks questions asked in ${activeContextText}? Provide a breakdown by unit, topic, and recurring exam weightage.`,
                },
                {
                  tag: 'NUMERICALS',
                  icon: <Calculator className="w-3.5 h-3.5 text-yellow-400" />,
                  title: 'Solve Core Exam Numericals Step-by-Step',
                  desc: 'Walkthrough of formulas, step-wise substitutions, and numerical calculations.',
                  query: `Solve the essential past university exam numericals and algorithm problems for ${activeContextText} step-by-step with formulas, given data, and final answers.`,
                },
                {
                  tag: 'COMPARISON',
                  icon: <Scale className="w-3.5 h-3.5 text-yellow-400" />,
                  title: 'Key Differences & Trade-off Matrices',
                  desc: 'Tabular side-by-side matrices tested in 5-10 mark questions.',
                  query: `Provide side-by-side comparison tables for the top concepts frequently tested as 'Differentiate / Compare' in ${activeContextText}, including parameters, advantages, and trade-offs.`,
                },
              ].map((item, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    onQueryChange(item.query);
                    setTimeout(() => {
                      textareaRef.current?.focus();
                    }, 50);
                  }}
                  className="w-full text-left p-3 rounded-xl border border-zinc-800/80 bg-zinc-900/30 backdrop-blur-md hover:bg-zinc-900/60 hover:border-yellow-400/40 transition-all duration-150 group flex items-start space-x-3 cursor-pointer shadow-sm"
                >
                  <div className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 group-hover:border-yellow-400/30 transition-colors mt-0.5">
                    {item.icon}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-medium text-zinc-200 group-hover:text-yellow-300 transition-colors truncate">
                        {item.title}
                      </span>
                      <span className="text-[9px] font-mono text-zinc-500 uppercase tracking-wider flex-shrink-0">
                        {item.tag}
                      </span>
                    </div>
                    <p className="text-[10px] text-zinc-500 line-clamp-1 mt-0.5 group-hover:text-zinc-400 transition-colors">
                      {item.desc}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Message Thread (User Bubbles & Assistant Grounded Answers) */}
        {messages.map((msg) =>
          msg.role === 'user' ? (
            <div key={msg.id} className="flex justify-end">
              <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-gradient-to-br from-zinc-800 to-zinc-900 text-zinc-100 px-4 py-2.5 text-xs border border-zinc-700/80 shadow-md select-text cursor-text leading-relaxed whitespace-pre-wrap break-words">
                {msg.content}
              </div>
            </div>
          ) : (
            <div
              key={msg.id}
              className="rounded-xl border border-zinc-800/90 bg-gradient-to-b from-zinc-900/40 to-zinc-950 p-4 shadow-xl text-left relative select-text cursor-text border-l-2 border-l-yellow-400"
            >
              <div className="flex items-center justify-between pb-2 mb-3 border-b border-zinc-800 text-[11px] select-none">
                <div className="flex items-center gap-1.5 text-zinc-200 font-semibold font-mono">
                  <span className="w-1.5 h-1.5 rounded-full bg-yellow-400 shadow-[0_0_6px_rgba(250,204,21,0.6)] inline-block" />
                  <span className="text-yellow-400/90 uppercase tracking-wider text-[10px]">Verified Answer</span>
                </div>
                <button
                  onClick={() => handleCopy(msg.id, msg.content)}
                  className="text-zinc-500 hover:text-yellow-400 flex items-center gap-1 transition-colors"
                  title="Copy answer"
                >
                  {copiedId === msg.id ? (
                    <Check className="w-3 h-3 text-yellow-400" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  <span>{copiedId === msg.id ? 'Copied' : 'Copy'}</span>
                </button>
              </div>

              <MarkdownRenderer content={msg.content} isStreaming={false} />

              {/* Verified File Citations (matching the center table files) */}
              {msg.sources && msg.sources.length > 0 && (
                <div className="mt-3.5 pt-2.5 border-t border-zinc-800/80 flex flex-col gap-1.5 select-none">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-500">
                    Cited Documents ({msg.sources.length})
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {msg.sources.map((src, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => onOpenFileByTitle?.(src)}
                        className="flex items-center gap-1.5 px-2 py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 hover:border-zinc-700 text-[11px] text-zinc-300 transition-colors text-left group"
                        title={`Open "${src}" in center viewer`}
                      >
                        <FileText className="w-3 h-3 text-yellow-400 group-hover:text-yellow-300 flex-shrink-0" />
                        <span className="truncate max-w-[220px] font-medium">{src}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )
        )}

        {/* Loading Skeleton */}
        {isRetrieving && (
          <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-3.5 space-y-2.5 animate-pulse select-none">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-yellow-400 animate-ping shadow-[0_0_8px_rgba(250,204,21,0.6)]" />
              <span className="font-mono text-[11px] text-yellow-400/90">
                Retrieving syllabus chunks ({mode === 'deep_exam' ? 'High Accuracy' : 'Low Accuracy'})...
              </span>
            </div>
            <div className="h-3 bg-zinc-800/60 rounded w-3/4" />
            <div className="h-3 bg-zinc-800/40 rounded w-1/2" />
          </div>
        )}

        {/* Streamed Assistant Answer (Active in-flight) */}
        {isStreaming && streamingText && (
          <div className="rounded-xl border border-zinc-800/90 bg-gradient-to-b from-zinc-900/40 to-zinc-950 p-4 shadow-xl text-left relative select-text cursor-text border-l-2 border-l-yellow-400">
            <div className="flex items-center justify-between pb-2 mb-3 border-b border-zinc-800 text-[11px] select-none">
              <div className="flex items-center gap-1.5 text-zinc-200 font-semibold font-mono">
                <span className="w-1.5 h-1.5 rounded-full bg-yellow-400 inline-block animate-pulse shadow-[0_0_6px_rgba(250,204,21,0.6)]" />
                <span className="text-yellow-400/90 uppercase tracking-wider text-[10px]">Streaming Answer...</span>
              </div>
              <button
                onClick={() => handleCopy('streaming', streamingText)}
                className="text-zinc-500 hover:text-yellow-400 flex items-center gap-1"
              >
                {copiedId === 'streaming' ? (
                  <Check className="w-3 h-3 text-yellow-400" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                <span>{copiedId === 'streaming' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <MarkdownRenderer content={streamingText} isStreaming={true} />
            <span className="inline-block w-1.5 h-3 ml-1 bg-yellow-400 animate-pulse align-middle" />
          </div>
        )}

        {/* Error message */}
        {error && (
          <div className="p-3 rounded-lg border border-rose-900/40 bg-rose-950/20 text-rose-300 text-xs select-text">
            {error}
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Bottom Prompt Deck (Antigravity IDE style: input with toolbar below) */}
      <div className="p-3 border-t border-zinc-800/80 bg-zinc-950 select-none">
        <form onSubmit={onSubmit} className="rounded-xl border border-zinc-800 bg-zinc-900/60 focus-within:border-yellow-400/50 transition-colors overflow-hidden">
          {/* Textarea */}
          <textarea
            ref={textareaRef}
            rows={3}
            placeholder={
              isVaultUnlocked
                ? `Query ${activeContextText}... (Enter to send)`
                : `Enter query or unlock Vault to stream...`
            }
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={isRetrieving || isStreaming}
            className="w-full bg-transparent px-3 py-2.5 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none resize-none font-sans select-text cursor-text"
          />

          {/* Antigravity Toolbar Row BELOW prompt textarea */}
          <div className="flex items-center justify-between px-2.5 py-1.5 border-t border-zinc-800/60 bg-zinc-950/60 text-xs">
            {/* Accuracy Mode Selector */}
            <div className="flex items-center space-x-1 bg-zinc-900 p-0.5 rounded-lg border border-zinc-800">
              <button
                type="button"
                onClick={() => onModeChange('speed')}
                className={`px-2 py-0.5 rounded text-[10px] font-mono transition-all ${
                  mode === 'speed'
                    ? 'bg-zinc-800 text-yellow-400 font-semibold shadow-sm'
                    : 'text-zinc-500 hover:text-zinc-300'
                }`}
              >
                <span>Low Accuracy</span>
              </button>
              <button
                type="button"
                onClick={() => onModeChange('deep_exam')}
                className={`px-2 py-0.5 rounded text-[10px] font-mono transition-all ${
                  mode === 'deep_exam'
                    ? 'bg-zinc-800 text-yellow-400 font-semibold shadow-sm'
                    : 'text-zinc-500 hover:text-zinc-300'
                }`}
              >
                <span>High Accuracy</span>
              </button>
            </div>

            {/* Send / Stop Controls */}
            <div className="flex items-center space-x-2">
              {isStreaming ? (
                <button
                  type="button"
                  onClick={onStopStreaming}
                  className="flex items-center space-x-1 px-2.5 py-1 rounded bg-zinc-900 border border-zinc-800 text-rose-300 hover:bg-zinc-800 text-xs font-medium"
                >
                  <StopCircle className="w-3.5 h-3.5" />
                  <span>Stop</span>
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={isRetrieving || !query.trim()}
                  className="flex items-center space-x-1.5 px-3 py-1 rounded-md bg-yellow-400 hover:bg-yellow-300 text-zinc-950 text-xs font-semibold disabled:opacity-40 transition-colors font-mono"
                >
                  <Send className="w-3 h-3" />
                  <span>Send</span>
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
      </>
    )}
  </aside>
  );
};
