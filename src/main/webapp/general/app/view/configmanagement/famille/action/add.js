var winModifArticleOuverte = null;
/* global Ext */

// Affiche uniquement la lettre de la classe ABC (ex: "ABC_CLASSE_C" -> "C").
function abcClasseLetter(id) {
    if (!id) { return 'Non classe'; }
    var parts = String(id).split('_');
    return parts[parts.length - 1] || 'Non classe';
}

var url_services_data_zonegeo_famille = '../webservices/configmanagement/zonegeographique/ws_data.jsp';
var url_services_data_codeacte_famille = '../webservices/configmanagement/codeacte/ws_data.jsp';
var url_services_data_grossiste_famille = '../webservices/configmanagement/grossiste/ws_data.jsp';
var url_services_data_famaillearticle_famille = '../webservices/configmanagement/famillearticle/ws_data.jsp';
var url_services_data_codegestion_famille = '../webservices/configmanagement/codegestion/ws_data.jsp';
var url_services_data_famille = '../webservices/sm_user/famille/ws_data.jsp';
var url_services_transaction_famille = '../webservices/sm_user/famille/ws_transaction.jsp?mode=';
var url_services_data_typeetiquette = '../webservices/configmanagement/typeetiquette/ws_data.jsp';
var url_services_data_fabriquant = '../webservices/configmanagement/fabriquant/ws_data.jsp';
var url_services_data_remise = '../webservices/configmanagement/remise/ws_data.jsp';
var url_services_data_codetva = '../api/v1/common/tvas'; // service REST rapide (meme format que ws_data_codetva.jsp)
var url_services_data_dci = '../webservices/configmanagement/famillearticle/ws_data_initial.jsp';
var url_services_data_dci_famille = '../webservices/configmanagement/dci/ws_data_dci_famille.jsp';
var url_services_transaction_dci_famille = '../webservices/configmanagement/dci/ws_transaction_dci_famille.jsp?mode=';

var Oview, Omode, Me, ref, type, bool_DECONDITIONNE;
/* plan du 09/11, point 1 : largeur unique des libelles de la fiche article */
var FA_LIBELLE = 130;
var gammeStore, laboratoireStore;

/* Valeurs par defaut de la fiche article a la creation (point 18). Ce sont des LIBELLES, pas
   des identifiants : ceux-ci changent d'une officine a l'autre, le libelle est ce qui est stable.
   La comparaison ignore la casse et les espaces de bordure, « Default » et « DEFAULT » designant
   le meme emplacement. */
var EMPLACEMENT_PAR_DEFAUT = 'DEFAULT';
var FAMILLE_PAR_DEFAUT = 'SPECIALITES PUBLIQUES';

/**
 * Preselectionne dans une liste deroulante l'entree du referentiel portant ce libelle.
 *
 * Ne fait rien si la liste porte deja une valeur (l'utilisateur a choisi avant que la reponse
 * n'arrive), ni si le referentiel ne contient pas ce libelle : le champ reste alors vide, a
 * remplir a la main, exactement comme avant.
 *
 * @param combo        la liste deroulante a servir
 * @param libelle      le libelle recherche dans le referentiel
 * @param champLibelle le nom du champ qui porte le libelle dans le modele
 */
function preselectionnerParLibelle(combo, libelle, champLibelle) {
    if (!combo || !libelle || !combo.getStore()) {
        return;
    }
    var voulu = String(libelle).trim().toUpperCase();
    combo.getStore().load({
        params: { query: libelle, start: 0, limit: 20 },
        callback: function (enregistrements) {
            if (combo.isDestroyed || !Ext.isEmpty(combo.getValue())) {
                return;
            }
            var trouve = null;
            Ext.each(enregistrements || [], function (enregistrement) {
                if (String(enregistrement.get(champLibelle) || '').trim().toUpperCase() === voulu) {
                    trouve = enregistrement;
                    return false;
                }
            });
            if (trouve) {
                combo.setValue(trouve.get(combo.valueField));
            }
        }
    });
}

