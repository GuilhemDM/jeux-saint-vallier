// Krillion : la plongée quotidienne contre les collocs.
//  - « Statistiques » (tout le monde) : la plongée du jour, le duel, le
//    classement, les prises par palier, l'évolution, la fosse, le calendrier,
//    les records et l'historique.
//  - « Saisie » (admin) : on colle le texte « Partager » de chacun, le site lit
//    la plongée, les 7 réponses et le score ; import en lot d'un fil de
//    discussion ; historique modifiable ; publication en un clic.
import * as store from './store.js';
import * as K from './krillion.js';
import * as github from './github.js';
import { publierSurGitHub, configurerGitHub } from './publication.js';
import { esc, el, confirmer, toast } from './ui.js';

const filtre = { periode: 'tout', a: '', b: '' };
let minuteur = null;

/* ------------------------------------------------------------ outils */

const nb = (x, d = 0) => (x === null || x === undefined ? '—' : x.toLocaleString('fr-CA', { minimumFractionDigits: d, maximumFractionDigits: d }));
const pct = (x) => (x === null || x === undefined ? '—' : `${nb(x * 100, 0)} %`);
const metres = (pts) => `${nb(pts * K.METRES_PAR_POINT)} m`;
const km = (pts) => `${nb((pts * K.METRES_PAR_POINT) / 1000, 1)} km`;

function dateCourte(iso, annee = true) {
  if (!iso) return '—';
  const [a, m, j] = iso.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, j)).toLocaleDateString('fr-CA', {
    day: 'numeric', month: 'short', ...(annee ? { year: 'numeric' } : {}), timeZone: 'UTC',
  });
}

function dateLongue(iso) {
  const [a, m, j] = iso.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, j)).toLocaleDateString('fr-CA', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

function duree(s) {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h} h ${String(m).padStart(2, '0')}` : `${m} min ${String(s % 60).padStart(2, '0')} s`;
}

const rangee = (tiers, classe = '') =>
  `<span class="k-rangee ${classe}" aria-label="${[...tiers].map((c) => K.PALIER[c].nom).join(', ')}">${[...tiers]
    .map((c) => `<span title="${esc(K.PALIER[c].nom)} · ${K.PALIER[c].points} pts">${K.PALIER[c].emoji}</span>`)
    .join('')}</span>`;

// Joueurs ayant au moins une plongée, triés par nom ; leur couleur suit cet ordre.
function joueursKrillion() {
  const ids = new Set(store.saisiesKrillion().map((k) => k.joueurId));
  return store.joueursTries().filter((j) => ids.has(j.id));
}

function couleurs() {
  return new Map(joueursKrillion().map((j, i) => [j.id, K.couleurJoueur(i)]));
}

const pastille = (id, c) => `<i class="k-pastille" style="background:${c.get(id) || 'var(--ink-soft)'}"></i>`;
const nomColore = (id, c) => `<span class="k-nom">${pastille(id, c)}${esc(store.nomJoueur(id))}</span>`;

function lancerCompteARebours(n) {
  clearInterval(minuteur);
  const maj = () => (n.textContent = `Prochaine plongée dans ${duree(K.avantProchaine())}`);
  maj();
  minuteur = setInterval(() => (n.isConnected ? maj() : clearInterval(minuteur)), 1000);
}

/* ===================================================== Statistiques */

function heros(toutes, c, jour) {
  const du = toutes.find((d) => d.dive === jour);
  const derniere = du || toutes[toutes.length - 1];
  const joueurs = joueursKrillion();
  const carte = (id, d) => {
    const e = d && d.entrees.find((x) => x.joueurId === id);
    if (!e)
      return `<div class="k-carte vide">${nomColore(id, c)}<p>N'a pas encore plongé${d && d.dive === jour ? " aujourd'hui" : ''}.</p></div>`;
    const couronne = d.gagnant === id ? '<span class="k-couronne" title="Vainqueur">👑</span>' : d.egalite && d.exaequo.includes(id) ? '<span class="k-couronne" title="Égalité">🤝</span>' : '';
    return `<div class="k-carte ${d.gagnant === id ? 'gagne' : ''}">
      ${nomColore(id, c)}${couronne}
      <div class="k-score"><strong>${e.score}</strong><span>/ ${K.SCORE_MAX}</span></div>
      <div class="k-prof">${metres(e.score)} · zone ${esc(K.ZONES[K.zoneDe(e.score)].nom)}</div>
      ${rangee(e.tiers)}
    </div>`;
  };
  const titre = du
    ? `Plongée n° ${jour} · aujourd'hui`
    : derniere
      ? `Dernière plongée enregistrée : n° ${derniere.dive} · ${dateCourte(derniere.date)}`
      : `Plongée n° ${jour} · aujourd'hui`;
  const n = el(`<section class="krill-heros">
    <div class="krill-bulles" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div>
    <div class="krill-heros-tete">
      <div>
        <p class="krill-sur">${esc(titre)}</p>
        <h2>Les abysses du Krillion</h2>
        <p class="krill-sous">Sept questions par jour ; plus la réponse est rare, plus on plonge profond.</p>
      </div>
      <p class="krill-compte" data-compte></p>
    </div>
    ${
      joueurs.length
        ? `<div class="k-cartes">${joueurs.map((j) => carte(j.id, du || derniere)).join('')}</div>
           ${!du && derniere ? `<p class="krill-sous">Aujourd'hui (n° ${jour}) : pas encore de résultats saisis.</p>` : ''}`
        : ''
    }
    <a class="krill-jouer" href="https://krillion.io" target="_blank" rel="noopener">Plonger sur krillion.io ↗</a>
  </section>`);
  lancerCompteARebours(n.querySelector('[data-compte]'));
  return n;
}

function periodes(toutes) {
  const mois = [...new Set(toutes.map((d) => d.date.slice(0, 7)))].sort().reverse();
  return [
    ['tout', 'Depuis le début'],
    ['7', '7 derniers jours'],
    ['30', '30 derniers jours'],
    ['90', '90 derniers jours'],
    ...mois.map((m) => {
      const [a, mm] = m.split('-').map(Number);
      const lib = new Date(Date.UTC(a, mm - 1, 1)).toLocaleDateString('fr-CA', { month: 'long', year: 'numeric', timeZone: 'UTC' });
      return [`mois:${m}`, lib.charAt(0).toUpperCase() + lib.slice(1)];
    }),
  ];
}

function filtrer(toutes, jour) {
  const p = filtre.periode;
  if (p === 'tout') return toutes;
  if (p.startsWith('mois:')) return toutes.filter((d) => d.date.startsWith(p.slice(5)));
  const n = Number(p);
  return toutes.filter((d) => d.dive > jour - n);
}

