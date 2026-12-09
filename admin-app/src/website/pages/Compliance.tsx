import type { CSSProperties } from 'react';
import { SITE_MEDIA } from '../media';
import { useSite } from '../WebsiteI18n';

export default function SiteCompliance() {
  const { copy } = useSite();
  const page = copy.compliance;

  return (
    <section className="page">
      <p className="kicker">{page.kicker}</p>
      <h1>{page.title}</h1>
      <p className="lead">{page.lead}</p>

      <div className="license-block" data-reveal>
        <div className="section-head" style={{ marginBottom: 16 }}>
          <div>
            <h2 style={{ fontSize: 24, margin: 0 }}>{page.licenseTitle}</h2>
            <p style={{ margin: '8px 0 0', color: 'var(--muted)', lineHeight: 1.65 }}>{page.licenseLead}</p>
          </div>
        </div>
        <figure className="license-frame">
          <img src={SITE_MEDIA.license} alt={page.licenseAlt} loading="lazy" />
        </figure>
      </div>

      <div className="card-grid">
        {page.items.map((item, index) => (
          <article key={item.title} className="card" data-reveal style={{ '--reveal': index } as CSSProperties}>
            <h2>{item.title}</h2>
            <p>{item.body}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
