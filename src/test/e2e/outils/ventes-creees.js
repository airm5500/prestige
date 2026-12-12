/* VENTES CREEES PAR CETTE EXECUTION (12/12).
 *
 * Plusieurs tests d'ecran tournent en meme temps sur des domaines Payara differents branches sur la meme base, avec le
 * meme compte e2e. Retenir au nettoyage « les ventes du compte e2e creees depuis le debut du test » supprime donc aussi
 * celles d'un autre test en cours (constat du 12/12 : ventes en attente disparues en cours de test sur domain10 pendant
 * le nettoyage d'un test de domain8).
 *
 * Chaque navigateur lance par ENV_E2E.lancer releve ici les identifiants de vente renvoyes par le serveur aux demandes
 * d'ecriture (tout sauf GET) de l'API : add/vno, add/assurance, add/depot, devis, clone-devis... Un identifiant deja
 * present dans la demande (adresse ou corps) n'est pas retenu : c'est une vente existante sur laquelle on agit, peut-etre
 * celle d'un autre test (rappel, liberation, modification). Les lectures (GET : listes de ventes en attente, recherche)
 * ne sont jamais retenues : elles montrent aussi les ventes des autres tests.
 *
 * Les copies (modification, annulation) se retrouvent par lg_PARENT_ID / lg_PREENGISTREMENT_ANNULE_ID a partir de ces
 * ventes : voir filtreSql().
 */
const ventes = new Set();
const enCours = new Set();

/* cles sous lesquelles l'API rend l'identifiant d'une vente (lgPREENREGISTREMENTID : add/vno, add/assurance...) */
const CLES = /"(lgPREENREGISTREMENTID|lg_PREENREGISTREMENT_ID|lgPreenregistrementId|preenregistrementId|venteId|idVente|nouvelleVenteId|copieId)"\s*:\s*"([^"\\]{6,64})"/g;

/* une creation rend une vente (et parfois sa copie) ; une reponse qui en cite davantage est une liste (recherche par
   POST, export) ou figurent aussi les ventes des autres tests : elle n'est pas retenue */
const MAX_PAR_REPONSE = 3;

function relever(texte, demande) {
  const trouves = new Set();
  let m;
  CLES.lastIndex = 0;
  while ((m = CLES.exec(texte)) !== null) {
    if (!demande.includes(m[2])) { trouves.add(m[2]); }
  }
  if (trouves.size <= MAX_PAR_REPONSE) { trouves.forEach((id) => ventes.add(id)); }
}

/* branche le releve sur un contexte de navigateur (appele par ENV_E2E.lancer pour chaque contexte) */
function suivre(contexte) {
  contexte.on('requestfinished', (req) => {
    if (req.method() === 'GET' || !/\/api\/v1\//.test(req.url())) { return; }
    const demande = req.url() + ' ' + (req.postData() || '');
    const p = (async () => {
      const r = await req.response();
      if (!r) { return; }
      const type = (r.headers()['content-type'] || '');
      if (type && !/json|text/.test(type)) { return; }
      relever(await r.text(), demande);
    })().catch(() => { /* page fermee entre-temps : rien a relever */ });
    enCours.add(p);
    p.finally(() => enCours.delete(p));
  });
  return contexte;
}

/* attend les releves en cours (appele avant la fermeture du navigateur) */
const attendre = () => Promise.all([...enCours]);

/* identifiants releves, dans l'ordre */
const liste = () => [...ventes];

/* ajout explicite (vente creee hors navigateur, ou relevee par le test lui-meme) */
const noter = (id) => { if (id) { ventes.add(String(id)); } };

/* condition SQL : la vente `alias` a ete creee par cette execution (relevee), ou est une copie de modification /
   d'annulation d'une telle vente, sur deux generations. `autres` : identifiants supplementaires notes par le test. */
function filtreSql(alias, autres) {
  const a = alias ? alias + '.' : '';
  const ids = [...new Set([...ventes, ...(autres || [])])];
  const l = ids.length ? ids.map((x) => "'" + String(x).replace(/'/g, "''") + "'").join(',') : "'-'";
  const enfants = '(SELECT x.lg_PREENREGISTREMENT_ID FROM t_preenregistrement x WHERE x.lg_PARENT_ID IN (' + l
    + ') OR x.lg_PREENGISTREMENT_ANNULE_ID IN (' + l + '))';
  return '(' + a + 'lg_PREENREGISTREMENT_ID IN (' + l + ') OR ' + a + 'lg_PREENREGISTREMENT_ID IN ' + enfants
    + ' OR ' + a + 'lg_PARENT_ID IN ' + enfants + ' OR ' + a + 'lg_PREENGISTREMENT_ANNULE_ID IN ' + enfants + ')';
}

module.exports = { suivre, attendre, liste, noter, filtreSql, relever };
