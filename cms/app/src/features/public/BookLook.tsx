import type { CSSProperties, ReactNode } from "react";
import { bookingPalette, type BookingMediaId, type BookingPage } from "@pm/shared";
import "@fontsource-variable/saira";
import "./book.css";

/** The booking page's frame: venue colors, logo, headline, court map or hero image, and the card. Settings shows it small with `preview`. */
export function BookLook({ page, venue, media, live, map, wide, preview, children }: { page?: Partial<BookingPage>; venue: string; media: Partial<Record<BookingMediaId, string>>; live: string; map: ReactNode; wide?: boolean; preview?: boolean; children: ReactNode }) {
  const c = bookingPalette(page), H = preview ? "p" : "h1";
  const vars = { "--bk-deep": c.deep, "--bk-mid": c.mid, "--bk-light": c.light, "--bk-free": c.free, "--bk-cta": c.cta, "--bk-on-cta": c.onCta, "--bk-brand": c.brand, "--bk-soft": c.soft, "--bk-taken": c.taken } as CSSProperties;
  return (
    <div className={`bk ${preview ? "preview" : ""}`} style={vars}>
      <div className="bk-bg" style={media.bg ? { backgroundImage: `linear-gradient(115deg, color-mix(in srgb, ${c.deep} 94%, transparent), color-mix(in srgb, ${c.mid} 82%, transparent)), url("${media.bg}")` } : undefined} />
      <div className="bk-page">
        <header className="bk-top">
          <div className="bk-logo">{media.logo ? <img src={media.logo} alt={venue} /> : venue}</div>
          {page?.phone ? <a className="bk-call num" href={`tel:${page.phone.replace(/[^0-9+]/g, "")}`}>{page.phone}</a> : null}
        </header>
        <div className={`bk-split ${wide ? "wide" : ""}`}>
          <section className="bk-hero">
            <H className="bk-head">{page?.headline || `Pick your court at ${venue}`}</H>
            <p role={preview ? undefined : "status"}>{live}</p>
            <div className="bk-art">{media.hero ? <img src={media.hero} alt="" /> : map}</div>
          </section>
          <section className="bk-card">{children}</section>
        </div>
      </div>
    </div>
  );
}
