/* diagnostic (lecture seule) : barre du bas de la suggestion a 1280x600, avec et sans « Deja en suggestion » */
const C = require('../prix-reference/commun');
const { q, A } = C;
(async () => {
  const ref = q("SELECT str_REF FROM t_suggestion_order s WHERE str_STATUT IN ('is_Process','auto') AND (SELECT COUNT(*) FROM t_suggestion_order_details d WHERE d.lg_SUGGESTION_ORDER_ID = s.lg_SUGGESTION_ORDER_ID) BETWEEN 2 AND 15 ORDER BY dt_CREATED DESC LIMIT 1");
  const sess = await A.connecter();
  const { p } = sess;
  await require('../support/question-nettoyage-suggestion').garder(p);
  await p.setViewportSize({ width: 1280, height: 600 });
  await p.waitForTimeout(800);
  await p.evaluate(() => { testextjs.app.getController('App').onRedirectTo('i_sugg_manager', {}); });
  await p.waitForFunction(() => Ext.ComponentQuery.query('i_sugg_manager').length > 0 && Ext.ComponentQuery.query('i_sugg_manager')[0].isVisible(), null, { timeout: 30000 });
  await p.waitForTimeout(1200);
  await p.evaluate((a) => { const gr = Ext.ComponentQuery.query('i_sugg_manager')[0]; gr.down('#filtreStatut').setValue(''); Ext.getCmp('rechecher').setValue(a); gr.onRechClick(); }, ref);
  await p.waitForFunction(() => !Ext.ComponentQuery.query('i_sugg_manager')[0].getStore().isLoading(), null, { timeout: 30000 });
  await p.waitForTimeout(500);
  await p.evaluate((r) => { const gr = Ext.ComponentQuery.query('i_sugg_manager')[0]; gr.onManageDetailsClick(gr, gr.getStore().findExact('str_REF', r)); }, ref);
  await p.waitForFunction(() => { const gr = Ext.getCmp('gridpanelSuggestionID'); return gr && gr.isVisible() && !gr.getStore().isLoading(); }, null, { timeout: 30000 });
  await p.waitForTimeout(2500);
  await require('../support/question-nettoyage-suggestion').repondre(p).catch(() => {});
  const mesure = () => p.evaluate(() => { const bar = Ext.ComponentQuery.query('toolbar[cls~=sugg-barre-bas]')[0]; const r = bar.getEl().dom.getBoundingClientRect();
    const pt = Ext.getCmp('gridpanelSuggestionID').down('pagingtoolbar').getEl().dom.getBoundingClientRect();
    const el = document.scrollingElement; return { barre: [Math.round(r.top), Math.round(r.bottom), Math.round(r.right)], pagination: [Math.round(pt.top), Math.round(pt.bottom), Math.round(pt.right)],
      innerH: innerHeight, scrollH: el.scrollHeight, scrollTop: el.scrollTop, grille: Math.round(Ext.getCmp('gridpanelSuggestionID').getHeight()) }; });
  console.log('avec   ', JSON.stringify(await mesure()));
  await p.mouse.move(45, 570); for (let i = 0; i < 6; i++) { await p.mouse.wheel(0, 300); await p.waitForTimeout(150); }
  console.log('molette', JSON.stringify(await mesure()));
  await p.evaluate(() => { Ext.getCmp('btn_deja_en_suggestion').hide(); Ext.getCmp('gridpanelSuggestionID').up('panel').updateLayout(); });
  await p.waitForTimeout(800);
  console.log('sans   ', JSON.stringify(await mesure()));
  await sess.b.close();
  process.exit(0);
})();
