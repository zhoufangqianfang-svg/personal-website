import { useEffect, type ReactNode } from 'react';
import { IconClose } from './icons';

interface SheetProps {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}

export function Sheet({ open, onClose, children }: SheetProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <>
      <div className="sheet-backdrop" onClick={onClose} aria-hidden />
      <div className="sheet" role="dialog" aria-modal="true" aria-label="单词详情">
        <div className="sheet-head">
          <span className="sheet-handle" aria-hidden />
          <button type="button" className="sheet-close" onClick={onClose} aria-label="关闭">
            <IconClose size={15} />
          </button>
        </div>
        {children}
      </div>
    </>
  );
}
