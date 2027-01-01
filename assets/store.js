// Données de la ligue : fichier publié dans le dépôt + copie de travail locale.
import { TIERS_RE, dateDeDive } from './krillion.js';

const LOCAL_KEY = 'jsv:db';
// Date (publieLe) de la dernière version connue pour être dans le dépôt : sert
// à détecter une publication faite entre-temps depuis un autre appareil.
const BASE_KEY = 'jsv:base';
const PUBLISHED_URL = new URL('../data/db.json', import.meta.url).href;

export const MAX_JOUEURS = 15;
export const MAX_GAGNANTS = 8;

const listeners = new Set();
const surEchec = new Set();
let db = null;
let published = null;

// Prévenu quand la copie locale n'a pas pu être enregistrée (stockage du
// navigateur plein, surtout à cause des photos) : les changements restent
// visibles pendant la session mais seraient perdus à la fermeture.
export function surEchecSauvegarde(fn) {
  surEchec.add(fn);
  return () => surEchec.delete(fn);
}

function vide() {
  return { version: 1, publieLe: '1970-01-01T00:00:00.000Z', joueurs: [], jeux: [], parties: [], cimetiere: [], krillion: [] };
}

// Une photo est soit une image compressée intégrée (data:image/…), soit un
// chemin relatif dans le dépôt (data/…). Tout le reste est ignoré.
function photoValide(p) {
  const s = typeof p === 'string' ? p : '';
  return /^data:image\/(jpeg|png|webp|gif);base64,/.test(s) || /^data\/[\w./-]+$/.test(s) ? s : '';
}

// Assainit un classement (tableau de groupes d'ex æquo) : chaque id doit être un
// joueur de la partie, n'apparaître qu'une fois au total, et les groupes vides
// sont retirés. L'ordre des groupes est conservé (1er groupe = rang 1).
function figerGroupes(groupes, joueurIds) {
  const vus = new Set();
  return (groupes || [])
    .map((grp) =>
      (grp || []).map(String).filter((id) => {
        if (!joueurIds.includes(id) || vus.has(id)) return false;
        vus.add(id);
        return true;
      })
    )
    .filter((grp) => grp.length);
}

function normalise(raw) {
  const d = Object.assign(vide(), raw || {});
  d.joueurs = (d.joueurs || []).map((j) => ({ id: String(j.id), nom: String(j.nom) }));
  d.jeux = (d.jeux || []).map((g) => ({ id: String(g.id), nom: String(g.nom) }));
  const joueurIds = new Set(d.joueurs.map((j) => j.id));
  const jeuIds = new Set(d.jeux.map((g) => g.id));
  d.parties = (d.parties || [])
    .map((p) => {
      const joueursPartie = [...new Set((p.joueurIds || []).map(String))].filter((id) => joueurIds.has(id));
      // classement = source de vérité (groupes d'ex æquo ordonnés). À défaut,
      // on le reconstruit depuis l'ancien champ gagnantIds (rétrocompatible).
      let groupes = Array.isArray(p.classement)
        ? p.classement.map((grp) => (Array.isArray(grp) ? grp.map(String) : []))
        : null;
      if (!groupes) {
        const g = (p.gagnantIds || []).map(String).filter((id) => joueursPartie.includes(id));
        groupes = g.length ? [g] : [];
      }
      const classement = figerGroupes(groupes, joueursPartie);
      return {
        id: String(p.id),
        date: String(p.date || '').slice(0, 10),
        jeuId: String(p.jeuId),
        joueurIds: joueursPartie,
        classement,
        gagnantIds: classement[0] ? [...classement[0]] : [],
      };
    })
    .filter((p) => jeuIds.has(p.jeuId) && p.joueurIds.length > 0);
  // Cimetière : un « avis de décès » par objet brisé, rattaché à une personne
  // de la même liste que les joueurs.
  d.cimetiere = (Array.isArray(d.cimetiere) ? d.cimetiere : [])
    .map((a) => ({
      id: String(a.id),
      joueurId: String(a.joueurId),
      objet: String(a.objet || '').trim(),
      date: String(a.date || '').slice(0, 10),
      photo: photoValide(a.photo),
    }))
    .filter((a) => joueurIds.has(a.joueurId) && a.objet);
  // Krillion : une saisie par joueur et par plongée quotidienne (la dernière
  // l'emporte en cas de doublon). tiers = 7 lettres, une par question.
  const krill = new Map();
  for (const k of Array.isArray(d.krillion) ? d.krillion : []) {
    const dive = Number(k.dive);
    const e = {
      id: String(k.id),
      joueurId: String(k.joueurId),
      dive,
      date: /^\d{4}-\d{2}-\d{2}$/.test(String(k.date)) ? String(k.date) : dive > 0 ? dateDeDive(dive) : '',
      tiers: String(k.tiers || ''),
    };
    if (joueurIds.has(e.joueurId) && Number.isInteger(dive) && dive > 0 && TIERS_RE.test(e.tiers)) krill.set(`${e.joueurId}|${dive}`, e);
  }
  d.krillion = [...krill.values()].sort((a, b) => a.dive - b.dive || a.joueurId.localeCompare(b.joueurId));
  return d;
}

