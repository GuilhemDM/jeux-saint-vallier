// Publication directe de data/db.json dans le dépôt GitHub, depuis le site.
// Facultatif : il faut un jeton d'accès « fine-grained » limité à ce dépôt,
// avec la seule permission Contents en lecture/écriture. Le jeton reste dans
// ce navigateur (localStorage) et ne part jamais dans db.json.
// GitHub Pages redéploie le site tout seul environ une minute après.

const CLE = 'jsv:github';
const API = 'https://api.github.com';

function defauts() {
  // Sur GitHub Pages, le propriétaire et le dépôt se lisent dans l'adresse.
  const h = location.hostname.match(/^([^.]+)\.github\.io$/i);
  const dossier = location.pathname.split('/').filter(Boolean)[0];
  return {
    owner: h ? h[1] : 'GuilhemDM',
    repo: h && dossier ? dossier : 'jeux-saint-vallier',
    branch: 'main',
    chemin: 'data/db.json',
    jeton: '',
  };
}

export function config() {
  try {
    return { ...defauts(), ...JSON.parse(localStorage.getItem(CLE) || '{}') };
  } catch {
    return defauts();
  }
}

export function enregistrer(c) {
  const propre = {
    owner: String(c.owner || '').trim(),
    repo: String(c.repo || '').trim(),
    branch: String(c.branch || '').trim() || 'main',
    chemin: String(c.chemin || '').trim() || 'data/db.json',
    jeton: String(c.jeton || '').trim(),
  };
  localStorage.setItem(CLE, JSON.stringify(propre));
  return propre;
}

export function oublier() {
  try {
    localStorage.removeItem(CLE);
  } catch { /* rien à effacer */ }
}

export function estConfigure() {
  const c = config();
  return !!(c.jeton && c.owner && c.repo);
}

export class Conflit extends Error {
  constructor(distant) {
    super('Une version plus récente a été publiée depuis un autre appareil.');
    this.distant = distant;
  }
}

function url(c) {
  return `${API}/repos/${encodeURIComponent(c.owner)}/${encodeURIComponent(c.repo)}/contents/${c.chemin
    .split('/')
    .map(encodeURIComponent)
    .join('/')}`;
}

async function appel(c, chemin, options = {}, accept = 'application/vnd.github+json') {
  let res;
  try {
    res = await fetch(chemin, {
      ...options,
      cache: 'no-store',
      headers: {
        Accept: accept,
        Authorization: `Bearer ${c.jeton}`,
        'X-GitHub-Api-Version': '2022-11-28',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      },
    });
  } catch {
    throw new Error('GitHub est injoignable : vérifiez la connexion Internet.');
  }
  if (res.ok) return res;
  if (res.status === 401) throw new Error('GitHub refuse le jeton : il est invalide ou expiré. Créez-en un nouveau dans les paramètres.');
  if (res.status === 403 || res.status === 404)
    throw new Error(
      `Le jeton n'a pas accès en écriture à ${c.owner}/${c.repo} (branche ${c.branch}). Vérifiez le dépôt choisi et la permission « Contents : Read and write ».`
    );
  if (res.status === 409) throw new Conflit(null);
  throw new Error(`GitHub a répondu ${res.status}.`);
}

// Encodage base64 d'un texte UTF-8 (accents, emojis), par morceaux pour les gros fichiers.
function base64(texte) {
  const octets = new TextEncoder().encode(texte);
  let bin = '';
  for (let i = 0; i < octets.length; i += 0x8000) bin += String.fromCharCode(...octets.subarray(i, i + 0x8000));
  return btoa(bin);
}

// Vérifie que le jeton lit bien le fichier ; rend la date de la version en ligne.
export async function tester(c = config()) {
  const res = await appel(c, `${url(c)}?ref=${encodeURIComponent(c.branch)}`, {}, 'application/vnd.github.raw+json');
  const d = await res.json().catch(() => ({}));
  return d.publieLe || null;
}

// Publie json. base = publieLe de la version dont la copie locale est partie :
// si le dépôt contient plus récent, on refuse (Conflit) sauf si forcer.
export async function publier(json, { base, forcer = false, message } = {}) {
  const c = config();
  let sha;
  let distant = null;
  try {
    const meta = await (await appel(c, `${url(c)}?ref=${encodeURIComponent(c.branch)}`, {}, 'application/vnd.github.object+json')).json();
    sha = meta.sha;
    const brut = await appel(c, `${url(c)}?ref=${encodeURIComponent(c.branch)}`, {}, 'application/vnd.github.raw+json');
    distant = (await brut.json().catch(() => ({}))).publieLe || null;
  } catch (e) {
    // Fichier absent du dépôt : on le créera.
    if (!(e instanceof Error) || !/404|accès/.test(e.message)) throw e;
  }
  if (!forcer && distant && base && new Date(distant) > new Date(base)) throw new Conflit(distant);
  await appel(c, url(c), {
    method: 'PUT',
    body: JSON.stringify({
      message: message || `Mise à jour des données du site (${new Date().toLocaleString('fr-CA')})`,
      content: base64(json),
      branch: c.branch,
      ...(sha ? { sha } : {}),
    }),
  });
}
