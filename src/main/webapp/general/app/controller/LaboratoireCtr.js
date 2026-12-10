/* global Ext */

Ext.define('testextjs.controller.LaboratoireCtr', {
    extend: 'Ext.app.Controller',
    views: ['testextjs.view.produits.Laboratoire', 'testextjs.view.produits.form.LaboratoireForm'],
    refs: [{
            ref: 'laboratoireproduits',
            selector: 'laboratoireproduits'
        },

        {
            ref: 'laboratoireGrid',
            selector: 'laboratoireproduits gridpanel'
        },
        {
            ref: 'pagingtoolbar',
            selector: 'laboratoireproduits gridpanel pagingtoolbar'
        },
        {ref: 'rechercherButton',
            selector: 'laboratoireproduits #rechercher'

        },
        {ref: 'query',
            selector: 'laboratoireproduits #query'

        },
        {ref: 'laboratoireForm',
            selector: 'laboratoireForm'

        },
        {ref: 'form',
            selector: 'laboratoireForm form'

        },
        {ref: 'btnsave',
            selector: 'laboratoireForm #btnsave'

        },
        {ref: 'btnCancel',
            selector: 'laboratoireForm #btnCancel'

        }



    ],
    init: function (application) {
        this.control({
            'laboratoireproduits gridpanel pagingtoolbar': {
                beforechange: this.doBeforechange
            },
            'laboratoireproduits #rechercher': {
                click: this.doSearch
            },

            'laboratoireproduits gridpanel': {
                viewready: this.doInitStore
            }
            ,
            "laboratoireproduits gridpanel actioncolumn": {
                remove: this.remove,
                editer: this.editer

            },
            'laboratoireproduits #query': {
                specialkey: this.onSpecialKey
            },
            'laboratoireproduits #addBtn': {
                click: this.add
            },
            'laboratoireForm #btnsave': {
                click: this.saveRecord
            },
            'laboratoireForm #btnCancel': {
                click: this.closeWindows
            }

        });
    },
    add: function () {
        var formwin = Ext.create('testextjs.view.produits.form.LaboratoireForm');
        formwin.show();
    },
    closeWindows: function () {
        var me = this;
        me.getLaboratoireForm().destroy();
    },
    saveRecord: function () {
        const me = this;
     const   form = me.getForm();
        if (form.isValid()) {
            let datas = form.getValues();
            var progress = Ext.MessageBox.wait('Veuillez patienter . . .', 'En cours de traitement!');
            Ext.Ajax.request({
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                url: '../api/v1/laboratoireproduits/',
                params: Ext.JSON.encode(datas),
                success: function (response, options) {
                    progress.hide();
                    var result = Ext.JSON.decode(response.responseText, true);
                    if (result.success) {
                        me.closeWindows();
                        me.doSearch(true);
                    } else {
                        /* le message reprend le libellé saisi : affiché en texte, jamais en HTML */
                        Ext.Msg.alert("Message", Ext.String.htmlEncode((result && result.msg) || "L'opération a échoué"));
                    }

                },
                failure: function (response, options) {
                    progress.hide();
                    Ext.Msg.alert("Message", 'server-side failure with status code' + response.status);
                }
            });
        }

    },

    editer: function (view, rowIndex, colIndex, item, e, record, row) {
        var me = this;
        var formwin = Ext.create('testextjs.view.produits.form.LaboratoireForm');
        me.getForm().loadRecord(record);
        formwin.show();

    },

    onSpecialKey: function (field, e, options) {
        if (e.getKey() === e.ENTER) {
            var me = this;
            me.doSearch();
        }
    },
    remove: function (view, rowIndex, colIndex, item, e, record, row) {
        var me = this;
        /* 10/12 : la suppression se confirmait par aucun moyen (un clic = ligne effacee). Confirmation dans l'icone
           (aucune fenetre surgissante) : premier clic « Supprimer ? », second clic la suppression. */
        PrestigeConfirmation.icone(e.getTarget(), 'Supprimer ?', function () {
            var progress = Ext.MessageBox.wait('Veuillez patienter . . .', 'En cours de traitement!');
            Ext.Ajax.request({
                method: 'DELETE',
                headers: {'Content-Type': 'application/json'},
                url: '../api/v1/laboratoireproduits/' + record.get('id'),
                success: function (response, options) {
                    progress.hide();
                    var result = Ext.JSON.decode(response.responseText, true);
                    if (result && result.success) {
                        me.doSearch(true);
                    } else {
                        /* refus explique (ligne rattachee a des produits) ; le libelle est affiche en texte */
                        Ext.Msg.alert("Message", Ext.String.htmlEncode((result && result.msg) || "L'opération a échoué"));
                    }
                },
                failure: function (response, options) {
                    progress.hide();
                    Ext.Msg.alert("Message", 'server-side failure with status code' + response.status);
                }
            });
        });
    },

    doBeforechange: function (page, currentPage) {
        var me = this;
        var myProxy = me.getLaboratoireGrid().getStore().getProxy();
        myProxy.params = {
            query: null


        };
        var query = me.getQuery().getValue();
        myProxy.setExtraParam('query', query);

    },
    doInitStore: function () {
        var me = this;
        /* retour Codex du 10/12 : une confirmation « Supprimer ? » armee ne survit pas a un rechargement de la grille
           (page, recherche) ; sinon elle resterait au-dessus d'une autre ligne et supprimerait la premiere */
        me.getLaboratoireGrid().getStore().on('beforeload', function () {
            Ext.each(Ext.query('.prestige-confirmer-icone'), function (bouton) {
                if (bouton.parentNode) {
                    bouton.parentNode.removeChild(bouton);
                }
            });
        });
        me.doSearch();
    },
    doSearch: function (garderPage) {
        var me = this;
        var query = me.getQuery().getValue();
        /* 09/12 : la recherche repart de la page 1 (lancee depuis la page 2, elle restait en page 2 du nouveau
           resultat) ; le texte reste en parametre pour les pages suivantes. Apres un enregistrement ou une suppression
           (garderPage === true), la page courante est rechargee, comme avant. */
        var store = me.getLaboratoireGrid().getStore();
        store.getProxy().setExtraParam('query', query);
        if (garderPage === true) {
            store.load();
        } else {
            store.loadPage(1);
        }
    }

});