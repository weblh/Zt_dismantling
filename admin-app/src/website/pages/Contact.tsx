import type { CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { CONTACT } from '../content';
import { MAP } from '../media';
import { useSite } from '../WebsiteI18n';

export default function SiteContact() {
  const { lang, copy } = useSite();
  const page = copy.contact;
  const region = lang === 'en' ? CONTACT.regionEn : CONTACT.regionZh;
  const address = lang === 'en' ? CONTACT.addressEn : CONTACT.addressZh;
  const show = (value: string) => value.trim() || copy.pending;

  return (
    <section className="page">
      <p className="kicker">{page.kicker}</p>
      <h1>{page.title}</h1>
      <p className="lead">{page.lead}</p>
      <div className="hero-actions" style={{ marginTop: 20 }}>
        <Link className="btn btn-primary" to="/inquiry">{page.inquiryCta}</Link>
        <a className="btn btn-ghost-dark" href={MAP.searchUrl} target="_blank" rel="noreferrer">
          {page.mapOpen}
        </a>
      </div>
      <dl className="contact-list">
        {[
          [page.region, region],
          [page.phone, CONTACT.phones.join(' / ')],
          [page.email, show(CONTACT.email)],
          [page.address, address],
        ].map(([label, value], index) => (
          <div key={label} data-reveal style={{ '--reveal': index } as CSSProperties}>
            <dt>{label}</dt>
            <dd>
              {label === page.phone ? (
                <span className="phone-stack">
                  {CONTACT.phones.map((phone) => (
                    <a key={phone} href={`tel:${phone}`}>{phone}</a>
                  ))}
                </span>
              ) : label === page.email && CONTACT.email.trim() ? (
                <a href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a>
              ) : (
                value
              )}
            </dd>
          </div>
        ))}
      </dl>

      <div className="map-block" data-reveal>
        <div className="section-head" style={{ marginBottom: 12 }}>
          <h2 style={{ fontSize: 22, margin: 0 }}>{page.map}</h2>
          <a href={MAP.searchUrl} target="_blank" rel="noreferrer">{page.mapOpen}</a>
        </div>
        <a className="map-card" href={MAP.searchUrl} target="_blank" rel="noreferrer">
          <img src="/site/gate-web.jpg" alt={MAP.nameZh} loading="lazy" />
          <div>
            <strong>{lang === 'en' ? MAP.nameEn : MAP.nameZh}</strong>
            <span>{address}</span>
            <em>{page.mapOpen}</em>
          </div>
        </a>
      </div>
    </section>
  );
}
