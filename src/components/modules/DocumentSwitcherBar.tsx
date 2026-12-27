import {
  DOCUMENT_CATEGORIES,
  DOCUMENT_CATEGORY_CONFIGS,
  type DocumentCategory,
} from '@/types/documents';

interface DocumentSwitcherBarProps {
  activeCategory: DocumentCategory;
  onSelect: (category: DocumentCategory) => void;
}

export function DocumentSwitcherBar({
  activeCategory,
  onSelect,
}: DocumentSwitcherBarProps) {
  return (
    <div className="fpm-switcher-wrap" role="region" aria-label="Document type selector">
      <div className="fpm-switcher">
        <span className="fpm-switcher-label">FinePrint Module:</span>
        <div className="fpm-switcher-pills" role="tablist" aria-label="Select document category">
          {DOCUMENT_CATEGORIES.map((cat) => {
            const cfg = DOCUMENT_CATEGORY_CONFIGS[cat];
            const isActive = cat === activeCategory;
            return (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`fpm-switcher-pill ${isActive ? 'is-active' : ''}`}
                onClick={() => onSelect(cat)}
              >
                {cfg.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
