/* ESSAI DE PIC : UN TERMINAL PRESTIGE VENTE APP SUR WIFI (processus enfant de pic-officine.js).
 *
 * Le terminal parle au serveur par les routes de l'application (memes routes que l'ecran) avec son propre compte et son
 * cookie de session : POST v1/user/auth, GET v1/vente/search (CIP), POST v1/vente/add/vno avec l'en-tete anti-doublon
 * X-Client-Ref, POST add/item pour les lignes suivantes, POST net/vno, POST cloturer/vno, puis le ticket dessine par le
 * serveur (GET ticket/vno/{id}/image?largeur=58&dpi=203) que l'application imprime sur son imprimante Bluetooth ; une
 * vente sur ANNULER_SUR est annulee (POST {id}/annuler, X-Client-Ref).
 *
 * Profil wifi :
 *  - latence de chaque echange : LATENCE_MIN + tirage etale (queue longue), la moitie a l'aller, la moitie au retour ;
 *  - coupures breves : toutes les COUPURE_TOUTES s en moyenne (tirage exponentiel), une coupure de COUPURE_MIN a
 *    COUPURE_MAX s ; une requete partie pendant une coupure n'arrive pas (echec avant envoi), ou bien, pour les
 *    requetes rejouables (creation, cloture, annulation), arrive au serveur mais sa reponse est perdue ;
 *  - l'application rejoue la requete apres la coupure : meme X-Client-Ref pour la creation et l'annulation, nouvelle
 *    cloture pour une cloture dont la reponse est perdue (la base ne doit garder qu'une cloture).
 * Chaque requete est chronometree par type ; chaque rejeu et chaque reponse perdue sont notes pour le bilan
 * (aucune vente en double, aucun mouvement en double).
 */
const C = require('./commun-pic');
const R = require('./rythme');

let cfg = null, cookie = '', userId = '', alea = null;
let coupureJusqua = 0, prochaineCoupure = 0;
const parType = {};
const evenements = []; // rejeux, reponses perdues
let file = Promise.resolve();
let faites = 0;

const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const latence = () => cfg.latenceMin + Math.round(-Math.log(1 - alea()) * cfg.latenceMoy);
function planifierCoupure(apres) {
  const debut = apres + Math.round(-Math.log(1 - alea()) * cfg.coupureToutes * 1000);
  prochaineCoupure = debut;
  coupureJusqua = debut + Math.round((cfg.coupureMin + alea() * (cfg.coupureMax - cfg.coupureMin)) * 1000);
}
const enCoupure = (t) => { if (t > coupureJusqua) { planifierCoupure(t); } return t >= prochaineCoupure && t < coupureJusqua; };

class Coupure extends Error {}

/* un echange : latence, coupure eventuelle ; rejouable = la requete peut arriver au serveur et sa reponse se perdre */
async function echange(methode, url, corps, entetes, rejouable) {
  const k = C.typeRequete(methode, '/prestige/api/' + url);
  const t0 = Date.now();
  await pause(latence() / 2);
  if (enCoupure(Date.now())) {
    if (rejouable && alea() < 0.5) {
      /* la requete part, le serveur la traite, la reponse ne revient pas */
      await fetch(C.URL_BASE + '/api/' + url, { method: methode, headers: Object.assign({ 'Content-Type': 'application/json', Cookie: cookie, 'X-Prestige-Utilisateur': userId }, entetes || {}),
        body: corps === undefined ? undefined : JSON.stringify(corps) }).then((r) => r.text()).catch(() => {});
      evenements.push({ t: Date.now(), poste: cfg.poste, quoi: 'reponse perdue', requete: k });
    } else {
      evenements.push({ t: Date.now(), poste: cfg.poste, quoi: 'echec avant envoi', requete: k });
    }
    throw new Coupure(k);
  }
  const r = await fetch(C.URL_BASE + '/api/' + url, { method: methode, headers: Object.assign({ 'Content-Type': 'application/json', Cookie: cookie, 'X-Prestige-Utilisateur': userId }, entetes || {}),
    body: corps === undefined ? undefined : JSON.stringify(corps) });
  const texte = await r.text();
  await pause(latence() / 2);
  (parType[k] = parType[k] || []).push([Date.now() - t0, null, t0]);
  let j; try { j = JSON.parse(texte); } catch (e) { j = { brut: texte.slice(0, 200) }; }
  if (Array.isArray(j)) { j = { liste: j }; }
  j.http = r.status;
  if (r.status >= 500) { C.envoyer('erreur', { poste: cfg.poste, type: 'HTTP ' + r.status, detail: k }); }
  return j;
}
/* l'application rejoue apres la coupure (au plus 6 fois) */
async function avecRejeu(f, quoi) {
  for (let essai = 1; ; essai++) {
    try { return await f(essai); } catch (e) {
      if (!(e instanceof Coupure) || essai >= 6) { throw e; }
      evenements.push({ t: Date.now(), poste: cfg.poste, quoi: 'rejeu', requete: quoi, essai });
      await pause(Math.max(500, coupureJusqua - Date.now() + 300));
    }
  }
}

