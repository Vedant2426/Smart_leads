import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { useMediaQuery } from '../../hooks/useMediaQuery';

const slides = [
  { file: 'dashboard', title: 'Dashboard analytics', alt: 'Lead totals, activity over time, sources and recent leads' },
  { file: 'leads', title: 'Lead management', alt: 'Searchable leads with assignment and status in the edit panel' },
  { file: 'team', title: 'Team collaboration', alt: 'Workspace members with their roles and membership status' },
];
const wrap = (index: number) => (index + slides.length) % slides.length;

export function ProductShowcase() {
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  const [playing, setPlaying] = useState<boolean>();
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [hidden, setHidden] = useState(document.hidden);
  const [{ active, previous }, setPosition] = useState({ active: 0, previous: 0 });
  const setActive = (index: number) => {
    if (index !== active) setPosition({ active: index, previous: active });
  };
  const touch = useRef<{ x: number; y: number } | null>(null);
  const automatic = playing ?? !reduced;
  const running = automatic && !hover && !focus && !hidden;

  useEffect(() => {
    const visibility = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', visibility);
    return () => document.removeEventListener('visibilitychange', visibility);
  }, []);

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setPosition(({ active }) => ({
      active: wrap(active + 1), previous: active,
    })), 5000);
    return () => window.clearInterval(timer);
  }, [running]);

  return (
    <section aria-label="Product showcase" aria-roledescription="carousel" className="w-full min-w-0"
      onPointerEnter={event => { if (event.pointerType === 'mouse') setHover(true); }}
      onPointerLeave={() => setHover(false)}
      onFocus={() => setFocus(true)}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocus(false); }}
      onKeyDown={event => {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault();
          setActive(wrap(active + (event.key === 'ArrowLeft' ? -1 : 1)));
        }
      }}>
      <div className="relative aspect-[8/5] overflow-hidden rounded-overlay border border-strong bg-white"
        onTouchStart={({ touches }) => {
          touch.current = touches.length === 1 ? { x: touches[0].clientX, y: touches[0].clientY } : null;
        }}
        onTouchCancel={() => { touch.current = null; }}
        onTouchEnd={({ changedTouches }) => {
          const start = touch.current;
          touch.current = null;
          if (!start) return;
          const dx = changedTouches[0].clientX - start.x;
          if (Math.abs(dx) > Math.max(40, Math.abs(changedTouches[0].clientY - start.y))) {
            setActive(wrap(active + (dx < 0 ? 1 : -1)));
          }
        }}>
        {slides.map(({ file, title, alt }, index) => {
          // Keep one neighbor on each side. Reposition the unused neighbor
          // instantly offscreen while the entering and leaving slides move.
          const offset = wrap(index - active + 1) - 1;
          return (
            <div key={file} aria-hidden={!!offset} role="group" aria-roledescription="slide"
              aria-label={`${index + 1} of ${slides.length}: ${title}`}
              className={`absolute inset-0 ${!offset || index === previous ? 'motion-safe:transition-transform motion-safe:duration-[450ms] ease-in-out' : ''}`}
              style={{ transform: `translateX(${offset * 100}%)` }}>
              <picture>
                <source media="(max-width: 800px)" srcSet={`/showcase/${file}-small.webp`} />
                <img src={`/showcase/${file}.webp`} width="2040" height="1275" alt={alt}
                  fetchPriority={index === 0 ? 'high' : 'low'} decoding="async" draggable={false}
                  className="size-full bg-white" />
              </picture>
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex items-center justify-between text-support font-medium text-secondary">
        <span aria-live={running ? 'off' : 'polite'}>{slides[active].title}</span>
        <div className="flex shrink-0 items-center">
          <button className="btn btn-icon btn-ghost" aria-label="Previous slide" onClick={() => setActive(wrap(active - 1))}><ChevronLeft /></button>
          {slides.map(({ title }, index) => (
            <button key={title} className="grid h-11 w-7 cursor-pointer place-items-center" aria-label={`Show ${title}`}
              aria-current={index === active ? 'true' : undefined} onClick={() => setActive(index)}>
              <span className={`h-1 w-5 ${index === active ? 'bg-primary' : 'bg-strong'}`} />
            </button>
          ))}
          <button className="btn btn-icon btn-ghost" aria-label="Next slide" onClick={() => setActive(wrap(active + 1))}><ChevronRight /></button>
          <button className="btn btn-icon btn-ghost" aria-label={automatic ? 'Pause slideshow' : 'Play slideshow'}
            onClick={() => setPlaying(!automatic)}>{automatic ? <Pause /> : <Play />}</button>
        </div>
      </div>
    </section>
  );
}