Ext.define('testextjs.view.configmanagement.famille.action.add', {
    extend: 'Ext.window.Window',
    xtype: 'addfamille',
    id: 'addfamilleID',
    modal: true,
    maximizable: true,
    requires: [
        'testextjs.view.configmanagement.famille.ImagesProduitPanel',
        'Ext.form.*',
        'Ext.window.Window',
        'testextjs.store.Statut',
        'testextjs.model.GroupeFamille',
        'testextjs.model.Grossiste',
        'testextjs.model.CodeGestion',
        'testextjs.model.CodeActe',
        'testextjs.view.commandemanagement.order.*'
    ],
    config: {
        odatasource: '',
        parentview: '',
        mode: '',
        titre: '',
        type: ''
    },

    basePaf: null,
    basePrice: null,
    isDetailContext: false, // active le recalcul seulement quand 'required'

    // Helper de lookup dans le form
    _g: null,

    // mode ∈ {'required','optional','off'}
    setQtyDetailState: function (mode) {
        var g = this._g || function(){ return null; };
        var f = g('int_NUMBERDETAIL');
        if (!f) return;
        if (mode === 'required') {
            f.show();  f.enable();  f.allowBlank = false;
            this.isDetailContext = true;   // recalcul actif
        } else if (mode === 'optional') {
            f.show();  f.enable();  f.allowBlank = true;
            this.isDetailContext = false;  // pas de recalcul
        } else { // 'off'
            f.hide();  f.disable(); f.allowBlank = true; f.reset();
            this.isDetailContext = false;  // pas de recalcul
        }
    },

    initComponent: function () {
        Oview = this.getParentview();
        ref = (this.getOdatasource() || {}).lg_FAMILLE_ID;
        Omode = this.getMode();
        type = this.getType();
        Me = this;

        var itemsPerPage = 20;
        bool_DECONDITIONNE = '0';

        var store_fabriquant = new Ext.data.Store({
            model: 'testextjs.model.Fabriquant',
            pageSize: itemsPerPage,
            autoLoad: false,
            proxy: { type: 'ajax', url: '../api/v1/referentiel-article/fabriquants', /* sortie des JSP (plan d'octobre 6) */ reader: { type: 'json', root: 'results', totalProperty: 'total' } }
        });

        laboratoireStore = Ext.create('Ext.data.Store', {
            idProperty: 'id',
            fields: [{name:'id',type:'string'},{name:'libelle',type:'string'}],
            autoLoad: false,
            pageSize: 9999,
            proxy: { type: 'ajax', url: '../api/v1/common/laboratoireproduits', reader: { type: 'json', root: 'data', totalProperty: 'total' } }
        });

        gammeStore = Ext.create('Ext.data.Store', {
            idProperty: 'id',
            fields: [{name:'id',type:'string'},{name:'libelle',type:'string'}],
            autoLoad: false,
            pageSize: 9999,
            proxy: { type: 'ajax', url: '../api/v1/common/gammeproduits', reader: { type: 'json', root: 'data', totalProperty: 'total' } }
        });

        var store_dci_famille = new Ext.data.Store({
            model: 'testextjs.model.Dci_famille',
            pageSize: itemsPerPage,
            autoLoad: true,
            proxy: { type: 'ajax', url: '../api/v1/referentiel-article/dci-famille?lg_FAMILLE_ID=' + ref, reader: { type: 'json', root: 'results', totalProperty: 'total' } }
        });

        var store_dci = new Ext.data.Store({
            model: 'testextjs.model.Dci',
            pageSize: itemsPerPage,
            autoLoad: false,
            proxy: { type: 'ajax', url: '../api/v1/referentiel-article/dcis-initial', reader: { type: 'json', root: 'results', totalProperty: 'total' } }
        });

        var store_etiquette = new Ext.data.Store({
            model: 'testextjs.model.Typeetiquette',
            pageSize: itemsPerPage,
            storeId: 'store_etiquette',
            autoLoad: true,
            proxy: { type: 'ajax', url: '../api/v1/referentiel-article/typeetiquettes', reader: { type: 'json', root: 'results', totalProperty: 'total' } }
        });

        var store_remise = new Ext.data.Store({
            model: 'testextjs.model.Remise',
            pageSize: itemsPerPage,
            autoLoad: false,
            proxy: { type: 'ajax', url: url_services_data_remise + '?AllRemise=true', reader: { type: 'json', root: 'results', totalProperty: 'total' } }
        });

        var store_codetva = new Ext.data.Store({
            model: 'testextjs.model.CodeTva',
            pageSize: itemsPerPage,
            autoLoad: true,
            proxy: { type: 'ajax', url: url_services_data_codetva, reader: { type: 'json', root: 'results', totalProperty: 'total' } }
        });

        // display local (itemId uniquement)
        var int_RESERVE = new Ext.form.field.Display({
            xtype: 'displayfield',
            hidden: true,
            fieldLabel: 'Quantité en réserve',
            name: 'int_STOCK_RESERVE',
            itemId: 'int_RESERVE',
            fieldStyle: 'color:blue;',
            flex: 1
        });

        var store_famillearticle_famille = new Ext.data.Store({
            model: 'testextjs.model.FamilleArticle',
            pageSize: itemsPerPage,
            autoLoad: false,
            proxy: { type: 'ajax', url: '../api/v1/common/famille-articles', reader: { type: 'json', root: 'results', totalProperty: 'total' } }
        });

        var store_grossiste_famille = new Ext.data.Store({
            model: 'testextjs.model.Grossiste',
            pageSize: itemsPerPage,
            autoLoad: false,
            proxy: { type: 'ajax', url: '../api/v1/grossiste/all', reader: { type: 'json', root: 'results', totalProperty: 'total' } }
        });

        var store_zonegeo_famille = new Ext.data.Store({
            model: 'testextjs.model.ZoneGeographique',
            pageSize: itemsPerPage,
            autoLoad: false,
            proxy: { type: 'ajax', url: '../api/v1/referentiel-article/zones-geographiques', reader: { type: 'json', root: 'results', totalProperty: 'total' } }
        });

        var store_codegestion_famille = new Ext.data.Store({
            model: 'testextjs.model.CodeGestion',
            pageSize: itemsPerPage,
            autoLoad: false,
            proxy: { type: 'ajax', url: '../api/v1/referentiel-article/codes-gestion', /* sortie des JSP (plan d'octobre 6) */ reader: { type: 'json', root: 'results', totalProperty: 'total' } }
        });

        var store_codeacte_famille = new Ext.data.Store({
            model: 'testextjs.model.CodeActe',
            pageSize: itemsPerPage,
            autoLoad: true,
            proxy: { type: 'ajax', url: '../api/v1/referentiel-article/codeactes', reader: { type: 'json', root: 'results', totalProperty: 'total' } }
        });

        // FORM
        var form = new Ext.form.Panel({
            bodyPadding: 15,
            autoScroll: true,
            fieldDefaults: {
                labelAlign: 'right',
                labelWidth: 150,
                selectOnFocus: true,
                layout: { type: 'vbox', align: 'stretch', padding: 10 },
                defaults: { flex: 1 },
                msgTarget: 'side'
            },
            items: [
                {
                    /*
                     * Presentation « A » (retour de recette) : trois colonnes par theme - identite, prix et
                     * stock, gestion - tout visible sans defilement. Les champs et leurs identifiants sont
                     * ceux de l'ancien formulaire, seule leur place change. Les champs caches (prix de
                     * reference, code acte, date de peremption, code taux remb., code etiquette) restent dans
                     * le formulaire pour que leurs valeurs continuent d'etre envoyees.
                     */
                    xtype: 'container',
                    layout: { type: 'hbox', align: 'stretch' },
                    defaults: {
                        /* plan du 09/11, point 1 : une seule largeur de libelle (FA_LIBELLE) ; les champs restent dans
                           leur bloc (anchor -20 : le corps du bloc a 10 px de marge de chaque cote) et ne s'etirent
                           pas au-dela de 380 px ; 8 px sous chaque liste deroulante */
                        xtype: 'fieldset', flex: 1, layout: 'anchor', margin: '0 6 0 0', padding: '4 8 6 8',
                        defaultType: 'textfield',
                        defaults: { anchor: '-20', maxWidth: 380, labelAlign: 'right', labelWidth: FA_LIBELLE, msgTarget: 'side' }
                    },
                    items: [
                        {
                            title: '<span style="color:#1f5fa8;font-weight:bold;letter-spacing:.5px;">IDENTITÉ</span>',
                            style: { background: '#eaf1fb', borderColor: '#c9d8ee' },
                            items: [ {
                            // Bouton « + » : generateur de CIP interne, en creation seulement
                            xtype: 'container', layout: 'hbox', margin: '0 0 5 0',
                            items: [ { flex: 1, fieldLabel: 'Cip', xtype: 'textfield', labelAlign: 'right', labelWidth: FA_LIBELLE, maskRe: /[0-9.]/, autoCreate: { tag: 'input', maxlength: '7' }, emptyText: 'CIP', name: 'int_CIP', itemId: 'int_CIP', allowBlank: false }, { xtype: 'button', itemId: 'btnGenererCip', text: '+', width: 28, margin: '0 0 0 4',
                                  tooltip: 'Générer un code CIP interne inexistant dans le système',
                                  handler: function (btn) { window.PrestigeCodeCip.generer(btn, btn.up('container').down('#int_CIP'), btn.up('form').down('#str_DESCRIPTION')); } } ]
                        },
                        { fieldLabel: 'Designation', emptyText: 'DESIGNATION', name: 'str_DESCRIPTION', itemId: 'str_DESCRIPTION', allowBlank: false },
                        { xtype: 'combobox', margin: '0 0 8 0', fieldLabel: 'Famille', name: 'lg_FAMILLEARTICLE_ID', itemId: 'lg_FAMILLEARTICLE_ID', store: store_famillearticle_famille, valueField: 'lg_FAMILLEARTICLE_ID', displayField: 'str_LIBELLE', pageSize: 20, minChars: 2, queryMode: 'remote', allowBlank: false, emptyText: 'Choisir une famille...' },
                        { xtype: 'combobox', margin: '0 0 8 0', fieldLabel: 'Emplacement', name: 'lg_ZONE_GEO_ID', itemId: 'lg_ZONE_GEO_ID', store: store_zonegeo_famille, valueField: 'lg_ZONE_GEO_ID', displayField: 'str_LIBELLEE', pageSize: 20, minChars: 2, allowBlank: false, forceSelection: true, queryMode: 'remote', emptyText: 'Choisir un emplacement...' },
                        { xtype: 'combobox', margin: '0 0 8 0', fieldLabel: 'Fabriquant', name: 'lg_FABRIQUANT_ID', itemId: 'lg_FABRIQUANT_ID', store: store_fabriquant, valueField: 'lg_FABRIQUANT_ID', displayField: 'str_NAME', pageSize: 20, typeAhead: true, hidden: true, queryMode: 'remote', emptyText: 'Choisir un frabriquant...' },
                        { xtype: 'combobox', margin: '0 0 8 0', fieldLabel: 'Grossiste', name: 'lg_GROSSISTE_ID', itemId: 'lg_GROSSISTE_ID', store: store_grossiste_famille, valueField: 'lg_GROSSISTE_ID', pageSize: 20, displayField: 'str_LIBELLE', minChars: 2, allowBlank: false, queryMode: 'remote', emptyText: 'Choisir un grossiste...' },
                        { fieldLabel: 'Code EAN 13', xtype: 'textfield', maskRe: /[0-9.]/, emptyText: 'Code EAN 13', name: 'int_EAN13', itemId: 'int_EAN13' },
                        { fieldLabel: 'Code EAN fabricant', xtype: 'textfield', maxLength: 40, enforceMaxLength: true, emptyText: 'Code EAN fabricant', name: 'code_EAN_FABRIQUANT', itemId: 'code_EAN_FABRIQUANT' },
                        // plan du 06/11, point 15 : reference Ubipharm, facultative, en majuscules
                        { fieldLabel: 'PSCODE', xtype: 'textfield', maxLength: 20, enforceMaxLength: true, maskRe: /[A-Za-z0-9-]/, fieldStyle: 'text-transform:uppercase;', emptyText: 'ex. FORT256', name: 'str_PSCODE', itemId: 'str_PSCODE' },
                        { xtype: 'combobox', margin: '0 0 8 0', fieldLabel: 'Code TVA', name: 'lg_CODE_TVA_ID', itemId: 'lg_CODE_TVA_ID', store: store_codetva, valueField: 'lg_CODE_TVA_ID', displayField: 'str_NAME', typeAhead: true, allowBlank: false, queryMode: 'remote', emptyText: 'Choisir un code TVA...' },
                        { xtype: 'displayfield', fieldLabel: 'Stock', hidden: true, name: 'int_NUMBER_AVAILABLE', itemId: 'int_NUMBER_AVAILABLE', fieldStyle: 'color:blue;font-weight:bold;', value: 0 } ]
                        },
                        {
                            title: '<span style="color:#1c7c1c;font-weight:bold;letter-spacing:.5px;">PRIX &amp; STOCK</span>',
                            style: { background: '#eaf6ec', borderColor: '#c6e2ca' },
                            items: [ { fieldLabel: 'Prix.Achat.Tarif', xtype: 'textfield', maskRe: /[0-9.]/, emptyText: 'PRIX ACHAT TARIF', name: 'int_PAT', itemId: 'int_PAT', selectOnFocus: true, hidden: true },
                        { fieldLabel: 'Prix Achat', xtype: 'textfield', maskRe: /[0-9.]/, selectOnFocus: true, emptyText: 'PRIX ACHAT', name: 'int_PAF', itemId: 'int_PAF', fieldStyle: 'color:blue;font-weight:bold;font-size:1.3em', allowBlank: false },
                        {
                                    fieldLabel: 'Prix.Vente', xtype: 'textfield', maskRe: /[0-9.]/, emptyText: 'PRIX VENTE', name: 'int_PRICE', itemId: 'int_PRICE',
                                    fieldStyle: 'color:blue;font-weight:bold;font-size:1.3em', selectOnFocus: true, allowBlank: false, enableKeyEvents: true,
                                    listeners: {
                                        keyup: function () {
                                            if (Omode === 'create' || Omode === 'update') {
                                                var value = this.getValue();
                                                var tips = form.down('#int_PRICE_TIPS');
                                                if (tips) tips.setValue(value && value.length > 0 ? value : '');
                                            }
                                        }
                                    }
                                },
                        {
                                    fieldLabel: 'Contenance CH',
                                    hidden: true,
                                    xtype: 'numberfield',
                                    minValue: 1,
                                    emptyText: 'Quantite.Detail/Article',
                                    name: 'int_NUMBERDETAIL',
                                    itemId: 'int_NUMBERDETAIL',
                                    fieldStyle: 'background-color: orange; background-image: none;color:blue;font-weight:bold;font-size:1.3em',
                                    listeners: {
                                        change: { fn: this.onQtyDetailChange, scope: this },
                                        specialkey: function (field, e) {
                                            if (e.getKey() === e.ENTER) {
                                                var price = form.down('#int_PRICE');
                                                if (field.getValue() > 1 && price) {
                                                    price.focus(true, 10);
                                                    // Le recalcul lie au changement de quantite peut reecrire le
                                                    // prix apres le focus, ce qui replace le curseur en fin de
                                                    // champ : on reselectionne le contenu une fois le recalcul
                                                    // passe, pour pouvoir l'ecraser d'un coup (demande 6.2).
                                                    Ext.defer(function () {
                                                        if (price.hasFocus) {
                                                            price.selectText();
                                                        }
                                                    }, 250);
                                                } else if (field.getValue() <= 1) {
                                                    Ext.MessageBox.show({
                                                        title: 'Valeur incorrecte',
                                                        msg: 'La quantité de détail doit être supérieure à 1.',
                                                        buttons: Ext.MessageBox.OK,
                                                        icon: Ext.MessageBox.WARNING,
                                                        fn: function () { field.focus(true, 10); }
                                                    });
                                                }
                                            }
                                        }
                                    }
                                },
                        { xtype: 'numberfield', fieldLabel: 'Prix CMU', maskRe: /[0-9.]/, emptyText: 'PRIX CMU', name: 'cmu_price', itemId: 'cmu_price',},
                        { fieldLabel: 'Taux.Marque', xtype: 'textfield', maskRe: /[0-9.]/, value: 0, emptyText: 'TAUX MARQUE', name: 'int_TAUX_MARQUE', itemId: 'int_TAUX_MARQUE' },
                        { xtype: 'combobox', margin: '0 0 8 0', fieldLabel: 'Code.Remise', name: 'str_CODE_REMISE', itemId: 'str_CODE_REMISE', store: ['0', '1', '2', '3', '4'], valueField: 'str_CODE_REMISE', displayField: 'str_CODE_REMISE', value: 0, typeAhead: true, queryMode: 'local', emptyText: 'Choisir une Remise...' },
                        { fieldLabel: 'Code.Tableau', emptyText: 'Code Tableau', name: 'int_T', itemId: 'int_T' },
                        {
                            // Plan du 14/11, point 7 : ordonnancier et produit sensible, modifiables ici sous le droit
                            // du menu Ordonnancier (cases grisees sans ce droit). Hors du formulaire envoye : chaque case
                            // changee part apres l'enregistrement vers v1/fichearticle/ordonnancier/{id}.
                            // Plan du 19/11, point 6 a : une seule zone « Ordonnancier », les deux cases l'une sous
                            // l'autre. Sur une ligne, dans le bloc borne a 380 px, « Produit sensible » sortait du bloc.
                            xtype: 'fieldcontainer', fieldLabel: 'Ordonnancier', itemId: 'ordo_container',
                            layout: { type: 'vbox', align: 'stretch' },
                            items: [
                                { xtype: 'checkbox', itemId: 'cb_ordonnancier', boxLabel: "Inscrit à l'ordonnancier", submitValue: false, disabled: true, valeurOrigine: false, margin: 0 },
                                { xtype: 'checkbox', itemId: 'cb_sensible', boxLabel: 'Produit sensible', submitValue: false, disabled: true, valeurOrigine: false, margin: 0 }
                            ]
                        },
                        {
                            // Reserve : la case, puis seuil reserve, seuil mini rayon et quantite reservee (affiches si cochee)
                            xtype: 'fieldset', itemId: 'info_reserve', layout: 'anchor', defaults: { anchor: '-14', maxWidth: 366, labelAlign: 'right', labelWidth: FA_LIBELLE - 6 },
                            padding: '4 6 2 6', margin: '2 0 0 0', style: { borderColor: '#d5dce6' },
                            items: [
                                { allowBlank: false,
                                    xtype: 'checkbox',
                                    fieldLabel: 'Stock en réserve',
                                    boxLabel: 'oui, cet article a un stock en réserve',
                                    name: 'bool_RESERVE',
                                    itemId: 'bool_RESERVE',
                                    listeners: {
                                        change: function (checkbox, newValue) {
                                            var fs = checkbox.up('#info_reserve') || checkbox.up('fieldset');
                                            var seuil = fs && fs.down('#int_SEUIL_RESERVE');
                                            var seuilMini = fs && fs.down('#int_SEUIL_MINI_RAYON');
                                            var reserveDf = fs && fs.down('#int_RESERVE');
                                            if (newValue) {
                                                seuil && seuil.show();
                                                seuilMini && seuilMini.show();
                                                reserveDf && reserveDf.show();
                                            } else {
                                                if (seuil) { seuil.hide(); seuil.setValue(0); }
                                                if (seuilMini) { seuilMini.hide(); seuilMini.setValue(null); seuilMini._userModified = false; }
                                                reserveDf && reserveDf.hide();
                                            }
                                        }
                                    }
                                },
                                {
                                    fieldLabel: 'Capacit\u00e9 maxi rayon',
                                    minValue: 0,
                                    hidden: true,
                                    emptyText: 'Capacit\u00e9 maxi rayon',
                                    name: 'int_SEUIL_RESERVE',
                                    itemId: 'int_SEUIL_RESERVE',
                                    value: 0,
                                    xtype: 'numberfield',
                                    allowBlank: false,
                                    allowDecimals: false,
                                    listeners: {
                                        change: {
                                            buffer: 400,
                                            fn: function (fld, newVal) {
                                                var miniField = fld.up('fieldset') && fld.up('fieldset').down('#int_SEUIL_MINI_RAYON');
                                                if (!miniField) { return; }
                                                // Création ou réserve venant d'être activée : toujours auto-calculer.
                                                // Modification d'un article qui avait déjà une réserve : on n'écrase
                                                // la valeur existante que si elle est vide (0 / null).
                                                if (Omode !== 'create' && !miniField._reserveJustActivated) {
                                                    var cur = miniField.getValue();
                                                    if (cur !== null && cur !== '' && cur > 0) { return; }
                                                }
                                                var v = Math.max(0, parseInt(newVal, 10) || 0);
                                                miniField.setValue(v === 0 ? 0 : Math.ceil(v / 2));
                                            }
                                        }
                                    }
                                },
                                {
                                    fieldLabel: 'Seuil mini rayon',
                                    minValue: 0,
                                    hidden: true,
                                    emptyText: 'Seuil mini rayon (auto)',
                                    name: 'int_SEUIL_MINI_RAYON',
                                    itemId: 'int_SEUIL_MINI_RAYON',
                                    xtype: 'numberfield',
                                    allowDecimals: false
                                },
                                int_RESERVE
                            ]
                        } ]
                        },
                        {
                            title: '<span style="color:#6a3fa0;font-weight:bold;letter-spacing:.5px;">GESTION</span>',
                            style: { background: '#f3eefa', borderColor: '#dccdee' },
                            margin: 0,
                            items: [ { fieldLabel: 'Code Geo article', xtype: 'textfield', emptyText: 'Ex: A12-B03-C04', name: 'str_CODE_GEO_ARTICLE', itemId: 'str_CODE_GEO_ARTICLE', msgTarget: 'under' /* plan du 29/11, point 6 */ },
                        /* Plan d'octobre (6) : localisation dans la reserve et colisage (informatif) */
                        { fieldLabel: 'Code Geo réserve', xtype: 'textfield', emptyText: 'Ex: R02-E04', maxLength: 50, name: 'str_CODE_GEO_ARTICLE_RESERVE', itemId: 'str_CODE_GEO_ARTICLE_RESERVE', msgTarget: 'under' /* plan du 29/11, point 6 */ },
                        { fieldLabel: 'Colisage', xtype: 'numberfield', minValue: 0, allowDecimals: false, emptyText: 'Unités par colis', name: 'int_COLISAGE', itemId: 'int_COLISAGE' },
                        /* retours du 13/10 (point 2) : le type d'etiquette se choisit dans la fiche (il etait cache) */
                        { xtype: 'combobox', margin: '0 0 8 0', fieldLabel: 'Type d\'étiquette', name: 'lg_TYPEETIQUETTE_ID', itemId: 'lg_TYPEETIQUETTE_ID', store: store_etiquette, valueField: 'lg_TYPEETIQUETTE_ID', displayField: 'str_DESCRIPTION', queryMode: 'local', editable: false, forceSelection: true, emptyText: 'Choisir un type d\'étiquette...' },
                        { xtype: 'displayfield', itemId: 'typeEtiquetteMessage', hidden: true, hideLabel: true, fieldStyle: 'color:#c0392b;font-weight:bold' },
                        { xtype: 'displayfield', fieldLabel: 'Classe ABC', name: 'classe_abc_display', itemId: 'classe_abc_display', value: 'Non classe', fieldStyle: 'color:blue;font-weight:bold;' },
                        {
                            // Calcul seuil, Suggerer, Article remisable sur la meme ligne (Semois Q1 et Q2 en dessous)
                            xtype: 'container', layout: 'hbox', margin: '0 0 5 0', defaultType: 'checkbox',
                            items: [ { width: 100, boxLabel: 'Calcul seuil', tooltip: 'Calcul seuil / qté réappro', name: 'bool_CALCUL_SEUIL', itemId: 'bool_CALCUL_SEUIL', checked: true,}, { width: 78, boxLabel: 'Suggérer', name: 'bool_SUGGERABLE', itemId: 'bool_SUGGERABLE', checked: true,}, { width: 86, boxLabel: 'Remisable', tooltip: 'Article remisable', name: 'bool_REMISE', itemId: 'bool_REMISE', checked: true,} ]
                        },
                        { xtype: 'numberfield', fieldLabel: 'Semois Q1', anchor: null, width: FA_LIBELLE + 5 + 90, hideTrigger: true, tooltip: 'Semois Q1 (seuil réappro)', minValue: 0, allowDecimals: false, name: 'int_Q1_SEUIL_REAPPRO', itemId: 'int_Q1_SEUIL_REAPPRO' },
                        { xtype: 'numberfield', fieldLabel: 'Semois Q2', anchor: null, width: FA_LIBELLE + 5 + 90, hideTrigger: true, tooltip: 'Semois Q2 (qté réappro)', minValue: 0, allowDecimals: false, name: 'int_Q2_QTE_REAPPRO', itemId: 'int_Q2_QTE_REAPPRO' },
                        { fieldLabel: 'Seuil.Reappro', maskRe: /[0-9.]/, xtype: 'numberfield', emptyText: 'Seuil.Reappro', name: 'int_STOCK_REAPROVISONEMENT', itemId: 'int_STOCK_REAPROVISONEMENT' },
                        { fieldLabel: 'Qte.Reappro', xtype: 'numberfield', maskRe: /[0-9.]/, emptyText: 'Qte.Reappro', name: 'int_QTE_REAPPROVISIONNEMENT', itemId: 'int_QTE_REAPPROVISIONNEMENT' },
                        { xtype: 'combobox', margin: '0 0 8 0', fieldLabel: 'Code.Gestion', name: 'lg_CODE_GESTION_ID', itemId: 'lg_CODE_GESTION_ID', store: store_codegestion_famille, pageSize: 20, valueField: 'lg_CODE_GESTION_ID', displayField: 'str_CODE_BAREME', typeAhead: true, queryMode: 'remote', emptyText: 'Choisir un code gestion...' },
                        { xtype: 'combobox', margin: '0 0 8 0', fieldLabel: 'Gamme', name: 'gammeId', itemId: 'gammeId', store: gammeStore, forceselection: true, pageSize: 999, valueField: 'id', displayField: 'libelle', minChars: 2, triggerAction: 'all', queryMode: 'remote', enableKeyEvents: true, emptyText: 'Choisir une gamme..' },
                        { xtype: 'combobox', margin: '0 0 8 0', fieldLabel: 'Laboratoire', name: 'laboratoireId', itemId: 'laboratoireId', store: laboratoireStore, forceselection: true, pageSize: 999, valueField: 'id', displayField: 'libelle', minChars: 2, triggerAction: 'all', queryMode: 'remote', enableKeyEvents: true, emptyText: 'Choisir un laboratoire..' } ]
                        },
                        {
                            /* Plan d'octobre (6) : 4e colonne, image du produit (Ajouter / Modifier / Retirer). */
                            title: '<span style="color:#b45309;font-weight:bold;letter-spacing:.5px;">IMAGE</span>',
                            style: { background: '#fdf6ec', borderColor: '#f0dcbc' },
                            flex: 0.7, layout: 'fit', margin: 0,
                            items: [{ xtype: 'imagesproduitpanel', itemId: 'imagesProduit', edition: true, border: false,
                                familleId: (Omode === 'update' && this.getOdatasource()) ? this.getOdatasource().lg_FAMILLE_ID : null }]
                        }
                    ]
                },
                {
                    xtype: 'container', hidden: true, defaultType: 'textfield',
                    items: [
                        { hidden: true, fieldLabel: 'Prix.Reference', xtype: 'textfield', maskRe: /[0-9.]/, emptyText: 'PRIX TIPS', name: 'int_PRICE_TIPS', itemId: 'int_PRICE_TIPS' },
                        { hidden: true, xtype: 'combobox', fieldLabel: 'Code.Acte', name: 'lg_CODE_ACTE_ID', itemId: 'lg_CODE_ACTE_ID', store: store_codeacte_famille, valueField: 'lg_CODE_ACTE_ID', displayField: 'str_LIBELLEE', typeAhead: true, autoSelect: true, selectOnFocus: true, queryMode: 'remote', emptyText: 'Choisir un code acte...' },
                        { hidden: true, fieldLabel: 'Date.Péremption', xtype: 'datefield', format: 'd/m/Y', submitFormat: 'Y-m-d', emptyText: 'Date.Péremption', name: 'dt_Peremtion_new', itemId: 'dt_Peremtion_new' },
                        { hidden: true, fieldLabel: 'Code.Taux.Remb', value: 0, emptyText: 'TAUX REMBOURSEMENT', name: 'str_CODE_TAUX_REMBOURSEMENT', itemId: 'str_CODE_TAUX_REMBOURSEMENT' }
                    ]
                },
                {
                    xtype: 'fieldset',
                    title: 'DCI',
                    itemId: 'dcifieldset',
                    collapsible: true,
                    defaultType: 'textfield',
                    layout: 'anchor',
                    defaults: { anchor: '100%' },
                    items: [
                        {
                            columnWidth: 0.65,
                            xtype: 'gridpanel',
                            itemId: 'gridpanelDciID',
                            margin: '0 0 5 0',
                            store: store_dci_famille,
                            /* retours du 06/10 (4) : hauteur ajustee a la fenetre (voir ajusterDci), jamais moins de 230 */
                            height: 230,
                            columns: [
                                { header: 'lg_FAMILLE_DCI_ID', dataIndex: 'lg_FAMILLE_DCI_ID', hidden: true, flex: 1, editor: { allowBlank: false } },
                                { header: 'Code DCI', dataIndex: 'str_CODE', flex: 1, editor: { allowBlank: false } },
                                { header: 'Designation', dataIndex: 'dci_str_NAME', flex: 1, editor: { allowBlank: false } },
                                { xtype: 'actioncolumn', width: 30, sortable: false, menuDisabled: true, items: [{ icon: 'resources/images/icons/fam/delete.gif', tooltip: 'Suprimer', scope: this, handler: this.onRemoveClick }] }
                            ],
                            tbar: [
                                { xtype: 'textfield', itemId: 'rechecher_dci', name: 'rechecher_dci', emptyText: 'Rech',
                                  listeners: { 'render': function (cmp) { cmp.getEl().on('keypress', function (e) { if (e.getKey() === e.ENTER) { Me.onRechClickDCI(); } }); } } },
                                '-',
                                { xtype: 'combobox', name: 'lg_DCI_ID', margins: '0 0 0 10', itemId: 'lg_DCI_ID', store: store_dci, valueField: 'str_NAME', displayField: 'str_NAME',
                                  pageSize: 20, minChars: 2, queryMode: 'remote', width: 400, emptyText: 'Selectionner un DCI...',
                                  listeners: {
                                      // L'identifiant REEL du DCI est memorise a la selection : le combo
                                      // porte historiquement le NOM (valueField str_NAME) et la recherche
                                      // par nom echoue des qu'un nom est en doublon ou inactif en base.
                                      select: function (cmp, records) {
                                          cmp._dciId = (records && records.length) ? records[0].get('lg_DCI_ID') : null;
                                          Me.onRechClickDCI();
                                      },
                                      change: function (cmp) {
                                          cmp._dciId = null;
                                          Me.onfiltercheck();
                                      }
                                  } },
                                '-',
                                { text: 'Associer', tooltip: 'Associer le code DCI a cet article', scope: this, itemId: 'associate', handler: this.onbtndciadd }
                            ],
                            bbar: { xtype: 'pagingtoolbar', pageSize: 10, store: store_dci_famille, displayInfo: true },
                            listeners: { scope: this }
                        }
                    ]
                }
            ]
        });

        // Helper local pour le form
        var g = function (qid) { return form.down('#' + qid); };
        this._g = g;
        // Reference directe au formulaire : la fenetre reellement affichee est creee a part
        // (var win), la vue elle-meme n'est jamais rendue et this.down('form') plante
        // ("items is undefined") dans les handlers.
        this._form = form;

        // Plan du 14/11, point 7 : les cases Ordonnancier et Sensible ne s'ouvrent qu'avec le droit du menu Ordonnancier.
        Ext.Ajax.request({
            url: '../api/v1/fichearticle/ordonnancier/droit',
            method: 'GET',
            success: function (response) {
                var o = Ext.JSON.decode(response.responseText, true), droit = !!(o && o.droit === true);
                ['cb_ordonnancier', 'cb_sensible'].forEach(function (qid) {
                    var c = g(qid);
                    if (c && !c.isDestroyed) { c.setDisabled(!droit); }
                });
                var ct = g('ordo_container');
                if (!droit && ct && !ct.isDestroyed) { ct.setFieldLabel('Ordonnancier (droit requis)'); }
            }
        });

        // Masquer bouton assoc si update + déjà déconditionné (optionnel)
        if (Omode === 'update' && bool_DECONDITIONNE == '1') {
            var assoc = g('associate');
            if (assoc) assoc.hide();
        }

        // Valeurs par défaut en création
        if (Omode === 'create') {
            /* Emplacement et famille : la creation partait de deux listes vides, alors que la
               quasi-totalite des articles crees a la main vont au meme endroit. Les deux valeurs
               sont donc preselectionnees, et restent modifiables.

               Elles sont cherchees DANS le referentiel, par leur libelle, jamais creees : un
               identifiant en dur ne vaudrait que pour une officine, et creer l'entree manquante
               fabriquerait le doublon que l'on veut eviter. Quand le libelle n'existe pas dans
               le referentiel, le champ reste vide comme avant. */
            preselectionnerParLibelle(g('lg_ZONE_GEO_ID'), EMPLACEMENT_PAR_DEFAUT, 'str_LIBELLEE');
            preselectionnerParLibelle(g('lg_FAMILLEARTICLE_ID'), FAMILLE_PAR_DEFAUT, 'str_LIBELLE');

            var lg_CODE_ACTE_IDcom = g('lg_CODE_ACTE_ID');
            if (lg_CODE_ACTE_IDcom) {
                lg_CODE_ACTE_IDcom.getStore().on('load', function () {
                    if (lg_CODE_ACTE_IDcom.isDestroyed || !lg_CODE_ACTE_IDcom.getStore()) return;
                    lg_CODE_ACTE_IDcom.getStore().each(function (r) {
                        if (r.get('lg_CODE_ACTE_ID') === '0') lg_CODE_ACTE_IDcom.setValue(r.get('lg_CODE_ACTE_ID'));
                    });
                }, this, { single: true });
            }

            var combo = g('lg_TYPEETIQUETTE_ID');
            if (combo) {
                combo.getStore().on('load', function () {
                    if (combo.isDestroyed || !combo.getStore()) return;
                    combo.getStore().each(function (r) {
                        if (r.get('lg_TYPEETIQUETTE_ID') === '2') combo.setValue(r.get('lg_TYPEETIQUETTE_ID'));
                    });
                }, this, { single: true });
            }
        }

        // Remplissage en update / decondition
        if (Omode === 'update' || Omode === 'decondition') {
            var ds = this.getOdatasource() || {};

            if (ds.P_UPDATE_PAF === false) g('int_PAF').disable();
            if (ds.P_UPDATE_PRIXVENTE === false) g('int_PRICE').disable();
            if (ds.P_UPDATE_CODETABLEAU === false) g('int_T').disable();
            if (ds.P_UPDATE_CODEREMISE === false) g('str_CODE_REMISE').disable();
            if (ds.P_UPDATE_CIP === false) { g('int_CIP').disable(); g('btnGenererCip').disable(); }
            // Le generateur de code CIP ne sert qu'a la creation : en modification le bouton n'apparait pas.
            if (Omode === 'update' || Omode === 'decondition') { var btnCip = g('btnGenererCip'); if (btnCip) { btnCip.hide(); } }
            if (ds.P_UPDATE_DESIGNATION === false) g('str_DESCRIPTION').disable();

            ref = ds.lg_FAMILLE_ID;
            g('int_NUMBER_AVAILABLE').setValue(ds.int_NUMBER_AVAILABLE);
            g('cmu_price').setValue(ds.cmu_price);

            g('int_NUMBER_AVAILABLE').show();
            g('lg_CODE_GESTION_ID').setValue(ds.lg_CODE_GESTION_ID);
            g('lg_GROSSISTE_ID').setValue(ds.lg_GROSSISTE_ID);
            g('int_STOCK_REAPROVISONEMENT').setValue(ds.int_STOCK_REAPROVISONEMENT);
            g('int_QTE_REAPPROVISIONNEMENT').setValue(ds.int_QTE_REAPPROVISIONNEMENT);
            g('str_CODE_REMISE').setValue(ds.str_CODE_REMISE);
            /* le type arrive par son libelle : on retrouve son identifiant une fois la liste chargee */
            var comboType = g('lg_TYPEETIQUETTE_ID'), meType = this;
            var choisirType = function () {
                // la liste des types est partagee : son chargement peut arriver apres la fermeture de la fenetre
                if (comboType.isDestroyed || !comboType.getStore()) {
                    return;
                }
                var st = comboType.getStore(), v = ds.lg_TYPEETIQUETTE_ID;
                var r = st.findRecord('lg_TYPEETIQUETTE_ID', v, 0, false, false, true) || st.findRecord('str_DESCRIPTION', v, 0, false, false, true);
                meType.typeEtiquetteOrigine = r ? r.get('lg_TYPEETIQUETTE_ID') : null;
                comboType.setValue(r ? r.get('lg_TYPEETIQUETTE_ID') : v);
            };
            if (comboType.getStore().getCount() > 0) {
                choisirType();
            } else {
                comboType.getStore().on('load', choisirType, this, { single: true });
            }
            g('lg_FABRIQUANT_ID').setValue(ds.lg_FABRIQUANT_ID); g('lg_FABRIQUANT_ID').show();
            g('int_T').setValue(ds.int_T);
            if (Omode === 'update') {
                var cbOrdo = g('cb_ordonnancier'), cbSens = g('cb_sensible');
                if (cbOrdo) { cbOrdo.valeurOrigine = ds.scheduled === true; cbOrdo.setValue(cbOrdo.valeurOrigine); }
                if (cbSens) { cbSens.valeurOrigine = ds.sensible === true; cbSens.setValue(cbSens.valeurOrigine); }
            }
            g('str_CODE_TAUX_REMBOURSEMENT').setValue(ds.str_CODE_TAUX_REMBOURSEMENT);
            g('lg_CODE_ACTE_ID').setValue(ds.lg_CODE_ACTE_ID);
            g('int_TAUX_MARQUE').setValue(ds.int_TAUX_MARQUE);
            g('int_PAT').setValue(ds.int_PAF);
            g('int_PAF').setValue(ds.int_PAF);
            g('int_PRICE_TIPS').setValue(ds.int_PRICE_TIPS);
            g('int_PRICE').setValue(ds.int_PRICE);
            g('lg_FAMILLEARTICLE_ID').setValue(ds.lg_FAMILLEARTICLE_ID);
            /* Emplacement : on preremplit avec l'identifiant REEL quand la source le porte.
               « lg_ZONE_GEO_ID » contient le LIBELLE, et un libelle ne peut pas servir de valeur
               a une liste dont la valeur est l'identifiant.

               La liste est chargee a la demande : son magasin est vide a l'ouverture. On y depose
               donc l'emplacement du produit avant de poser la valeur, faute de quoi le champ
               afficherait l'identifiant brut au lieu du libelle, et se viderait des qu'on le
               quitte. Repli sur l'ancien champ pour les sources qui ne fournissent pas encore
               l'identifiant, afin de ne rien casser. */
            (function () {
                var combo = g('lg_ZONE_GEO_ID');
                var identifiant = ds.lg_ZONE_GEO_ID_REEL || ds.lg_ZONE_GEO_ID;
                if (combo && identifiant) {
                    var magasin = combo.getStore();
                    if (magasin && magasin.findExact('lg_ZONE_GEO_ID', identifiant) === -1) {
                        magasin.add({
                            lg_ZONE_GEO_ID: identifiant,
                            str_LIBELLEE: ds.lg_ZONE_GEO_ID || identifiant
                        });
                    }
                }
                if (combo) { combo.setValue(identifiant); }
            })();
            // Socle ABC (Lot 0) : prefill code geo + affichage classe ABC (lecture seule)
            if (g('str_CODE_GEO_ARTICLE')) { g('str_CODE_GEO_ARTICLE').setValue(ds.str_CODE_GEO_ARTICLE); }
            if (g('str_CODE_GEO_ARTICLE_RESERVE')) { g('str_CODE_GEO_ARTICLE_RESERVE').setValue(ds.str_CODE_GEO_ARTICLE_RESERVE); }
            if (g('int_COLISAGE')) { g('int_COLISAGE').setValue(ds.int_COLISAGE === '' ? null : ds.int_COLISAGE); }
            if (g('classe_abc_display')) { g('classe_abc_display').setValue(abcClasseLetter(ds.lg_CLASSE_ABC_ID)); }
            g('str_DESCRIPTION').setValue(ds.str_DESCRIPTION);
            g('int_CIP').setValue(ds.int_CIP);
            g('int_NUMBERDETAIL').setValue(ds.int_NUMBERDETAIL);
            g('lg_CODE_TVA_ID').setValue(ds.lg_CODE_TVA_ID);
            g('int_EAN13').setValue(ds.int_EAN13);
            g('code_EAN_FABRIQUANT').setValue(ds.codeEanFabriquant || '');
            if (g('str_PSCODE')) { g('str_PSCODE').setValue(ds.str_PSCODE || ''); }
            g('bool_RESERVE').setValue(ds.bool_RESERVE);
            if (g('bool_CALCUL_SEUIL')) { g('bool_CALCUL_SEUIL').setValue(ds.bool_CALCUL_SEUIL === undefined ? true : ds.bool_CALCUL_SEUIL); }
            if (g('bool_SUGGERABLE')) { g('bool_SUGGERABLE').setValue(ds.bool_SUGGERABLE === undefined ? true : ds.bool_SUGGERABLE); }
            if (g('bool_REMISE')) { g('bool_REMISE').setValue(ds.bool_REMISE === undefined ? true : ds.bool_REMISE); }
            if (g('int_Q1_SEUIL_REAPPRO')) { g('int_Q1_SEUIL_REAPPRO').setValue(ds.int_Q1_SEUIL_REAPPRO); }
            if (g('int_Q2_QTE_REAPPRO')) { g('int_Q2_QTE_REAPPRO').setValue(ds.int_Q2_QTE_REAPPRO); }
            g('dt_Peremtion_new').setValue(ds.dt_Peremtion);

            if (ds.bool_RESERVE) {
                var dfReserve = g('int_RESERVE');
                var seuil = g('int_SEUIL_RESERVE');
                var seuilMini = form.down('#int_SEUIL_MINI_RAYON');
                if (seuil) { seuil.setValue(ds.int_SEUIL_RESERVE); seuil.show(); }
                if (seuilMini) { seuilMini.setValue(ds.int_SEUIL_MINI_RAYON); seuilMini.show(); }
                if (dfReserve) { dfReserve.setValue(ds.int_STOCK_RESERVE); dfReserve.show(); }
            }

            bool_DECONDITIONNE = ds.bool_DECONDITIONNE;

            var laboratoireId = ds.laboratoireId;
            var gammeId = ds.gammeId;
            gammeStore.load({callback: function (records) {
                Ext.each(records, function (item) {
                    let rec = item.data;
                    if (rec.id == gammeId) { g('gammeId').setValue(rec.id); return false; }
                });
            }});
            laboratoireStore.load({callback: function (records) {
                Ext.each(records, function (item) {
                    let rec = item.data;
                    if (rec.id == laboratoireId) { g('laboratoireId').setValue(rec.id); return false; }
                });
            }});
        }

        // === Contexte d'affichage de int_NUMBERDETAIL ===
        var ds2 = this.getOdatasource() || {};
        var isDeconditionCreate       = (Omode === 'decondition');                              // création de détail
        var isUpdateDetailItem        = (Omode === 'update' && ds2.bool_DECONDITIONNE == 1);    // modifier l’article détail
        var isUpdateParentHasDetail   = (Omode === 'update' && ds2.bool_DECONDITIONNE == 0 && ds2.bool_DECONDITIONNE_EXIST == 1); // parent qui a un détail

        if (isDeconditionCreate) {
            this.setQtyDetailState('required');   // visible + obligatoire + recalcul
        } else if (isUpdateParentHasDetail) {
            this.setQtyDetailState('optional');   // visible + facultatif, pas de recalcul
        } else {
            this.setQtyDetailState('off');        // caché (y compris si on modifie l’article détail)
        }

        // Retours du 23/11 (proposition 3) : a la creation, une fiche desactivee ou supprimee qui a deja le CIP ou
        // l'EAN saisi est signalee au-dessus du formulaire, avec un bouton « Réactiver » (confirmation dans le bouton).
        if (Omode === 'create') {
            form.insert(0, { xtype: 'container', itemId: 'banniereFichesInactives', hidden: true, margin: '0 0 8 0',
                padding: '6 10', style: { background: '#fff4e5', border: '1px solid #f0b35b', borderRadius: '3px' } });
            var derniereVerif = '';
            var verifierInactives = function () {
                var cip = g('int_CIP') ? Ext.String.trim(String(g('int_CIP').getValue() || '')) : '';
                var ean = g('int_EAN13') ? Ext.String.trim(String(g('int_EAN13').getValue() || '')) : '';
                var cle = cip + '|' + ean;
                if (cle === derniereVerif) {
                    return;
                }
                derniereVerif = cle;
                var bandeau = g('banniereFichesInactives');
                if (cip.length < 6 && ean.length < 8) {
                    if (bandeau) { bandeau.removeAll(); bandeau.hide(); }
                    return;
                }
                Ext.Ajax.request({
                    url: '../api/v1/fichearticle/fiches-inactives', method: 'GET', params: { cip: cip, ean: ean },
                    success: function (r) {
                        var o = Ext.JSON.decode(r.responseText, true) || {}, bd = g('banniereFichesInactives');
                        if (!bd || bd.isDestroyed || derniereVerif !== cle) {
                            return;
                        }
                        bd.removeAll();
                        var l = o.data || [];
                        if (!l.length) {
                            bd.hide();
                            return;
                        }
                        var h = Ext.String.htmlEncode;
                        Ext.each(l, function (f) {
                            bd.add({ xtype: 'container', layout: { type: 'hbox', align: 'middle' }, margin: '2 0', items: [
                                { xtype: 'component', flex: 1, cls: 'fiche-inactive-texte',
                                  html: '<span style="color:#9a5a00;font-weight:bold">Une fiche ' + h(f.statut) + ' a déjà ce ' + h(f.par) + ' :</span> '
                                      + h(f.cip) + ' ' + h(f.nom) + (f.trace ? ' <span style="color:#666">(' + h(f.statut) + ' le ' + h(f.trace) + ')</span>' : '')
                                      + '<br><span style="color:#555">Son historique (ventes, prix, lots) reste sur cette fiche : réactivez-la plutôt que d\'en créer une nouvelle.</span>' },
                                { xtype: 'button', itemId: 'btnReactiver', text: 'Réactiver cette fiche', margin: '0 0 0 10', ficheId: f.id, cip: f.cip,
                                  handler: function (btn) {
                                      if (!btn.aConfirmer) {
                                          btn.aConfirmer = true;
                                          btn.setText('Confirmer la réactivation');
                                          btn.addCls('fiche-inactive-confirmer');
                                          btn.minuteur = Ext.defer(function () {
                                              if (!btn.isDestroyed) { btn.aConfirmer = false; btn.setText('Réactiver cette fiche'); btn.removeCls('fiche-inactive-confirmer'); }
                                          }, 6000);
                                          return;
                                      }
                                      clearTimeout(btn.minuteur);
                                      btn.disable();
                                      btn.setText('Réactivation...');
                                      var echec = function () { if (!btn.isDestroyed) { btn.enable(); btn.aConfirmer = false; btn.setText('Échec : réessayer'); } };
                                      Ext.Ajax.request({
                                          url: '../api/v1/produit/enable-desactives/' + encodeURIComponent(btn.ficheId), method: 'POST',
                                          success: function (rr) {
                                              var res = Ext.JSON.decode(rr.responseText, true) || {};
                                              if (!res.success) {
                                                  echec();
                                                  return;
                                              }
                                              var w = btn.up('window'), rech = Ext.getCmp('rechecher');
                                              if (w) { w.close(); }
                                              if (rech && typeof Me_Workflow !== 'undefined' && Me_Workflow && !Me_Workflow.isDestroyed) {
                                                  rech.setValue(btn.cip);
                                                  Me_Workflow.onRechClick();
                                              }
                                          },
                                          failure: echec
                                      });
                                  } }
                            ] });
                        });
                        bd.show();
                    }
                });
            };
            Ext.each(['int_CIP', 'int_EAN13'], function (id) {
                var c = g(id);
                if (c) {
                    c.on('change', verifierInactives, null, { buffer: 600 });
                    c.on('blur', verifierInactives);
                }
            });

            /*
             * Demande du 02/12 : un article actif au nom ou au CIP semblable est signale pendant la saisie (bandeau
             * ci-dessous) ; « Enregistrer » devient alors « Créer quand même ? » (confirmation dans le bouton, pas de
             * fenetre). La recherche se fait pendant la saisie : l'enregistrement ne l'attend que si la saisie vient
             * de changer (condition de l'utilisateur : aucune lenteur pour l'operation).
             */
            form.insert(1, { xtype: 'container', itemId: 'banniereSemblables', cls: 'banniere-semblables', hidden: true,
                margin: '0 0 8 0', padding: '6 10', style: { background: '#fff4e5', border: '1px solid #f0b35b', borderRadius: '3px' } });
            var meSembl = this;
            Ext.each(['int_CIP', 'str_DESCRIPTION'], function (id) {
                var c = g(id);
                if (c) {
                    c.on('change', function () { meSembl.oublierConfirmationSemblable(); meSembl.verifierSemblables(); }, null, { buffer: 600 });
                    c.on('change', function () { meSembl.oublierConfirmationSemblable(); });
                    c.on('blur', function () { meSembl.verifierSemblables(); });
                }
            });
        }

        // Retours du 23/11 (proposition 2) : en modification, onglet « Historique » (journal de la fiche, lecture seule)
        var contenu = form;
        if (Omode === 'update' && ref) {
            var idHisto = ref, hh = Ext.String.htmlEncode;
            var histo = Ext.create('Ext.grid.Panel', {
                title: 'Historique', itemId: 'historiqueFiche', cls: 'historique-fiche',
                store: Ext.create('Ext.data.Store', { fields: ['le', 'action', 'auteur', 'quoi', 'champs', 'fiche'], data: [] }),
                emptyText: 'Aucune trace pour cette fiche.', viewConfig: { deferEmptyText: true, enableTextSelection: true },
                columns: [
                    { text: 'Date', dataIndex: 'le', width: 120, tdCls: 'histo-le', renderer: function (v, m) { m.style = 'white-space:nowrap'; return hh(v); } },
                    { text: 'Action', dataIndex: 'action', width: 170, renderer: function (v) { return '<b>' + hh(v) + '</b>'; } },
                    { text: 'Par', dataIndex: 'auteur', width: 190, tdCls: 'histo-par', renderer: function (v, m) {
                        m.tdAttr = 'data-qtip="' + hh(hh(v || '')) + '"';
                        return v ? hh(v) : '<span style="color:#999">inconnu</span>';
                    } },
                    { text: 'Détail', dataIndex: 'quoi', flex: 1, tdCls: 'histo-detail', renderer: function (v, m, rec) {
                        m.style = 'white-space:normal';
                        var c = rec.get('champs') || [];
                        if (!c.length) {
                            return hh(v);
                        }
                        return Ext.Array.map(c, function (x) {
                            return '<div class="histo-champ"><b>' + hh(x.champ) + '</b> : ' + hh(x.avant) + ' <span style="color:#1f5fa8">→</span> ' + hh(x.apres) + '</div>';
                        }).join('');
                    } },
                    { text: 'Fiche', dataIndex: 'fiche', width: 200, tdCls: 'histo-fiche', renderer: function (v, m) {
                        m.style = 'white-space:normal';
                        return v === 'cette fiche' ? '<span style="color:#666">' + hh(v) + '</span>' : '<span style="color:#b35c00;font-weight:bold">' + hh(v) + '</span>';
                    } }
                ],
                listeners: {
                    activate: function (p) {
                        if (p.charge) {
                            return;
                        }
                        p.charge = true;
                        p.setLoading('Lecture du journal...');
                        Ext.Ajax.request({
                            url: '../api/v1/fichearticle/historique/' + encodeURIComponent(idHisto), method: 'GET',
                            callback: function (o, ok, r) {
                                if (p.isDestroyed) { return; }
                                p.setLoading(false);
                                var res = ok ? (Ext.JSON.decode(r.responseText, true) || {}) : {};
                                p.getStore().loadData(res.data || []);
                                if (res.success && res.complet === false) {
                                    p.setTitle('Historique (' + (res.data || []).length + ' dernières lignes)');
                                }
                                if (!res.success) { p.charge = false; }
                            }
                        });
                    }
                }
            });
            form.title = 'Fiche';
            contenu = Ext.create('Ext.tab.Panel', { itemId: 'ongletsFiche', plain: true, activeTab: 0, items: [form, histo] });
        }

        // WINDOW
        // Une seule fenetre a la fois : un nouveau clic remplace la precedente.
        if (winModifArticleOuverte && !winModifArticleOuverte.isDestroyed) {
            winModifArticleOuverte.destroy();
        }
        var ajusterDci = function () {
            var grille = g('gridpanelDciID'), fs = g('dcifieldset');
            if (!grille || !fs || !fs.rendered || fs.collapsed || !form.body) {
                return;
            }
            var corps = form.body, haut = grille.getEl().getY() - corps.getY() + corps.dom.scrollTop;
            var voulu = Math.max(230, corps.getHeight() - haut - 40);
            if (Math.abs(voulu - grille.getHeight()) > 8) {
                grille.setHeight(voulu);
            }
        };
        var win = winModifArticleOuverte = new Ext.window.Window({
            autoShow: true,
            title: this.getTitre(),
            width: '94%',
            height: Math.max(660, Math.min(Ext.getBody().getViewSize().height - 30, 860)),
            minWidth: 300,
            minHeight: 200,
            layout: 'fit',
            plain: true,
            modal: true,
            maximizable: true,
            closeAction: 'destroy',
            items: contenu,
            buttons: [
                { text: 'Enregistrer', itemId: 'btnEnregistrerFiche', handler: this.onbtnsave, scope: this },
                { text: 'Retour', handler: function () { win.close(); } }
            ],
            listeners: {
                beforeclose: function () { var rech = Ext.getCmp('rechecher'); if (rech) rech.focus(); },
                /* retours du 06/10 (4) : la grille des DCI occupe la place restante (agrandir la fenetre l'agrandit) */
                resize: function () {
                    Ext.defer(ajusterDci, 50);
                },
                show: function() {
                    Ext.defer(ajusterDci, 300);
                    Ext.defer(function() {
                        var fieldToFocus = g('int_NUMBERDETAIL');
                        if (fieldToFocus && fieldToFocus.isVisible()) {
                            fieldToFocus.focus(true, 10);
                        }
                    }, 100);
                }
            }
        });

        if (Omode === 'create') {
            var dciFs = g('dcifieldset');
            if (dciFs) dciFs.hide();
        }
    },

    /* demande du 02/12 : signature de la saisie controlee (CIP|nom) */
    signatureSemblable: function () {
        var g = this._g;
        var cip = g && g('int_CIP') ? Ext.String.trim(String(g('int_CIP').getValue() || '')) : '';
        var nom = g && g('str_DESCRIPTION') ? Ext.String.trim(String(g('str_DESCRIPTION').getValue() || '')) : '';
        return cip + '|' + nom;
    },
    /* recherche des articles semblables pour la saisie courante ; une seule requete par saisie ; rappel une fois
       la reponse affichee */
    verifierSemblables: function (rappel) {
        var me = this, sig = me.signatureSemblable();
        if (me.semblables && me.semblables.sig === sig) {
            if (rappel) { rappel(me.semblables.liste); }
            return;
        }
        if (me.semblablesEnCours && me.semblablesEnCours.sig === sig) {
            if (rappel) { me.semblablesEnCours.rappels.push(rappel); }
            return;
        }
        var enCours = me.semblablesEnCours = { sig: sig, rappels: rappel ? [rappel] : [] };
        var finir = function (liste) {
            if (me.isDestroyed) { return; }
            if (me.semblablesEnCours === enCours) { me.semblablesEnCours = null; }
            if (liste !== null) { me.semblables = { sig: sig, liste: liste }; }
            if (me.signatureSemblable() === sig) { me.afficherSemblables(liste || []); }
            enCours.rappels.forEach(function (f) { f(liste || []); });
        };
        var parts = sig.split('|');
        if (parts[0].length < 6 && !/[A-Za-z0-9]/.test(parts.slice(1).join('|'))) {
            finir([]);
            return;
        }
        Ext.Ajax.request({
            url: '../api/v1/fichearticle/semblables', method: 'GET', params: { cip: parts[0], nom: parts.slice(1).join('|') },
            success: function (r) {
                var o = Ext.JSON.decode(r.responseText, true) || {};
                finir(o.success ? (o.data || []) : null);
            },
            failure: function () { finir(null); }
        });
    },
    afficherSemblables: function (liste) {
        var g = this._g, bd = g ? g('banniereSemblables') : null, h = Ext.String.htmlEncode;
        if (!bd || bd.isDestroyed) { return; }
        bd.removeAll();
        if (!liste.length) { bd.hide(); return; }
        bd.add({ xtype: 'component', cls: 'article-semblable-titre', html: '<span style="color:#9a5a00;font-weight:bold">'
            + (liste.length > 1 ? liste.length + ' articles actifs ressemblent' : 'Un article actif ressemble') + ' à celui-ci :</span>' });
        Ext.each(liste, function (a) {
            bd.add({ xtype: 'component', cls: 'article-semblable', html: '&bull; ' + h(a.cip) + ' ' + h(a.nom)
                + ' <span style="color:#666">(' + (a.par === 'CIP' ? 'CIP semblable' : 'nom semblable') + ')</span>' });
        });
        bd.add({ xtype: 'component', html: '<span style="color:#555">Vérifiez qu\'il ne s\'agit pas du même article. « Enregistrer » demandera confirmation.</span>' });
        bd.show();
    },
    oublierConfirmationSemblable: function () {
        var win = this.semblableFenetre, b = win && !win.isDestroyed ? win.down('#btnEnregistrerFiche') : null;
        if (this.semblableArme && this.semblableArme !== this.signatureSemblable()) {
            this.semblableArme = null;
            this.semblableConfirme = null;
            if (b) {
                PrestigeConfirmation.desarmer(b);
                b.setText('Enregistrer');
            }
        }
    },
    onbtnsave: function (button) {
        var win = button.up('window'), form = win.down('form'), g = this._g, me = this;
        /*
         * demande du 02/12 : article au nom ou au CIP semblable. Premier clic : « Créer quand même ? » dans le bouton ;
         * second clic (meme saisie) : creation. Un double clic ne vaut pas confirmation.
         */
        if (Omode === 'create' && g('banniereSemblables')) {
            var sigS = me.signatureSemblable();
            if (me.semblableArme === sigS && me.semblableConfirme !== sigS) {
                if (Date.now() - me.semblableArmeLe < 400) { return; }
                me.semblableConfirme = sigS;
                PrestigeConfirmation.desarmer(button);
                button.setText('Enregistrer');
            } else if (me.semblableConfirme !== sigS) {
                if (!me.semblables || me.semblables.sig !== sigS) {
                    var finS = PrestigeChargement.occuper(button, 'Contrôle des articles semblables');
                    me.verifierSemblables(function () {
                        finS();
                        /* controle impossible (serveur injoignable) : simple information, l'enregistrement n'est pas bloque */
                        if (!me.semblables || me.semblables.sig !== sigS) { me.semblables = { sig: sigS, liste: [] }; }
                        if (me.signatureSemblable() === sigS) { me.onbtnsave(button); }
                    });
                    return;
                }
                if (me.semblables.liste.length) {
                    me.semblableArme = sigS;
                    me.semblableArmeLe = Date.now();
                    me.semblableFenetre = win;
                    button.setText('Créer quand même ?');
                    PrestigeConfirmation.armer(button);
                    return;
                }
            }
        }
        /*
         * retours du 13/10 (point 2) : un changement de type d'etiquette en modification passe par la mise a jour des
         * types (meme droit et meme journal que l'ecran « Types d'étiquette ») ; s'il est refuse, rien n'est enregistre
         * et la raison s'affiche sous la liste.
         */
        var comboType = g('lg_TYPEETIQUETTE_ID'), msgType = g('typeEtiquetteMessage');
        if (Omode === 'update' && comboType && me.typeEtiquetteOrigine
                && comboType.getValue() && comboType.getValue() !== me.typeEtiquetteOrigine) {
            var fin = PrestigeChargement.occuper(button, 'Type d\'étiquette');
            Ext.Ajax.request({
                method: 'POST', url: '../api/v1/etiquetage-pro/types/affecter', headers: { 'Content-Type': 'application/json' },
                params: Ext.JSON.encode({ type: comboType.getValue(), produits: [ref] }),
                success: function (response) {
                    var r = Ext.JSON.decode(response.responseText, true) || {};
                    if (!r.success) {
                        fin('Non enregistré', false);
                        msgType.setValue(Ext.String.htmlEncode(r.msg || 'Type d\'étiquette refusé.'));
                        msgType.show();
                        return;
                    }
                    msgType.hide();
                    me.typeEtiquetteOrigine = comboType.getValue();
                    fin();
                    me.onbtnsave(button);
                },
                failure: function (response) {
                    fin('Le serveur n\'a pas répondu (' + response.status + ')', false);
                }
            });
            return;
        }

        /* plan du 29/11, point 6 : un code geo rayon ou reserve n'appartient qu'a un produit. Les codes saisis sont
           controles avant tout enregistrement ; un code deja pris est signale sous son champ (« déjà utilisé par
           CIP désignation ») et rien n'est enregistre. Un code que le produit porte deja n'est jamais refuse.
           Creation d'un detail (deconditionnement) : il reprend les codes de son parent, sans controle. */
        var fGeo = g('str_CODE_GEO_ARTICLE'), fGeoR = g('str_CODE_GEO_ARTICLE_RESERVE');
        var geoSaisi = fGeo ? Ext.String.trim(fGeo.getValue() || '') : '';
        var geoRSaisi = fGeoR ? Ext.String.trim(fGeoR.getValue() || '') : '';
        var signatureGeo = geoSaisi + '|' + geoRSaisi;
        if (Omode !== 'decondition' && (geoSaisi || geoRSaisi) && me.codesGeoControles !== signatureGeo) {
            var finGeo = PrestigeChargement.occuper(button, 'Contrôle des codes géo');
            Ext.Ajax.request({
                method: 'GET', url: '../api/v1/fichearticle/produit/codes-geo/controle',
                params: { id: Omode === 'update' ? ref : '', codeGeo: geoSaisi, codeGeoReserve: geoRSaisi },
                success: function (response) {
                    var r = Ext.JSON.decode(response.responseText, true) || {};
                    if (r.success !== true) {
                        (r.conflits || []).forEach(function (c) {
                            var champ = g(c.champ);
                            if (champ) { champ.markInvalid(c.msg); }
                        });
                        finGeo(r.conflits && r.conflits.length ? 'Code géo déjà utilisé' : (r.msg || 'Contrôle impossible'), false);
                        return;
                    }
                    [fGeo, fGeoR].forEach(function (champ) { if (champ) { champ.clearInvalid(); } });
                    me.codesGeoControles = signatureGeo;
                    finGeo();
                    me.onbtnsave(button);
                },
                failure: function (response) {
                    finGeo('Le serveur n\'a pas répondu (' + response.status + ')', false);
                }
            });
            return;
        }

        // état cohérent juste avant la validation
        var ds = this.getOdatasource() || {};
        var isDeconditionCreate       = (Omode === 'decondition');
        var isUpdateDetailItem        = (Omode === 'update' && ds.bool_DECONDITIONNE == 1);
        var isUpdateParentHasDetail   = (Omode === 'update' && ds.bool_DECONDITIONNE == 0 && ds.bool_DECONDITIONNE_EXIST == 1);

        if (isDeconditionCreate) {
            this.setQtyDetailState('required');
        } else if (isUpdateParentHasDetail) {
            this.setQtyDetailState('optional');
        } else {
            this.setQtyDetailState('off');
        }

        if (form.isValid()) {
            let internal_url = '';
            let int_DECONDITIONNE = 0;
            var qtyField = g('int_NUMBERDETAIL');
            var qtyVal = qtyField ? qtyField.getValue() : null;

            if (Omode === 'create') {
                internal_url = '../api/v1/fichearticle/enregistrer?mode=create';
                g('int_PAT').setValue(g('int_PAF').getValue());
            } else if (Omode === 'update') {
                internal_url = '../api/v1/fichearticle/enregistrer?mode=update&lg_FAMILLE_ID=' + ref;
            }

            // int_NUMBERDETAIL requis uniquement en création de détail
            if (isDeconditionCreate) {
                int_DECONDITIONNE = 1;
                if (!qtyVal || qtyVal <= 0) {
                    Ext.MessageBox.alert('Impossible', 'Veuillez renseigner la quantité détail de l\'article');
                    return;
                }
            }

            if (parseInt(g('int_PAF').getValue()) > parseInt(g('int_PRICE').getValue())) {
                Ext.MessageBox.alert('Impossible', 'Le prix d\'achat doit etre inferieur au prix de vente');
                return;
            }

            // Validation seuil reserve / seuil mini rayon
            if (g('bool_RESERVE') && g('bool_RESERVE').getValue()) {
                var seuilField = form.down('#int_SEUIL_RESERVE');
                var seuilMiniField = form.down('#int_SEUIL_MINI_RAYON');
                var srVal = seuilField ? seuilField.getValue() : '';
                var smrVal = seuilMiniField ? seuilMiniField.getValue() : '';
                var sr = (srVal === null || srVal === '') ? 0 : (parseInt(srVal, 10) || 0);
                var smr = (smrVal === null || smrVal === '') ? null : (parseInt(smrVal, 10) || 0);
                if (sr <= 0 && (smr === null || smr <= 0)) {
                    Ext.MessageBox.alert('Validation',
                        'Avec la reserve activee, le seuil reserve et le seuil mini rayon doivent etre renseignes et superieurs a 0.',
                        function () { if (seuilField) { seuilField.focus(true, 100); } });
                    return;
                }
                if (sr > 0 && (smr === null || smr <= 0)) {
                    Ext.MessageBox.alert('Validation',
                        'Le seuil mini rayon doit etre renseigne et superieur a 0.',
                        function () { if (seuilMiniField) { seuilMiniField.focus(true, 100); } });
                    return;
                }
                if (sr <= 0 && smr > 0) {
                    Ext.MessageBox.alert('Validation',
                        'Le seuil reserve doit etre renseigne et superieur a 0.',
                        function () { if (seuilField) { seuilField.focus(true, 100); } });
                    return;
                }
            }

            var int_PRICE_TIPS = g('int_PRICE_TIPS').getValue() || 0,
                int_TAUX_MARQUE = g('int_TAUX_MARQUE').getValue() || 0,
                str_CODE_REMISE = g('str_CODE_REMISE').getValue() || 0,
                int_PRICE = g('int_PRICE').getValue() || 0;

            // Suppression des espaces avant/apres la designation a l'enregistrement
            var str_DESCRIPTION = (g('str_DESCRIPTION').getValue() || '').trim();
            g('str_DESCRIPTION').setValue(str_DESCRIPTION);
            if (!str_DESCRIPTION) {
                Ext.MessageBox.alert('Message', 'La designation de l\'article est obligatoire');
                return;
            }

            testextjs.app.getController('App').ShowWaitingProcess();

            // Appel create-detail UNIQUEMENT en création de détail
            if (isDeconditionCreate) {
                internal_url = '../api/v1/produit/create-detail';
                this.onCreateDetailProduit(
                    internal_url, ref, str_CODE_REMISE, int_TAUX_MARQUE, int_PRICE_TIPS, int_PRICE,
                    int_DECONDITIONNE, Omode, Oview, type, win
                );
                return;
            }

            // sinon : flux normal (create/update)
            var params = {
                int_NUMBER_AVAILABLE: g('int_NUMBER_AVAILABLE').getValue(),
                lg_CODE_GESTION_ID: g('lg_CODE_GESTION_ID').getValue(),
                int_STOCK_REAPROVISONEMENT: g('int_STOCK_REAPROVISONEMENT').getValue(),
                lg_GROSSISTE_ID: g('lg_GROSSISTE_ID').getValue(),
                str_CODE_REMISE: str_CODE_REMISE,
                dt_Peremtion: g('dt_Peremtion_new').getSubmitValue(),
                lg_TYPEETIQUETTE_ID: g('lg_TYPEETIQUETTE_ID').getValue(),
                int_T: g('int_T').getValue(),
                str_CODE_TAUX_REMBOURSEMENT: g('str_CODE_TAUX_REMBOURSEMENT').getValue(),
                int_QTE_REAPPROVISIONNEMENT: g('int_QTE_REAPPROVISIONNEMENT').getValue(),
                lg_CODE_ACTE_ID: g('lg_CODE_ACTE_ID').getValue(),
                int_TAUX_MARQUE: int_TAUX_MARQUE,
                int_PAT: g('int_PAT').getValue(),
                int_PAF: g('int_PAF').getValue(),
                int_PRICE_TIPS: int_PRICE_TIPS,
                int_PRICE: int_PRICE,
                lg_FAMILLEARTICLE_ID: g('lg_FAMILLEARTICLE_ID').getValue(),
                lg_ZONE_GEO_ID: g('lg_ZONE_GEO_ID').getValue(),
                lg_FABRIQUANT_ID: g('lg_FABRIQUANT_ID').getValue(),
                str_DESCRIPTION: str_DESCRIPTION,
                int_CIP: g('int_CIP').getValue(),
                int_EAN13: g('int_EAN13').getValue(),
                code_EAN_FABRIQUANT: Ext.String.trim(g('code_EAN_FABRIQUANT').getValue() || ''),
                str_PSCODE: g('str_PSCODE') ? Ext.String.trim(g('str_PSCODE').getValue() || '').toUpperCase() : undefined,
                lg_CODE_TVA_ID: g('lg_CODE_TVA_ID').getValue(),
                int_SEUIL_RESERVE: (function(){ var s=form.down('#int_SEUIL_RESERVE'); return s ? s.getValue() : 0; })(),
                int_SEUIL_MINI_RAYON: form.down('#int_SEUIL_MINI_RAYON') ? form.down('#int_SEUIL_MINI_RAYON').getValue() : null,
                bool_RESERVE: g('bool_RESERVE').getValue(),
                bool_CALCUL_SEUIL: g('bool_CALCUL_SEUIL') ? g('bool_CALCUL_SEUIL').getValue() : true,
                bool_SUGGERABLE: g('bool_SUGGERABLE') ? g('bool_SUGGERABLE').getValue() : true,
                bool_REMISE: g('bool_REMISE') ? g('bool_REMISE').getValue() : true,
                int_Q1_SEUIL_REAPPRO: g('int_Q1_SEUIL_REAPPRO') ? g('int_Q1_SEUIL_REAPPRO').getValue() : '',
                int_Q2_QTE_REAPPRO: g('int_Q2_QTE_REAPPRO') ? g('int_Q2_QTE_REAPPRO').getValue() : '',
                laboratoireId: g('laboratoireId').getValue(),
                gammeId: g('gammeId').getValue(),
                // en update : reflète l’état existant ; sinon 0
                bool_DECONDITIONNE: (Omode === 'update' && (this.getOdatasource()||{}).bool_DECONDITIONNE == 1) ? 1 : int_DECONDITIONNE,
                cmu_price: g('cmu_price').getValue()
            };

            // Ajout conditionnel du champ quantité détail
// Objectif: ne JAMAIS perdre la valeur côté back.
// Cas parent qui a déjà un détail: on envoie toujours la valeur existante si l'utilisateur ne l'a pas modifiée.
if (isUpdateParentHasDetail) {
    var dsQty = (this.getOdatasource() || {}).int_NUMBERDETAIL;
    var effectiveQty = null;
    if (Ext.isNumber(qtyVal) && qtyVal > 0) {
        effectiveQty = qtyVal; // modifiée par l'utilisateur
    } else if (Ext.isNumber(dsQty) && dsQty > 0) {
        effectiveQty = dsQty;  // conserver la valeur serveur existante
    }
    if (effectiveQty !== null) {
        // Certains endpoints attendent encore int_QTEDETAIL; on envoie les deux pour compatibilité
        params.int_QTEDETAIL   = effectiveQty;
        params.int_NUMBERDETAIL = effectiveQty;
    }
}
// (en isUpdateDetailItem: ne rien envoyer pour ne pas écraser)

Ext.Ajax.request({
                url: internal_url,
                params: params,
                success: function (response) {
                testextjs.app.getController('App').StopWaitingProcess();
                var object = Ext.JSON.decode(response.responseText, false);

                // Les anciens 'filets de securite' re-postaient deux fois mode=update avec des
                // drapeaux de deconditionnement a chaque enregistrement (trois requetes visibles
                // pour un clic) : ils dataient du flux create-detail, qui passe desormais par
                // l'API v1/produit/create-detail et n'emprunte plus ce chemin. Supprimes.
                    if (object.success == '0') {
                        // Differe pour eviter la course hide()/show() du MessageBox singleton
                        // (StopWaitingProcess vient de masquer ce meme singleton).
                        Ext.defer(function () {
                            Ext.MessageBox.show({ title: 'Message d\'erreur', width: 320, msg: object.errors, buttons: Ext.MessageBox.OK, icon: Ext.MessageBox.WARNING });
                        }, 10);
                    } else {
                        // Plan du 14/11, point 7 : une ecriture par case reellement changee (chacune laisse sa trace
                        // dans le journal). Les ecritures sur la fiche partent l'une apres l'autre : envoyees ensemble,
                        // elles se percutaient sur la version de la ligne produit (OptimisticLockException, rien d'ecrit).
                        var envoisOrdo = [];
                        try {
                            var idOrdo = (Omode === 'update') ? ref : (object && object.ref);
                            [['cb_ordonnancier', 'ordonnancier', "inscrit à l'ordonnancier"], ['cb_sensible', 'sensible', 'produit sensible']].forEach(function (c) {
                                var cb = g(c[0]);
                                if (idOrdo && cb && !cb.isDisabled() && !!cb.getValue() !== !!cb.valeurOrigine) {
                                    envoisOrdo.push({ id: idOrdo, champ: c[1], libelle: c[2], valeur: !!cb.getValue() });
                                }
                            });
                        } catch (e) { /* noop */ }
                        var envoyerOrdo = function () {
                            var c = envoisOrdo.shift();
                            if (!c) { return; }
                            Ext.Ajax.request({
                                url: '../api/v1/fichearticle/ordonnancier/' + encodeURIComponent(c.id),
                                method: 'PUT',
                                headers: { 'Content-Type': 'application/json' },
                                params: Ext.JSON.encode({ champ: c.champ, valeur: c.valeur }),
                                callback: function (opt, reussi, response) {
                                    var o = reussi ? Ext.JSON.decode(response.responseText, true) : null;
                                    if (o && o.success === true) {
                                        envoyerOrdo();
                                    } else {
                                        Ext.MessageBox.show({ title: 'Ordonnancier', width: 360, buttons: Ext.MessageBox.OK, icon: Ext.MessageBox.WARNING,
                                            msg: 'La case « ' + c.libelle + ' » n\'a pas été enregistrée' + (o && o.msg ? ' : ' + Ext.String.htmlEncode(o.msg) : '.') });
                                    }
                                }
                            });
                        };
                        var ordoApresCodeGeo = false;
                        // Socle ABC (Lot 0) : persistance du Code Geo article via endpoint REST dedie.
                        // N'impacte pas le flux create/update existant (familleManagement reste intact).
                        try {
                            var codeGeoFld = g('str_CODE_GEO_ARTICLE');
                            var produitId = (Omode === 'update') ? ref : (object && object.ref);
                            if (codeGeoFld && produitId) {
                                Ext.Ajax.request({
                                    url: '../api/v1/fichearticle/produit/update-lite-info',
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    params: Ext.JSON.encode({ id: produitId, codeGeoArticle: codeGeoFld.getValue() || '',
                                        codeGeoReserve: g('str_CODE_GEO_ARTICLE_RESERVE') ? (g('str_CODE_GEO_ARTICLE_RESERVE').getValue() || '') : null,
                                        colisage: g('int_COLISAGE') ? (g('int_COLISAGE').getValue() || 0) : null }),
                                    callback: function () { envoyerOrdo(); }
                                });
                                ordoApresCodeGeo = true;
                            }
                        } catch (e) { /* noop */ }
                        if (!ordoApresCodeGeo) { envoyerOrdo(); }
                        win.close();
                        // Pas de popup de confirmation au succes : on garde le flux d'origine, fluide.
                        // (Supprime aussi la course hide()/show() du MessageBox singleton qui pouvait
                        // laisser un masque modal orphelin -> gel loupe / touche Entree.)
                        var body = Ext.getBody();
                        if (body && Ext.isFunction(body.unmask)) { body.unmask(); }
                        if (Omode === 'create' || Omode === 'update' || Omode === 'decondition') {
                            if (type == 'famillemanager') {
                                Me_Workflow = Oview;
                                // Rester sur la page courante : reload() conserve currentPage
                                // (contrairement a onRechClick qui force loadPage(1)).
                                Me_Workflow.getStore().reload();
                                Ext.getCmp('rechecher').focus(true, 100);
                            } else if (type == 'commande') {
                                Ext.getCmp('lgFAMILLEID').setValue(str_DESCRIPTION);
                                Ext.getCmp('lgFAMILLEID').getStore().reload();
                            }
                        }
                    }
                },
                failure: function (response) {
                    testextjs.app.getController('App').StopWaitingProcess();
                    Ext.MessageBox.show({ title: 'Message d\'erreur', width: 320, msg: response.responseText, buttons: Ext.MessageBox.OK, icon: Ext.MessageBox.WARNING });
                }
            });
        } else {
            Ext.MessageBox.show({ title: 'Echec', msg: 'Veuillez renseignez les champs obligatoires', buttons: Ext.MessageBox.OK, icon: Ext.MessageBox.WARNING });
        }
    },

    // Association d'un DCI a l'article (bouton 'Associer') : API REST.
    onbtndciadd: function () {
        var form = this._form, g = this._g;
        if (!form || !g) {
            return;
        }
        // L'id reel prime sur le nom : la resolution par nom echoue si le nom est
        // duplique ou inactif en base (le serveur accepte id, code ou nom).
        var comboDci = g('lg_DCI_ID');
        var dci = comboDci && (comboDci._dciId || comboDci.getValue());
        if (!dci) {
            Ext.MessageBox.alert('Message', 'Veuillez selectionner un DCI a associer.');
            return;
        }
        Ext.Ajax.request({
            url: '../api/v1/referentiel-article/dci-famille/associer',
            method: 'POST',
            params: { lg_DCI_ID: dci, lg_FAMILLE_ID: ref },
            success: function (response) {
                var object = Ext.JSON.decode(response.responseText, true) || {};
                if (object.success === '0' || object.success === 0) {
                    Ext.MessageBox.alert('Message', object.errors || "Echec de l'association");
                    return;
                }
                g('lg_DCI_ID').clearValue();
                var grid = form.down('#gridpanelDciID');
                if (grid) {
                    grid.getStore().reload();
                }
            },
            failure: function (response) {
                Ext.MessageBox.alert('Message', "Echec de l'association du DCI");
            }
        });
    },

    onRemoveClick: function (grid, rowIndex) {
        PrestigeConfirmation.ligne('Message', 'Confirmer la suppresssion', function () {
                var rec = grid.getStore().getAt(rowIndex);
                Ext.Ajax.request({
                    url: '../api/v1/referentiel-article/dci-famille/' + rec.get('lg_FAMILLE_DCI_ID'),
                    method: 'DELETE',
                    success: function (response) {
                        var object = Ext.JSON.decode(response.responseText, false);
                        if (object.success === 0) {
                            Ext.MessageBox.alert('Error Message', object.errors);
                            return;
                        } else {
                            // La ligne porte le nom du DCI dans dci_str_NAME (str_NAME n'existe
                            // pas sur ce modele : le titre affichait [undefined])
                            Ext.MessageBox.alert('Suppression [' + (rec.get('dci_str_NAME') || rec.get('str_CODE') || '') + ']',
                                    'Suppression effectuee avec succes');
                        }
                        grid.getStore().reload();
                    },
                    failure: function (response) {
                        Ext.MessageBox.alert('Error Message', response.responseText);
                    }
                });
            });
    },

    onfiltercheck: function () {
        var g = this._g;
        if (!g) {
            return;
        }
        var lg_DCI_ID = g('lg_DCI_ID') && g('lg_DCI_ID').getValue();
        var OGrid = g('lg_DCI_ID');
        if (!OGrid) {
            return;
        }
        if (lg_DCI_ID !== null && lg_DCI_ID !== '' && lg_DCI_ID !== undefined) {
            var len = lg_DCI_ID.length;
            var url_final = '../api/v1/referentiel-article/dcis-initial?search_value=' + encodeURIComponent(lg_DCI_ID);
            if (len >= 3) { OGrid.getStore().getProxy().url = url_final; OGrid.getStore().reload(); }
        } else {
            OGrid.getStore().getProxy().url = '../api/v1/referentiel-article/dcis-initial';
            OGrid.getStore().reload();
        }
    },

    onRechClickDCI: function () {
        var form = this._form, g = this._g;
        if (!form || !g) {
            return;
        }
        var rechecher_dci = g('rechecher_dci').getValue();
        // Filtre par l'ID reel du DCI : la valeur du combo est le NOM, qui ne matche
        // jamais la colonne id (la grille se vidait apres chaque selection).
        var lg_DCI_ID = g('lg_DCI_ID')._dciId || '';
        var grid = form.down('#gridpanelDciID');
        grid.getStore().getProxy().url = '../api/v1/referentiel-article/dci-famille?search_value='
                + encodeURIComponent(rechecher_dci) + '&lg_FAMILLE_ID=' + ref + '&lg_DCI_ID=' + encodeURIComponent(lg_DCI_ID);
        grid.getStore().reload();
        grid.getStore().getProxy().url = '../api/v1/referentiel-article/dci-famille?lg_FAMILLE_ID=' + ref;
    },

    // Recalcul des prix UNIQUEMENT quand setQtyDetailState('required')
    onQtyDetailChange: function (field, newValue) {
        if (!this.isDetailContext) return;
        var g = this._g;
        const qteDetail = newValue;
        const pafField = g('int_PAF');
        const priceField = g('int_PRICE');

        if (this.basePaf === null) {
            this.basePaf = pafField.getValue();
            this.basePrice = priceField.getValue();
        }
        if (!qteDetail || qteDetail <= 0) {
            pafField.setValue(this.basePaf);
            priceField.setValue(this.basePrice);
            return;
        }

        const newPaf = Math.round(this.basePaf / qteDetail);
        const newPrice = Math.round(this.basePrice / qteDetail);

        // Le recalcul des prix relance une mise en page du formulaire, qui remettait son
        // defilement a zero : la fenetre « sautait » a chaque chiffre saisi dans la quantite,
        // alors que le champ avait ete amene en bas de l'ecran par le focus. On conserve le
        // defilement tel qu'il etait avant le recalcul.
        var formulaire = field.up('form'), corps = formulaire && formulaire.body ? formulaire.body.dom : null;
        var defilement = corps ? corps.scrollTop : null;
        pafField.setValue(newPaf);
        priceField.setValue(newPrice);
        if (corps && defilement !== null) {
            corps.scrollTop = defilement;
            Ext.defer(function () { corps.scrollTop = defilement; }, 30);
        }
    },

    onCreateDetailProduit: function (internal_url, lgFamilleId, strCodeRemise, intTauxMarque, intPriceTips, intPrice, boolDeconditionne, mode, view, type, win) {
        var form = win.down('form'), g = this._g;
        const strDescription = g('str_DESCRIPTION').getValue();
        const isEditMode = mode === 'update'; // en pratique, create-detail est utilisé en 'decondition' (POST)
        Ext.Ajax.request({
            url: isEditMode ? internal_url + '/' + lgFamilleId : internal_url,
            method: isEditMode ? 'PUT' : 'POST',
            headers: { 'Content-Type': 'application/json' },
            params: Ext.JSON.encode({
                intQuantityStock: g('int_NUMBER_AVAILABLE').getValue(),
                lgCodeGestionId: g('lg_CODE_GESTION_ID').getValue(),
                intStockReaprovisonement: g('int_STOCK_REAPROVISONEMENT').getValue(),
                lgGrossisteId: g('lg_GROSSISTE_ID').getValue(),
                strCodeRemise: strCodeRemise,
                dtPeremtion: g('dt_Peremtion_new').getSubmitValue(),
                lgTypeEtiquetteId: g('lg_TYPEETIQUETTE_ID').getValue(),
                intT: g('int_T').getValue(),
                strCodeTauxRemboursement: g('str_CODE_TAUX_REMBOURSEMENT').getValue(),
                intQteReapprovisionnement: g('int_QTE_REAPPROVISIONNEMENT').getValue(),
                lgCodeActeId: g('lg_CODE_ACTE_ID').getValue(),
                intTauxMarque: intTauxMarque,
                intPat: g('int_PAT').getValue(),
                intPaf: g('int_PAF').getValue(),
                intPriceTips: intPriceTips,
                intPrice: intPrice,
                lgFamilleArticleId: g('lg_FAMILLEARTICLE_ID').getValue(),
                lgZoneGeoId: g('lg_ZONE_GEO_ID').getValue(),
                lgFabriquantId: g('lg_FABRIQUANT_ID').getValue(),
                strDescription: strDescription,
                intCip: g('int_CIP').getValue(),
                intEan13: g('int_EAN13').getValue(),
                intNumberDetail: g('int_NUMBERDETAIL').getValue(), // NOM attendu par l'API
                intQteDetail: g('int_NUMBERDETAIL').getValue(),     // alias éventuel
                lgCodeTvaId: g('lg_CODE_TVA_ID').getValue(),
                intSeuilReserve: (function(){ var s=form.down('#int_SEUIL_RESERVE'); return s ? s.getValue() : 0; })(),
                boolReserve: g('bool_RESERVE').getValue(),
                laboratoireId: g('laboratoireId').getValue(),
                gammeId: g('gammeId').getValue(),
                boolDeconditionne: 1,
                boolDeconditionneExist: 1,
                bool_DECONDITIONNE: 1,
                bool_DECONDITIONNE_EXIST: 1,
                parentFamilleId: ref,
                cmuPrice: g('cmu_price').getValue(),
                lgFamilleId: lgFamilleId
            }),
            success: function (response) {
                testextjs.app.getController('App').StopWaitingProcess();
                var object = Ext.JSON.decode(response.responseText, false);
                if (!object.success) {
                    Ext.MessageBox.show({ title: 'Message d\'erreur', width: 320, msg: object.errors, buttons: Ext.MessageBox.OK, icon: Ext.MessageBox.WARNING });
                } else {
                    win.close();
                    // Pas de popup de confirmation au succes : flux fluide.
                    var body = Ext.getBody();
                    if (body && Ext.isFunction(body.unmask)) { body.unmask(); }
                    if (mode === 'create' || mode === 'update' || mode === 'decondition') {
                        if (type == 'famillemanager') {
                            Me_Workflow = view;
                            // Rester sur la page courante : reload() conserve currentPage
                            // (contrairement a onRechClick qui force loadPage(1)).
                            Me_Workflow.getStore().reload();
                            Ext.getCmp('rechecher').focus(true, 100);
                        } else if (type == 'commande') {
                            Ext.getCmp('lgFAMILLEID').setValue(strDescription);
                            Ext.getCmp('lgFAMILLEID').getStore().reload();
                        }
                    }
                }
            },
            failure: function (response) {
                testextjs.app.getController('App').StopWaitingProcess();
                Ext.MessageBox.show({ title: 'Message d\'erreur', width: 320, msg: response.responseText, buttons: Ext.MessageBox.OK, icon: Ext.MessageBox.WARNING });
            }
        });
    }
});
