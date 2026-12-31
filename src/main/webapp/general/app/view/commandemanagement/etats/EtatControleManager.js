/* global Ext */




/* journal du 12/10 : nom propre a cet ecran. Il s'appelait « Me », comme dans 220 autres fichiers : la fenetre de mise
   a jour d'un BL (cmde_passees/action/edit.js) le reprenait, et les filtres appelaient ensuite onRechClick sur elle. */
var MeControleAchats;
var val;
var str_REF_ORDER = "";
var str_REF_LIVRAISON = "";
var selectedBLs = [];
var selectedBL;
var lg_BON_LIVRAISON_ID;
var int_MHT;
var btnUpdate = false;
Ext.util.Format.decimalSeparator = ',';
Ext.util.Format.thousandSeparator = '.';
function amountformat(val) {
    return Ext.util.Format.number(val, '0,000.');
}
/* Reperage visuel de la ligne, demande par la caisse : le numero de BL en vert, les montants en
 * bleu, le grossiste en gras. Sur une grille de dix colonnes chiffrees, l'oeil trouve ainsi tout
 * de suite le bon et ses montants. */
function refBlFormat(val) {
    return '<span style="color:#1B7F3B;font-weight:bold;">' + Ext.util.Format.htmlEncode(val || '') + '</span>';
}
function montantFormat(val) {
    return '<span style="color:#0B57D0;">' + amountformat(val) + '</span>';
}

/* Criteres de l'ecran, lus au meme endroit par la recherche, l'impression et l'export : trois
   lectures separees finissaient par diverger. */
function criteresControleAchat() {
    var lu = function (id) {
        var c = Ext.getCmp(id);
        var v = c ? c.getValue() : null;
        return (v === null || v === undefined) ? '' : v;
    };
    return {
        search: lu('rechecher'),
        grossisteId: lu('lg_GROSSISTE_ID'),
        dtStart: Ext.getCmp('datedebut') ? Ext.getCmp('datedebut').getSubmitValue() : '',
        dtEnd: Ext.getCmp('datefin') ? Ext.getCmp('datefin').getSubmitValue() : '',
        dateType: lu('dateType'),
        statutControle: lu('filtreStatutControle'),
        ecart: lu('filtreEcartControle'),
        /* demande du 28/12, point 6 : BL dont la TVA ne correspond pas aux produits */
        tvaIncoherente: Ext.getCmp('btnTvaIncoherente') && Ext.getCmp('btnTvaIncoherente').pressed ? '1' : '0',
        /* demande du 28/12 : sens des dates, suivi par la liste, l'impression et l'export */
        ordre: Ext.getCmp('btnOrdreDates') && Ext.getCmp('btnOrdreDates').pressed ? 'ASC' : 'DESC',
        /* retours du 10/10 : groupe de grossistes (remplace le grossiste, grise quand un groupe est choisi) */
        groupeId: lu('lg_GROUPE_GROSSISTE_ID')
    };
}

/* 30/12 : icone d'annulation d'un BL qui a deja un retour fournisseur */
Ext.util.CSS.createStyleSheet('.x-action-col-icon.annulation-bl-bloquee{opacity:.35;filter:grayscale(1);cursor:help}', 'annulation-bl-bloquee-css');

