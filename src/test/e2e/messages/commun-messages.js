/* 15/12 : gestes partages des tests des messages entre collegues et des toasts (comptes d'essai, ecran, base). */
const A = require('../audits/commun');
const vues = require('../outils/vues');
const { q, exec } = A;

const LOGIN_E2E = A.ENV_E2E.LOGIN;
/* comptes d'essai jetables (mot de passe e2etest), marques ZZE2E, retires par retirer() */
const COMPTES = {
  A: { id: 'ZZE2E-MSGA', login: 'zze2emsga', prenom: 'ZZE2E', nom: 'Awa', role: 'Vendeur' },
  B: { id: 'ZZE2E-MSGB', login: 'zze2emsgb', prenom: 'ZZE2E', nom: 'Bintou', role: 'Caissiere' },
  P: { id: 'ZZE2E-MSGP', login: 'zze2emsgp', prenom: 'ZZE2E', nom: 'Pharma', role: 'Pharmacien' },
  C: { id: 'ZZE2E-MSGC', login: 'zze2emsgc', prenom: 'ZZE2E', nom: 'Commande', role: 'Commande/Stock' },
  /* nom porteur de balises : doit s'afficher tel quel partout (jamais interprete) */
  X: { id: 'ZZE2E-MSGX', login: 'zze2emsgx', prenom: 'ZZE2E', nom: 'Xavier <i>gras</i>', role: 'Vendeur' }
};
const IDS = Object.values(COMPTES).map((c) => "'" + c.id + "'").join(',');
const nomComplet = (c) => c.prenom + ' ' + c.nom;
const TABLES_OK = () => q("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('t_message_interne', 't_message_interne_dest', 't_groupe_utilisateur', 't_groupe_utilisateur_membre', 't_tache_interne_signal')") === '5';

/* retire tout ce que les tests ont cree : messages des comptes d'essai (envoyes ou recus), groupes ZZE2E, signalements
   des comptes d'essai, comptes eux-memes. Rien d'autre (les lignes du compte e2e sont retirees par le test lui-meme). */
function retirer() {
  if (TABLES_OK()) {
    exec(`DELETE d FROM t_message_interne_dest d JOIN t_message_interne m ON m.id = d.message_id WHERE m.expediteur_id IN (${IDS}) OR m.texte LIKE 'ZZE2E-%';
      DELETE FROM t_message_interne_dest WHERE destinataire_id IN (${IDS});
      DELETE FROM t_message_interne WHERE expediteur_id IN (${IDS}) OR texte LIKE 'ZZE2E-%';
      DELETE m FROM t_groupe_utilisateur_membre m JOIN t_groupe_utilisateur g ON g.id = m.groupe_id WHERE g.nom LIKE 'ZZE2E%';
      DELETE FROM t_groupe_utilisateur_membre WHERE user_id IN (${IDS});
      DELETE FROM t_groupe_utilisateur WHERE nom LIKE 'ZZE2E%';
      DELETE FROM t_tache_interne_signal WHERE user_id IN (${IDS});`);
  }
  exec(`DELETE FROM t_role_user WHERE lg_USER_ID IN (${IDS}); DELETE FROM t_event_log WHERE lg_USER_ID IN (${IDS}); DELETE FROM t_user WHERE lg_USER_ID IN (${IDS});`);
}

function creerComptes(lettres) {
  for (const l of lettres) {
    const c = COMPTES[l];
    const role = q(`SELECT lg_ROLE_ID FROM t_role WHERE str_NAME = '${c.role}' AND str_STATUT = 'enable' LIMIT 1`);
    if (!role) { throw new Error('rôle absent : ' + c.role); }
    exec(`INSERT INTO t_user (lg_USER_ID, lg_EMPLACEMENT_ID, str_LOGIN, str_TYPE, str_PASSWORD, dt_CREATED, dt_UPDATED, str_FIRST_NAME, str_LAST_NAME, lg_Language_ID, lg_SKIN_ID, str_STATUT, str_FUNCTION, b_CHANGE_PASSWORD, int_CONNEXION)
      SELECT '${c.id}', '1', '${c.login}', a.str_TYPE, MD5('e2etest'), NOW(), NOW(), '${c.prenom}', '${c.nom}', a.lg_Language_ID, a.lg_SKIN_ID, 'enable', 'Tests e2e', 0, 0 FROM t_user a WHERE a.str_LOGIN = '${LOGIN_E2E}';
      INSERT INTO t_role_user (lg_USER_ROLE_ID, lg_ROLE_ID, lg_USER_ID, dt_CREATED) VALUES ('${c.id}', '${role}', '${c.id}', NOW());`);
  }
}

/* empreinte des tables pour le bilan avant / apres */
const compte = () => TABLES_OK() ? q(`SELECT CONCAT_WS('|', (SELECT COUNT(*) FROM t_message_interne), (SELECT COUNT(*) FROM t_message_interne_dest),
  (SELECT COUNT(*) FROM t_groupe_utilisateur), (SELECT COUNT(*) FROM t_groupe_utilisateur_membre), (SELECT COUNT(*) FROM t_tache_interne_signal),
  (SELECT COUNT(*) FROM t_user), (SELECT COUNT(*) FROM t_role_user))`) : 'absentes';

/* lignes du fil entre deux utilisateurs, en base, dans l'ordre de l'ecran */
const filBase = (u1, u2) => q(`SELECT CONCAT_WS('|', m.id, m.expediteur_id, d.destinataire_id, IFNULL(m.groupe_nom, ''), REPLACE(m.texte, '\\n', ' '), DATE_FORMAT(m.cree_le, '%Y-%m-%d %H:%i:%s'), IF(d.lu_le IS NULL, 'NL', 'LU'))
  FROM t_message_interne m JOIN t_message_interne_dest d ON d.message_id = m.id
  WHERE (m.expediteur_id = '${u1}' AND d.destinataire_id = '${u2}') OR (m.expediteur_id = '${u2}' AND d.destinataire_id = '${u1}') ORDER BY m.cree_le, m.id`)
  .split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
