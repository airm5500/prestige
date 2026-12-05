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
 *  - lot 5 (05/12) : une icone par ligne (Q4) deconditionne les boites proposees. Premier clic : « 2 boîtes → +20 u ? »
 *    a la place de l'icone (PrestigeConfirmation, aucune fenetre) ; second clic : l'operation, avec une cle
 *    d'idempotence (double clic, relance : une seule operation). Le serveur reverifie tout sous verrou et refuse en
 *    clair si la ligne a change ; le resultat (ou le refus) s'affiche au-dessus de la liste, qui est recalculee.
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
            dockedItems: [{
                    xtype: 'toolbar', dock: 'top', itemId: 'sgBandeau', hidden: true,
                    items: [{xtype: 'tbtext', itemId: 'sgResultat', text: ''}, '->',
                        {xtype: 'button', text: '✕', tooltip: 'Masquer', handler: function (b) {
                                b.up('toolbar').hide();
                            }}]
                }],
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
                    listeners: {
                        /* l'icone de la ligne : premier clic, confirmation dans l'icone ; second clic, l'operation */
                        cellclick: function (view, td, ci, r, tr, ri, e) {
                            var cible = e.getTarget('.sg-deco');
                            if (cible) {
                                me.armer(r, cible);
                            }
                        }
                    },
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
                            }},
                        /* sans dataIndex : la colonne ne double pas « Boîtes prop. » (lectures et exports par champ) */
                        {header: '', itemId: 'sgAction', width: 40, align: 'center',
                            tooltip: 'Déconditionner les boîtes proposées', renderer: function (x, meta, r) {
                                var v = r.get('proposees');
                                if (!me.self.deconditionnable(r.get('etat'), v)) {
                                    return '';
                                }
                                return '<img class="sg-deco" src="resources/images/icons/fam/cut.png" role="button" alt="Déconditionner"'
                                        + ' style="cursor:pointer;vertical-align:middle" data-qtip="'
                                        + Ext.String.htmlEncode('Déconditionner ' + me.self.libelle(v, r.get('unites'))) + '">';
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
        /** Une ligne a une icone : a deconditionner ou boites insuffisantes, avec au moins une boite proposee. */
        deconditionnable: function (etat, proposees) {
            return (etat === 'A_DECONDITIONNER' || etat === 'BOITES_INSUFFISANTES') && proposees > 0;
        },
        libelle: function (boites, unites) {
            return boites + ' boîte' + (boites > 1 ? 's' : '') + ' → +' + unites + ' u';
        },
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

    /** Premier clic sur l'icone : la confirmation s'affiche a sa place ; le second clic deconditionne. */
    armer: function (r, cible) {
        var me = this;
        if (me.enCours || !window.PrestigeConfirmation) {
            return;
        }
        PrestigeConfirmation.icone(cible, me.self.libelle(r.get('proposees'), r.get('unites')) + ' ?', function () {
            me.deconditionner(r);
        });
    },

    deconditionner: function (r) {
        var me = this;
        if (me.enCours) {
            return;
        }
        me.enCours = true;
        /* une cle par ligne affichee : un second envoi de la meme ligne rend l'operation deja faite */
        if (!r.cleOperation) {
            r.cleOperation = 'sgd-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
        }
        var nom = r.get('cipDetail') + ' ' + r.get('nomDetail');
        me.setLoading('Déconditionnement…');
        Ext.Ajax.request({
            method: 'POST',
            url: '../api/v1/details/suggestions/deconditionner',
            headers: {'Content-Type': 'application/json'},
            jsonData: {cle: r.cleOperation, detailId: r.get('detailId'), boites: r.get('proposees'),
                stockBoiteVu: r.get('stockBoite'), stockDetailVu: r.get('stockDetail')},
            callback: function (o, ok, rep) {
                me.setLoading(false);
                me.enCours = false;
                var j = Ext.JSON.decode((rep && rep.responseText) || '{}', true) || {};
                if (j.success === true) {
                    me.bandeau(true, '✔ ' + nom + ' : ' + me.self.libelle(j.boites, j.unites) + ' ; stock boîte '
                            + j.stockBoiteAvant + ' → ' + j.stockBoiteApres + ', stock détail ' + j.stockDetailAvant
                            + ' → ' + j.stockDetailApres + (j.rejoue ? ' (opération déjà faite, rien de plus).' : '.'));
                } else {
                    me.bandeau(false, '⛔ ' + nom + ' : ' + (j.msg || ('L\'opération a échoué (' + (rep ? rep.status : '') + ') : rien n\'a été déconditionné.')));
                }
                me.store.load();
            }
        });
    },

    bandeau: function (succes, texte) {
        var b = this.down('#sgBandeau');
        this.down('#sgResultat').setText('<span style="font-weight:bold;color:' + (succes ? '#1e7e34' : '#c0392b') + '">'
                + Ext.String.htmlEncode(texte) + '</span>');
        b.show();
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