async function connexion() {
  const r = await fetch(C.URL_BASE + '/api/v1/user/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ login: cfg.login, password: 'e2etest' }) });
  cookie = (r.headers.get('set-cookie') || '').split(';')[0];
  const j = await r.json().catch(() => ({}));
  userId = (j.data && (j.data.str_USER_ID || j.data.lgUSERID)) || j.str_USER_ID || '';
  if (!cookie || r.status !== 200) { throw new Error('connexion du terminal ' + cfg.login + ' : HTTP ' + r.status); }
}

async function vendre(client) {
  const res = { poste: cfg.poste, numero: client.numero, type: 'mobile', debut: Date.now(), arrivee: client.arrivee, lignes: [] };
  const ref = 'PIC-T' + cfg.poste + '-' + client.numero + '-' + cfg.graine;
  let venteId = null;
  const vus = new Set();
  for (const l of client.lignes) {
    let k = l.rang % cfg.produits.length;
    while (vus.has(k)) { k = (k + 1) % cfg.produits.length; }
    vus.add(k);
    const pr = cfg.produits[k];
    const t = Date.now();
    const s = await avecRejeu(() => echange('GET', 'v1/vente/search?query=' + pr.cip + '&start=0&limit=10'), 'recherche');
    const trouve = (s.data || []).find((x) => String(x.intCIP || x.int_CIP) === pr.cip) || (s.data || [])[0];
    if (!trouve) { throw new Error('produit ' + pr.cip + ' introuvable par la recherche du terminal'); }
    const corps = { typeVenteId: '1', natureVenteId: '1', produitId: pr.id, itemPu: pr.pu, qte: l.qte, qteServie: l.qte, devis: false, prevente: false,
      remiseId: '', userVendeurId: cfg.userId, venteId };
    const r = venteId
      ? await avecRejeu(() => echange('POST', 'v1/vente/add/item', corps), 'ajout')
      : await avecRejeu(() => echange('POST', 'v1/vente/add/vno', corps, { 'X-Client-Ref': ref }, true), 'creation');
    if (!r.success && !(r.data && r.data.lgPREENREGISTREMENTID)) { throw new Error('ajout : ' + JSON.stringify(r).slice(0, 200)); }
    venteId = venteId || r.data.lgPREENREGISTREMENTID;
    res.lignes.push({ cip: pr.cip, qte: l.qte, ms: Date.now() - t });
    if (res.lignes.length === 1) { C.envoyer('vente-ouverte', { poste: cfg.poste, numero: client.numero, venteId }); }
  }
  res.venteId = venteId;
  const n = (await avecRejeu(() => echange('POST', 'v1/vente/net/vno', { venteId, remiseId: '', checkUg: false }), 'net')).data || {};
  const net = n.montantNet;
  const tendu = client.numero % 2 ? Math.ceil((net + 1) / 500) * 500 : net;
  const corpsCloture = { venteId, typeVenteId: '1', natureVenteId: '1', devis: false, remiseId: '', userVendeurId: cfg.userId, montantRecu: tendu,
    montantRemis: tendu - net, montantPaye: net, totalRecap: net, partTP: 0, typeRegleId: '1', clientId: '', nom: '', commentaire: '', banque: '', lieux: '',
    marge: n.marge || 0, data: n, reglements: [{ typeReglement: '1', montant: tendu, montantAttentu: net }] };
  const tValidation = Date.now();
  const clot = await avecRejeu(() => echange('POST', 'v1/vente/cloturer/vno', corpsCloture, {}, true), 'cloture');
  res.cloture = Date.now() - tValidation;
  res.succes = clot.success === true;
  res.reponseCloture = clot.success ? undefined : String(clot.msg || '').slice(0, 160);
  res.net = net; res.tendu = tendu;
  /* le ticket que l'application imprime : image dessinee par le serveur */
  const tt = Date.now();
  const img = await avecRejeu(() => echange('GET', 'v1/vente/ticket/vno/' + venteId + '/image?largeur=58&dpi=203'), 'ticket');
  res.ticket = { ms: Date.now() - tt, nTickets: (img.tickets || []).length, succes: img.success === true };
  if (client.annuler) {
    const a = await avecRejeu(() => echange('POST', 'v1/vente/' + venteId + '/annuler', {}, { 'X-Client-Ref': ref + '-A' }, true), 'annulation');
    res.annulation = a.success === true ? 'ok' : String(a.msg || JSON.stringify(a)).slice(0, 160);
  }
  res.fin = Date.now();
  return res;
}

async function servir(client) {
  let res;
  try { res = await vendre(client); } catch (e) { res = { poste: cfg.poste, numero: client.numero, type: 'mobile', echec: String(e.message).slice(0, 300) }; }
  faites++;
  C.envoyer('vente', res);
  if (faites % cfg.pas === 0) { vider(); }
  C.envoyer('libre', { poste: cfg.poste });
}
function vider() {
  const o = {}; Object.keys(parType).forEach((k) => { o[k] = parType[k].splice(0); });
  C.envoyer('requetes', { poste: cfg.poste, requetes: o, erreurs: [], evenements: evenements.splice(0) });
}

process.on('message', (m) => {
  if (m.cmd === 'init') {
    cfg = m.cfg; alea = R.hasard(cfg.graine * 31 + cfg.poste);
    planifierCoupure(Date.now());
    connexion().then(() => C.envoyer('pret', { poste: cfg.poste })).catch((e) => { C.envoyer('panne', { poste: cfg.poste, detail: String(e.message) }); process.exit(2); });
  }
  if (m.cmd === 'client') { file = file.then(() => servir(m.client)); }
  if (m.cmd === 'fin') { file = file.then(() => { vider(); C.envoyer('fini', { poste: cfg.poste, ventes: faites }); process.exit(0); }); }
});
