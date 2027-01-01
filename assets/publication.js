// Fenêtres de la publication directe sur GitHub (voir github.js).
import * as store from './store.js';
import * as github from './github.js';
import { esc, el, modale, confirmer, toast } from './ui.js';

const LIEN_JETON = 'https://github.com/settings/personal-access-tokens/new';

function dateLisible(iso) {
  return iso ? new Date(iso).toLocaleString('fr-CA', { dateStyle: 'long', timeStyle: 'short' }) : '—';
}

// Publie la copie locale. Rend true si c'est fait. etat(texte) affiche où on en est.
export async function publierSurGitHub({ etat = () => {} } = {}) {
  if (!github.estConfigure()) {
    const ok = await configurerGitHub();
    if (!ok) return false;
  }
  const tenter = async (forcer) => {
    const { json, publieLe } = store.exporterPourPublication();
    etat('Publication sur GitHub…');
    await github.publier(json, { base: store.basePubliee(), forcer });
    store.marquerPublie(publieLe);
  };
  try {
    await tenter(false);
  } catch (e) {
    if (!(e instanceof github.Conflit)) {
      etat('');
      throw e;
    }
    const ecraser = await confirmer({
      titre: 'Version plus récente en ligne',
      message: `Le dépôt contient une version publiée ${e.distant ? `le ${dateLisible(e.distant)}` : 'entre-temps'}, plus récente que celle d'où part ce navigateur (probablement depuis un autre appareil). Publier maintenant écraserait ces changements-là. Pour les garder : annulez, rechargez la page (Ctrl+Maj+R) une minute plus tard, puis refaites vos ajouts.`,
      libelle: 'Écraser quand même',
    });
    if (!ecraser) {
      etat('Publication annulée.');
      return false;
    }
    await tenter(true);
  }
  etat('Publié ! Le site public sera à jour dans une minute environ.');
  toast('Publié sur GitHub');
  return true;
}

// Paramètres (dépôt, branche, jeton). Rend true si un jeton valide est enregistré.
export function configurerGitHub() {
  const c = github.config();
  const corps = el(`<div class="pickers">
    <p class="note">Une fois configuré, le bouton « Publier sur GitHub » met <code>${esc(c.chemin)}</code> à jour
      directement dans le dépôt, sans téléchargement ni commit à la main. À faire une seule fois par navigateur.</p>
    <ol class="note etapes">
      <li>Ouvrez <a href="${LIEN_JETON}" target="_blank" rel="noopener">github.com → Fine-grained token</a> (connecté à votre compte).</li>
      <li>Nom : « Site Saint-Vallier » · Expiration : au choix (1 an, par exemple).</li>
      <li>Repository access : <strong>Only select repositories</strong> → <code>${esc(c.repo)}</code>.</li>
      <li>Permissions → Repository permissions → <strong>Contents : Read and write</strong> (rien d'autre).</li>
      <li>Generate token, puis collez-le ci-dessous.</li>
    </ol>
    <div class="picker-row">
      <label class="field" style="flex:1">Propriétaire<input data-f="owner" value="${esc(c.owner)}" autocomplete="off"></label>
      <label class="field" style="flex:1">Dépôt<input data-f="repo" value="${esc(c.repo)}" autocomplete="off"></label>
      <label class="field" style="flex:0 0 110px">Branche<input data-f="branch" value="${esc(c.branch)}" autocomplete="off"></label>
    </div>
    <label class="field">Jeton d'accès
      <input data-f="jeton" type="password" value="${esc(c.jeton)}" placeholder="github_pat_…" autocomplete="off" spellcheck="false">
    </label>
    <p class="note">Le jeton reste dans ce navigateur uniquement ; il ne donne accès qu'à ce dépôt. Ne configurez pas ceci sur un ordinateur partagé.</p>
    <p class="note" data-etat></p>
  </div>`);
  const etat = corps.querySelector('[data-etat]');
  const lire = () => Object.fromEntries([...corps.querySelectorAll('[data-f]')].map((i) => [i.dataset.f, i.value]));
  return new Promise((resolve) => {
    let resultat = false;
    modale({
      titre: 'Publication directe sur GitHub',
      corps,
      actions: [
        ...(github.estConfigure()
          ? [{ libelle: 'Oublier le jeton', classe: 'danger', action: (f) => { github.oublier(); toast('Jeton retiré de ce navigateur'); f(); } }]
          : []),
        { libelle: 'Annuler', classe: 'ghost', action: (f) => f() },
        {
          libelle: 'Vérifier et enregistrer',
          classe: 'brass',
          action: async (fermer) => {
            const v = lire();
            if (!v.jeton.trim()) {
              etat.textContent = 'Collez le jeton généré sur GitHub.';
              return;
            }
            etat.textContent = 'Vérification auprès de GitHub…';
            try {
              const enLigne = await github.tester({ ...github.config(), ...v, jeton: v.jeton.trim() });
              github.enregistrer(v);
              resultat = true;
              toast(`Connecté à ${v.owner}/${v.repo}`);
              fermer();
              if (enLigne === null) toast('Connecté (le fichier de données sera créé à la première publication)');
            } catch (e) {
              etat.textContent = e.message;
            }
          },
        },
      ],
      surFermeture: () => resolve(resultat),
    });
  });
}
