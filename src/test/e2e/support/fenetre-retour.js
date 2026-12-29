/* Fenetre « Deux volets » du retour fournisseur (28/12) : gestes communs aux tests d'ecran. */
const F = '.rf-fenetre';
const bouton = (action, valeur) => `${F} [data-action="${action}"]` + (valeur ? `[data-valeur-action="${valeur}"]` : '');

/* la fenetre est lue et les droits sont connus : pied dessine */
async function attendre(p, delai) {
  await p.waitForFunction(() => { const w = Ext.ComponentQuery.query('retourfournisseurfenetre').pop();
    return w && w.isVisible() && !w.enCours && document.querySelector('.rf-fenetre [data-pied] .va-boutons') && (w.bl || w.retour || document.querySelector('.rf-fenetre [data-bons] button')); },
  null, { timeout: delai || 60000 });
}
async function choisirBl(p, ref, id) {
  await p.click(F + ' [data-bl]');
  await p.fill(F + ' [data-bl]', '');
  await p.keyboard.type(ref);
  await p.waitForFunction((r) => { const b = [...document.querySelectorAll('.rf-fenetre [data-bons] button b')]; return b.length && b.every((x) => x.textContent.includes(r)); }, ref, { timeout: 30000 });
  await (id ? p.locator(bouton('choisirBl', id)) : p.locator(F + ' [data-bons] button').filter({ hasText: ref }).first()).click();
  await p.locator(F + ' [data-recherche]').waitFor({ timeout: 60000 });
}
/* recherche puis Entree, comme avec une douchette */
async function ajouter(p, texte) {
  await p.click(F + ' [data-recherche]');
  await p.fill(F + ' [data-recherche]', '');
  await p.keyboard.type(texte);
  await p.keyboard.press('Enter');
}
/* premier clic : le bouton demande ; second clic : l'action. Rend le texte du bouton arme. */
async function confirmer(p, action) {
  await p.click(bouton(action));
  await p.waitForTimeout(500); // un double-clic ne confirme pas
  const texte = await p.textContent(bouton(action));
  await p.click(bouton(action));
  return texte;
}
const fermee = (p, delai) => p.waitForFunction(() => !document.querySelector('.rf-fenetre'), null, { timeout: delai || 60000 });
const message = (p) => p.evaluate(() => { const m = document.querySelector('.rf-fenetre [data-message]'); return m ? m.textContent : ''; });
/* ce que l'utilisateur lit : produits de gauche, lignes de droite, boutons */
const etat = (p) => p.evaluate(() => { const f = document.querySelector('.rf-fenetre'); if (!f) { return null; }
  const val = (e, s) => { const c = e.querySelector(s); return c ? c.value : null; }, choisi = (e, s) => { const c = e.querySelector(s); return c ? c.selectedOptions[0].textContent : null; };
  return { titre: f.querySelector('.vc-nom').textContent,
    produits: [...f.querySelectorAll('.rf-produit')].map((x) => ({ id: x.getAttribute('data-valeur-action'), nom: x.querySelector('b').textContent, marque: x.querySelector('.rf-marque').textContent, detail: x.lastElementChild.textContent, inactif: x.disabled })),
    lignes: [...f.querySelectorAll('.rf-ligne')].map((x) => ({ nom: x.querySelector('.rf-tete b').textContent, valeur: Number(x.querySelector('[data-valeur]').textContent.replace(/\D/g, '')), quantite: val(x, '[data-q]'),
      rayon: x.querySelector('[data-rayon]') ? val(x, '[data-rayon]') : val(x, '[data-q]'), reserve: x.querySelector('[data-r]') ? val(x, '[data-r]') : '0', // sans reserve : tout sort du rayon
      max: x.querySelector('[data-max]') && x.querySelector('[data-max]').textContent,
      motif: choisi(x, '[data-m]'), lot: choisi(x, '[data-lot]'), faute: (x.querySelector('[data-faute]') || {}).textContent || '', texte: x.textContent })),
    total: (f.querySelector('[data-total]') || {}).textContent || '', avis: (f.querySelector('.rf-avis') || {}).textContent || '',
    boutons: [...f.querySelectorAll('[data-pied] [data-action]')].reduce((o, x) => { o[x.getAttribute('data-action')] = x.disabled ? 'inactif' : 'actif'; return o; }, {}) }; });

/* retour encore en saisie : la liste ne le montre pas, il s'ouvre par le meme composant */
async function ouvrir(p, id) {
  await p.evaluate((i) => { Ext.create('testextjs.view.commandemanagement.retourfournisseur.RetourFournisseurFenetre', { retourId: i }).show(); }, id);
  await attendre(p);
}
/* bouton « NOUVEAU RETOUR » de la liste affichee, puis BL */
async function nouveau(p, ref, id) {
  await fermer(p);
  await p.locator('.x-btn').filter({ visible: true, hasText: 'NOUVEAU RETOUR' }).first().click();
  await attendre(p);
  if (ref) { await choisirBl(p, ref, id); }
}
/* produit cherche par son code, quantite, motif (le premier propose si absent) */
async function poser(p, cip, quantite, motif) {
  await ajouter(p, cip);
  await p.waitForFunction(() => document.activeElement && document.activeElement.hasAttribute('data-q'), null, { timeout: 10000 });
  await p.keyboard.press('Control+A');
  await p.keyboard.type(String(quantite));
  const m = p.locator(F + ' [data-m]').last();
  await m.selectOption(motif || { index: 1 });
}
/* ferme la fenetre s'il y en a une ; une saisie en cours est abandonnee */
async function fermer(p) {
  if (!(await p.locator(F).count())) { return; }
  await p.keyboard.press('Escape');
  await p.waitForTimeout(200);
  if (await p.locator(bouton('quitter')).count()) { await p.click(bouton('quitter')); }
  await fermee(p, 10000);
}
/* attend la fin d'une action refusee : la fenetre reste, avec le message */
async function refus(p) {
  await p.waitForFunction(() => { const w = Ext.ComponentQuery.query('retourfournisseurfenetre')[0]; return w && !w.enCours; }, null, { timeout: 60000 });
  return message(p);
}
const texte = async (p, action) => { const b = await p.$(bouton(action)); return b ? b.textContent() : null; };

module.exports = { F, bouton, nouveau, poser, fermer, refus, ouvrir, texte, attendre, choisirBl, ajouter, confirmer, fermee, message, etat };