const filEcran = (p) => p.evaluate(() => Ext.ComponentQuery.query('messagesinternes #fil')[0].getStore().getRange().map((r) => [r.get('id'), r.get('expediteur'),
  r.get('destinataire'), r.get('groupe') || '', String(r.get('texte')).replace(/\n/g, ' '), r.get('creeLe'), r.get('lu') ? 'LU' : 'NL'].join('|')));
/* textes affiches dans la grille du fil (cellules rendues), pour comparer ce que l'oeil voit */
const filAffiche = (p) => p.evaluate(() => { const g = Ext.ComponentQuery.query('messagesinternes #fil')[0];
  return g.getView().getNodes().map((n) => Array.from(n.querySelectorAll('.x-grid-cell')).map((c) => c.innerText.replace(/\s+/g, ' ').trim()).join(' ¦ ')); });

const toasts = (p) => p.evaluate(() => Array.from(document.querySelectorAll('#pmt-pile .pmt-toast')).map((t) => ({ type: t.getAttribute('data-type'), id: t.getAttribute('data-id'),
  duree: Number(t.getAttribute('data-duree')), titre: (t.querySelector('.pmt-titre') || {}).textContent || '', texte: (t.querySelector('.pmt-texte') || {}).textContent || '',
  visible: t.getBoundingClientRect().width > 0 })));
/* journal des toasts vus par la page : apparition et retrait (horloge de la page) */
const espionnerToasts = (p) => p.evaluate(() => {
  if (window.__toastsVus) { return; }
  window.__toastsVus = [];
  new MutationObserver((ms) => ms.forEach((m) => {
    m.addedNodes.forEach((n) => { if (n.classList && n.classList.contains('pmt-toast')) { window.__toastsVus.push({ id: n.getAttribute('data-id'), type: n.getAttribute('data-type'), duree: Number(n.getAttribute('data-duree')), apparu: Date.now(), retire: null }); } });
    m.removedNodes.forEach((n) => { if (n.classList && n.classList.contains('pmt-toast')) { const v = window.__toastsVus.filter((x) => x.id === n.getAttribute('data-id') && !x.retire).pop(); if (v) { v.retire = Date.now(); } } });
  })).observe(document.body, { childList: true, subtree: true });
});
const toastsVus = (p) => p.evaluate(() => window.__toastsVus || []);
async function attendreToast(p, filtre, ms) {
  const fin = Date.now() + (ms || 30000);
  while (Date.now() < fin) {
    const t = (await toasts(p)).find(filtre);
    if (t) { return t; }
    await p.waitForTimeout(500);
  }
  return null;
}
const pastilleMessages = (p) => p.evaluate(() => { const b = document.getElementById('msg-badge'); return b && b.style.display !== 'none' ? b.textContent.trim() : ''; });

async function ouvrirMessages(p) {
  await p.locator('#msg-btn .hdr-messages').click();
  await p.waitForFunction(() => { const m = Ext.ComponentQuery.query('messagesinternes')[0]; return m && m.isVisible(true) && m.profil; }, null, { timeout: 30000 });
  await p.waitForTimeout(800);
}
/* destinataire choisi comme l'utilisateur : clic dans le champ, frappe d'une partie du nom, clic dans la liste */
async function choisirDestinataire(p, frappe, libelle) {
  await vues.cliquer(p, 'messagesinternes #destinataire');
  await p.keyboard.press('Control+A');
  await p.keyboard.type(frappe, { delay: 40 });
  const item = p.locator('.x-boundlist:visible .x-boundlist-item').filter({ hasText: libelle }).first();
  await item.waitFor({ timeout: 15000 });
  await item.click();
  await p.waitForTimeout(300);
}
/* bouton confirme dans le bouton : premier clic -> texte de confirmation (lu), second clic -> envoi */
async function confirmerBouton(p, requete, attendu, urlReponse) {
  await vues.cliquer(p, requete);
  await p.waitForTimeout(600);
  const texte = await p.evaluate((r) => { const b = Ext.ComponentQuery.query(r).filter((x) => x.isVisible(true))[0]; return b ? b.getText() : ''; }, requete);
  const rep = urlReponse ? p.waitForResponse((x) => urlReponse.test(x.url()), { timeout: 20000 }).catch(() => null) : null;
  await vues.cliquer(p, requete);
  const r = rep ? await rep : null;
  const corps = r ? await r.json().catch(() => ({})) : {};
  await p.waitForTimeout(800);
  return { arme: texte, corps };
}
async function taperDans(p, requete, texte) {
  const id = await p.evaluate((r) => { const c = Ext.ComponentQuery.query(r).filter((x) => x.isVisible(true))[0]; return c ? c.inputEl.dom.id : null; }, requete);
  if (!id) { throw new Error('champ absent : ' + requete); }
  await p.click('#' + id);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(texte, { delay: 8 });
}
const etatEcran = (p) => p.evaluate(() => { const c = Ext.ComponentQuery.query('messagesinternes #etatMessages')[0]; return c && c.getEl() ? c.getEl().dom.innerText.trim() : ''; });

module.exports = { COMPTES, IDS, nomComplet, TABLES_OK, retirer, creerComptes, compte, filBase, filEcran, filAffiche, toasts, espionnerToasts, toastsVus,
  attendreToast, pastilleMessages, ouvrirMessages, choisirDestinataire, confirmerBouton, taperDans, etatEcran };