export function uid(prefixe) {
  return prefixe + '-' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
}

export async function init() {
  try {
    const res = await fetch(PUBLISHED_URL, { cache: 'no-store' });
    published = normalise(res.ok ? await res.json() : null);
  } catch {
    published = vide();
  }
  let local = null;
  try {
    const brut = localStorage.getItem(LOCAL_KEY);
    if (brut) local = normalise(JSON.parse(brut));
  } catch {
    local = null;
  }
  const localPlusRecent = local && new Date(local.publieLe) > new Date(published.publieLe);
  db = localPlusRecent ? local : published;
  if (new Date(published.publieLe) > new Date(basePubliee())) fixerBase(published.publieLe);
  return db;
}

export function basePubliee() {
  try {
    return localStorage.getItem(BASE_KEY) || '1970-01-01T00:00:00.000Z';
  } catch {
    return '1970-01-01T00:00:00.000Z';
  }
}

function fixerBase(iso) {
  try {
    localStorage.setItem(BASE_KEY, iso);
  } catch { /* sans conséquence : la détection de conflit sera seulement plus prudente */ }
}

export function get() {
  return db;
}

export function aDesChangementsLocaux() {
  // Après une publication directe, GitHub Pages peut servir l'ancien fichier
  // pendant une minute : la version qu'on vient de publier ne compte pas comme
  // un changement en attente.
  return !!db && !!published && db.publieLe !== published.publieLe && db.publieLe !== basePubliee();
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function commit() {
  db.publieLe = new Date().toISOString();
  let echec = null;
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(db));
  } catch (e) {
    /* quota plein ou navigation privée : la session reste utilisable */
    echec = e;
  }
  listeners.forEach((fn) => fn(db));
  if (echec) surEchec.forEach((fn) => fn(echec));
}

export function revenirAuPublie() {
  db = normalise(JSON.parse(JSON.stringify(published)));
  try {
    localStorage.removeItem(LOCAL_KEY);
  } catch { /* rien à nettoyer */ }
  listeners.forEach((fn) => fn(db));
}

export function exporter() {
  return exporterPourPublication().json;
}

export function exporterPourPublication() {
  const publieLe = new Date().toISOString();
  return { publieLe, json: JSON.stringify({ ...db, publieLe }, null, 2) };
}

// Appelé après une publication directe réussie : la copie locale devient la
// version publiée.
export function marquerPublie(publieLe) {
  db.publieLe = publieLe;
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(db));
  } catch { /* la version est publiée de toute façon */ }
  published = normalise(JSON.parse(JSON.stringify(db)));
  fixerBase(publieLe);
  listeners.forEach((fn) => fn(db));
}

export function importer(texte) {
  const d = normalise(JSON.parse(texte));
  db = d;
  commit();
}

/* ------------------------------------------------------------ lectures */

export function joueur(id) {
  return db.joueurs.find((j) => j.id === id) || null;
}

export function jeu(id) {
  return db.jeux.find((g) => g.id === id) || null;
}

export function nomJoueur(id) {
  const j = joueur(id);
  return j ? j.nom : '—';
}

export function nomJeu(id) {
  const g = jeu(id);
  return g ? g.nom : '—';
}

export function joueursTries() {
  return [...db.joueurs].sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
}

export function jeuxTries() {
  return [...db.jeux].sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
}