function blocDuel(liste, c) {
  const a = filtre.a;
  const b = filtre.b;
  const d = K.duel(liste, a, b);
  if (!d.ensemble)
    return el(`<section class="panel k-duel"><div class="empty"><strong>Pas encore de duel sur cette période</strong>
      ${esc(store.nomJoueur(a))} et ${esc(store.nomJoueur(b))} n'ont pas plongé le même jour.</div></section>`);
  const total = d.ensemble;
  const larg = (x) => `${(x / total) * 100}%`;
  const enTete = d.serie
    ? `${esc(store.nomJoueur(d.serie.joueurId))} a gagné ${d.serie.n === 1 ? 'la dernière plongée' : `les ${d.serie.n} dernières plongées`}`
    : 'La dernière plongée s’est soldée par une égalité';
  const ecart = d.ecartMoyen;
  return el(`<section class="panel k-duel">
    <header><h3>Le duel</h3><span class="hint">${total} plongée${total > 1 ? 's' : ''} faite${total > 1 ? 's' : ''} le même jour · ${enTete}</span></header>
    <div class="body">
      <div class="k-duel-score">
        <div class="k-duel-camp">${nomColore(a, c)}<strong style="color:${c.get(a)}">${d.va}</strong></div>
        <div class="k-duel-nulles"><strong>${d.nulles}</strong><span>égalité${d.nulles > 1 ? 's' : ''}</span></div>
        <div class="k-duel-camp droite"><strong style="color:${c.get(b)}">${d.vb}</strong>${nomColore(b, c)}</div>
      </div>
      <div class="k-barre-duel" role="img" aria-label="${d.va} victoires contre ${d.vb}, ${d.nulles} égalités">
        <i style="width:${larg(d.va)};background:${c.get(a)}"></i><i style="width:${larg(d.nulles)}" class="nulles"></i><i style="width:${larg(d.vb)};background:${c.get(b)}"></i>
      </div>
      <div class="k-duel-faits">
        <div><span>Taux de victoire</span><strong>${pct(d.va / total)} · ${pct(d.vb / total)}</strong></div>
        <div><span>Écart moyen</span><strong>${ecart === null ? '—' : ecart === 0 ? '0 pt' : `${esc(store.nomJoueur(ecart > 0 ? a : b))} +${nb(Math.abs(ecart), 1)} pts`}</strong></div>
        <div><span>Questions gagnées</span><strong>${d.manches.a} · ${d.manches.b}</strong><em>${d.manches.nulles} à égalité</em></div>
        <div><span>Plus grosse victoire</span><strong>${[
          d.grosA ? `${esc(store.nomJoueur(a))} +${d.grosA.ecart}` : '',
          d.grosB ? `${esc(store.nomJoueur(b))} +${d.grosB.ecart}` : '',
        ]
          .filter(Boolean)
          .join(' · ') || '—'}</strong></div>
      </div>
    </div>
  </section>`);
}

function blocKpis(liste, stats) {
  const entrees = liste.flatMap((d) => d.entrees);
  const totalPts = entrees.reduce((s, e) => s + e.score, 0);
  const k = stats.reduce((s, x) => s + x.paliers.k, 0);
  const duels = liste.filter((d) => d.duel).length;
  return el(`<div class="kpis">
    <div class="kpi"><div class="v">${liste.length}</div><div class="k">plongées</div></div>
    <div class="kpi"><div class="v">${duels}</div><div class="k">duels</div></div>
    <div class="kpi"><div class="v">${km(totalPts)}</div><div class="k">de profondeur cumulée</div></div>
    <div class="kpi"><div class="v">${nb(entrees.length ? totalPts / entrees.length : null)}</div><div class="k">points par plongée (moyenne)</div></div>
    <div class="kpi"><div class="v">${k} 🌟</div><div class="k">One in a Krillion trouvés</div></div>
  </div>`);
}

function blocClassement(stats, c) {
  const lignes = [...stats].sort((x, y) => (y.taux ?? -1) - (x.taux ?? -1) || (y.moyenne ?? 0) - (x.moyenne ?? 0));
  return el(`<section class="panel">
    <header><h3>Classement</h3><span class="hint">Victoire = plus haut total de la journée (les égalités ne comptent ni pour l'un ni pour l'autre).</span></header>
    <div class="scroll" style="max-height:none">
      <table>
        <thead><tr>
          <th>Joueur</th><th class="num">Plongées</th><th class="num">V · N · D</th><th class="num">Taux de victoire</th>
          <th class="num">Moyenne</th><th class="num">Médiane</th><th class="num">Meilleure</th><th class="num">Profondeur moy.</th>
          <th class="num">Série de victoires</th><th class="num">Jours d'affilée</th>
        </tr></thead>
        <tbody>${lignes
          .map(
            (s) => `<tr>
            <td class="name">${nomColore(s.id, c)}</td>
            <td class="num">${s.dives}</td>
            <td class="num">${s.victoires} · ${s.egalites} · ${s.defaites}</td>
            <td class="num"><strong>${pct(s.taux)}</strong></td>
            <td class="num">${nb(s.moyenne, 1)}</td>
            <td class="num">${nb(s.mediane)}</td>
            <td class="num">${s.meilleur ? s.meilleur.score : '—'}</td>
            <td class="num">${s.moyenne === null ? '—' : metres(Math.round(s.moyenne))}</td>
            <td class="num">${s.serieVictoires} <span class="note">(record ${s.meilleureSerieVictoires})</span></td>
            <td class="num">${s.serieJours} <span class="note">(record ${s.meilleureSerieJours})</span></td>
          </tr>`
          )
          .join('')}</tbody>
      </table>
    </div>
  </section>`);
}

