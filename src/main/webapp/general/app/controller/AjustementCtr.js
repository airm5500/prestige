
/* global Ext */

Ext.define('testextjs.controller.AjustementCtr', {
    extend: 'Ext.app.Controller',
    models: [
        'testextjs.model.caisse.Produit',
        'testextjs.model.caisse.ItemAjust'
    ],
    views: [
        'testextjs.view.produits.Ajuster'
    ],
    config: {
        current: null
    },
    refs: [

        {
            ref: 'ajustementview',
            selector: 'doajustementmanager'
        }
        , {
            ref: 'contenu',
            selector: 'doajustementmanager #contenu'
        },

        {
            ref: 'ventevno',
            selector: 'doajustementmanager #contenu panel'
        },
        {
            ref: 'ventevnoPaging',
            selector: 'doajustementmanager #contenu pagingtoolbar'
        },

        {ref: 'vnoproduitCombo',
            selector: 'doajustementmanager #produit'
        },
        {ref: 'vnoqtyField',
            selector: 'doajustementmanager #qtyField'
        },
        {ref: 'commentaire',
            selector: 'doajustementmanager #commentaire'
        },

        {ref: 'vnostockField',
            selector: 'doajustementmanager #stockField'
        }, {ref: 'typeAjustement',
            selector: 'doajustementmanager #typeAjustement'
        },

        {ref: 'vnobtnCloture',
            selector: 'doajustementmanager #contenu [xtype=toolbar] #btnCloture'
        },
        {ref: 'vnobtnGoBack',
            selector: 'doajustementmanager #contenu [xtype=toolbar] #btnGoBack'
        },
        {ref: 'vnogrid',
            selector: 'doajustementmanager #contenu #gridContainer #venteGrid'
        },
        {ref: 'vnoactioncolumn',
            selector: 'doajustementmanager #contenu [xtype=gridpanel] [xtype=actioncolumn]'
        },
        {ref: 'queryField',
            selector: 'doajustementmanager #contenu #gridContainer [xtype=gridpanel] #query'
        },
        {ref: 'vnopagingtoolbar',
            selector: 'doajustementmanager #contenu #gridContainer gridpanel #pagingtoolbar'
        },
        {ref: 'detailGrid',
            selector: 'doajustementmanager #contenu [xtype=gridpanel]'
        },
        {ref: 'pagingtoolbar',
            selector: 'doajustementmanager #contenu [xtype=gridpanel] #pagingtoolbar'
        }

    ],
    init: function () {
        this.control(
                {
                    'doajustementmanager': {
                        render: this.onReady
                    },

                    'doajustementmanager #qtyField': {
                        specialkey: this.onQtySpecialKey
                    },
                    'doajustementmanager #produit': {
                        afterrender: this.produitCmpAfterRender,
                        select: this.produitSelect,
                        specialkey: this.onProduitSpecialKey
                    },
                     'doajustementmanager #typeAjustement': {
                        select: this.onMotifSelect
                    }
                    ,

                    'doajustementmanager #contenu [xtype=gridpanel] pagingtoolbar': {
                        beforechange: this.doBeforechangeVno
                    },
                    'doajustementmanager #contenu [xtype=gridpanel] #btnRecherche': {
                        click: this.refresh
                    },
                    'doajustementmanager #contenu [xtype=gridpanel] #query': {
                        specialkey: this.onSpecialSpecialKey
                    },

                    'doajustementmanager #contenu [xtype=gridpanel] [xtype=actioncolumn]': {
                        click: this.removeItem
                    },

                    'doajustementmanager #contenu [xtype=gridpanel]': {
                        edit: this.onGridEdit
                    },
                    'doajustementmanager #contenu [xtype=toolbar] #btnGoBack': {
                        click: this.goBack
                    },
                    'doajustementmanager #contenu [xtype=toolbar] #btnCloture': {
                        click: this.doCloture
                    }

                });
    },

    onReady: function () {
        var me = this;
        me.current = null;

    },

    produitCmpAfterRender: function (cmp) {
        cmp.focus();
        // Dans une fenetre, l'affichage de celle-ci reprend le focus juste apres : on le
        // repose une fois le rendu termine, sans quoi le curseur n'est nulle part.
        Ext.defer(function () {
            if (cmp && !cmp.isDestroyed) {
                cmp.focus(false, 50);
            }
        }, 300);
    },
     onMotifSelect: function (cmp, record) {
            var me = this;
             me.getVnoqtyField().focus(true, 100);
     },
    /**
     * Renseigne le champ Qte Stock avec le stock de la ZONE choisie.
     *
     * Afficher le stock rayon pendant qu'on ajuste la reserve invite a saisir une quantite
     * fausse : le stock de depart doit etre celui qu'on va reellement corriger.
     */
    /**
     * audit 06 AJ-02 : lots du produit encore en stock dans la liste « Lot » de la ligne. Le lot
     * choisi est diminue en premier a la cloture d'un ajustement negatif ; sans lot, la regle de
     * la vente s'applique. La reserve n'a pas de lots : la liste y est masquee.
     */
    chargerLots: function (familleId) {
        var champ = Ext.ComponentQuery.query('doajustementmanager #lotField')[0];
        if (!champ) {
            return;
        }
        var cboZone = Ext.getCmp('str_ZONE_AJUSTEMENT');
        var surReserve = cboZone && cboZone.getValue() === 'RESERVE';
        champ.clearValue();
        champ.getStore().removeAll();
        champ.setVisible(!surReserve);
        if (surReserve || !familleId) {
            return;
        }
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/ajustement/lots/' + encodeURIComponent(familleId),
            success: function (response) {
                var res = Ext.JSON.decode(response.responseText, true) || {};
                if (!champ.isDestroyed) {
                    champ.getStore().loadData(res.data || []);
                }
            }
        });
    },
    afficherStockZone: function (familleId, stockRayon) {
        var me = this;
        me.chargerLots(familleId);
        var champ = me.getVnostockField();
        if (!champ) {
            return;
        }
        var cboZone = Ext.getCmp('str_ZONE_AJUSTEMENT');
        var surReserve = cboZone && cboZone.getValue() === 'RESERVE';
        if (!surReserve || !familleId) {
            champ.setValue(stockRayon);
            return;
        }
        champ.setValue('...');
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/reserve/stock-reserve/' + encodeURIComponent(familleId),
            success: function (response) {
                var res = Ext.JSON.decode(response.responseText, true) || {};
                champ.setValue(res.int_STOCK_RESERVE || 0);
            },
            failure: function () {
                // Sans reponse, on n'invente pas une valeur : on affiche zero plutot que le
                // stock rayon, qui n'a rien a voir avec la zone ajustee.
                champ.setValue(0);
            }
        });
    },

    produitSelect: function (cmp, record) {
        var me = this;
        var record = cmp.findRecord("lgFAMILLEID" || "intCIP", cmp.getValue());
        if (record) {
            me.afficherStockZone(record.get('lgFAMILLEID'), record.get('intNUMBERAVAILABLE'));
            /* focus directement sur la quantite (produit + qte, produit + qte...) ;
             * le motif reste selectionnable a la souris */
            me.getVnoqtyField().focus(true, 100);
        }
    },

    onProduitSpecialKey: function (field, e) {
        var me = this;
        field.suspendEvents();
        var task = new Ext.util.DelayedTask(function (combo, e) {
            if (e.getKey() === e.ENTER) {
                if (combo.getValue() === null || combo.getValue().trim() === "") {

                } else {
                    var record = combo.findRecord("lgFAMILLEID" || "intCIP", combo.getValue());
                    if (record) {
                        me.afficherStockZone(record.get('lgFAMILLEID'), record.get('intNUMBERAVAILABLE'));
                        me.getVnoqtyField().focus(true, 100);
                    } else {
                        me.checkDouchette(combo);
                    }
                }
            }
            combo.resumeEvents();
        }, this);
        task.delay(10, null, null, arguments);

    },
    checkDouchette(field) {
        /* journal du 16/10 : QR publicitaire (lien internet) refuse sans appel au serveur */
        if (window.PrestigeScan && PrestigeScan.refuserSiLien(field, null)) {
            return;
        }
        var me = this;
        Ext.Ajax.request({
            method: 'GET',
            headers: {'Content-Type': 'application/json'},
            url: '../api/v1/vente/findone/' + encodeURIComponent(field.getValue()),
            success: function (response, options) {
                var result = Ext.JSON.decode(response.responseText, true);
                if (result.success) {
                    var produit = result.data;
                    me.afficherStockZone(produit.lgFAMILLEID, produit.intNUMBERAVAILABLE);
                    me.getVnoqtyField().focus(true, 100);
                } else if (result && result.ambigu && field.doQuery) {
                    /* 17/12/2026 : plusieurs articles portent exactement ce code : aucun ajout silencieux, la liste s'ouvre pour choisir */
                    field.doQuery(field.getRawValue(), false, true);
                } else {
                    field.focus(true, 100);
                }

            }

        });
    },
    onSpecialSpecialKey: function (field, e, options) {
        if (e.getKey() === e.ENTER) {
            var me = this;
            me.refresh();
        }
    },

    onQtySpecialKey: function (field, e, options) {
        if (field.getValue() !== 0) {
            if (e.getKey() === e.ENTER) {
                var me = this;
                var produitCmp = me.getVnoproduitCombo();
                let typeAjustement = me.getTypeAjustement().getValue();
                var record = produitCmp.findRecord("lgFAMILLEID", produitCmp.getValue());
                record = record ? record : produitCmp.findRecord("intCIP", produitCmp.getValue());
                var ajustement = me.getCurrent();
                var ajustementId = null;
                if (ajustement) {
                    ajustementId = ajustement.lgAJUSTEMENTID;
                }
                var url = ajustement ? '../api/v1/ajustement/add/item' : '../api/v1/ajustement/creeation';
                if (record) {
                    var commentaire = me.getCommentaire().getValue();
                    var qte = parseInt(field.getValue(), 10);
                    // Validateur du 06/12 (A3, A5) : le champ est un texte, « 0 » ou des lettres partaient au
                    // serveur sans rien dire a l'ecran. Une quantite non nulle est exigee.
                    // Retour Codex du 06/12 : un entier avec son signe ou des zeros en tete (« +2 », « 05 ») reste
                    // accepte, comme avant ; seuls 0, le vide et ce qui n'est pas un entier sont refuses.
                    if (!/^[+-]?\d+$/.test(String(field.getValue() === null ? '' : field.getValue()).trim()) || isNaN(qte) || qte === 0) {
                        Ext.MessageBox.show({
                            title: 'Quantité invalide',
                            msg: 'Saisissez une quantité entière différente de 0 : positive pour ajouter au stock,'
                                    + ' négative pour en retirer.',
                            buttons: Ext.MessageBox.OK,
                            width: 460,
                            fn: function () {
                                field.focus(true, 50);
                            }
                        });
                        return;
                    }
                    // Zone RAYON (validateur du 06/12, A8 a A10) : meme controle que pour la reserve, un retrait
                    // superieur au stock rendait le stock negatif a la cloture.
                    var cboZoneRayon = Ext.getCmp('str_ZONE_AJUSTEMENT');
                    if (!cboZoneRayon || cboZoneRayon.getValue() !== 'RESERVE') {
                        var stockRayon = parseInt(me.getVnostockField().getValue(), 10);
                        if (!isNaN(stockRayon) && (stockRayon + qte) < 0) {
                            Ext.MessageBox.show({
                                title: 'Stock insuffisant',
                                msg: 'Le stock de ce produit est de <b>' + stockRayon
                                        + '</b> : il ne permet pas de retirer <b>' + Math.abs(qte)
                                        + '</b> unite(s).<br>Corrigez la quantite avant d\'ajouter le produit.',
                                buttons: Ext.MessageBox.OK,
                                width: 460,
                                fn: function () {
                                    field.focus(true, 50);
                                }
                            });
                            return;
                        }
                    }
                    // Zone RESERVE : on refuse DES L'AJOUT une quantite qui rendrait le stock
                    // reserve negatif. Sans ce controle, la ligne descendait dans le tableau, la
                    // cloture partait, et la ligne etait refusee en silence cote serveur : on ne
                    // voyait aucune trace de ce qui n'avait pas ete applique.
                    var cboZoneCtrl = Ext.getCmp('str_ZONE_AJUSTEMENT');
                    if (cboZoneCtrl && cboZoneCtrl.getValue() === 'RESERVE') {
                        var stockZone = parseInt(me.getVnostockField().getValue(), 10);
                        if (!isNaN(stockZone) && !isNaN(qte) && (stockZone + qte) < 0) {
                            // Largeur explicite : la boite ne s'elargit pas seule et le message
                            // passait sous le bouton.
                            Ext.MessageBox.show({
                                title: 'Stock reserve insuffisant',
                                msg: 'Le stock reserve de ce produit est de <b>' + stockZone
                                        + '</b> : il ne permet pas de retirer <b>' + Math.abs(qte)
                                        + '</b> unite(s).<br>Corrigez la quantite avant d\'ajouter '
                                        + 'le produit.',
                                buttons: Ext.MessageBox.OK,
                                width: 460,
                                fn: function () {
                                    field.focus(true, 50);
                                }
                            });
                            return;
                        }
                    }
                    // Zone ciblee : n'est prise en compte qu'a la creation de l'ajustement,
                    // elle vaut ensuite pour toutes ses lignes.
                    var cboZone = Ext.getCmp('str_ZONE_AJUSTEMENT');
                    var params = {
                        "refParent": ajustementId,
                        "value": qte,
                        "description": commentaire,
                        "refTwo": record.get('lgFAMILLEID'),
                        "valueTwo": record.get('intNUMBERAVAILABLE'),
                        "valueFour": typeAjustement,
                        "lotId": me.lotChoisi(),
                        "zone": (cboZone && cboZone.getValue()) ? cboZone.getValue() : 'RAYON'
                    };
                    me.addAjustement(params, url, field, produitCmp);
                }
            }
        }
    },
    refresh: function () {
        var me = this;
        var ajustement = me.getCurrent();
        var ajustementId = null;
        if (ajustement) {
            ajustementId = ajustement.lgAJUSTEMENTID;
        }
        var query = me.getQueryField().getValue();
        var grid = me.getVnogrid();
        grid.getStore()
                .load({
                    params: {
                        ajustementId: ajustementId,
                        query: query

                    },
                    callback: function (records, operation, successful) {
                        me.getVnoproduitCombo()
                                .focus(true, 100);
                    }
                });

    },
    addAjustement: function (params, url, field, comboxProduit) {
        var me = this;
        var progress = Ext.MessageBox.wait('Veuillez patienter . . .', 'En cours de traitement!');
        Ext.Ajax.request({
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            url: url,
            params: Ext.JSON.encode(params),
            success: function (response, options) {
                progress.hide();
                var result = Ext.JSON.decode(response.responseText, true);
                if (result && result.success) {
                    me.getVnostockField().setValue(0);
                    me.current = result.data;
                    field.setValue(1);
                    comboxProduit.clearValue();
                    me.chargerLots(null);
                    me.refresh();
                } else {
                    // validateur du 06/12 (A5) : un refus du serveur n'etait pas affiche
                    Ext.MessageBox.show({
                        title: 'Produit non ajouté',
                        msg: Ext.String.htmlEncode((result && result.msg) || 'L\'opération a échoué.'),
                        buttons: Ext.MessageBox.OK,
                        width: 460,
                        fn: function () {
                            field.focus(true, 50);
                        }
                    });
                }
            },
            failure: function (response, options) {
                progress.hide();
                Ext.Msg.alert("Message", 'server-side failure with status code' + response.status);
            }
        });
    },
    lotChoisi: function () {
        var champ = Ext.ComponentQuery.query('doajustementmanager #lotField')[0];
        return champ && champ.isVisible() && champ.getValue() ? champ.getValue() : null;
    },
    doBeforechangeVno: function (page, currentPage) {
        var me = this;
        var myProxy = me.getVnogrid().getStore().getProxy();
        var ajustement = me.getCurrent();

        var ajustementId = null;
        if (ajustement) {
            ajustementId = ajustement.lgAJUSTEMENTID;
        }
        var query = me.getQueryField().getValue();
        myProxy.params = {
            ajustementId: ajustementId,
            query: query

        };
        myProxy.setExtraParam('ajustementId', ajustementId);
        myProxy.setExtraParam('query', query);

    },

    doSearch: function () {
        var me = this;
        me.refresh();
    },
    removeItem: function (grid, rowIndex, colIndex) {
        var me = this;
        var record = grid.getStore().getAt(colIndex);
        var progress = Ext.MessageBox.wait('Veuillez patienter . . .', 'En cours de traitement!');
        Ext.Ajax.request({
            method: 'DELETE',
            headers: {'Content-Type': 'application/json'},
            url: '../api/v1/ajustement/item/' + record.get('lgAJUSTEMENTDETAILID'),
            success: function (response, options) {
                progress.hide();
                var result = Ext.JSON.decode(response.responseText, true);
                if (result.success) {
                    me.getVnoproduitCombo()
                            .focus(true, 100);

                    me.refresh();
                }
            },
            failure: function (response, options) {
                progress.hide();
                Ext.Msg.alert("Message", 'server-side failure with status code' + response.status);
            }
        });
    }
    ,

    updateventeOnAjustementgrid: function (editor, e, url, params) {
        var me = this;
        var progress = Ext.MessageBox.wait('Veuillez patienter . . .', 'En cours de traitement!');
        Ext.Ajax.request({
            method: 'PUT',
            headers: {'Content-Type': 'application/json'},
            url: url,
            params: Ext.JSON.encode(params),
            success: function (response, options) {
                progress.hide();
                e.record.commit();
                var result = Ext.JSON.decode(response.responseText, true);
                if (result.success) {
                    me.current = result.data;
                } else {
                    Ext.MessageBox.show({
                        title: 'Message d\'erreur',
                        width: 320,
                        msg: result.msg,
                        buttons: Ext.MessageBox.OK,
                        icon: Ext.MessageBox.ERROR,
                        fn: function (buttonId) {
                            if (buttonId === "ok") {

                            }
                        }
                    });
                }
                me.refresh();

            },
            failure: function (response, options) {
                progress.hide();
                editor.cancelEdit();
                e.record.commit();
                Ext.Msg.alert("Message", "L'opération a échoué " + response.status);
            }

        });
    },
    onGridEdit: function (editor, e) {
        var params = {};
        var me = this;
        var record = e.record;
        var url = '../api/v1/ajustement/item/' + record.get('lgAJUSTEMENTDETAILID');

        if (e.field === 'intNUMBER') {
            // Zone RESERVE : une quantite negative est permise, mais dans la limite du stock
            // reserve de depart. Au-dela, la cloture refuserait la ligne et le stock ne bougerait
            // pas : autant le dire ici, tant que la correction est facile.
            var cboZoneEdit = Ext.getCmp('str_ZONE_AJUSTEMENT');
            if (cboZoneEdit && cboZoneEdit.getValue() === 'RESERVE') {
                var depart = parseInt(record.get('intNUMBERCURRENTSTOCK'), 10);
                var nouvelle = parseInt(record.get('intNUMBER'), 10);
                if (!isNaN(depart) && !isNaN(nouvelle) && (depart + nouvelle) < 0) {
                    Ext.MessageBox.show({
                        title: 'Stock reserve insuffisant',
                        msg: 'Le stock reserve de ce produit est de <b>' + depart
                                + '</b> : il ne permet pas de retirer <b>' + Math.abs(nouvelle)
                                + '</b> unite(s).<br>La quantite precedente est retablie.',
                        buttons: Ext.MessageBox.OK,
                        width: 460
                    });
                    record.reject();
                    return;
                }
            }
            params = {
                "ref": record.get('lgAJUSTEMENTDETAILID'),
                "value": record.get('intNUMBER'),
                "valueTwo": record.get('intNUMBERCURRENTSTOCK')
            };
            me.updateventeOnAjustementgrid(editor, e, url, params);
        }


    },
    removeAjustemement: function () {
        var me = this, current = me.getCurrent();
        if (current) {
            Ext.Ajax.request({
                headers: {'Content-Type': 'application/json'},
                method: 'DELETE',
                url: '../api/v1/ajustement/' + current.lgAJUSTEMENTID,
                success: function (response, options) {
                }

            });
        }
        me.goBack();
    },
    /**
     * Retour : ferme la fenetre si la vue y est posee, sinon revient a la liste.
     *
     * Le repli sur l'ancien comportement protege les autres points d'entree eventuels : si la vue
     * n'est pas dans une fenetre, on ne doit pas laisser l'utilisateur bloque.
     */
    goBack: function (btn) {
        var vue = Ext.ComponentQuery.query('doajustementmanager')[0];
        var win = vue && vue.up ? vue.up('window') : null;
        if (!win && btn && btn.up) {
            win = btn.up('window');
        }
        if (win) {
            // La liste est rechargee par l'ecouteur de fermeture pose a l'ouverture.
            win.close();
            return;
        }
        testextjs.app.getController('App').onLoadNewComponentWithDataSource('ajustementmanager', "", "", "");
    },

    onPrintPdf: function (id) {
        var url = '../webservices/stockmanagement/ajustementmanagement/ws_generate_pdf.jsp?lg_AJUSTEMENT_ID=' + id;
        window.open(url);
    },

    clotureAjustement: function () {
        var me = this;
        var ajustement = me.getCurrent();
        var commentaire = me.getCommentaire().getValue();
        var ajustementId = null;
        if (ajustement) {
            ajustementId = ajustement.lgAJUSTEMENTID;
            var params = {
                "description": commentaire
            };

            var url = '../api/v1/ajustement/' + ajustementId;
            var progress = Ext.MessageBox.wait('Veuillez patienter . . .', 'En cours de traitement!');
            Ext.Ajax.request({
                method: 'PUT',
                headers: {'Content-Type': 'application/json'},
                url: url,
                params: Ext.JSON.encode(params),
                success: function (response, options) {
                    var result = Ext.JSON.decode(response.responseText, true);
                    progress.hide();
                    if (result.success) {
                        // Des lignes ont pu etre refusees faute de stock : on le dit AVANT de
                        // proposer l'impression, sinon la cloture passerait pour un succes complet.
                        // Validateur du 06/12 (A10b) : Ext.MessageBox est une boite unique ; l'alerte etait
                        // aussitot remplacee par la question d'impression et les refus n'etaient jamais lus.
                        // La question d'impression vient donc apres la fermeture de l'alerte.
                        var proposerImpression = function () {
                        Ext.MessageBox.show({
                            title: 'Impression',
                            msg: 'Voulez-vous imprimer ?',
                            buttons: Ext.MessageBox.YESNO,
                            fn: function (button) {
                                if ('yes' == button)
                                {
                                    me.onPrintPdf(ajustementId);
                                    me.goBack();
                                } else {
                                    me.goBack();
                                }

                            },
                            icon: Ext.MessageBox.QUESTION
                        });
                        };
                        if (result.avecRefus) {
                            Ext.MessageBox.show({
                                title: 'Cloture partielle',
                                msg: result.msg,
                                width: 520,
                                buttons: Ext.MessageBox.OK,
                                icon: Ext.MessageBox.WARNING,
                                fn: proposerImpression
                            });
                        } else {
                            proposerImpression();
                        }
                    } else {
                        Ext.MessageBox.show({
                            title: 'Message d\'erreur',
                            width: 320,
                            msg: result.msg,
                            buttons: Ext.MessageBox.OK,
                            icon: Ext.MessageBox.ERROR,
                            fn: function (buttonId) {
                                if (buttonId === "ok") {

                                }
                            }
                        });
                    }

                },
                failure: function (response, options) {
                    progress.hide();
                    Ext.Msg.alert("Message", 'server-side failure with status code' + response.status);
                }

            });
        }
    },
    doCloture: function () {
        var me = this;
        me.clotureAjustement();
    }
}
);