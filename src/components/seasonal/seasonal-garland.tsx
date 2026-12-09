/**
 * Pisca-pisca pendurado na borda de baixo do elemento pai (que precisa ser
 * posicionado). Fica oculto pelo CSS sem `html[data-seasonal="christmas"]`.
 */
export function SeasonalGarland() {
  return <span className="codit-garland" aria-hidden="true" />;
}