function blocPrises(stats, c) {
  return el(`<section class="panel">
    <header><h3>Les prises</h3><span class="hint">Nombre de réponses par palier, et part de toutes les réponses du joueur.</span></header>
    <div class="body">
      ${stats
        .map(
          (s) => `<div class="k-empile" title="${esc(store.nomJoueur(s.id))}">
          <span class="k-empile-nom">${nomColore(s.id, c)}</span>
          <span class="k-empile-barre">${K.PALIERS.map((p) =>
            s.paliers[p.code] ? `<i style="width:${(s.paliers[p.code] / s.reponses) * 100}%;background:${p.couleur}" title="${esc(p.nom)} : ${s.paliers[p.code]}"></i>` : ''
          ).join('')}</span>
        </div>`
        )
        .join('')}
      <div class="scroll" style="max-height:none;margin-top:14px">
        <table class="k-prises">
          <thead><tr><th>Palier</th><th class="num">Points</th>${stats.map((s) => `<th class="num">${nomColore(s.id, c)}</th>`).join('')}</tr></thead>
          <tbody>${K.PALIERS.map(
            (p) => `<tr>
              <td class="name"><span class="k-palier"><i style="background:${p.couleur}"></i>${p.emoji} ${esc(p.nom)}</span></td>
              <td class="num">${p.points}</td>
              ${stats
                .map((s) => {
                  const meilleur = Math.max(...stats.map((x) => x.paliers[p.code]));
                  const fort = stats.length > 1 && s.paliers[p.code] === meilleur && meilleur > 0 && p.points >= 60;
                  return `<td class="num ${fort ? 'k-fort' : ''}"><strong>${s.paliers[p.code]}</strong> <span class="note">${pct(s.reponses ? s.paliers[p.code] / s.reponses : null)}</span></td>`;
                })
                .join('')}
            </tr>`
          ).join('')}
          <tr class="k-pied"><td class="name">Plongées sans 🫧 Plankton</td><td></td>${stats.map((s) => `<td class="num">${s.sansPlankton}</td>`).join('')}</tr>
          <tr class="k-pied"><td class="name">Plongées sans ⬛ non-répondu</td><td></td>${stats.map((s) => `<td class="num">${s.sansRate}</td>`).join('')}</tr>
          </tbody>
        </table>
      </div>
    </div>
  </section>`);
}

// Courbe : un point par plongée, et la moyenne glissante sur 7 plongées.
function blocEvolution(liste, stats, c) {
  const W = 720;
  const H = 250;
  const g = { h: 34, d: 12, t: 12, b: 28 };
  const dives = liste.map((d) => d.dive);
  if (dives.length < 2) return el('<div></div>');
  const x0 = dives[0];
  const x1 = dives[dives.length - 1];
  const tous = liste.flatMap((d) => d.entrees.map((e) => e.score));
  const yMax = Math.max(400, Math.ceil(Math.max(...tous) / 100) * 100);
  const X = (n) => g.h + ((n - x0) / Math.max(1, x1 - x0)) * (W - g.h - g.d);
  const Y = (v) => g.t + (1 - v / yMax) * (H - g.t - g.b);
  const grille = [];
  for (let v = 0; v <= yMax; v += 100)
    grille.push(`<line x1="${g.h}" x2="${W - g.d}" y1="${Y(v)}" y2="${Y(v)}" class="k-grille"/><text x="${g.h - 6}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`);
  const reperes = [
    [liste[0], 'start'],
    [liste[Math.floor(liste.length / 2)], 'middle'],
    [liste[liste.length - 1], 'end'],
  ]
    .map(([d, ancre]) => `<text x="${X(d.dive)}" y="${H - 8}" text-anchor="${ancre}">${esc(dateCourte(d.date, false))}</text>`)
    .join('');
  const series = stats
    .map((s) => {
      const pts = liste
        .map((d) => ({ d, e: d.entrees.find((e) => e.joueurId === s.id) }))
        .filter((x) => x.e);
      if (!pts.length) return '';
      const moy = K.glissante(pts.map((x) => x.e.score));
      const coul = c.get(s.id);
      const points = pts.map((x) => `<circle cx="${X(x.d.dive)}" cy="${Y(x.e.score)}" r="2.6" fill="${coul}" opacity=".45"><title>${esc(store.nomJoueur(s.id))} · n° ${x.d.dive} : ${x.e.score}</title></circle>`).join('');
      const ligne = pts.map((x, i) => `${i ? 'L' : 'M'}${X(x.d.dive).toFixed(1)},${Y(moy[i]).toFixed(1)}`).join('');
      return `${points}<path d="${ligne}" fill="none" stroke="${coul}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>`;
    })
    .join('');
  return el(`<section class="panel">
    <header><h3>Évolution</h3><span class="hint">Points : chaque plongée · Ligne : moyenne des 7 dernières plongées.</span></header>
    <div class="body">
      <svg class="chart k-evolution" viewBox="0 0 ${W} ${H}" role="img" aria-label="Évolution des scores">${grille.join('')}${reperes}${series}</svg>
      <div class="legend">${stats.map((s) => `<span><i style="background:${c.get(s.id)}"></i>${esc(store.nomJoueur(s.id))} · moyenne récente ${nb(s.moyenne7)}</span>`).join('')}</div>
    </div>
  </section>`);
}

// La fosse : profondeur moyenne et record de chacun, un couloir par joueur,
// sur une colonne d'eau découpée en zones.
function blocFosse(stats, c) {
  const P = (pts) => `${(pts / K.SCORE_MAX) * 100}%`;
  const bornes = [0, ...K.ZONES.map((z) => z.max)];
  const couloirs = stats.filter((s) => s.moyenne !== null);
  return el(`<section class="panel">
    <header><h3>La fosse</h3><span class="hint">1 point = 10 m · ● profondeur moyenne · ◆ record</span></header>
    <div class="body">
      <div class="k-fosse-tetes" style="--n:${couloirs.length}">${couloirs.map((s) => `<span>${nomColore(s.id, c)}</span>`).join('')}</div>
      <div class="k-fosse" role="img" aria-label="${esc(couloirs.map((s) => `${store.nomJoueur(s.id)} : ${metres(Math.round(s.moyenne))} en moyenne`).join(', '))}">
        ${K.ZONES.map(
          (z, i) => `<div class="k-zone z${i}" style="top:${P(bornes[i])};height:calc(${P(bornes[i + 1])} - ${P(bornes[i])})">
            <span>${z.emoji} ${esc(z.nom)}<em>${nb(bornes[i] * 10)} m</em></span></div>`
        ).join('')}
        <div class="k-couloirs" style="--n:${couloirs.length}">
          ${couloirs
            .map(
              (s) => `<div class="k-couloir" style="--c:${c.get(s.id)}">
              ${s.meilleur ? `<div class="k-record" style="top:${P(s.meilleur.score)}" title="Record de ${esc(store.nomJoueur(s.id))} : ${metres(s.meilleur.score)} (n° ${s.meilleur.dive})"></div>` : ''}
              <div class="k-plongeur" style="top:${P(s.moyenne)}" title="${esc(store.nomJoueur(s.id))} : ${metres(Math.round(s.moyenne))} en moyenne"><i></i><em>${metres(Math.round(s.moyenne))}</em></div>
            </div>`
            )
            .join('')}
        </div>
      </div>
    </div>
  </section>`);
}