export function partiesTriees() {
  return [...db.parties].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

export function usageJoueur(id) {
  return db.parties.filter((p) => p.joueurIds.includes(id)).length;
}

export function usageJeu(id) {
  return db.parties.filter((p) => p.jeuId === id).length;
}

/* ------------------------------------------------------------ écritures */

export function ajouterJoueur(nom) {
  const propre = nom.trim();
  if (!propre) throw new Error('Le nom ne peut pas être vide.');
  if (db.joueurs.some((j) => j.nom.toLowerCase() === propre.toLowerCase()))
    throw new Error(`${propre} est déjà dans la liste des joueurs.`);
  db.joueurs.push({ id: uid('j'), nom: propre });
  commit();
}

export function ajouterJeu(nom) {
  const propre = nom.trim();
  if (!propre) throw new Error('Le nom ne peut pas être vide.');
  if (db.jeux.some((g) => g.nom.toLowerCase() === propre.toLowerCase()))
    throw new Error(`${propre} est déjà dans la liste des jeux.`);
  db.jeux.push({ id: uid('g'), nom: propre });
  commit();
}

export function renommerJoueur(id, nom) {
  const propre = nom.trim();
  if (!propre) throw new Error('Le nom ne peut pas être vide.');
  if (db.joueurs.some((j) => j.id !== id && j.nom.toLowerCase() === propre.toLowerCase()))
    throw new Error(`${propre} est déjà dans la liste des joueurs.`);
  const j = joueur(id);
  if (j) { j.nom = propre; commit(); }
}

export function renommerJeu(id, nom) {
  const propre = nom.trim();
  if (!propre) throw new Error('Le nom ne peut pas être vide.');
  if (db.jeux.some((g) => g.id !== id && g.nom.toLowerCase() === propre.toLowerCase()))
    throw new Error(`${propre} est déjà dans la liste des jeux.`);
  const g = jeu(id);
  if (g) { g.nom = propre; commit(); }
}

export function supprimerJoueur(id) {
  const n = usageJoueur(id);
  if (n > 0)
    throw new Error(
      `${nomJoueur(id)} figure dans ${n} partie${n > 1 ? 's' : ''}. Retirez-le de ces parties avant de le supprimer.`
    );
  const k = db.krillion.filter((x) => x.joueurId === id).length;
  if (k > 0)
    throw new Error(
      `${nomJoueur(id)} a ${k} plongée${k > 1 ? 's' : ''} Krillion enregistrée${k > 1 ? 's' : ''}. Supprimez-les avant de le supprimer.`
    );
  const c = db.cimetiere.filter((a) => a.joueurId === id).length;
  if (c > 0)
    throw new Error(
      `${nomJoueur(id)} a ${c} avis de décès au cimetière. Supprimez-les ou attribuez-les à quelqu'un d'autre avant de le supprimer.`
    );
  db.joueurs = db.joueurs.filter((j) => j.id !== id);
  commit();
}

export function supprimerJeu(id) {
  const n = usageJeu(id);
  if (n > 0)
    throw new Error(
      `${nomJeu(id)} compte ${n} partie${n > 1 ? 's' : ''} enregistrée${n > 1 ? 's' : ''}. Supprimez ces parties avant de supprimer le jeu.`
    );
  db.jeux = db.jeux.filter((g) => g.id !== id);
  commit();
}

function valider(partie) {
  if (!partie.date) throw new Error('Choisissez une date.');
  if (!jeu(partie.jeuId)) throw new Error('Choisissez un jeu.');
  const joueurIds = partie.joueurIds || [];
  if (joueurIds.length < 1) throw new Error('Ajoutez au moins un joueur.');
  if (joueurIds.length > MAX_JOUEURS) throw new Error(`Maximum ${MAX_JOUEURS} joueurs par partie.`);
  const vus = new Set();
  for (const grp of partie.classement || []) {
    for (const id of grp) {
      if (!joueurIds.includes(id)) throw new Error('Un joueur classé doit faire partie de la partie.');
      if (vus.has(id)) throw new Error('Un joueur ne peut apparaître qu\'une fois dans le classement.');
      vus.add(id);
    }
  }
}

export function ajouterPartie(partie) {
  valider(partie);
  const classement = figerGroupes(partie.classement, partie.joueurIds);
  db.parties.push({
    id: uid('p'),
    date: partie.date,
    jeuId: partie.jeuId,
    joueurIds: [...partie.joueurIds],
    classement,
    gagnantIds: classement[0] ? [...classement[0]] : [],
  });
  commit();
}

export function modifierPartie(id, partie) {
  valider(partie);
  const p = db.parties.find((x) => x.id === id);
  if (!p) throw new Error('Partie introuvable.');
  const classement = figerGroupes(partie.classement, partie.joueurIds);
  Object.assign(p, {
    date: partie.date,
    jeuId: partie.jeuId,
    joueurIds: [...partie.joueurIds],
    classement,
    gagnantIds: classement[0] ? [...classement[0]] : [],
  });
  commit();
}

export function supprimerPartie(id) {
  db.parties = db.parties.filter((p) => p.id !== id);
  commit();
}

/* ------------------------------------------------------------ cimetière */

const parDateDesc = (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.objet.localeCompare(b.objet, 'fr'));

export function avisTries() {
  return [...db.cimetiere].sort(parDateDesc);
}

// Classement des « casseurs » : seules les personnes ayant au moins un objet
// brisé apparaissent. Rang standard (1-2-2-4) en cas d'égalité.
export function classementCimetiere() {
  const parPersonne = new Map();
  for (const a of db.cimetiere) {
    if (!parPersonne.has(a.joueurId)) parPersonne.set(a.joueurId, []);
    parPersonne.get(a.joueurId).push(a);
  }
  const lignes = [...parPersonne.entries()]
    .map(([joueurId, avis]) => ({ joueurId, nom: nomJoueur(joueurId), n: avis.length, avis: avis.sort(parDateDesc) }))
    .sort((a, b) => b.n - a.n || a.nom.localeCompare(b.nom, 'fr'));
  lignes.forEach((l, i) => {
    l.rang = i > 0 && l.n === lignes[i - 1].n ? lignes[i - 1].rang : i + 1;
  });
  return lignes;
}

function validerAvis(a) {
  if (!joueur(a.joueurId)) throw new Error('Choisissez la personne responsable.');
  if (!String(a.objet || '').trim()) throw new Error("Indiquez le nom de l'objet.");
  if (!a.date) throw new Error('Choisissez une date.');
  if (a.photo && !photoValide(a.photo)) throw new Error("La photo n'est pas dans un format reconnu.");
}

export function ajouterAvis(a) {
  validerAvis(a);
  db.cimetiere.push({
    id: uid('c'),
    joueurId: a.joueurId,
    objet: a.objet.trim(),
    date: a.date,
    photo: a.photo || '',
  });
  commit();
}

export function modifierAvis(id, a) {
  validerAvis(a);
  const x = db.cimetiere.find((c) => c.id === id);
  if (!x) throw new Error('Avis introuvable.');
  Object.assign(x, { joueurId: a.joueurId, objet: a.objet.trim(), date: a.date, photo: a.photo || '' });
  commit();
}

export function supprimerAvis(id) {
  db.cimetiere = db.cimetiere.filter((c) => c.id !== id);
  commit();
}

/* ------------------------------------------------------------ Krillion */

export function saisiesKrillion() {
  return db.krillion;
}

export function saisieKrillion(joueurId, dive) {
  return db.krillion.find((k) => k.joueurId === joueurId && k.dive === dive) || null;
}

// Enregistre un lot de résultats { joueurId, dive, tiers } en une seule fois :
// une saisie existante pour le même joueur et la même plongée est remplacée.
export function enregistrerKrillion(lot) {
  const propres = lot.map((x) => {
    const dive = Number(x.dive);
    if (!joueur(x.joueurId)) throw new Error('Joueur inconnu.');
    if (!Number.isInteger(dive) || dive < 1) throw new Error('Numéro de plongée invalide.');
    if (!TIERS_RE.test(x.tiers || '')) throw new Error(`${nomJoueur(x.joueurId)} : il faut les 7 réponses.`);
    return { joueurId: x.joueurId, dive, tiers: x.tiers };
  });
  for (const x of propres) {
    const ex = saisieKrillion(x.joueurId, x.dive);
    if (ex) ex.tiers = x.tiers;
    else db.krillion.push({ id: uid('k'), joueurId: x.joueurId, dive: x.dive, date: dateDeDive(x.dive), tiers: x.tiers });
  }
  db.krillion.sort((a, b) => a.dive - b.dive || a.joueurId.localeCompare(b.joueurId));
  commit();
}

export function supprimerKrillion(id) {
  db.krillion = db.krillion.filter((k) => k.id !== id);
  commit();
}
