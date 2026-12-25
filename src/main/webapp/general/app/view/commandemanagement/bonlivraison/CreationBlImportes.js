/* global Ext, PrestigeConfirmation */
/*
 * Demande du 01/12 (lot C) : creation des bons de livraison en lot depuis les commandes importees (Commandes >
 * « CRÉER LES BL IMPORTÉS »).
 * - Le tableau liste les commandes en cours qui portent un numero de BL et n'ont pas de bon de livraison : HT et TVA de
 *   la facture (lus dans le fichier a l'import), montant de la commande, date proposee (liste des factures DPCI de
 *   l'extranet, sinon le jour ; modifiable), etat. « Prêt » est coche ; « Écart avec la commande » se coche a la main ;
 *   les autres etats (produits a reconcilier, montants inconnus, numero deja saisi) ne se cochent pas.
 *   Deux commandes au meme numero (meme BL importe deux fois) : seule la premiere est cochee ; la suivante, signalee,
 *   serait refusee par « Créer BL » une fois la premiere creee (demande du 01/12).
 *   Un BL au numero semblable existe (R7-123 pour R7123, BKE/765220 pour BKE-765220) : signale, decoche ; coche a la
 *   main, il est cree apres la confirmation du bouton (demande du 01/12).
 * - « Créer les N BL » : confirmation dans le bouton ; chaque BL est cree comme par « Créer BL » ; le bilan s'affiche
 *   dans le meme tableau, en un seul dessin.
 * Reserve au droit P_IMPORT_BL_MASSE (et au droit de « Créer BL ») : le serveur refuse les routes sans eux.
 */
