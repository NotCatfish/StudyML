import React from 'react';
import { CurriculumSidebar } from './components/CurriculumSidebar';
import { DocumentGrid } from './components/DocumentGrid';
import { ChatAssistantDrawer } from './components/ChatAssistantDrawer';
import { KeyVaultModal } from './components/KeyVaultModal';
import { useResizableLayout } from './hooks/useResizableLayout';
import { useCurriculumCatalog } from './hooks/useCurriculumCatalog';
import { useChatSession } from './hooks/useChatSession';

export const App: React.FC = () => {
  const layout = useResizableLayout();
  const catalog = useCurriculumCatalog();
  const chat = useChatSession({
    selectedSubjects: catalog.selectedSubjects,
    selectedUnits: catalog.selectedUnits,
    selectedSections: catalog.selectedSections,
    activeFile: catalog.activeFile,
    activeContextText: catalog.activeContextText,
  });

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-[#000000] text-zinc-100 font-sans">
      {/* 1. Left Sidebar: Curriculum Explorer with Native Multi-Select Dropdowns */}
      <CurriculumSidebar
        subjects={catalog.subjects}
        selectedYears={catalog.selectedYears}
        onSelectYears={(years) => {
          catalog.setSelectedYears(years);
          catalog.handleCloseFile();
        }}
        selectedSemesters={catalog.selectedSemesters}
        onSelectSemesters={(sems) => {
          catalog.setSelectedSemesters(sems);
          catalog.handleCloseFile();
        }}
        selectedSubjects={catalog.selectedSubjects}
        onSelectSubjects={(slugs) => {
          catalog.setSelectedSubjects(slugs);
          catalog.handleCloseFile();
        }}
        selectedUnits={catalog.selectedUnits}
        onSelectUnits={(units) => {
          catalog.setSelectedUnits(units);
          catalog.handleCloseFile();
        }}
        selectedSections={catalog.selectedSections}
        onSelectSections={(sections) => {
          catalog.setSelectedSections(sections);
          catalog.handleCloseFile();
        }}
        localNotes={catalog.localNotes}
        onUploadNote={catalog.handleUploadNote}
        onDeleteNote={catalog.handleDeleteNote}
        onOpenLocalNote={catalog.handleOpenLocalNote}
        activeNoteId={catalog.activeFile?.id}
        width={layout.sidebarWidth}
        isOpen={layout.isLeftSidebarOpen}
        onClose={() => layout.setIsLeftSidebarOpen(false)}
      />

      {/* Resize Handle: Sidebar */}
      {layout.isLeftSidebarOpen && (
        <div
          onMouseDown={layout.handleStartResizeSidebar}
          className="w-[3px] bg-zinc-800/80 hover:bg-yellow-400/80 active:bg-yellow-400 cursor-col-resize transition-colors flex-shrink-0 select-none"
          title="Drag to resize sidebar"
        />
      )}

      {/* 2. Center Screen: STRICT Windows File Explorer Layout & Full Document Markdown Reader */}
      <DocumentGrid
        files={catalog.files}
        selectedSubjectNames={catalog.activeSubjectNames}
        activeFile={catalog.activeFile}
        activeFileContent={catalog.activeFileContent}
        isFileLoading={catalog.isFileLoading}
        onOpenFile={catalog.handleOpenFile}
        onCloseFile={catalog.handleCloseFile}
        isLoading={catalog.isFilesLoading}
        onRefresh={catalog.fetchFiles}
        isLeftSidebarOpen={layout.isLeftSidebarOpen}
        isRightDrawerOpen={layout.isRightDrawerOpen}
        onToggleLeftSidebar={layout.toggleLeftSidebar}
        onToggleRightDrawer={layout.toggleRightDrawer}
      />

      {/* Resize Handle: Drawer */}
      {layout.isRightDrawerOpen && (
        <div
          onMouseDown={layout.handleStartResizeDrawer}
          className="w-[3px] bg-zinc-800/80 hover:bg-yellow-400/80 active:bg-yellow-400 cursor-col-resize transition-colors flex-shrink-0 select-none"
          title="Drag to resize assistant"
        />
      )}

      {/* 3. Right Sidebar: Antigravity IDE Chat Assistant with Bottom Accuracy Toggle */}
      <ChatAssistantDrawer
        activeContextText={catalog.activeContextText}
        query={chat.query}
        onQueryChange={chat.setQuery}
        onSubmit={chat.handleChatSubmit}
        messages={chat.messages}
        streamingText={chat.streamingText}
        isStreaming={chat.isStreaming}
        isRetrieving={chat.isRetrieving}
        error={chat.error}
        mode={chat.mode}
        onModeChange={chat.setMode}
        provider={chat.provider}
        isVaultUnlocked={!!chat.unlockedKey}
        onOpenVault={() => chat.setIsVaultOpen(true)}
        onStopStreaming={chat.handleStopStreaming}
        onClearChat={chat.handleClearChat}
        onOpenFileByTitle={catalog.handleOpenFileByTitle}
        sessions={chat.sessions}
        activeSessionId={chat.activeSessionId}
        isHistoryOpen={chat.isHistoryOpen}
        onToggleHistory={() => chat.setIsHistoryOpen(!chat.isHistoryOpen)}
        onSelectSession={chat.handleSelectSession}
        onRenameSession={chat.handleRenameSession}
        onNewChat={chat.handleNewChat}
        onDeleteSession={chat.handleDeleteSession}
        onClearAllSessions={chat.handleClearAllSessions}
        width={layout.drawerWidth}
        isOpen={layout.isRightDrawerOpen}
        onClose={() => layout.setIsRightDrawerOpen(false)}
      />

      {/* BYOK Privacy Vault Modal */}
      <KeyVaultModal
        isOpen={chat.isVaultOpen}
        onClose={() => {
          chat.setIsVaultOpen(false);
          chat.pendingPromptRef.current = null;
        }}
        hasStoredKey={chat.keyStoredInVault}
        activeProvider={chat.provider}
        onKeyUnlocked={chat.handleKeyUnlocked}
        onKeyLocked={chat.handleKeyLocked}
      />
    </div>
  );
};
