/* global Ext */

/*
 * Gestion des details, lot 4 (05/12/2026) : onglet « Suggestion détail » du menu Détails. Lecture seule.
 *
 *  - details dont le stock est au plus egal a leur seuil de suggestion (seuil > 0), sur l'emplacement de
 *    l'utilisateur ; boites necessaires = plafond((seuil - stock + 1) / contenance), pour que le stock apres depasse
 *    strictement le seuil (Q12, 05/12), proposees = min(necessaires, boites disponibles) : calcul fait par le serveur
 *    (SuggestionDeconditionnement), affiche tel quel ;
 *  - deux listes : « Suggestions » (a deconditionner, boites insuffisantes, aucune boite) et « Anomalies » (lien,
 *    contenance ou stock incoherents, jamais masques) ;
 *  - aucun bouton d'action ici : le deconditionnement depuis la ligne vient au lot 5.
 */
Ext.define('testextjs.view.produits.SuggestionDetail', {
    extend: 'Ext.panel.Panel',
    xtype: 'suggestiondetail',
    title: 'Suggestion détail',
    itemId: 'ongletSuggestion',
    layout: 'fit',

    initComponent: function () {
        var me = this;
        var entier = function (v) {
            return v === null || v === undefined || v === '' ? '' : Ext.util.Format.number(v, '0,000');
        };
        var gras = function (couleur) {
            return function (v) {
                var t = entier(v);
                return t === '' ? '' : '<span style="color:' + couleur + ';font-weight:bold;">' + t + '</span>';
            };
        };
        me.filtre = 'suggestions';
        me.store = new Ext.data.Store({
            fields: ['detailId', 'cipDetail', 'nomDetail', 'boiteId', 'cipBoite', 'nomBoite', 'etat', 'alerte',
                {name: 'seuil', useNull: true}, {name: 'contenance', useNull: true},
                {name: 'stockDetail', useNull: true}, {name: 'stockBoite', useNull: true},
                {name: 'besoin', useNull: true}, {name: 'necessaires', useNull: true},
                {name: 'proposees', useNull: true}, {name: 'unites', useNull: true},
                {name: 'stockApres', useNull: true}],
            pageSize: 25,
            autoLoad: false,
            proxy: {
                type: 'ajax',
                url: '../api/v1/details/suggestions',
                reader: {type: 'json', root: 'data', totalProperty: 'total'}
            },
            listeners: {
                beforeload: function (s) {
                    s.getProxy().extraParams = {filtre: me.filtre, rech: me.down('#sgRech').getValue() || ''};
                },
                load: function (s, recs, ok) {
                    var j = s.getProxy().getReader().rawData;
                    if (ok && j) {
                        me.compteurs(j);
                    }
                }
            }
        });

        Ext.apply(me, {
            tbar: [
                {xtype: 'button', itemId: 'sgFiltreSuggestions', text: 'Suggestions', enableToggle: true,
                    toggleGroup: 'sgFiltre', allowDepress: false, pressed: true,
                    tooltip: 'Détails sous leur seuil : à déconditionner, ou boîtes insuffisantes',
                    handler: function () {
                        me.choisir('suggestions');
                    }},
                {xtype: 'button', itemId: 'sgFiltreAnomalies', text: 'Anomalies', enableToggle: true,
                    toggleGroup: 'sgFiltre', allowDepress: false,
                    tooltip: 'Lien boîte / détail, contenance ou stock incohérents : à corriger',
                    handler: function () {
                        me.choisir('anomalies');
                    }},
                {xtype: 'textfield', itemId: 'sgRech', fieldLabel: 'Recherche', labelWidth: 62, width: 300,
                    emptyText: 'CIP ou désignation (boîte ou détail)', enableKeyEvents: true,
                    listeners: {specialkey: function (f, e) {
                            if (e.getKey() === e.ENTER) {
                                me.charger();
                            }
                        }}},
                {xtype: 'button', itemId: 'sgBtnRechercher', text: 'Rechercher', iconCls: 'searchicon',
                    handler: function () {
                        me.charger();
                    }},
                '->',
                {xtype: 'tbtext', itemId: 'sgEmplacement', text: ''}
            ],
            items: [{
                    xtype: 'grid',
                    itemId: 'sgGrille',
                    cls: 'sg-grille',
                    store: me.store,
                    viewConfig: {
                        emptyText: 'Aucune ligne.',
                        deferEmptyText: false,
                        getRowClass: function (r) {
                            return {BOITES_INSUFFISANTES: 'sg-insuffisant', AUCUNE_BOITE: 'sg-aucune',
                                ANOMALIE: 'sg-anomalie'}[r.get('etat')] || '';
                        }
                    },
                    /* 14 colonnes a 1280 px : en-tetes sur deux lignes, chiffres resserres ; designations et alerte
                       completes dans l'info-bulle, libelle court dans la cellule. */
                    /* pas de tri ni de menu : la liste est paginee par le serveur, trier la seule page affichee
                       tromperait ; l'ordre est celui du serveur (a deconditionner, insuffisantes, aucune boite) */
                    columns: {defaults: {sortable: false, menuDisabled: true}, items: [
                        {header: 'CIP boîte', dataIndex: 'cipBoite', width: 82},
                        {header: 'Désignation boîte', dataIndex: 'nomBoite', flex: 2, renderer: me.texte},
                        {header: 'CIP détail', dataIndex: 'cipDetail', width: 90},
                        {header: 'Désignation détail', dataIndex: 'nomDetail', flex: 2, renderer: me.texte},
                        {header: 'Stock<br>boîte', dataIndex: 'stockBoite', width: 60, align: 'center',
                            renderer: entier, tooltip: 'Boîtes disponibles sur votre emplacement'},
                        {header: 'Stock<br>détail (u)', dataIndex: 'stockDetail', width: 72, align: 'center',
                            renderer: entier, tooltip: 'Unités de détail sur votre emplacement'},
                        {header: 'Seuil<br>(u)', dataIndex: 'seuil', width: 52, align: 'center', renderer: entier,
                            tooltip: 'Seuil de suggestion du détail, en unités'},
                        {header: 'Conte-<br>nance', dataIndex: 'contenance', width: 62, align: 'center',
                            renderer: entier, tooltip: 'Unités de détail par boîte'},
                        {header: 'Besoin<br>(u)', dataIndex: 'besoin', width: 56, align: 'center', renderer: entier,
                            tooltip: 'Seuil − stock détail'},
                        {header: 'Boîtes<br>néc.', dataIndex: 'necessaires', width: 54, align: 'center',
                            renderer: entier, tooltip: 'Boîtes nécessaires pour dépasser le seuil'},
                        {header: 'Boîtes<br>prop.', dataIndex: 'proposees', width: 54, align: 'center',
                            renderer: gras('#c0392b'), tooltip: 'Boîtes proposées, selon les boîtes disponibles'},
                        {header: 'Unités<br>(+u)', dataIndex: 'unites', width: 54, align: 'center',
                            renderer: gras('#1e7e34'), tooltip: 'Unités de détail obtenues'},
                        {header: 'Stock<br>après (u)', dataIndex: 'stockApres', width: 72, align: 'center',
                            renderer: entier, tooltip: 'Stock détail estimé après l\'opération'},
                        {header: 'Alerte', dataIndex: 'alerte', width: 185, renderer: function (v, meta, r) {
                                if (!v) {
                                    return '';
                                }
                                meta.tdAttr = 'data-qtip="' + Ext.String.htmlEncode(Ext.String.htmlEncode(v)) + '"';
                                return Ext.String.htmlEncode(me.self.alerteCourte(r.get('etat'), v));
                            }}
                    ]},
                    bbar: {
                        xtype: 'pagingtoolbar',
                        store: me.store,
                        displayInfo: true,
                        displayMsg: 'Nombre de lignes : {0} - {1} sur {2}',
                        emptyMsg: 'Nombre de lignes : 0'
                    }
                }],
            listeners: {
                /* chargement a la premiere ouverture de l'onglet seulement : le menu Détails ne ralentit pas */
                activate: function () {
                    if (!me.dejaCharge) {
                        me.dejaCharge = true;
                        me.charger();
                    }
                }
            }
        });
        me.callParent(arguments);
    },

    afterRender: function () {
        this.callParent(arguments);
        if (!document.getElementById('sg-style')) {
            var st = document.createElement('style');
            st.id = 'sg-style';
            st.textContent = '.sg-insuffisant .x-grid-cell{background:#fff4e0 !important}'
                    + '.sg-aucune .x-grid-cell,.sg-anomalie .x-grid-cell{background:#fdecea !important}'
                    /* en-tetes sur deux lignes : marge du theme (10 px de chaque cote) reduite, sinon « SEUIL (U) » est coupe */
                    + '.sg-grille .x-column-header-align-center .x-column-header-inner{padding-left:3px !important;padding-right:3px !important}';
            (document.head || document.documentElement).appendChild(st);
        }
    },

    statics: {
        /** Libelle court de la cellule ; le message entier est dans l'info-bulle. */
        alerteCourte: function (etat, v) {
            if (etat === 'BOITES_INSUFFISANTES') {
                return '⚠ Boîtes insuffisantes';
            }
            if (etat === 'AUCUNE_BOITE') {
                return '⛔ Aucune boîte disponible';
            }
            return String(v || '').split(' : ')[0].replace(/\.$/, '');
        }
    },

    texte: function (v, meta) {
        if (v && meta) {
            meta.tdAttr = 'data-qtip="' + Ext.String.htmlEncode(Ext.String.htmlEncode(v)) + '"';
        }
        return Ext.String.htmlEncode(v || '');
    },

    choisir: function (filtre) {
        this.filtre = filtre;
        this.charger();
    },

    charger: function () {
        this.store.loadPage(1);
    },

    compteurs: function (j) {
        this.down('#sgFiltreSuggestions').setText('Suggestions (' + (j.nbSuggestions || 0) + ')');
        this.down('#sgFiltreAnomalies').setText('Anomalies (' + (j.nbAnomalies || 0) + ')');
        this.down('#sgEmplacement').setText('Stocks de l\'emplacement ' + Ext.String.htmlEncode(j.emplacementNom || j.emplacement || ''));
    }
});
