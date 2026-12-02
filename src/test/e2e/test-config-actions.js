/* Parametrage des actions de ligne de la fiche article (t_parameters). */
const { chromium } = require('playwright-core');
const ENV_E2E = require('./outils/poste');
const res=[]; function ok(n,c,d){res.push({n,c:!!c});console.log((c?'PASS':'FAIL')+'  '+n+(d?'  ['+String(d).slice(0,190)+']':''));}
const nbIcones = async p => p.evaluate(()=>{
  const g=Ext.ComponentQuery.query('famillemanager')[0];
  const cols=g.headerCt.items.items.filter(c=>c.xtype==='actioncolumn');
  const menu=cols.filter(c=>c.items[0] && c.items[0].tooltip==='Autres actions').length;
  return {total:cols.length, menu:menu, icones:cols.length-menu};
});
/* le test part du reglage livre (cles vides = defaut) et rend a la fin le reglage de l'officine */
const { execFileSync } = require('child_process');
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).trim();
const CLES = ['FICHE_ARTICLE_NB_ICONES', 'FICHE_ARTICLE_ORDRE_ACTIONS'];
const avant = {};
CLES.forEach((k) => { avant[k] = q("SELECT IFNULL((SELECT str_VALUE FROM t_parameters WHERE str_KEY = '" + k + "'), '<absente>')"); });
q("UPDATE t_parameters SET str_VALUE = '' WHERE str_KEY IN ('" + CLES.join("','") + "')");
process.on('exit', () => CLES.forEach((k) => {
  q(avant[k] === '<absente>' ? "DELETE FROM t_parameters WHERE str_KEY = '" + k + "'"
    : "UPDATE t_parameters SET str_VALUE = '" + avant[k].replace(/'/g, "''") + "' WHERE str_KEY = '" + k + "'");
}));
(async () => {
  const b = await ENV_E2E.lancer(chromium);
  const p = await b.newPage({ viewport: { width: 1700, height: 950 } });
  const err=[]; p.on('pageerror',e=>err.push(String(e.message)));
  await p.goto((process.env.BASE || 'http://localhost:8080/prestige') + '/security/index.jsp?content=panelInfos.jsp&lng=fr',{waitUntil:'domcontentloaded'});
  await p.fill('#str_login', ENV_E2E.LOGIN); await p.fill('#str_password','e2etest'); await p.click('#login');
  await p.waitForURL('**/general/**',{timeout:30000});
  await p.waitForFunction(()=>window.Ext&&window.testextjs&&testextjs.app,null,{timeout:60000});
  await p.waitForTimeout(3000);
  await p.evaluate(()=>testextjs.app.getController('App').onLoadNewComponent('famillemanager','Fiche Article',''));
  await p.waitForFunction(()=>Ext.ComponentQuery.query('famillemanager').length>0,null,{timeout:20000});
  await p.waitForTimeout(3000);

  const base = await nbIcones(p);
  ok('5 icones (dont Historique, 02/12) + le menu par defaut', base.icones===5 && base.menu===1, JSON.stringify(base));
  ok('bouton de configuration visible pour un administrateur',
     await p.evaluate(()=>{const b=Ext.getCmp('btn_config_actions');return !!b && b.isVisible();}));

  // ouvrir la fenetre
  await p.evaluate(()=>Ext.ComponentQuery.query('famillemanager')[0].onConfigurerActions());
  await p.waitForTimeout(1500);
  const fen = await p.evaluate(()=>{
    const w=Ext.ComponentQuery.query('window').filter(x=>x.isVisible());
    if(!w.length) return {ouverte:false};
    const grilles=w[w.length-1].query('gridpanel');
    return {ouverte:true, listes:grilles.length,
            gauche:grilles[0]?grilles[0].getStore().getCount():-1,
            droite:grilles[1]?grilles[1].getStore().getCount():-1,
            dd: !!(grilles[0] && grilles[0].getView().plugins && grilles[0].getView().plugins.length)};
  });
  ok('fenetre de configuration ouverte', fen.ouverte, JSON.stringify(fen));
  ok('deux listes : 5 en icone / 6 dans le menu', fen.listes===2 && fen.gauche===5 && fen.droite===6, JSON.stringify(fen));
  ok('glisser-deposer actif sur les listes', fen.dd, JSON.stringify(fen));

  // deplacer 2 actions du menu vers les icones -> 7 icones
  await p.evaluate(()=>{
    const w=Ext.ComponentQuery.query('window').filter(x=>x.isVisible());
    const g=w[w.length-1].query('gridpanel');
    const src=g[1].getStore(), dst=g[0].getStore();
    dst.add(src.getAt(0).copy()); src.removeAt(0);
    dst.add(src.getAt(0).copy()); src.removeAt(0);
  });
  await p.evaluate(()=>{
    const w=Ext.ComponentQuery.query('window').filter(x=>x.isVisible());
    w[w.length-1].down('button[text=Valider]').handler();
  });
  await p.waitForTimeout(4000);
  const apres = await nbIcones(p);
  ok('apres validation : 7 icones + le menu', apres.icones===7 && apres.menu===1, JSON.stringify(apres));

  // tout mettre en icone -> le menu doit disparaitre
  await p.evaluate(()=>Ext.ComponentQuery.query('famillemanager')[0].onConfigurerActions());
  await p.waitForTimeout(1500);
  await p.evaluate(()=>{
    const w=Ext.ComponentQuery.query('window').filter(x=>x.isVisible());
    const g=w[w.length-1].query('gridpanel');
    const src=g[1].getStore(), dst=g[0].getStore();
    while(src.getCount()){ dst.add(src.getAt(0).copy()); src.removeAt(0); }
    w[w.length-1].down('button[text=Valider]').handler();
  });
  await p.waitForTimeout(4000);
  const tout = await nbIcones(p);
  ok('toutes en icone : le menu « ... » disparait', tout.icones===11 && tout.menu===0, JSON.stringify(tout));

  // 02/12 : une officine qui avait enregistre son reglage avant l'action Historique (10 codes, 4 icones) voit
  // Historique en cinquieme icone, pas dans le menu
  q("UPDATE t_parameters SET str_VALUE = 'PRIX,CREER_DETAIL,SUIVI,MODIFIER,DETAIL,LOTS,DATE_PEREMPTION,DECONDITIONNER,GROSSISTE,DESACTIVER' WHERE str_KEY = 'FICHE_ARTICLE_ORDRE_ACTIONS'");
  q("UPDATE t_parameters SET str_VALUE = '4' WHERE str_KEY = 'FICHE_ARTICLE_NB_ICONES'");
  await p.reload({waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>window.Ext&&window.testextjs&&testextjs.app,null,{timeout:60000});
  await p.waitForTimeout(3000);
  await p.evaluate(()=>testextjs.app.getController('App').onLoadNewComponent('famillemanager','Fiche Article',''));
  await p.waitForFunction(()=>Ext.ComponentQuery.query('famillemanager').length>0,null,{timeout:20000});
  await p.waitForTimeout(3000);
  const ancien = await nbIcones(p);
  const cinquieme = await p.evaluate(()=>{ const cols=Ext.ComponentQuery.query('famillemanager')[0].headerCt.items.items.filter(c=>c.xtype==='actioncolumn'); return cols[4] && cols[4].items[0].tooltip; });
  ok('reglage enregistre avant le 02/12 (4 icones) : Historique ajoute en 5e icone', ancien.icones===5 && ancien.menu===1 && cinquieme==='Historique de la fiche', JSON.stringify(ancien)+' '+cinquieme);

  ok('aucune erreur JavaScript', err.length===0, err.join(' || '));
  await b.close();
  const ko=res.filter(r=>!r.c);
  console.log('\n===== '+(res.length-ko.length)+'/'+res.length+' PASS =====');
  process.exit(ko.length?1:0);
})().catch(e=>{console.error('FATAL',e);process.exit(2);});
