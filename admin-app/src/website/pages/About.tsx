import type { CSSProperties } from 'react';
import { CULTURE_GALLERY, PROMO_GALLERY, SITE_MEDIA } from '../media';
import { useSite } from '../WebsiteI18n';

export default function SiteAbout() {
  const { copy, lang } = useSite();
  const page = copy.about;

  return (
    <section className="page">
      <div className="intro-split about-intro" data-reveal>
        <figure className="intro-media">
          <img src={SITE_MEDIA.gate} alt={page.title} loading="lazy" />
        </figure>
        <div className="intro-copy">
          <p className="kicker">{page.kicker}</p>
          <h1>{page.title}</h1>
          {page.paragraphs.map((text) => (
            <p key={text}>{text}</p>
          ))}
        </div>
      </div>

      <div className="card-grid promo-highlights" style={{ marginTop: 36 }}>
        {page.highlights.map((item, index) => (
          <article key={item.title} className="card" data-reveal style={{ '--reveal': index } as CSSProperties}>
            <h2>{item.title}</h2>
            <p>{item.body}</p>
          </article>
        ))}
      </div>

      <div className="photo-strip photo-strip-4 about-photos" data-reveal>
        {PROMO_GALLERY.map((item) => (
          <img key={item.src} src={item.src} alt={item.altZh} loading="lazy" />
        ))}
      </div>

      <h2 className="about-promo-title">{page.promoTitle}</h2>
      <div className="promo-stats">
        {page.promoStats.map((item, index) => (
          <article key={item.label} data-reveal style={{ '--reveal': index } as CSSProperties}>
            <strong>{item.value}</strong>
            <span>{item.label}</span>
          </article>
        ))}
      </div>

      <div className="card-grid">
        {page.points.map((item, index) => (
          <article key={item.title} className="card" data-reveal style={{ '--reveal': index } as CSSProperties}>
            <h2>{item.title}</h2>
            <p>{item.body}</p>
          </article>
        ))}
      </div>

      <section className="culture-section" data-reveal>
        <p className="kicker">{page.cultureKicker}</p>
        <h2 className="about-promo-title">{page.cultureTitle}</h2>
        <p className="culture-lead">{page.cultureLead}</p>
        <div className="culture-gallery">
          {CULTURE_GALLERY.map((item) => (
            <figure key={item.src} className="culture-frame">
              <img
                src={item.src}
                alt={lang === 'en' ? item.altEn : item.altZh}
                loading="lazy"
              />
            </figure>
          ))}
        </div>
      </section>
    </section>
  );
}
