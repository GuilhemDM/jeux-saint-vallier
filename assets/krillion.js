// Krillion (krillion.io) : la plongée quotidienne de 7 questions. Ce module ne
// touche pas à la page : paliers, numéro de plongée ↔ date, lecture du texte
// « Partager » du jeu et moteur de statistiques.
//
// Le texte de partage ressemble à :
//   Krillion #146 🦐
//   375
//   🫧🐟🦑🏮🌟⬛🤡
// soit le numéro de la plongée, le total, puis un emoji par question.

export const PALIERS = [
  { code: 'k', nom: 'One in a Krillion', emoji: '🌟', points: 100, couleur: '#f2c14e' },
  { code: 'd', nom: 'Deep Cut', emoji: '🏮', points: 85, couleur: '#e8643c' },
  { code: 'r', nom: 'Rare', emoji: '🦑', points: 60, couleur: '#a66bd8' },
  { code: 's', nom: 'Schooler', emoji: '🐟', points: 30, couleur: '#3e8ee0' },
  { code: 't', nom: 'Too Clever', emoji: '🤡', points: 15, couleur: '#e07fb2' },
  { code: 'p', nom: 'Plankton', emoji: '🫧', points: 10, couleur: '#6cc3b8' },
  { code: 'x', nom: 'Non répondu', emoji: '⬛', points: 0, couleur: '#5d6770' },
];
export const PALIER = Object.fromEntries(PALIERS.map((p) => [p.code, p]));
const PAR_EMOJI = new Map(PALIERS.map((p) => [p.emoji, p.code]));

export const QUESTIONS = 7;
export const SCORE_MAX = 700;
export const METRES_PAR_POINT = 10;

// Bandes de score de la journée, telles que le jeu les nomme.
export const ZONES = [
  { max: 150, nom: 'Plankton', emoji: '🫧' },
  { max: 250, nom: 'Schooler', emoji: '🐟' },
  { max: 350, nom: 'Rare', emoji: '🦑' },
  { max: 449, nom: 'Deep Cut', emoji: '🏮' },
  { max: SCORE_MAX, nom: 'One in a Krillion', emoji: '🌟' },
];
export const zoneDe = (score) => ZONES.findIndex((z) => score <= z.max);

// Couleurs des joueurs (assez moyennes pour se lire en thème clair et sombre).
const COULEURS = ['#19a99b', '#f0734f', '#8e73f0', '#d9a520', '#3f97f0', '#e0588f', '#6aa84f', '#9a6b4f'];
export const couleurJoueur = (i) => COULEURS[i % COULEURS.length];

export const TIERS_RE = /^[kdrstpx]{7}$/;
export const score = (tiers) => [...tiers].reduce((s, c) => s + (PALIER[c] ? PALIER[c].points : 0), 0);
export const emojis = (tiers) => [...tiers].map((c) => PALIER[c].emoji).join('');

/* ------------------------------------------------------ numéro ↔ date */

// La plongée n° 1 a eu lieu le 16 juillet 2026 (n° 138 = 30 nov., n° 146 = 8 déc.).
// Une nouvelle plongée ouvre chaque jour à minuit, heure de l'Est.
const PREMIERE = Date.UTC(2026, 6, 16);
const JOUR = 86400000;

export function dateDeDive(n) {
  return new Date(PREMIERE + (n - 1) * JOUR).toISOString().slice(0, 10);
}

export function diveDeDate(iso) {
  const [a, m, j] = iso.split('-').map(Number);
  return Math.round((Date.UTC(a, m - 1, j) - PREMIERE) / JOUR) + 1;
}

// Date et heure courantes à New York (l'horloge du jeu), quel que soit l'appareil.
function maintenantEst(maintenant = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/New_York',
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    })
      .formatToParts(maintenant)
      .map((x) => [x.type, x.value])
  );
  return { date: `${p.year}-${p.month}-${p.day}`, secondes: Number(p.hour) * 3600 + Number(p.minute) * 60 + Number(p.second) };
}

export function diveDuJour(maintenant) {
  return diveDeDate(maintenantEst(maintenant).date);
}

// Secondes avant l'ouverture de la prochaine plongée.
export function avantProchaine(maintenant) {
  return 86400 - maintenantEst(maintenant).secondes;
}

/* ------------------------------------------------- texte de partage */

