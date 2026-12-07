/* VALIDATEUR DE PRODUCTION : SENS DES MOUVEMENTS SUR DES DONNEES NEUVES (demande du 06/12 : « laissons les donnees
 * passees et faisons-en de nouvelles pour confirmer dans tous les sens »).
 *
 * Un test qui vient d'ecrire des mouvements sur ses propres articles appelle verifierSens AVANT de les retirer :
 * les regles d'invariants-base.js (portee « articles ») sont rejouees sur ces seuls articles, depuis le debut du test :
 * sens de chaque type (stockage : fin = debut + |quantite| ; destockage : fin = debut - |quantite|), chaine debut / fin,
 * ventes closes (caisse, lignes, reglements), aucun stock negatif, et chaque sens joue present en base.
 * Chaque regle devient une assertion du test appelant.
 */
const path = require('path');
const { spawnSync } = require('child_process');

/* types a sens fixe (invariants-base.js) : chacun a sa regle « Sens ... type XX » ; 04, 10 et 13 n'en ont pas */
const HAUSSE = ['01', '03', '05', '08', '14'];
const BAISSE = ['02', '06', '07', '09', '11', '12'];
const SENS_FIXE = HAUSSE.concat(BAISSE);

/* options.ventes : le test a clos des ventes, les regles « Ventes closes » doivent avoir ete jouees */
function verifierSens(ok, debut, articles, typesAttendus, script, options) {
  const r = spawnSync(process.execPath, [script || path.join(__dirname, 'invariants-base.js')], {
    encoding: 'utf8',
    env: { ...process.env, PORTEE: 'articles', DEBUT: debut, ARTICLES: articles.join(','), TYPES_ATTENDUS: (typesAttendus || []).join(',') },
    maxBuffer: 64 * 1024 * 1024
  });
  const lignes = String(r.stdout || '').split(/\r?\n/);
  const regles = lignes.filter((l) => /^(PASS|FAIL)\b/.test(l));
  regles.forEach((l) => {
    const m = /^(PASS|FAIL)\s+(.*?)(?:\s{2}\[(.*)\])?$/.exec(l);
    ok('Sens des mouvements (donnees neuves) : ' + (m ? m[2] : l), /^PASS/.test(l), m && m[3] !== undefined ? m[3] : undefined);
  });
  if (!regles.length) { ok('Sens des mouvements (donnees neuves) : regles jouees', false, (r.stderr || r.stdout || 'aucune sortie').slice(0, 400)); return; }
  /* retour Codex du 07/12 : un controle qui sort en erreur sans FAIL ecrit (interrompu apres un PASS) n'a pas tout prouve */
  if ((r.status !== 0 || r.error) && regles.every((l) => /^PASS/.test(l))) {
    ok('Sens des mouvements (donnees neuves) : controle termine sans erreur', false, 'code ' + (r.error ? r.error.code : r.status) + ' ; ' + String(r.stderr || '').slice(0, 300));
  }
  /* retour Codex du 07/12 (4e passage) : un controle qui sort avec le code 0 apres une partie seulement de ses regles
     n'a pas tout prouve. Le bilan final doit compter exactement les regles affichees, et les regles attendues pour ce
     test doivent toutes y etre. */
  /* retour Codex du 07/12 (6e passage) : le bilan doit etre unique et la derniere ligne non vide (invariants-base.js
     l'ecrit en dernier), sinon une sortie tronquee ou suivie d'autre chose passerait */
  const nonVides = lignes.filter((l) => l.trim());
  const bilans = nonVides.filter((l) => /^\d+\/\d+\b/.test(l.trim()));
  const derniere = /^(\d+)\/(\d+) (OK|ECHEC)$/.exec((nonVides[nonVides.length - 1] || '').trim());
  const bilan = bilans.length === 1 ? derniere : null;
  const nbPass = regles.filter((l) => /^PASS/.test(l)).length;
  /* retour Codex du 07/12 (5e passage) : le verdict du bilan doit aussi suivre les regles (OK sans FAIL, ECHEC avec) */
  const bilanCoherent = bilan && Number(bilan[2]) === regles.length && Number(bilan[1]) === nbPass && (bilan[3] === 'OK') === (nbPass === regles.length);
  if (!bilanCoherent) {
    ok('Sens des mouvements (donnees neuves) : bilan final = regles affichees', false, bilan ? bilan[0] + ' pour ' + nbPass + '/' + regles.length + ' affichees' : 'aucun bilan final');
  }
  const attendues = [['periode a juger', /^(PASS|FAIL)\s+La periode contient des mouvements/], ['chaine', /^(PASS|FAIL)\s+Chaine :/], ['stock negatif', /^(PASS|FAIL)\s+Aucun stock negatif/]];
  if ((typesAttendus || []).length) { attendues.push(['types attendus en base', /^(PASS|FAIL)\s+Tous les sens joues/]); }
  /* sens exige pour chaque type attendu, et pour chaque type a sens fixe present en base (detail de la premiere regle :
     « 01=24 02=77 ... ») meme si le test ne l'attendait pas (retour Codex du 07/12, 5e passage) */
  const periode = regles.find((l) => /La periode contient des mouvements/.test(l)) || '';
  const detail = ((/\[(.*)\]\s*$/.exec(periode) || [])[1] || '').trim();
  const presents = detail.split(/\s+/).map((x) => x.split('=')[0]).filter((x) => /^\d{2}$/.test(x));
  /* retour Codex du 07/12 (6e passage) : une periode annoncee a juger doit donner un detail lisible « 01=24 02=77 » */
  /* retour Codex du 07/12 (7e passage) : une seule ligne de periode ; types sans doublon, comptes non nuls */
  const nbPeriodes = regles.filter((l) => /La periode contient des mouvements/.test(l)).length;
  const comptes = detail.split(/\s+/).map((x) => x.split('='));
  if (nbPeriodes > 1 || (/^PASS/.test(periode) && (!/^(\d{2}=\d+)(\s+\d{2}=\d+)*$/.test(detail)
    || new Set(presents).size !== presents.length || comptes.some(([, n]) => !(Number(n) > 0))))) {
    ok('Sens des mouvements (donnees neuves) : detail des types en base lisible', false, nbPeriodes > 1 ? nbPeriodes + ' lignes de periode' : 'detail : ' + (detail || 'absent'));
  }
  /* retour Codex du 07/12 (8e passage) : les inventaires d'une meme sortie doivent concorder. invariants-base.js, en
     portee articles, compte les memes mouvements partout : la ligne des types joues reprend le detail de la periode,
     chaque regle de sens porte le compte de son type, la chaine compte la somme */
  if (/^PASS/.test(periode) && comptes.length) {
    const ecarts = [];
    const compte = new Map(comptes.map(([t, n]) => [t, Number(n)]));
    const joues = regles.find((l) => /Tous les sens joues/.test(l));
    const detailJoues = joues && ((/\[(.*)\]\s*$/.exec(joues) || [])[1] || '').trim();
    if (joues && detailJoues !== detail) { ecarts.push('types joues [' + detailJoues + '] / periode [' + detail + ']'); }
    /* format exact du producteur, sinon le compte n'est pas lu (retour Codex du 07/12, 9e passage) */
    /* ligne entiere au libelle exact du producteur : nom, signe et type accordes (stockage +, destockage -), un seul
       detail entre crochets apres le compte, une seule regle par type (retours Codex du 07/12, 10e et 11e passages) */
    const vus = new Set();
    regles.filter((l) => /Sens \S+ type \d{2} :/.test(l)).forEach((l) => {
      /* detail accorde au verdict, comptes sans zero en tete (retour Codex du 07/12, 12e passage) : le producteur ecrit
         « N conformes » sur un PASS, « N en ecart ; exemples ... » sur un FAIL */
      const s = /^(PASS|FAIL) {2}Sens (stockage|destockage) type (\d{2}) : fin = debut ([+-]) \|quantite\| sur ([1-9]\d*) mouvement\(s\) {2}\[([^[\]]*)\]$/.exec(l);
      const [, verdict, nom, type, signe, n, det] = s || [];
      const detailOk = s && (verdict === 'PASS' ? det === n + ' conformes' : /^([1-9]\d*|1000 ou plus) en ecart ; exemples/.test(det));
      if (!detailOk || (nom === 'stockage') !== (signe === '+') || !(nom === 'stockage' ? HAUSSE : BAISSE).includes(type)) { ecarts.push('compte de sens illisible : ' + l.slice(0, 120)); return; }
      if (vus.has(type)) { ecarts.push('regle de sens du type ' + type + ' en double'); }
      vus.add(type);
      if (compte.get(type) !== Number(n)) { ecarts.push('type ' + type + ' : ' + n + ' / periode ' + (compte.get(type) || 0)); }
    });
    /* une seule ligne de chaine, au libelle exact (retours Codex du 07/12, 10e et 11e passages) ; detail accorde au
       verdict, « aucune rupture » ou « N rupture(s) ; exemples ... », compte sans zero en tete (12e passage) */
    const lignesChaine = regles.filter((l) => /Chaine :/.test(l));
    const ligneChaine = lignesChaine[0];
    const lu = ligneChaine && /^(PASS|FAIL) {2}Chaine : le stock de debut de chaque mouvement = le stock de fin du mouvement precedent du meme produit \((0|[1-9]\d*) mouvements\) {2}\[([^[\]]*)\]$/.exec(ligneChaine);
    const ch = lu && (lu[1] === 'PASS' ? lu[3] === 'aucune rupture' : /^[1-9]\d* rupture\(s\) ; exemples /.test(lu[3])) ? [lu[0], lu[2]] : null;
    const somme = [...compte.values()].reduce((a, b) => a + b, 0);
    if (lignesChaine.length > 1) { ecarts.push(lignesChaine.length + ' lignes de chaine'); }
    if (ligneChaine && !ch) { ecarts.push('compte de la chaine illisible'); } else if (ch && Number(ch[1]) !== somme) { ecarts.push('chaine ' + ch[1] + ' / periode ' + somme); }
    if (ecarts.length) { ok('Sens des mouvements (donnees neuves) : inventaires concordants dans la sortie', false, ecarts.join(' ; ')); }
  }
  [...new Set((typesAttendus || []).concat(presents))].filter((t) => SENS_FIXE.includes(t)).sort()
    .forEach((t) => attendues.push(['sens du type ' + t, new RegExp('^(PASS|FAIL)\\s+Sens \\S+ type ' + t + ' :')]));
  /* les cinq regles des ventes closes (invariants-base.js), pas une seule */
  if (options && options.ventes) {
    [['ventes closes : une transaction de caisse', /^(PASS|FAIL)\s+Ventes closes \(\d+\) : une et une seule transaction/],
      ['ventes closes : montant de la transaction', /^(PASS|FAIL)\s+Ventes closes : montant de la transaction de caisse = prix/],
      ['ventes closes : somme des lignes', /^(PASS|FAIL)\s+Ventes closes : prix de la vente = somme de ses lignes/],
      ['ventes closes : mouvement par ligne', /^(PASS|FAIL)\s+Ventes closes : chaque ligne vendue a son mouvement/],
      ['ventes closes : reglements', /^(PASS|FAIL)\s+Ventes closes : somme des reglements/]].forEach((x) => attendues.push(x));
  }
  const absentes = attendues.filter(([, re]) => !regles.some((l) => re.test(l))).map(([n]) => n);
  if (absentes.length) { ok('Sens des mouvements (donnees neuves) : toutes les regles attendues jouees', false, 'absentes : ' + absentes.join(', ')); }
}

module.exports = { verifierSens };
