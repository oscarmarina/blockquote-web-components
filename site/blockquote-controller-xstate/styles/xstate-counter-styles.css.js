import{o as e}from"../assets/lit-BkqAlnlL.js";var t=e`
  :host {
    --_border-color: rgb(180, 190, 203);
    display: block;
    box-sizing: border-box;
    max-width: 28rem;
    margin: 0 auto;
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

  [data-disabled='true'],
  [aria-disabled='true'] {
    opacity: 0.5;
    -webkit-user-select: none;
    -moz-user-select: none;
    user-select: none;
    pointer-events: none;
    cursor: default;
  }

  p {
    font-size: 1.5rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    min-width: 4.5rem;
    text-align: center;
    margin: 0 auto;
    padding: 0.75em;
    background-color: rgb(226, 232, 240);
    border: 0.0625rem solid var(--_border-color);
  }

  button {
    display: inline-block;
    min-width: 9.5rem;
    font: inherit;
    font-size: 0.9375rem;
    cursor: pointer;
    white-space: nowrap;
    border: 0.0625rem solid rgb(51, 65, 85);
    color: rgb(248, 250, 252);
    background-color: rgb(51, 65, 85);
    padding: 0.6rem 0.9rem;
  }

  button[disabled] {
    opacity: 0.5;
    cursor: default;
  }

  div {
    display: flex;
    align-items: center;
    padding: 1.25rem 1.5rem;
    background-color: rgb(246, 248, 250);
    border: 0.0625rem solid var(--_border-color);
    border-bottom: none;
  }

  div > span {
    display: flex;
    flex-direction: column;
    gap: 0.625rem;
    margin-right: 1.5rem;
  }

  div + div {
    position: relative;
    padding-block: 1rem;
    border-top: 0.0625rem dashed var(--_border-color);
    border-bottom: 0.0625rem solid var(--_border-color);
  }

  div + div button {
    color: rgb(15, 23, 42);
    background-color: rgb(255, 255, 255);
  }

  .countdown {
    position: absolute;
    top: 50%;
    right: 1.5rem;
    transform: translateY(-50%);
    margin: 0;
    padding: 0.25rem 0.6rem;
    background-color: rgb(15, 23, 42);
    color: rgb(248, 250, 252);
    font-size: 0.8125rem;
    font-variant-numeric: tabular-nums;
  }

  div + span {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    margin-top: 0.75rem;
    font-size: 0.875rem;
    color: rgb(51, 65, 85);
  }

  .limit {
    font-weight: 600;
    color: rgb(15, 23, 42);
  }

  .limit:empty {
    display: none;
  }
`;export{t as styles};