function blocQuestions(stats, c) {
  return el(`<section class="panel">
    <header><h3>Par question</h3><span class="hint">Points moyens selon la position de la question dans la plongée.</span></header>
    <div class="scroll" style="max-height:none">
      <table>
        <thead><tr><th>Question</th>${stats.map((s) => `<th class="num">${nomColore(s.id, c)}</th>`).join('')}</tr></thead>
        <tbody>${Array.from({ length: K.QUESTIONS }, (_, q) => {
          const vals = stats.map((s) => s.parManche[q]);
          const haut = Math.max(...vals.map((v) => v ?? -1));
          return `<tr><td class="name">Q${q + 1}</td>${stats
            .map((s) => `<td class="num ${stats.length > 1 && s.parManche[q] === haut ? 'k-fort' : ''}">${nb(s.parManche[q], 1)}</td>`)
            .join('')}</tr>`;
        }).join('')}</tbody>
      </table>
    </div>
  </section>`);
}

function blocZones(stats, c) {
  return el(`<section class="panel">
    <header><h3>Zones atteintes</h3><span class="hint">Nombre de journées par bande de score.</span></header>
    <div class="scroll" style="max-height:none">
      <table>
        <thead><tr><th>Zone</th><th class="num">Score</th>${stats.map((s) => `<th class="num">${nomColore(s.id, c)}</th>`).join('')}</tr></thead>
        <tbody>${[...K.ZONES]
          .map((z, i) => ({ z, i, min: i ? K.ZONES[i - 1].max + 1 : 0 }))
          .reverse()
          .map(({ z, i, min }) => `<tr><td class="name">${z.emoji} ${esc(z.nom)}</td><td class="num">${min}–${z.max}</td>${stats.map((s) => `<td class="num">${s.zones[i]}</td>`).join('')}</tr>`)
          .join('')}</tbody>
      </table>
    </div>
  </section>`);
}

// Calendrier façon GitHub : une case par jour, colorée selon le vainqueur.
function blocCalendrier(liste, c, jour) {
  if (!liste.length) return el('<div></div>');
  const parDive = new Map(liste.map((d) => [d.dive, d]));
  const fin = Math.max(jour, liste[liste.length - 1].dive);
  let debut = Math.max(liste[0].dive, fin - 7 * 53 + 1);
  // Aligner sur un lundi.
  const jourSemaine = (n) => (new Date(K.dateDeDive(n) + 'T00:00:00Z').getUTCDay() + 6) % 7;
  debut -= jourSemaine(debut);
  const cases = [];
  for (let n = debut; n <= fin; n++) {
    const d = parDive.get(n);
    let style = '';
    let titre = `n° ${n} · ${dateCourte(K.dateDeDive(n))}`;
    let classe = 'k-case';
    if (n < 1) classe += ' hors';
    if (d) {
      titre += ' — ' + d.entrees.map((e) => `${store.nomJoueur(e.joueurId)} ${e.score}`).join(' · ');
      if (d.gagnant) style = `background:${c.get(d.gagnant)}`;
      else if (d.egalite) classe += ' egal';
      else style = `background:${c.get(d.entrees[0].joueurId)};opacity:.4`;
    }
    if (n === jour) classe += ' auj';
    cases.push(`<span class="${classe}" style="${style}" title="${esc(titre)}"></span>`);
  }
  const joueurs = joueursKrillion();
  return el(`<section class="panel">
    <header><h3>Calendrier des plongées</h3><span class="hint">Une case par jour, couleur du vainqueur. Survolez une case pour les scores.</span></header>
    <div class="body">
      <div class="k-calendrier-wrap"><div class="k-calendrier">${cases.join('')}</div></div>
      <div class="legend">
        ${joueurs.map((j) => `<span><i style="background:${c.get(j.id)}"></i>${esc(j.nom)} gagne</span>`).join('')}
        <span><i class="k-case egal"></i>Égalité</span>
        <span><i style="background:${c.get(joueurs[0].id)};opacity:.4"></i>Un seul joueur</span>
        <span><i class="k-case"></i>Pas de plongée</span>
      </div>
    </div>
  </section>`);
}

