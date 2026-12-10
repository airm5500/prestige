/* global Ext */

/*
 * Analyse article.
 *
 * Deux lectures de l'assortiment vendu sur une periode :
 *   - la matrice marge x rotation : quatre quadrants (champions, rentables mais lents, volume fort peu
 *     rentable, produits a risque), chacun avec sa decision pratique, et la liste des produits ;
 *   - les produits achetes ensemble : les paires les plus frequentes sur un meme ticket ;
 *   - (le suivi equivalence a ete deplace dans Commandes en cours le 10/10 : ecran SuiviEquivalence).
 * Tout est recalcule depuis les ventes et le stock actuel ; les seuils « eleve / faible » valent par defaut
 * les medianes de l'assortiment et se modifient dans la barre d'outils.
 */
Ext.define('testextjs.view.analyseArticle.AnalyseArticleManager', {
    extend: 'Ext.panel.Panel',
    xtype: 'analysearticle',

    frame: true,
    title: 'Analyse article',
    iconCls: 'icon-grid',
    width: '97%',
    height: Ext.getBody() ? Ext.getBody().getViewSize().height * 0.85 : 700,
    minHeight: 570,
    cls: 'custompanel',
    layout: 'fit',

    /** Les quatre quadrants, dans l'ordre d'affichage (memes textes que le serveur). */
    QUADRANTS: [
        {quadrant: 1, libelle: 'Champions', couleur: '#177a17', axes: 'Marge élevée · rotation élevée'},
        {quadrant: 2, libelle: 'Rentables mais lents', couleur: '#1565c0', axes: 'Marge élevée · rotation faible'},
        {quadrant: 3, libelle: 'Volume fort, peu rentable', couleur: '#b26a00', axes: 'Marge faible · rotation élevée'},
        {quadrant: 4, libelle: 'Produits à risque', couleur: '#a00000', axes: 'Marge faible · rotation faible'}
    ],

    initComponent: function () {
        var me = this;
        me.articleStore = Ext.create('Ext.data.Store', {
            fields: ['produitId', 'cip', 'libelle', 'familleId', 'rayonId', 'grossisteId',
                {name: 'quantite', type: 'int'}, {name: 'tickets', type: 'int'}, {name: 'montant', type: 'int'},
                {name: 'montantHt', type: 'int'}, {name: 'achat', type: 'int'}, {name: 'marge', type: 'int'},
                {name: 'tauxMarge', type: 'float'}, {name: 'stock', type: 'int'}, {name: 'rotation', type: 'float'},
                {name: 'couverture', type: 'float'}, {name: 'valeurStock', type: 'int'}, 'classe',
                {name: 'quadrant', type: 'int'}, 'quadrantLibelle', 'decision'],
            pageSize: 50,
            proxy: {
                type: 'ajax',
                url: '../api/v1/analyse-article/matrice',
                timeout: 600000,
                extraParams: {typePeriode: 'TROIS_MOIS'},
                reader: {type: 'json', root: 'data', totalProperty: 'total'}
            }
        });
        me.paireStore = Ext.create('Ext.data.Store', {
            fields: ['produit1Id', 'cip1', 'libelle1', 'produit2Id', 'cip2', 'libelle2',
                {name: 'tickets', type: 'int'}, {name: 'tickets1', type: 'int'}, {name: 'tickets2', type: 'int'},
                {name: 'part1', type: 'float'}, {name: 'part2', type: 'float'}],
            proxy: {
                type: 'ajax',
                url: '../api/v1/analyse-article/paires',
                timeout: 600000,
                extraParams: {typePeriode: 'TROIS_MOIS', minimum: 3, limite: 100},
                reader: {type: 'json', root: 'data', totalProperty: 'total'}
            }
        });
        Ext.applyIf(me, {
            dockedItems: me.barreOutils(),
            items: [{
                    xtype: 'tabpanel',
                    itemId: 'ongletsAnalyse',
                    tabBar: {items: me.actionsOnglets()},
                    /* retours du 10/10 : « Suivi équivalence » est dans Commandes en cours (entre Alertes et Tableau de bord) */
                    items: [me.ongletMatrice(), me.ongletPaires()]
                }]
        });
        me.callParent(arguments);
    },

    /** Les choix de periode : ceux du fichier de configuration s'il est charge, sinon la liste standard. */
    choixPeriodes: function () {
        return (window.PrestigeAnalyse && window.PrestigeAnalyse.CHOIX) || [
            {id: 'TROIS_SEMAINES', libelle: '3 dernières semaines'}, {id: 'TROIS_MOIS', libelle: '3 derniers mois'},
            {id: 'SIX_MOIS', libelle: '6 derniers mois'}, {id: 'TROIS_ANS', libelle: '3 dernières années'},
            {id: 'LIBRE', libelle: 'Période libre'}];
    },

    /* Retours du 07/10 : la barre unique debordait a 1366 px (« Créer un inventaire » coupe) : deux lignes, la
       periode et l'analyse en haut, les seuils et les actions en dessous. */
    /*
     * Retours du 10/10 : la periode et les criteres (marge elevee, rotation) sur la premiere ligne, avant « Analyser » ;
     * « Créer un inventaire », « Exporter Excel » et « Imprimer » a droite, sur la ligne des onglets (actionsOnglets).
     */
    barreOutils: function () {
        var me = this, ligne = [];
        Ext.each(me.elementsBarre(), function (it) {
            if (it === '->') {
                return false; // les actions suivent : elles vont sur la ligne des onglets
            }
            ligne.push(it);
        });
        return [{xtype: 'toolbar', dock: 'top', itemId: 'barreCriteres', items: ligne}];
    },

    actionsOnglets: function () {
        var items = this.elementsBarre(), i = items.indexOf('->');
        return [{xtype: 'tbfill'}].concat(items.slice(i + 1));
    },

    elementsBarre: function () {
        var me = this;
        return [{
                    xtype: 'combobox',
                    // « typePeriode » : le selecteur de periodes commun reconnait cet identifiant et ne pose
                    // pas un second selecteur.
                    itemId: 'typePeriode',
                    fieldLabel: 'Période',
                    labelWidth: 50,
                    width: 210,
                    store: Ext.create('Ext.data.Store', {fields: ['id', 'libelle'], data: me.choixPeriodes()}),
                    valueField: 'id',
                    displayField: 'libelle',
                    queryMode: 'local',
                    editable: false,
                    value: 'TROIS_MOIS'
                }, {
                    xtype: 'datefield', fieldLabel: 'Du', itemId: 'dtStart', labelWidth: 20, width: 130,
                    submitFormat: 'Y-m-d', maxValue: new Date(), format: 'd/m/Y', value: new Date(), disabled: true
                }, {
                    xtype: 'datefield', fieldLabel: 'Au', itemId: 'dtEnd', labelWidth: 20, width: 130,
                    submitFormat: 'Y-m-d', maxValue: new Date(), format: 'd/m/Y', value: new Date(), disabled: true
                }, '-', {
                    // Les seuils : vides, ce sont les medianes de l'assortiment qui s'appliquent (rappelees
                    // dans l'en-tete de la matrice) ; saisis, ils remplacent les medianes.
                    xtype: 'numberfield', itemId: 'seuilMarge', fieldLabel: 'Marge élevée ≥', labelWidth: 106,
                    width: 184, minValue: 0, maxValue: 100, allowDecimals: true, decimalPrecision: 1,
                    emptyText: 'médiane', hideTrigger: true
                }, {
                    xtype: 'displayfield', value: '%', margin: '0 8 0 2'
                }, {
                    /*
                     * LA ROTATION SE LIT EN JOURS DE COUVERTURE PAR DEFAUT (21/09) : « lent = plus de N jours
                     * de stock », ce qu'un pharmacien lit sans calcul. Le ratio vendu / stock reste au choix.
                     * Le seuil suit le mode : une couverture maximale en jours, ou une rotation minimale.
                     */
                    xtype: 'combobox', itemId: 'modeRotation', fieldLabel: 'Rotation', labelWidth: 62, width: 215,
                    store: Ext.create('Ext.data.ArrayStore', {
                        fields: ['code', 'libelle'],
                        data: [['JOURS', 'en jours de couv.'], ['RATIO', 'en ratio vendu/stock']]
                    }),
                    valueField: 'code', displayField: 'libelle', queryMode: 'local', editable: false, value: 'JOURS'
                }, {
                    xtype: 'numberfield', itemId: 'seuilRotation', fieldLabel: 'Élevée si couv. ≤', labelWidth: 128,
                    width: 208, minValue: 0, allowDecimals: true, decimalPrecision: 2, emptyText: 'médiane',
                    hideTrigger: true
                }, {
                    xtype: 'displayfield', itemId: 'uniteRotation', value: 'j', margin: '0 8 0 2'
                }, {
                    text: 'Analyser', itemId: 'analyser', iconCls: 'x-tbar-loading'
                }, '->', {
                    text: 'Créer un inventaire', itemId: 'creerInventaire', iconCls: 'addicon',
                    tooltip: 'Un inventaire des produits cochés, ou de tous les produits affichés'
                }, {
                    text: 'Exporter Excel', itemId: 'exporterExcel', iconCls: 'export_excel_icon'
                }, {
                    text: 'Imprimer', itemId: 'imprimer', iconCls: 'printable'
                }];
    },

    /* ------------------------------------------------------------------ matrice marge x rotation */

    ongletMatrice: function () {
        var me = this;
        var filtreDistant = function (url) {
            return Ext.create('Ext.data.Store', {
                idProperty: 'id',
                fields: [{name: 'id', type: 'string'}, {name: 'libelle', type: 'string'}],
                autoLoad: false,
                pageSize: 9999,
                proxy: {type: 'ajax', url: url, reader: {type: 'json', root: 'data', totalProperty: 'total'}}
            });
        };
        var combo = function (itemId, libelle, store) {
            return {
                xtype: 'combobox', itemId: itemId, fieldLabel: libelle, labelWidth: 92, width: 230,
                store: store, pageSize: 999, valueField: 'id', displayField: 'libelle', typeAhead: true,
                queryMode: 'remote', minChars: 2, emptyText: 'Tous'
            };
        };
        var nombre = function (v) {
            return Ext.util.Format.number(v || 0, '0,000');
        };
        var operateur = function (itemId, libelle) {
            return {
                xtype: 'combobox', itemId: itemId, fieldLabel: libelle, labelWidth: libelle.length > 6 ? 92 : 40,
                width: libelle.length > 6 ? 152 : 100,
                store: Ext.create('Ext.data.ArrayStore', {
                    fields: ['code', 'libelle'],
                    data: [['', '—'], ['>=', '≥'], ['<=', '≤'], ['=', '='], ['>', '>'], ['<', '<'], ['!=', '≠']]
                }),
                valueField: 'code', displayField: 'libelle', queryMode: 'local', editable: false, value: ''
            };
        };
        return {
            title: 'Matrice marge × rotation',
            itemId: 'ongletMatrice',
            xtype: 'panel',
            layout: {type: 'vbox', align: 'stretch'},
            items: [{
                    // Les quatre quadrants : un clic filtre la liste sur le quadrant (second clic : tous).
                    xtype: 'panel',
                    itemId: 'quadrants',
                    border: false,
                    height: 168,
                    cls: 'analyse-article-quadrants',
                    tpl: new Ext.XTemplate(
                        '<div class="aa-entete">{entete}</div>',
                        '<div class="aa-grille">',
                        '<tpl for="quadrants">',
                        '<div class="aa-quadrant {[values.actif ? "aa-actif" : ""]}" data-quadrant="{quadrant}" style="border-top:4px solid {couleur};">',
                        '<div class="aa-titre" style="color:{couleur};">{libelle}</div>',
                        '<div class="aa-axes">{axes}</div>',
                        '<div class="aa-chiffres"><b>{produits}</b> produit(s) · CA <b>{[this.n(values.montant)]}</b> ({partCa} %) · marge <b>{[this.n(values.marge)]}</b> · stock <b>{[this.n(values.valeurStock)]}</b></div>',
                        '<div class="aa-decision">{decision}</div>',
                        '</div>',
                        '</tpl>',
                        '</div>',
                        {n: nombre}),
                    data: {entete: 'Choisissez une période puis cliquez sur Analyser.', quadrants: []}
                }, {
                    xtype: 'toolbar',
                    items: [{
                            xtype: 'combobox', itemId: 'filtreQuadrant', fieldLabel: 'Quadrant', labelWidth: 55, width: 240,
                            store: Ext.create('Ext.data.ArrayStore', {
                                data: [[0, 'Tous']].concat(Ext.Array.map(me.QUADRANTS, function (q) {
                                    return [q.quadrant, q.libelle];
                                })),
                                fields: [{name: 'value', type: 'int'}, 'libelle']
                            }),
                            valueField: 'value', displayField: 'libelle', queryMode: 'local', editable: false, value: 0
                        },
                        combo('filtreRayon', 'Emplacement', filtreDistant('../api/v1/common/rayons')),
                        combo('filtreFamille', 'Famille', filtreDistant('../api/v1/common/famillearticles')),
                        combo('filtreGrossiste', 'Grossiste', filtreDistant('../api/v1/common/grossiste'))]
                }, {
                    /* retours du 07/10 : seconde ligne de filtres (« Qté vendue » etait coupe a 1366 px) */
                    xtype: 'toolbar',
                    items: [{
                            xtype: 'textfield', itemId: 'recherche', fieldLabel: 'Produit', labelWidth: 50, width: 200,
                            emptyText: 'CIP ou libellé', enableKeyEvents: true
                        },
                        /*
                         * FILTRES A OPERATEURS sur le stock et la quantite vendue (21/09), sur la meme ligne que les
                         * autres filtres. Un produit vendu le matin meme peut etre a stock zero au moment ou l'on
                         * regarde ; « stock ≥ 1 » l'ecarte d'un geste, « quantite ≥ 5 » ecarte l'anecdotique.
                         */
                        operateur('filtreStockOp', 'Stock'), {
                            xtype: 'numberfield', itemId: 'filtreStockVal', width: 70, minValue: -99999, hideTrigger: true,
                            emptyText: 'valeur', enableKeyEvents: true
                        }, operateur('filtreQteOp', 'Qté vendue'), {
                            xtype: 'numberfield', itemId: 'filtreQteVal', width: 70, minValue: 0, hideTrigger: true,
                            emptyText: 'valeur', enableKeyEvents: true
                        }, {
                            text: 'Effacer les filtres', itemId: 'effacerFiltres'
                        }, '->', {
                            xtype: 'tbtext', itemId: 'rappelFiltres', text: '', margin: '0 8 0 0'
                        }, {
                            xtype: 'tbtext', itemId: 'compteCoches', text: ''
                        }]
                }, {
                    xtype: 'gridpanel',
                    itemId: 'grilleArticles',
                    flex: 1,
                    store: me.articleStore,
                    selModel: Ext.create('Ext.selection.CheckboxModel', {mode: 'MULTI', checkOnly: true}),
                    viewConfig: {
                        columnLines: true,
                        deferEmptyText: false,
                        emptyText: '<div style="padding:12px">Aucun produit vendu sur la période.</div>'
                    },
                    bbar: Ext.create('Ext.PagingToolbar', {store: me.articleStore, displayInfo: true}),
                    columns: [
                        {
                            header: 'Quadrant', dataIndex: 'quadrant', width: 150,
                            renderer: function (v, meta, ligne) {
                                var q = me.QUADRANTS[v - 1];
                                if (!q) {
                                    return '';
                                }
                                meta.tdAttr = 'data-qtip="' + Ext.String.htmlEncode(ligne.get('decision')) + '"';
                                return '<b style="color:' + q.couleur + '">' + q.libelle + '</b>';
                            }
                        },
                        {header: 'CIP', dataIndex: 'cip', width: 85},
                        {header: 'Produit', dataIndex: 'libelle', flex: 1},
                        {header: 'Qté', dataIndex: 'quantite', width: 60, align: 'right',
                            tooltip: 'Quantité vendue sur la période analysée'},
                        {header: 'Tickets', dataIndex: 'tickets', width: 65, align: 'right',
                            tooltip: 'Nombre de ventes distinctes contenant le produit'},
                        {header: 'Chiffre', dataIndex: 'montant', width: 95, align: 'right', xtype: 'numbercolumn', format: '0,000.',
                            tooltip: 'Montant TTC vendu sur la période'},
                        {header: 'Marge', dataIndex: 'marge', width: 90, align: 'right', xtype: 'numbercolumn', format: '0,000.',
                            tooltip: 'Marge = (TTC − remise − TVA) − prix d\'achat × quantité'},
                        {header: 'Taux %', dataIndex: 'tauxMarge', width: 65, align: 'right', xtype: 'numbercolumn', format: '0.0',
                            tooltip: 'Taux de marge = marge ÷ montant HT'},
                        {header: 'Stock', dataIndex: 'stock', width: 60, align: 'right',
                            tooltip: 'Stock disponible au moment de l\'analyse'},
                        {
                            header: 'Rotation', dataIndex: 'rotation', width: 70, align: 'right',
                            tooltip: 'Rotation = quantité vendue sur la période ÷ stock actuel',
                            /*
                             * L'INFOBULLE SUR LA VALEUR (21/09) : la formule AVEC les nombres de la ligne et la
                             * periode, en bleu, sans troncature, tant que le curseur est sur la cellule.
                             */
                            renderer: function (v, meta, ligne) {
                                meta.tdAttr = me.infobulleCellule(me.expliquerRotation(ligne));
                                return Ext.util.Format.number(v, '0.00');
                            }
                        },
                        {
                            header: 'Couv. (j)', dataIndex: 'couverture', width: 70, align: 'right',
                            tooltip: 'Couverture = stock actuel × jours de la période ÷ quantité vendue',
                            renderer: function (v, meta, ligne) {
                                meta.tdAttr = me.infobulleCellule(me.expliquerCouverture(ligne));
                                return v < 0 ? '∞' : Ext.util.Format.number(v, '0.0');
                            }
                        },
                        {header: 'Valeur stock', dataIndex: 'valeurStock', width: 90, align: 'right', xtype: 'numbercolumn', format: '0,000.'},
                        {
                            header: 'ABC', dataIndex: 'classe', width: 45, align: 'center',
                            renderer: function (v) {
                                return v ? '<span class="classe-abc-lettre-' + v.toLowerCase() + '">' + v + '</span>' : '';
                            }
                        }
                    ]
                }]
        };
    },

    /* ------------------------------------------------------------------ infobulles des valeurs */

    /** L'attribut d'infobulle d'une cellule : bleue, large, et qui suit la cellule. */
    infobulleCellule: function (html) {
        return 'data-qtip="' + Ext.String.htmlEncode(html) + '" data-qclass="aa-bulle" data-qwidth="440"';
    },

    /**
     * La periode et les seuils de la derniere analyse, lus dans la REPONSE que le magasin vient de recevoir : la
     * grille se dessine avant que le controleur n'ait range cette reponse, et lire une copie plus ancienne
     * donnait « sur ? jours » dans les premieres infobulles.
     */
    contexteAnalyse: function () {
        var lecteur = this.articleStore && this.articleStore.getProxy() ? this.articleStore.getProxy().getReader() : null;
        var d = (lecteur && lecteur.rawData) || this.derniereAnalyse || {};
        return {periode: d.periode || {}, seuils: d.seuils || {}};
    },

    expliquerRotation: function (ligne) {
        var n = function (v, f) { return Ext.util.Format.number(v || 0, f || '0,000'); };
        var c = this.contexteAnalyse();
        var q = ligne.get('quantite'), stock = ligne.get('stock'), rotation = ligne.get('rotation');
        var texte = '<b>Rotation ' + n(rotation, '0.00') + '</b><br>';
        if (stock > 0) {
            texte += '= ' + n(q) + ' vendu(s) ÷ ' + n(stock) + ' en stock, sur ' + (c.periode.jours || '?') + ' jours ('
                    + Ext.String.htmlEncode(c.periode.libelle || '') + ').<br>Le stock actuel s\'est vendu '
                    + n(rotation, '0.00') + ' fois sur la période.';
        } else {
            texte += 'Produit EN RUPTURE (stock 0) : il n\'a pas de rotation, la valeur affichée est sa quantité vendue ('
                    + n(q) + ' sur ' + (c.periode.jours || '?') + ' jours).<br>Il est jugé « rotation élevée » si cette quantité atteint '
                    + n(c.seuils.medianeQuantite, '0.0') + ' (médiane des quantités vendues).';
        }
        if (c.seuils.modeRotation === 'RATIO') {
            texte += '<br><i>Seuil : rotation élevée si ≥ ' + n(c.seuils.rotation, '0.00') + '.</i>';
        }
        return texte;
    },

    expliquerCouverture: function (ligne) {
        var n = function (v, f) { return Ext.util.Format.number(v || 0, f || '0,000'); };
        var c = this.contexteAnalyse();
        var q = ligne.get('quantite'), stock = ligne.get('stock'), couv = ligne.get('couverture');
        var texte = '<b>Couverture ' + (couv < 0 ? '∞' : n(couv, '0.0') + ' jour(s)') + '</b><br>';
        if (stock <= 0) {
            texte += 'Stock 0 : rien à couvrir, le produit est en rupture.';
        } else if (couv < 0) {
            texte += n(stock) + ' en stock et aucune vente sur la période : le stock ne s\'écoule pas (couverture infinie).';
        } else {
            texte += '= ' + n(stock) + ' en stock × ' + (c.periode.jours || '?') + ' jours ÷ ' + n(q) + ' vendu(s) ('
                    + Ext.String.htmlEncode(c.periode.libelle || '') + ').<br>Au rythme de vente de la période, le stock tient encore '
                    + n(couv, '0.0') + ' jour(s).';
        }
        if (c.seuils.modeRotation !== 'RATIO') {
            texte += '<br><i>Seuil : rotation élevée si la couverture est ≤ ' + n(c.seuils.rotation, '0.0') + ' jours.</i>';
        }
        return texte;
    },

    /* ------------------------------------------------------------------ produits achetes ensemble */

    ongletPaires: function () {
        var me = this;
        return {
            title: 'Achetés ensemble',
            itemId: 'ongletPaires',
            xtype: 'gridpanel',
            store: me.paireStore,
            viewConfig: {
                columnLines: true,
                deferEmptyText: false,
                emptyText: '<div style="padding:12px">Aucune paire de produits n\'atteint le minimum de tickets en commun.</div>'
            },
            dockedItems: [{
                    xtype: 'toolbar',
                    dock: 'top',
                    items: [{
                            /*
                             * AUTOUR D'UN PRODUIT (21/09) : « choisir un produit et voir les N produits les plus
                             * souvent achetes avec lui ». Vide, l'onglet montre toutes les paires comme avant.
                             */
                            xtype: 'combobox', itemId: 'produitAutour', fieldLabel: 'Autour du produit', labelWidth: 128,
                            width: 640, emptyText: 'CIP ou nom (2 caractères) — vide : toutes les paires',
                            /* Assez large pour qu'un nom de produit tienne sur UNE ligne (21/09). */
                            listConfig: {minWidth: 640, maxHeight: 360},
                            store: Ext.create('Ext.data.Store', {
                                fields: ['lg_FAMILLE_ID', 'str_NAME', 'int_CIP'],
                                pageSize: 20,
                                proxy: {
                                    type: 'ajax', url: '../api/v1/produit-search/fiche',
                                    reader: {type: 'json', root: 'results', totalProperty: 'total'}
                                }
                            }),
                            valueField: 'lg_FAMILLE_ID', displayField: 'str_NAME', queryMode: 'remote',
                            queryParam: 'search_value', minChars: 2, typeAhead: false, forceSelection: true,
                            /* support d'appaul du 08/12 : recherche refusee (emoji, symbole) : le motif s'affiche sur le
                               champ, la liste est videe ; il s'efface a la recherche suivante reussie */
                            listeners: {
                                afterrender: function (champ) {
                                    const st = champ.getStore();
                                    st.getProxy().on('exception', function (proxy, response) {
                                        const motif = window.prestigeMotifRefus ? window.prestigeMotifRefus(response) : null;
                                        if (motif && !champ.isDestroyed) {
                                            st.removeAll();
                                            champ.collapse();
                                            champ.markInvalid(Ext.String.htmlEncode(motif));
                                            champ.refusAffiche = true;
                                        }
                                    });
                                    st.on('load', function (s, recs, reussi) {
                                        if (reussi && champ.refusAffiche && !champ.isDestroyed) {
                                            champ.refusAffiche = false;
                                            champ.clearInvalid();
                                        }
                                    });
                                }
                            },
                            tpl: Ext.create('Ext.XTemplate', '<tpl for="."><div class="x-boundlist-item">'
                                    + '<b>{int_CIP}</b> {str_NAME}</div></tpl>')
                        }, {
                            /* « Je ne vois pas où mettre la valeur N compagnons » (21/09) : le champ est la, nomme. */
                            xtype: 'numberfield', itemId: 'nbCompagnons', fieldLabel: 'Compagnons', labelWidth: 92,
                            width: 160, minValue: 1, maxValue: 100, allowDecimals: false, value: 5,
                            tooltip: 'Nombre de produits les plus souvent achetés avec le produit choisi'
                        }, {
                            text: 'Toutes les paires', itemId: 'effacerProduitAutour',
                            tooltip: 'Revenir à toutes les paires de la période'
                        }]
                }, {
                    /* retours du 07/10 : seconde ligne, la barre unique debordait de 400 px a 1366 px de large */
                    xtype: 'toolbar',
                    dock: 'top',
                    items: [{
                            xtype: 'numberfield', itemId: 'minimumTickets', fieldLabel: 'Minimum de tickets ensemble',
                            labelWidth: 200, width: 270, minValue: 1, allowDecimals: false, value: 3
                        }, {
                            xtype: 'numberfield', itemId: 'limitePaires', fieldLabel: 'Paires', labelWidth: 50, width: 125,
                            minValue: 1, maxValue: 1000, allowDecimals: false, value: 100
                        }, {
                            xtype: 'tbtext', itemId: 'explicationPaires', margin: '0 0 0 8',
                            text: '<span style="color:#5A6B80" data-qtip="'
                                    + '<b>Minimum de tickets ensemble</b> : une paire vue moins de N fois n\'est pas montrée, '
                                    + 'pour que les coïncidences ne noient pas les vraies associations.<br>'
                                    + '<b>Paires</b> : le nombre de lignes affichées, les plus fréquentes d\'abord — '
                                    + 'ou, autour d\'un produit, le nombre de compagnons voulus.<br>'
                                    + '<b>% des tickets du produit 1</b> : parmi les tickets qui contiennent le produit 1, '
                                    + 'la part qui contient aussi le produit 2. Et inversement pour le produit 2 : '
                                    + '80 % des acheteurs de A prennent B n\'implique pas l\'inverse.">ⓘ Que veulent dire ces réglages ?</span>'
                        }, {
                            text: 'Actualiser', itemId: 'actualiserPaires', iconCls: 'x-tbar-loading'
                        }, '->', {
                            text: 'Exporter Excel', itemId: 'exporterPaires', iconCls: 'export_excel_icon'
                        }]
                }],
            columns: [
                {xtype: 'rownumberer', width: 36},
                {header: 'CIP', dataIndex: 'cip1', width: 85},
                {header: 'Produit 1', dataIndex: 'libelle1', flex: 1},
                {header: 'CIP', dataIndex: 'cip2', width: 85},
                {header: 'Produit 2', dataIndex: 'libelle2', flex: 1},
                {header: 'Tickets ensemble', dataIndex: 'tickets', width: 120, align: 'right',
                    tooltip: 'Nombre de tickets de la période portant les deux produits à la fois'},
                {
                    header: '% des tickets du produit 1', dataIndex: 'part1', width: 160, align: 'right',
                    tooltip: 'Part des tickets contenant le produit 1 qui contiennent aussi le produit 2',
                    xtype: 'numbercolumn', format: '0.0'
                },
                {
                    header: '% des tickets du produit 2', dataIndex: 'part2', width: 160, align: 'right',
                    tooltip: 'Part des tickets contenant le produit 2 qui contiennent aussi le produit 1',
                    xtype: 'numbercolumn', format: '0.0'
                }
            ]
        };
    }
});
