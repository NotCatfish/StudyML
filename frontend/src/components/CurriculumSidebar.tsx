import React, { useRef, useState, useMemo } from 'react';
import { SubjectItem, SectionFilter } from '../types';
import { MultiSelectDropdown, DropdownOption } from './MultiSelectDropdown';
import { PanelLeftClose, Upload, Trash2 } from 'lucide-react';
import { LocalNote } from '../services/notesStore';

interface CurriculumSidebarProps {
  subjects: SubjectItem[];
  selectedYears: number[];
  onSelectYears: (years: number[]) => void;
  selectedSemesters: number[];
  onSelectSemesters: (sems: number[]) => void;
  selectedSubjects: string[];
  onSelectSubjects: (slugs: string[]) => void;
  selectedUnits: number[];
  onSelectUnits: (units: number[]) => void;
  selectedSections: SectionFilter[];
  onSelectSections: (sections: SectionFilter[]) => void;
  localNotes?: LocalNote[];
  onUploadNote?: (data: { title: string; content: string; unit: number; subject: string }) => Promise<void>;
  onDeleteNote?: (id: string) => Promise<void>;
  onOpenLocalNote?: (note: LocalNote) => void;
  activeNoteId?: string;
  width?: number;
  isOpen?: boolean;
  onClose?: () => void;
}

const UNIT_OPTIONS: DropdownOption[] = [
  { id: 1, label: 'Unit 1' },
  { id: 2, label: 'Unit 2' },
  { id: 3, label: 'Unit 3' },
  { id: 4, label: 'Unit 4' },
  { id: 5, label: 'Unit 5' },
  { id: 6, label: 'Unit 6' },
  { id: 7, label: 'Unit 7' },
];

const SECTION_OPTIONS: DropdownOption[] = [
  { id: 'theory', label: 'Theory Notes' },
  { id: 'revision', label: 'Revision Guides' },
  { id: 'pyq', label: 'PYQs (Past Questions)' },
  { id: 'master_guide', label: 'Master Study Guides' },
  { id: 'syllabus', label: 'Syllabus & Blueprints' },
];

