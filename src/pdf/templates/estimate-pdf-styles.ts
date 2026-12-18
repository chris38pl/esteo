/**
 * Bundled estimate PDF styles for Trigger.dev workers.
 * Source of truth: estimate-pdf.css - keep in sync after CSS edits.
 */
export const estimatePdfStyles = `@page {
  size: A4;
  margin: 28px 32px 40px;
}

* {
  box-sizing: border-box;
}

body {
  margin: 0;
  font-family: "Inter", system-ui, -apple-system, sans-serif;
  font-size: 10px;
  font-weight: 400;
  color: #1f2937;
  background: #fff;
  letter-spacing: -0.01em;
  -webkit-font-smoothing: antialiased;
}

.page {
  position: relative;
  width: 100%;
  max-width: 210mm;
  min-height: 297mm;
  margin: 0 auto;
  padding: 0;
  background: #fff;
  box-sizing: border-box;
}

.watermark {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 48px;
  font-weight: 700;
  color: rgba(37, 99, 235, 0.08);
  transform: rotate(-35deg);
  pointer-events: none;
  z-index: 0;
}

.hero-header {
  display: grid;
  grid-template-columns: 1fr 240px;
  gap: 16px;
  margin-bottom: 24px;
  position: relative;
  z-index: 1;
}

.hero-left {
  min-width: 0;
}

.brand {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 16px;
}

.logo-img {
  max-height: 48px;
  max-width: 140px;
  object-fit: contain;
  flex-shrink: 0;
}

.brand-name {
  font-size: 22px;
  font-weight: 600;
  color: #0f172a;
  line-height: 1.15;
  letter-spacing: -0.02em;
}

.doc-title {
  font-size: 9px;
  letter-spacing: 0.1em;
  font-weight: 700;
  color: #334155;
  margin-bottom: 4px;
  text-transform: uppercase;
}

.ref-number {
  font-size: 10px;
  font-weight: 500;
  color: __PRIMARY__;
  line-height: 1.2;
  margin-bottom: 6px;
}

.dates {
  color: #0f172a;
  line-height: 1.55;
  font-size: 9px;
  font-weight: 400;
}

.hero-image-wrap {
  position: relative;
  height: 128px;
  overflow: hidden;
  clip-path: polygon(22% 0, 100% 0, 100% 100%, 0 100%);
  border-radius: 0 6px 6px 0;
}

.hero-image {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.info-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 0;
  margin-bottom: 22px;
}

.info-card {
  border: none;
  border-radius: 0;
  padding: 0 18px 0 0;
  min-height: 0;
  border-right: 1px solid #e9ecef;
}

.info-card:not(:first-child) {
  padding-left: 18px;
}

.info-card:last-child {
  border-right: none;
  padding-right: 0;
}

.info-card-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
  font-weight: 600;
  font-size: 8.5px;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.info-title {
  color: #0f172a;
}

.info-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  flex-shrink: 0;
  color: __PRIMARY__;
}

.info-icon svg {
  width: 14px;
  height: 14px;
}

.info-body {
  line-height: 1.45;
  font-size: 9.5px;
  font-weight: 400;
  color: #334155;
}

.info-line {
  margin-bottom: 3px;
}

.info-strong {
  font-weight: 600;
  color: #0f172a;
}

.summary-box {
  border: 1px solid #e9ecef;
  background: #f8fafc;
  border-radius: 12px;
  overflow: hidden;
  margin-bottom: 20px;
}

.summary-title {
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: __PRIMARY__;
  padding: 16px 20px 8px;
}

.summary-row {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  background: transparent;
  padding: 0 4px 16px;
}

.summary-discount {
  padding: 0 20px 14px;
  font-size: 10px;
  color: #334155;
  text-align: center;
  font-variant-numeric: tabular-nums;
}

.summary-metric {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-start;
  text-align: center;
  padding: 12px 10px 10px;
  min-height: 104px;
}

.summary-metric:not(:last-child)::after {
  content: "";
  position: absolute;
  top: 18%;
  right: 0;
  width: 1px;
  height: 64%;
  background: #e9ecef;
}

.summary-metric-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  margin-bottom: 10px;
  color: #0f172a;
}

.summary-metric-icon svg {
  width: 28px;
  height: 28px;
}

.summary-metric-label {
  font-size: 9px;
  font-weight: 500;
  color: #0f172a;
  line-height: 1.35;
  margin-bottom: 8px;
  max-width: 10rem;
}

.summary-metric-value {
  font-size: 15px;
  font-weight: 600;
  color: #0f172a;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
}

.summary-metric-value--highlight {
  color: __PRIMARY__;
  font-size: 16px;
  font-weight: 700;
}

.items-table {
  width: 100%;
  border-collapse: collapse;
  margin-bottom: 18px;
}

.items-table th {
  text-align: left;
  font-size: 8.5px;
  font-weight: 600;
  letter-spacing: 0.03em;
  color: #64748b;
  border-bottom: 1px solid #e2e8f0;
  padding: 8px 6px;
}

.items-table td {
  padding: 7px 6px;
  border-bottom: 1px solid #f1f5f9;
  vertical-align: top;
  font-size: 9.5px;
  font-weight: 400;
}

.items-table .num {
  text-align: right;
  white-space: nowrap;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.section-row td {
  background: #f8fafc;
  padding-top: 10px;
  font-size: 9px;
  font-weight: 600;
  letter-spacing: 0.025em;
  text-transform: uppercase;
  color: #0f172a;
}

.section-row-index {
  margin-right: 6px;
}

.section-row-title {
  letter-spacing: 0.025em;
}

.doc-footer {
  display: grid;
  grid-template-columns: 1.15fr 0.85fr;
  align-items: stretch;
  background: #f8fafc;
  border: 1px solid #e9ecef;
  border-radius: 12px;
  overflow: hidden;
}

.footer-notes {
  padding: 16px 18px;
  border-right: 1px solid #e9ecef;
}

.footer-notes-title {
  font-weight: 700;
  font-size: 10px;
  color: #0f172a;
  margin-bottom: 8px;
}

.footer-notes p {
  margin: 0;
  line-height: 1.55;
  font-size: 9.5px;
  font-weight: 400;
  color: #475569;
}

.footer-totals {
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding: 16px 18px;
}

.footer-totals-body {
  padding-bottom: 12px;
  margin-bottom: 12px;
  border-bottom: 1px solid #e9ecef;
}

.footer-total-row {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 12px;
  margin-bottom: 8px;
  font-size: 9.5px;
  font-weight: 500;
  color: #334155;
}

.footer-total-row:last-child {
  margin-bottom: 0;
}

.footer-total-row span:last-child {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.footer-total-row--gross {
  font-size: 10.5px;
  font-weight: 700;
  color: __PRIMARY__;
}

.footer-total-row--gross span:last-child {
  font-size: 14px;
  font-weight: 700;
  color: __PRIMARY__;
}

.page-footer {
  margin-top: 20px;
  padding-top: 4px;
  text-align: left;
}

.page-footer-thanks {
  margin-bottom: 6px;
  font-size: 11px;
  font-weight: 700;
  line-height: 1.3;
  color: #1e3a5f;
}

.page-footer-contact {
  font-size: 8.5px;
  font-weight: 400;
  line-height: 1.5;
  color: #64748b;
  text-align: left;
  letter-spacing: 0.04em;
}

.page-footer-contact-sep {
  padding: 0 14px;
  color: #94a3b8;
}

.esteo-promo {
  margin-top: 18px;
  padding: 10px 12px;
  border: 1px solid #c8daf5;
  border-radius: 14px;
  background: #fff;
  overflow: hidden;
  box-sizing: border-box;
}

.esteo-promo-inner {
  display: grid;
  width: 100%;
  /* 12 : 28 : 22 : 20 : 18 - gap subtracted so columns never expand */
  grid-template-columns:
    calc((100% - 24px) * 0.16)
    calc((100% - 24px) * 0.24)
    calc((100% - 24px) * 0.22)
    calc((100% - 24px) * 0.20)
    calc((100% - 24px) * 0.18);
  column-gap: 6px;
  align-items: stretch;
  height: 76px;
  min-height: 70px;
  max-height: 80px;
  box-sizing: border-box;
}

.esteo-promo-inner > * {
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
}

.esteo-promo-brand {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  gap: 2px;
  padding: 0 4px 0 0;
  border-right: 1px solid #eef2f7;
  align-self: center;
  margin-left: 10px;
}

.esteo-promo-powered {
  font-size: 6px;
  font-weight: 600;
  letter-spacing: 0.06em;
  color: __PRIMARY__;
  text-transform: uppercase;
  line-height: 1.2;
}

.esteo-promo-brand-row {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 3px;
  width: 100%;
  min-width: 0;
}

.esteo-promo-logo {
  width: auto;
  height: auto;
  max-width: 40px;
  max-height: 40px;
  object-fit: contain;
  border-radius: 999px;
  flex-shrink: 0;
}

.esteo-promo-name {
  font-size: 15px;
  font-weight: 600;
  color: #0f172a;
  line-height: 1.05;
  letter-spacing: -0.01em;
  min-width: 0;
  overflow-wrap: anywhere;
  margin-left: 5px
}

.esteo-promo-copy {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 1px;
  max-height: 100%;
  padding: 0 4px;
  overflow: hidden;
  margin-left: 20px
}

.esteo-promo-headline {
  margin: 0;
  font-size: 9px;
  font-weight: 700;
  line-height: 1.2;
  color: #001b44;
  overflow-wrap: anywhere;
}

.esteo-promo-headline-accent {
  color: __PRIMARY__;
}

.esteo-promo-subline {
  margin: 0;
  font-size: 6.5px;
  font-weight: 400;
  line-height: 1.2;
  color: #7a8aa3;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.esteo-promo-visual {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 2px;
  align-self: center;
  transform: translateY(-2px);
}

.esteo-promo-illustration {
  width: 100%;
  max-width: 110px;
  max-height: 70px;
  height: auto;
  object-fit: contain;
}

.esteo-promo-features {
  list-style: none;
  margin: 0;
  padding: 0 2px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 3px;
  align-self: center;
}

.esteo-promo-feature {
  display: flex;
  align-items: flex-start;
  gap: 4px;
  font-size: 6.5px;
  font-weight: 600;
  line-height: 1.28;
  color: #001b44;
  min-width: 0;
}

.esteo-promo-feature span {
  min-width: 0;
  overflow-wrap: anywhere;
}

.esteo-promo-check {
  display: flex;
  flex-shrink: 0;
  width: 10px;
  height: 10px;
  margin-top: 0.5px;
  color: __PRIMARY__;
}

.esteo-promo-check svg {
  width: 10px;
  height: 10px;
}

.esteo-promo-cta {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 5px;
  width: 100%;
  height: 100%;
  padding: 6px 8px;
  border-radius: 12px;
  background: #eef4ff;
  border: 1px solid #d4e4f8;
  text-align: center;
  box-sizing: border-box;
}

.esteo-promo-cta-text {
  margin: 0;
  width: 100%;
  font-size: 6.5px;
  font-weight: 700;
  line-height: 1.25;
  color: #001b44;
  text-align: center;
  overflow-wrap: anywhere;
}

.esteo-promo-cta-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
  width: auto;
  max-width: 100%;
  min-width: 0;
  align-self: center;
  padding: 4px 10px;
  border-radius: 999px;
  background: __PRIMARY__;
  color: #fff;
  font-size: 7px;
  font-weight: 700;
  line-height: 1;
  white-space: nowrap;
}

.esteo-promo-cta-globe {
  display: flex;
  flex-shrink: 0;
  width: 10px;
  height: 10px;
}

.esteo-promo-cta-globe svg {
  width: 10px;
  height: 10px;
}

.esteo-promo-cta-arrow {
  flex-shrink: 0;
  font-size: 8px;
  line-height: 1;
}

/* Print / PDF pagination (Puppeteer uses the same rules as Chromium print) */
.hero-header,
.info-grid,
.summary-box {
  break-inside: avoid;
  page-break-inside: avoid;
}

.items-table thead {
  display: table-header-group;
}

.items-table tr {
  break-inside: avoid;
  page-break-inside: avoid;
}

.doc-footer,
.page-footer,
.esteo-promo {
  break-inside: avoid;
  page-break-inside: avoid;
}

/* Admin HTML preview - discrete A4 sheets (Paged.js polyfill) */
@media screen {
  body.pdf-screen-preview {
    background: #f1f5f9;
  }

  body.pdf-screen-preview .page {
    width: auto;
    max-width: none;
    min-height: 0;
    margin: 0;
    padding: 0;
    background: transparent;
    box-shadow: none;
  }

  body.pdf-screen-preview .pagedjs_pages {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0;
    padding: 20px 0 32px;
    overflow: visible;
  }

  body.pdf-screen-preview .pagedjs_page {
    position: relative;
    overflow: visible !important;
    box-shadow:
      0 1px 2px rgba(15, 23, 42, 0.06),
      0 8px 28px rgba(15, 23, 42, 0.14);
    background: #fff;
  }

  body.pdf-screen-preview .pagedjs_sheet {
    overflow: visible !important;
  }

  body.pdf-screen-preview .pagedjs_pagebox {
    background: #fff;
  }

  /* Cut line between sheets - real DOM node inserted after Paged.js render */
  body.pdf-screen-preview .pdf-page-separator {
    flex: 0 0 auto;
    width: min(210mm, calc(100% - 32px));
    max-width: 100%;
    margin: 18px 0;
    border: 0;
    border-top: 2px dashed #64748b;
    opacity: 0.95;
  }
}
`;
