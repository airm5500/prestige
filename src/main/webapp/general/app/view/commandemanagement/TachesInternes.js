/* global Ext, PrestigeConfirmation */

/*
 * Plan du 14/12, point 9 (décisions du 15/12) : menu « Tâches en attente » (GESTION DES COMMANDES), aussi ouvert par
 * l'icône de l'en-tête. Le système crée les tâches à la validation d'une vente, sans rien demander à la caissière :
 *  - boîte ouverte (déconditionnement) : apporter une boîte de la réserve au rayon si besoin ;
 *  - prix modifié à la vente : « Garder le prix » (report sur la fiche article en option, cochée par défaut) ou
 *    « Laisser le prix de la fiche » ;
 *  - vente à stock nul (vente forcée) : vérifier le stock et la commande.
 * Confirmation dans l'icône, aucune fenêtre ; messages dans la page. Onglet « Rapport » : tâches par caissière.
 */
Ext.define('testextjs.view.commandemanagement.TachesInternes', {
    extend: 'Ext.tab.Panel',
    xtype: 'tachesinternes',
    title: 'Tâches en attente',
    requires: ['testextjs.view.commun.ChampPeriode'],

    statics: {
        TYPES: {DECONDITIONNEMENT: 'Boîte ouverte', PRIX_MODIFIE: 'Prix modifié', VENTE_STOCK_NUL: 'Vente à stock nul'},
        ETATS: {EN_ATTENTE: 'En attente', FAITE: 'Faite', ANNULEE: 'Annulée (vente annulée)'},
        enAttente: function (r, type) {
            return r.get('statut') === 'EN_ATTENTE' && (!type || type === r.get('type'));
        }
    },

    initComponent: function () {
        var me = this, T = testextjs.view.commandemanagement.TachesInternes;
        var aujourdhui = new Date(), debut = Ext.Date.add(aujourdhui, Ext.Date.DAY, -30);
        var icone = function (infobulle, cls, condition, action) {
            return {iconCls: cls, tooltip: infobulle,
                getClass: function (v, m, r) {
                    return condition(r) ? cls : 'x-hide-display';
                },
                handler: function (grid, rowIndex, colIndex, item, e) {
                    var r = grid.getStore().getAt(rowIndex);
                    if (!condition(r)) {
                        return;
                    }
                    PrestigeConfirmation.icone(e.getTarget(), 'Confirmer ?', function () {
                        me.faite(r, action(r));
                    });
                }};
        };
        var store = Ext.create('Ext.data.Store', {
            fields: ['id', 'type', 'produitId', 'cip', 'libelle', {name: 'quantite', type: 'int'}, 'detail',
                {name: 'ancienPrix', useNull: true}, {name: 'nouveauPrix', useNull: true},
                {name: 'stockAvant', useNull: true}, 'venteId', 'venteRef', 'auteurId', 'auteur', 'creeLe', 'statut',
                'traiteePar', 'traiteeLe', {name: 'reportPrix', useNull: true}, {name: 'prixFiche', useNull: true},
                {name: 'stockRayon', useNull: true}, {name: 'enRetard', type: 'boolean'}, 'message'],
            proxy: {type: 'ajax', url: '../api/v1/taches-internes', reader: {type: 'json', root: 'data'}},
            autoLoad: false,
            listeners: {
                load: function (s, recs, ok) {
                    var brut = s.getProxy().getReader().rawData || {};
                    if (brut.success === false) {
                        me.dire(brut.message || 'Lecture refusée.', true);
                    }
                    me.down('#compte').update(s.getCount() + ' tâche' + (s.getCount() > 1 ? 's' : ''));
                }
            }
        });
        var rapport = Ext.create('Ext.data.Store', {
            fields: ['auteurId', 'auteur', 'type', {name: 'nombre', type: 'int'}, {name: 'faites', type: 'int'},
                {name: 'enAttente', type: 'int'}, {name: 'annulees', type: 'int'}],
            proxy: {type: 'ajax', url: '../api/v1/taches-internes/rapport', reader: {type: 'json', root: 'data'}},
            autoLoad: false
        });
        /* onglet des taches : periode ouverte par defaut (retour Codex du 15/12, reproduit : une tache en attente plus
           ancienne que la periode etait comptee dans la pastille mais absente de la liste) ; rapport : 30 jours */
        var periode = function (prefixe, bouton) {
            return [{xtype: 'datefield', itemId: prefixe + 'Du', fieldLabel: 'Du', labelWidth: 22, width: 135,
                    format: 'd/m/Y', value: prefixe === 't' ? null : debut, maxValue: aujourdhui},
                {xtype: 'datefield', itemId: prefixe + 'Au', fieldLabel: 'au', labelWidth: 20, width: 133,
                    format: 'd/m/Y', value: aujourdhui, maxValue: aujourdhui,
                    plugins: [{ptype: 'champperiode', debut: prefixe + 'Du', declencher: bouton, libelle: 'Période',
                            largeur: 230}]}];
        };
        me.items = [{
                title: 'Tâches', itemId: 'ongletTaches', layout: {type: 'vbox', align: 'stretch'},
                dockedItems: [{xtype: 'toolbar', dock: 'top', items: [
                            {xtype: 'combobox', itemId: 'statut', fieldLabel: 'État', labelWidth: 30, width: 190,
                                editable: false, queryMode: 'local', value: 'EN_ATTENTE',
                                store: [['EN_ATTENTE', 'En attente'], ['FAITE', 'Faites'], ['ANNULEE', 'Annulées'],
                                    ['TOUTES', 'Toutes']]},
                            {xtype: 'combobox', itemId: 'type', fieldLabel: 'Type', labelWidth: 32, width: 210,
                                editable: false, queryMode: 'local', value: '',
                                store: [['', 'Tous'], ['DECONDITIONNEMENT', 'Boîtes ouvertes'],
                                    ['PRIX_MODIFIE', 'Prix modifiés'], ['VENTE_STOCK_NUL', 'Ventes à stock nul']]}
                        ].concat(periode('t', 'btnRechercher')).concat([
                            {xtype: 'button', itemId: 'btnRechercher', text: 'Rechercher', iconCls: 'fa fa-search',
                                handler: function () {
                                    me.recharger();
                                }},
                            '->', {xtype: 'component', itemId: 'compte', html: ''}
                        ])}, {xtype: 'toolbar', dock: 'top', items: [
                            {xtype: 'checkbox', itemId: 'reporterPrix', checked: true,
                                boxLabel: 'Prix gardé : le reporter sur la fiche article'},
                            {xtype: 'tbspacer', width: 16},
                            {xtype: 'component', itemId: 'message', html: ''}
                        ]}],
                items: [{
                        xtype: 'grid', itemId: 'grille', flex: 1, store: store,
                        emptyText: 'Aucune tâche.',
                        viewConfig: {getRowClass: function (r) {
                                return r.get('enRetard') ? 'tache-retard' : '';
                            }},
                        columns: [
                            {text: 'Créée le', dataIndex: 'creeLe', width: 120, renderer: function (v, m, r) {
                                    return r.get('enRetard') ? '<b style="color:#b91c1c" title="Délai dépassé">'
                                            + v + '</b>' : v;
                                }},
                            {text: 'Type', dataIndex: 'type', width: 120, renderer: function (v) {
                                    return T.TYPES[v] || v;
                                }},
                            {text: 'Article', dataIndex: 'libelle', width: 200, renderer: function (v, m, r) {
                                    return Ext.String.htmlEncode((r.get('cip') ? r.get('cip') + ' ' : '') + (v || ''));
                                }},
                            {text: 'Qté', dataIndex: 'quantite', width: 50, align: 'right'},
                            {text: 'Tâche', dataIndex: 'message', flex: 1, minWidth: 220, renderer: function (v, m) {
                                    m.tdAttr = 'style="white-space:normal"';
                                    return Ext.String.htmlEncode(v || '');
                                }},
                            {text: 'Stock rayon', dataIndex: 'stockRayon', width: 80, align: 'right'},
                            {text: 'Caissière', dataIndex: 'auteur', width: 130, renderer: Ext.String.htmlEncode},
                            {text: 'État', dataIndex: 'statut', width: 110, renderer: function (v, m, r) {
                                    var t = T.ETATS[v] || v;
                                    if (v === 'FAITE' && r.get('traiteePar')) {
                                        t += '<br><span style="color:#64748b">' + Ext.String.htmlEncode(r.get('traiteePar'))
                                                + ' le ' + r.get('traiteeLe') + '</span>';
                                    }
                                    if (r.get('reportPrix') === 1) {
                                        t += '<br><span style="color:#64748b">prix reporté sur la fiche</span>';
                                    }
                                    return t;
                                }},
                            {xtype: 'actioncolumn', width: 74, align: 'center', sortable: false, menuDisabled: true,
                                items: [
                                    icone('Fait', 'act-ico act-valider', function (r) {
                                        return T.enAttente(r) && r.get('type') !== 'PRIX_MODIFIE';
                                    }, function () {
                                        return false;
                                    }),
                                    icone('Garder le prix', 'act-ico act-valider', function (r) {
                                        return T.enAttente(r, 'PRIX_MODIFIE');
                                    }, function () {
                                        return me.down('#reporterPrix').getValue() === true;
                                    }),
                                    icone('Laisser le prix de la fiche', 'act-ico act-supprimer', function (r) {
                                        return T.enAttente(r, 'PRIX_MODIFIE');
                                    }, function () {
                                        return false;
                                    })
                                ]}
                        ]
                    }]
            }, {
                title: 'Rapport', itemId: 'ongletRapport', layout: 'fit',
                dockedItems: [{xtype: 'toolbar', dock: 'top', items: periode('r', 'btnRapport').concat([
                            {xtype: 'button', itemId: 'btnRapport', text: 'Rechercher', iconCls: 'fa fa-search',
                                handler: function () {
                                    me.chargerRapport();
                                }}])}],
                items: [{
                        xtype: 'grid', itemId: 'grilleRapport', store: rapport, emptyText: 'Aucune tâche.',
                        columns: [
                            {text: 'Caissière', dataIndex: 'auteur', flex: 1, renderer: Ext.String.htmlEncode},
                            {text: 'Type', dataIndex: 'type', width: 150, renderer: function (v) {
                                    return T.TYPES[v] || v;
                                }},
                            {text: 'Tâches', dataIndex: 'nombre', width: 90, align: 'right'},
                            {text: 'Faites', dataIndex: 'faites', width: 90, align: 'right'},
                            {text: 'En attente', dataIndex: 'enAttente', width: 90, align: 'right'},
                            {text: 'Annulées', dataIndex: 'annulees', width: 90, align: 'right'}
                        ]
                    }]
            }];
        me.callParent(arguments);
        me.on('afterrender', me.recharger, me);
        me.on('tabchange', function (p, onglet) {
            if (onglet.getItemId() === 'ongletRapport' && !me.rapportCharge) {
                me.rapportCharge = true;
                me.chargerRapport();
            }
        });
    },

    /** Message dans la page (jamais de fenêtre) ; erreur en rouge. */
    dire: function (texte, erreur) {
        this.down('#message').update(texte ? '<span style="color:' + (erreur ? '#b91c1c' : '#15803d') + '">'
                + Ext.String.htmlEncode(texte) + '</span>' : '');
    },

    jour: function (champ) {
        var d = this.down(champ).getValue();
        return d ? Ext.Date.format(d, 'Y-m-d') : '';
    },

    recharger: function () {
        var me = this, s = me.down('#grille').getStore();
        s.getProxy().extraParams = {statut: me.down('#statut').getValue(), type: me.down('#type').getValue(),
            du: me.jour('#tDu'), au: me.jour('#tAu')};
        s.load();
    },

    chargerRapport: function () {
        var me = this, s = me.down('#grilleRapport').getStore();
        s.getProxy().extraParams = {du: me.jour('#rDu'), au: me.jour('#rAu')};
        s.load();
    },

    faite: function (r, reporterPrix) {
        var me = this;
        Ext.Ajax.request({
            url: '../api/v1/taches-internes/' + encodeURIComponent(r.get('id')) + '/faite', method: 'POST',
            jsonData: {reporterPrix: reporterPrix},
            callback: function (o, succes, response) {
                var x = succes ? Ext.JSON.decode(response.responseText, true) || {} : {};
                if (x.success === true) {
                    me.dire('Tâche faite : ' + (r.get('libelle') || '') + (x.prixReporte ? ' (prix reporté sur la fiche)' : ''));
                } else {
                    me.dire(x.message || 'La tâche n\'a pas pu être traitée.', true);
                }
                me.recharger();
                if (typeof prestigeTachesBadge === 'function') {
                    prestigeTachesBadge();
                }
            }
        });
    }
});