export const CurriculumSidebar: React.FC<CurriculumSidebarProps> = ({
  subjects,
  selectedYears,
  selectedSemesters,
  selectedSubjects,
  onSelectSubjects,
  selectedUnits,
  onSelectUnits,
  selectedSections,
  onSelectSections,
  localNotes = [],
  onUploadNote,
  onDeleteNote,
  onOpenLocalNote,
  activeNoteId,
  width = 288,
  isOpen = true,
  onClose,
}) => {
  if (!isOpen) return null;

  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Filter subjects based on selected Years and Semesters (if any), then STRICTLY sort alphabetically
  const filteredAndSortedSubjects = [...subjects]
    .filter((s) => {
      if (selectedYears.length > 0 && !selectedYears.includes(s.year)) return false;
      if (selectedSemesters.length > 0 && !selectedSemesters.includes(s.semester)) return false;
      return true;
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const subjectOptions: DropdownOption[] = filteredAndSortedSubjects.map((s) => ({
    id: s.slug,
    label: s.name,
  }));

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    // Reset input value so selecting the same file again triggers onChange
    e.target.value = '';
    setUploadError(null);

    // Strict validation: all files MUST end with .md
    const invalidFiles = files.filter((f) => !f.name.toLowerCase().endsWith('.md'));
    if (invalidFiles.length > 0) {
      setUploadError('Invalid format: Strictly .md (Markdown) files allowed.');
      return;
    }

    setIsUploading(true);
    try {
      for (const file of files) {
        const content = await file.text();
        if (!content.trim()) continue;

        // Title extraction: check first line for '# Title' or fallback to filename without .md
        let title = file.name.replace(/\.md$/i, '');
        const lines = content.split('\n');
        for (const line of lines) {
          const trimmed = line.trim();
          if (trimmed.startsWith('# ')) {
            title = trimmed.replace(/^#+\s*/, '');
            break;
          }
        }

        // Unit autodetection: search for 'unit <n>' in filename or first 500 chars of content
        let unit = selectedUnits.length === 1 ? selectedUnits[0] : 1;
        const unitMatch = (file.name + ' ' + content.slice(0, 500)).match(/unit\s*(\d+)/i);
        if (unitMatch && unitMatch[1]) {
          const parsedUnit = parseInt(unitMatch[1], 10);
          if (parsedUnit >= 1 && parsedUnit <= 7) {
            unit = parsedUnit;
          }
        }

        const activeSubject = selectedSubjects.length > 0 ? selectedSubjects[0] : 'ml';

        if (onUploadNote) {
          await onUploadNote({
            title,
            content,
            unit,
            subject: activeSubject,
          });
        }
      }
    } catch (err: unknown) {
      console.error('Failed to read and save markdown file:', err);
      setUploadError('Failed to read markdown file.');
    } finally {
      setIsUploading(false);
    }
  };

  // Sort personal notes alphabetically (A to Z) by title
  const sortedNotes = useMemo(() => {
    return [...localNotes].sort((a, b) =>
      a.title.localeCompare(b.title, undefined, { sensitivity: 'base' })
    );
  }, [localNotes]);

  return (
    <aside
      className="h-screen flex flex-col bg-[#000000] text-zinc-300 font-sans select-none flex-shrink-0"
      style={{ width }}
    >
      {/* Brand Header */}
      <div className="h-[60px] px-4 border-b border-zinc-800/80 bg-zinc-950/60 backdrop-blur-sm flex items-center justify-between flex-shrink-0">
        <div className="flex items-baseline space-x-1.5">
          <span className="font-bold text-sm tracking-tight text-white block">Study</span>
          <span className="font-mono text-[11px] font-semibold tracking-wider text-yellow-400 uppercase bg-zinc-900 px-1.5 py-0.5 rounded border border-zinc-800">
            ML
          </span>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            title="Hide Primary Side Bar"
            className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 transition-colors"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Multi-Select Dropdowns & Personal Notes Container */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
        {/* 1. Subject Multi-Select Dropdown */}
        <MultiSelectDropdown
          label="Subject"
          options={subjectOptions}
          selectedIds={selectedSubjects}
          onChange={(val) => onSelectSubjects(val as string[])}
          placeholder="All Subjects"
          searchable={true}
        />

        {/* 4. Syllabus Unit Multi-Select Dropdown */}
        <MultiSelectDropdown
          label="Syllabus Unit"
          options={UNIT_OPTIONS}
          selectedIds={selectedUnits}
          onChange={(val) => onSelectUnits(val as number[])}
          placeholder="All Units"
        />

        {/* 5. Document Section Multi-Select Dropdown */}
        <MultiSelectDropdown
          label="Document Section"
          options={SECTION_OPTIONS}
          selectedIds={selectedSections}
          onChange={(val) => onSelectSections(val as SectionFilter[])}
          placeholder="All Sections"
        />

        {/* Divider */}
        <div className="pt-2 border-t border-zinc-800/80" />

        {/* 6. Personal Notes Section (Formatted matching the top dropdowns) */}
        <div className="space-y-1">
          {/* Label matching the top dropdowns */}
          <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-zinc-400">
            <label>Personal Notes</label>
            {sortedNotes.length > 0 && (
              <span className="text-[10px] font-mono text-zinc-500">
                {sortedNotes.length} {sortedNotes.length === 1 ? 'note' : 'notes'}
              </span>
            )}
          </div>

          {/* Hidden File Input strictly accepting .md (supports multiple) */}
          <input
            ref={fileInputRef}
            type="file"
            accept=".md"
            multiple
            onChange={handleFileChange}
            className="hidden"
          />

          {uploadError && (
            <div className="p-2 rounded bg-rose-950/40 border border-rose-900/60 text-[11px] text-rose-300">
              {uploadError}
            </div>
          )}

          {/* Personal Notes List & Upload Notes Trigger */}
          {sortedNotes.length === 0 ? (
            /* If no uploads: show Upload Notes button matching top dropdown format */
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className="w-full appearance-none bg-zinc-900/80 hover:bg-zinc-850 border border-zinc-800 hover:border-yellow-400/40 rounded-lg px-3 py-2 text-xs font-sans text-left flex items-center justify-between text-zinc-300 hover:text-yellow-300 transition-all cursor-pointer group disabled:opacity-50 shadow-sm"
              title="Upload Markdown Note (.md only)"
            >
              <span className="truncate pr-2 font-medium">
                {isUploading ? 'Uploading...' : 'Upload Notes'}
              </span>
              <Upload className="w-3.5 h-3.5 text-zinc-500 group-hover:text-yellow-400 transition-colors flex-shrink-0" />
            </button>
          ) : (
            /* If uploads exist: show notes sorted alphabetically, followed by Upload Notes button */
            <div className="space-y-1">
              {sortedNotes.map((note) => {
                const isActive = activeNoteId === note.id;
                return (
                  <div
                    key={note.id}
                    onClick={() => onOpenLocalNote?.(note)}
                    className={`w-full appearance-none bg-zinc-900 hover:bg-zinc-850 border ${
                      isActive
                        ? 'border-emerald-500/60 bg-zinc-850 text-zinc-100'
                        : 'border-zinc-800 text-zinc-300'
                    } rounded-lg px-3 py-2 text-xs font-sans text-left flex items-center justify-between transition-colors cursor-pointer group`}
                    title="Click to view note"
                  >
                    <span className="truncate pr-2 font-medium text-zinc-200 group-hover:text-zinc-100">
                      {note.title}
                    </span>
                    <div className="flex items-center space-x-1.5 flex-shrink-0">
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-zinc-800 text-zinc-400 border border-zinc-700/50">
                        U{note.unit}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (confirm(`Delete personal note "${note.title}"?`)) {
                            onDeleteNote?.(note.id);
                          }
                        }}
                        title="Delete personal note"
                        className="text-zinc-500 hover:text-rose-400 transition-colors p-0.5 rounded"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading}
                className="w-full appearance-none bg-zinc-900 hover:bg-zinc-850 border border-zinc-800 hover:border-zinc-700 rounded-lg px-3 py-2 text-xs font-sans text-left flex items-center justify-between text-zinc-400 hover:text-zinc-200 transition-colors cursor-pointer group disabled:opacity-50"
                title="Upload Markdown Note (.md only)"
              >
                <span className="truncate pr-2 font-medium">
                  {isUploading ? 'Uploading...' : 'Upload Notes'}
                </span>
                <Upload className="w-3.5 h-3.5 text-zinc-500 group-hover:text-zinc-300 transition-colors flex-shrink-0" />
              </button>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
