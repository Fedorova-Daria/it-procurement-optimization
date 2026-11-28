import { useRef } from 'react';

interface BurgerProps {
  open: boolean;
  onToggle: () => void;
  onOpen: () => void;
}

const HOVER_DELAY = 500;

export default function Burger({ open, onToggle, onOpen }: BurgerProps) {
  const timerRef = useRef<number | null>(null);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const handleEnter = () => {
    if (open) return;
    clearTimer();
    timerRef.current = window.setTimeout(() => onOpen(), HOVER_DELAY);
  };

  return (
    <button
      type='button'
      className={`burger${open ? ' burger--open' : ''}`}
      aria-label={open ? 'Закрыть меню' : 'Открыть меню'}
      aria-expanded={open}
      onClick={onToggle}
      onMouseEnter={handleEnter}
      onMouseLeave={clearTimer}
      onFocus={handleEnter}
      onBlur={clearTimer}
    >
      <span className='burger__line' />
      <span className='burger__line' />
      <span className='burger__line' />
    </button>
  );
}
