import{o as e}from"../assets/lit-DPUV0s0B.js";var t=e`
  :host {
    --_border-color: rgb(180, 190, 203);
    display: block;
    box-sizing: border-box;
    max-width: 32rem;
    margin: 0 auto 1rem;
    color: rgb(15, 23, 42);
  }

  :host([hidden]),
  [hidden] {
    display: none !important;
  }

  *,
  *::before,
  *::after {
    box-sizing: inherit;
  }

  .card {
    background-color: rgb(246, 248, 250);
    border: 0.0625rem solid var(--_border-color);
  }

  .card-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1rem;
    align-items: center;
    justify-content: space-between;
    padding: 0.55rem 1rem;
    background-color: rgb(226, 232, 240);
    border-bottom: 0.0625rem solid var(--_border-color);
    font-size: 0.875rem;
  }

  .tag {
    font-family: monospace;
    font-weight: 600;
  }

  .pill {
    padding: 0.2rem 0.55rem;
    background-color: rgb(15, 23, 42);
    color: rgb(248, 250, 252);
    font-size: 0.8125rem;
    font-variant-numeric: tabular-nums;
  }

  .card-body {
    padding: 1rem;
  }

  .bar {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
    align-items: center;
    justify-content: space-between;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    align-items: center;
  }

  .items {
    margin: 0 0 1rem;
    padding-left: 1.25rem;
  }

  .items li + li {
    margin-top: 0.25rem;
  }

  .muted {
    margin: 0 0 1rem;
    color: rgb(51, 65, 85);
  }

  .closed-msg {
    margin: 0;
    color: rgb(51, 65, 85);
  }

  .option-box {
    margin-top: 1rem;
    padding-top: 0.875rem;
    border-top: 0.0625rem dashed var(--_border-color);
  }

  .hint {
    margin: 0.5rem 0 0;
    font-size: 0.8125rem;
    color: rgb(51, 65, 85);
  }

  button {
    font: inherit;
    font-size: 0.9375rem;
    cursor: pointer;
    border: 0.0625rem solid rgb(51, 65, 85);
    color: rgb(248, 250, 252);
    background-color: rgb(51, 65, 85);
    padding: 0.5rem 0.85rem;
  }

  button.secondary {
    color: rgb(15, 23, 42);
    background-color: rgb(255, 255, 255);
  }

  button.secondary[aria-pressed='true'] {
    color: rgb(248, 250, 252);
    background-color: rgb(30, 64, 175);
    border-color: rgb(30, 64, 175);
  }

  button[disabled] {
    opacity: 0.5;
    cursor: default;
  }
`;export{t as styles};