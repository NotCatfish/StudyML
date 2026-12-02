/**
 * StudyML Curriculum Catalog & Document Management Hook
 * Location: frontend/src/hooks/useCurriculumCatalog.ts
 *
 * Manages:
 * 1. Multi-select curriculum hierarchy state (Years, Semesters, Subjects, Units, Sections)
 * 2. Database-backed / fallback filesystem files loading via centralized api service
 * 3. Local personal student notes in IndexedDB
 * 4. Active document reader state and content fetching
 */

import { useState, useEffect, useCallback } from 'react';
import { SubjectItem, CurriculumFile, SectionFilter } from '../types';
import {
  saveLocalNote,
  getLocalNotes,
  deleteLocalNote,
  LocalNote,
} from '../services/notesStore';
import {
  fetchSubjects,
  fetchDocuments,
  fetchFileContent,
} from '../services/api';

export function useCurriculumCatalog() {
  // --- Curriculum Hierarchy Multi-Select State ---
  const [selectedYears, setSelectedYears] = useState<number[]>([]);
  const [selectedSemesters, setSelectedSemesters] = useState<number[]>([]);
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([]);
  const [selectedUnits, setSelectedUnits] = useState<number[]>([]);
  const [selectedSections, setSelectedSections] = useState<SectionFilter[]>([]);

  // --- Real Physically Stored Files State ---
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [files, setFiles] = useState<CurriculumFile[]>([]);
  const [localNotes, setLocalNotes] = useState<LocalNote[]>([]);
  const [isFilesLoading, setIsFilesLoading] = useState<boolean>(true);

  // --- Active Opened File in Center Screen ---
  const [activeFile, setActiveFile] = useState<CurriculumFile | null>(null);
  const [activeFileContent, setActiveFileContent] = useState<string | null>(null);
  const [isFileLoading, setIsFileLoading] = useState<boolean>(false);

  // 1. Fetch all universal subjects on mount
  useEffect(() => {
    let cancelled = false;
    fetchSubjects().then((data) => {
      if (!cancelled) setSubjects(data);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // 2. Fetch real physically stored files with multi-select parameters
  const fetchFiles = useCallback(() => {
    setIsFilesLoading(true);
    fetchDocuments({
      subjects: selectedSubjects,
      sections: selectedSections,
      units: selectedUnits,
      years: selectedYears,
      semesters: selectedSemesters,
    })
      .then((data) => {
        setFiles(data);
      })
      .catch((err) => {
        console.error('Failed to fetch syllabus documents:', err);
      })
      .finally(() => {
        setIsFilesLoading(false);
      });
  }, [selectedSubjects, selectedSections, selectedUnits, selectedYears, selectedSemesters]);

  useEffect(() => {
    fetchFiles();
  }, [fetchFiles]);

  // Load private student notes from local IndexedDB
  const loadLocalNotes = useCallback(async () => {
    const primarySubject = selectedSubjects.length > 0 ? selectedSubjects[0] : 'ml';
    try {
      const notes = await getLocalNotes(primarySubject as any);
      setLocalNotes(notes);
    } catch (err) {
      console.warn('Failed to load local personal notes:', err);
    }
  }, [selectedSubjects]);

  useEffect(() => {
    loadLocalNotes();
  }, [loadLocalNotes]);

  const handleUploadNote = async (data: {
    title: string;
    content: string;
    unit: number;
    subject: string;
  }) => {
    await saveLocalNote({
      subject: data.subject as any,
      unit: data.unit,
      title: data.title,
      content: data.content,
    });
    await loadLocalNotes();
  };

  const handleDeleteNote = async (noteId: string) => {
    await deleteLocalNote(noteId);
    if (activeFile?.id === noteId) {
      handleCloseFile();
    }
    await loadLocalNotes();
  };

  const handleOpenLocalNote = (note: LocalNote) => {
    const virtualFile: CurriculumFile = {
      id: note.id,
      subject: note.subject,
      unit: note.unit,
      section: 'theory',
      title: `[Personal Note] ${note.title}`,
      filename: `${note.title}.md`,
      relative_path: `local:${note.id}`,
      size_bytes: new Blob([note.content]).size,
    };
    setActiveFile(virtualFile);
    setActiveFileContent(note.content);
    setIsFileLoading(false);
  };

  const handleOpenFile = (file: CurriculumFile) => {
    setActiveFile(file);
    setIsFileLoading(true);
    setActiveFileContent(null);

    fetchFileContent(file.relative_path)
      .then((data) => {
        if (data && data.content) {
          setActiveFileContent(data.content);
        } else {
          setActiveFileContent('Failed to load markdown content.');
        }
      })
      .catch((err) => {
        console.error('Failed to fetch file content:', err);
        setActiveFileContent('Failed to read file from storage.');
      })
      .finally(() => {
        setIsFileLoading(false);
      });
  };

  const handleCloseFile = () => {
    setActiveFile(null);
    setActiveFileContent(null);
  };

  const handleOpenFileByTitle = (title: string) => {
    const cleanTitle = title.trim().toLowerCase();

    const matchedNote = localNotes.find(
      (n) =>
        n.title.toLowerCase() === cleanTitle ||
        cleanTitle.includes(n.title.toLowerCase()) ||
        n.title.toLowerCase().includes(cleanTitle)
    );
    if (matchedNote) {
      handleOpenLocalNote(matchedNote);
      return;
    }

    const matched = files.find(
      (f) =>
        f.title.toLowerCase() === cleanTitle ||
        f.title.toLowerCase().includes(cleanTitle) ||
        cleanTitle.includes(f.title.toLowerCase())
    );
    if (matched) {
      handleOpenFile(matched);
    }
  };

  // Determine active subject label for breadcrumbs
  const getSubjectDisplayNames = () => {
    if (selectedSubjects.length === 0) return 'All Subjects';
    const names = selectedSubjects
      .map((slug) => subjects.find((s) => s.slug === slug)?.name || slug.toUpperCase())
      .filter(Boolean);
    if (names.length === 1) return names[0];
    return names.slice(0, 2).join(', ') + (names.length > 2 ? ` (+${names.length - 2})` : '');
  };

  const activeSubjectNames = getSubjectDisplayNames();
  const activeContextText = activeFile
    ? activeFile.title
    : `${activeSubjectNames}${selectedUnits.length > 0 ? ` (Units: ${selectedUnits.join(', ')})` : ''}`;

  return {
    selectedYears,
    setSelectedYears,
    selectedSemesters,
    setSelectedSemesters,
    selectedSubjects,
    setSelectedSubjects,
    selectedUnits,
    setSelectedUnits,
    selectedSections,
    setSelectedSections,
    subjects,
    files,
    localNotes,
    isFilesLoading,
    activeFile,
    activeFileContent,
    isFileLoading,
    fetchFiles,
    handleUploadNote,
    handleDeleteNote,
    handleOpenLocalNote,
    handleOpenFile,
    handleCloseFile,
    handleOpenFileByTitle,
    activeSubjectNames,
    activeContextText,
  };
}
