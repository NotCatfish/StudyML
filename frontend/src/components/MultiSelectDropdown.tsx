import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, Check, Search, X } from 'lucide-react';

export interface DropdownOption {
  id: string | number;
  label: string;
  sublabel?: string;
}

interface MultiSelectDropdownProps {
  label: string;
  icon?: React.ReactNode;
  options: DropdownOption[];
  selectedIds: (string | number)[];
  onChange: (newSelected: (string | number)[]) => void;
  placeholder?: string;
  searchable?: boolean;
}

export const MultiSelectDropdown: React.FC<MultiSelectDropdownProps> = ({
  label,
  icon,
  options,
  selectedIds,
  onChange,
  placeholder = 'All',
  searchable = false,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handlePointerDown);
    }
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [isOpen]);

  // Handle escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  // Filter options if search is enabled
  const filteredOptions = searchable && searchQuery.trim()
    ? options.filter((opt) =>
        opt.label.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (opt.sublabel && opt.sublabel.toLowerCase().includes(searchQuery.toLowerCase()))
      )
    : options;

  // Toggle selection
  const handleToggle = (id: string | number) => {
    if (selectedIds.includes(id)) {
      const next = selectedIds.filter((item) => item !== id);
      onChange(next);
    } else {
      const next = [...selectedIds, id];
      onChange(next);
    }
  };

  // Toggle select all
  const handleToggleAll = () => {
    if (selectedIds.length === 0) {
      // Currently "All" -> clicking select all keeps it or selects all explicitly
      onChange([]);
    } else {
      // Clear selection back to "All"
      onChange([]);
    }
  };

  // Determine display label for closed select bar
  const getDisplayLabel = () => {
    if (selectedIds.length === 0) {
      return placeholder;
    }
    if (selectedIds.length === 1) {
      const found = options.find((opt) => opt.id === selectedIds[0]);
      return found ? found.label : placeholder;
    }
    const foundFirst = options.find((opt) => opt.id === selectedIds[0]);
    const firstLabel = foundFirst ? foundFirst.label : '';
    return `${firstLabel} +${selectedIds.length - 1}`;
  };

  return (
    <div className="space-y-1 relative" ref={containerRef}>
      {/* Label above dropdown */}
      <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-zinc-400">
        <label className="flex items-center gap-1.5">
          {icon}
          <span>{label}</span>
        </label>
        {selectedIds.length > 0 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChange([]);
            }}
            className="text-[10px] text-zinc-500 hover:text-yellow-400 font-mono transition-colors flex items-center gap-0.5"
            title="Clear filters"
          >
            <span>Reset</span>
            <X className="w-2.5 h-2.5" />
          </button>
        )}
      </div>

      {/* Select Bar Trigger */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className={`w-full appearance-none bg-zinc-900 hover:bg-zinc-850 border ${
          selectedIds.length > 0 ? 'border-yellow-500/40 text-zinc-100' : 'border-zinc-800 text-zinc-300'
        } rounded-lg px-3 py-2 text-xs font-sans text-left flex items-center justify-between transition-colors cursor-pointer group`}
      >
        <span className="truncate pr-2 font-medium">
          {getDisplayLabel()}
        </span>
        <div className="flex items-center space-x-1.5 flex-shrink-0">
          {selectedIds.length > 1 && (
            <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-yellow-400/10 text-yellow-400 border border-yellow-400/30">
              {selectedIds.length}
            </span>
          )}
          <ChevronDown
            className={`w-3.5 h-3.5 text-zinc-500 group-hover:text-zinc-400 transition-transform duration-150 ${
              isOpen ? 'rotate-180' : ''
            }`}
          />
        </div>
      </button>

      {/* Popover Dropdown Panel */}
      {isOpen && (
        <div className="absolute left-0 right-0 top-full mt-1.5 bg-[#121316] border border-zinc-700/80 rounded-lg shadow-2xl p-1.5 z-50 max-h-60 overflow-y-auto space-y-0.5 font-sans">
          {/* Optional Search Filter */}
          {searchable && (
            <div className="relative mb-1.5 pb-1.5 border-b border-zinc-800">
              <Search className="w-3 h-3 text-zinc-500 absolute left-2 top-2 pointer-events-none" />
              <input
                type="text"
                placeholder="Search..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                autoFocus
                className="w-full bg-zinc-950/80 border border-zinc-800 rounded px-2 py-1 pl-7 text-[11px] text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-zinc-600"
              />
            </div>
          )}

          {/* Option: All / Clear */}
          <div
            onClick={handleToggleAll}
            className={`flex items-center space-x-2 px-2 py-1.5 rounded-md text-xs cursor-pointer transition-colors ${
              selectedIds.length === 0
                ? 'bg-zinc-800/80 text-zinc-100 font-medium'
                : 'text-zinc-400 hover:bg-zinc-850 hover:text-zinc-200'
            }`}
          >
            <div
              className={`w-3.5 h-3.5 rounded border flex items-center justify-center flex-shrink-0 ${
                selectedIds.length === 0
                  ? 'bg-yellow-400 border-yellow-400 text-zinc-950'
                  : 'border-zinc-700 bg-zinc-900'
              }`}
            >
              {selectedIds.length === 0 && <Check className="w-2.5 h-2.5 stroke-[3]" />}
            </div>
            <span className="truncate">{placeholder}</span>
          </div>

          {/* Option List */}
          {filteredOptions.length === 0 ? (
            <div className="p-2 text-center text-[11px] text-zinc-500">No matching options</div>
          ) : (
            filteredOptions.map((opt) => {
              const isSelected = selectedIds.includes(opt.id);
              return (
                <div
                  key={opt.id}
                  onClick={() => handleToggle(opt.id)}
                  className={`flex items-center space-x-2 px-2 py-1.5 rounded-md text-xs cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-zinc-800/60 text-zinc-100 font-medium'
                      : 'text-zinc-400 hover:bg-zinc-850 hover:text-zinc-200'
                  }`}
                >
                  <div
                    className={`w-3.5 h-3.5 rounded border flex items-center justify-center flex-shrink-0 ${
                      isSelected
                        ? 'bg-yellow-400 border-yellow-400 text-zinc-950'
                        : 'border-zinc-700 bg-zinc-900'
                    }`}
                  >
                    {isSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                  </div>
                  <div className="truncate flex-1">
                    <span className="truncate block">{opt.label}</span>
                    {opt.sublabel && (
                      <span className="text-[10px] text-zinc-500 block truncate">{opt.sublabel}</span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
