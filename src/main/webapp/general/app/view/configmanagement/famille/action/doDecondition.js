var winDeconditionOuverte = null;
/* global Ext */

var url_services_transaction_famille = '../webservices/sm_user/famille/ws_transaction.jsp?mode=';

var Oview;
var Omode;
var Me;
var ref;
var lg_FAMILLE_PARENT_ID;
var int_NUMBERDETAIL;
var type;

Ext.define('testextjs.view.configmanagement.famille.action.doDecondition', {
    extend: 'Ext.window.Window',
    xtype: 'doDecondition',
    id: 'doDeconditionID',
    requires: [
        'Ext.form.*',
        'Ext.window.Window',
        'testextjs.view.commandemanagement.bonlivraison.*'
    ],
    config: {
        odatasource: '',
        parentview: '',
        mode: '',
        titre: '',
        type: ''
    },
    initComponent: function () {

        Oview = this.getParentview();
        Omode = this.getMode();
        type = this.getType();

        Me = this;
        var itemsPerPage = 20;
        str_DESCRIPTION = new Ext.form.field.Display(
                {
                    xtype: 'displayfield',
                    fieldLabel: 'Designation:',
                    name: 'str_DESCRIPTION',
                    id: 'str_DESCRIPTION',
                    fieldStyle: "color:blue;",
                    margin: '0 15 0 0',
                    flex: 0.7

                });

        int_CIP = new Ext.form.field.Display(
                {
                    xtype: 'displayfield',
                    fieldLabel: 'CIP:',
                    name: 'int_CIP',
                    id: 'int_CIP',
                    fieldStyle: "color:blue;",
                    margin: '0 15 0 0',
                    flex: 0.7

                });

        int_QUANTITY = new Ext.form.field.Display(
                {
                    xtype: 'displayfield',
                    fieldLabel: 'Quantité détail total',
                    name: 'intQUANTITY',
                    id: 'intQUANTITY',
                    fieldStyle: "color:blue;",
                    margin: '0 15 0 0',
                    value: 0,
                    flex: 0.7,
                    listeners: {
                        afterrender: function (field) { // a decommenter apres les tests
                            var int_NUMBER_AVAILABLE = (Ext.getCmp('int_NUMBER_AVAILABLE').getValue());
                            Me.DisplayQuantity(int_NUMBER_AVAILABLE, int_NUMBERDETAIL);
                        }
                    }

                });

        int_NUMBER = new Ext.form.field.Display(
                {
                    xtype: 'displayfield',
                    fieldLabel: 'Stock detail actuel:',
                    name: 'int_NUMBER',
                    id: 'int_NUMBER',
                    fieldStyle: "color:blue;",
                    margin: '0 15 0 0',
                    flex: 0.7,
                    listeners: {
                        afterrender: function (field) { // a decommenter apres les tests
                            Ext.getCmp('int_NUMBER_AVAILABLE').focus();
                        }
                    }

                });

        var form = new Ext.form.Panel({
            bodyPadding: 10,
            fieldDefaults: {
                labelAlign: 'right',
                labelWidth: 115,
                msgTarget: 'side'
            },
            items: [{
                    xtype: 'fieldset',
                    title: 'Information sur l\'article à détailler',
                    defaultType: 'textfield',
                    defaults: {
                        anchor: '100%'
                    },
                    items: [
                        int_CIP,
                        str_DESCRIPTION,
                        {
                            fieldLabel: 'Nombre de boites à detailler',
                            emptyText: 'Nombre de boites à detailler',
                            name: 'int_NUMBER_AVAILABLE',
                            id: 'int_NUMBER_AVAILABLE',
                            enableKeyEvents: true,
                            value: 1,
                            listeners: {
//                                change: function() {
                                change: function (field) {
//                                    var int_NUMBER_AVAILABLE = (Ext.getCmp('int_NUMBER_AVAILABLE').getValue());
                                    Me.DisplayQuantity(field.getValue(), int_NUMBERDETAIL);
                                    /* un refus affiche s'efface des que le nombre est corrige */
                                    var w = field.up('window');
                                    /* seulement si le nombre differe de celui envoye : ExtJS peut emettre « change »
                                       en differe, apres la reponse, sans que l'utilisateur ait rien corrige */
                                    if (w && !w.operationFaite && String(field.getValue()) !== String(w.valeurEnvoyee)) {
                                        Me.afficherMessage(null);
                                    }
                                }



                            }
                        },
                        int_QUANTITY,
                        int_NUMBER
                    ]
                }, {
                    /* option a (decision du 06/12) : reussite ou refus s'affichent ici, jamais dans une boite de message */
                    xtype: 'displayfield',
                    id: 'decoMessage',
                    hidden: true,
                    hideLabel: true,
                    fieldStyle: 'font-weight:bold;white-space:normal;',
                    margin: '4 0 0 0'
                }
            ]
        });



        //Initialisation des valeur 


        if (Omode === "deconditionarticle") {
            // alert("type " + type);
            lg_FAMILLE_PARENT_ID = this.getOdatasource().lg_FAMILLE_ID;
            ref = this.getOdatasource().lg_FAMILLE_DECONDITION_ID;
            // alert("ref "+ref + " Omode "+Omode);
            int_NUMBERDETAIL = this.getOdatasource().int_NUMBERDETAIL;

//            alert('lg_FAMILLE_PARENT_ID '+lg_FAMILLE_PARENT_ID + " lg_FAMILLE_DECONDITION_ID "+ref);

//            Ext.getCmp('str_DESCRIPTION').setValue(this.getOdatasource().str_DESCRIPTION_DECONDITION);
            Ext.getCmp('str_DESCRIPTION').setValue(this.getOdatasource().str_DESCRIPTION);
            Ext.getCmp('int_NUMBER').setValue(this.getOdatasource().int_NUMBER_AVAILABLE_DECONDITION);
            Ext.getCmp('int_CIP').setValue(this.getOdatasource().int_CIP);


        } else if (Omode === "deconditionarticlevente") {
            var str_name_decontionne = this.getOdatasource();
            Me.findProduit(str_name_decontionne);
        }

        // Une seule fenetre a la fois : un nouveau clic remplace la precedente.
        if (winDeconditionOuverte && !winDeconditionOuverte.isDestroyed) {
            winDeconditionOuverte.destroy();
        }
        var win = winDeconditionOuverte = new Ext.window.Window({
            autoShow: true,
            modal: true,
            title: this.getTitre(),
            width: 500,
            height: 340,
            minWidth: 300,
            minHeight: 200,
            layout: 'fit',
            plain: true,
            items: form,
            buttons: [{
                    text: 'Enregistrer',
                    handler: this.onbtnsave
                }, {
                    text: 'Annuler',
                    handler: function () {
                        win.close();
                    }
                }]
        });

    },
    /* option a (06/12) : message de la fenetre ; texte null = masque. Le texte serveur est echappe. */
    afficherMessage: function (texte, reussi) {
        var m = Ext.getCmp('decoMessage');
        if (!m || m.isDestroyed) {
            return;
        }
        if (!texte) {
            m.setValue('');
            m.hide();
            return;
        }
        m.setFieldStyle('font-weight:bold;white-space:normal;color:' + (reussi ? '#1b7a2f' : '#c0392b') + ';');
        m.setValue(Ext.String.htmlEncode(texte));
        m.show();
    },
    DisplayQuantity: function (nombre, qteDetail) {
        //   alert(nombre * qteDetail);
        Ext.getCmp('intQUANTITY').setValue(nombre * qteDetail);
    },
    findProduit: function (str_name) {
        var internal_url = "";

        Ext.Ajax.request({
            url: '../webservices/sm_user/famille/ws_data_custom.jsp',
            params: {
                str_NAME: str_name
            },
            success: function (response)
            {
                var object = Ext.JSON.decode(response.responseText, false);
                if (object.errors_code == "0") {
                    Ext.MessageBox.alert('Error Message', object.errors);
                } else {
                    lg_FAMILLE_PARENT_ID = object.lg_FAMILLE_PARENT_ID;
                    ref = object.lg_FAMILLE_ID;
                    int_NUMBERDETAIL = object.int_NUMBERDETAIL;
                    Ext.getCmp('str_DESCRIPTION').setValue(object.str_DESCRIPTION);
                    Ext.getCmp('int_NUMBER').setValue(object.int_NUMBER);
                    Ext.getCmp('int_CIP').setValue(object.int_CIP);
                }

            },
            failure: function (response)
            {
                var object = Ext.JSON.decode(response.responseText, false);
                console.log("Bug " + response.responseText);
                Ext.MessageBox.alert('Error Message', 'Erreur technique');
            }
        });
    },
    onbtnsave: function (button) {
        const win = button.up('window');
        /* Lot 5 (05/12/2026), D4 : un seul envoi a la fois, et une cle par fenetre : un double clic ou une relance ne
           deconditionne qu'une fois (le serveur rend l'operation deja faite). */
        if (win.envoiEnCours || win.operationFaite) {
            return;
        }
        win.envoiEnCours = true;
        win.valeurEnvoyee = Ext.getCmp('int_NUMBER_AVAILABLE').getValue();
        Me.afficherMessage(null);
        button.disable();
        if (!win.cleOperation) {
            win.cleOperation = 'deco-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
        }

        testextjs.app.getController('App').ShowWaitingProcess();

        Ext.Ajax.request({
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            url: '../api/v1/decondition/deconditionner',
            params: Ext.JSON.encode({
                'produitId': ref,
                'quantity': Ext.getCmp('int_NUMBER_AVAILABLE').getValue(),
                'cle': win.cleOperation
            }),
            success: function (response, options) {
                testextjs.app.getController('App').StopWaitingProcess();
                win.envoiEnCours = false;
                /* D1, D2 : un refus porte sa cause, il n'est plus annonce comme un succes */
                var rep = Ext.JSON.decode(response.responseText || '{}', true) || {};
                /* option a (06/12) : reponse dans la fenetre, jamais dans une boite de message */
                if (rep.success !== true) {
                    button.enable();
                    Me.afficherMessage(rep.msg || "L'opération a échoué : rien n'a été déconditionné.", false);
                    return;
                }
                /* operation faite : la fenetre reste ouverte avec son resultat ; « Enregistrer » ne la refait pas */
                win.operationFaite = true;
                Ext.getCmp('int_NUMBER_AVAILABLE').setReadOnly(true);
                Me.afficherMessage('Le produit a été détaillé : ' + rep.boites + ' boîte(s) → +' + rep.unites + ' unité(s).', true);
                var annuler = win.query('button').filter(function (b) {
                    return b.text === 'Annuler';
                })[0];
                if (annuler) {
                    annuler.setText('Fermer');
                }
                if (type === "famillemanager") {
                    Me_Workflow = Oview;
                    Me_Workflow.onRechClick();

                } else if (type === "bonlivraison") {
                    Ext.getCmp('gridpanelID').getStore().reload();

                }

            },
            failure: function (response, options) {
                testextjs.app.getController('App').StopWaitingProcess();
                win.envoiEnCours = false;
                button.enable();
                Me.afficherMessage("L'opération a échoué (" + response.status + ") : rien n'a été déconditionné.", false);
            }

        });

    }
});
