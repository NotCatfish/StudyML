/**
 * StudyML Chat Session & Client-Direct Streaming Hook
 * Location: frontend/src/hooks/useChatSession.ts
 *
 * Manages:
 * 1. BYOK Key Vault state (AES-GCM WebCrypto)
 * 2. Conversational retrieval pipeline (L1/L2/L3 hybrid backend retrieval)
 * 3. Client-Direct local note fusion (zero server leakage)
 * 4. Resilient multi-chunk streaming with AbortController lifecycle
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  RetrievalMode,
  QueryFilters,
  LLMProvider,
  ChatMessage,
  ChatSession,
  SectionFilter,
  CurriculumFile,
  SubjectSlug,
} from '../types';
import { retrieveAcademicContext } from '../services/api';
import { streamCompletion } from '../services/llmStream';
import { hasStoredKey } from '../services/vault';
import { getFormattedNotesForContext } from '../services/notesStore';
import {
  loadAllSessions,
  saveOrUpdateSession,
  deleteSessionFromStore,
  clearAllSessionsFromStore,
  createDraftSession,
  renameSessionInStore,
  getActiveSessionId,
  setActiveSessionId,
  deriveTitleFromMessage,
} from '../services/chatStore';

const SUBJECT_INTENT_MAP: [SubjectSlug, string[]][] = [
  ['cc', ['cloud computing', 'cloud infrastructure', 'aws cloud', 'nist cloud', 'mobile cloud']],
  ['bda', ['big data', 'bda', 'hadoop', 'mapreduce', 'hdfs', 'spark']],
  ['robotics', ['robotics', 'kinematics', 'denavit hartenberg', 'dh parameters']],
  ['dbms', ['database', 'dbms', 'relational database', 'sql transaction', 'acid properties', 'b-tree']],
  ['os', ['operating system', 'operating systems', 'process scheduling', 'deadlock', 'paging', 'virtual memory']],
  ['cn', ['computer network', 'computer networks', 'osi layer', 'tcp/ip', 'routing algorithm']],
  ['ds', ['data structure', 'data structures', 'linked list', 'binary search tree', 'heap', 'stack', 'queue']],
  ['adsa', ['advanced data structure', 'adsa', 'red black tree', 'avl tree', 'amortized analysis']],
  ['ipcv', ['image processing', 'computer vision', 'ipcv', 'edge detection', 'histogram equalization']],
  ['nlp', ['natural language processing', 'nlp', 'tokenization', 'bert', 'transformers', 'named entity']],
  ['dl', ['deep learning', 'convolutional neural', 'cnn', 'rnn', 'lstm', 'backpropagation']],
  ['llm', ['large language models', 'llm', 'prompt engineering', 'rag', 'attention mechanism']],
  ['mlops', ['mlops', 'devops', 'model deployment', 'pipeline', 'ci/cd for ml']],
  ['iot', ['internet of things', 'iot', 'mqtt', 'coap', 'sensors']],
  ['hpc', ['high performance computing', 'hpc', 'cuda', 'parallel computing', 'openmp', 'mpi']],
  ['cs', ['cyber security', 'cryptography', 'rsa', 'aes', 'digital signature', 'privacy laws']],
  ['bct', ['blockchain', 'smart contract', 'ethereum', 'consensus algorithm']],
  ['ai', ['artificial intelligence', 'adversarial search', 'minimax', 'alpha-beta']],
  ['se', ['software engineering', 'agile', 'scrum', 'software testing', 'design patterns']],
  ['coa', ['computer organization', 'coa', 'pipelining', 'cache memory', 'instruction set']],
  ['dld', ['digital logic', 'logic design', 'k-map', 'boolean algebra', 'flip flop']],
  ['em1', ['engineering mathematics 1', 'engineering mathematics i', 'maths 1', 'em1', 'matrices', 'calculus']],
  ['em2', ['engineering mathematics 2', 'engineering mathematics ii', 'maths 2', 'em2', 'differential equations']],
  ['em3', ['engineering mathematics 3', 'engineering mathematics iii', 'maths 3', 'em3', 'laplace transform', 'fourier series']],
  ['em4', ['engineering mathematics 4', 'engineering mathematics iv', 'maths 4', 'em4', 'complex integration']],
  ['uhv', ['universal human values', 'uhv', 'harmony in society', 'human values']],
  ['ml', ['machine learning', 'supervised learning', 'support vector machine', 'decision tree', 'random forest']],
];

export function detectSubjectFromQuery(query: string): SubjectSlug | null {
  const qLower = query.toLowerCase();
  for (const [slug, keywords] of SUBJECT_INTENT_MAP) {
    for (const kw of keywords) {
      const regex = new RegExp(`(^|\\b|[^a-zA-Z0-9])${kw.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&')}(\\b|[^a-zA-Z0-9]|$)`, 'i');
      if (regex.test(qLower)) {
        return slug;
      }
    }
  }
  return null;
}

interface UseChatSessionProps {
  selectedSubjects: string[];
  selectedUnits: number[];
  selectedSections: SectionFilter[];
  activeFile?: CurriculumFile | null;
  activeContextText?: string;
}

export function useChatSession({
  selectedSubjects,
  selectedUnits,
  selectedSections,
  activeFile,
  activeContextText,
}: UseChatSessionProps) {
  // --- BYOK Vault State ---
  const [provider, setProvider] = useState<LLMProvider>('gemini');
  const [unlockedKey, setUnlockedKey] = useState<string | null>(null);
  const [keyStoredInVault, setKeyStoredInVault] = useState<boolean>(false);
  const [isVaultOpen, setIsVaultOpen] = useState<boolean>(false);

  // --- Assistant & Retrieval Pipeline State ---
  const [query, setQuery] = useState<string>('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [mode, setMode] = useState<RetrievalMode>('speed');
  const [isRetrieving, setIsRetrieving] = useState<boolean>(false);
  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const [streamingText, setStreamingText] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  // --- Browser Cache Chat Sessions Persistence (Gemini / Antigravity style) ---
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionIdState] = useState<string | null>(null);
  const [isHistoryOpen, setIsHistoryOpen] = useState<boolean>(false);
  const activeSessionIdRef = useRef<string | null>(null);
  activeSessionIdRef.current = activeSessionId;

  const abortControllerRef = useRef<AbortController | null>(null);
  const pendingPromptRef = useRef<string | null>(null);

  // 1. Hydrate sessions from browser localStorage on initial mount
  useEffect(() => {
    const loaded = loadAllSessions();
    setSessions(loaded);
    const savedActiveId = getActiveSessionId();
    const current = loaded.find((s) => s.id === savedActiveId);
    if (current) {
      activeSessionIdRef.current = current.id;
      setActiveSessionIdState(current.id);
      setMessages(current.messages || []);
    } else if (loaded.length > 0) {
      activeSessionIdRef.current = loaded[0].id;
      setActiveSessionIdState(loaded[0].id);
      setActiveSessionId(loaded[0].id);
      setMessages(loaded[0].messages || []);
    } else {
      // In-memory draft session only (strictly not added to past conversations until first prompt)
      const draft = createDraftSession(activeContextText || 'All Subjects');
      activeSessionIdRef.current = draft.id;
      setActiveSessionIdState(draft.id);
      setActiveSessionId(draft.id);
      setMessages([]);
    }
  }, []);

  useEffect(() => {
    hasStoredKey(provider).then((stored) => {
      setKeyStoredInVault(stored);
    });
  }, [provider]);

  const handleStopStreaming = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsStreaming(false);
  };

  const executeSearchAndStream = async (
    searchQuery: string,
    overrideKey?: string,
    overrideProvider?: LLMProvider
  ) => {
    if (!searchQuery.trim() || isRetrieving || isStreaming) return;

    const activeKey = overrideKey || unlockedKey;
    const activeProvider = overrideProvider || provider;

    if (!activeKey) {
      pendingPromptRef.current = searchQuery.trim();
      setIsVaultOpen(true);
      return;
    }

    handleStopStreaming();
    setError(null);
    setStreamingText('');
    setIsRetrieving(true);

    const abortController = new AbortController();
    abortControllerRef.current = abortController;

    try {
      // 1. Resolve effective subject from active opened file OR explicit query intent OR sidebar selections
      const fileSubject = activeFile?.subject as SubjectSlug | undefined;
      const fileUnit = activeFile && activeFile.unit > 0 ? activeFile.unit : undefined;
      const querySubject = detectSubjectFromQuery(searchQuery);

      let effectiveSubject: SubjectSlug | undefined = undefined;
      let effectiveSubjects: SubjectSlug[] | undefined = undefined;

      if (fileSubject) {
        // Active file opened in center screen has primary authority
        effectiveSubject = fileSubject;
        effectiveSubjects = [fileSubject];
      } else if (querySubject) {
        // User explicitly asks about a specific subject by name (e.g., "cloud computing", "robotics")
        effectiveSubject = querySubject;
        effectiveSubjects = [querySubject];
      } else if (selectedSubjects.length === 1) {
        effectiveSubject = selectedSubjects[0] as SubjectSlug;
        effectiveSubjects = [selectedSubjects[0] as SubjectSlug];
      } else if (selectedSubjects.length > 1) {
        effectiveSubject = selectedSubjects[0] as SubjectSlug;
        effectiveSubjects = selectedSubjects as SubjectSlug[];
      }

      const effectiveUnit =
        fileUnit !== undefined
          ? fileUnit
          : selectedUnits.length === 1
            ? selectedUnits[0]
            : undefined;

      const effectiveUnits =
        fileUnit !== undefined
          ? [fileUnit]
          : selectedUnits.length > 1
            ? selectedUnits
            : undefined;

      const activeFilters: QueryFilters = {
        subject: effectiveSubject,
        subjects: effectiveSubjects,
        unit: effectiveUnit,
        units: effectiveUnits,
        doc_type: selectedSections.length === 1 ? (selectedSections[0] as any) : 'all',
      };

      // 1. Fetch public context from FastAPI backend (<30ms)
      const searchResult = await retrieveAcademicContext(
        {
          query: searchQuery.trim(),
          filters: activeFilters,
          mode,
        },
        abortController.signal
      );

      // 2. Query private student notes from local IndexedDB (Zero Server Upload)
      let localNotesBlock = '';
      if (effectiveSubject) {
        try {
          const localResult = await getFormattedNotesForContext(
            effectiveSubject as any,
            activeFilters.unit,
            searchQuery.trim()
          );
          if (localResult.matchedNotes.length > 0) {
            localNotesBlock = localResult.formattedBlock;
          }
        } catch (notesErr) {
          console.warn('Local notes retrieval warning:', notesErr);
        }
      }

      setIsRetrieving(false);

      const uniqueSources = Array.from(
        new Set(
          searchResult.citations
            .map((c) => c.source_title)
            .filter(Boolean)
        )
      );

      setIsStreaming(true);
      let accumulated = '';

      await streamCompletion({
        provider: activeProvider,
        apiKey: activeKey,
        query: searchQuery.trim(),
        retrievedContext: searchResult.formatted_context,
        localNotesBlock,
        activeContextTitle: activeContextText || activeFile?.title,
        mode,
        onChunk: (chunk: string) => {
          accumulated += chunk;
          setStreamingText((prev) => prev + chunk);
        },
        signal: abortController.signal,
      });

      const finalMsg: ChatMessage = {
        id: 'a_' + Date.now(),
        role: 'assistant',
        content: accumulated,
        sources: uniqueSources,
        metrics: searchResult.metrics,
        timestamp: Date.now(),
      };

      setMessages((prev) => {
        const next = [...prev, finalMsg];
        const curId = activeSessionIdRef.current;
        if (curId) {
          const all = loadAllSessions();
          const target = all.find((s) => s.id === curId);
          if (target) {
            const updated: ChatSession = {
              ...target,
              messages: next,
              updatedAt: Date.now(),
            };
            const updatedSessions = saveOrUpdateSession(updated);
            setSessions(updatedSessions);
          }
        }
        return next;
      });
      setStreamingText('');
    } catch (err: any) {
      if (err.name === 'AbortError') {
        console.log('Stream or retrieval was cancelled.');
      } else {
        console.error('Retrieval/Streaming Error:', err);
        let userMessage =
          typeof err?.message === 'string' && err.message !== '[object Object]'
            ? err.message
            : typeof err === 'string'
              ? err
              : 'An error occurred during retrieval or streaming.';
        try {
          const parsed = JSON.parse(userMessage);
          if (parsed.error?.message) {
            userMessage = parsed.error.message;
            try {
              const inner = JSON.parse(userMessage);
              if (inner.error?.message) userMessage = inner.error.message;
            } catch (innerErr) {
              console.debug('Nested error string is not JSON:', innerErr);
            }
          }
        } catch (outerErr) {
          console.debug('Error message is plain text:', outerErr);
        }
        setError(userMessage);
      }
    } finally {
      setIsRetrieving(false);
      setIsStreaming(false);
      abortControllerRef.current = null;
    }
  };

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed || isRetrieving || isStreaming) return;

    const userMsg: ChatMessage = {
      id: 'u_' + Date.now(),
      role: 'user',
      content: trimmed,
      timestamp: Date.now(),
    };

    let curId = activeSessionIdRef.current;
    let all = loadAllSessions();
    let currentSession = all.find((s) => s.id === curId);

    const isFirstUserMessage = !currentSession || currentSession.messages.filter((m) => m.role === 'user').length === 0;
    const derivedTitle = isFirstUserMessage
      ? deriveTitleFromMessage(trimmed)
      : (currentSession?.title || 'New Conversation');

    const updatedSession: ChatSession = {
      id: curId || ('chat_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7)),
      title: derivedTitle,
      context: activeContextText || currentSession?.context || 'All Subjects',
      createdAt: currentSession?.createdAt || Date.now(),
      updatedAt: Date.now(),
      messages: currentSession ? [...currentSession.messages, userMsg] : [userMsg],
    };

    // Strictly save to localStorage past conversations once a prompt is dispatched
    const updatedSessions = saveOrUpdateSession(updatedSession);
    setSessions(updatedSessions);
    activeSessionIdRef.current = updatedSession.id;
    setActiveSessionIdState(updatedSession.id);
    setActiveSessionId(updatedSession.id);
    setMessages(updatedSession.messages);
    setQuery('');

    if (!unlockedKey) {
      pendingPromptRef.current = trimmed;
      setIsVaultOpen(true);
      return;
    }

    executeSearchAndStream(trimmed);
  };

  const handleNewChat = () => {
    handleStopStreaming();
    setQuery('');
    setStreamingText('');
    setError(null);

    // If current conversation has 0 messages, keep the draft active and do not create redundant sessions
    if (messages.length === 0) {
      setIsHistoryOpen(false);
      return;
    }

    // Opens new chat window strictly without saving to past conversations
    const draft = createDraftSession(activeContextText || 'All Subjects');
    activeSessionIdRef.current = draft.id;
    setActiveSessionIdState(draft.id);
    setActiveSessionId(draft.id);
    setMessages([]);
    setIsHistoryOpen(false);
  };

  const handleRenameSession = (sessionId: string, newTitle: string) => {
    const updated = renameSessionInStore(sessionId, newTitle);
    setSessions(updated);
  };

  const handleSelectSession = (sessionId: string) => {
    handleStopStreaming();
    setQuery('');
    setStreamingText('');
    setError(null);
    const all = loadAllSessions();
    const found = all.find((s) => s.id === sessionId);
    if (found) {
      activeSessionIdRef.current = found.id;
      setActiveSessionIdState(found.id);
      setActiveSessionId(found.id);
      setMessages(found.messages || []);
    }
    setIsHistoryOpen(false);
  };

  const handleDeleteSession = (sessionId: string) => {
    const remaining = deleteSessionFromStore(sessionId);
    setSessions(remaining);
    if (activeSessionIdRef.current === sessionId) {
      if (remaining.length > 0) {
        activeSessionIdRef.current = remaining[0].id;
        setActiveSessionIdState(remaining[0].id);
        setActiveSessionId(remaining[0].id);
        setMessages(remaining[0].messages || []);
      } else {
        const draft = createDraftSession(activeContextText || 'All Subjects');
        activeSessionIdRef.current = draft.id;
        setActiveSessionIdState(draft.id);
        setActiveSessionId(draft.id);
        setMessages([]);
      }
    }
  };

  const handleClearAllSessions = () => {
    handleStopStreaming();
    clearAllSessionsFromStore();
    const draft = createDraftSession(activeContextText || 'All Subjects');
    activeSessionIdRef.current = draft.id;
    setActiveSessionIdState(draft.id);
    setActiveSessionId(draft.id);
    setSessions([]);
    setMessages([]);
    setIsHistoryOpen(false);
  };

  const handleClearChat = () => {
    handleStopStreaming();
    setQuery('');
    setStreamingText('');
    setError(null);
    const curId = activeSessionIdRef.current;
    if (curId) {
      const all = loadAllSessions();
      const current = all.find((s) => s.id === curId);
      if (current) {
        const cleared: ChatSession = {
          ...current,
          title: 'New Conversation',
          messages: [],
          updatedAt: Date.now(),
        };
        const updatedSessions = saveOrUpdateSession(cleared);
        setSessions(updatedSessions);
      }
    }
    setMessages([]);
  };

  const handleKeyUnlocked = (key: string, prov: LLMProvider) => {
    setUnlockedKey(key);
    setProvider(prov);
    setKeyStoredInVault(true);
    setIsVaultOpen(false);

    if (pendingPromptRef.current) {
      const pending = pendingPromptRef.current;
      pendingPromptRef.current = null;
      executeSearchAndStream(pending, key, prov);
    }
  };

  const handleKeyLocked = () => {
    setUnlockedKey(null);
    setKeyStoredInVault(false);
    setIsVaultOpen(false);
    pendingPromptRef.current = null;
  };

  return {
    provider,
    unlockedKey,
    keyStoredInVault,
    isVaultOpen,
    setIsVaultOpen,
    query,
    setQuery,
    messages,
    mode,
    setMode,
    isRetrieving,
    isStreaming,
    streamingText,
    error,
    pendingPromptRef,
    // Multi-session history & persistence
    sessions,
    activeSessionId,
    isHistoryOpen,
    setIsHistoryOpen,
    handleNewChat,
    handleSelectSession,
    handleRenameSession,
    handleDeleteSession,
    handleClearAllSessions,
    // Chat action handlers
    handleStopStreaming,
    handleChatSubmit,
    handleClearChat,
    handleKeyUnlocked,
    handleKeyLocked,
  };
}