Ext.define('testextjs.view.commandemanagement.bonlivraison.CreationBlImportes', {
    extend: 'Ext.window.Window',
    xtype: 'creationblimportes',
    id: 'fenetreCreationBlImportes',
    title: 'Créer les bons de livraison des commandes importées',
    modal: true,
    autoShow: true,
    closeAction: 'destroy',
    layout: 'border',
    URL: '../api/v1/commande/import-bl/',

    initComponent: function () {
        var me = this, aujourdhui = Ext.Date.clearTime(new Date());
        /* tient dans 1280 x 600 */
        me.width = Math.min(1180, Ext.Element.getViewportWidth() - 30);
        me.height = Math.min(720, Ext.Element.getViewportHeight() - 30);
        me.store = Ext.create('Ext.data.Store', {
            fields: ['orderId', 'refCommande', 'numero', 'grossiste', {name: 'lignes', type: 'int'},
                {name: 'ht', useNull: true}, {name: 'tva', useNull: true}, {name: 'montantCommande', type: 'int'}, {name: 'frais', type: 'int', defaultValue: 0},
                {name: 'date', type: 'date', dateFormat: 'Y-m-d'}, 'sourceDate', 'etat', 'libelleEtat',
                {name: 'fraisASaisir', type: 'boolean'},
                {name: 'creable', type: 'boolean'}, {name: 'coche', type: 'boolean'}, 'resultat', 'raison', 'reference']
        });
        var nombre = function (v) {
            return v === null || v === undefined || v === '' ? '' : Ext.util.Format.number(v, '0,000');
        };
        me.items = [{
                region: 'north', xtype: 'component', itemId: 'aideBlImportes', padding: '8 10 6 10',
                html: 'Commandes en cours importées avec un numéro de BL, sans bon de livraison. HT et TVA sont ceux de la facture '
                        + '(lus à l\'import). La date se modifie d\'un clic avant la création.'
            }, {
                region: 'center', xtype: 'grid', itemId: 'grilleBlImportes', store: me.store, border: true, margin: '0 10 0 10',
                columnLines: true,
                plugins: [Ext.create('Ext.grid.plugin.CellEditing', {clicksToEdit: 1, pluginId: 'editionDate',
                        listeners: {
                            beforeedit: function (ed, e) {
                                return e.record.get('creable') && !e.record.get('resultat') && !me.enCours && !me.arme();
                            }
                        }})],
                viewConfig: {emptyText: '<div style="padding:12px;color:#666">Aucune commande importée en attente de bon de livraison.</div>',
                    deferEmptyText: true, markDirty: false},
                columns: [{
                        xtype: 'checkcolumn', dataIndex: 'coche', width: 36, sortable: false, menuDisabled: true,
                        listeners: {
                            beforecheckchange: function (c, i) {
                                var r = me.store.getAt(i);
                                return !!r && r.get('creable') && !r.get('resultat') && !me.enCours && !me.arme();
                            },
                            checkchange: function () { me.majBouton(); }
                        }
                    },
                    {header: 'Grossiste', dataIndex: 'grossiste', width: 130, renderer: Ext.String.htmlEncode},
                    {header: 'N° BL', dataIndex: 'numero', width: 120, renderer: Ext.String.htmlEncode},
                    {header: 'Commande', dataIndex: 'refCommande', width: 120, renderer: Ext.String.htmlEncode},
                    {header: 'Lignes', dataIndex: 'lignes', width: 60, align: 'right'},
                    {header: 'HT facture', dataIndex: 'ht', width: 100, align: 'right', renderer: nombre},
                    {header: 'TVA', dataIndex: 'tva', width: 80, align: 'right', renderer: nombre},
                    {header: 'TTC', dataIndex: 'ht', width: 100, align: 'right', sortable: false,
                        renderer: function (v, m, r) {
                            return v === null || r.get('tva') === null ? '' : nombre(v + r.get('tva'));
                        }},
                    {header: 'Montant commande', dataIndex: 'montantCommande', width: 120, align: 'right',
                        renderer: function (v, m, r) {
                            /* plan du 17/12, point 7 : la facture comprend les frais d'expedition, la commande non */
                            var f = r.get('frais') || 0;
                            var e = r.get('ht') !== null && v + f !== r.get('ht');
                            if (f) {
                                m.tdAttr = 'data-qtip="' + Ext.String.htmlEncode('Commande ' + nombre(v) + ' + frais d\'expédition '
                                        + nombre(f) + ' = ' + nombre(v + f)) + '"';
                            }
                            var t = nombre(v) + (f ? ' + ' + nombre(f) : '');
                            return e ? '<b style="color:#b45309">' + t + '</b>' : t;
                        }},
                    {header: 'Date du BL', dataIndex: 'date', width: 105, xtype: 'datecolumn', format: 'd/m/Y',
                        editor: {xtype: 'datefield', format: 'd/m/Y', allowBlank: false, editable: true,
                            maxValue: aujourdhui, minValue: Ext.Date.add(aujourdhui, Ext.Date.YEAR, -2)},
                        renderer: function (v, m, r) {
                            m.tdAttr = 'data-qtip="' + (r.get('sourceDate') === 'extranet' ? 'Date de la facture (extranet DPCI)' : 'Date du jour') + '"';
                            return Ext.util.Format.date(v, 'd/m/Y') + (r.get('sourceDate') === 'extranet' ? ' <span style="color:#6b7280">(extranet)</span>' : '');
                        }},
                    {header: 'État / résultat', dataIndex: 'libelleEtat', flex: 1, minWidth: 200,
                        renderer: function (v, m, r) {
                            var s;
                            if (r.get('resultat')) {
                                var t = {CREE: ['#166534', 'Créé'], IGNORE: ['#6b7280', 'Ignoré'], ECHEC: ['#b91c1c', 'En échec']}[r.get('resultat')] || ['#000', r.get('resultat')];
                                s = '<b style="color:' + t[0] + '">' + t[1] + '</b>'
                                        + (r.get('reference') ? ' : BL ' + Ext.String.htmlEncode(r.get('reference')) : '')
                                        + (r.get('raison') ? ' : ' + Ext.String.htmlEncode(r.get('raison')) : '');
                            } else {
                                var c = {PRET: '#166534', ECART: '#b45309'}[r.get('etat')] || '#6b7280';
                                s = '<span style="color:' + c + '">' + Ext.String.htmlEncode(v || '') + '</span>';
                            }
                            m.tdAttr = 'data-qtip="' + Ext.String.htmlEncode(s.replace(/<[^>]+>/g, '')) + '"';
                            return s;
                        }}
                ]
            }, {
                region: 'south', xtype: 'container', layout: {type: 'hbox', align: 'middle'}, padding: '8 10 8 10',
                items: [
                    {xtype: 'component', itemId: 'resumeBlImportes', flex: 1, html: ''},
                    {xtype: 'button', itemId: 'btnCreerBlImportes', text: 'Créer les 0 BL', disabled: true, cls: 'btn-primary',
                        margin: '0 8 0 0', handler: function (b) { me.creer(b); }},
                    {xtype: 'button', itemId: 'btnFermerBlImportes', text: 'Fermer', handler: function () { me.close(); }}
                ]
            }];
        me.callParent();
        me.on('afterrender', me.charger, me);
        me.on('close', function () {
            var g = Ext.getCmp('OderGrid');
            if (me.modifie && g && !g.isDestroyed) {
                g.getStore().load();
            }
        });
    },

    champ: function (id) {
        return this.down('#' + id);
    },

    /** Bouton arme (premier clic de la confirmation) : la selection ne change plus. */
    arme: function () {
        var b = this.champ('btnCreerBlImportes');
        return !!(b && b.prestigeConfirmation);
    },

    charger: function () {
        var me = this;
        me.setLoading('Lecture des commandes importées…');
        Ext.Ajax.request({
            url: me.URL + 'bl-a-creer', method: 'GET', timeout: 120000,
            success: function (resp) {
                me.setLoading(false);
                var o = Ext.JSON.decode(resp.responseText, true) || {};
                if (!o.success) {
                    me.champ('resumeBlImportes').update('<span style="color:#b91c1c">' + Ext.String.htmlEncode(o.msg || 'Lecture impossible.') + '</span>');
                    return;
                }
                me.store.loadData((o.data || []).map(function (b) {
                    /* demande du 01/12 : de deux commandes au meme numero, seule la premiere est cochee d'office */
                    /* numero semblable deja saisi (R7-123 pour R7123) : signale, se coche a la main */
                    return Ext.apply({coche: b.etat === 'PRET' && !b.doublonDe && !b.semblable}, b);
                }));
                me.majBouton();
            },
            failure: function (resp) {
                me.setLoading(false);
                var o = Ext.JSON.decode(resp.responseText, true) || {};
                me.champ('resumeBlImportes').update('<span style="color:#b91c1c">' + Ext.String.htmlEncode(o.msg || 'Le serveur ne répond pas.') + '</span>');
            }
        });
    },

    coches: function () {
        var l = [];
        this.store.each(function (r) {
            if (r.get('coche') && r.get('creable') && !r.get('resultat')) {
                l.push({orderId: r.get('orderId'), date: Ext.Date.format(r.get('date'), 'Y-m-d')});
            }
        });
        return l;
    },

    majBouton: function () {
        var me = this, b = me.champ('btnCreerBlImportes'), n = me.coches().length, compte = {};
        if (!b || me.enCours) {
            return;
        }
        b.setText('Créer les ' + n + ' BL');
        b.setDisabled(n === 0);
        if (me.bilanAffiche) {
            return;
        }
        me.store.each(function (r) {
            compte[r.get('etat')] = (compte[r.get('etat')] || 0) + 1;
            if (r.get('fraisASaisir')) {
                compte.FRAIS = (compte.FRAIS || 0) + 1;
            }
        });
        var p = [];
        Ext.each([['PRET', 'prêt(s)'], ['ECART', 'avec écart'], ['A_RECONCILIER', 'à réconcilier'], ['MONTANTS_INCONNUS', 'sans montants'],
            ['DEJA_SAISI', 'déjà saisi(s)'], ['SANS_LIGNE', 'sans ligne'],
            /* demande du 24/12 : case des frais cochee sur la fiche du grossiste, aucune ligne de frais dans le fichier */
            ['FRAIS', 'sans frais d\'expédition (à saisir avant l\'entrée en stock)']], function (e) {
            if (compte[e[0]]) {
                p.push(compte[e[0]] + ' ' + e[1]);
            }
        });
        me.champ('resumeBlImportes').update(me.store.getCount() + ' commande(s)' + (p.length ? ' : ' + p.join(', ') : ''));
    },

    creer: function (b) {
        var me = this, bls = me.coches();
        if (!bls.length || me.enCours) {
            return;
        }
        PrestigeConfirmation.bouton(b, 'Confirmer : créer ' + bls.length + ' BL ?', function () {
            /* grise des le clic de confirmation : un double clic n'envoie qu'une fois */
            me.enCours = true;
            b.disable();
            b.setText('Création en cours…');
            me.setLoading('Création de ' + bls.length + ' bon(s) de livraison…');
            Ext.Ajax.request({
                url: me.URL + 'bl-creation', method: 'POST', timeout: 1800000,
                headers: {'Content-Type': 'application/json'},
                params: Ext.JSON.encode({bls: bls}),
                success: function (resp) {
                    me.fin(Ext.JSON.decode(resp.responseText, true) || {});
                },
                failure: function (resp) {
                    var o = Ext.JSON.decode(resp.responseText, true) || {};
                    me.fin({success: false, msg: o.msg || (resp.status === 403 ? 'Droit manquant' : 'Le serveur ne répond pas.')});
                }
            });
        });
    },

    fin: function (o) {
        var me = this;
        me.setLoading(false);
        me.enCours = false;
        if (!o.success) {
            me.champ('resumeBlImportes').update('<span style="color:#b91c1c"><b>' + Ext.String.htmlEncode(o.msg || 'Création impossible.') + '</b></span>');
            me.majBouton();
            return;
        }
        me.modifie = o.crees > 0;
        me.appliquerBilan(o.bilan || []);
        me.bilanAffiche = true;
        me.champ('resumeBlImportes').update('<b>Bilan :</b> ' + o.crees + ' BL créé(s), ' + o.ignores + ' ignoré(s), '
                + '<span style="color:' + (o.echecs ? '#b91c1c' : 'inherit') + '">' + o.echecs + ' en échec</span>.'
                + ' Les BL créés sont dans la liste des bons de livraison.');
        me.majBouton();
    },

    /** Bilan reporte en un seul passage et un seul dessin (memes raisons que l'import en masse). */
    appliquerBilan: function (bilan) {
        var me = this, parId = {}, g = me.champ('grilleBlImportes');
        me.store.each(function (rec) {
            parId[rec.get('orderId')] = rec;
        });
        me.store.suspendEvents();
        try {
            Ext.each(bilan, function (r) {
                var rec = parId[r.orderId];
                if (rec) {
                    rec.set({resultat: r.resultat, raison: r.raison || '', reference: r.reference || '', coche: false});
                    rec.commit(true);
                }
            });
        } finally {
            me.store.resumeEvents();
        }
        if (g && g.getView().rendered) {
            var el = g.getView().getEl().dom, haut = el.scrollTop;
            g.getView().refresh();
            el.scrollTop = haut;
        }
    }
});
