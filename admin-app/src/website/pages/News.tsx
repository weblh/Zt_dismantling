import type { CSSProperties } from 'react';
import { useSite } from '../WebsiteI18n';

export default function SiteNews() {
  const { copy } = useSite();
  const page = copy.news;

  return (
    <section className="page">
      <p className="kicker">{page.kicker}</p>
      <h1>{page.title}</h1>
      <p className="lead">{page.lead}</p>
      <div className="news-grid news-grid-page">
        {page.items.map((item, index) => (
          <article key={item.title} className="news-card" data-reveal style={{ '--reveal': index } as CSSProperties}>
            {item.image ? <img src={item.image} alt="" loading="lazy" /> : null}
            <div>
              <time>{item.date}</time>
              <h2>{item.title}</h2>
              <p>{item.summary}</p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
