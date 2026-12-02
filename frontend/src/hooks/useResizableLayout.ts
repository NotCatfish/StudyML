/**
 * StudyML Resizable and Collapsible Layout Hook
 * Location: frontend/src/hooks/useResizableLayout.ts
 *
 * Persists sidebar and drawer widths and open/closed states to localStorage.
 * Handles mouse drag resize listeners with min/max boundary constraints.
 */

import React, { useState, useEffect, useRef } from 'react';

export interface ResizableLayoutState {
  isLeftSidebarOpen: boolean;
  setIsLeftSidebarOpen: React.Dispatch<React.SetStateAction<boolean>>;
  isRightDrawerOpen: boolean;
  setIsRightDrawerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  sidebarWidth: number;
  drawerWidth: number;
  handleStartResizeSidebar: (e: React.MouseEvent) => void;
  handleStartResizeDrawer: (e: React.MouseEvent) => void;
  toggleLeftSidebar: () => void;
  toggleRightDrawer: () => void;
}

export function useResizableLayout(): ResizableLayoutState {
  const [isLeftSidebarOpen, setIsLeftSidebarOpen] = useState<boolean>(() => {
    const saved = localStorage.getItem('studyml_left_open');
    return saved !== null ? saved === 'true' : true;
  });

  const [isRightDrawerOpen, setIsRightDrawerOpen] = useState<boolean>(() => {
    const saved = localStorage.getItem('studyml_right_open');
    return saved !== null ? saved === 'true' : true;
  });

  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    const saved = localStorage.getItem('studyml_sidebar_width');
    return saved ? Math.max(200, Math.min(480, parseInt(saved, 10))) : 288;
  });

  const [drawerWidth, setDrawerWidth] = useState<number>(() => {
    const saved = localStorage.getItem('studyml_drawer_width');
    return saved ? Math.max(280, Math.min(650, parseInt(saved, 10))) : 384;
  });

  const isResizingSidebar = useRef(false);
  const isResizingDrawer = useRef(false);

  useEffect(() => {
    localStorage.setItem('studyml_left_open', String(isLeftSidebarOpen));
  }, [isLeftSidebarOpen]);

  useEffect(() => {
    localStorage.setItem('studyml_right_open', String(isRightDrawerOpen));
  }, [isRightDrawerOpen]);

  useEffect(() => {
    localStorage.setItem('studyml_sidebar_width', String(sidebarWidth));
  }, [sidebarWidth]);

  useEffect(() => {
    localStorage.setItem('studyml_drawer_width', String(drawerWidth));
  }, [drawerWidth]);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (isResizingSidebar.current) {
        const newWidth = Math.max(200, Math.min(480, e.clientX));
        setSidebarWidth(newWidth);
      } else if (isResizingDrawer.current) {
        const newWidth = Math.max(280, Math.min(650, window.innerWidth - e.clientX));
        setDrawerWidth(newWidth);
      }
    };

    const handleMouseUp = () => {
      if (isResizingSidebar.current || isResizingDrawer.current) {
        isResizingSidebar.current = false;
        isResizingDrawer.current = false;
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
      }
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, []);

  const handleStartResizeSidebar = (e: React.MouseEvent) => {
    e.preventDefault();
    isResizingSidebar.current = true;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  };

  const handleStartResizeDrawer = (e: React.MouseEvent) => {
    e.preventDefault();
    isResizingDrawer.current = true;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  };

  const toggleLeftSidebar = () => setIsLeftSidebarOpen((prev) => !prev);
  const toggleRightDrawer = () => setIsRightDrawerOpen((prev) => !prev);

  return {
    isLeftSidebarOpen,
    setIsLeftSidebarOpen,
    isRightDrawerOpen,
    setIsRightDrawerOpen,
    sidebarWidth,
    drawerWidth,
    handleStartResizeSidebar,
    handleStartResizeDrawer,
    toggleLeftSidebar,
    toggleRightDrawer,
  };
}
