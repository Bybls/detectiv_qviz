import React, { useRef, useEffect } from 'react';

interface LayoutProps {
  children: React.ReactNode;
  sidebar: React.ReactNode;
  sidebarWidth?: number;
  setSidebarWidth?: (width: number) => void;
  isMobileSidebarOpen: boolean;
  onMobileSidebarToggle: (isOpen: boolean) => void;
}

export const Layout: React.FC<LayoutProps> = ({ 
    children, 
    sidebar, 
    sidebarWidth = 400, 
    setSidebarWidth,
    isMobileSidebarOpen,
    onMobileSidebarToggle
}) => {
  const isDragging = useRef(false);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDragging.current || !setSidebarWidth) return;
      const newWidth = document.body.clientWidth - e.clientX;
      if (newWidth > 200 && newWidth < 800) {
        setSidebarWidth(newWidth);
      }
    };

    const handleMouseUp = () => {
      isDragging.current = false;
      document.body.style.cursor = 'default';
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [setSidebarWidth]);

  return (
    <div className="flex h-[100dvh] w-full bg-noir-dark text-gray-200 overflow-hidden font-serif relative">
      {/* Main Content Area */}
      <main className="flex-1 flex flex-col h-full relative border-r border-noir-gray min-w-0">
        <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/black-linen.png')] opacity-20 pointer-events-none"></div>
        {children}
        
        {/* Mobile: Floating Action Button to open Sidebar */}
        <button 
          onClick={() => onMobileSidebarToggle(true)}
          className="md:hidden absolute bottom-32 right-4 z-40 bg-amber-700 text-white p-3 rounded-full shadow-lg border border-amber-500 hover:bg-amber-600 transition-transform active:scale-95 flex items-center justify-center gap-2"
        >
          <span className="text-xl">📂</span>
        </button>
      </main>

      {/* Resize Handle (Desktop Only) */}
      <div 
         className="hidden md:flex w-2 bg-zinc-900 cursor-col-resize hover:bg-amber-700 transition-colors z-20 items-center justify-center shrink-0"
         onMouseDown={() => {
             isDragging.current = true;
             document.body.style.cursor = 'col-resize';
         }}
      >
        <div className="w-1 h-8 bg-gray-600 rounded-full"></div>
      </div>

      {/* Right Sidebar */}
      {/* Mobile: Full screen overlay. Desktop: Resizable column */}
      <aside 
        style={{ width: typeof window !== 'undefined' && window.innerWidth >= 768 ? `${sidebarWidth}px` : '100%' }}
        className={`
            fixed inset-0 z-50 md:static md:z-10 
            flex flex-col bg-[#1e1e1e] shadow-2xl shrink-0 transition-transform duration-300
            ${isMobileSidebarOpen ? 'translate-y-0' : 'translate-y-full md:translate-y-0'}
        `}
      >
        <div className="p-4 border-b border-gray-700 bg-noir-dark shrink-0 flex justify-between items-center">
          <h2 className="text-xl font-bold tracking-widest text-gray-400 uppercase">Материалы дела</h2>
          {/* Mobile Close Button */}
          <button 
            onClick={() => onMobileSidebarToggle(false)}
            className="md:hidden text-gray-400 hover:text-white p-2"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
          </button>
        </div>
        <div className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-6 flex flex-col pb-24 md:pb-4">
          {sidebar}
        </div>
      </aside>
    </div>
  );
};