const sansAccents = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Lit un ou plusieurs partages dans un texte quelconque (un message, ou tout un
// fil de discussion copié). Pour chaque partage trouvé : numéro, 7 paliers,
// total annoncé, et, si un nom de joueur apparaît juste avant (« Guillaume : »
// dans un fil exporté), le joueur suggéré.
export function lirePartages(texte, joueurs = []) {
  const s = String(texte || '');
  const entetes = [...s.matchAll(/krillion\s*(?:#\s*(\d+)|(∞|unlimited))/gi)];
  const noms = joueurs
    .map((j) => ({ id: j.id, cle: sansAccents(j.nom) }))
    .filter((j) => j.cle.length >= 2)
    .sort((a, b) => b.cle.length - a.cle.length);
  return entetes.map((m, i) => {
    const debut = m.index + m[0].length;
    const fin = i + 1 < entetes.length ? entetes[i + 1].index : s.length;
    const bloc = s.slice(debut, fin);
    const res = { dive: m[1] ? Number(m[1]) : null, tiers: '', annonce: null, joueurId: null, erreur: '', avertissement: '' };

    // Joueur : dernier nom connu dans le texte qui précède l'en-tête.
    const avant = sansAccents(s.slice(Math.max(i ? entetes[i - 1].index + entetes[i - 1][0].length : 0, m.index - 160), m.index));
    let meilleur = -1;
    for (const j of noms) {
      const re = new RegExp(`(^|[^a-z])${j.cle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z]|$)`, 'g');
      for (const x of avant.matchAll(re)) if (x.index > meilleur) (meilleur = x.index), (res.joueurId = j.id);
    }

    if (!m[1]) {
      res.erreur = 'Partie « Unlimited » : seules les plongées quotidiennes comptent.';
      return res;
    }
    const nb = /(?:^|\D)(\d{1,3})(?:\D|$)/.exec(bloc);
    if (nb) res.annonce = Number(nb[1]);
    for (const car of bloc) {
      const c = PAR_EMOJI.get(car);
      if (c) res.tiers += c;
      if (res.tiers.length === QUESTIONS) break;
    }
    if (res.tiers.length !== QUESTIONS)
      res.erreur = res.tiers.length
        ? `Seulement ${res.tiers.length} réponse${res.tiers.length > 1 ? 's' : ''} lue${res.tiers.length > 1 ? 's' : ''} sur 7 : le partage est incomplet.`
        : 'Aucune rangée de 7 emojis trouvée après « Krillion #… ».';
    else if (res.annonce !== null && res.annonce !== score(res.tiers))
      // Les emojis font foi ; le total annoncé ne sert qu'à vérifier la copie.
      res.avertissement = `Le total annoncé (${res.annonce}) ne correspond pas aux emojis (${score(res.tiers)} pts) : vérifiez la copie.`;
    return res;
  });
}

/* ------------------------------------------------------- statistiques */

const moyenne = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
function mediane(xs) {
  if (!xs.length) return null;
  const t = [...xs].sort((a, b) => a - b);
  const m = t.length >> 1;
  return t.length % 2 ? t[m] : (t[m - 1] + t[m]) / 2;
}
function ecartType(xs) {
  const m = moyenne(xs);
  return xs.length > 1 ? Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1)) : null;
}

// Regroupe les saisies par plongée et désigne le vainqueur de chacune (plus haut
// total ; ex æquo au sommet = égalité).
export function plongees(saisies) {
  const parDive = new Map();
  for (const e of saisies) {
    if (!parDive.has(e.dive)) parDive.set(e.dive, { dive: e.dive, date: e.date, entrees: [] });
    parDive.get(e.dive).entrees.push({ ...e, score: score(e.tiers) });
  }
  return [...parDive.values()]
    .sort((a, b) => a.dive - b.dive)
    .map((d) => {
      d.entrees.sort((a, b) => b.score - a.score);
      const haut = d.entrees[0].score;
      const sommet = d.entrees.filter((e) => e.score === haut).map((e) => e.joueurId);
      d.duel = d.entrees.length >= 2;
      d.gagnant = d.duel && sommet.length === 1 ? sommet[0] : null;
      d.egalite = d.duel && sommet.length > 1;
      d.exaequo = d.egalite ? sommet : [];
      return d;
    });
}

// Statistiques individuelles sur une liste de plongées (déjà filtrée).
// jourCourant sert aux séries de jeu « en cours ».
export function statsJoueurs(liste, joueurIds, jourCourant) {
  return joueurIds.map((id) => {
    const miennes = liste.filter((d) => d.entrees.some((e) => e.joueurId === id));
    const moi = miennes.map((d) => ({ d, e: d.entrees.find((e) => e.joueurId === id) }));
    const scores = moi.map((x) => x.e.score);
    const paliers = Object.fromEntries(PALIERS.map((p) => [p.code, 0]));
    const parManche = Array.from({ length: QUESTIONS }, () => 0);
    const zones = ZONES.map(() => 0);
    for (const { e } of moi) {
      [...e.tiers].forEach((c, q) => {
        paliers[c] += 1;
        parManche[q] += PALIER[c].points;
      });
      zones[zoneDe(e.score)] += 1;
    }
    const duels = moi.filter((x) => x.d.duel);
    const victoires = duels.filter((x) => x.d.gagnant === id).length;
    const egalites = duels.filter((x) => x.d.egalite && x.d.exaequo.includes(id)).length;

    // Séries de victoires (une égalité ou une défaite casse la série).
    let cours = 0;
    let meilleureV = 0;
    for (const x of duels) {
      cours = x.d.gagnant === id ? cours + 1 : 0;
      meilleureV = Math.max(meilleureV, cours);
    }
    // Séries de jours joués d'affilée.
    let suite = 0;
    let meilleureJ = 0;
    let prec = null;
    for (const x of moi) {
      suite = prec !== null && x.d.dive === prec + 1 ? suite + 1 : 1;
      meilleureJ = Math.max(meilleureJ, suite);
      prec = x.d.dive;
    }
    const enCoursJ = prec !== null && jourCourant - prec <= 1 ? suite : 0;

    const tri = [...moi].sort((a, b) => b.e.score - a.e.score || a.d.dive - b.d.dive);
    const rec = (x) => (x ? { score: x.e.score, dive: x.d.dive, date: x.d.date, tiers: x.e.tiers } : null);
    const plusDeK = moi.reduce((best, x) => {
      const n = [...x.e.tiers].filter((c) => c === 'k').length;
      return n > (best ? best.n : 0) ? { n, dive: x.d.dive, date: x.d.date } : best;
    }, null);
    return {
      id,
      dives: moi.length,
      reponses: moi.length * QUESTIONS,
      moyenne: moyenne(scores),
      mediane: mediane(scores),
      ecartType: ecartType(scores),
      moyenne7: moyenne(scores.slice(-7)),
      meilleur: rec(tri[0]),
      pire: rec(tri[tri.length - 1]),
      total: scores.reduce((a, b) => a + b, 0),
      paliers,
      sansPlankton: moi.filter((x) => !x.e.tiers.includes('p')).length,
      sansRate: moi.filter((x) => !x.e.tiers.includes('x')).length,
      parManche: parManche.map((t) => (moi.length ? t / moi.length : null)),
      zones,
      duels: duels.length,
      victoires,
      egalites,
      defaites: duels.length - victoires - egalites,
      taux: duels.length ? victoires / duels.length : null,
      serieVictoires: cours,
      meilleureSerieVictoires: meilleureV,
      serieJours: enCoursJ,
      meilleureSerieJours: meilleureJ,
      plusDeK,
      derniere: moi.length ? moi[moi.length - 1].d.dive : null,
    };
  });
}

// Face-à-face entre deux joueurs, sur les plongées qu'ils ont faites tous les deux.
export function duel(liste, a, b) {
  const communs = liste
    .map((d) => ({ d, ea: d.entrees.find((e) => e.joueurId === a), eb: d.entrees.find((e) => e.joueurId === b) }))
    .filter((x) => x.ea && x.eb);
  const r = { a, b, ensemble: communs.length, va: 0, vb: 0, nulles: 0, ecartTotal: 0, manches: { a: 0, b: 0, nulles: 0 }, grosA: null, grosB: null, serie: null };
  let serieJ = null;
  let serieN = 0;
  for (const { d, ea, eb } of communs) {
    const e = ea.score - eb.score;
    r.ecartTotal += e;
    const gagnant = e > 0 ? a : e < 0 ? b : null;
    if (e > 0) r.va += 1;
    else if (e < 0) r.vb += 1;
    else r.nulles += 1;
    if (e > 0 && (!r.grosA || e > r.grosA.ecart)) r.grosA = { ecart: e, dive: d.dive, date: d.date };
    if (e < 0 && (!r.grosB || -e > r.grosB.ecart)) r.grosB = { ecart: -e, dive: d.dive, date: d.date };
    for (let q = 0; q < QUESTIONS; q++) {
      const pa = PALIER[ea.tiers[q]].points;
      const pb = PALIER[eb.tiers[q]].points;
      if (pa > pb) r.manches.a += 1;
      else if (pb > pa) r.manches.b += 1;
      else r.manches.nulles += 1;
    }
    if (gagnant && gagnant === serieJ) serieN += 1;
    else (serieJ = gagnant), (serieN = gagnant ? 1 : 0);
  }
  r.ecartMoyen = communs.length ? r.ecartTotal / communs.length : null;
  r.serie = serieJ ? { joueurId: serieJ, n: serieN } : null;
  r.derniers = communs.slice(-10).map(({ d, ea, eb }) => ({ dive: d.dive, a: ea.score, b: eb.score }));
  return r;
}

// Moyenne glissante sur les n dernières valeurs.
export function glissante(valeurs, n = 7) {
  return valeurs.map((_, i) => moyenne(valeurs.slice(Math.max(0, i - n + 1), i + 1)));
}
