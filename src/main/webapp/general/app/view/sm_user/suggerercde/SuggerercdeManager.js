/* global Ext, currentMonth */

var url_services_transaction_suggerercde = '../webservices/sm_user/suggerercde/ws_transaction.jsp?mode=';
var url_services_pdf_liste_suggerercde = '../api/v1/editions/suggestion/';

var Me_Window;
var Omode;
var orderIdRef;
var famille_id_search;
var in_total_vente;
var int_total_formated;
var titre;
var int_montant_vente;
var LaborexWorkFlow, myAppController;
var int_montant_achat;

Ext.util.Format.decimalSeparator = ',';
Ext.util.Format.thousandSeparator = '.';

function amountformat(val) {
    return Ext.util.Format.number(val, '0,000.');
}

Ext.define('testextjs.view.sm_user.suggerercde.SuggerercdeManager', {
    extend: 'Ext.form.Panel',
    requires: ['testextjs.view.commandemanagement.analyse.FenetrePrevision',
        'Ext.selection.CellModel',
        'Ext.grid.*',
        'Ext.form.*',
        'Ext.layout.container.Column',
        'testextjs.model.Famille',
        'testextjs.controller.LaborexWorkFlow',
        'testextjs.model.Grossiste',
        'testextjs.model.TSuggestionOrderDetails',
        'Ext.window.Window',
        'testextjs.view.sm_user.suggerercde.EquivalentsDciFenetre',
        'testextjs.view.sm_user.suggerercde.ProduitsRetiresFenetre',
        'testextjs.view.commandemanagement.disponibilite.DisponibilitePharmaMl'
    ],
    config: {
        odatasource: '',
        parentview: '',
        mode: '',
        titre: '',
        plain: true,
        maximizable: true,
        closable: false,
        nameintern: ''
    },
    xtype: 'suggerercdemanager',
    id: 'suggerercdemanagerID',
    frame: true,
    title: 'Traitement de suggestion',
    bodyStyle: 'background-color:#E5E9EC;',
    bodyPadding: 5,
    layout: 'column',

    lastEditContext: null,
    focusContext: {
        row: 0
    },

    initComponent: function () {
        Me_Window = this;
        /* retour du 06/12 : effet d'ajout de la vente, parametre lu des l'ouverture */
        if (window.PrestigeAjoutDiscret) {
            PrestigeAjoutDiscret.lire();
        }
        int_montant_vente = 0;
        int_montant_achat = 0;
        var itemsPerPageGrid = 10;
        titre = this.getTitre();
        myAppController = Ext.create('testextjs.controller.App', {});
        LaborexWorkFlow = Ext.create('testextjs.controller.LaborexWorkFlow', {});

        const AppController = testextjs.app.getController('App');
        orderIdRef = this.getNameintern();
        /* decision du 21/12 : garde-fou (lignes deja commandees) lu des l'ouverture, pour que le premier clic sur
           « Exporter CSV » ou « Commander par PharmaML » arme le bouton sans attendre le serveur. Suggestion creee dans
           cet ecran : lue au clic (une saisie peut aller dans une suggestion existante du meme grossiste). */
        /* Codex 21/12 (contre-verification 2, point 1.5) : la reponse va a l'objet de CETTE ouverture, jamais a celui
           d'une suggestion ouverte depuis */
        var gardeFouLu = {id: orderIdRef && orderIdRef !== '0' ? orderIdRef : null, texte: undefined};
        Me_Window.gardeFouLu = gardeFouLu;
        if (gardeFouLu.id) {
            Ext.Ajax.request({
                method: 'GET',
                url: '../api/v1/suggestion/' + encodeURIComponent(gardeFouLu.id) + '/garde-fou',
                success: function (response) {
                    var o = Ext.decode(response.responseText, true);
                    if (o && o.success === true) {
                        gardeFouLu.texte = o.texte || '';
                    }
                }
            });
        }
        /* Sortie des JSP (plan d'octobre) : meme recherche que ws_search_data.jsp, par l'API. Le store partage
           SearchStore garde son adresse pour les autres ecrans. */
        const store = Ext.create('testextjs.store.SearchStore', {
            proxy: {
                type: 'ajax',
                url: '../api/v1/referentiel-article/recherche-produits',
                reader: {type: 'json', root: 'data', totalProperty: 'total'}
            }
        });
        // un detail n'est jamais suggere : la recherche d'ajout ne propose que les boites
        store.getProxy().setExtraParam('exclude_detail', '1');
        const storerepartiteur = new Ext.data.Store({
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

        const store_details_sugg = new Ext.data.Store({
            model: 'testextjs.model.TSuggestionOrderDetails',
            pageSize: itemsPerPageGrid,
            autoLoad: false,
            proxy: {
                type: 'ajax',
                url: '../api/v1/suggestion/list/items',
                timeout: 240000,
                reader: {
                    type: 'json',
                    root: 'data',
                    totalProperty: 'total'
                }
            },
            listeners: {
                load: function (store, records, successful) {
                    if (!successful) {
                        return;
                    }
                    if (window.PrestigeAbc) {
                        window.PrestigeAbc.charger(store, 'lg_FAMILLE_ID');
                    }

                    var grid = Ext.getCmp('gridpanelSuggestionID');
                    Me_Window.getSuggestionAmount(orderIdRef);
                    Me_Window.majColonnesExtranet(grid, store);
                    
                    if (grid && store.getCount() === 0 && store.currentPage > 1) {
                        grid.down('pagingtoolbar').movePrevious();
                        return;
                    }
                    
                    if (grid) {
                        var focusIndex = 0; 
                        if (Me_Window.focusContext && Me_Window.focusContext.row !== undefined) {
                            focusIndex = Me_Window.focusContext.row;
                        }
                        
                        focusIndex = Math.max(0, Math.min(focusIndex, store.getCount() - 1));
                        
                        Me_Window.focusCell(grid, focusIndex);
                        
                        Me_Window.focusContext = { row: 0 }; 
                    }
                }
            }
        });
        
        const int_BUTOIR = new Ext.form.field.Display({
            xtype: 'displayfield', fieldLabel: 'Butoir ::', labelWidth: 50,
            name: 'int_DATE_BUTOIR_ARTICLE', id: 'int_DATE_BUTOIR_ARTICLE',
            fieldStyle: "color:blue;font-size:1.5em;font-weight: bold;", margin: '0 15 0 0', value: "0"
        });
        const int_VENTE = new Ext.form.field.Display({
            xtype: 'displayfield', fieldLabel: 'Valeur Vente ::', labelWidth: 95,
            name: 'int_VENTE', id: 'int_VENTE',
            fieldStyle: "color:blue;font-size:1.5em;font-weight: bold;", margin: '0 15 0 0', value: "0"
        });
        const int_ACHAT = new Ext.form.field.Display({
            xtype: 'displayfield', fieldLabel: 'Valeur Achat ::', labelWidth: 95,
            name: 'int_ACHAT', id: 'int_ACHAT',
            fieldStyle: "color:blue;font-size:1.5em;font-weight: bold;", margin: '0 15 0 0', value: "0"
        });
        
        this.cellEditing = new Ext.grid.plugin.CellEditing({
            clicksToEdit: 1,
            pluginId: 'cellplugin'
        });

        Ext.apply(this, {
            width: '98%',
            cls: 'screen-wrap',
            fieldDefaults: {labelAlign: 'left', labelWidth: 90, anchor: '100%', msgTarget: 'side'},
            layout: {type: 'vbox', align: 'stretch', padding: 10},
            /* retour du 25/11 : sur un ecran bas (1280 x 720 en plein ecran, barre des taches : ~600 px utiles), la
               liste garde ses 370 px minimum et sa pagination passait sous le bas de l'ecran, sans moyen d'y aller :
               l'ecran defile alors verticalement */
            overflowY: 'auto',
            // Pas de flex par defaut : il etait pose sur TOUS les enfants, y compris la barre
            // de boutons, et les quatre zones se partageaient la hauteur en parts egales. Sur
            // un ecran plein page, les deux cadres du haut devenaient d'immenses cadres vides
            // et la liste des produits etait ecrasee. Les cadres du haut prennent desormais
            // leur hauteur naturelle et c'est la liste qui recoit la place restante.
            id: 'panelID',
            items: [{
                xtype: 'fieldset',
                title: 'Informations sur la suggestion',
                cls: 'ig-card ig-simple',
                collapsible: true, defaultType: 'textfield', margin: '5 0 5 0',
                layout: 'anchor', defaults: {anchor: '100%'},
                items: [
                    {
                        xtype: 'fieldcontainer', layout: 'hbox', combineErrors: true,
                        defaultType: 'textfield', defaults: {hideLabel: 'true'},
                        items: [{
                                xtype: 'combobox', fieldLabel: 'Repartiteur', allowBlank: false,
                                name: 'Code.Rep', margin: '0 15 0 0', id: 'lg_GROSSISTE_ID',
                                store: storerepartiteur, valueField: 'lg_GROSSISTE_ID', displayField: 'str_LIBELLE',
                                // typeAhead retire : pre-completait avec le premier resultat
                                queryMode: 'remote', pageSize: 999, emptyText: 'Choisir un repartiteur...',
                                listeners: {
                                    select: function (cmp) {
                                        if (titre === 'Suggestion de commande') {
                                            Me_Window.onchangeGrossiste();
                                        }
                                    }
                                }
                            },
                            int_BUTOIR,
                            int_ACHAT,
                            int_VENTE]
                    }]
            },
            {
                xtype: 'fieldset',
                title: 'Ajout Produit',
                cls: 'dg-card',
                collapsible: true, defaultType: 'textfield', width: 300,
                layout: 'anchor', defaults: {anchor: '100%'},
                items: [
                    {
                        xtype: 'fieldcontainer', fieldLabel: 'Produit', layout: 'hbox',
                        combineErrors: true, defaultType: 'textfield',
                        defaults: {hideLabel: 'true'},
                        items: [
                            {
                                xtype: 'combobox', fieldLabel: 'Article', name: 'str_NAME',
                                id: 'str_NAME', store: store, margins: '0 10 5 10',
                                enableKeyEvents: true, valueField: 'CIP', displayField: 'str_DESCRIPTION',
                                // typeAhead retire : il pre-completait le champ avec le premier
                                // resultat et la liste se retrouvait filtree sur ce seul produit
                                pageSize: 999, flex: 2,
                                queryMode: 'remote', emptyText: 'Choisir un article par Nom ou Cip...',
                                listConfig: {
                                    loadingText: 'Recherche...',
                                    emptyText: 'Pas de produit trouvé.',
                                    getInnerTpl: function () {
                                        return '<tpl for="."><tpl if="int_NUMBER_AVAILABLE <=0"><span style="color:#17987e;font-weight:bold;"><span style="width:100px;display:inline-block;">{CIP}</span>{str_DESCRIPTION} <span style="float: right;"> ( {int_PRICE} )</span></span><tpl else><span style="font-weight:bold;"><span style="width:100px;display:inline-block;">{CIP}</span>{str_DESCRIPTION} <span style="float: right; "> ( {int_PRICE} )</span></span></tpl></tpl>';
                                    }
                                },
                                listeners: {
                                    select: function (cmp) {
                                        const value = cmp.getValue();
                                        const record = cmp.findRecord(cmp.valueField || cmp.displayField, value);
                                        Ext.getCmp('lg_FAMILLE_ID_VENTE').setValue(record.get('lg_FAMILLE_ID'));
                                        Ext.getCmp('int_QUANTITE').focus(true, 100, function () {
                                            Ext.getCmp('int_QUANTITE').selectText(0, 1);
                                        });
                                        Ext.getCmp('btn_detail').enable();
                                    }
                                }
                            },
                            {
                                xtype: 'displayfield', fieldLabel: 'Id produit :', name: 'lg_FAMILLE_ID_VENTE',
                                id: 'lg_FAMILLE_ID_VENTE', labelWidth: 120, hidden: true,
                                fieldStyle: "color:blue;", margin: '0 15 0 0'
                            },
                            {
                                fieldLabel: 'Quantit&eacute;', emptyText: 'Quantite', name: 'int_QUANTITE',
                                id: 'int_QUANTITE', xtype: 'numberfield', margin: '0 15 0 10',
                                minValue: 1, width: 400, value: 1, allowBlank: false,
                                enableKeyEvents: true, regex: /[0-9.]/,
                                listeners: {
                                    specialKey: function (field, e) {
                                        if (e.getKey() === e.ENTER) {
                                            if (Ext.getCmp('str_NAME').getValue() !== "") {
                                                Me_Window.onEdit();
                                            } else {
                                                Ext.MessageBox.alert('Error Message', 'Verifiez votre selection svp');
                                            }
                                        }
                                    }
                                }
                            },
                            {text: 'Ajouter', id: 'btn_add', margins: '0 0 0 6', hidden: true, xtype: 'button', handler: this.onbtnadd, disabled: true},
                            {text: 'Voir infos produit', id: 'btn_detail',cls: 'btn-primary', margins: '0 0 0 6', xtype: 'button', handler: this.onbtndetail, disabled: true}
                        ]
                    }
                ]
            },
                {
                    xtype: 'fieldset',
                    title: 'Liste des produits de la suggestion',
                    cls: 'dg-card',
                    // seul cadre a recevoir la place restante ; minHeight garde les 370 px
                    // d'origine si l'ecran venait a etre affiche en hauteur automatique
                    flex: 1,
                    /* plan du 17/12 : a 1280 x 600 les 370 px poussaient la barre du bas 113 px sous l'ecran (boutons
                       inaccessibles) ; le minimum suit la hauteur de la fenetre, 370 des 750 px (rien ne change au-dessus) */
                    minHeight: Math.max(200, Math.min(370, (window.innerHeight || 768) - 380)),
                    collapsible: true, defaultType: 'textfield', layout: 'fit',
                    items: [{
                            xtype: 'gridpanel',
                            id: 'gridpanelSuggestionID',
                            /* retours du 10/10 : marges des cellules reduites (sugg-compacte) */
                            cls: 'my-grid-header sugg-compacte',
                            plugins: [this.cellEditing],
                            store: store_details_sugg,
                            listeners: {
                                cellclick: function (view, td, cellIndex, record, tr, rowIndex, e) {
                                    if (e && e.getTarget && e.getTarget('[data-verif-dispo]')) {
                                        Me_Window.verifierDispoProduit(record.get('lg_FAMILLE_ID'));
                                        return;
                                    }
                                    Me_Window.showProduitInfos(record);
                                    /* Clic sur le repere « ≡ DCI » : la meme analyse, limitee a cette ligne. */
                                    if (e && e.getTarget && e.getTarget('[data-eq]')) {
                                        Me_Window.onEquivalentsDci(null, null, record.get('lg_SUGGESTION_ORDER_DETAILS_ID'));
                                    }
                                },
                                select: function (sm, record) {
                                    Me_Window.showProduitInfos(record);
                                }
                            },
                            columns: [
                                {text: 'CIP', flex: 0.7, sortable: true, dataIndex: 'str_FAMILLE_CIP', renderer: Me_Window.columnRenderer},
                                /* plan du 06/11, point 12 : libelle plus large, la place vient de QTE, MOY et SEUIL */
                                {text: 'LIBELLE', flex: 3.6, sortable: true, dataIndex: 'str_FAMILLE_NAME', renderer: Me_Window.libelleRenderer},
                                /* Disponibilite PharmaML (plan d'octobre 1.2) : dernier resultat connu, info-bulle detaillee. */
                                /* Retours du 06/10 : indicateur seul, sans entete, et verification de ce produit sur la ligne (⟳). */
                                {text: '', itemId: 'colDispo', width: 40, sortable: false, menuDisabled: true, align: 'center', resizable: false,
                                    tooltip: 'Disponibilité PharmaML',
                                    renderer: function (v, meta, record) {
                                        /* Retours du 10/10 : meme fond que la ligne (pas de trou blanc). */
                                        meta.style = Me_Window.manageColor(record);
                                        return testextjs.view.commandemanagement.disponibilite.DisponibilitePharmaMl.renduAvecVerif(
                                                (Me_Window.etatDispo || {})[record.get('lg_FAMILLE_ID')], meta, Me_Window.dispoActive === false);
                                    }},
                                /* Demande du 09/11 : donnees de l'extranet du grossiste lie (onglet « Grossistes lies » des extranets).
                                   Une valeur dans la cellule, toutes au survol. Stock : seulement si KEY_AFFICHER_STOCK_GROSSISTE = 1. */
                                {text: 'UG', itemId: 'colUgGrossiste', width: 120, sortable: false, menuDisabled: true, hidden: true,
                                    tooltip: 'Unités gratuites proposées par le grossiste (dernière lecture de son extranet)',
                                    renderer: function (v, meta, record) {
                                        meta.style = Me_Window.manageColor(record);
                                        return Me_Window.celluleExtranet(meta, ((record.raw || {}).extranet || {}).ug, '#16a085');
                                    }},
                                {text: 'STOCK GROS.', itemId: 'colStockGrossiste', width: 105, sortable: false, menuDisabled: true, hidden: true,
                                    tooltip: 'Disponibilité chez le grossiste (dernière lecture de son extranet)',
                                    renderer: function (v, meta, record) {
                                        meta.style = Me_Window.manageColor(record);
                                        return Me_Window.celluleExtranet(meta, ((record.raw || {}).extranet || {}).stock, '#2c3e50');
                                    }},
                                {text: 'EN CDE GROS.', itemId: 'colEnCdeGrossiste', width: 95, sortable: false, menuDisabled: true, hidden: true,
                                    align: 'center', tooltip: 'Produit déjà en commande chez le grossiste (commandes en attente de son extranet)',
                                    renderer: function (v, meta, record) {
                                        meta.style = Me_Window.manageColor(record);
                                        var l = ((record.raw || {}).extranet || {}).enCommande || [];
                                        if (!l.length) {
                                            return '';
                                        }
                                        var q = 0;
                                        Ext.each(l, function (c) {
                                            q += parseInt(String(c.quantite).replace(/\s/g, ''), 10) || 0;
                                        });
                                        meta.tdAttr = 'data-qtip="' + Ext.String.htmlEncode(Ext.Array.map(l, function (c) {
                                            return Ext.String.htmlEncode(c.date + ' : ' + c.quantite + ' — ' + c.designation);
                                        }).join('<br>')) + '"';
                                        return '<b style="color:#d35400">Oui (' + q + ')</b>';
                                    }},
                                /* Repere « ≡ DCI » : n'apparait qu'apres un clic sur « Équivalents DCI » (rien n'est calcule a l'ouverture). */
                                {text: 'DCI', itemId: 'colEquivalentDci', width: 64, sortable: false, menuDisabled: true, hidden: true, align: 'center',
                                    renderer: function (v, meta, record) {
                                        meta.style = Me_Window.manageColor(record);
                                        var l = Me_Window.marquesDci && Me_Window.marquesDci[record.get('lg_SUGGESTION_ORDER_DETAILS_ID')];
                                        if (!l) {
                                            return '';
                                        }
                                        meta.tdAttr = 'data-qtip="' + Ext.String.htmlEncode(l.substituts.length + ' équivalent(s) en stock, ' + l.couverte + ' couvert(s) sur ' + l.qteSuggeree) + '"';
                                        return '<span class="eq-marque" data-eq="1">≡ ' + l.couverte + '</span>';
                                    }},
                                {text: 'PRIX.VENTE', flex: 1, sortable: true, dataIndex: 'lg_FAMILLE_PRIX_VENTE', align: 'right', renderer: Me_Window.numberColumnRenderer, editor: {xtype: 'numberfield', minValue: 1, selectOnFocus: true, allowBlank: false, regex: /[0-9.]/, listeners: {afterrender: function (f) { f.inputEl.on('input', function () { Me_Window._brutCellule = f.getRawValue(); }); }}}},
                                {text: 'PRIX A. TARIF', flex: 1, sortable: true, hidden: true, align: 'right', renderer: Me_Window.numberColumnRenderer, dataIndex: 'lg_FAMILLE_PRIX_ACHAT', editor: {xtype: 'numberfield', minValue: 1, allowBlank: false, selectOnFocus: true, regex: /[0-9.]/}},
                                {text: 'PRIX A. FACT', flex: 1, sortable: true, dataIndex: 'int_PAF_SUGG', align: 'right', renderer: Me_Window.numberColumnRenderer, editor: {xtype: 'numberfield', minValue: 1, allowBlank: false, regex: /[0-9.]/, listeners: {afterrender: function (f) { f.inputEl.on('input', function () { Me_Window._brutCellule = f.getRawValue(); }); }}}},
                                {text: 'PRIX TIPS', flex: 1, sortable: true, hidden: true, align: 'right', renderer: Me_Window.numberColumnRenderer, dataIndex: 'int_PRIX_REFERENCE'},
                                {
                                    text: 'STOCK',
                                    flex: 1,
                                    sortable: true,
                                    dataIndex: 'int_STOCK',
                                    align: 'right',
                                    renderer: function (value, metadata, record) {
                                        var bgStyle = Me_Window.manageColor(record);
                                        metadata.style = bgStyle + 'color: blue; font-weight: bold; font-size: 16px;';
                                        return amountformat(value);
                                    }
                                },
                                /* plan du 06/11, point 12 : RES = stock du magasin de reserve, en vert (meme valeur que « Stock Res ») */
                                {text: 'RES', itemId: 'colStockReserve', width: 56, sortable: true, dataIndex: 'int_STOCK_RESERVE', align: 'right', tooltip: 'Stock réserve',
                                    renderer: function (value, metadata, record) {
                                        metadata.style = Me_Window.manageColor(record) + 'color: #2E7D32; font-weight: bold; font-size: 16px;';
                                        metadata.tdCls = 'vp-res';
                                        return amountformat(Number(value) || 0);
                                    }},
                                {text: 'SEUIL', width: 62, sortable: true, dataIndex: 'int_SEUIL', align: 'right', renderer: Me_Window.numberColumnRenderer, editor: {xtype: 'numberfield', minValue: 1, selectOnFocus: true, allowBlank: false, regex: /[0-9.]/, listeners: {afterrender: function (f) { f.inputEl.on('input', function () { Me_Window._brutCellule = f.getRawValue(); }); }}}},
                                /* Colisage (plan d'octobre 1.6) : rappel, informatif ; rien n'est arrondi. */
                                {text: 'COLIS.', width: 58, sortable: false, menuDisabled: true, dataIndex: 'int_COLISAGE', align: 'right',
                                    renderer: function (v, meta, record) {
                                        meta.style = Me_Window.manageColor(record);
                                        return v ? v : '<span style="color:#9aa8b6">—</span>';
                                    }},

                                {
    header: 'QTE',
    dataIndex: 'int_NUMBER',
    width: 62,
    align: 'right',
    renderer: function (value, metadata, record) {
        var bgStyle = Me_Window.manageColor(record);
        metadata.style = bgStyle + 'color: green; font-weight: bold; font-size: 16px;';
        return amountformat(value);
                                    },
                                    editor: {
                                        xtype: 'numberfield',
                                        minValue: 0,
                                        selectOnFocus: true,
                                        allowBlank: false,
                                        blankText: 'Saisissez une quantité (0 pour retirer la ligne)',
                                        minText: 'La quantité ne peut pas être négative',
                                        enableKeyEvents: true,
                                        listeners: {
                                            /* texte saisi (clavier, collage a la souris), lu avant que le champ ne
                                               l'arrondisse (1,001 -> 1) a sa fermeture par Tab ou clic ailleurs ;
                                               'input' suit toute modification par l'utilisateur, pas les reecritures
                                               du champ lui-meme */
                                            afterrender: function (field) {
                                                field.inputEl.on('input', function () {
                                                    Me_Window._brutQte = field.getRawValue();
                                                });
                                            },
                                            specialkey: function (field, e) {
                                                if (e.getKey() === e.ENTER) {
                                                    e.stopEvent();

                                                    var grid = Ext.getCmp('gridpanelSuggestionID');
                                                    var sm = grid.getSelectionModel();
                                                    var record = sm.getSelection()[0];
                                                    var position = sm.getCurrentPosition();

                                                    if (!record) {
                                                        return;
                                                    }

                                                    /* plaque, 15/12 : quantite effacee puis Entree, le serveur recevait
                                                       une quantite vide (erreur 500 et fenetre « Erreur »). Une quantite
                                                       decimale (0,001 arrondi a 0) supprimait la ligne. Seul un entier
                                                       positif ou nul est accepte, lu sur le texte saisi ; sinon rien
                                                       n'est envoye, le champ dit pourquoi et reste en saisie. */
                                                    var brut = String(field.getRawValue() || '').trim();
                                                    var value = /^\d+$/.test(brut) ? parseInt(brut, 10) : null;
                                                    /* la grille enregistre aussi la cellule a sa fermeture (evenement
                                                       'edit', 10 ms apres Entree) : on lui dit que Entree s'en charge */
                                                    record._qteParEntree = value === null ? 'refus' : 'envoi';
                                                    if (value === null) {
                                                        var negative = /^-/.test(brut);
                                                        var decimale = /[.,]/.test(brut);
                                                        /* la grille ferme l'editeur sur Entree : on le rouvre sur la
                                                           meme ligne, vide, avec le message dans le champ */
                                                        var plugin = grid.getPlugin('cellplugin');
                                                        var colonne = grid.down('gridcolumn[dataIndex=int_NUMBER]');
                                                        Ext.defer(function () {
                                                            /* ligne retiree ou grille rechargee entre-temps, ou autre
                                                               cellule deja en saisie : on ne touche a rien */
                                                            if (grid.isDestroyed || !colonne || grid.getStore().indexOf(record) < 0
                                                                    || plugin.activeEditor) {
                                                                return;
                                                            }
                                                            plugin.startEdit(record, colonne);
                                                            var ed = plugin.getActiveEditor && plugin.getActiveEditor();
                                                            if (ed && ed.field && plugin.context && plugin.context.record === record) {
                                                                ed.field.setRawValue('');
                                                                ed.field.markInvalid(negative ? 'La quantité ne peut pas être négative'
                                                                    : (decimale ? 'Saisissez une quantité entière' : Me_Window.MESSAGE_QUANTITE_VIDE));
                                                                ed.field.focus(false);
                                                            }
                                                        }, 30);
                                                        return;
                                                    }

                                                    if (value === 0) {
                                                        Me_Window.onRemoveClick(grid, position.row);
                                                        return;
                                                    }

                                                    Me_Window.updateQty(record, value, position);
                                                }
                                            }
                                        }
                                    }
                                },
                                {
                                    header: 'MOY',
                                    align: 'right',
                                    width: 56,
                                    renderer: function (value, metadata, record) {
                                        var v1 = Number(record.get('int_VALUE1')) || 0;
                                        var v2 = Number(record.get('int_VALUE2')) || 0;
                                        var v3 = Number(record.get('int_VALUE3')) || 0;

                                        var moyenne = Math.round((v1 + v2 + v3) / 3);

                                        var bgStyle = Me_Window.manageColor(record);
                                        metadata.style = bgStyle + 'color: red; font-weight: bold; font-size: 16px;';

                                        return amountformat(moyenne);
                                    }
                                },

                                /* plan du 06/11, point 12 : mois en 3 lettres (Jun / Jul distincts), nom complet au survol */
                                {header: Me_Window.moisCourt(0), tooltip: AppController.getMonthToDisplay(0, currentMonth), dataIndex: 'int_VALUE0', flex: 0.8, align: 'right', renderer: Me_Window.numberColumnRenderer},
                                {header: Me_Window.moisCourt(1), tooltip: AppController.getMonthToDisplay(1, currentMonth), dataIndex: 'int_VALUE1', align: 'right', renderer: Me_Window.numberColumnRenderer, flex: 0.7},
                                {header: Me_Window.moisCourt(2), tooltip: AppController.getMonthToDisplay(2, currentMonth), dataIndex: 'int_VALUE2', align: 'right', format: '0,000.', renderer: Me_Window.numberColumnRenderer, flex: 0.7},
                                {header: Me_Window.moisCourt(3), tooltip: AppController.getMonthToDisplay(3, currentMonth), dataIndex: 'int_VALUE3', align: 'right', renderer: Me_Window.numberColumnRenderer, flex: 0.7},
                                /* plan du 17/12, point 2 : le stock detail s'affiche dans une bulle au survol de l'icone « i » (plus de fenetre) */
                                {itemId: 'colStockDetail', width: 30, sortable: false, menuDisabled: true, align: 'center', dataIndex: 'int_STOCK_DETAIL',
                                    tooltip: 'Stock et consommation du détail (boîtes ouvertes) : passer la souris sur le « i »',
                                    renderer: function (v, meta, record) {
                                        return Me_Window.iconeStockDetail(record);
                                    }},
                                /* retours du 10/10 : meme icone, ouvre la fenetre de prevision du produit (detail habituel sans le droit) */
                                {xtype: 'actioncolumn', width: 30, sortable: false, menuDisabled: true, items: [{icon: 'resources/images/icons/fam/application_view_list.png', tooltip: 'Prévision du produit : ventes, calcul de la quantité à commander', scope: this, handler: this.onPrevisionClick}]},
                                {xtype: 'actioncolumn', width: 30, sortable: false, menuDisabled: true, items: [{/*icon: 'resources/images/icons/fam/delete.png',*/ tooltip: 'Supprimer', scope: this/*, handler: this.onRemoveClick*/}]}
                            ],
                        tbar: [
                            {xtype: 'textfield', id: 'rechercherDetail', name: 'rechercherDetail', emptyText: 'Recherche', width: 190, listeners: {'render': function (cmp) {cmp.getEl().on('keypress', function (e) {if (e.getKey() === e.ENTER) {Me_Window.onRechClick();}});}}},
                            /* plan du 21/11, point 4.2 : « Actualiser » et le filtre de disponibilite passent dans la barre
                               de pagination ; la barre du haut laisse la place aux informations du produit */
                            {xtype: 'tbtext', id: 'suggInfoBar', flex: 1, text: "Sélectionnez un produit (colonne QTE) pour voir ses informations d'aide à la décision."}
                        ],
                        
                        bbar: {
                            xtype: 'pagingtoolbar',
                            pageSize: itemsPerPageGrid,
                            store: store_details_sugg,
                            displayInfo: true,
                            plugins: new Ext.ux.ProgressBarPager(),
                            /* plan du 21/11, point 4.2 : juste apres le bouton actualiser de la pagination */
                            items: [
                                {xtype: 'tbseparator'},
                                /* plan du 08/11, point 11.4 : recharge la page en cours (recherche gardee), lignes ET couleurs */
                                {xtype: 'button', text: 'Actualiser', id: 'btn_sugg_actualiser', iconCls: 'x-tbar-loading',
                                    tooltip: 'Recharger les lignes et leurs couleurs (commande en cours, autre suggestion, BL non clôturé)',
                                    handler: function () {
                                        Me_Window.actualiser();
                                    }},
                                {xtype: 'tbseparator'},
                                testextjs.view.commandemanagement.disponibilite.DisponibilitePharmaMl.comboFiltre('filtreDispo', function (v) {
                                    testextjs.view.commandemanagement.disponibilite.DisponibilitePharmaMl.filtrer(
                                            Ext.getCmp('gridpanelSuggestionID').getStore(), Me_Window.etatDispo || {}, v);
                                }),
                                /* plan du 17/12, point 11 : retire les produits deja presents dans une autre suggestion (fond
                                 * vert). Dans la pagination de la liste, pas dans la barre du bas : il y aurait pousse
                                 * « Commander par PharmaML » hors d'un ecran de 1366 px */
                                {xtype: 'tbseparator'},
                                {xtype: 'button', text: 'Déjà en suggestion', id: 'btn_deja_en_suggestion', cls: 'btn-primary',
                                    tooltip: 'Retirer de cette suggestion les produits déjà présents dans une autre suggestion (commandées comprises) ; ils restent dans « Produits retirés »',
                                    handler: function (b) {
                                        Me_Window.onDejaEnSuggestion(b);
                                    }}
                            ],
                            listeners: {
                                beforechange: function (page, currentPage) {
                                    Me_Window.focusContext = { row: 0 };
                                    const myProxy = this.store.getProxy();
                                    myProxy.params = {query: '', orderId: orderIdRef};
                                    myProxy.setExtraParam('query', Ext.getCmp('rechercherDetail').getValue());
                                    myProxy.setExtraParam('orderId', orderIdRef);
                                }
                            }
                        }
                    }]
            },
            {
                    /* retours du 10/10 (3) : marges des boutons reduites (classe sugg-barre-bas) pour que la barre,
                     * avec « Commander par PharmaML », tienne sur un ecran de 1366 px */
                    xtype: 'toolbar', ui: 'footer', dock: 'bottom', border: '0', cls: 'sugg-barre-bas',
                    items: ['->',
                        /* plan du 08/11, point 11.3 : boutons regroupes par usage (Retour | disponibilite | sorties |
                         * produits | actions principales), sans icones (elles se chevauchaient) ; chaque bouton garde
                         * son identifiant et reste a un clic */
                        {text: 'Retour', id: 'btn_cancel',cls: 'btn-primary', scope: this, hidden: false, handler: this.onbtncancel},
                        {xtype: 'tbseparator', cls: 'sugg-separateur'},
                        {text: 'Vérifier la disponibilité', id: 'btn_dispo_verifier', cls: 'btn-primary sugg-groupe-dispo', scope: this,
                            tooltip: 'Interroger le grossiste par PharmaML (information seulement, aucune commande)',
                            handler: function (b) {
                                /* plan du 21/11, point 4.5 : bouton grise quand la disponibilite est coupee */
                                if (b && b.dispoCoupee) {
                                    return;
                                }
                                Me_Window.verifierDispo(false);
                            }},
                        {text: 'Revérifier les indisponibles', id: 'btn_dispo_reverifier', cls: 'btn-primary sugg-groupe-dispo', scope: this,
                            tooltip: 'Interroger un grossiste au choix pour les produits non disponibles',
                            handler: function () {
                                Me_Window.verifierDispo(true);
                            }},
                        {text: 'Imprimer la disponibilité', id: 'btn_dispo_imprimer', cls: 'btn-primary sugg-groupe-dispo', scope: this,
                            handler: function () {
                                testextjs.view.commandemanagement.disponibilite.DisponibilitePharmaMl.imprimer('SUGGESTION', orderIdRef,
                                        Me_Window.getOdatasource() && Me_Window.getOdatasource().str_REF);
                            }},
                        {xtype: 'tbseparator', cls: 'sugg-separateur'},
                        {text: 'Imprimer', id: 'btn_print',cls: 'btn-primary', scope: this, hidden: true, handler: this.onbtnprint},
                        /* Export CSV de la suggestion en cours : meme fichier (CIP;QTE) que
                         * l'export deja disponible depuis la liste des suggestions. Le
                         * telechargement part du clic, pas d'un retour de requete : aucune
                         * fenetre surgissante a debloquer. */
                        {text: 'Exporter CSV', id: 'btn_export_csv', cls: 'btn-primary', scope: this,
                            tooltip: 'Exporter les lignes de cette suggestion au format CSV',
                            handler: this.onbtnexportcsv},
                        {xtype: 'tbseparator', cls: 'sugg-separateur'},
                        {text: 'Équivalents DCI', id: 'btn_equivalents_dci', cls: 'btn-primary', scope: this,
                            tooltip: 'Produits de la suggestion déjà couverts par un équivalent (même DCI) en stock',
                            handler: this.onEquivalentsDci},
                        {text: 'Produits retirés', id: 'btn_produits_retires', cls: 'btn-primary', scope: this,
                            tooltip: 'Produits supprimés de cette suggestion : les ramener',
                            handler: this.onProduitsRetires},
                        {xtype: 'tbseparator', cls: 'sugg-separateur'},
                        {
                            text: 'Nettoyer la suggestion',
                            id: 'btn_clean_sugg',
                            cls: 'sugg-action-principale',
                            scope: this,
                            tooltip: 'Retirer les produits au-dessus du seuil (rayon + réserve)',
                            handler: this.onCleanSuggestion,
                            style: {
                                'background-image': 'none',
                                'background-color': 'orange !important', 
                                'border-color': '#A36A00 !important'            
                            }
                    },
                    /* retours du 10/10 (3) : « Commander par PharmaML » au bas de la suggestion ouverte, avec les autres boutons */
                    {xtype: 'button', text: 'Commander par PharmaML', id: 'btn_sugg_commander_pml', cls: 'btn-primary btn-commander-pml',
                        tooltip: 'Envoyer cette suggestion au grossiste par PharmaML ; elle passe « Commandée » à la réception de la réponse',
                        handler: function (btn) {
                            var id = orderIdRef || Me_Window.getNameintern();
                            /* confirme : second clic du garde-fou fait (parametre exige par le serveur, 21/12) */
                            var envoyer = function (confirme) {
                                testextjs.view.commandemanagement.order.EnvoiPharmaMl.commanderSuggestion(id, function (o) {
                                    if (o && o.success) {
                                        Me_Window.onbtncancel();
                                    } else if (o && o.code === 'GARDE_FOU') {
                                        Me_Window.oublierGardeFou(id);
                                    }
                                }, confirme === true);
                            };
                            var envoyerConfirme = function () {
                                envoyer(true);
                            };
                            /* decision du 21/12 : lignes deja commandees -> garde-fou dans le bouton (deux clics) ;
                               sinon l'envoi part comme avant (le bouton n'est arme qu'avec un garde-fou) */
                            if (btn.prestigeConfirmation) {
                                PrestigeConfirmation.bouton(btn, null, envoyerConfirme);
                                return;
                            }
                            Me_Window.lireGardeFou(id, function (texte) {
                                if (texte) {
                                    PrestigeConfirmation.bouton(btn, texte, envoyerConfirme);
                                } else {
                                    envoyer(false);
                                }
                            }, btn);
                        }},
                    '->'
                ]
            }]
        });
        this.callParent();
        Me_Window.etatDispo = {};
        this.chargerDispo();

        if (titre === "Suggestion de commande") {
            const OgridpanelSuggestionID = Ext.getCmp('gridpanelSuggestionID');
            Ext.getCmp('lg_GROSSISTE_ID').setValue(this.getOdatasource().lg_GROSSISTE_ID);
            Ext.getCmp('btn_print').show();
            int_montant_achat = Ext.util.Format.number(this.getOdatasource().int_TOTAL_ACHAT, '0,000.');
            int_montant_vente = Ext.util.Format.number(this.getOdatasource().int_TOTAL_VENTE, '0,000.');
            Ext.getCmp('int_VENTE').setValue(int_montant_vente + '  CFA');
            Ext.getCmp('int_ACHAT').setValue(int_montant_achat + '  CFA');
            Ext.getCmp('int_DATE_BUTOIR_ARTICLE').setValue(this.getOdatasource().int_DATE_BUTOIR_ARTICLE);
            
            /* plan du 08/11, point 11.5 : nettoyage a l'ouverture si le parametre est a 1, puis la liste */
            Me_Window.ouvrirPuisCharger(OgridpanelSuggestionID);
            /* retour du 22/11 : previsions des produits de la suggestion calculees a l'ouverture */
            testextjs.view.commandemanagement.analyse.FenetrePrevision.actualiser('SUGGESTION', orderIdRef);
        }

        Me_Window.garderCurseurHorsGrille(Ext.getCmp('gridpanelSuggestionID'));

        const grilleQte = Ext.getCmp('gridpanelSuggestionID');
        grilleQte.on('beforeedit', function (editor, e) {
            if (e.field === 'int_NUMBER') {
                Me_Window._brutQte = undefined;
            } else {
                Me_Window._brutCellule = undefined;
            }
        });
        /* saisie refusee et annulee par la grille (champ vide) : l'evenement 'edit' ne vient pas, le drapeau d'Entree
           ne doit pas rester sur la ligne (seconde relecture de Codex, 16/12) */
        grilleQte.on('canceledit', function (editor, e) {
            if (e.field === 'int_NUMBER' && e.record) {
                delete e.record._qteParEntree;
            }
        });

        Ext.getCmp('gridpanelSuggestionID').on('edit', function (editor, e) {
            const OGrid = Ext.getCmp('gridpanelSuggestionID');
            let datas;
            let url;
            const suggId = e.record.data.lg_SUGGESTION_ORDER_ID;

            if (e.field === 'int_NUMBER') {
                /* Entree est traitee par son propre gestionnaire (envoi ou refus) ; Tab ou clic ailleurs fermaient la
                   cellule en affichant une quantite jamais enregistree (retour de Codex du 16/12) */
                const parEntree = e.record._qteParEntree;
                delete e.record._qteParEntree;
                const v = e.value;
                const entier = typeof v === 'number' && isFinite(v) && Math.floor(v) === v && v >= 0;
                const brut = Me_Window._brutQte;
                Me_Window._brutQte = undefined;
                const texteEntier = brut === undefined || /^\d+$/.test(String(brut).trim());
                if (parEntree === 'refus' || !entier || !texteEntier || (!parEntree && v === 0)) {
                    /* refusee, ou 0 hors Entree (retrait de ligne reserve a Entree) : la grille revient a la base */
                    e.record.set('int_NUMBER', e.originalValue);
                    e.record.commit();
                    return;
                }
                if (!parEntree && v !== Number(e.originalValue)) {
                    Me_Window.updateQty(e.record, v, null, true);
                }
                return;
            }

            if (e.field === 'int_SEUIL' || e.field === 'lg_FAMILLE_PRIX_VENTE' || e.field === 'int_PAF_SUGG') {
                /* 16/12 : « 1,5 » enregistrait 1 (prix) ou ouvrait « server-side failure » (seuil) ; seul un entier,
                   lu sur le texte saisi, part au serveur ; sinon la cellule revient a sa valeur et dit pourquoi */
                const brutCellule = Me_Window._brutCellule;
                Me_Window._brutCellule = undefined;
                if (brutCellule !== undefined && !/^\d+$/.test(String(brutCellule).trim())) {
                    e.record.set(e.field, e.originalValue);
                    e.record.commit();
                    Me_Window.refuserCellule(e.record, e.field, 'Saisissez un nombre entier');
                    return;
                }
            }
            if (e.field === 'int_SEUIL') {
                url = '../api/v1/suggestion/item/update-seuil';
                const qtySeuil = Number(e.record.data.int_SEUIL);
                datas = {itemId: e.record.data.lg_SUGGESTION_ORDER_DETAILS_ID, seuil: qtySeuil};
            } else if (e.field === 'lg_FAMILLE_PRIX_VENTE') {
                url = '../api/v1/suggestion/item/update-prixvente';
                const prixVente = Number(e.record.data.lg_FAMILLE_PRIX_VENTE);
                datas = {itemId: e.record.data.lg_SUGGESTION_ORDER_DETAILS_ID, prixVente: prixVente};
            } else if (e.field === 'int_PAF_SUGG') {
                url = '../api/v1/suggestion/item/update-prixachat';
                const prixPaf = Number(e.record.data.int_PAF_SUGG);
                datas = {itemId: e.record.data.lg_SUGGESTION_ORDER_DETAILS_ID, prixPaf: prixPaf};
            } else {
                datas = null;
                url = null;
            }

            if (datas !== null && url !== null) {
                Ext.Ajax.request({
                    method: 'POST', url: url,
                    headers: {'Content-Type': 'application/json'},
                    params: Ext.JSON.encode(datas),
                    success: function (response, options) {
                        e.record.commit();
                        Me_Window.getSuggestionAmount(suggId);
                    },
                    failure: function (response, options) {
                        /* refus du serveur (16/12) : la cellule revient a la base et le message est dans le champ */
                        var r = Ext.JSON.decode(response.responseText, true);
                        e.record.reject();
                        if (response.status === 400 && r && r.msg) {
                            Me_Window.refuserCellule(e.record, e.field, r.msg);
                        } else {
                            Ext.Msg.alert("Message", 'server-side failure with status code ' + response.status);
                        }
                    }
                });
            }
        });
    },

    /** Plan du 06/11, point 12 : mois de l'historique en 3 lettres (indice 0 = mois courant). */
    moisCourt: function (indice) {
        var noms = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Jun', 'Jul', 'Aoû', 'Sep', 'Oct', 'Nov', 'Déc'];
        return noms[((currentMonth - indice) % 12 + 12) % 12];
    },
    /**
     * Support du 09/12 : a la fin d'une edition de cellule, ExtJS rend TOUJOURS le curseur a la grille
     * (CellEditing.onEditComplete : view.focus differe). Quand l'utilisateur quitte la quantite en cliquant dans
     * « Article » (ou tout autre champ hors de la grille), sa frappe partait donc dans la grille et etait perdue.
     * Le curseur ne revient a la grille que s'il n'est pas deja dans un champ de saisie hors d'elle : Entree, Tab et
     * Echap dans la quantite gardent leur comportement.
     */
    garderCurseurHorsGrille: function (grid) {
        const plugin = grid && grid.getPlugin('cellplugin');
        if (!plugin || plugin.prestigeCurseur) {
            return;
        }
        plugin.prestigeCurseur = true;
        const fin = plugin.onEditComplete;
        let attente = null;
        const vueGrille = grid.getView();
        /* retour de Codex (point 13) : ExtJS annule son propre retour differe (cancelFocus) quand une autre cellule
           passe en edition (Tab, Maj+Tab, clic de cellule a cellule) ; le notre doit l'etre aussi */
        const annulerVue = vueGrille.cancelFocus;
        vueGrille.cancelFocus = function () {
            if (attente) {
                clearTimeout(attente);
                attente = null;
            }
            return annulerVue ? annulerVue.apply(this, arguments) : undefined;
        };
        plugin.onEditComplete = function () {
            const vue = grid.getView();
            const focusVue = vue.focus;
            vue.focus = function (selectText) {
                vue.focus = focusVue;
                if (attente) {
                    clearTimeout(attente);
                }
                attente = setTimeout(function () {
                    attente = null;
                    if (vue.isDestroyed) {
                        return;
                    }
                    /* une cellule est de nouveau en edition, ou le curseur est deja dans un champ de saisie (de la
                       grille ou d'ailleurs) : on ne le deplace pas */
                    const actif = document.activeElement;
                    const champ = actif && /^(INPUT|TEXTAREA|SELECT)$/.test(actif.tagName);
                    if (!champ && !plugin.activeEditor) {
                        focusVue.call(vue, selectText, false);
                    }
                }, 10);
                return vue;
            };
            try {
                return fin.apply(this, arguments);
            } finally {
                vue.focus = focusVue;
            }
        };
    },

    focusCell: function(grid, rowIndex) {
        var store = grid.getStore();
        if (store.getCount() > 0 && rowIndex < store.getCount() && !grid.getPlugin('cellplugin').activeEditor) {
            Ext.defer(function() {
                var recordToFocus = store.getAt(rowIndex);
                var qteColumn = grid.down('gridcolumn[dataIndex=int_NUMBER]');
                if(recordToFocus && qteColumn) {
                    grid.getPlugin('cellplugin').startEdit(recordToFocus, qteColumn);
                    // Aide a la decision : infos du produit en cours (focus initial + navigation Entree)
                    Me_Window.showProduitInfos(recordToFocus);
                }
            }, 150);
        }
    },
    
    restoreLastFocus: function() {
        var me = this;
        if (me.lastEditContext) {
            var grid = Ext.getCmp('gridpanelSuggestionID');
            var context = me.lastEditContext;
            
            Ext.defer(function() {
                grid.getPlugin('cellplugin').startEdit(context.record, context.column);
            }, 100);
            
            me.lastEditContext = null;
        }
    },

    MESSAGE_QUANTITE_VIDE: 'Saisissez une quantité (0 pour retirer la ligne)',

    // Utilise la mise à jour locale (sans reload) pour être rapide 
    /** 16/12 : cellule refusee rouverte sur la meme ligne, avec le message dans le champ (aucune fenetre). */
    refuserCellule: function (record, champ, message) {
        var grid = Ext.getCmp('gridpanelSuggestionID');
        var plugin = grid && grid.getPlugin('cellplugin');
        var colonne = grid && grid.down('gridcolumn[dataIndex=' + champ + ']');
        Ext.defer(function () {
            if (!grid || grid.isDestroyed || !colonne || grid.getStore().indexOf(record) < 0 || plugin.activeEditor) {
                return;
            }
            plugin.startEdit(record, colonne);
            var ed = plugin.getActiveEditor && plugin.getActiveEditor();
            if (ed && ed.field && plugin.context && plugin.context.record === record) {
                ed.field.markInvalid(message);
                ed.field.focus(true);
            }
        }, 30);
    },

    updateQty: function(record, quantity, position, sansNavigation) {
        const grid = Ext.getCmp('gridpanelSuggestionID');
        
        Ext.Ajax.request({
            method: 'POST',
            url: '../api/v1/suggestion/item/update-qte-cmde',
            headers: {'Content-Type': 'application/json'},
            params: Ext.JSON.encode({
                itemId: record.get('lg_SUGGESTION_ORDER_DETAILS_ID'),
                qte: quantity
            }),
            success: function(response) {
                record.set('int_NUMBER', quantity);
                record.commit();

                if (sansNavigation) {
                    /* Tab ou clic ailleurs : montants mis a jour, le curseur reste ou l'utilisateur l'a mis */
                    Me_Window.getSuggestionAmount(record.get('lg_SUGGESTION_ORDER_ID'));
                    return;
                }
                
                Me_Window.getSuggestionAmount(record.get('lg_SUGGESTION_ORDER_ID'), function() {
                    const store = grid.getStore();
                    const pagingToolbar = grid.down('pagingtoolbar');
                    const pageData = pagingToolbar.getPageData();
                    const isLastOnPage = (position.row === store.getCount() - 1);
                    const isLastPage = (pageData.currentPage >= pageData.pageCount);

                    if (isLastOnPage && isLastPage) {
                        Me_Window.cloturerPuisProposerCsv();
                    } else if (isLastOnPage) {
                        pagingToolbar.moveNext();
                    } else {
                        Me_Window.focusCell(grid, position.row + 1);
                    }
                });
            },
            failure: function(response) {
                record.reject();
                /* 16/12 : montant trop eleve ou quantite refusee : message dans le champ, sans fenetre */
                var r = response && Ext.JSON.decode(response.responseText, true);
                if (response && response.status === 400 && r && r.msg) {
                    Me_Window.refuserCellule(record, 'int_NUMBER', r.msg);
                    return;
                }
                Ext.MessageBox.alert('Erreur', 'La mise à jour de la quantité a échoué.');
            }
        });
    },

    loadStore: function () {},

    /* Plan d'octobre 1.2 : disponibilite PharmaML (information seulement). */
    verifierDispo: function (indisponibles) {
        testextjs.view.commandemanagement.disponibilite.DisponibilitePharmaMl.verifier({
            source: 'SUGGESTION', id: orderIdRef, indisponibles: indisponibles,
            apres: function (etat) {
                Me_Window.etatDispo = etat;
                Ext.getCmp('gridpanelSuggestionID').getView().refresh();
            }
        });
    },

    /* Retours du 06/10 : verification d'un seul produit, depuis sa ligne. */
    verifierDispoProduit: function (familleId) {
        testextjs.view.commandemanagement.disponibilite.DisponibilitePharmaMl.verifierProduit({
            source: 'SUGGESTION', id: orderIdRef,
            apres: function (etat) {
                Me_Window.etatDispo = etat;
                Ext.getCmp('gridpanelSuggestionID').getView().refresh();
            }
        }, familleId);
    },

    /* Dernier etat connu, lu une fois a l'ouverture (une requete legere). */
    chargerDispo: function () {
        if (!orderIdRef || orderIdRef === '0') {
            return;
        }
        testextjs.view.commandemanagement.disponibilite.DisponibilitePharmaMl.chargerEtat('SUGGESTION', orderIdRef, function (etat, active) {
            Me_Window.etatDispo = etat;
            Me_Window.dispoActive = active;
            testextjs.view.commandemanagement.disponibilite.DisponibilitePharmaMl.appliquerActive(active, ['btn_dispo_verifier']);
            var g = Ext.getCmp('gridpanelSuggestionID');
            if (g && g.rendered) {
                g.getView().refresh();
            }
        });
    },

    /*
     * Plan d'octobre 1.3 : dernier produit traite -> statut « Clôturée », puis la question du fichier CSV. Oui : le
     * fichier est genere et la suggestion passe « Commandée » (mode CSV). Non : elle reste clôturée. Retour a la liste
     * dans les deux cas, comme avant.
     */
    cloturerPuisProposerCsv: function () {
        var id = orderIdRef;
        var retour = function () {
            Me_Window.onbtncancel();
        };
        Ext.Ajax.request({
            method: 'POST',
            url: '../api/v1/suggestion/' + encodeURIComponent(id) + '/cloturer',
            callback: function () {
              /* decision du 21/12 : la question rappelle les lignes deja commandees (fenetre d'avant, rien de plus) */
              Me_Window.lireGardeFou(id, function (garde) {
                /* Codex 21/12 (contre-verification 3, point 6.2) : avec un garde-fou, une boite dediee (meme apparence) :
                   le « Oui » en deux clics ne touche pas la boite partagee Ext.MessageBox des autres ecrans */
                var boite = garde ? Ext.create('Ext.window.MessageBox', {cls: 'sugg-fin-saisie-garde-fou'}) : Ext.MessageBox;
                boite.confirm('Fin de la saisie', 'Dernier produit de la suggestion traité : la suggestion est <b>clôturée</b>.'
                        + (garde ? '<br><br><b>' + Ext.String.htmlEncode(garde.replace(/ — cliquer encore pour commander$/, '')) + '</b>' : '')
                        + '<br><br>Voulez-vous générer le fichier CSV ?', function (btn) {
                            if (boite !== Ext.MessageBox) {
                                Ext.defer(function () {
                                    boite.destroy();
                                }, 1);
                            }
                            if (btn !== 'yes') {
                                retour();
                                return;
                            }
                            /* garde-fou cote serveur (21/12) : avec un garde-fou, le « Oui » a ete confirme en deux clics */
                            testextjs.view.commandemanagement.order.EnvoiPharmaMl.commanderCsv(id, !!garde, function () {
                                retour();
                            });
                        });
                /* Codex 21/12 (contre-verification 2, point 3.5) : avec des lignes deja commandees, « Oui » se confirme
                   dans le bouton lui-meme (premier clic : le texte du garde-fou ; second clic : le fichier) */
                if (garde) {
                    Me_Window.armerOuiFinSaisie(boite, garde);
                }
              });
            }
        });
    },

    /* « Oui » de la boite dediee de fin de saisie : premier clic, le texte du garde-fou ; second clic, la reponse « yes » */
    armerOuiFinSaisie: function (boite, garde) {
        var oui = boite && boite !== Ext.MessageBox && boite.msgButtons && boite.msgButtons.yes;
        if (!oui) {
            return;
        }
        var origine = {handler: oui.handler, scope: oui.scope};
        oui.handler = function (b, e) {
            PrestigeConfirmation.bouton(oui, garde, function () {
                PrestigeConfirmation.rendre(oui);
                origine.handler.call(origine.scope || oui, oui, e);
            });
        };
    },

    /*
     * Decision du 21/12 : texte du garde-fou de la suggestion (lignes deja commandees, cible d'une fusion), vide sinon.
     * Lecture impossible : rien n'est commande, le message le dit (pas de commande en double faute de verification).
     */
    /** Garde-fou lu a l'ouverture oublie (refus du serveur) : la prochaine commande le relit. */
    oublierGardeFou: function (id) {
        var lu = Me_Window.gardeFouLu;
        if (lu && lu.id === id) {
            /* Codex 21/12 (contre-verification 5, point 2.4) : nouvel objet, une lecture d'ouverture encore en route ne
               remet pas l'ancienne valeur */
            Me_Window.gardeFouLu = {id: id, texte: undefined};
        }
    },

    lireGardeFou: function (id, suite, bouton) {
        var lu = Me_Window.gardeFouLu;
        if (lu && lu.id && lu.id === id && typeof lu.texte === 'string') {
            suite(lu.texte);
            return;
        }
        /* Codex 21/12 (contre-verification 2, points 1.3 et 1.4) : texte pas encore lu, le bouton est desactive le temps
           de la lecture : un second clic pendant ce temps ne peut ni commander ni etre compte */
        if (bouton && bouton.setDisabled) {
            bouton.setDisabled(true);
        }
        var rendre = function () {
            if (bouton && bouton.setDisabled && !bouton.isDestroyed) {
                bouton.setDisabled(false);
            }
        };
        /* Codex 21/12 (contre-verification 3, point 5.4) : ecran ferme entre-temps (bouton detruit) : rien ne part */
        var ecranFerme = function () {
            return bouton && bouton.isDestroyed;
        };
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/suggestion/' + encodeURIComponent(id) + '/garde-fou',
            success: function (response) {
                rendre();
                if (ecranFerme()) {
                    return;
                }
                var o = Ext.decode(response.responseText, true);
                if (!o || o.success !== true) {
                    Ext.MessageBox.alert('Suggestion', 'Vérification des lignes déjà commandées impossible : rien n\'a été commandé, réessayez.');
                    return;
                }
                suite(o.texte || '');
            },
            /* Codex 21/12 (contre-verification 3, point 5.2) : un seul gestionnaire d'echec, qui rend le bouton */
            failure: function () {
                rendre();
                if (!ecranFerme()) {
                    Ext.MessageBox.alert('Suggestion', 'Vérification des lignes déjà commandées impossible : rien n\'a été commandé, réessayez.');
                }
            }
        });
    },

    /* Plan d'octobre 1.1 : analyse par bouton seulement, dans une fenetre modale. */
    onEquivalentsDci: function (bouton, e, itemId) {
        var grid = Ext.getCmp('gridpanelSuggestionID');
        Ext.create('testextjs.view.sm_user.suggerercde.EquivalentsDciFenetre', {
            suggestionId: orderIdRef,
            itemId: typeof itemId === 'string' ? itemId : null,
            apresAnalyse: function (lignes) {
                Me_Window.marquesDci = {};
                Ext.each(lignes, function (l) {
                    Me_Window.marquesDci[l.itemId] = l;
                });
                var col = grid.down('#colEquivalentDci');
                if (col) {
                    col.setVisible(true);
                }
                grid.getView().refresh();
            },
            apresRetrait: function () {
                Me_Window.marquesDci = null;
                grid.getStore().reload();
            }
        }).show();
    },

    /* Plan du 17/12, point 11 : premier clic = compte (le bouton devient « Retirer N produit(s) ? ») ; second clic =
       retrait, refuse cote serveur si le nombre a change entre-temps ou si la suggestion est commandee. */
    onDejaEnSuggestion: function (btn) {
        var grid = Ext.getCmp('gridpanelSuggestionID');
        if (btn.prestigeConfirmation) {
            PrestigeConfirmation.bouton(btn, null, Me_Window.actionDejaEnSuggestion || Ext.emptyFn);
            return;
        }
        if (btn.enCours) {
            return;
        }
        btn.enCours = true;
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/suggestion/' + encodeURIComponent(orderIdRef) + '/deja-en-suggestion',
            callback: function () {
                btn.enCours = false;
            },
            success: function (response) {
                var r = Ext.JSON.decode(response.responseText, true) || {};
                if (!r.success) {
                    PrestigeToast.afficher(r.msg || 'Lecture impossible', {niveau: 'erreur'});
                    return;
                }
                if (!r.nombre) {
                    PrestigeToast.afficher('Aucun produit de cette suggestion n\'est dans une autre suggestion.', {niveau: 'info'});
                    return;
                }
                var n = r.nombre;
                Me_Window.actionDejaEnSuggestion = function () {
                    Ext.Ajax.request({
                        method: 'POST',
                        url: '../api/v1/suggestion/' + encodeURIComponent(orderIdRef) + '/retirer-deja-en-suggestion?attendu=' + n,
                        jsonData: {},
                        success: function (rep) {
                            var o = Ext.JSON.decode(rep.responseText, true) || {};
                            if (o.success) {
                                PrestigeToast.afficher(o.retirees + (o.retirees > 1 ? ' produits retirés' : ' produit retiré')
                                        + ' (voir « Produits retirés »).', {niveau: 'ok'});
                                grid.getStore().reload();
                            } else {
                                PrestigeToast.afficher(o.msg || 'Retrait impossible', {niveau: 'erreur'});
                            }
                        },
                        failure: function (rep) {
                            PrestigeToast.afficher('Retrait impossible (' + rep.status + ')', {niveau: 'erreur'});
                        }
                    });
                };
                PrestigeConfirmation.bouton(btn, 'Retirer ' + n + (n > 1 ? ' produits ?' : ' produit ?'), Me_Window.actionDejaEnSuggestion);
            },
            failure: function (response) {
                PrestigeToast.afficher('Lecture impossible (' + response.status + ')', {niveau: 'erreur'});
            }
        });
    },

    /* Plan d'octobre 1.4 : produits supprimes de la suggestion, recuperables. */
    onProduitsRetires: function () {
        var grid = Ext.getCmp('gridpanelSuggestionID');
        Ext.create('testextjs.view.sm_user.suggerercde.ProduitsRetiresFenetre', {
            suggestionId: orderIdRef,
            apresRetour: function () {
                grid.getStore().reload();
            }
        }).show();
    },

    onbtnprint: function () {
        Ext.MessageBox.confirm('Message', 'Confirmation de l\'impression de cette suggestion',
                function (btn) {
                    if (btn == 'yes') {
                        Me_Window.onPdfClick(orderIdRef);
                    }
                });
    },

    onPdfClick: function (lg_SUGGESTION_ORDER_ID) {
        var linkUrl = url_services_pdf_liste_suggerercde + encodeURIComponent(lg_SUGGESTION_ORDER_ID);
        window.open(linkUrl);
    },

    /* Export CSV de la suggestion ouverte : le fichier (CIP;QTE) que l'officine envoie au
     * grossiste. Le telechargement part du clic lui-meme, sans passer par un retour de
     * requete : rien a debloquer cote navigateur. */
    onbtnexportcsv: function (btn) {
        if (!orderIdRef) {
            Ext.MessageBox.alert('Message', "Aucune suggestion ouverte : rien à exporter.");
            return;
        }
        var id = orderIdRef;
        /* plan du 17/12, point 12 : exporter = suggestion « Commandée · CSV » (comme a la fin de la saisie), pour toutes
           les suggestions, manuelles comprises ; confirmation dans le bouton ; retour a la liste ensuite */
        var exporter = function () {
            btn.setDisabled(true);
            /* garde-fou cote serveur (21/12) : le bouton a ete arme avec le garde-fou -> second clic fait */
            testextjs.view.commandemanagement.order.EnvoiPharmaMl.commanderCsv(id, !!btn.gardeFouArme, function (fait) {
                if (fait) {
                    Me_Window.onbtncancel();
                } else {
                    /* Codex 21/12 (contre-verification 4, point 15.1) : refus du garde-fou (apparu entre-temps) : le clic
                       suivant relit le garde-fou au lieu de reproposer la confirmation ordinaire */
                    Me_Window.oublierGardeFou(id);
                    if (!btn.isDestroyed) {
                        btn.setDisabled(false);
                    }
                }
            });
        };
        /* decision du 21/12 : lignes deja commandees -> le bouton arme affiche le garde-fou au lieu de « Exporter : passe
           Commandée ? » ; second clic : l'export, comme avant */
        if (btn.prestigeConfirmation) {
            PrestigeConfirmation.bouton(btn, null, exporter);
            return;
        }
        Me_Window.lireGardeFou(id, function (garde) {
            btn.gardeFouArme = garde || '';
            PrestigeConfirmation.bouton(btn, garde || 'Exporter : passe Commandée ?', exporter);
        }, btn);
    },

    setTitleFrame: function (str_data) {
        this.title = this.title + " :: Ref " + str_data;
    },

    onfiltercheck: function () {
        var str_name = Ext.getCmp('str_NAME').getValue();
        if (str_name.length < 4) {
            Ext.getCmp('btn_add').disable();
        }
    },

    onbtnadd: function () {
        if (orderIdRef === "" || orderIdRef === undefined) {
            orderIdRef = null;
        }

        if (Ext.getCmp('lg_GROSSISTE_ID').getValue() === null) {
            Ext.MessageBox.alert('Error Message', 'Renseignez le Grossiste ', function () {
                Ext.getCmp('lg_GROSSISTE_ID').focus();
            });
        } else {
            testextjs.app.getController('App').ShowWaitingProcess();
            Ext.Ajax.request({
                url: url_services_transaction_suggerercde + 'create',
                params: {
                    lg_FAMILLE_ID: Ext.getCmp('lg_FAMILLE_ID_VENTE').getValue(),
                    lg_SUGGESTION_ORDER_ID: orderIdRef,
                    lg_SUGGESTION_ORDER_DETAILS_ID: null,
                    lg_GROSSISTE_ID: Ext.getCmp('lg_GROSSISTE_ID').getValue(),
                    int_NUMBER: Ext.getCmp('int_QUANTITE').getValue()
                },
                success: function (response) {
                    testextjs.app.getController('App').StopWaitingProcess();
                    let object = Ext.JSON.decode(response.responseText, false);
                    if (object.errors_code == "0") {
                        Ext.MessageBox.alert('Error Message', object.errors);
                    } else {
                        orderIdRef = object.ref;
                        Me_Window.setTitleFrame(object.ref);
                        //Me_Window.focusContext = { row: 0 };
                        Ext.getCmp('gridpanelSuggestionID').getStore().reload();
                    }
                },
                failure: function (response) {
                    testextjs.app.getController('App').StopWaitingProcess();
                    Ext.MessageBox.alert('Error Message', response.responseText);
                }
            });
        }
    },
    
  onCleanSuggestion: function(bouton) {
    var me = this; 

    if (!orderIdRef) {
        Ext.MessageBox.alert('Information', 'Aucune suggestion active à nettoyer.');
        return;
    }

    /* plan du 08/11, point 11.3 : confirmation dans le bouton (plus de fenetre) */
    PrestigeConfirmation.bouton(bouton, 'Confirmer : nettoyer ?', function () {
            /* meme requete que « Oui, nettoyer » de la fenetre posee a l'ouverture */
            me.nettoyerMaintenant();
        });
},
    
 // MODIFIÉ : Assure que l'ID de la suggestion est passé lors du rechargement
    onEdit: function () {
        const me = this;
        // On s'assure de prendre l'ID le plus à jour
        const suggestionId = orderIdRef || me.getNameintern(); 

        if (Ext.getCmp('lg_GROSSISTE_ID').getValue() === null) {
            Ext.MessageBox.alert('Error Message', 'Renseignez le Grossiste ', function () {
                Ext.getCmp('lg_GROSSISTE_ID').focus();
            });
        } else {
            /* retour du 06/12 : meme effet qu'a la vente (VENTE_EFFET_CHARGEMENT) : hors « actuel », pas de boite
               « Veuillez patienter » ni de voile « Chargement » quand tout va bien */
            /* 16/12 : quantite vide (erreur 500), negative (ligne negative) ou decimale : rien n'est envoye, le champ
               dit pourquoi et garde le curseur */
            const champQte = Ext.getCmp('int_QUANTITE');
            const brutAjout = String(champQte.getRawValue() || '').trim();
            if (!/^\d+$/.test(brutAjout) || parseInt(brutAjout, 10) < 1) {
                champQte.markInvalid(brutAjout === '' ? 'Saisissez une quantité'
                    : (/^-/.test(brutAjout) || brutAjout === '0' ? 'La quantité doit être d\'au moins 1' : 'Saisissez une quantité entière'));
                champQte.focus(true);
                return;
            }
            const attente = PrestigeAjoutDiscret.attendre([Ext.getCmp('str_NAME'), Ext.getCmp('int_QUANTITE'), Ext.getCmp('gridpanelSuggestionID')]);
            const data = {
                "qte": parseInt(brutAjout, 10),
                "familleId": Ext.getCmp('lg_FAMILLE_ID_VENTE').getValue(),
                suggestionId
            };
            Ext.Ajax.request({
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                url: '../api/v1/suggestion/item/add',
                params: Ext.JSON.encode(data),
                success: function (response, options) {
                    attente.hide();
                    var JsorResponse = Ext.JSON.decode(response.responseText, true);

                    // Si c'est le premier ajout, on met à jour la variable globale orderIdRef
                    if (!orderIdRef && JsorResponse.suggestionId) {
                        orderIdRef = JsorResponse.suggestionId;
                        me.setNameintern(orderIdRef);
                        me.setTitleFrame(orderIdRef);
                    }
                    
                    var store = Ext.getCmp('gridpanelSuggestionID').getStore();
                    
                    // On s'assure que l'ID est bien dans les paramètres du proxy avant de recharger
                    store.getProxy().setExtraParam('orderId', orderIdRef);

                    // Plan du 08/11 (11.1) : la liste est triee par nom et paginee ; recharger la page 1 laissait le
                    // produit ajoute sur une autre page, et une recherche en cours pouvait le masquer. On efface la
                    // recherche, on ouvre la page qui le contient et on le selectionne.
                    var familleAjoutee = data.familleId;
                    var rang = JsorResponse && typeof JsorResponse.rang === 'number' ? JsorResponse.rang : -1;
                    var recherche = Ext.getCmp('rechercherDetail');
                    if (rang >= 0 && recherche && recherche.getValue()) {
                        recherche.setValue('');
                    }
                    if (rang >= 0) {
                        store.getProxy().setExtraParam('query', '');
                    }
                    var parPage = store.pageSize || 10;
                    var page = rang >= 0 ? Math.floor(rang / parPage) + 1 : 1;
                    // apres le chargement, la saisie de QTE s'ouvre sur la ligne du produit ajoute (et non plus sur la
                    // premiere ligne de la page 1), avec ses infos d'aide a la decision
                    Me_Window.focusContext = {row: rang >= 0 ? rang % parPage : 0};
                    var remettreVoile = PrestigeAjoutDiscret.sansVoile(Ext.getCmp('gridpanelSuggestionID'));
                    store.loadPage(page, {
                        callback: function () {
                            remettreVoile();
                            /* retour du 06/12 : meme effet que la vente et la commande (ligne marquee et surlignee) */
                            PrestigeAjoutDiscret.clignoter(Ext.getCmp('gridpanelSuggestionID'), 'lg_FAMILLE_ID', familleAjoutee);
                        }
                    });

                    // La réinitialisation se fait après, pour une meilleure expérience
                    Ext.getCmp('str_NAME').setValue("");
                    Ext.getCmp('int_QUANTITE').setValue(1);
                    Ext.getCmp('btn_detail').disable();
                    Ext.getCmp('str_NAME').focus();
                },
                failure: function (response) {
                    attente.hide();
                    var r = Ext.JSON.decode(response.responseText, true);
                    if (response.status === 400 && r && r.msg) {
                        champQte.markInvalid(r.msg);
                        champQte.focus(true);
                        return;
                    }
                    Ext.MessageBox.alert('Error Message', response.responseText);
                }
            });
        }
    },
    
    updateAmountFields: function (data) {
        if (data) {
            int_montant_achat = Ext.util.Format.number(data.montantAchat, '0,000.');
            int_montant_vente = Ext.util.Format.number(data.montantVente, '0,000.');
            Ext.getCmp('int_VENTE').setValue(int_montant_vente + '  CFA');
            Ext.getCmp('int_ACHAT').setValue(int_montant_achat + '  CFA');
        }
    },
    
    onchangeGrossiste: function () {
        let lg_GROSSISTE_ID = Ext.getCmp('lg_GROSSISTE_ID').getValue();
        myAppController.ShowWaitingProcess();
        Ext.Ajax.request({
            url: '../api/v1/suggestion/change-grossiste',
            method: 'GET',
            timeout: 2400000,
            params: {suggestionId: orderIdRef, grossisteId: lg_GROSSISTE_ID},
            success: function (response) {
                myAppController.StopWaitingProcess();
                const result = Ext.JSON.decode(response.responseText, true);
                if (result.response) {
                    Ext.MessageBox.confirm('Message', 'Une suggestion existe déjà pour ce grossiste. Voulez-vous les fusionner',
                            function (btn) {
                                if (btn == 'yes') {
                                    Me_Window.doFusion(orderIdRef, lg_GROSSISTE_ID);
                                }
                            });
                }
                /* plan du 15/12, point 3 : grossiste change sans message (la liste le montre) */
                /* le nouveau grossiste peut avoir la disponibilite PharmaML desactivee */
                Me_Window.chargerDispo();
            },
            failure: function (response) {
                Ext.MessageBox.alert('Error Message', response.responseText);
                myAppController.StopWaitingProcess();
            }
        });
    },

    doFusion: function (lg_SUGGESTION_ORDER_ID, lg_GROSSISTE_ID) {
        myAppController.ShowWaitingProcess();
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/suggestion/merge-suggestion',
            timeout: 2400000,
            params: {suggestionId: lg_SUGGESTION_ORDER_ID, grossisteId: lg_GROSSISTE_ID},
            success: function (response) {
                myAppController.StopWaitingProcess();
                Me_Window.onbtncancel();
            },
            failure: function (response) {
                myAppController.StopWaitingProcess();
                Ext.MessageBox.alert('Error Message', response.responseText);
            }
        });
    },
    
    
    /** Retours du 10/10 : fenetre de prevision du produit ; sans acces aux previsions, le detail habituel. */
    onPrevisionClick: function (grid, rowIndex) {
        var me = this, rec = grid.getStore().getAt(rowIndex);
        testextjs.view.commandemanagement.analyse.FenetrePrevision.ouvrir(rec.get('lg_FAMILLE_ID'), {
            cible: grid,
            siRefus: function () {
                me.onDetailClick(grid, rowIndex);
            }
        });
    },

    onDetailClick: function (grid, rowIndex) {
        const rec = grid.getStore().getAt(rowIndex);
        var gridPanel = Ext.getCmp('gridpanelSuggestionID');
        
        if (gridPanel.getPlugin('cellplugin').editing) {
            Me_Window.lastEditContext = gridPanel.getPlugin('cellplugin').context;
        }

        new testextjs.view.configmanagement.famille.action.detailArticle({
            odatasource: rec.data,
            produitId: rec.get('lg_FAMILLE_ID'),
            parentview: this,
            mode: "detail",
            titre: "Detail sur l'article [" + (rec.get('str_FAMILLE_NAME') || rec.get('str_DESCRIPTION') || '') + "]",
            listeners: {
                close: function() {
                    Me_Window.restoreLastFocus();
                }
            }
        });
    },

    // Aide a la decision : affiche les infos du produit (colonne QTE) dans le bandeau de recherche
    showProduitInfos: function (record) {
        var bar = Ext.getCmp('suggInfoBar');
        if (!bar || !record) {
            return;
        }
        var moisFr = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août',
            'septembre', 'octobre', 'novembre', 'décembre'];
        var mois = moisFr[new Date().getMonth()];
        /* retours du 08/10 : libelles abreges (le libelle complet reste en info-bulle) */
        var moisCourt = ['janv', 'févr', 'mars', 'avr', 'mai', 'juin', 'juil', 'août', 'sept', 'oct', 'nov', 'déc'][new Date().getMonth()];
        var abr = function (court, complet) {
            return '<span data-qtip="' + Ext.String.htmlEncode(complet) + '">' + court + '</span>';
        };
        // Moyenne d'achat 3 mois = somme des 3 derniers mois fermes (colonnes) / 3 ; vente hebdo = moyenne / 4
        var v1 = Number(record.get('int_VALUE1')) || 0,
                v2 = Number(record.get('int_VALUE2')) || 0,
                v3 = Number(record.get('int_VALUE3')) || 0;
        var moy3 = Math.round((v1 + v2 + v3) / 3);
        var venteHebdo = Math.round((moy3 / 4) * 100) / 100;
        bar.setText('Chargement des infos . . .');
        Ext.Ajax.request({
            url: '../api/v1/commande/produit/reappro-infos/' + record.get('lg_FAMILLE_ID'),
            method: 'GET',
            success: function (resp) {
                var d = Ext.JSON.decode(resp.responseText, true) || {};
                /* plan du 08/11, point 11.6 : VMJ (celle de la fenetre Prevision) et couverture (rayon + reserve) / VMJ,
                   a la place du nom du produit et du stock reserve */
                var vmj = (d.vmj === null || d.vmj === undefined) ? null : Number(d.vmj);
                var couv = (d.couvertureJours === null || d.couvertureJours === undefined) ? null : Number(d.couvertureJours);
                var texteVmj = vmj === null ? '-' : Ext.util.Format.number(vmj, '0.00').replace('.', ',');
                var texteCouv = couv === null ? '-' : (couv < 0 ? 'aucune vente' : couv + ' j');
                // Moyenne d'achat 3 mois = quantites RECUES (achats) des 3 derniers mois fermes / 3 (backend)
                var moyAchat3 = Math.round((Number(d.moyenneAchat3Mois) || 0) * 100) / 100;
                var html = abr('VMJ', 'Vente moyenne journalière (prévision du mois / 30, comme la fenêtre Prévision)')
                        + ' : <span class="sugg-info-vmj" style="color:blue;font-weight:bold;">' + texteVmj + '</span> &nbsp;|&nbsp; '
                        + abr('Couverture', 'Couverture du stock : (stock rayon + stock réserve) / VMJ, en jours')
                        + ' : <span class="sugg-info-couverture" style="color:blue;font-weight:bold;">' + texteCouv + '</span> &nbsp;|&nbsp; '
                        + abr('Dern.Entrée', 'Date de la dernière mise en stock') + ' : <span style="color:red;font-weight:bold;">' + (d.derniereEntreeDate || '-') + '</span> '
                        + '(qté <span style="color:red;font-weight:bold;">' + (d.derniereEntreeQte || 0) + '</span>) &nbsp;|&nbsp; '
                        + abr('Fréq.achat (' + moisCourt + ')', 'Fréquence d\'achat (' + mois + ')') + ' : <span style="color:orange;font-weight:bold;">' + (d.frequenceAchatMois || 0) + '</span> &nbsp;|&nbsp; '
                        + abr('Qté entrée (' + moisCourt + ')', 'Quantité totale entrée (' + mois + ')') + ' : <span style="color:orange;font-weight:bold;">' + (d.qteEntreeMois || 0) + '</span> &nbsp;|&nbsp; '
                        + abr('VMH (MOY/4)', 'Vente moyenne hebdomadaire (moyenne des 3 mois / 4)') + ' : <span style="color:red;font-weight:bold;">' + venteHebdo + '</span> &nbsp;|&nbsp; '
                        + abr('Moy d\'achat 3mois', 'Moyenne d\'achat sur 3 mois') + ' : <span style="color:red;font-weight:bold;">' + moyAchat3 + '</span>';
                bar.setText(html, false);
            },
            failure: function () {
                bar.setText('Infos produit indisponibles.');
            }
        });
    },

    /** Plan du 17/12, point 2 : contenu de la bulle du stock detail (un detail par ligne, puis le total). */
    texteStockDetail: function (rec) {
        var e = Ext.String.htmlEncode, details = rec.get('detailStock') || [], nb = function (v) {
            return String(Math.round(Number(v) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
        };
        /* plan du 27/12, point 2 : consommation du détail, mois en cours puis trois mois précédents (en unités) */
        var mois = [0, 1, 2, 3], conso = function (d, i) {
            return Number((d.conso || [])[i]) || 0;
        };
        var lignes = Ext.Array.map(details, function (d) {
            return '<tr><td>' + e(d.nom || '') + '</td><td class="v">' + nb(d.stock) + '</td>' + Ext.Array.map(mois, function (i) {
                return '<td class="v c">' + nb(conso(d, i)) + '</td>';
            }).join('') + '</tr>';
        });
        if (details.length > 1) {
            lignes.push('<tr><td>Total</td><td class="v">' + nb(rec.get('int_STOCK_DETAIL')) + '</td>' + Ext.Array.map(mois, function (i) {
                return '<td class="v c">' + nb(Ext.Array.sum(Ext.Array.map(details, function (d) {
                    return conso(d, i);
                }))) + '</td>';
            }).join('') + '</tr>');
        }
        return '<b>Stock détail et consommation (en unités)</b><table class="sugg-bl-table"><tr><td></td><td class="v">Stock</td>'
                + Ext.Array.map(mois, function (i) {
                    return '<td class="v c">' + e(Me_Window.moisCourt(i)) + '</td>';
                }).join('') + '</tr>' + lignes.join('') + '</table>';
    },

    /** Icone « i » de la colonne stock detail, seulement pour un produit qui a un article detail actif. */
    iconeStockDetail: function (rec) {
        if (rec.get('bool_DECONDITIONNE_EXIST') !== 1 || !(rec.get('detailStock') || []).length) {
            return '';
        }
        if (!Ext.get('sugg-bl-info-style')) {
            Ext.util.CSS.createStyleSheet('.sugg-bl-info{display:inline-block;width:15px;height:15px;margin-left:3px;'
                    + 'border-radius:50%;background:#1E5FA8;color:#fff;font:bold 11px/15px Georgia,serif;text-align:center;'
                    + 'cursor:pointer;vertical-align:1px;font-style:italic}.sugg-bl-info:hover{background:#c26500}'
                    + '.sugg-bl-table td{padding:1px 10px 1px 0;white-space:nowrap}.sugg-bl-table td.v{font-weight:bold;text-align:right}',
                    'sugg-bl-info-style');
        }
        return '<span class="sugg-bl-info sugg-stock-detail" role="img" aria-label="Stock détail" data-qtip="'
                + Ext.String.htmlEncode(Me_Window.texteStockDetail(rec)) + '">i</span>';
    },

    onQtyDetail: function (grid, rowIndex) {
        const rec = grid.getStore().getAt(rowIndex);
        var gridPanel = Ext.getCmp('gridpanelSuggestionID');
        
        if (gridPanel.getPlugin('cellplugin').editing) {
            Me_Window.lastEditContext = gridPanel.getPlugin('cellplugin').context;
        }

        /* verrou du double clic (15/10) : une seule fenetre « STOCK DETAIL » */
        const fin = window.PrestigeChargement ? PrestigeChargement.verrou('qte-detail', grid, 'Ouverture du stock détail') : Ext.emptyFn;
        if (!fin) {
            return;
        }
        Ext.Ajax.request({
            method: 'GET',
            headers: {'Content-Type': 'application/json'},
            url: '../api/v1/suggestion/qty-detail/' + rec.get('lg_FAMILLE_ID'),
            callback: fin,
            success: function (response, options) {
                var result = Ext.JSON.decode(response.responseText, true);
                if (result.success) {
                    var stock = result.stock;
                    var form = Ext.create('Ext.window.Window', {
                        autoShow: true, height: 200, width: 300, modal: true, title: 'STOCK DETAIL',
                        closeAction: 'destroy',
                        closable: true, maximizable: false, layout: {type: 'fit'},
                        dockedItems: [{xtype: 'toolbar', dock: 'bottom', ui: 'footer', layout: {pack: 'end', type: 'hbox'}, items: [{xtype: 'button', iconCls: 'cancelicon', handler: function (btn) {btn.up('window').close();}, text: 'FERMER'}]}],
                        items: [{xtype: 'fieldset', bodyPadding: 50, defaults: {anchor: '100%'}, collapsible: false, items: [{xtype: 'displayfield', margin: '40 9 0 0', fieldLabel: 'STOCK DETAIL', value: stock, renderer: function (v) {return Ext.util.Format.number(v, '0,000.');}, fieldStyle: "color:blue;font-weight:800;"}]}],
                        listeners: {
                            close: function() {
                                Me_Window.restoreLastFocus();
                            }
                        }
                    });
                }
            }
        });
    },

    onbtndetail: function () {
        new testextjs.view.configmanagement.famille.action.detailArticleOther({
            odatasource: Ext.getCmp('lg_FAMILLE_ID_VENTE').getValue(),
            parentview: this,
            mode: "detail",
            titre: "Detail sur l'article [" + (Ext.getCmp('str_NAME').getRawValue() || '') + "]"
        });
    },
    
    onbtncancel: function () {
        const xtype = "i_sugg_manager";
        testextjs.app.getController('App').onLoadNewComponentWithDataSource(xtype, "", "", "");
    },
    
    //  Gère le cas de la suppression du dernier article de la suggestion
onRemoveClick: function (grid, rowIndex) {
    grid = grid.xtype === 'gridpanel' ? grid : Ext.getCmp('gridpanelSuggestionID');
    const store = grid.getStore();
    const rec = store.getAt(rowIndex);
    if (!rec) return;

    const pagingToolbar = grid.down('pagingtoolbar');
    const pageData = pagingToolbar.getPageData();
    
    // On vérifie si c'est le dernier produit de la toute dernière page
    const isLastItemOverall = (store.getCount() === 1 && pageData.currentPage === pageData.pageCount);

    if (isLastItemOverall) {
        // Cas spécial : on supprime le tout dernier produit.
        PrestigeConfirmation.ligne('Confirmation', 'Voulez-vous upprimer le dernier article. Voulez-vous continuer ?', function () {
                testextjs.app.getController('App').ShowWaitingProcess();
                Ext.Ajax.request({
                    method: 'DELETE',
                    url: '../api/v1/suggestion/item/' + rec.get('lg_SUGGESTION_ORDER_DETAILS_ID'),
                    success: function (response) {
                        testextjs.app.getController('App').StopWaitingProcess();
                        
                        // On rafraîchit la liste parente pour qu'elle soit à jour...
                        var parentView = Me_Window.getParentview();
                        if (parentView && parentView.getStore) {
                            parentView.getStore().load({
                                callback: function() {
                                    // ...et seulement APRES on ferme cette fenêtre.
                                    Me_Window.onbtncancel();
                                }
                            });
                        } else {
                            // Fallback si on ne trouve pas la vue parente
                            Me_Window.onbtncancel();
                        }
                    },
                    failure: function (response) {
                        testextjs.app.getController('App').StopWaitingProcess();
                        Ext.MessageBox.alert('Produit non retiré', PrestigeErreur.texte(response, 'Le produit n\'a pas pu être retiré'));
                    }
                });
            });
    } else {
        // Cas normal : il reste d'autres produits.
        // On prépare le contexte pour que le focus se mette sur l'item qui va remplacer celui-ci.
        Me_Window.focusContext = { row: rowIndex };
        
        Ext.Ajax.request({
            method: 'DELETE',
            url: '../api/v1/suggestion/item/' + rec.get('lg_SUGGESTION_ORDER_DETAILS_ID'),
            success: function (response) {
                // On recharge juste et Le listener 'load' du store s'occupe de tout.
                store.reload();
            },
            failure: function (response) {
                // En cas d'échec, on annule l'intention de focus.
                Me_Window.focusContext = null;
                /* plan du 15/12, point 3 : le pourquoi, lisible ; la grille reprend l'etat de la base */
                Ext.MessageBox.alert('Produit non retiré', PrestigeErreur.texte(response, 'Le produit n\'a pas pu être retiré'));
                store.reload();
            }
        });
    }
},
    
    onSelectionChange: function (model, records) {
        const rec = records[0];
        if (rec) {
            this.getForm().loadRecord(rec);
        }
    },
    
    /** Plan du 08/11, point 11.4 : la page en cours, recherche gardee ; les couleurs viennent avec les lignes. */
    actualiser: function () {
        const s = Ext.getCmp('gridpanelSuggestionID').getStore(), px = s.getProxy();
        Me_Window.focusContext = {row: 0};
        px.setExtraParam('query', Ext.getCmp('rechercherDetail').getValue());
        px.setExtraParam('orderId', orderIdRef);
        s.loadPage(s.currentPage || 1);
    },

    /**
     * Plan du 08/11, point 11.5 : KEY_NETTOYER_SUGGESTION_OUVERTURE a 1, l\'ouverture nettoie la suggestion (meme
     * regle que le bouton), puis charge la liste ; un court message dit combien de produits sont sortis.
     */
    ouvrirPuisCharger: function (grid) {
        const charger = function () {
            grid.getStore().load({params: {orderId: orderIdRef, query: null}});
        };
        if (!orderIdRef) {
            charger();
            return;
        }
        Ext.Ajax.request({
            url: '../api/v1/suggestion/ouverture?suggestionId=' + encodeURIComponent(orderIdRef), method: 'POST',
            callback: function (o, succes, rep) {
                const r = succes ? Ext.decode(rep.responseText, true) : null;
                if (r && !r.actif && r.aNettoyer > 0) {
                    /* retour du 25/11 : le bandeau du 21/11 (point 4.1), pose dans la grille, bloquait son defilement et
                       sa pagination ; la question est posee dans une fenetre, une fois la suggestion affichee (demande
                       expresse, exception a « pas de fenetre surgissante ») */
                    /* plan du 03/12 (points 8 et 17) : la question n'est posee qu'une fois, a l'ouverture. Passee en
                       « callback » du chargement, elle etait gardee dans les options du magasin et rejouee par
                       store.reload() (retrait d'un produit par une quantite 0) : un ecouteur a usage unique la pose. */
                    grid.getStore().on('load', function () {
                        if (!grid.isDestroyed) {
                            Me_Window.demanderNettoyage(r.aNettoyer);
                        }
                    }, null, {single: true});
                    grid.getStore().load({params: {orderId: orderIdRef, query: null}});
                } else {
                    charger();
                }
                if (r && r.actif && r.retires > 0 && window.PrestigeToast) {
                    PrestigeToast.afficher(r.retires + (r.retires > 1 ? ' produits retirés' : ' produit retiré')
                            + ' à l\'ouverture (voir « Produits retirés »).', {niveau: 'info', titre: 'Suggestion nettoyée'});
                }
            }
        });
    },

    /**
     * Retour du 25/11 (remplace le bandeau du plan du 21/11, point 4.1) : fenetre « Nettoyer la suggestion ? », affichee
     * apres l'ouverture de la suggestion. « Oui, nettoyer » fait exactement ce que fait le bouton « Nettoyer la
     * suggestion » (meme route, lignes journalisees dans « Produits retires ») ; « Non, garder » ferme sans rien toucher.
     */
    demanderNettoyage: function (n) {
        Ext.ComponentQuery.query('window[itemId=fenetreNettoyageSugg]').forEach(function (w) {
            w.close();
        });
        const fenetre = Ext.create('Ext.window.Window', {
            itemId: 'fenetreNettoyageSugg', cls: 'sugg-fenetre-nettoyage', title: 'Nettoyer la suggestion ?',
            modal: true, closable: true, resizable: false, width: 460, bodyPadding: 14,
            items: [{xtype: 'component', itemId: 'texteNettoyageSugg', cls: 'sugg-nettoyage-texte',
                    html: '⚠ ' + n + (n > 1 ? ' produits sont repassés' : ' produit est repassé')
                            + ' au-dessus du seuil (rayon + réserve) depuis la création de la suggestion. Nettoyer la suggestion ?'}],
            dockedItems: [{xtype: 'toolbar', dock: 'bottom', ui: 'footer', layout: {pack: 'end', type: 'hbox'}, items: [
                        {xtype: 'button', itemId: 'btnNettoyerOui', text: 'Oui, nettoyer', cls: 'ordo-btn ordo-btn-primaire',
                            tooltip: 'Retirer ' + (n > 1 ? 'ces ' + n + ' produits' : 'ce produit')
                                    + ' de la suggestion. Ils restent visibles dans « Produits retirés ».',
                            handler: function (b) {
                                b.disable();
                                Me_Window.nettoyerMaintenant(function () {
                                    fenetre.close();
                                }, function () {
                                    b.enable();
                                });
                            }},
                        {xtype: 'button', itemId: 'btnNettoyerNon', text: 'Non, garder', cls: 'ordo-btn',
                            tooltip: 'Garder la suggestion telle quelle. « Nettoyer la suggestion » reste disponible en bas.',
                            handler: function () {
                                fenetre.close();
                                /* plan du 03/12 (points 8 et 17) : « Non » met le curseur dans la quantite du premier produit */
                                Me_Window.saisirPremiereQuantite();
                            }}
                    ]}]
        });
        fenetre.show();
    },

    /** Plan du 03/12 (points 8 et 17) : saisie de la quantite de la premiere ligne affichee (edition en cours reprise). */
    saisirPremiereQuantite: function () {
        const grid = Ext.getCmp('gridpanelSuggestionID');
        if (!grid || grid.isDestroyed || grid.getStore().getCount() === 0) {
            return;
        }
        const plugin = grid.getPlugin('cellplugin');
        if (plugin.activeEditor) {
            plugin.cancelEdit();
        }
        Me_Window.focusCell(grid, 0);
    },

    /** La requete de « Nettoyer la suggestion », puis la liste et les montants. */
    nettoyerMaintenant: function (succes, echec) {
        const me = this;
        testextjs.app.getController('App').ShowWaitingProcess();
        Ext.Ajax.request({
            url: '../api/v1/suggestion/clean?suggestionId=' + orderIdRef,
            method: 'POST',
            success: function (response) {
                testextjs.app.getController('App').StopWaitingProcess();
                const rep = Ext.JSON.decode(response.responseText, true);
                if (rep && rep.success) {
                    if (window.PrestigeToast) {
                        PrestigeToast.afficher('Suggestion nettoyée (produits retirés : voir « Produits retirés »).', {niveau: 'ok'});
                    }
                    Ext.getCmp('gridpanelSuggestionID').getStore().load({
                        params: {orderId: orderIdRef, query: Ext.getCmp('rechercherDetail').getValue()}
                    });
                    me.getSuggestionAmount(orderIdRef);
                    if (succes) {
                        succes();
                    }
                } else {
                    if (echec) {
                        echec();
                    }
                    Ext.MessageBox.alert('Erreur', (rep ? rep.message : 'Réponse invalide du serveur.'));
                }
            },
            failure: function (response) {
                testextjs.app.getController('App').StopWaitingProcess();
                me.getSuggestionAmount(orderIdRef);
                if (echec) {
                    echec();
                }
                Ext.MessageBox.alert('Erreur Serveur', 'Impossible de contacter le serveur. ' + response.statusText);
            }
        });
    },

    onRechClick: function () {
        const val = Ext.getCmp('rechercherDetail');
        Me_Window.focusContext = { row: 0 };
        Ext.getCmp('gridpanelSuggestionID').getStore().load({
            params: {
                orderId: orderIdRef,
                query: val.getValue()
            }
        });
    },

    getSuggestionAmount: function (id, callback) {
        if (!id) {
            if (callback) callback();
            return;
        }
        Ext.Ajax.request({
            method: 'GET',
            headers: {'Content-Type': 'application/json'},
            url: '../api/v1/suggestion/amount/' + id,
            success: function (response) {
                const data = Ext.JSON.decode(response.responseText, true);
                if (data && data.montantAchat !== undefined) {
                    Me_Window.updateAmountFields(data);
                }
                if (callback) callback();
            },
            failure: function() {
                console.error("Impossible de récupérer les montants de la suggestion : " + id);
                if (callback) callback();
            }
        });
    },
    
    /**
     * Demande du 09/11 : colonnes de l'extranet du grossiste, visibles seulement si le grossiste de la suggestion est
     * lié à un extranet ; le stock, seulement si le paramètre « afficher stock grossiste » vaut 1 (le serveur ne
     * l'envoie pas sinon).
     */
    majColonnesExtranet: function (grid, store) {
        if (!grid) {
            return;
        }
        var reader = store.getProxy().getReader(), brut = reader.jsonData || reader.rawData || {},
                ext = brut.extranet || null, me = this;
        me.extranetSuggestion = ext;
        var col = function (id) {
            return grid.down('#' + id);
        };
        /* 19/12 : une erreur (colonne absente) ne doit pas laisser les mises en page suspendues : les ecrans ouverts
           ensuite (la vente) n'etaient plus dessines */
        Ext.suspendLayouts();
        try {
            col('colUgGrossiste').setVisible(!!ext);
            col('colEnCdeGrossiste').setVisible(!!ext);
            col('colStockGrossiste').setVisible(!!(ext && ext.stockAffiche));
            if (ext) {
                col('colUgGrossiste').setText('UG ' + ext.libelle);
                col('colStockGrossiste').setText('STOCK ' + ext.libelle.toUpperCase());
            }
        } finally {
            Ext.resumeLayouts(true);
        }
    },

    /** Cellule d'une liste de valeurs : la première, « +N » s'il y en a d'autres, toutes au survol. */
    celluleExtranet: function (meta, liste, couleur) {
        var l = liste || [];
        if (!l.length) {
            return '';
        }
        meta.tdAttr = 'data-qtip="' + Ext.String.htmlEncode(Ext.Array.map(l, function (x) {
            return Ext.String.htmlEncode(x);
        }).join('<br>')) + '"';
        return '<span style="color:' + couleur + '">' + Ext.String.htmlEncode(l[0]) + '</span>'
                + (l.length > 1 ? ' <span class="ug-plus" style="color:#7f8c8d;font-size:10px">+' + (l.length - 1) + '</span>' : '');
    },

    manageColor: function (r) {
        const produitStates = r?.data?.produitState;
        if (!produitStates) return '';
        const enSuggestion = produitStates.enSuggestion;
        const enCommande = produitStates.enCommande;
        const entree = produitStates.entree;
        if (enSuggestion !== undefined && enSuggestion > 1) {
            return 'background-color:#73C774;';
        }
        if (enCommande !== undefined && enCommande > 0) {
            return 'background-color:#5fa2dd;';
        }
        if (entree !== undefined && entree > 0) {
            return 'background-color:#ffc107;';
        }
        return '';
    },
    
    /** Plan du 21/11, point 4.5 : classe ABC de la fiche apres le nom, ex. « DOLIPRANE 500 (A) » ; rien sans classe. */
    libelleRenderer: function (v, m, r, ligne, col, store, vue) {
        var c = r.get('str_CLASSE_ABC');
        /* retours du 22/11 (lot 10, point 2) : l'info-bulle du nom (trop long pour la colonne) porte aussi la classe */
        if (m && v && c) {
            m.tdAttr = 'data-qtip="' + Ext.String.htmlEncode(Ext.String.htmlEncode('LIBELLE : ' + v + ' (classe ' + c + ')')) + '"';
        }
        var t = Me_Window.columnRenderer(v, m, r, ligne, col, store, vue);
        t = c ? t + ' <span class="classe-abc" data-classe-abc="' + Ext.String.htmlEncode(c)
                + '" style="color:#2E75B6;font-weight:600">(' + Ext.String.htmlEncode(c) + ')</span>'
                /* plan du 08/12, point 6 : evolution de la classe (signe seul, detail en info-bulle) */
                + (window.PrestigeAbc ? ' ' + window.PrestigeAbc.marque(store, r.get('lg_FAMILLE_ID'), true) : '') : t;
        var badge = Me_Window.badgeSansStock(r) + Me_Window.badgeReserve(r);
        /* nom long : il se coupe (« … »), le badge reste entier et visible au bout de la cellule */
        return badge ? '<div style="display:flex;align-items:center;min-width:0"><span style="overflow:hidden;text-overflow:ellipsis;'
                + 'white-space:nowrap;min-width:0">' + t + '</span>' + badge + '</div>' : t;
    },

    /** Journaux d'appaul du 22/12 : ces lignes etaient cachees alors qu'elles restaient dans la suggestion. */
    badgeSansStock: function (r) {
        if (!r.get('sansStockActif')) {
            return '';
        }
        /* un produit actif peut manquer de ligne de stock : il n'est pas dit « desactive » */
        var off = r.get('produitDesactive');
        return '<span class="badge-sans-stock" data-qtip="' + (off ? 'Produit désactivé : à retirer de la suggestion, ou à réactiver'
                : 'Produit actif, mais sans fiche de stock active : stock affiché à 0') + '"'
                + ' style="flex:none;margin-left:6px;padding:0 6px;border-radius:8px;background:#fde8e8;color:#b42318;font-size:11px;font-weight:600">' + (off ? 'Désactivé' : 'Sans stock') + '</span>';
    },

    /** Demande du 09/12, point 2 : badge « Réserve » apres le nom (et la classe) d'un produit qui a du stock en
     *  reserve (meme valeur que la colonne RES) ; rien sans reserve. */
    badgeReserve: function (r) {
        var n = Number(r.get('int_STOCK_RESERVE')) || 0;
        if (n <= 0) {
            return '';
        }
        return ' <span class="badge-reserve" data-reserve="' + n + '" data-qtip="' + Ext.String.htmlEncode('En réserve : ' + amountformat(n))
                + '" style="flex:none;margin-left:4px;display:inline-block;background:#2E7D32;color:#fff;border-radius:8px;padding:0 6px;font-size:11px;'
                + 'line-height:15px;font-weight:600;vertical-align:middle">Réserve</span>';
    },

    columnRenderer: function (v, m, r, ligne, col, store, vue) {
        const st = Me_Window.manageColor(r);
        m.style = st;
        Me_Window.infobulle(m, v, col, vue);
        return v;
    },

    /** Retours du 10/10 : infobulle « COLONNE : valeur » sur les donnees (la valeur reste lisible sans elargir). */
    infobulle: function (m, v, col, vue) {
        if (v === null || v === undefined || v === '' || !m || m.tdAttr) {
            return;
        }
        var c = vue && vue.getGridColumns ? vue.getGridColumns()[col] : null, enc = Ext.String.htmlEncode,
                titre = c && c.text ? String(c.text).replace(/<[^>]*>/g, '') : '';
        m.tdAttr = 'data-qtip="' + enc(enc((titre ? titre + ' : ' : '') + v)) + '"';
    },
    
    numberColumnRenderer: function (v, m, r, ligne, col, store, vue) {
        const st = Me_Window.manageColor(r);
        m.style = st;
        Me_Window.infobulle(m, amountformat(v), col, vue);
        return amountformat(v);
    }
});