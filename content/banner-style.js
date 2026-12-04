/* Generated from alert-banner.css; avoids page CSP restrictions. */
window.Cypher.BANNER_CSS = `:host {
  all: initial;
  position: fixed;
  inset: 16px 16px auto;
  z-index: 2147483647;
  display: block;
  width: auto;
  box-sizing: border-box;
  color: #e9f0ec;
  font-family: -apple-system, "Segoe UI", Roboto, Arial, sans-serif;
  animation: cypher-slide-down 220ms cubic-bezier(0.2, 0.8, 0.2, 1);
}

@keyframes cypher-slide-down {
  from {
    opacity: 0;
    transform: translateY(-10px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

:host *,
:host *::before,
:host *::after {
  box-sizing: border-box;
  font-family: -apple-system, "Segoe UI", Roboto, Arial, sans-serif;
}

.pg-bar {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 15px 18px;
  background: linear-gradient(115deg, #101a16 0%, #0a100e 72%);
  color: #e9f0ec;
  font-size: 13px;
  line-height: 1.5;
  border: 1px solid #27372f;
  border-left: 3px solid #f2a93b;
  border-radius: 12px;
  box-shadow: 0 16px 48px rgba(0, 0, 0, 0.42), 0 2px 8px rgba(0, 0, 0, 0.24);
  backdrop-filter: blur(14px);
}

.pg-bar.pg-level-medio {
  border-left-color: #f2a93b;
}

.pg-bar.pg-level-alto {
  border-left-color: #f0574a;
}

.pg-icon {
  position: relative;
  display: grid;
  flex: 0 0 34px;
  width: 34px;
  height: 34px;
  place-items: center;
  border: 1px solid rgba(242, 169, 59, 0.34);
  border-radius: 10px;
  background: rgba(242, 169, 59, 0.12);
  color: #f5bd63;
}

.pg-icon::before {
  content: "!";
  font-size: 19px;
  font-weight: 800;
  line-height: 1;
}

.pg-level-alto .pg-icon {
  border-color: rgba(240, 87, 74, 0.38);
  background: rgba(240, 87, 74, 0.13);
  color: #ff8075;
}

.pg-text {
  flex: 1 1 auto;
  min-width: 0;
  margin-right: 8px;
}

.pg-title {
  margin: 0 0 3px;
  color: #f2f6f3;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.1px;
}

.pg-subtitle {
  max-width: 80ch;
  margin: 0;
  color: #aab8b0;
  font-size: 12.5px;
}

.pg-actions {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 7px;
}

.pg-link,
.pg-dismiss {
  min-height: 34px;
  border-radius: 7px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: color 140ms ease, background 140ms ease, border-color 140ms ease;
}

.pg-link {
  padding: 7px 9px;
  border: 1px solid transparent;
  background: transparent;
  color: #aab8b0;
}

.pg-link:hover {
  border-color: #34453c;
  background: #17231d;
  color: #eff5f1;
}

.pg-dismiss {
  padding: 7px 13px;
  border: 1px solid #2ed9a6;
  background: #2ed9a6;
  color: #06110d;
  font-weight: 700;
}

.pg-dismiss:hover {
  border-color: #64e7bf;
  background: #64e7bf;
}

.pg-details {
  display: none;
  margin-top: 8px;
  padding: 14px 18px 15px 66px;
  border: 1px solid #26362e;
  border-radius: 10px;
  background: #0c1411;
  color: #c8d3cc;
  font-size: 12.5px;
  box-shadow: 0 14px 36px rgba(0, 0, 0, 0.3);
}

.pg-details.pg-open {
  display: block;
}

.pg-details ul {
  margin: 0;
  padding-left: 17px;
}

.pg-details li {
  margin-bottom: 6px;
  line-height: 1.55;
}

.pg-details li:last-child {
  margin-bottom: 0;
}

.pg-link:focus-visible,
.pg-dismiss:focus-visible {
  outline: 2px solid #8cf0d0;
  outline-offset: 3px;
}

@media (max-width: 760px) {
  :host {
    inset: 10px 10px auto;
  }

  .pg-bar {
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 10px 12px;
    padding: 13px;
  }

  .pg-icon {
    flex-basis: 30px;
    width: 30px;
    height: 30px;
  }

  .pg-text {
    flex-basis: calc(100% - 44px);
    margin: 0;
  }

  .pg-actions {
    width: 100%;
    justify-content: flex-end;
    flex-wrap: wrap;
    padding-left: 42px;
  }

  .pg-details {
    padding-left: 15px;
  }
}

@media (max-width: 440px) {
  .pg-actions {
    justify-content: flex-start;
    padding-left: 0;
  }

  .pg-link,
  .pg-dismiss {
    min-height: 32px;
    padding: 6px 8px;
  }
}

@media (prefers-reduced-motion: reduce) {
  :host {
    animation: none;
  }

  .pg-link,
  .pg-dismiss {
    transition: none;
  }
}
`;
