import React, { useState } from 'react';
import { Citation, MasterGuideSummary } from '../types';
import { ChevronDown, ChevronUp, Copy, Check, FileText, CheckCircle2, Lock } from 'lucide-react';
import { NoteSearchResult } from '../services/notesStore';

interface CitationListProps {
  citations: Citation[];
  masterGuide?: MasterGuideSummary;
  localNotes?: NoteSearchResult[];
}

export const CitationList: React.FC<CitationListProps> = ({ citations, masterGuide, localNotes }) => {
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [guideExpanded, setGuideExpanded] = useState(false);
  const [expandedNoteIndex, setExpandedNoteIndex] = useState<number | null>(null);

  const toggleExpand = (index: number) => {
    setExpandedIndex(expandedIndex === index ? null : index);
  };

  const handleCopySnippet = (text: string, index: number) => {
    navigator.clipboard.writeText(text);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  const hasLocalNotes = localNotes && localNotes.length > 0;

  if (citations.length === 0 && !masterGuide && !hasLocalNotes) {
    return null;
  }

  return (
    <div className="space-y-3 my-5">
      {/* Master Exam Guide Banner if present */}
      {masterGuide && (
        <div className="rounded-xl border border-zinc-700/60 bg-zinc-900/60 p-4 transition-all">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="rounded-md bg-zinc-800 p-1.5 text-zinc-300 border border-zinc-700">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-400">
                    Master Syllabus Guide
                  </span>
                  <span className="text-[10px] bg-zinc-800 text-zinc-300 px-1.5 py-0.5 rounded font-mono border border-zinc-700">
                    Verified {(masterGuide.verification_score * 100).toFixed(0)}%
                  </span>
                </div>
                <h4 className="text-xs font-semibold text-zinc-100 mt-0.5">{masterGuide.guide_title}</h4>
              </div>
            </div>
            <button
              onClick={() => setGuideExpanded(!guideExpanded)}
              className="text-xs text-zinc-400 hover:text-zinc-200 flex items-center gap-1 px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 transition-colors font-medium"
            >
              {guideExpanded ? 'Collapse' : 'Inspect Guide'}
              {guideExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>
          </div>
          {guideExpanded && (
            <div className="mt-3 pt-3 border-t border-zinc-800 text-xs text-zinc-300 prose prose-invert max-w-none whitespace-pre-wrap font-mono leading-relaxed bg-black/60 p-3 rounded-lg overflow-x-auto border border-zinc-800">
              {masterGuide.markdown_content}
            </div>
          )}
        </div>
      )}

      {/* Local Private Notes Section if present */}
      {hasLocalNotes && (
        <div className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-amber-400/90">
              <Lock className="w-3.5 h-3.5 text-amber-400" />
              <span>Matched Private Notes ({localNotes.length})</span>
            </div>
            <span className="text-[11px] text-amber-500/80 font-mono">IndexedDB Browser Vault</span>
          </div>

          <div className="grid grid-cols-1 gap-2">
            {localNotes.map((note, idx) => {
              const isExpanded = expandedNoteIndex === idx;
              return (
                <div
                  key={`local-${idx}`}
                  className="rounded-xl border border-amber-900/40 bg-amber-950/10 hover:border-amber-700/50 p-3 text-left transition-colors"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-950/60 text-amber-300 border border-amber-800/60">
                        Unit {note.unit}
                      </span>
                      <span className="text-[10px] font-mono text-zinc-500 uppercase">
                        {note.matchType} ({note.score.toFixed(2)})
                      </span>
                      <h5 className="text-xs font-medium text-zinc-200 truncate">{note.noteTitle}</h5>
                    </div>
                    <button
                      onClick={() => setExpandedNoteIndex(isExpanded ? null : idx)}
                      className="p-1 text-zinc-500 hover:text-zinc-200 rounded"
                    >
                      {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                    </button>
                  </div>
                  <p className="mt-1.5 text-xs text-zinc-400 line-clamp-2 leading-relaxed font-sans">
                    {note.text}
                  </p>
                  {isExpanded && (
                    <div className="mt-2 pt-2 border-t border-amber-900/30 text-xs text-zinc-300 font-mono whitespace-pre-wrap">
                      {note.text}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Citations Header */}
      {citations.length > 0 && (
        <>
          <div className="flex items-center justify-between px-1 pt-2">
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-zinc-400">
              <FileText className="w-3.5 h-3.5 text-zinc-400" />
              <span>Retrieved Verified Chunks ({citations.length})</span>
            </div>
            <span className="text-[11px] text-zinc-500 font-mono">Qdrant RRF Grounding</span>
          </div>

          {/* Citations Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {citations.map((cite, idx) => {
              const isExpanded = expandedIndex === idx;
              const isCopied = copiedIndex === idx;
              const isExamQuestion =
                cite.source_title.toLowerCase().includes('pyq') || cite.source_title.toLowerCase().includes('marks');

              return (
                <div
                  key={idx}
                  className={`rounded-xl border transition-all duration-150 text-left ${
                    isExpanded
                      ? 'border-zinc-700 bg-zinc-900/90 col-span-1 md:col-span-2 shadow-lg'
                      : 'border-zinc-800/80 bg-zinc-900/30 hover:border-zinc-700 hover:bg-zinc-900/60'
                  } p-3.5`}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-2.5 flex-1 min-w-0">
                      <span className="font-mono text-xs font-semibold text-zinc-500 mt-0.5">
                        0{idx + 1}.
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap mb-1">
                          <span className="text-[10px] font-mono font-medium px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300 border border-zinc-700">
                            Unit {cite.unit}
                          </span>
                          {isExamQuestion && (
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-800/80 text-zinc-400 border border-zinc-700/60">
                              Exam Question
                            </span>
                          )}
                          <span className="text-[10px] text-zinc-500 font-mono">
                            Score: {(cite.similarity_score * 100).toFixed(1)}%
                          </span>
                        </div>
                        <h5 className="text-xs font-medium text-zinc-200 truncate">
                          {cite.source_title}
                        </h5>
                        {cite.page_or_section && (
                          <p className="text-[11px] text-zinc-500 mt-0.5 truncate font-mono">
                            {cite.page_or_section}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => handleCopySnippet(cite.snippet, idx)}
                        title="Copy passage"
                        className="p-1 text-zinc-500 hover:text-zinc-200 rounded hover:bg-zinc-800 transition-colors"
                      >
                        {isCopied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        onClick={() => toggleExpand(idx)}
                        title={isExpanded ? 'Collapse' : 'Inspect chunk'}
                        className="p-1 text-zinc-500 hover:text-zinc-200 rounded hover:bg-zinc-800 transition-colors"
                      >
                        {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>

                  {/* Collapsed Excerpt Preview */}
                  {!isExpanded && (
                    <p className="mt-2 text-xs text-zinc-400 line-clamp-2 leading-relaxed font-sans pl-5">
                      {cite.snippet}
                    </p>
                  )}

                  {/* Full Chunk Content */}
                  {isExpanded && (
                    <div className="mt-3 pt-3 border-t border-zinc-800">
                      <div className="rounded-lg bg-black/60 border border-zinc-800 p-3 text-xs text-zinc-300 whitespace-pre-wrap font-mono leading-relaxed max-h-72 overflow-y-auto">
                        {cite.snippet}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};
