import React, { useState, useMemo } from 'react';
import { CurriculumFile } from '../types';
import { MarkdownRenderer } from './MarkdownRenderer';
import {
  Search,
  ArrowLeft,
  FolderOpen,
  PanelLeft,
  PanelRight,
} from 'lucide-react';

interface DocumentGridProps {
  files: CurriculumFile[];
  selectedSubjectNames: string;
  activeFile: CurriculumFile | null;
  activeFileContent: string | null;
  isFileLoading: boolean;
  onOpenFile: (file: CurriculumFile) => void;
  onCloseFile: () => void;
  isLoading: boolean;
  onRefresh?: () => void;
  isLeftSidebarOpen?: boolean;
  isRightDrawerOpen?: boolean;
  onToggleLeftSidebar?: () => void;
  onToggleRightDrawer?: () => void;
}

export const DocumentGrid: React.FC<DocumentGridProps> = ({
  files,
  selectedSubjectNames,
  activeFile,
  activeFileContent,
  isFileLoading,
  onOpenFile,
  onCloseFile,
  isLoading,
  onRefresh: _onRefresh,
  isLeftSidebarOpen = true,
  isRightDrawerOpen = true,
  onToggleLeftSidebar,
  onToggleRightDrawer,
}) => {
  const [searchFilter, setSearchFilter] = useState('');
  const [sortBy, setSortBy] = useState<'name' | 'unit' | 'size' | 'section'>('unit');
  const [sortAsc, setSortAsc] = useState<boolean>(true);

  // Human-readable section label
  const formatSection = (sec: string) => {
    switch (sec) {
      case 'theory':
        return 'Theory Notes';
      case 'revision':
        return 'Revision Guide';
      case 'pyq':
        return 'Past Questions (PYQ)';
      case 'master_guide':
        return 'Master Study Guide';
      case 'syllabus':
        return 'Syllabus Specification';
      default:
        return 'Document';
    }
  };

  // Filter and sort files
  const filteredAndSortedFiles = useMemo(() => {
    const list = files.filter((f) => {
      if (!searchFilter.trim()) return true;
      const q = searchFilter.toLowerCase();
      return (
        f.title.toLowerCase().includes(q) ||
        f.filename.toLowerCase().includes(q) ||
        f.relative_path.toLowerCase().includes(q)
      );
    });

    list.sort((a, b) => {
      if (sortBy === 'name') {
        return sortAsc
          ? a.title.localeCompare(b.title)
          : b.title.localeCompare(a.title);
      }
      if (sortBy === 'unit') {
        const uDiff = (a.unit ?? 0) - (b.unit ?? 0);
        if (uDiff !== 0) return sortAsc ? uDiff : -uDiff;
        return a.title.localeCompare(b.title);
      }
      if (sortBy === 'size') {
        return sortAsc
          ? a.size_bytes - b.size_bytes
          : b.size_bytes - a.size_bytes;
      }
      if (sortBy === 'section') {
        return sortAsc
          ? a.section.localeCompare(b.section)
          : b.section.localeCompare(a.section);
      }
      return 0;
    });

    return list;
  }, [files, searchFilter, sortBy, sortAsc]);

  const handleHeaderSort = (column: 'name' | 'unit' | 'size' | 'section') => {
    if (sortBy === column) {
      setSortAsc((prev) => !prev);
    } else {
      setSortBy(column);
      setSortAsc(true);
    }
  };

  return (
    <div className="flex-1 min-w-0 h-screen flex flex-col bg-[#000000] text-zinc-200 font-sans overflow-hidden">
      {/* ============================================================== */}
      {/* Center Screen Full-Width Search Toolbar                        */}
      {/* ============================================================== */}
      {!activeFile && (
        <div className="h-[60px] px-4 border-b border-zinc-800/80 bg-zinc-950 flex items-center justify-between text-xs flex-shrink-0 select-none">
          <div className="relative flex-1 mr-3">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-2.5 pointer-events-none" />
            <input
              type="text"
              placeholder={`Search ${selectedSubjectNames || 'files'}...`}
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              className="w-full bg-zinc-900 border border-zinc-800 hover:border-zinc-700 focus:border-yellow-400/60 rounded-md pl-9 pr-3 py-1.5 text-xs text-zinc-200 placeholder-zinc-500 focus:outline-none transition-colors"
            />
          </div>

          {/* VS Code Style Panel Toggles */}
          <div className="flex items-center space-x-1 pl-2 border-l border-zinc-800/80 flex-shrink-0">
            {onToggleLeftSidebar && (
              <button
                type="button"
                onClick={onToggleLeftSidebar}
                title={isLeftSidebarOpen ? "Hide Primary Side Bar" : "Show Primary Side Bar"}
                className={`p-1.5 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 transition-colors ${!isLeftSidebarOpen ? 'bg-zinc-800/80 text-zinc-100' : ''}`}
              >
                <PanelLeft className="w-4 h-4" />
              </button>
            )}
            {onToggleRightDrawer && (
              <button
                type="button"
                onClick={onToggleRightDrawer}
                title={isRightDrawerOpen ? "Hide Assistant Drawer" : "Show Assistant Drawer"}
                className={`p-1.5 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 transition-colors ${!isRightDrawerOpen ? 'bg-zinc-800/80 text-zinc-100' : ''}`}
              >
                <PanelRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* Content Area: Either File Reader (when open) or Details Table   */}
      {/* ============================================================== */}
      {activeFile ? (
        /* CASE A: File Reader View */
        <div className="flex-1 flex flex-col min-w-0 overflow-y-auto bg-[#000000]">
          {/* Reader Top Bar */}
          <div className="h-[60px] px-4 border-b border-zinc-800/80 bg-zinc-950/80 flex items-center justify-between sticky top-0 z-20 flex-shrink-0 select-none">
            <div className="flex items-center space-x-3 truncate">
              <button
                type="button"
                onClick={onCloseFile}
                className="flex items-center space-x-1.5 px-3 py-1 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-xs text-zinc-200 hover:text-white transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Files</span>
              </button>
              <div className="h-4 w-[1px] bg-zinc-800" />
              <div className="truncate">
                <span className="text-xs font-semibold text-zinc-100 block truncate">
                  {activeFile.title}
                </span>
              </div>
            </div>

            <div className="flex items-center space-x-2 flex-shrink-0">
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-zinc-900 text-zinc-400 border border-zinc-800 capitalize">
                {formatSection(activeFile.section)}
              </span>

              {/* VS Code Style Panel Toggles */}
              <div className="flex items-center space-x-1 pl-2 border-l border-zinc-800/80 ml-2">
                {onToggleLeftSidebar && (
                  <button
                    type="button"
                    onClick={onToggleLeftSidebar}
                    title={isLeftSidebarOpen ? "Hide Primary Side Bar" : "Show Primary Side Bar"}
                    className={`p-1.5 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 transition-colors ${!isLeftSidebarOpen ? 'bg-zinc-800/80 text-zinc-100' : ''}`}
                  >
                    <PanelLeft className="w-4 h-4" />
                  </button>
                )}
                {onToggleRightDrawer && (
                  <button
                    type="button"
                    onClick={onToggleRightDrawer}
                    title={isRightDrawerOpen ? "Hide Assistant Drawer" : "Show Assistant Drawer"}
                    className={`p-1.5 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 transition-colors ${!isRightDrawerOpen ? 'bg-zinc-800/80 text-zinc-100' : ''}`}
                  >
                    <PanelRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Reader Content */}
          <div className="flex-1 p-8 max-w-4xl w-full mx-auto select-text cursor-text">
            {isFileLoading ? (
              <div className="space-y-4 animate-pulse py-12">
                <div className="h-7 bg-zinc-800/80 rounded w-2/3" />
                <div className="h-4 bg-zinc-800/40 rounded w-full" />
                <div className="h-4 bg-zinc-800/40 rounded w-5/6" />
                <div className="h-4 bg-zinc-800/40 rounded w-4/6" />
                <div className="h-32 bg-zinc-900 rounded" />
              </div>
            ) : (
              <div className="bg-[#0e0f12] border border-zinc-800/80 rounded-xl p-8 shadow-xl select-text cursor-text">
                <MarkdownRenderer content={activeFileContent || ''} />
              </div>
            )}
          </div>
        </div>
      ) : (
        /* CASE B: Windows File Explorer Details Table */
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          {/* Windows Explorer Column Headers - EXACT h-[36px] aligned with Drawer Context Banner */}
          <div className="grid grid-cols-12 gap-2 px-4 h-[36px] items-center text-[11px] font-mono text-yellow-400 border-b border-zinc-800/80 bg-zinc-950/60 backdrop-blur-sm flex-shrink-0 select-none">
            <div
              onClick={() => handleHeaderSort('name')}
              className="col-span-7 sm:col-span-8 flex items-center space-x-1.5 cursor-pointer hover:text-yellow-300 transition-colors"
            >
              <span className="text-yellow-400 uppercase tracking-wider font-semibold">Name</span>
              {sortBy === 'name' && (
                <span className="text-yellow-300 font-bold">{sortAsc ? '▲' : '▼'}</span>
              )}
            </div>
            <div
              onClick={() => handleHeaderSort('section')}
              className="col-span-3 sm:col-span-2 flex items-center space-x-1.5 cursor-pointer hover:text-yellow-300 transition-colors"
            >
              <span className="text-yellow-400 uppercase tracking-wider font-semibold">Section</span>
              {sortBy === 'section' && (
                <span className="text-yellow-300 font-bold">{sortAsc ? '▲' : '▼'}</span>
              )}
            </div>
            <div
              onClick={() => handleHeaderSort('unit')}
              className="col-span-2 flex items-center space-x-1.5 cursor-pointer hover:text-yellow-300 transition-colors"
            >
              <span className="text-yellow-400 uppercase tracking-wider font-semibold">Unit</span>
              {sortBy === 'unit' && (
                <span className="text-yellow-300 font-bold">{sortAsc ? '▲' : '▼'}</span>
              )}
            </div>
          </div>

          {/* Files List / Rows */}
          <div className="flex-1 overflow-y-auto">
            {isLoading ? (
              <div className="p-4 space-y-2">
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <div key={n} className="h-8 bg-zinc-900/60 rounded animate-pulse" />
                ))}
              </div>
            ) : filteredAndSortedFiles.length === 0 ? (
              <div className="flex flex-col items-center justify-center min-h-[40vh] text-center p-8 text-zinc-500">
                <FolderOpen className="w-10 h-10 mb-3 text-zinc-600" />
                <p className="text-sm font-medium text-zinc-300">This folder is empty</p>
                <p className="text-xs text-zinc-500 mt-1">
                  No files match your current Academic Year, Semester, Subject, Unit, or Section filter.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-zinc-900/80">
                {filteredAndSortedFiles.map((file) => (
                  <div
                    key={file.id}
                    onClick={() => onOpenFile(file)}
                    className="group grid grid-cols-12 gap-2 px-4 py-2 text-xs items-center cursor-pointer transition-colors duration-150 hover:bg-zinc-950 text-zinc-300"
                    title="Click to open file"
                  >
                    {/* Name Column with Clean Title Only */}
                    <div className="col-span-7 sm:col-span-8 truncate">
                      <span className="font-medium text-zinc-300 group-hover:text-yellow-400 transition-colors truncate block">
                        {file.title}
                      </span>
                    </div>

                    {/* Section Column: Pure Colored Text (No Pills) */}
                    <div className="col-span-3 sm:col-span-2 truncate">
                      <span
                        className={`text-[11px] font-mono font-medium truncate block ${
                          file.section === 'pyq'
                            ? 'text-red-400'
                            : file.section === 'master_guide'
                            ? 'text-blue-400'
                            : file.section === 'theory'
                            ? 'text-zinc-300'
                            : file.section === 'revision'
                            ? 'text-purple-400'
                            : 'text-zinc-400'
                        }`}
                      >
                        {formatSection(file.section)}
                      </span>
                    </div>

                    {/* Unit Column: Green Text (No Pills) */}
                    <div className="col-span-2 truncate">
                      {file.unit && file.unit > 0 ? (
                        <span className="text-emerald-400 font-mono text-[11px] font-medium block truncate">
                          Unit {file.unit}
                        </span>
                      ) : (
                        <span className="text-zinc-600 font-mono text-[11px]">—</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
