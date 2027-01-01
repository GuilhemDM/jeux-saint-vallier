// Page de choix affichée après l'accueil : chaque tuile mène à une section du
// site de l'appartement. Ajouter une section = ajouter une tuile ici et ses
// routes dans app.js.
import * as store from './store.js';
import { esc, el } from './ui.js';

const ICONES = {
  jeux: `<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="7" y="7" width="34" height="34" rx="7" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="17" cy="17" r="3.2" fill="currentColor"/><circle cx="31" cy="17" r="3.2" fill="currentColor"/><circle cx="24" cy="24" r="3.2" fill="currentColor"/><circle cx="17" cy="31" r="3.2" fill="currentColor"/><circle cx="31" cy="31" r="3.2" fill="currentColor"/></svg>`,
  krillion: `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M8 24c5-7 12-10 19-9 5 .7 9 3.5 12 9-3 5.5-7 8.3-12 9-7 1-14-2-19-9Z" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/><path d="M39 24l5-5v10z" fill="currentColor"/><circle cx="17" cy="22" r="2.4" fill="currentColor"/><path d="M14 9c0-2 1.5-3 3-3M31 8a2 2 0 1 1 0 .1M24 4a1.5 1.5 0 1 1 0 .1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
  cimetiere: `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M12 42V20a12 12 0 0 1 24 0v22" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/><path d="M6 42h36" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M24 17v14M18.5 22h11" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>`,
};

function pluriel(n, mot) {
  return `${n} ${mot}${n > 1 ? 's' : ''}`;
}

export function rendre(hote) {
  const db = store.get();
  const nbBrises = db.cimetiere.length;
  const tuiles = [
    {
      href: '#/stats',
      icone: ICONES.jeux,
      titre: 'Jeux de société',
      texte: 'Parties, classement Elo, podium et statistiques par jeu.',
      chiffre: pluriel(db.parties.length, 'partie'),
    },
    {
      href: '#/cimetiere',
      icone: ICONES.cimetiere,
      titre: 'Le cimetière',
      texte: "Avis de décès des objets tombés au combat, et le palmarès de ceux qui les ont brisés.",
      chiffre: nbBrises ? `${nbBrises} objet${nbBrises > 1 ? 's' : ''} brisé${nbBrises > 1 ? 's' : ''}` : 'Aucune victime',
    },
    {
      href: '#/krillion',
      icone: ICONES.krillion,
      titre: 'Krillion',
      texte: 'La plongée quotidienne : duel, taux de victoire, prises rares et records.',
      chiffre: (() => {
        const n = new Set(db.krillion.map((k) => k.dive)).size;
        return n ? pluriel(n, 'plongée') : 'Première plongée à venir';
      })(),
    },
  ];
  hote.innerHTML = '';
  hote.appendChild(
    el(`<div class="page-head">
      <div><h2>Bienvenue à l'appart</h2><p>Choisissez une section.</p></div>
    </div>`)
  );
  hote.appendChild(
    el(`<nav class="tuiles" aria-label="Sections du site">
      ${tuiles
        .map(
          (t) => `<a class="tuile" href="${t.href}">
          <span class="tuile-icone">${t.icone}</span>
          <span class="tuile-corps">
            <strong>${esc(t.titre)}</strong>
            <span>${esc(t.texte)}</span>
          </span>
          <span class="tuile-chiffre">${esc(t.chiffre)}</span>
        </a>`
        )
        .join('')}
    </nav>`)
  );
}