Ext.define('testextjs.view.commandemanagement.etats.EtatControleManager', {
    extend: 'Ext.grid.Panel',
    xtype: 'etatscontrolemanager',
    id: 'etatscontrolemanagerID',
    frame: true,
    requires: ['testextjs.view.commandemanagement.cmde_passees.action.edit', 'testextjs.view.commandemanagement.AvoirsBonFenetre',
        'testextjs.view.commandemanagement.retourfournisseur.RetourFournisseurFenetre',
        'testextjs.view.commun.ChampPeriode'],

    title: 'Etat de controle des achats',
//    btnUpdate: false,
    /*
     * Le (+) a ete retire. Il obligeait a descendre le detail de TOUTES les lignes de la periode
     * avec la liste, pour les rares qu'on ouvre -- et il affichait « {items} », un champ que le
     * serveur ne remplit jamais : la zone s'ouvrait donc vide. Le bouton « Voir le detail du
     * controle » fait le travail, a la demande et pour la seule ligne choisie.
     */

    initComponent: function () {


        let store_grossiste = new Ext.data.Store({
            model: 'testextjs.model.Grossiste',
            pageSize: 999,
            autoLoad: false,
            proxy: {
                type: 'ajax',
                url: '../api/v1/grossiste/all',
                reader: {
                    type: 'json',
                    root: 'results',
                    totalProperty: 'total'
                },
                timeout: 240000
            }

        });
        MeControleAchats = this;
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/common/is-authorized',
            params: {
                action: 'P_BTN_UPDATEBL'
            },
            success: function (response)
            {
                const object = Ext.JSON.decode(response.responseText, false);
                btnUpdate = object.data;

            },
            failure: function (response)
            {
                console.log("Bug   AIE ");
            }
        });




        const itemsPerPage = 20;
        const store_etats = new Ext.data.Store({

            idProperty: 'id',
            fields: [
                {
                    name: 'lgBONLIVRAISONID',
                    type: 'string'
                },
                {
                    name: 'strREFLIVRAISON',
                    type: 'string'
                },
                {
                    name: 'dtDATELIVRAISON',
                    type: 'string'
                },
                {
                    name: 'strSTATUT',
                    type: 'string'
                },
                {
                    name: 'dtCREATED',
                    type: 'string'
                },
                {
                    name: 'dtUPDATED',
                    type: 'string'
                },
                {
                    name: 'strSTATUTFACTURE',
                    type: 'string'
                },
                {
                    name: 'user',
                    type: 'auto'
                },
                {
                    name: 'orderId',
                    type: 'string'
                },
                {
                    name: 'orderRef',
                    type: 'string'
                },
                {
                    name: 'items',
                    type: 'string'
                },
                {
                    name: 'fournisseurId',
                    type: 'string'
                },
                {
                    name: 'fournisseur',
                    type: 'auto'
                },
                {
                    name: 'intMONTANTRESTANT',
                    type: 'number'
                },
                {
                    name: 'intMONTANTREGLE',
                    type: 'number'
                },
                /* plan du 19/11, point 16 : reste a payer (meme regle que l'onglet « Règlements fournisseurs ») */
                {name: 'resteAPayer', type: 'auto'}, {name: 'avantSuivi', type: 'boolean'},
                {
                    name: 'intHTTC',
                    type: 'number'
                },
                {
                    name: 'intTVA',
                    type: 'number'
                },
                {
                    name: 'intMHT',
                    type: 'number'
                },
                {
                    name: 'returnFullBl',
                    type: 'boolean'
                },
                /* 30/12 : boites deja en retour fournisseur, l'annulation complete est refusee (raison a afficher) */
                {name: 'refusAnnulation', type: 'string'},
                {
                    name: 'montantAvoir',
                    type: 'number'
                },
                {
                    name: 'bl_SELECTED',
                    type: 'boolean'
                },
                {
                    name: 'dateLivraison',
                    type: 'date'
                },
                {
                    name: 'checked',
                    type: 'string'
                },
                'controleResume', {name: 'controleEcarts', type: 'int'},
                /* demande 59 : manquants d'un BL entre au reçu */
                {name: 'manquants', type: 'int'}, {name: 'lignesManquantes', type: 'int'}, 'manquantsDetail',
                {
                    name: 'bonLivraisonDetails',
                    type: 'auto'
                }

            ],
            pageSize: itemsPerPage,
            autoLoad: false,
            groupField: 'fournisseurId',
            proxy: {
                type: 'ajax',
                url: '../api/v1/etat-control-bon/list',
                /* demande du 14/11 : en-tetes des bons seuls ; les lignes se chargent a l'ouverture du detail */
                extraParams: {lignes: 0},
                reader: {
                    type: 'json',
                    root: 'data',
                    totalProperty: 'total'
                }
            }
        });
        if (window.PrestigeDerniereReponse) {
            window.PrestigeDerniereReponse(store_etats); /* deux clics rapproches sur l'ordre */
        }

        Ext.apply(this, {
            width: '98%',
            height: 580,
            store: store_etats,
            id: 'gridID',
            columns: [
                {
                    xtype: 'rownumberer',
                    text: 'LG',
                    width: 45,
                    sortable: true
                },
                {
                    header: 'GROSSISTE',
                    tpl: '<b>{fournisseur.fournisseurLibelle}</b>',
                    xtype: 'templatecolumn',
                    flex: 1.5
                },
                {
                    header: 'REF BL',
                    dataIndex: 'strREFLIVRAISON',
                    renderer: refBlFormat,
                    align: 'right',
                    flex: 1
                },
                {
                    header: 'Montant HT',
                    dataIndex: 'intMHT',
                    renderer: montantFormat,
                    align: 'right',
                    flex: 1
                },
                {
                    header: 'Montant TVA',
                    dataIndex: 'intTVA',
                    renderer: montantFormat,
                    align: 'right',
                    flex: 1
                },
                {
                    header: 'Montant TTC',
                    dataIndex: 'intHTTC',
                    renderer: montantFormat,
                    align: 'right',
                    flex: 1
                },
                {
                    header: 'Reste à payer',
                    dataIndex: 'resteAPayer',
                    itemId: 'colResteAPayer',
                    align: 'right',
                    flex: 1,
                    renderer: function (v, meta, r) {
                        if (v === null || v === undefined || v === '') {
                            return '';
                        }
                        if (r.get('avantSuivi')) {
                            meta.tdAttr = 'data-qtip="BL antérieur au début du suivi des règlements : considéré comme réglé"';
                            return '<span style="color:#888">' + montantFormat(v) + '</span>';
                        }
                        return montantFormat(v);
                    }
                },

                {
                    header: 'DATE LIVR',
                    dataIndex: 'dtDATELIVRAISON',
                    flex: 1
                },
                {
                    header: 'DATE ENTREE',
                    dataIndex: 'dtCREATED',
                    flex: 1
                },

                {
                    header: 'MTN AVOIR',
                    dataIndex: 'montantAvoir',
                    renderer: montantFormat,
                    align: 'right',
                    flex: 1
                },
                {
                    header: 'Operateur',
                    tpl: '{user.fullName}',
                    xtype: 'templatecolumn',
                    flex: 1.5
                },
                {
                    header: 'CONTROLE',
                    dataIndex: 'checked',
                    width: 100,
                    align: 'center',
                    sortable: true,
                    renderer: this.controleStatutRenderer
                },
                /* retours du 10/10 (Q11) : controle fait dans l'application mobile — lignes, ecarts, qui et quand */
                {
                    header: 'Contrôle (appli)',
                    dataIndex: 'controleResume',
                    width: 150,
                    sortable: false,
                    renderer: function (v, m, r) {
                        if (!v) {
                            return '<span style="color:#9aa8b6">—</span>';
                        }
                        m.tdAttr = 'data-qtip="' + Ext.String.htmlEncode(Ext.String.htmlEncode(v)) + '"';
                        return '<span style="color:' + (r.get('controleEcarts') > 0 ? '#b42318' : '#17795f') + '">' + Ext.String.htmlEncode(v) + '</span>';
                    }
                },
                /* demande 59 : BL entre au reçu, boites manquantes (detail des produits dans l'infobulle) */
                {
                    header: 'Manquants',
                    dataIndex: 'manquants',
                    width: 110,
                    align: 'center',
                    sortable: false,
                    renderer: function (v, m, r) {
                        if (!v) {
                            return '<span style="color:#9aa8b6">—</span>';
                        }
                        m.tdAttr = 'data-qtip="' + Ext.String.htmlEncode(Ext.String.htmlEncode(r.get('manquantsDetail') || '')) + '"';
                        var n = r.get('lignesManquantes');
                        return '<span class="bl-manquants" style="color:#b42318;font-weight:600">' + v + ' boîte' + (v > 1 ? 's' : '')
                            + ' · ' + n + ' ligne' + (n > 1 ? 's' : '') + '</span>';
                    }
                },
                {
                    /* plan du 24/12, point 5 : pas d'en-tete sur les colonnes de boutons, l'infobulle dit l'action */
                    xtype: 'actioncolumn',
                    itemId: 'detailControleBon',
                    width: 30,
                    align: 'center',
                    sortable: false,
                    menuDisabled: true,
                    items: [{
                            icon: 'resources/images/icons/fam/application_view_list.png',
                            tooltip: 'Voir le detail du controle (quantites controlees saisies)',
                            scope: this,
                            handler: this.onDetailControleClick
                        }]
                },
                {
                    /* retour du 12/12 (point 3) : edition de controle de ce seul BL (lignes de la fenetre Detail) */
                    xtype: 'actioncolumn',
                    itemId: 'editionControleBon',
                    width: 30,
                    align: 'center',
                    sortable: false,
                    menuDisabled: true,
                    items: [{
                            icon: 'resources/images/icons/fam/pdf.png',
                            tooltip: 'Édition de contrôle de ce bon de livraison (PDF)',
                            handler: function (grid, rowIndex) {
                                MeControleAchats.editionControle([grid.getStore().getAt(rowIndex).get('lgBONLIVRAISONID')]);
                            }
                        }]
                },
                {
                    xtype: 'actioncolumn',
                    itemId: 'inventaireDuBon',
                    width: 30,
                    align: 'center',
                    sortable: false,
                    menuDisabled: true,
                    items: [{
                            icon: 'resources/images/icons/fam/table_refresh.png',
                            tooltip: 'Créer un inventaire des produits de ce bon de livraison',
                            scope: this,
                            handler: this.onInventaireDuBon
                        }]
                },
                {
                    /* Produits en avoir de ce bon (demande du 05/10) : clients a prevenir, liste imprimable. */
                    xtype: 'actioncolumn',
                    itemId: 'avoirsDuBon',
                    width: 30,
                    align: 'center',
                    sortable: false,
                    menuDisabled: true,
                    items: [{
                            icon: 'resources/images/icons/fam/user_comment.png',
                            tooltip: 'Produits en avoir de ce bon : clients à prévenir',
                            handler: function (grid, rowIndex) {
                                var rec = grid.getStore().getAt(rowIndex);
                                testextjs.view.commandemanagement.AvoirsBonFenetre.ouvrir(rec.get('lgBONLIVRAISONID'));
                            }
                        }]
                },
                {
                    text: '',
                    width: 30,
                    dataIndex: 'bl_SELECTED',
                    xtype: 'checkcolumn',
                    listeners: {
                        checkChange: this.onCheckChange
                    }

                },

                {
                    /* retours du 08/10 (13) : retour fournisseur (partiel) de ce bon, ecran de retour pre-rempli */
                    xtype: 'actioncolumn',
                    width: 30,
                    sortable: false,
                    menuDisabled: true,
                    items: [{
                            icon: 'resources/images/icons/fam/fleche_verte_gauche.svg',
                            tooltip: 'Retour fournisseur : choisir les produits de ce bon à retourner',
                            iconCls: 'retour-frs-ligne',
                            scope: this,
                            getClass: function (value, metadata, record) {
                                return record.get('strSTATUT') === 'delete' ? 'x-hide-display' : 'retour-frs-ligne';
                            },
                            handler: this.retourFournisseurBL
                        }]
                },

                {
                    xtype: 'actioncolumn',
                    width: 30,
                    sortable: false,
                    menuDisabled: true,
                    items: [{
                            icon: 'resources/images/icons/fam/delete.gif',
                            scope: this,
                            /* 30/12 : icone palie et raison dans l'infobulle quand un retour existe deja sur ce BL */
                            getTip: function (value, metadata, record) {
                                return record.get('refusAnnulation') ? Ext.String.htmlEncode(record.get('refusAnnulation')) : 'RETOUR COMPLET DU BL';
                            },
                            getClass: function (value, metadata, record) {
                                if (record.get('returnFullBl')) {
                                    return '';
                                }
                                if (record.get('refusAnnulation')) {
                                    return 'annulation-bl-bloquee';
                                }

                                return 'x-hide-display';
                            },

                            handler: this.retourCompletBL
                        }]
                },

                {
                    xtype: 'actioncolumn',
                    width: 30,
                    sortable: false,
                    menuDisabled: true,
                    items: [{
                            icon: 'resources/images/icons/fam/page_white_edit.png',
                            tooltip: 'Modifier les informations du bon de livraison',
                            scope: this,
                            getClass: function (value, metadata, record) {
                                if (btnUpdate) {
                                    return '';
                                } else {
                                    return 'x-hide-display';
                                }
                            },

                            handler: this.updateInfoBonlivraison
                        }]
                },
                {
                    xtype: 'actioncolumn',
                    width: 30,
                    sortable: false,
                    menuDisabled: true,
                    items: [{
                            icon: 'resources/images/icons/fam/excel_csv.png',
                            tooltip: 'Generer le fichier CSV pour les etiquettes',
                            scope: this,
                            handler: this.onbtnexport
                        }]
                },
                {
                    xtype: 'actioncolumn',
                    width: 30,
                    sortable: false,
                    menuDisabled: true,
                    items: [{
                            icon: 'resources/images/icons/fam/printer.png',
                            tooltip: 'Edition des entrees de reapprovisionnement',
                            scope: this,
                            handler: this.onPdfDetailClick
                        }]
                },
                {
                    xtype: 'actioncolumn',
                    width: 30,
                    sortable: false,
                    menuDisabled: true,
                    items: [{
                            icon: 'resources/images/icons/fam/paste_plain.png',
                            tooltip: 'Reediter les etiquettes de cette entree en stock',
                            scope: this,
                            handler: this.onPdfEtiquetteClick
                        }]
                }
            ],
            selModel: {
                selType: 'cellmodel'
            },
            /* plan du 21/11, points 1.3 et 3 : filtres sur la 1re ligne, actions sur la 2e (comme l'etat du stock) :
               sur une seule ligne, la barre defilait sur les petits ecrans */
            dockedItems: [{xtype: 'toolbar', dock: 'top', itemId: 'filtresControleAchats', items: [
                {
                    xtype: 'combobox',
                    id: 'dateType',
                    name: 'dateType',
                    editable: false,
                    queryMode: 'local',
                    value: 'LIVRAISON',
                    valueField: 'value',
                    displayField: 'label',
                    flex: 0.9,
                    emptyText: 'Filtrer par...',
                    store: Ext.create('Ext.data.Store', {
                        fields: ['value', 'label'],
                        data: [
                            {value: 'LIVRAISON', label: 'Date du BL'},
                            {value: 'ENTREE', label: "Date d'entrée"}
                        ]
                    }),
                    listeners: {
                        select: function () {
                            MeControleAchats.onRechClick();
                        }
                    }
                },
                {
                    xtype: 'combobox',
                    name: 'lg_GROSSISTE_ID',
                    margins: '0 0 0 10',
                    id: 'lg_GROSSISTE_ID',
                    store: store_grossiste,
                    //disabled: true,
                    valueField: 'lg_GROSSISTE_ID',
                    displayField: 'str_LIBELLE',
                    typeAhead: true,
                    queryMode: 'remote',
                    flex: 1,
                    pageSize: 999,
                    emptyText: 'Sélectionner grossiste...',
                    listeners: {
                        select: function (cmp) {
                            MeControleAchats.onRechClick();
                        }
                    }

                },
                /* retours du 10/10 : filtre par groupe de grossistes ; s'il est choisi, la liste des grossistes est grisee */
                {
                    xtype: 'combobox',
                    id: 'lg_GROUPE_GROSSISTE_ID',
                    itemId: 'groupeGrossiste',
                    width: 175,
                    editable: false,
                    queryMode: 'local',
                    valueField: 'id',
                    displayField: 'libelle',
                    emptyText: 'Groupe de grossistes...',
                    tooltip: 'Groupe de grossistes : remplace le choix du grossiste',
                    store: Ext.create('Ext.data.Store', {
                        fields: [{name: 'id', type: 'string'}, 'libelle'], autoLoad: true,
                        proxy: {type: 'ajax', url: '../api/v1/common/groupefournisseurs', reader: {type: 'json', root: 'data'}},
                        listeners: {
                            load: function (st) {
                                st.insert(0, {id: '', libelle: 'Tous les groupes'});
                            }
                        }
                    }),
                    listeners: {
                        select: function (cmp) {
                            MeControleAchats.appliquerGroupe(cmp.getValue());
                            MeControleAchats.onRechClick();
                        }
                    }
                },
                {
                    xtype: 'datefield',
                    id: 'datedebut',
                    name: 'datedebut',
                    emptyText: 'Date debut',
                    submitFormat: 'Y-m-d',
                    maxValue: new Date(),
                    value: new Date(),
                    flex: 0.7,
                    format: 'd/m/Y',
                    listeners: {
                        'change': function (me) {
                            Ext.getCmp('datefin').setMinValue(me.getValue());
                        }
                    }
                }, {
                    xtype: 'datefield',
                    id: 'datefin',
                    name: 'datefin',
                    emptyText: 'Date fin',
                    maxValue: new Date(),
                    flex: 0.7,
                    value: new Date(),
                    submitFormat: 'Y-m-d',
                    format: 'd/m/Y',
                    listeners: {
                        'change': function (me) {
                            Ext.getCmp('datedebut').setMaxValue(me.getValue());
                        }
                    },
                    /* plan du 21/11, point 7.2 : un seul selecteur de periode */
                    plugins: [{ptype: 'champperiode', debut: 'datedebut', declencher: 'btnRechercherControle', largeur: 205}]
                }, '-',
                {
                    xtype: 'textfield',
                    id: 'rechecher',
                    name: 'rechecher',
                    emptyText: 'Rechercher un BL ou une commande',
                    listeners: {
                        'render': function (cmp) {
                            cmp.getEl().on('keypress', function (e) {
                                if (e.getKey() === e.ENTER) {
                                    MeControleAchats.onRechClick();
                                }
                            });
                        }
                    }
                },
                /* retours du 10/10 : « Rechercher » juste apres le champ de recherche */
                {
                    text: 'Rechercher',
                    itemId: 'btnRechercherControle',
                    tooltip: 'Rechercher',
                    iconCls: 'searchicon',
                    scope: this,
                    handler: this.onRechClick
                }]}, {xtype: 'toolbar', dock: 'top', itemId: 'actionsControleAchats', items: [
                /* plan du 21/11 (point 1.3) : statut et écarts en tête de la seconde ligne, la première ligne tient à 1280 */
                /* Point 17 : filtre sur le statut du controle et sur la presence d'ecarts. Ni
                 * l'un ni l'autre n'est stocke en base - le statut est calcule a partir des
                 * lignes du bon, l'ecart se lit en comparant le comptage a la quantite recue -,
                 * le tri se fait donc cote serveur sur la liste complete. « Tous » ne filtre
                 * rien : l'ecran s'ouvre comme avant. */
                {
                    xtype: 'combo',
                    id: 'filtreStatutControle',
                    width: 140,
                    editable: false,
                    queryMode: 'local',
                    value: 'TOUS',
                    valueField: 'code',
                    displayField: 'libelle',
                    store: Ext.create('Ext.data.Store', {
                        fields: ['code', 'libelle'],
                        data: [
                            {code: 'TOUS', libelle: 'Contrôle : tous'},
                            {code: 'CONTROLE', libelle: 'Contrôlés'},
                            {code: 'NON_CONTROLE', libelle: 'Non contrôlés'}
                        ]
                    }),
                    listeners: {
                        select: function () {
                            MeControleAchats.onRechClick();
                        }
                    }
                },
                {
                    xtype: 'combo',
                    id: 'filtreEcartControle',
                    width: 130,
                    editable: false,
                    queryMode: 'local',
                    value: 'TOUS',
                    valueField: 'code',
                    displayField: 'libelle',
                    store: Ext.create('Ext.data.Store', {
                        fields: ['code', 'libelle'],
                        data: [
                            {code: 'TOUS', libelle: 'Écarts : tous'},
                            {code: 'AVEC_ECART', libelle: 'Avec écarts'},
                            {code: 'SANS_ECART', libelle: 'Sans écart'}
                        ]
                    }),
                    listeners: {
                        select: function () {
                            MeControleAchats.onRechClick();
                        }
                    }
                },
                {
                    /* cache si le controle de la TVA des BL est desactive */
                    xtype: 'button', id: 'btnTvaIncoherente', text: 'TVA incohérente', enableToggle: true, hidden: true, iconCls: 'fa fa-percent',
                    tooltip: 'Ne montrer que les BL dont la TVA ne correspond pas à leurs produits, et pas encore gardée avec une raison',
                    toggleHandler: function () {
                        MeControleAchats.onRechClick();
                    }
                },
                {
                    /* demande du 28/12 : ordre chronologique au choix ; le bouton dit l'ordre en cours */
                    xtype: 'button', id: 'btnOrdreDates', text: 'Récents d\'abord', enableToggle: true, iconCls: 'fa fa-sort-amount-desc',
                    tooltip: 'Ordre des dates de la liste, de l\'impression et de l\'export : cliquez pour l\'inverser',
                    toggleHandler: function (b, ancien) {
                        if (MeControleAchats.onRechClick() === false) {
                            b.toggle(!ancien, true); /* dates refusees : la liste n'a pas change d'ordre */
                            return;
                        }
                        b.setText(ancien ? 'Anciens d\'abord' : 'Récents d\'abord');
                        b.setIconCls(ancien ? 'fa fa-sort-amount-asc' : 'fa fa-sort-amount-desc');
                    }
                }, '-',
                {
                    text: 'Imprimer',
                    tooltip: 'Imprimer',
                    iconCls: 'printable',
                    scope: this,
                    handler: this.onPrintClick
                }, '-',
                {
                    /* retour du 12/12 (point 3) : edition de controle des BL coches, groupes par BL */
                    text: 'Contrôle des BL',
                    itemId: 'btnEditionControle',
                    tooltip: 'Édition de contrôle des bons cochés : une partie par bon de livraison',
                    icon: 'resources/images/icons/fam/pdf.png',
                    scope: this,
                    handler: this.onEditionControleSelection
                }, '-',
                {
                    text: 'Excel',
                    tooltip: 'Exporter la liste en Excel',
                    icon: 'resources/images/icons/fam/excel_icon.png',
                    scope: this,
                    handler: this.onExportToExcel
                }, '-',

                {
                    text: 'Inventaire',
                    tooltip: 'Créer un inventaire des produits contenus dans les bons cochés',
                    icon: 'resources/images/icons/fam/table_refresh.png',
                    scope: this,
                    handler: this.onInventaireDeLaSelection
                }, '-',
                /*
                 * Ces deux boutons etaient caches en dur depuis l'origine. Ils ont ete affiches le temps de la
                 * recette, et sont remis en retrait sur demande, en attendant l'arbitrage :
                 *
                 * - REGLER UNE SELECTION DE BL fonctionne desormais : il postait vers ws_transaction2.jsp, page
                 *   qui n'a jamais existe dans le projet, et passe par un service REST depuis la reprise. Il est
                 *   pret a etre reaffiche, il suffit de retirer le hidden.
                 * - GESTION DES QUINZAINES reste inoperant : les pages qui le servent appellent des classes
                 *   com.asc.prestige2.business.bonlivraisons absentes du projet, en source comme en bibliotheque,
                 *   et rendent HTTP 500. Ne le reafficher qu'une fois ces pages reprises.
                 */
                {
                    text: 'GESTION DES QUINZAINES',
                    hidden: true,
                    scope: this,
                    handler: this.onGestionQuinzaine
                }, '-',
                {
                    text: 'REGLER UNE SELECTION DE BL',
                    hidden: true,
                    scope: this,
                    handler: this.onReglerSelectionBL
                }]},
            /* retours du 13/10 : question et resultat de l'inventaire dans la page, en entier (plus de fenetre
               qui tronquait le message) */
                {
                    xtype: 'container', dock: 'top', itemId: 'bandeInventaire', hidden: true, padding: '8 10',
                    style: 'background:#eef4fb;border-bottom:1px solid #c9d8ea',
                    layout: {type: 'hbox', align: 'middle'},
                    items: [
                        {xtype: 'component', itemId: 'texteInventaire', flex: 1,
                            style: 'white-space:normal;word-wrap:break-word;font-size:12px;line-height:1.5;color:#1e3a5f'},
                        {xtype: 'button', itemId: 'creerInventaire', text: 'Créer l\'inventaire', margin: '0 6 0 10',
                            handler: function () { MeControleAchats.lancerInventaire(); }},
                        {xtype: 'button', itemId: 'annulerInventaire', text: 'Annuler',
                            handler: function () { MeControleAchats.fermerBandeInventaire(); }}
                    ]
                }],
            bbar: {
                xtype: 'pagingtoolbar',
                pageSize: 10,
                store: store_etats,
                displayInfo: true,
                plugins: new Ext.ux.ProgressBarPager(), // same store GridPanel is using
                listeners: {
                    beforechange: function (page, currentPage) {
                        /* retours du 10/10 : tous les criteres de l'ecran a chaque page (statut, ecarts et groupe compris) */
                        let myProxy = this.store.getProxy();
                        myProxy.params = {};
                        Ext.Object.each(criteresControleAchat(), function (k, v) {
                            myProxy.setExtraParam(k, v);
                        });
                    }

                }
            }
        });

        this.callParent();

        this.on('afterlayout', this.loadStore, this, {
            delay: 1,
            single: true
        });

    },
    loadStore: function () {
        var cible = window.prestigeCibleControleTva;
        window.prestigeCibleControleTva = null;
        if (cible) {
            MeControleAchats.viserTva(cible);
        }
        Ext.Ajax.request({
            method: 'GET', url: '../api/v1/etat-control-bon/tva-incoherente/actif',
            success: function (r) {
                var o = Ext.JSON.decode(r.responseText, true) || {}, b = Ext.getCmp('btnTvaIncoherente');
                if (o.actif && b && !b.isDestroyed) {
                    b.show();
                }
            }
        });
        MeControleAchats.onRechClick();

    },
    /** Ouverture depuis l'alerte ou une tache : memes bons, par date d'entree. */
    viserTva: function (cible) {
        var fin = cible.jour ? Ext.Date.parse(cible.jour, 'Y-m-d') : Ext.Date.clearTime(new Date());
        var debut = cible.jour ? fin : Ext.Date.add(fin, Ext.Date.DAY, 1 - (cible.jours || 30));
        Ext.getCmp('dateType').setValue('ENTREE');
        Ext.getCmp('datefin').setMinValue(null);
        Ext.getCmp('datedebut').setValue(debut);
        Ext.getCmp('datefin').setValue(fin);
        if (cible.numero) {
            Ext.getCmp('rechecher').setValue(cible.numero);
        }
        Ext.getCmp('btnTvaIncoherente').toggle(true, true);
    },
    onStoreLoad: function () {


    },
    controleStatutRenderer: function (value) {
        var map = {
            'TERMINE': {libelle: 'Termin&eacute;', color: '#2e7d32', bg: '#c8e6c9'},
            'EN_COURS': {libelle: 'En cours', color: '#ef6c00', bg: '#ffe0b2'},
            'NON_TRAITE': {libelle: '&Agrave; faire', color: '#c62828', bg: '#ffcdd2'}
        };
        var s = map[value] || map['NON_TRAITE'];
        return '<span style="display:inline-block;padding:1px 8px;border-radius:10px;'
                + 'color:' + s.color + ';background:' + s.bg + ';font-weight:bold;">'
                + s.libelle + '</span>';
    },
    /*
     * Demande du 14/11 : la liste ne porte plus les lignes des bons. La fenetre s'ouvre aussitot et
     * charge les lignes du seul bon choisi (../api/v1/etat-control-bon/{id}/lignes).
     */
    onDetailControleClick: function (grid, rowIndex) {
        var rec = grid.getStore().getAt(rowIndex);
        var fenetre = MeControleAchats.fenetreDetailControle(rec);
        fenetre.setLoading('Chargement des lignes du bon...');
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/etat-control-bon/' + encodeURIComponent(rec.get('lgBONLIVRAISONID')) + '/lignes',
            success: function (response) {
                var o = Ext.JSON.decode(response.responseText, true) || {};
                if (fenetre.isDestroyed) {
                    return;
                }
                fenetre.setLoading(false);
                if (!o.success) {
                    fenetre.down('grid').getView().emptyText = '<div style="padding:10px;color:#b42318">'
                            + Ext.String.htmlEncode(o.msg || 'Les lignes du bon n’ont pas pu être lues.') + '</div>';
                    fenetre.down('grid').getView().refresh();
                    return;
                }
                fenetre.down('grid').getStore().loadData(MeControleAchats.lignesDetailControle(o.data || []));
                MeControleAchats.montrerExplications(fenetre);
            },
            failure: function (response) {
                if (fenetre.isDestroyed) {
                    return;
                }
                fenetre.setLoading(false);
                fenetre.down('grid').getView().emptyText = '<div style="padding:10px;color:#b42318">'
                        + 'Erreur lors de la lecture des lignes du bon (code ' + response.status + ').</div>';
                fenetre.down('grid').getView().refresh();
            }
        });
    },
    lignesDetailControle: function (details) {
        return Ext.Array.map(details, function (d) {
            var produit = d.produit || {};
            var comptage = d.quantiteControle || 0;
            var stock = d.intINITSTOCK || 0;
            return {
                cip: produit.intCIP,
                designation: produit.strDESCRIPTION,
                prixAchat: d.intPAF,
                prixVente: d.intPRIXVENTE,
                stock: stock,
                comptage: comptage,
                ecart: comptage - stock,
                checked: d.checked === true,
                /* plan du 08/11, point 20 : qui a controle la ligne, et quand */
                controlePar: d.controlePar || '',
                controleLe: d.controleLe || '',
                /* demande 89 : explication de l'ecart donnee au pointage */
                explication: d.explication || null
            };
        });
    },
    /** Demande 89 : colonne « Motif » et filtre, seulement si le bon porte au moins une explication. */
    montrerExplications: function (fenetre) {
        var n = 0;
        fenetre.down('grid').getStore().each(function (r) {
            n += r.get('explication') ? 1 : 0;
        });
        if (n) {
            /* fenetre elargie et designation sur plusieurs lignes : les prix et les quantites gardent leur place */
            var des = fenetre.down('#colDesignation'), ecran = Ext.Element.getViewportWidth(), haut = Ext.Element.getViewportHeight();
            fenetre.setSize(Math.max(fenetre.getWidth(), ecran - 20), Math.min(haut - 20, 640));
            fenetre.center();
            des.minWidth = 180;
            des.flex = 2;
            des.renderer = function (v) {
                return '<div style="white-space:normal;line-height:1.35">' + Ext.String.htmlEncode(v || '') + '</div>';
            };
            fenetre.down('grid').getView().refresh();
            fenetre.down('#colMotif').show();
            fenetre.down('#lignesExpliquees').setBoxLabel('Lignes expliquées seulement (' + n + ')');
            fenetre.down('#barreExplications').show();
        }
    },
    rendreExplication: function (e) {
        if (!e) {
            return '';
        }
        var c = Ext.String.htmlEncode, h = '<b>' + c(e.motif) + '</b>';
        if (e.confondu) {
            h += '<br>avec ' + c(e.confondu);
        }
        if (e.commentaire) {
            h += '<br>' + c(e.commentaire);
        }
        return '<div style="white-space:normal;word-wrap:break-word;line-height:1.35">' + h
                + '<br><span style="color:#5f6b7a">' + c(((e.par || '') + ' ' + (e.le || '')).trim()) + '</span></div>';
    },
    fenetreDetailControle: function (rec) {
        var detailStore = Ext.create('Ext.data.Store', {
            fields: [
                {name: 'cip', type: 'string'},
                {name: 'designation', type: 'string'},
                {name: 'prixAchat', type: 'number'},
                {name: 'prixVente', type: 'number'},
                {name: 'stock', type: 'number'},
                {name: 'comptage', type: 'number'},
                {name: 'ecart', type: 'number'},
                {name: 'checked', type: 'boolean'},
                {name: 'controlePar', type: 'string'},
                {name: 'controleLe', type: 'string'},
                {name: 'explication'}
            ],
            data: []
        });

        var fournisseur = rec.get('fournisseur') || {};
        var grossisteName = fournisseur.fournisseurLibelle || rec.get('fournisseurLibelle') || '';

        return Ext.create('Ext.window.Window', {
            autoShow: true,
            modal: true,
            itemId: 'fenetreDetailControle',
            width: '90%',
            height: 480,
            maximizable: true,
            title: 'DETAILS : ' + (grossisteName ? grossisteName + ' - ' : '') + 'BL N&deg;' + rec.get('strREFLIVRAISON'),
            layout: 'fit',
            items: [{
                    xtype: 'grid',
                    border: false,
                    store: detailStore,
                    dockedItems: [{
                            xtype: 'toolbar', dock: 'top', itemId: 'barreExplications', hidden: true,
                            items: [{
                                    xtype: 'checkbox', itemId: 'lignesExpliquees', boxLabel: 'Lignes expliquées seulement',
                                    listeners: {
                                        change: function (cb, coche) {
                                            detailStore.clearFilter(coche);
                                            if (coche) {
                                                detailStore.filterBy(function (r) {
                                                    return !!r.get('explication');
                                                });
                                            }
                                        }
                                    }
                                }]
                        }],
                    columns: [
                        {xtype: 'rownumberer', width: 40},
                        {header: 'CIP', dataIndex: 'cip', width: 90},
                        {header: 'D&eacute;signation', dataIndex: 'designation', itemId: 'colDesignation', flex: 3, minWidth: 320},
                        {header: 'Prix achat', dataIndex: 'prixAchat', renderer: amountformat, align: 'right', flex: 1},
                        {header: 'Prix vente', dataIndex: 'prixVente', renderer: amountformat, align: 'right', flex: 1},
                        {header: 'Stock', dataIndex: 'stock', align: 'right', flex: 0.7},
                        {header: 'Comptage', dataIndex: 'comptage', align: 'right', flex: 0.7},
                        {
                            header: '&Eacute;cart',
                            dataIndex: 'ecart',
                            align: 'right',
                            flex: 0.7,
                            renderer: function (v) {
                                var color = v === 0 ? '#000' : (v > 0 ? '#2e7d32' : '#c62828');
                                return '<span style="color:' + color + ';font-weight:bold;">' + v + '</span>';
                            }
                        },
                        {
                            header: 'Contr&ocirc;l&eacute;',
                            dataIndex: 'checked',
                            width: 80,
                            align: 'center',
                            renderer: function (v) {
                                var color = v ? '#2e7d32' : '#bdbdbd';
                                var tip = v ? 'Produit contr&ocirc;l&eacute;' : 'Non contr&ocirc;l&eacute;';
                                return '<span title="' + tip + '" style="display:inline-block;width:12px;height:12px;'
                                        + 'border-radius:50%;background:' + color + ';"></span>';
                            }
                        },
                        /* plan du 08/11, point 20 : la personne qui a controle la ligne (application mobile) et quand */
                        {header: 'Contr&ocirc;l&eacute; par', dataIndex: 'controlePar', itemId: 'colControlePar', flex: 1.2,
                            renderer: function (v) {
                                return v ? Ext.String.htmlEncode(v) : '<span style="color:#9e9e9e">&mdash;</span>';
                            }},
                        {header: 'Le', dataIndex: 'controleLe', itemId: 'colControleLe', width: 115},
                        /* demande 89 : pourquoi la quantite pointee differe (application mobile) */
                        {header: 'Motif', dataIndex: 'explication', itemId: 'colMotif', width: 215, hidden: true, sortable: false,
                            renderer: function (v) {
                                return MeControleAchats.rendreExplication(v);
                            }}
                    ]
                }]
        });
    },
    onbtnexport: function (grid, rowIndex) {

        PrestigeConfirmation.ligne('Message', 'Voulez-vous generer le fichier CSV pour les etiquettes de cette commande?', function () {
                        const rec = grid.getStore().getAt(rowIndex);
                        window.location = '../DownloadFileServlet?lg_ORDER_ID=' + rec.get('lgBONLIVRAISONID') + '&str_TYPE_ACTION=ETATCONTROLE';
                    });
    },
    /* 30/12 : le classement se choisit au clic, dans un petit menu pose sous l'icone */
    onPdfDetailClick: function (grid, rowIndex, colIndex, item, e) {
        const rec = grid.getStore().getAt(rowIndex);
        /* par l'identifiant du bon : deux grossistes peuvent avoir le meme numero de bon */
        const url = '../api/v1/editions/entree-stock/' + encodeURIComponent(rec.get('lgBONLIVRAISONID'));
        Ext.create('Ext.menu.Menu', {
            itemId: 'classementReappro',
            items: [
                {text: 'Imprimer par emplacement', handler: function () {
                        window.open(url);
                    }},
                {text: 'Imprimer par ordre alphabétique', handler: function () {
                        window.open(url + '?tri=alphabetique');
                    }}
            ],
            listeners: {hide: function (m) {
                    Ext.defer(m.destroy, 100, m);
                }}
        }).showAt(e.getXY());

    },
    onPdfEtiquetteClick: function (grid, rowIndex) {
        const rec = grid.getStore().getAt(rowIndex);
        new testextjs.view.stockmanagement.etiquette.action.add({
            odatasource: rec.get('lgBONLIVRAISONID'),
            parentview: this,
            mode: "printer",
            titre: "Edition d'etiquette des produits du bon de livraison [" + rec.get('strREFLIVRAISON') + "]"
        });

    },
    /* Point 17 : l'impression reprend les criteres de l'ecran - filtres de statut et d'ecarts
       compris -, les rappelle en tete de l'etat et regroupe les bons par grossiste avec un
       sous-total par grossiste et un total general. */
    onPrintClick: function () {
        const attente = Ext.MessageBox.wait('Génération du PDF . . .', 'Veuillez patienter');
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/etat-control-bon/print',
            params: criteresControleAchat(),
            success: function (reponse) {
                attente.hide();
                const res = Ext.JSON.decode(reponse.responseText, true) || {};
                if (res.success && res.msg) {
                    window.open('..' + res.msg, '_blank');
                } else {
                    Ext.Msg.alert('Message', res.msg || 'Impossible de générer le PDF');
                }
            },
            failure: function () {
                attente.hide();
                Ext.Msg.alert('Message', 'Un problème avec le serveur');
            }
        });
    },

    onExportToExcel: function () {
        const valeur = Ext.getCmp('rechecher').getValue();
        let lg_GROSSISTE_ID = "";
        if (Ext.getCmp('lg_GROSSISTE_ID').getValue() !== null) {
            lg_GROSSISTE_ID = Ext.getCmp('lg_GROSSISTE_ID').getValue();
        }
        const dtEnd = Ext.getCmp('datefin').getSubmitValue();
        const dtStart = Ext.getCmp('datedebut').getSubmitValue();

        window.location = '../api/v1/etat-control-bon/export-excel?dtStart=' + dtStart + '&dtEnd=' + dtEnd
                + '&grossisteId=' + lg_GROSSISTE_ID + '&search=' + encodeURIComponent(valeur || '') + '&fileType=excel'
                + '&dateType=' + Ext.getCmp('dateType').getValue() + '&groupeId=' + encodeURIComponent(criteresControleAchat().groupeId)
                + '&statutControle=' + encodeURIComponent(criteresControleAchat().statutControle) + '&ecart=' + encodeURIComponent(criteresControleAchat().ecart)
                + '&tvaIncoherente=' + criteresControleAchat().tvaIncoherente
                + '&ordre=' + criteresControleAchat().ordre;
      

    },

    /** Retours du 10/10 : un groupe choisi grise (et vide) le choix du grossiste ; « Tous les groupes » le rend. */
    appliquerGroupe: function (groupeId) {
        var g = Ext.getCmp('lg_GROSSISTE_ID');
        if (groupeId) {
            g.clearValue();
            g.setDisabled(true);
        } else {
            g.setDisabled(false);
        }
    },

    onRechClick: function () {
        let lg_GROSSISTE_ID = "";
        if (Ext.getCmp('lg_GROSSISTE_ID').getValue() != null) {
            lg_GROSSISTE_ID = Ext.getCmp('lg_GROSSISTE_ID').getValue();
        }

        if (new Date(Ext.getCmp('datedebut').getSubmitValue()) > new Date(Ext.getCmp('datefin').getSubmitValue())) {
            Ext.MessageBox.alert('Erreur au niveau date', 'La date de d&eacute;but doit &ecirc;tre inf&eacute;rieur &agrave; la date fin');
            return false;
        }
        /*
         * 16/11 : les criteres passaient en parametres du seul chargement de la recherche ; tout rechargement qui ne
         * passait pas par la barre de pagination (store.loadPage, reload) repartait sans le groupe, le statut ni les
         * dates. Ils sont maintenant poses sur le proxy et suivent chaque chargement (lignes=0 garde).
         */
        var proxy = this.getStore().getProxy();
        Ext.Object.each(criteresControleAchat(), function (k, v) {
            proxy.setExtraParam(k, v);
        });
        /* demande du 28/12 : nouvelle recherche ou nouvel ordre = premiere page */
        this.getStore().loadPage(1);
    },

    onGestionQuinzaine: function () {
        const xtype = "quinzaineManager";
        testextjs.app.getController('App').onLoadNewComponent(xtype, "Gestion des quinzaines", "0");
    },
    onCheckChange: function (column, rowIndex, checked, eOpts) {
        let store = Ext.getCmp('gridID').getStore(), rec = store.getAt(rowIndex);
        if (checked) {
            selectedBL = rec;
            selectedBLs.push(rec);
        } else {
            if (selectedBLs.indexOf(rec) !== -1) {
                selectedBLs.splice(selectedBLs.indexOf(rec), 1);
            }
            // selectedBL doit rester un ENREGISTREMENT du store : il est encore lu par
            // onReglerSelectionBL (titre de la fenetre) et par paybls.js, qui appellent .get() dessus.
            // Il portait auparavant un objet nu {}, sans methode get : tout decochage levait alors
            // "selectedBL.get is not a function" des la ligne suivante, ce qui empechait aussi
            // rec.commit() de s'executer. On reprend le dernier bon encore coche, ou null s'il n'en
            // reste aucun (ce cas est deja ecarte par le test selectedBLs.length === 0 du reglement).
            selectedBL = selectedBLs.length ? selectedBLs[selectedBLs.length - 1] : null;
        }

        lg_BON_LIVRAISON_ID = selectedBL ? selectedBL.get('lgBONLIVRAISONID') : null;
        int_MHT = selectedBL ? selectedBL.get('intMHT') : null;

        rec.commit();
    },
    /**
     * Inventaire des produits d'UN bon de livraison, depuis l'icone de la ligne.
     *
     * Enchainement naturel du controle des achats : on vient de recevoir une livraison, on veut recompter
     * ce qu'elle contenait.
     */
    onInventaireDuBon: function (grid, rowIndex) {
        var rec = grid.getStore().getAt(rowIndex);
        if (!rec) {
            return;
        }
        MeControleAchats.proposerInventaire([rec.get('lgBONLIVRAISONID')],
                'Créer un inventaire des produits du bon <b>' + Ext.util.Format.htmlEncode(rec.get('strREFLIVRAISON') || '')
                + '</b> ? Il portera sur le <b>stock rayon</b>, celui où le bon est entré.');
    },

    /**
     * Inventaire des produits de TOUS les bons coches, depuis le bouton du haut. Reutilise la case a cocher
     * qui existe deja sur chaque ligne.
     */
    /* point 3 : edition de controle (PDF servi par l'API REST) d'un ou plusieurs bons, dans l'ordre donne */
    editionControle: function (ids) {
        window.open('../api/v1/etat-control-bon/controle/pdf?ids=' + Ext.Array.map(ids, encodeURIComponent).join(','), '_blank');
    },

    onEditionControleSelection: function () {
        if (selectedBLs.length === 0) {
            MeControleAchats.afficherBandeInventaire('Cochez d\'abord un ou plusieurs bons de livraison pour l\'édition de contrôle.', 'info');
            return;
        }
        MeControleAchats.editionControle(Ext.Array.map(selectedBLs, function (r) {
            return r.get('lgBONLIVRAISONID');
        }));
    },

    onInventaireDeLaSelection: function () {
        if (selectedBLs.length === 0) {
            MeControleAchats.afficherBandeInventaire('Cochez d\'abord un ou plusieurs bons de livraison.', 'info');
            return;
        }
        var ids = Ext.Array.map(selectedBLs, function (r) {
            return r.get('lgBONLIVRAISONID');
        });
        MeControleAchats.proposerInventaire(ids, 'Créer un inventaire des produits contenus dans les <b>' + ids.length
                + '</b> bons sélectionnés ? Il portera sur le <b>stock rayon</b>, celui où les bons sont entrés.');
    },

    /* Bandeau de l'inventaire : question (avec Creer / Annuler), puis resultat (avec Fermer). */
    bandeInventaire: function () {
        return Ext.ComponentQuery.query('etatscontrolemanager #bandeInventaire')[0];
    },

    afficherBandeInventaire: function (html, etat) {
        var b = MeControleAchats.bandeInventaire(), couleurs = {question: '#eef4fb', ok: '#e8f6ee', erreur: '#fdecea', info: '#fff8e1'};
        b.down('#texteInventaire').update(html);
        b.down('#creerInventaire').setVisible(etat === 'question');
        b.down('#creerInventaire').enable();
        b.down('#creerInventaire').setText('Créer l\'inventaire');
        b.down('#annulerInventaire').setText(etat === 'question' ? 'Annuler' : 'Fermer');
        b.show();
        if (b.getEl()) {
            b.getEl().setStyle('background', couleurs[etat] || couleurs.question);
        }
    },

    fermerBandeInventaire: function () {
        MeControleAchats.bonsInventaire = null;
        MeControleAchats.bandeInventaire().hide();
    },

    proposerInventaire: function (bonIds, question) {
        MeControleAchats.bonsInventaire = bonIds;
        MeControleAchats.afficherBandeInventaire(question, 'question');
    },

    /**
     * Demande de creation d'un inventaire au serveur.
     *
     * Seuls les identifiants des BONS partent : un bon peut porter des centaines de lignes, c'est au serveur
     * d'en tirer la liste des produits, sans doublon entre deux bons.
     */
    lancerInventaire: function () {
        var bonIds = MeControleAchats.bonsInventaire, b = MeControleAchats.bandeInventaire(), bouton = b.down('#creerInventaire');
        if (!bonIds || !bonIds.length) {
            return;
        }
        bouton.disable();
        bouton.setText('Création en cours…');
        Ext.Ajax.request({
            method: 'POST',
            url: '../api/v1/etat-control-bon/inventaire',
            headers: {'Content-Type': 'application/json'},
            // 4 minutes : un inventaire sur plusieurs bons touche beaucoup d'articles.
            timeout: 240000,
            params: Ext.JSON.encode(bonIds),
            success: function (response) {
                var o = Ext.decode(response.responseText, true) || {};
                MeControleAchats.bonsInventaire = null;
                MeControleAchats.afficherBandeInventaire(Ext.util.Format.htmlEncode(o.msg || (o.success ? 'Inventaire créé.' : 'L\'opération n\'a pas abouti.')),
                        o.success ? 'ok' : 'erreur');
            },
            failure: function (response) {
                MeControleAchats.bonsInventaire = null;
                MeControleAchats.afficherBandeInventaire('Erreur lors de la création de l\'inventaire (code ' + response.status + ').', 'erreur');
            }
        });
    },

    onReglerSelectionBL: function () {
        if (selectedBLs.length === 0) {
            Ext.MessageBox.show({
                title: 'Règlement des Bons de Livraison',
                width: 320,
                msg: 'Aucun bon de Livraison sélectionné.',
                buttons: Ext.MessageBox.OK,
                icon: Ext.MessageBox.ERROR
                /* Pas de fn : le rappel d'une boite de message recoit l'IDENTIFIANT du bouton
                 * ('ok'), une simple chaine, et non le composant. Le fn d'origine appelait
                 * btn.up('window').close() et levait donc « btn.up is not a function » a chaque
                 * validation. Le defaut n'avait jamais pu se voir : le bouton qui mene ici etait
                 * cache. La boite se referme d'elle-meme, il n'y a rien a fermer a la main. */
            });

        } else {

            // Filet de securite : selectedBL doit toujours designer l'un des bons encore coches.
            // Une session ouverte avant ce correctif peut encore porter un objet nu, sans methode get.
            if (!selectedBL || typeof selectedBL.get !== 'function' || selectedBLs.indexOf(selectedBL) === -1) {
                selectedBL = selectedBLs[selectedBLs.length - 1];
            }

            /* L'entete nomme ce qu'on regle, pas l'identifiant technique : celui-ci ne dit rien a
             * la caissiere et mangeait toute la barre de titre. Numero de BL et montant suffisent,
             * et le nombre de bons est rappele des qu'il y en a plusieurs. */
            var intitule = 'Règlement de Bons de Livraison — n° '
                    + (selectedBL.get('strREFLIVRAISON') || '') + ' : ' + selectedBL.get('intMHT');
            if (selectedBLs.length > 1) {
                intitule = 'Règlement de ' + selectedBLs.length + ' Bons de Livraison';
            }
            new testextjs.view.commandemanagement.etats.action.paybls({
                selectedBLs: selectedBLs,
                selectedBL: selectedBL,
                titre: intitule
            });
        }

    },
    updateInfoBonlivraison: function (grid, rowIndex) {
        if (!btnUpdate) {
            return;
        }
        let rec = grid.getStore().getAt(rowIndex);
        new testextjs.view.commandemanagement.cmde_passees.action.edit({
            gridToLoad: 'etatscontrolemanagerID',
            odatasource: rec.data,
            parentview: this,
            mode: "update",
            titre: "Mise &agrave; jour des informations du Bon de livraison N&deg;" + rec.get('strREFLIVRAISON')
        });
    },
    retourFournisseurBL: function (view, rowIndex, colIndex, item, e, record) {
        Ext.create('testextjs.view.commandemanagement.retourfournisseur.RetourFournisseurFenetre', {
            blId: record.get('lgBONLIVRAISONID')
        }).show();
    },

    retourCompletBL: function (view, rowIndex, colIndex, item, e, record, row) {
        if (record.get('refusAnnulation')) {
            PrestigeToast.afficher(record.get('refusAnnulation'), {niveau: 'erreur'});
            return;
        }
        let storetypemotif = new Ext.data.Store({
            idProperty: 'lgMOTIFRETOUR',
            fields: [
                {name: 'lgMOTIFRETOUR',
                    type: 'string'

                },
                {name: 'strLIBELLE',
                    type: 'string'

                }
            ],
            pageSize: 999,
            autoLoad: false,
            proxy: {
                type: 'ajax',
                url: '../api/v1/common/motifs-retour',
                reader: {
                    type: 'json',
                    root: 'data',
                    totalProperty: 'total'
                }
            }

        });



        const win = Ext.create('Ext.window.Window',
                {
                    extend: 'Ext.window.Window',
                    autoShow: true,
                    height: 220,
                    width: '55%',
                    modal: true,
                    title: 'RETOUR COMPLET DE BON DE LIVRAISON',
                    closeAction: 'hide',
                    closable: true,
                    layout: {
                        type: 'vbox',
                        align: 'stretch'
                    },
                    items: [
                        {
                            xtype: 'form',
                            bodyPadding: 5,
                            modelValidation: true,
                            layout: {
                                type: 'vbox',
                                align: 'stretch'
                            },
                            items: [
                                {
                                    xtype: 'fieldset',
                                    layout: {
                                        type: 'hbox',
                                        align: 'stretch'
                                    },
                                    title: 'Information sur le bl',
                                    items: [
                                        {
                                            xtype: 'displayfield',
                                            fieldLabel: 'Numéro BL',
                                            value: record.get('strREFLIVRAISON'),
                                            labelWidth: 70,
                                            margin: '0 10 0 0',

                                            fieldStyle: "color:green;font-weight: bold;font-size: 1.2em"
                                        },
                                        {
                                            xtype: 'displayfield',
                                            fieldLabel: 'MONATNT TTC',
                                            value: record.get('intHTTC'),
                                            margin: '0 10 0 0',
                                            renderer: function (v) {
                                                return Ext.util.Format.number(v, '0,000.');
                                            },
                                            fieldStyle: "color:blue;font-weight: bold;font-size: 1.2em"
                                        },
                                        {
                                            xtype: 'displayfield',
                                            fieldLabel: 'MONATNT HT',
                                            margin: '0 10 0 0',
                                            value: record.get('intMHT'),
                                            renderer: function (v) {
                                                return Ext.util.Format.number(v, '0,000.');
                                            },
                                            fieldStyle: "color:blue;font-weight: bold;font-size: 1.2em"
                                        },
                                        {
                                            xtype: 'displayfield',
                                            fieldLabel: 'MONATNT TVA',
                                            value: record.get('intTVA'),
                                            renderer: function (v) {
                                                return Ext.util.Format.number(v, '0,000.');
                                            },
                                            fieldStyle: "color:blue;font-weight: bold;font-size: 1.2em"
                                        }

                                    ]

                                },

                                {
                                    xtype: 'fieldset',
                                    title: 'MOTIF DU RETOUR',
                                    layout: 'form',
                                    defaults: {
                                        anchor: '100%',
                                        xtype: 'textfield',
                                        msgTarget: 'side',
                                        labelAlign: 'right',
                                        labelWidth: 115
                                    },
                                    items: [
                                        {
                                            xtype: 'combobox',
                                            fieldLabel: 'Motif',
                                            name: 'lgMOTIFRETOUR',
                                            store: storetypemotif,
                                            valueField: 'lgMOTIFRETOUR',
                                            displayField: 'strLIBELLE',
                                            typeAhead: true,
                                            pageSize: 20,
                                            queryMode: 'remote',
                                            flex: 1,
                                            emptyText: 'Choisir un Motif...',
                                            allowBlank: false

                                        }



                                    ]
                                }

                            ],
                            dockedItems: [
                                {
                                    xtype: 'toolbar',
                                    dock: 'bottom',
                                    ui: 'footer',
                                    layout: {
                                        pack: 'end',
                                        type: 'hbox'
                                    },
                                    items: [
                                        {
                                            xtype: 'button',
                                            text: 'Enregistrer',
                                            handler: function (btn) {
                                                const formulaire = btn.up('form');
                                                if (formulaire.isValid()) {
                                                    let progress = Ext.MessageBox.wait('Veuillez patienter . . .', 'En cours de traitement!');
                                                    Ext.Ajax.request({
                                                        method: 'PUT',
                                                        headers: {'Content-Type': 'application/json'},
                                                        url: '../api/v1/retourfournisseur/full-bl/' + record.get('lgBONLIVRAISONID'),
                                                        params: Ext.JSON.encode(formulaire.getValues()),
                                                        success: function (response, options) {
                                                            progress.hide();
                                                            const result = Ext.JSON.decode(response.responseText, true);
                                                            if (result.success) {
                                                                win.destroy();
                                                                MeControleAchats.onRechClick();
                                                            } else {
                                                                Ext.MessageBox.show({
                                                                    title: 'Message d\'erreur',
                                                                    width: 320,
                                                                    msg: result.msg,
                                                                    buttons: Ext.MessageBox.OK,
                                                                    icon: Ext.MessageBox.ERROR

                                                                });
                                                            }

                                                        },
                                                        failure: function (response, options) {
                                                            progress.hide();
                                                            Ext.Msg.alert("Message", 'Erreur du système ' + response.status);
                                                        }

                                                    });
                                                }
                                            }
                                        },
                                        {
                                            xtype: 'button',
                                            text: 'Annuler',
                                            handler: function (btn) {
                                                win.destroy();
                                            }

                                        }
                                    ]
                                }
                            ]
                        }
                    ]

                });
    }

});