function blocRecords(liste, stats, c) {
  const entrees = liste.flatMap((d) => d.entrees.map((e) => ({ ...e, d })));
  if (!entrees.length) return el('<div></div>');
  const meilleure = [...entrees].sort((a, b) => b.score - a.score || a.dive - b.dive)[0];
  const pire = [...entrees].sort((a, b) => a.score - b.score || a.dive - b.dive)[0];
  const ecrasante = liste
    .filter((d) => d.gagnant)
    .map((d) => ({ d, ecart: d.entrees[0].score - d.entrees[1].score }))
    .sort((a, b) => b.ecart - a.ecart)[0];
  const serree = liste
    .filter((d) => d.gagnant)
    .map((d) => ({ d, ecart: d.entrees[0].score - d.entrees[1].score }))
    .sort((a, b) => a.ecart - b.ecart)[0];
  const plusDeK = stats.filter((s) => s.plusDeK).sort((a, b) => b.plusDeK.n - a.plusDeK.n)[0];
  const serieV = [...stats].sort((a, b) => b.meilleureSerieVictoires - a.meilleureSerieVictoires)[0];
  const serieJ = [...stats].sort((a, b) => b.meilleureSerieJours - a.meilleureSerieJours)[0];
  const carte = (icone, titre, valeur, detail) => `<div class="k-record-carte"><span class="k-record-icone">${icone}</span>
    <span class="k-record-titre">${titre}</span><strong>${valeur}</strong><span class="note">${detail}</span></div>`;
  return el(`<section class="panel">
    <header><h3>Records</h3></header>
    <div class="body k-records">
      ${carte('🏆', 'Plongée la plus profonde', `${meilleure.score} pts · ${metres(meilleure.score)}`, `${nomColore(meilleure.joueurId, c)} · n° ${meilleure.dive}, ${dateCourte(meilleure.d.date)}<br>${rangee(meilleure.tiers, 'petite')}`)}
      ${carte('🪨', 'Plongée la moins profonde', `${pire.score} pts`, `${nomColore(pire.joueurId, c)} · n° ${pire.dive}, ${dateCourte(pire.d.date)}<br>${rangee(pire.tiers, 'petite')}`)}
      ${ecrasante ? carte('🦈', 'Victoire la plus écrasante', `+${ecrasante.ecart} pts`, `${nomColore(ecrasante.d.gagnant, c)} · n° ${ecrasante.d.dive}, ${dateCourte(ecrasante.d.date)}`) : ''}
      ${serree ? carte('🎯', 'Victoire la plus serrée', `+${serree.ecart} pt${serree.ecart > 1 ? 's' : ''}`, `${nomColore(serree.d.gagnant, c)} · n° ${serree.d.dive}, ${dateCourte(serree.d.date)}`) : ''}
      ${plusDeK ? carte('🌟', 'Le plus de One in a Krillion', `${plusDeK.plusDeK.n} en une plongée`, `${nomColore(plusDeK.id, c)} · n° ${plusDeK.plusDeK.dive}, ${dateCourte(plusDeK.plusDeK.date)}`) : ''}
      ${serieV && serieV.meilleureSerieVictoires ? carte('🔥', 'Plus longue série de victoires', `${serieV.meilleureSerieVictoires} d'affilée`, nomColore(serieV.id, c)) : ''}
      ${serieJ ? carte('📅', 'Plus longue série de jours joués', `${serieJ.meilleureSerieJours} jour${serieJ.meilleureSerieJours > 1 ? 's' : ''}`, nomColore(serieJ.id, c)) : ''}
    </div>
  </section>`);
}

function blocHistorique(liste, c) {
  const recents = [...liste].reverse();
  const n = el(`<section class="panel">
    <header><h3>Historique</h3><span class="hint">${liste.length} plongée${liste.length > 1 ? 's' : ''} sur la période</span></header>
    <div class="scroll" style="max-height:none">
      <table class="k-historique">
        <thead><tr><th>Plongée</th><th>Résultats</th></tr></thead>
        <tbody data-lignes></tbody>
      </table>
    </div>
    <div class="body" data-plus-zone style="padding-top:0"></div>
  </section>`);
  const corps = n.querySelector('[data-lignes]');
  let montre = 0;
  const plus = () => {
    const lot = recents.slice(montre, montre + 20);
    montre += lot.length;
    corps.insertAdjacentHTML(
      'beforeend',
      lot
        .map(
          (d) => `<tr>
        <td class="k-hist-dive"><strong>n° ${d.dive}</strong><span class="note">${esc(dateCourte(d.date))}</span></td>
        <td><div class="k-hist-entrees">${d.entrees
          .map(
            (e) => `<span class="k-hist-entree ${d.gagnant === e.joueurId ? 'gagne' : ''}">${nomColore(e.joueurId, c)}
              <strong>${e.score}</strong>${rangee(e.tiers, 'petite')}${d.gagnant === e.joueurId ? ' 👑' : ''}</span>`
          )
          .join('')}${d.egalite ? '<span class="note">Égalité 🤝</span>' : ''}</div></td>
      </tr>`
        )
        .join('')
    );
    const zone = n.querySelector('[data-plus-zone]');
    zone.innerHTML = montre < recents.length ? `<button type="button" class="btn ghost sm" data-plus>Voir 20 plongées de plus (${recents.length - montre} restantes)</button>` : '';
    zone.querySelector('[data-plus]')?.addEventListener('click', plus);
  };
  plus();
  return n;
}

function rendreStats(hote) {
  const jour = K.diveDuJour();
  const toutes = K.plongees(store.saisiesKrillion());
  const c = couleurs();
  const joueurs = joueursKrillion();
  hote.innerHTML = '';
  const racine = el('<div class="krill"></div>');
  racine.appendChild(heros(toutes, c, jour));
  hote.appendChild(racine);

  if (!toutes.length) {
    const admin = sessionStorage.getItem('jsv:role') === 'admin';
    racine.appendChild(
      el(`<div class="panel"><div class="empty"><strong>Aucune plongée enregistrée</strong>
      ${admin ? 'Ouvrez l\'onglet « Saisie » et collez le texte « Partager » de Krillion.' : 'Les résultats apparaîtront ici dès la première saisie.'}</div></div>`)
    );
    return;
  }

  const options = periodes(toutes);
  if (!options.some(([v]) => v === filtre.periode)) filtre.periode = 'tout';
  const ids = joueurs.map((j) => j.id);
  if (!ids.includes(filtre.a) || !ids.includes(filtre.b) || filtre.a === filtre.b) {
    // Par défaut, les deux joueurs qui ont le plus plongé.
    const freq = ids.map((id) => [id, store.saisiesKrillion().filter((k) => k.joueurId === id).length]).sort((x, y) => y[1] - x[1]);
    filtre.a = freq[0][0];
    filtre.b = freq[1] ? freq[1][0] : '';
  }
  const barre = el(`<div class="filters">
    <label class="field">Période<select data-f="periode">${options
      .map(([v, l]) => `<option value="${esc(v)}" ${v === filtre.periode ? 'selected' : ''}>${esc(l)}</option>`)
      .join('')}</select></label>
    ${
      joueurs.length > 2
        ? `<label class="field">Duel<select data-f="a">${joueurs.map((j) => `<option value="${esc(j.id)}" ${j.id === filtre.a ? 'selected' : ''}>${esc(j.nom)}</option>`).join('')}</select></label>
           <label class="field">contre<select data-f="b">${joueurs.map((j) => `<option value="${esc(j.id)}" ${j.id === filtre.b ? 'selected' : ''}>${esc(j.nom)}</option>`).join('')}</select></label>`
        : ''
    }
  </div>`);
  barre.addEventListener('change', (e) => {
    const f = e.target.dataset.f;
    if (!f) return;
    filtre[f] = e.target.value;
    rendreStats(hote);
  });
  racine.appendChild(barre);

  const liste = filtrer(toutes, jour);
  if (!liste.length) {
    racine.appendChild(el(`<div class="panel"><div class="empty"><strong>Aucune plongée sur cette période</strong>Choisissez une autre période.</div></div>`));
    return;
  }
  const stats = K.statsJoueurs(liste, ids, jour).filter((s) => s.dives > 0);
  if (filtre.b) racine.appendChild(blocDuel(liste, c));
  racine.appendChild(blocKpis(liste, stats));
  racine.appendChild(blocClassement(stats, c));
  const grille = el('<div class="grid side k-grille-prises"></div>');
  grille.appendChild(blocPrises(stats, c));
  grille.appendChild(blocFosse(stats, c));
  racine.appendChild(grille);
  racine.appendChild(blocEvolution(liste, stats, c));
  const deux = el('<div class="grid two"></div>');
  deux.appendChild(blocQuestions(stats, c));
  deux.appendChild(blocZones(stats, c));
  racine.appendChild(deux);
  racine.appendChild(blocCalendrier(liste, c, jour));
  racine.appendChild(blocRecords(liste, stats, c));
  racine.appendChild(blocHistorique(liste, c));
}

export const stats = { rendre: rendreStats };

/* ============================================================ Saisie */

const OPTIONS_PALIER = `<option value="">—</option>${K.PALIERS.map((p) => `<option value="${p.code}">${p.emoji} ${esc(p.nom)} (${p.points})</option>`).join('')}`;

// Participants proposés : ceux qui ont joué dans le dernier mois, sinon les deux
// premiers joueurs de la liste (Guilhem et Guillaume par défaut).
function participantsParDefaut(dive) {
  const recents = new Set(store.saisiesKrillion().filter((k) => k.dive > dive - 30).map((k) => k.joueurId));
  store.saisiesKrillion().filter((k) => k.dive === dive).forEach((k) => recents.add(k.joueurId));
  let ids = store.joueursTries().filter((j) => recents.has(j.id)).map((j) => j.id);
  if (!ids.length) {
    const parNom = ['guilhem', 'guillaume'].map((n) => store.get().joueurs.find((j) => j.nom.toLowerCase() === n)).filter(Boolean);
    ids = (parNom.length ? parNom : store.joueursTries().slice(0, 2)).map((j) => j.id);
  }
  return ids;
}

const etatSaisie = { dive: null, ids: null };

function rendreSaisie(hote) {
  const jour = K.diveDuJour();
  if (!etatSaisie.dive) etatSaisie.dive = jour;
  if (!etatSaisie.ids) etatSaisie.ids = participantsParDefaut(etatSaisie.dive);
  hote.innerHTML = '';
  const racine = el('<div class="krill"></div>');
  hote.appendChild(racine);
  racine.appendChild(
    el(`<div class="page-head">
      <div><h2>Saisie Krillion</h2>
      <p>Chaque jour : sur krillion.io, touchez « Partager », puis collez le texte ici (un par joueur). Le site lit
        le numéro de la plongée, les 7 réponses et le total.</p></div>
    </div>`)
  );
  racine.appendChild(formulaireDuJour(hote, jour));
  racine.appendChild(importEnLot(hote));
  racine.appendChild(historiqueAdmin(hote));
}

function formulaireDuJour(hote, jour) {
  const dive = etatSaisie.dive;
  const n = el(`<section class="panel k-saisie">
    <header>
      <h3>Plongée du jour</h3>
      <div class="k-nav-dive">
        <button type="button" class="icon-btn" data-nav="-1" aria-label="Plongée précédente">‹</button>
        <label class="k-dive-champ">n° <input type="number" min="1" max="${jour}" value="${dive}" data-dive aria-label="Numéro de la plongée"></label>
        <button type="button" class="icon-btn" data-nav="1" aria-label="Plongée suivante" ${dive >= jour ? 'disabled' : ''}>›</button>
        <span class="hint" data-date>${esc(dateLongue(K.dateDeDive(dive)))}${dive === jour ? " · aujourd'hui" : ''}</span>
      </div>
    </header>
    <div class="body">
      <div class="k-lignes" data-lignes></div>
      <div class="picker-row" style="margin-top:12px">
        <label class="field" style="flex:1">Ajouter un joueur à cette plongée
          <select data-ajout><option value="">Choisir…</option>${store
            .joueursTries()
            .filter((j) => !etatSaisie.ids.includes(j.id))
            .map((j) => `<option value="${esc(j.id)}">${esc(j.nom)}</option>`)
            .join('')}</select>
        </label>
      </div>
      <p class="note warn" data-err></p>
      <div class="k-actions">
        <button type="button" class="btn ${github.estConfigure() ? 'ghost' : 'brass'}" data-enregistrer>Enregistrer</button>
        ${
          github.estConfigure()
            ? '<button type="button" class="btn brass" data-publier>Enregistrer et publier</button>'
            : '<button type="button" class="btn ghost sm" data-configurer>Activer « Enregistrer et publier »</button>'
        }
        <span class="note" data-etat></span>
      </div>
    </div>
  </section>`);

  const lignes = n.querySelector('[data-lignes]');
  const err = n.querySelector('[data-err]');
  const etat = n.querySelector('[data-etat]');
  const champDive = n.querySelector('[data-dive]');

  const changerDive = (v) => {
    const d = Math.min(jour, Math.max(1, Math.round(Number(v) || jour)));
    etatSaisie.dive = d;
    rendreSaisie(hote);
  };
  n.querySelectorAll('[data-nav]').forEach((b) => b.addEventListener('click', () => changerDive(dive + Number(b.dataset.nav))));
  champDive.addEventListener('change', () => changerDive(champDive.value));

  for (const id of etatSaisie.ids) lignes.appendChild(ligneJoueur(id, dive, n, hote));

  n.querySelector('[data-ajout]').addEventListener('change', (e) => {
    if (!e.target.value) return;
    etatSaisie.ids.push(e.target.value);
    rendreSaisie(hote);
  });

  const enregistrer = () => {
    err.textContent = '';
    const lot = [];
    const divesColles = new Set();
    for (const l of lignes.querySelectorAll('[data-ligne]')) {
      const tiers = [...l.querySelectorAll('[data-q]')].map((s) => s.value).join('');
      const vides = [...l.querySelectorAll('[data-q]')].filter((s) => !s.value).length;
      if (vides === K.QUESTIONS) continue;
      if (vides) throw new Error(`${store.nomJoueur(l.dataset.ligne)} : il manque ${vides} réponse${vides > 1 ? 's' : ''} sur 7.`);
      if (l.dataset.colle) divesColles.add(Number(l.dataset.colle));
      lot.push({ joueurId: l.dataset.ligne, dive: etatSaisie.dive, tiers });
    }
    if (divesColles.size > 1)
      throw new Error(`Les partages collés ne viennent pas de la même plongée (n° ${[...divesColles].join(' et n° ')}). Vérifiez-les.`);
    if (!lot.length) throw new Error('Rien à enregistrer : collez au moins un partage ou remplissez les 7 réponses.');
    store.enregistrerKrillion(lot);
    return lot.length;
  };
  n.querySelector('[data-enregistrer]').addEventListener('click', () => {
    try {
      const k = enregistrer();
      toast(`${k} résultat${k > 1 ? 's' : ''} enregistré${k > 1 ? 's' : ''}`);
      rendreSaisie(hote);
    } catch (e) {
      err.textContent = e.message;
    }
  });
  n.querySelector('[data-publier]')?.addEventListener('click', async (e) => {
    const bouton = e.currentTarget;
    try {
      enregistrer();
    } catch (x) {
      err.textContent = x.message;
      return;
    }
    bouton.disabled = true;
    try {
      await publierSurGitHub({ etat: (t) => (etat.textContent = t) });
      rendreSaisie(hote);
    } catch (x) {
      err.textContent = `Enregistré dans ce navigateur, mais pas publié : ${x.message}`;
      bouton.disabled = false;
    }
  });
  n.querySelector('[data-configurer]')?.addEventListener('click', async () => {
    if (await configurerGitHub()) rendreSaisie(hote);
  });
  return n;
}

function ligneJoueur(id, dive, formulaire, hote) {
  const existant = store.saisieKrillion(id, dive);
  const nom = store.nomJoueur(id);
  const l = el(`<div class="k-ligne" data-ligne="${esc(id)}">
    <div class="k-ligne-tete">
      <strong>${esc(nom)}</strong>
      <span class="k-ligne-score" data-score></span>
      <span class="k-ligne-etat note" data-etat>${existant ? 'Déjà enregistré pour cette plongée' : ''}</span>
      ${existant ? `<button type="button" class="btn danger sm" data-suppr>Supprimer</button>` : ''}
      <button type="button" class="icon-btn" data-retirer aria-label="Retirer ${esc(nom)} du formulaire" title="Retirer du formulaire">✕</button>
    </div>
    <textarea rows="3" data-colle placeholder="Collez ici le partage Krillion de ${esc(nom)} (Krillion #${dive} 🦐 …)" spellcheck="false"></textarea>
    <div class="k-slots">${Array.from(
      { length: K.QUESTIONS },
      (_, q) => `<label class="k-slot"><span>Q${q + 1}</span><select data-q="${q}" aria-label="${esc(nom)}, question ${q + 1}">${OPTIONS_PALIER}</select></label>`
    ).join('')}</div>
    <p class="note warn" data-msg></p>
  </div>`);
  const selects = [...l.querySelectorAll('[data-q]')];
  const scoreEl = l.querySelector('[data-score]');
  const msg = l.querySelector('[data-msg]');
  const majScore = () => {
    const t = selects.map((s) => s.value).join('');
    const complets = selects.every((s) => s.value);
    selects.forEach((s) => s.closest('.k-slot').style.setProperty('--c', s.value ? K.PALIER[s.value].couleur : 'transparent'));
    scoreEl.innerHTML = complets ? `<strong>${K.score(t)}</strong> pts · ${metres(K.score(t))}` : '';
  };
  const remplir = (tiers) => selects.forEach((s, i) => (s.value = tiers[i] || ''));
  if (existant) remplir(existant.tiers);
  majScore();
  selects.forEach((s) => s.addEventListener('change', majScore));

  l.querySelector('[data-colle]').addEventListener('input', (e) => {
    msg.textContent = '';
    delete l.dataset.colle;
    const texte = e.target.value;
    if (!texte.trim()) return;
    const lus = K.lirePartages(texte, store.get().joueurs);
    if (!lus.length) {
      msg.textContent = 'Pas de « Krillion #… » dans ce texte : copiez le message « Partager » du jeu au complet.';
      return;
    }
    const r = lus.find((x) => !x.erreur && x.tiers.length === K.QUESTIONS) || lus[0];
    if (r.tiers.length === K.QUESTIONS) {
      remplir(r.tiers);
      majScore();
      l.dataset.colle = r.dive;
    }
    if (r.erreur || r.avertissement) msg.textContent = r.erreur || r.avertissement;
    if (r.dive && r.dive !== etatSaisie.dive && r.tiers.length === K.QUESTIONS) {
      // Le partage vient d'une autre journée : on passe à cette plongée.
      if (r.dive > K.diveDuJour()) {
        msg.textContent = `Ce partage annonce la plongée n° ${r.dive}, qui n'a pas encore eu lieu.`;
        return;
      }
      etatSaisie.dive = r.dive;
      const date = formulaire.querySelector('[data-date]');
      formulaire.querySelector('[data-dive]').value = r.dive;
      date.textContent = `${dateLongue(K.dateDeDive(r.dive))} · lu dans le partage`;
      msg.textContent = `Plongée n° ${r.dive} détectée (${dateCourte(K.dateDeDive(r.dive))}).${r.avertissement ? ' ' + r.avertissement : ''}`;
      msg.classList.toggle('warn', !!r.avertissement);
      return;
    } else if (!r.erreur && !r.avertissement) {
      msg.classList.remove('warn');
      msg.textContent = lus.length > 1 ? `${lus.length} partages trouvés : le premier complet est utilisé. Pour plusieurs jours, utilisez l'import en lot.` : '';
    }
    if (r.erreur || r.avertissement) msg.classList.add('warn');
  });
  l.querySelector('[data-retirer]').addEventListener('click', () => {
    etatSaisie.ids = etatSaisie.ids.filter((x) => x !== id);
    rendreSaisie(hote);
  });
  l.querySelector('[data-suppr]')?.addEventListener('click', async () => {
    const ok = await confirmer({ titre: 'Supprimer la saisie', message: `Le résultat de ${nom} pour la plongée n° ${dive} sera supprimé.` });
    if (ok) {
      store.supprimerKrillion(existant.id);
      toast('Saisie supprimée');
      rendreSaisie(hote);
    }
  });
  return l;
}

