/* global Ext */

Ext.define('testextjs.controller.ArticleInvendusCtr', {
    extend: 'Ext.app.Controller',
    views: ['testextjs.view.produits.ArticlesInvendus'],
    refs: [{
            ref: 'stockmort',
            selector: 'stockmort'
        },

        {
            ref: 'unitesGrid',
            selector: 'stockmort #grilleInvendus'
        },
        {
            ref: 'pagingtoolbar',
            selector: 'stockmort #grilleInvendus pagingtoolbar'
        }

        , {
            ref: 'dtStart',
            selector: 'stockmort #dtStart'
        }, {
            ref: 'dtEnd',
            selector: 'stockmort #dtEnd'
        },

        {
            ref: 'rayons',
            selector: 'stockmort #rayons'
        },
        {
            ref: 'grossiste',
            selector: 'stockmort #grossiste'
        },

        {
            ref: 'query',
            selector: 'stockmort #query'
        },
        {
            ref: 'codeFamile',
            selector: 'stockmort #codeFamile'
        },
        {
            ref: 'stock',
            selector: 'stockmort #stock'
        },
        {
            ref: 'stockFiltre',
            selector: 'stockmort #stockFiltre'
        },
        {
            ref: 'nombreMois',
            selector: 'stockmort #nombreMois'
        }



    ],
    init: function (application) {
        this.control({
            'stockmort #btnExportExcel': {
                click: this.onExportExcel
            },
            'stockmort #btnExportCsv': {
                click: this.onExportCsv
            },
            'stockmort #btnCreateInventaire': {
                click: this.onCreateInventaire
            },
            'stockmort #btnDesactiverInvendus': {
                click: this.onDesactiver
            },
            'stockmort #btnAnnulerDesactivation': {
                click: this.onAnnulerDesactivation
            },
            'stockmort #grilleInvendus pagingtoolbar': {
                beforechange: this.doBeforechange
            },
            'stockmort #rechercher': {
                click: this.doSearch
            },
            'stockmort #imprimer': {
                click: this.onPdfClick
            },
            'stockmort #rayons': {
                select: this.doSearch
            }, 'stockmort #codeFamile': {
                select: this.doSearch
            },

            'stockmort #grossiste': {
                select: this.doSearch
            },
            'stockmort #query': {
                specialkey: this.onQuery
            }, 'stockmort #stock': {
                specialkey: this.onQuery
            }, 'stockmort #nombreMois': {
                specialkey: this.onQuery
            },
            'stockmort #stockFiltre': {
                select: this.onFilterSelect
            },
            'stockmort #grilleInvendus': {
                viewready: this.doInitStore
            }, 'stockmort #suggestion': {
                click: this.onSuggere
            }

        });
    },
    onQuery: function (field, e, options) {
        if (e.getKey() === e.ENTER) {
            var me = this;
            me.doSearch();
        }
    },
    onSuggere: function () {
        var me = this;
        var dtStart = me.getDtStart().getSubmitValue();
        var dtEnd = me.getDtEnd().getSubmitValue();
        var codeRayon = me.getRayons().getValue();
        var codeGrossiste = me.getGrossiste().getValue(),
                codeFamile = me.getCodeFamile().getValue();
        var query = me.getQuery().getValue();
        var stock = me.getStock().getValue();
        var stockFiltre = me.getStockFiltre().getValue();
        var progress = Ext.MessageBox.wait('Veuillez patienter . . .', 'En cours de traitement!');
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/datareporting/suggestion',
            params: {
                dtStart: dtStart,
                dtEnd: dtEnd,
                query: query,
                codeRayon: codeRayon,
                codeGrossiste: codeGrossiste,
                stockFiltre: stockFiltre,
                stock: stock,
                codeFamile: codeFamile
            },
            timeout: 2400000,
            success: function (response, options) {
                progress.hide();
                var result = Ext.JSON.decode(response.responseText, true);
                if (result.success) {
                    Ext.Msg.alert("Message", 'Produits pris en compte ' + result.count);
                }
            },
            failure: function (response, options) {
                progress.hide();
                Ext.Msg.alert("Message", 'Erreur !!' + response.status);
            }

        });


    },

    onPdfClick: function () {
        var me = this;
        var dtStart = me.getDtStart().getSubmitValue();
        var dtEnd = me.getDtEnd().getSubmitValue();
        var codeRayon = me.getRayons().getValue();
        var codeGrossiste = me.getGrossiste().getValue(),
                codeFamile = me.getCodeFamile().getValue();
        var query = me.getQuery().getValue();
        var stock = me.getStock().getValue();
        var stockFiltre = me.getStockFiltre().getValue();
        if (codeFamile == null) {
            codeFamile = '';
        }
        if (codeRayon == null) {
            codeRayon = '';
        }

        if (codeGrossiste == null) {
            codeGrossiste = '';
        }
        if (stockFiltre == null) {
            stockFiltre = 'ALL';
        }
        var query = me.getQuery().getValue();
        // Le nombre de mois accompagne l'impression : sans lui le document ne porterait pas la
        // meme selection que la liste affichee.
        var nombreMois = me.getNombreMois().getValue() || 0;
        var linkUrl = '../DataReportingServlet?mode=ARTICLES_NON_VENDUES&dtStart=' + dtStart + '&dtEnd=' + dtEnd
                + '&codeGrossiste=' + codeGrossiste + '&codeRayon=' + codeRayon + '&query=' + query
                + '&codeFamile=' + codeFamile + '&query=' + query + '&stock=' + stock + '&stockFiltre=' + stockFiltre
                + '&nombreMois=' + nombreMois;
        window.open(linkUrl);
    },

    doBeforechange: function (page, currentPage) {
        var me = this;
        var myProxy = me.getUnitesGrid().getStore().getProxy();
        myProxy.params = {
            dtEnd: null,
            dtStart: null,
            query: null,
            codeGrossiste: null,
            codeRayon: null,
            codeFamile: null,
            stock: 0,
            stockFiltre: null,
            nombreMois: 0

        };
        var codeRayon = me.getRayons().getValue();
        var codeGrossiste = me.getGrossiste().getValue();
        var query = me.getQuery().getValue(),
                codeFamile = me.getCodeFamile().getValue();
        var stock = me.getStock().getValue();
        var stockFiltre = me.getStockFiltre().getValue();
        myProxy.setExtraParam('stockFiltre', stockFiltre);
        myProxy.setExtraParam('stock', stock);
        myProxy.setExtraParam('codeFamile', codeFamile);
        myProxy.setExtraParam('codeRayon', codeRayon);
        myProxy.setExtraParam('codeGrossiste', codeGrossiste);
        myProxy.setExtraParam('query', query);
        myProxy.setExtraParam('dtEnd', me.getDtEnd().getSubmitValue());
        myProxy.setExtraParam('dtStart', me.getDtStart().getSubmitValue());
        myProxy.setExtraParam('nombreMois', me.getNombreMois().getValue() || 0);
    },
    /* plan du 17/12, point 5 : les deux boutons ne paraissent que si le serveur accepte (administrateur,
       officine principale) */
    droitDesactivation: function () {
        var vue = this.getStockmort ? this.getStockmort() : Ext.ComponentQuery.query('stockmort')[0];
        Ext.Ajax.request({
            url: '../api/v1/invendus-desactivation/lots', method: 'GET',
            success: function (r) {
                var o = Ext.JSON.decode(r.responseText, true) || {};
                if (o.success && vue && !vue.isDestroyed) {
                    vue.down('#btnDesactiverInvendus').show();
                    vue.down('#btnAnnulerDesactivation').show();
                }
            }
        });
    },

    filtresDesactivation: function () {
        var p = this.buildFiltersParams(), r = {};
        p.nombreMois = this.getNombreMois().getValue();
        /* memes filtres que la liste ; une valeur vide n'est pas envoyee (nombres et filtre de stock lus cote serveur) */
        Ext.Object.each(p, function (k, v) {
            if (v !== null && v !== undefined && v !== '') {
                r[k] = v;
            }
        });
        return r;
    },

    onDesactiver: function (btn) {
        var me = this;
        if (btn.prestigeConfirmation) {
            PrestigeConfirmation.bouton(btn, null, btn.actionDesactiver || Ext.emptyFn);
            return;
        }
        if (btn.enCours) {
            return;
        }
        btn.enCours = true;
        var filtres = me.filtresDesactivation();
        Ext.Ajax.request({
            url: '../api/v1/invendus-desactivation/apercu', method: 'GET', params: filtres, timeout: 2400000,
            callback: function () {
                btn.enCours = false;
            },
            success: function (r) {
                var o = Ext.JSON.decode(r.responseText, true) || {};
                if (!o.success) {
                    PrestigeToast.afficher(o.msg || 'Lecture impossible', {niveau: 'erreur'});
                    return;
                }
                if (!o.aDesactiver) {
                    PrestigeToast.afficher('Aucun produit à stock nul dans cette recherche'
                            + (o.avecStock ? ' (' + o.avecStock + ' avec stock, gardés)' : '') + '.', {niveau: 'info'});
                    return;
                }
                btn.actionDesactiver = function () {
                    btn.setDisabled(true);
                    Ext.Ajax.request({
                        url: '../api/v1/invendus-desactivation/desactiver?' + Ext.Object.toQueryString(Ext.apply({attendu: o.aDesactiver}, filtres)),
                        method: 'POST', timeout: 2400000,
                        callback: function () {
                            btn.setDisabled(false);
                        },
                        success: function (rep) {
                            var x = Ext.JSON.decode(rep.responseText, true) || {};
                            PrestigeToast.afficher(x.msg || (x.success ? 'Fait.' : 'Désactivation impossible'), {niveau: x.success ? 'ok' : 'erreur'});
                            if (x.success) {
                                me.doSearch();
                            }
                        },
                        failure: function (rep) {
                            PrestigeToast.afficher('Désactivation impossible (' + rep.status + ')', {niveau: 'erreur'});
                        }
                    });
                };
                PrestigeConfirmation.bouton(btn, o.question, btn.actionDesactiver);
            },
            failure: function (r) {
                PrestigeToast.afficher('Lecture impossible (' + r.status + ')', {niveau: 'erreur'});
            }
        });
    },

    /* liste des desactivations sous le bouton ; un clic arme la ligne, un second clic annule (pas de fenetre) */
    onAnnulerDesactivation: function (btn) {
        var me = this;
        Ext.Ajax.request({
            url: '../api/v1/invendus-desactivation/lots', method: 'GET',
            success: function (r) {
                var o = Ext.JSON.decode(r.responseText, true) || {};
                if (!o.success) {
                    PrestigeToast.afficher(o.msg || 'Lecture impossible', {niveau: 'erreur'});
                    return;
                }
                if (!o.data || !o.data.length) {
                    PrestigeToast.afficher('Aucune désactivation faite depuis cet écran.', {niveau: 'info'});
                    return;
                }
                var arme = null, menu, items = [{xtype: 'component', cls: 'invendus-lots-titre', html: 'Désactivations',
                        style: 'padding:6px 10px;font-weight:bold;color:#1a3d6d;border-bottom:1px solid #d0d7e2'}];
                Ext.Array.each(o.data, function (l) {
                    var libelle = l.date + ' · ' + l.desactives + ' désactivé' + (l.desactives > 1 ? 's' : '') + ' · ' + l.par
                            + (l.poste ? ' · ' + l.poste : '')
                            + (l.annuleLe ? ' · annulée le ' + l.annuleLe + (l.annulePar ? ' par ' + l.annulePar : '') + (l.annulePoste ? ' (' + l.annulePoste + ')' : '') : (l.encoreDesactives !== l.desactives ? ' · ' + l.encoreDesactives + ' encore désactivé(s)' : ''));
                    items.push({text: Ext.String.htmlEncode(libelle), cls: 'invendus-lot', lot: l, disabled: !!l.annuleLe || !l.encoreDesactives,
                        tooltip: Ext.String.htmlEncode(l.filtres), hideOnClick: false,
                        handler: function (item) {
                            if (arme !== item) {
                                if (arme) {
                                    arme.setText(arme.libelle);
                                    arme.getEl().setStyle({background: '', color: ''});
                                    arme.getEl().select('.x-menu-item-text').setStyle('color', '');
                                }
                                arme = item;
                                item.libelle = item.text;
                                item.arme = Date.now();
                                item.setText('Confirmer : réactiver ' + l.encoreDesactives + ' produit' + (l.encoreDesactives > 1 ? 's' : '') + ' ?');
                                item.getEl().setStyle({background: '#c0392b'});
                                item.getEl().select('.x-menu-item-text').setStyle('color', '#fff');
                                return;
                            }
                            if (Date.now() - item.arme < 400) {
                                return;
                            }
                            menu.hide();
                            Ext.Ajax.request({
                                url: '../api/v1/invendus-desactivation/lots/' + encodeURIComponent(l.id) + '/annuler', method: 'POST',
                                timeout: 2400000,
                                success: function (rep) {
                                    var x = Ext.JSON.decode(rep.responseText, true) || {};
                                    PrestigeToast.afficher(x.msg || (x.success ? 'Fait.' : 'Annulation impossible'), {niveau: x.success ? 'ok' : 'erreur'});
                                    if (x.success) {
                                        me.doSearch();
                                    }
                                },
                                failure: function (rep) {
                                    PrestigeToast.afficher('Annulation impossible (' + rep.status + ')', {niveau: 'erreur'});
                                }
                            });
                        }});
                });
                menu = Ext.create('Ext.menu.Menu', {itemId: 'invendusLots', cls: 'invendus-lots', plain: true, minWidth: 360, maxHeight: 360, items: items,
                    listeners: {hide: function (m) {
                            Ext.defer(function () {
                                m.destroy();
                            }, 10);
                        }}});
                menu.showBy(btn, 'tr-br?');
            }
        });
    },

    doInitStore: function () {
        var me = this;
        me.doSearch();
        me.droitDesactivation();
    },
    onFilterSelect: function () {
        var me = this;
        me.getStock().focus(40, true);
    },
    doSearch: function () {
        var me = this;
        var nombreMois = me.getNombreMois().getValue() || 0;
        // La periode Du/Au reste la periode PRINCIPALE : elle determine la liste des invendus.
        // Le nombre de mois ne la remplace plus par "aujourd'hui moins N mois" - il affine
        // ensuite cette liste, produit par produit, a partir de la derniere entree de chacun.
        var codeRayon = me.getRayons().getValue();
        var codeGrossiste = me.getGrossiste().getValue();
        var query = me.getQuery().getValue(),
                codeFamile = me.getCodeFamile().getValue();
        var stock = me.getStock().getValue();
        var stockFiltre = me.getStockFiltre().getValue();
        var dtStart = me.getDtStart().getSubmitValue();
        var dtEnd = me.getDtEnd().getSubmitValue();
        if (Ext.isEmpty(dtStart) || Ext.isEmpty(dtEnd)) {
            return;
        }
        me.getUnitesGrid().getStore().load({
            params: {
                dtStart: dtStart,
                dtEnd: dtEnd,
                query: query,
                codeRayon: codeRayon,
                codeGrossiste: codeGrossiste,
                stockFiltre: stockFiltre,
                stock: stock,
                codeFamile: codeFamile,
                nombreMois: nombreMois

            }
        });
    },
    buildFiltersParams: function () {
    var me = this;
    return {
        dtStart: me.getDtStart().getSubmitValue(),
        dtEnd: me.getDtEnd().getSubmitValue(),
        query: me.getQuery().getValue(),
        codeRayon: me.getRayons().getValue(),
        codeGrossiste: me.getGrossiste().getValue(),
        stockFiltre: me.getStockFiltre().getValue(),
        stock: me.getStock().getValue(),
        codeFamile: me.getCodeFamile().getValue()
    };
},

