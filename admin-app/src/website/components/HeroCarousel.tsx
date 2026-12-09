import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CAROUSEL_SLIDES } from '../media';
import { useSite } from '../WebsiteI18n';

type Props = {
  children: ReactNode;
};

const INTERVAL_MS = 4500;

export default function HeroCarousel({ children }: Props) {
  const { lang } = useSite();
  const [index, setIndex] = useState(0);
  const paused = useRef(false);
  const total = CAROUSEL_SLIDES.length;

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (paused.current) return;
      setIndex((current) => (current + 1) % total);
    }, INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [total]);

  const go = (delta: number) => {
    setIndex((current) => (current + delta + total) % total);
  };

  return (
    <section
      className="hero hero-photo"
      onMouseEnter={() => { paused.current = true; }}
      onMouseLeave={() => { paused.current = false; }}
    >
      <div className="hero-carousel" aria-roledescription="carousel">
        <div
          className="hero-track"
          style={{ transform: `translate3d(-${index * 100}%, 0, 0)` }}
        >
          {CAROUSEL_SLIDES.map((slide, i) => (
            <figure key={slide.src} className="hero-slide" aria-hidden={i !== index}>
              <img
                src={slide.src}
                alt={lang === 'en' ? slide.altEn : slide.altZh}
                loading={i === 0 ? 'eager' : 'lazy'}
                draggable={false}
              />
            </figure>
          ))}
        </div>
        <div className="hero-scrim" aria-hidden="true" />
      </div>
      <button type="button" className="hero-nav prev" aria-label="Previous" onClick={() => go(-1)}>
        ‹
      </button>
      <button type="button" className="hero-nav next" aria-label="Next" onClick={() => go(1)}>
        ›
      </button>
      <div className="hero-dots" role="tablist">
        {CAROUSEL_SLIDES.map((slide, i) => (
          <button
            key={slide.src}
            type="button"
            role="tab"
            aria-selected={i === index}
            className={i === index ? 'is-on' : undefined}
            onClick={() => setIndex(i)}
          />
        ))}
      </div>
      <div className="hero-copy" data-reveal>
        {children}
      </div>
    </section>
  );
}
