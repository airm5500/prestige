/* global Ext */

/*
 * PLAN DU 27/12, POINT 7 : PRODUITS EN RUPTURE DU TABLEAU DE BORD, A COCHER PUIS A SUGGERER.
 *
 * Ouverte par la tuile et par l'alerte « Ruptures ». La periode d'analyse se choisit en haut (90 derniers jours au
 * depart, comme la tuile) ; les produits se cochent un par un ou tous d'un coup. Ceux deja en commande ou deja dans une
 * suggestion sont signales et « Tout cocher » les laisse de cote ; on peut toujours en cocher un a la main.
 * « Suggérer » cree une suggestion par grossiste, au calcul habituel de reapprovisionnement ; les quantites se changent
 * ensuite dans la suggestion. La fenetre reste ouverte et la liste est relue : les produits suggeres sont signales.
 */
Ext.define('testextjs.view.tableaubord.RupturesASuggerer', {
    extend: 'Ext.window.Window',
    xtype: 'rupturesasuggerer',
    requires: ['testextjs.view.commun.ChampPeriode'],
    modal: true,
    cls: 'fen-theme',
    layout: 'fit',
    /** Vrai si l'utilisateur a le menu des suggestions de commande : cases, « Suggérer » et ouverture du menu. */
    peutSuggerer: false,
    /** Ouvre le menu des suggestions (donne par le tableau de bord). */
    ouvrirSuggestions: Ext.emptyFn,

    initComponent: function () {
        var me = this, taille = Ext.getBody().getViewSize(), auj = Ext.Date.clearTime(new Date()), enc = Ext.String.htmlEncode;
        me.magasin = Ext.create('Ext.data.Store', {
            fields: ['id', 'libelle', 'cip', 'derniereVente', {name: 'vendu', type: 'int'}, 'grossiste', {name: 'stock', type: 'int'}, 'etat'],
            data: []
        });
        var avecBulle = function (v, m) {
            m.tdAttr = 'data-qtip="' + enc(enc(v || '')) + '"';
            return enc(v || '');
        };
        Ext.apply(me, {
            title: 'Produits en rupture',
            width: Math.min(980, taille.width - 40),
            height: Math.min(620, taille.height - 40),
            items: [{
                    xtype: 'gridpanel', itemId: 'rasGrille', store: me.magasin, border: false,
                    selModel: me.peutSuggerer ? Ext.create('Ext.selection.CheckboxModel', {checkOnly: false, mode: 'SIMPLE', showHeaderCheckbox: false}) : undefined,
                    viewConfig: {emptyText: '<div style="padding:16px">Aucun produit à zéro vendu sur cette période.</div>', deferEmptyText: true},
                    columns: [
                        {text: 'Produit', dataIndex: 'libelle', flex: 1, minWidth: 200, renderer: avecBulle},
                        {text: 'CIP', dataIndex: 'cip', width: 90},
                        {text: 'Dernière vente', dataIndex: 'derniereVente', width: 105, renderer: function (v) {
                                return v ? v.split('-').reverse().join('/') : '';
                            }},
                        {text: 'Vendu', dataIndex: 'vendu', width: 70, align: 'right', tooltip: 'Quantité vendue sur la période choisie'},
                        {text: 'Stock', dataIndex: 'stock', width: 60, align: 'right'},
                        {text: 'Grossiste', dataIndex: 'grossiste', width: 150, renderer: avecBulle},
                        {text: 'État', dataIndex: 'etat', width: 120, renderer: function (v) {
                                return v === 'commande' ? '<span class="ras-etat" style="color:#b42318;font-weight:bold">Déjà en commande</span>'
                                        : v === 'suggestion' ? '<span class="ras-etat" style="color:#8a5a00;font-weight:bold">En suggestion</span>' : '';
                            }}
                    ],
                    listeners: {selectionchange: function () {
                            me.majBouton();
                        }}
                }],
            dockedItems: [{
                    xtype: 'toolbar', dock: 'top', items: [
                        {xtype: 'datefield', itemId: 'rasDu', fieldLabel: 'Du', labelWidth: 22, width: 135, format: 'd/m/Y', value: Ext.Date.add(auj, Ext.Date.DAY, -90), maxValue: auj},
                        {xtype: 'datefield', itemId: 'rasAu', fieldLabel: 'au', labelWidth: 20, width: 133, format: 'd/m/Y', value: auj, maxValue: auj,
                            plugins: [{ptype: 'champperiode', debut: 'rasDu', declencher: 'rasActualiser', libelle: 'Vendus du', largeur: 260}]},
                        {text: 'Actualiser', itemId: 'rasActualiser', cls: 'fen-btn', handler: function () {
                                me.charger();
                            }},
                        '->',
                        {text: 'Tout cocher', itemId: 'rasTout', cls: 'fen-btn', hidden: !me.peutSuggerer, tooltip: 'Coche les produits qui ne sont ni en commande ni en suggestion', handler: function () {
                                me.cocherLibres();
                            }},
                        {text: 'Tout décocher', itemId: 'rasAucun', cls: 'fen-btn', hidden: !me.peutSuggerer, handler: function () {
                                me.down('#rasGrille').getSelectionModel().deselectAll();
                            }}
                    ]
                }, {
                    xtype: 'component', dock: 'bottom', itemId: 'rasNote', padding: '6 12', html: ''
                }],
            buttons: [
                {text: 'Suggérer', itemId: 'rasSuggerer', cls: 'fen-btn-principal', disabled: true, hidden: !me.peutSuggerer, handler: function () {
                        me.suggerer();
                    }},
                {text: 'Ouvrir les suggestions de commande', itemId: 'rasOuvrir', cls: 'fen-btn', hidden: !me.peutSuggerer, handler: function () {
                        me.close();
                        me.ouvrirSuggestions();
                    }},
                {text: 'Fermer', cls: 'fen-btn', handler: function () {
                        me.close();
                    }}
            ]
        });
        me.callParent(arguments);
        me.on('afterrender', function () {
            me.charger();
        }, me, {single: true});
    },

    note: function (html) {
        this.down('#rasNote').update(html);
    },

    cocherLibres: function () {
        var libres = [];
        this.magasin.each(function (r) {
            if (!r.get('etat')) {
                libres.push(r);
            }
        });
        var s = this.down('#rasGrille').getSelectionModel();
        s.deselectAll(true);
        s.select(libres);
        this.majBouton();
    },

    majBouton: function () {
        var b = this.down('#rasSuggerer'), n = this.down('#rasGrille').getSelectionModel().getSelection().length;
        b.setText(n ? 'Suggérer (' + n + ')' : 'Suggérer');
        b.setDisabled(!n || !!this.enCours);
    },

    charger: function () {
        var me = this, iso = function (id) {
            var v = me.down('#' + id).getValue();
            return v ? Ext.Date.format(v, 'Y-m-d') : '';
        }, tour = me.tour = (me.tour || 0) + 1;
        me.setLoading('Lecture des ruptures...');
        Ext.Ajax.request({
            url: '../api/v1/tableau-bord/ruptures', method: 'GET', timeout: 120000, params: {du: iso('rasDu'), au: iso('rasAu')},
            callback: function (opt, ok, r) {
                if (me.isDestroyed || tour !== me.tour) {
                    return;
                }
                me.setLoading(false);
                var o = ok ? Ext.decode(r.responseText, true) || {} : {};
                me.magasin.loadData(o.success ? o.data : []);
                me.majBouton();
                if (!o.success) {
                    me.setTitle('Produits en rupture');
                    me.note('<span style="color:#b42318">' + Ext.String.htmlEncode(o.msg || 'Liste non lue : le serveur ne répond pas.') + '</span>');
                    return;
                }
                var signales = Ext.Array.filter(o.data, function (x) {
                    return x.etat;
                }).length;
                me.setTitle('Produits en rupture (' + o.data.length + (o.tronque ? ' premiers' : '') + ')');
                me.note('Stock à zéro, vendus du ' + o.du.split('-').reverse().join('/') + ' au ' + o.au.split('-').reverse().join('/') + '.'
                        + (signales ? ' ' + signales + ' déjà en commande ou en suggestion.' : '')
                        + (o.tronque ? ' <b>Liste limitée : réduisez la période pour voir les autres.</b>' : '')
                        + (me.peutSuggerer ? ' Quantité : calcul habituel de réapprovisionnement, modifiable dans la suggestion.' : ''));
            }
        });
    },

    suggerer: function () {
        var me = this, ids = Ext.Array.map(me.down('#rasGrille').getSelectionModel().getSelection(), function (r) {
            return r.get('id');
        });
        if (!ids.length || me.enCours) {
            return;
        }
        me.enCours = true;
        me.majBouton();
        me.setLoading('Création des suggestions...');
        Ext.Ajax.request({
            url: '../api/v1/tableau-bord/ruptures/suggerer', method: 'POST', timeout: 240000, headers: {'Content-Type': 'application/json'},
            jsonData: {ids: ids},
            callback: function (opt, ok, r) {
                if (me.isDestroyed) {
                    return;
                }
                me.enCours = false;
                me.setLoading(false);
                me.majBouton();
                var o = ok ? Ext.decode(r.responseText, true) || {} : {};
                if (!o.success) {
                    PrestigeToast.afficher(o.msg || 'Les produits n\'ont pas été suggérés : le serveur n\'a pas répondu.', {niveau: 'erreur', titre: 'Suggestion', duree: 10000});
                    return;
                }
                var detail = Ext.Array.map((o.detailIgnores || []).slice(0, 5), function (x) {
                    return (x.libelle || x.nom || x.cip || x.produitId || '') + ' : ' + (x.motif || '');
                }).join(' ; ');
                PrestigeToast.afficher(o.count + ' produit' + (o.count > 1 ? 's' : '') + ' en suggestion.'
                        + (o.ignores ? ' ' + o.ignores + ' écarté' + (o.ignores > 1 ? 's' : '') + ' : ' + detail + (o.ignores > 5 ? '...' : '') : ''),
                        {niveau: o.ignores ? 'alerte' : 'ok', titre: 'Suggestion', duree: o.ignores ? 12000 : 6000});
                me.charger();
            }
        });
    }
});