function importEnLot(hote) {
  const joueurs = store.joueursTries();
  const n = el(`<details class="panel k-lot">
    <summary><h3>Importer un historique</h3><span class="hint">Collez tout un fil de discussion : chaque « Krillion #… » trouvé devient une ligne.</span></summary>
    <div class="body">
      <textarea rows="7" data-texte spellcheck="false" placeholder="Collez ici des messages contenant des partages Krillion. Si le nom de l'expéditeur apparaît avant le partage (ex. « Guillaume : Krillion #146… »), il est reconnu."></textarea>
      <div class="picker-row">
        <label class="field" style="flex:1">Partages sans nom reconnu : attribuer à
          <select data-defaut><option value="">— à choisir ligne par ligne —</option>${joueurs.map((j) => `<option value="${esc(j.id)}">${esc(j.nom)}</option>`).join('')}</select>
        </label>
        <button type="button" class="btn ghost" data-lire style="align-self:flex-end">Lire les partages</button>
      </div>
      <div data-apercu></div>
    </div>
  </details>`);
  const apercu = n.querySelector('[data-apercu]');
  n.querySelector('[data-lire]').addEventListener('click', () => {
    const defaut = n.querySelector('[data-defaut]').value;
    const lus = K.lirePartages(n.querySelector('[data-texte]').value, store.get().joueurs);
    if (!lus.length) {
      apercu.innerHTML = '<p class="note warn">Aucun « Krillion #… » trouvé dans ce texte.</p>';
      return;
    }
    const jour = K.diveDuJour();
    const statut = (r, jid) => {
      if (r.erreur) return { code: 'err', texte: r.erreur };
      if (r.dive > jour) return { code: 'err', texte: "Plongée future : n'a pas encore eu lieu." };
      if (!jid) return { code: 'qui', texte: 'Choisissez le joueur.' };
      const ex = store.saisieKrillion(jid, r.dive);
      const av = r.avertissement ? ` · ${r.avertissement}` : '';
      if (!ex) return { code: 'nouveau', texte: 'Nouveau' + av, avert: !!av };
      return ex.tiers === r.tiers
        ? { code: 'pareil', texte: 'Déjà enregistré (identique)' }
        : { code: 'remplace', texte: `Remplacera ${K.score(ex.tiers)} pts` + av, avert: !!av };
    };
    apercu.innerHTML = `<div class="scroll" style="max-height:420px;margin-top:12px"><table>
      <thead><tr><th></th><th>Joueur</th><th>Plongée</th><th>Réponses</th><th class="num">Score</th><th>État</th></tr></thead>
      <tbody>${lus
        .map((r, i) => {
          const jid = r.joueurId || defaut;
          const s = statut(r, jid);
          return `<tr data-i="${i}">
            <td><input type="checkbox" data-coche ${s.code === 'nouveau' || s.code === 'remplace' ? 'checked' : ''} ${s.code === 'err' ? 'disabled' : ''} aria-label="Importer cette ligne"></td>
            <td><select data-joueur ${r.erreur ? 'disabled' : ''}><option value="">—</option>${joueurs.map((j) => `<option value="${esc(j.id)}" ${j.id === jid ? 'selected' : ''}>${esc(j.nom)}</option>`).join('')}</select></td>
            <td>${r.dive ? `n° ${r.dive}<br><span class="note">${esc(dateCourte(K.dateDeDive(r.dive)))}</span>` : '—'}</td>
            <td>${r.tiers.length === K.QUESTIONS ? rangee(r.tiers, 'petite') : esc(r.tiers ? [...r.tiers].map((c) => K.PALIER[c].emoji).join('') : '—')}</td>
            <td class="num">${r.tiers.length === K.QUESTIONS ? K.score(r.tiers) : '—'}</td>
            <td class="note ${s.code === 'err' || s.code === 'qui' || s.avert ? 'warn' : ''}" data-statut>${esc(s.texte)}</td>
          </tr>`;
        })
        .join('')}</tbody></table></div>
      <div class="k-actions"><button type="button" class="btn brass" data-importer></button><span class="note warn" data-err></span></div>`;
    const compter = () => {
      const k = apercu.querySelectorAll('[data-coche]:checked').length;
      const b = apercu.querySelector('[data-importer]');
      b.textContent = `Importer la sélection (${k})`;
      b.disabled = !k;
    };
    apercu.querySelectorAll('tr[data-i]').forEach((tr) => {
      const r = lus[Number(tr.dataset.i)];
      tr.querySelector('[data-joueur]').addEventListener('change', (e) => {
        const s = statut(r, e.target.value);
        const cell = tr.querySelector('[data-statut]');
        cell.textContent = s.texte;
        cell.classList.toggle('warn', s.code === 'err' || s.code === 'qui' || !!s.avert);
        tr.querySelector('[data-coche]').checked = s.code === 'nouveau' || s.code === 'remplace';
        compter();
      });
      tr.querySelector('[data-coche]').addEventListener('change', compter);
    });
    compter();
    apercu.querySelector('[data-importer]').addEventListener('click', () => {
      const err = apercu.querySelector('[data-err]');
      const lot = [];
      const vus = new Set();
      for (const tr of apercu.querySelectorAll('tr[data-i]')) {
        if (!tr.querySelector('[data-coche]').checked) continue;
        const r = lus[Number(tr.dataset.i)];
        const jid = tr.querySelector('[data-joueur]').value;
        if (!jid) {
          err.textContent = `Plongée n° ${r.dive} : choisissez le joueur, ou décochez la ligne.`;
          return;
        }
        const cle = `${jid}|${r.dive}`;
        if (vus.has(cle)) {
          err.textContent = `${store.nomJoueur(jid)} a deux partages pour la plongée n° ${r.dive} dans la sélection : décochez-en un.`;
          return;
        }
        vus.add(cle);
        lot.push({ joueurId: jid, dive: r.dive, tiers: r.tiers });
      }
      try {
        store.enregistrerKrillion(lot);
        toast(`${lot.length} plongée${lot.length > 1 ? 's' : ''} importée${lot.length > 1 ? 's' : ''}`);
        rendreSaisie(hote);
      } catch (e) {
        err.textContent = e.message;
      }
    });
  });
  return n;
}

