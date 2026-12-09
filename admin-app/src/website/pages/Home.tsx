import type { CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import HeroCarousel from '../components/HeroCarousel';
import { PROMO_GALLERY, SITE_MEDIA } from '../media';
import { useSite } from '../WebsiteI18n';

function delay(index: number): CSSProperties {
  return { '--reveal': index } as CSSProperties;
}

export default function SiteHome() {
  const { copy } = useSite();
  const home = copy.home;
  const preview = copy.process.steps.slice(0, 4);
  const products = copy.products.items.slice(0, 3);
  const news = copy.news.items.slice(0, 3);

  return (
    <>
      <HeroCarousel>
        <p className="kicker">{home.kicker}</p>
        <h1>{home.title}</h1>
        <p className="lead">{home.lead}</p>
        <div className="hero-actions">
          <Link className="btn btn-primary" to="/inquiry">{home.ctaInquiry}</Link>
          <Link className="btn btn-ghost" to="/process">{home.ctaProcess}</Link>
          <Link className="btn btn-ghost" to="/contact">{home.ctaContact}</Link>
        </div>
        <ol className="hero-flow">
          {preview.map((step, index) => (
            <li key={step.title}>
              <b>{String(index + 1).padStart(2, '0')}</b>
              {step.title}
            </li>
          ))}
        </ol>
      </HeroCarousel>

      <section className="band">
        {home.stats.map((item, index) => (
          <article key={item.label} data-reveal style={delay(index)}>
            <strong>{item.value}</strong>
            <span>{item.label}</span>
          </article>
        ))}
      </section>

      <section className="section intro-section">
        <div className="intro-split" data-reveal>
          <figure className="intro-media">
            <img src={SITE_MEDIA.gate} alt={home.introTitle} loading="lazy" />
          </figure>
          <div className="intro-copy">
            <p className="kicker">{home.introKicker}</p>
            <h2>{home.introTitle}</h2>
            {home.introParagraphs.map((text) => (
              <p key={text}>{text}</p>
            ))}
            <Link className="btn btn-primary" to="/about">{home.introMore}</Link>
          </div>
        </div>
      </section>

      <section className="section section-tint">
        <div className="section-head">
          <div>
            <p className="kicker">{copy.products.kicker}</p>
            <h2>{home.productTitle}</h2>
            <p>{home.productLead}</p>
          </div>
          <Link to="/products">{home.productMore}</Link>
        </div>
        <div className="card-grid">
          {products.map((item, index) => (
            <article key={item.title} className="card" data-reveal style={delay(index)}>
              <h3>{item.title}</h3>
              <p>{item.body}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <div>
            <p className="kicker">Media</p>
            <h2>{home.videoTitle}</h2>
            <p>{home.videoLead}</p>
          </div>
        </div>
        <div className="media-frame" data-reveal>
          <video
            controls
            playsInline
            preload="metadata"
            poster={SITE_MEDIA.videoPoster}
            src={SITE_MEDIA.video}
          >
            <track kind="captions" />
          </video>
        </div>
      </section>

      <section className="section section-tint">
        <div className="section-head">
          <div>
            <p className="kicker">{copy.process.kicker}</p>
            <h2>{home.flowTitle}</h2>
            <p>{home.flowLead}</p>
          </div>
          <Link to="/process">{home.flowMore}</Link>
        </div>
        <ol className="step-row">
          {copy.process.steps.map((step, index) => (
            <li key={step.title} data-reveal style={delay(index)}>
              <span>{String(index + 1).padStart(2, '0')}</span>
              {step.title}
            </li>
          ))}
        </ol>
      </section>

      <section className="section">
        <div className="section-head">
          <div>
            <p className="kicker">{copy.about.kicker}</p>
            <h2>{home.promoTitle}</h2>
            <p>{home.promoLead}</p>
          </div>
          <Link to="/about">{copy.nav.about}</Link>
        </div>
        <div className="card-grid promo-highlights">
          {copy.about.highlights.map((item, index) => (
            <article key={item.title} className="card" data-reveal style={delay(index)}>
              <h3>{item.title}</h3>
              <p>{item.body}</p>
            </article>
          ))}
        </div>
        <div className="promo-stats">
          {copy.about.promoStats.map((item, index) => (
            <article key={item.label} data-reveal style={delay(index)}>
              <strong>{item.value}</strong>
              <span>{item.label}</span>
            </article>
          ))}
        </div>
        <div className="photo-strip photo-strip-4" data-reveal>
          {PROMO_GALLERY.map((item) => (
            <img key={item.src} src={item.src} alt={item.altZh} loading="lazy" />
          ))}
        </div>
      </section>

      <section className="section section-tint">
        <div className="section-head">
          <div>
            <p className="kicker">{copy.news.kicker}</p>
            <h2>{home.newsTitle}</h2>
            <p>{home.newsLead}</p>
          </div>
          <Link to="/news">{home.newsMore}</Link>
        </div>
        <div className="news-grid">
          {news.map((item, index) => (
            <article key={item.title} className="news-card" data-reveal style={delay(index)}>
              {item.image ? <img src={item.image} alt="" loading="lazy" /> : null}
              <div>
                <time>{item.date}</time>
                <h3>{item.title}</h3>
                <p>{item.summary}</p>
              </div>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}
