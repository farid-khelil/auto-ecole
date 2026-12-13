import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from './Icon.tsx';
import { matchesArabicSearch, normalizeArabic } from '../services/arabic-search';

interface ExaminerComboboxProps {
  value: string;
  examiners: string[];
  onChange: (value: string) => void;
  onAddExaminer: (name: string) => void;
  onRemoveExaminer: (name: string) => void;
  placeholder?: string;
}

interface MenuPosition {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  maxListHeight: number;
}

function cleanInput(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

export default function ExaminerCombobox({
  value,
  examiners,
  onChange,
  onAddExaminer,
  onRemoveExaminer,
  placeholder = 'ابحث أو اختر الممتحن...',
}: ExaminerComboboxProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [draftText, setDraftText] = useState(value);
  const [hasTyped, setHasTyped] = useState(false);
  const [newExaminerText, setNewExaminerText] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);
  const [menuPosition, setMenuPosition] = useState<MenuPosition | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const addInputRef = useRef<HTMLInputElement>(null);
  const stateRef = useRef({ hasTyped, draftText, value });

  stateRef.current = { hasTyped, draftText, value };

  useEffect(() => {
    if (!isOpen) {
      setDraftText(value);
      setHasTyped(false);
    }
  }, [value, isOpen]);

  const activeSearch = hasTyped ? draftText : '';
  const filteredExaminers = activeSearch.trim()
    ? examiners.filter((item) => matchesArabicSearch(item, activeSearch))
    : examiners;

  const trimmedSearch = cleanInput(draftText);
  const canQuickAddSearch =
    hasTyped &&
    Boolean(trimmedSearch) &&
    !examiners.some((item) => normalizeArabic(item) === normalizeArabic(trimmedSearch));

  function computePosition(): MenuPosition | null {
    const anchor = containerRef.current;
    if (!anchor) return null;

    const rect = anchor.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return null;

    const menuWidth = Math.max(rect.width, 280);
    const rightAlignedLeft = rect.right - menuWidth;
    const left = Math.min(
      Math.max(8, rightAlignedLeft),
      Math.max(8, window.innerWidth - menuWidth - 8)
    );

    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openBelow = spaceBelow >= 230 || spaceBelow >= spaceAbove;
    const availableSpace = openBelow ? spaceBelow : spaceAbove;
    const maxListHeight = Math.min(220, Math.max(110, availableSpace - 86));

    return {
      top: openBelow ? rect.bottom + 4 : undefined,
      bottom: openBelow ? undefined : window.innerHeight - rect.top + 4,
      left,
      width: menuWidth,
      maxListHeight,
    };
  }

  useLayoutEffect(() => {
    if (!isOpen) {
      setMenuPosition(null);
      return;
    }

    function updatePosition() {
      const next = computePosition();
      if (!next) {
        setIsOpen(false);
        return;
      }
      setMenuPosition(next);
    }

    updatePosition();
    window.addEventListener('scroll', updatePosition, true);
    window.addEventListener('resize', updatePosition);
    return () => {
      window.removeEventListener('scroll', updatePosition, true);
      window.removeEventListener('resize', updatePosition);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    function handleMouseDownOutside(event: MouseEvent) {
      const target = event.target as Node;
      if (
        containerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      const { hasTyped: typed, draftText: draft, value: currentValue } = stateRef.current;
      if (typed) {
        const cleaned = cleanInput(draft);
        if (cleaned !== currentValue) {
          onChange(cleaned);
        }
      }
      setIsOpen(false);
      setHasTyped(false);
      setActiveIndex(-1);
    }

    document.addEventListener('mousedown', handleMouseDownOutside);
    return () => {
      document.removeEventListener('mousedown', handleMouseDownOutside);
    };
  }, [isOpen, onChange]);

  function openDropdown() {
    if (!isOpen) {
      setDraftText(value);
      setHasTyped(false);
      setActiveIndex(-1);
      setIsOpen(true);
    }
  }

  function closeAndCommit() {
    if (hasTyped) {
      const cleaned = cleanInput(draftText);
      if (cleaned !== value) {
        onChange(cleaned);
      }
    }
    setIsOpen(false);
    setHasTyped(false);
    setActiveIndex(-1);
  }

  function selectExaminer(name: string) {
    onChange(name);
    setDraftText(name);
    setHasTyped(false);
    setIsOpen(false);
    setActiveIndex(-1);
  }

  function handleAddFromTopBar() {
    const cleaned = cleanInput(newExaminerText);
    if (!cleaned) {
      addInputRef.current?.focus();
      return;
    }
    onAddExaminer(cleaned);
    onChange(cleaned);
    setNewExaminerText('');
    setDraftText(cleaned);
    setHasTyped(false);
    setIsOpen(false);
    setActiveIndex(-1);
  }

  function handleQuickAddSearch() {
    if (!trimmedSearch) return;
    onAddExaminer(trimmedSearch);
    onChange(trimmedSearch);
    setDraftText(trimmedSearch);
    setHasTyped(false);
    setIsOpen(false);
    setActiveIndex(-1);
  }

  function handleClear(event: React.MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    setDraftText('');
    setHasTyped(false);
    setActiveIndex(-1);
    if (value) {
      onChange('');
    }
    inputRef.current?.focus();
  }

  function handleToggleButton(event: React.MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (isOpen) {
      closeAndCommit();
    } else {
      openDropdown();
      inputRef.current?.focus();
    }
  }

  function handleMainInputKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!isOpen) {
        openDropdown();
        return;
      }
      if (filteredExaminers.length > 0) {
        setActiveIndex((prev) => (prev + 1) % filteredExaminers.length);
      }
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (!isOpen) {
        openDropdown();
        return;
      }
      if (filteredExaminers.length > 0) {
        setActiveIndex((prev) =>
          prev <= 0 ? filteredExaminers.length - 1 : prev - 1
        );
      }
    } else if (event.key === 'Enter') {
      if (isOpen && activeIndex >= 0 && filteredExaminers[activeIndex]) {
        event.preventDefault();
        selectExaminer(filteredExaminers[activeIndex]);
      } else if (isOpen && hasTyped) {
        event.preventDefault();
        closeAndCommit();
      }
    } else if (event.key === 'Escape') {
      if (isOpen) {
        event.preventDefault();
        setDraftText(value);
        setHasTyped(false);
        setIsOpen(false);
        setActiveIndex(-1);
      }
    } else if (event.key === 'Tab') {
      if (isOpen) {
        closeAndCommit();
      }
    }
  }

  const displayedValue = isOpen ? draftText : value;

  return (
    <div
      className={`examiner-combobox ${isOpen ? 'open' : ''}`}
      ref={containerRef}
    >
      <div className="examiner-input-wrap">
        <input
          ref={inputRef}
          type="text"
          className="drawer-input examiner-combobox-input"
          value={displayedValue}
          placeholder={placeholder}
          role="combobox"
          aria-expanded={isOpen}
          aria-autocomplete="list"
          onFocus={openDropdown}
          onClick={openDropdown}
          onChange={(e) => {
            setDraftText(e.target.value);
            setHasTyped(true);
            setActiveIndex(0);
            if (!isOpen) setIsOpen(true);
          }}
          onKeyDown={handleMainInputKeyDown}
        />

        <div className="examiner-input-actions">
          {displayedValue && (
            <button
              type="button"
              className="examiner-clear-btn"
              onMouseDown={handleClear}
              title="مسح الاسم"
              aria-label="مسح اسم الممتحن"
              tabIndex={-1}
            >
              <Icon name="close" size={12} />
            </button>
          )}
          <button
            type="button"
            className="examiner-chevron-btn"
            onMouseDown={handleToggleButton}
            title="عرض قائمة الممتحنين"
            aria-label="عرض قائمة الممتحنين"
            tabIndex={-1}
          >
            <svg
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
        </div>
      </div>

      {isOpen &&
        menuPosition &&
        createPortal(
          <div
            ref={menuRef}
            className="examiner-dropdown-menu no-print"
            dir="rtl"
            role="listbox"
            style={{
              top: menuPosition.top,
              bottom: menuPosition.bottom,
              left: menuPosition.left,
              width: menuPosition.width,
            }}
          >
            {/* Top Add New Examiner Bar */}
            <div className="examiner-add-bar">
              <input
                ref={addInputRef}
                type="text"
                className="examiner-add-input"
                value={newExaminerText}
                onChange={(e) => setNewExaminerText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddFromTopBar();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setIsOpen(false);
                    inputRef.current?.focus();
                  }
                }}
                placeholder="اسم ممتحن جديد..."
              />
              <button
                type="button"
                className="examiner-add-btn"
                onClick={handleAddFromTopBar}
                disabled={!cleanInput(newExaminerText)}
                title="إضافة الممتحن إلى القائمة وتعيينه تلقائياً"
              >
                <Icon name="plus" size={13} />
                <span>إضافة</span>
              </button>
            </div>

            {canQuickAddSearch && (
              <button
                type="button"
                className="examiner-quick-add-btn"
                onClick={handleQuickAddSearch}
              >
                <Icon name="plus" size={13} />
                <span>إضافة «{trimmedSearch}» تلقائياً للقائمة</span>
              </button>
            )}

            {/* Registered Examiners List */}
            <div
              className="examiner-dropdown-list"
              style={{ maxHeight: menuPosition.maxListHeight }}
            >
              {examiners.length === 0 ? (
                <div className="examiner-dropdown-empty">
                  لا يوجد ممتحنون مسجلون بعد — أضف أول ممتحن في الخانة أعلاه
                </div>
              ) : filteredExaminers.length === 0 ? (
                <div className="examiner-dropdown-empty">
                  لا توجد نتائج مطابقة للبحث
                </div>
              ) : (
                filteredExaminers.map((examiner, index) => {
                  const isSelected =
                    normalizeArabic(examiner) === normalizeArabic(value);
                  const isActive = index === activeIndex;
                  return (
                    <div
                      key={examiner}
                      role="option"
                      aria-selected={isSelected}
                      className={`examiner-dropdown-item ${isSelected ? 'selected' : ''} ${isActive ? 'active' : ''}`}
                      onMouseEnter={() => setActiveIndex(index)}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        selectExaminer(examiner);
                      }}
                    >
                      <span className="examiner-item-label">
                        {isSelected && (
                          <span className="examiner-item-check">
                            <Icon name="check" size={13} />
                          </span>
                        )}
                        <span className="examiner-item-text">{examiner}</span>
                      </span>
                      <button
                        type="button"
                        className="examiner-remove-btn"
                        title={`حذف «${examiner}» من القائمة`}
                        aria-label={`حذف ${examiner} من القائمة`}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          onRemoveExaminer(examiner);
                        }}
                      >
                        <Icon name="trash" size={12} />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