/* retours du 13/10 (point 8) : l'export peut prendre du temps sur un gros catalogue ; le bouton le montre (roue,
   secondes ecoulees, barre en haut de l'ecran) et dit quand le fichier est pret */
onExportExcel: function (bouton) {
    var qs = Ext.Object.toQueryString(this.buildFiltersParams());
    PrestigeChargement.telecharger(bouton, '../api/v1/datareporting/articleInvendus/excel?' + qs, 'Préparation de l\'export', 'articles_invendus.xls');
},

onExportCsv: function (bouton) {
    var qs = Ext.Object.toQueryString(this.buildFiltersParams());
    PrestigeChargement.telecharger(bouton, '../api/v1/datareporting/articleInvendus/csv?' + qs, 'Préparation de l\'export', 'articles_invendus.csv');
},

onCreateInventaire: function () {
    var me = this,
        params = me.buildFiltersParams(),
        progress = Ext.MessageBox.wait('Veuillez patienter . . .', 'En cours de traitement!');

    Ext.Ajax.request({
        url: '../api/v1/datareporting/articleInvendus/create-inventaire',
        method: 'GET',
        params: params,
        timeout: 2400000,
        success: function (response) {
            progress.hide();
            var result = Ext.JSON.decode(response.responseText, true);
            Ext.MessageBox.show({
                title: 'Message',
                width: 320,
                msg: 'Nombre de produits en compte : ' + result.count,
                buttons: Ext.MessageBox.OK,
                icon: Ext.MessageBox.INFO
            });
        },
        failure: function () {
            progress.hide();
            Ext.MessageBox.show({
                title: 'Message d\'erreur',
                width: 320,
                msg: "L'opération n'a pas abouti",
                buttons: Ext.MessageBox.OK,
                icon: Ext.MessageBox.ERROR
            });
        }
    });
}


});