function historiqueAdmin(hote) {
  const liste = [...K.plongees(store.saisiesKrillion())].reverse();
  const c = couleurs();
  const n = el(`<section class="panel">
    <header><h3>Plongées enregistrées</h3><span class="hint">${liste.length} au total · ✎ pour corriger une journée</span></header>
    ${
      liste.length
        ? `<div class="scroll"><table class="k-historique">
      <thead><tr><th>Plongée</th><th>Résultats</th><th style="width:90px"></th></tr></thead>
      <tbody>${liste
        .map(
          (d) => `<tr data-dive="${d.dive}">
          <td class="k-hist-dive"><strong>n° ${d.dive}</strong><span class="note">${esc(dateCourte(d.date))}</span></td>
          <td><div class="k-hist-entrees">${d.entrees
            .map((e) => `<span class="k-hist-entree ${d.gagnant === e.joueurId ? 'gagne' : ''}">${nomColore(e.joueurId, c)} <strong>${e.score}</strong>${rangee(e.tiers, 'petite')}</span>`)
            .join('')}</div></td>
          <td><div class="row-actions">
            <button class="icon-btn" data-edit aria-label="Corriger la plongée ${d.dive}">✎</button>
            <button class="icon-btn del" data-del aria-label="Supprimer la plongée ${d.dive}">✕</button>
          </div></td>
        </tr>`
        )
        .join('')}</tbody></table></div>`
        : '<div class="empty"><strong>Aucune plongée pour l\'instant</strong>Les journées enregistrées apparaîtront ici.</div>'
    }
  </section>`);
  n.addEventListener('click', async (e) => {
    const tr = e.target.closest('tr[data-dive]');
    if (!tr) return;
    const dive = Number(tr.dataset.dive);
    if (e.target.closest('[data-edit]')) {
      etatSaisie.dive = dive;
      etatSaisie.ids = participantsParDefaut(dive);
      rendreSaisie(hote);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    if (e.target.closest('[data-del]')) {
      const entrees = store.saisiesKrillion().filter((k) => k.dive === dive);
      const ok = await confirmer({
        titre: `Supprimer la plongée n° ${dive}`,
        message: `Les ${entrees.length} résultat${entrees.length > 1 ? 's' : ''} de cette journée (${entrees.map((k) => store.nomJoueur(k.joueurId)).join(', ')}) seront supprimés.`,
      });
      if (ok) {
        entrees.forEach((k) => store.supprimerKrillion(k.id));
        toast('Plongée supprimée');
        rendreSaisie(hote);
      }
    }
  });
  return n;
}

export const saisie = { rendre: rendreSaisie };
