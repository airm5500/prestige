/* global Ext */

Ext.define('testextjs.controller.SupportContactCtr', {
    extend: 'Ext.app.Controller',

    views: ['testextjs.view.support.SupportContact'],
    refs: [
        {
            ref: 'supportContactPanel',
            selector: 'supportcontact'
        },
        {
            ref: 'supportContactForm',
            selector: 'supportcontact form'
        },
        {
            ref: 'supportDemandeGrid',
            selector: 'supportcontact gridpanel'
        }
    ],
    init: function (application) {
        this.control({
            'supportcontact gridpanel': {
                viewready: this.doInitStore
            },
            'supportcontact button#btnEnvoyer': {
                click: this.onEnvoyer
            },
            'supportcontact button#btnReinit': {
                click: this.onReinit
            },
            'supportcontact gridpanel actioncolumn': {
                voir: this.onVoir
            }
        });
    },

    doInitStore: function () {
        this.getSupportDemandeGrid().getStore().load();
    },

    onReinit: function () {
        this.getSupportContactForm().getForm().reset();
    },

    onEnvoyer: function () {
        const me = this;
        const form = me.getSupportContactForm().getForm();
        if (!form.isValid()) {
            Ext.Msg.alert('Message', 'Veuillez renseigner l\'objet et le message');
            return;
        }
        form.submit({
            url: '../support-contact',
            waitMsg: 'Envoi de la demande en cours . . .',
            success: function (f, action) {
                form.reset();
                me.suivreEnvoi(action.result.id, 0);
                Ext.Msg.alert('Message', action.result.msg);
            },
            failure: function (f, action) {
                me.getSupportDemandeGrid().getStore().load();
                const msg = (action.result && action.result.msg) ? action.result.msg : 'Un problème avec le serveur';
                Ext.Msg.alert('Message', msg);
            }
        });
    },

    /*
     * 31/12 : le mail part apres la reponse du serveur ; la liste, lue une seule fois, gardait « En cours » pour une
     * demande deja partie, avec un message de succes. Elle est relue jusqu'au resultat (2 minutes au plus), qui est
     * alors dit tel quel : partie, ou refusee et pourquoi.
     */
    suivreEnvoi: function (id, essais) {
        const me = this, grille = me.getSupportDemandeGrid();
        if (!grille || grille.isDestroyed) {
            return;
        }
        if (essais === 0) {
            grille.getStore().loadPage(1);
        }
        if (!id) {
            return;
        }
        /* lecture a part : la page que l'utilisateur consulte n'est pas rechargee sous ses yeux */
        Ext.Ajax.request({
            method: 'GET',
            url: grille.getStore().getProxy().url,
            params: {start: 0, limit: 50},
            callback: function (o, succes, response) {
                const r = Ext.JSON.decode((response && response.responseText) || '', true) || {};
                const ligne = Ext.Array.findBy(r.data || [], function (d) {
                    return d.id === id;
                });
                const statut = ligne ? ligne.statutEnvoi : 'EN_COURS';
                if (statut === 'EN_COURS') {
                    if (essais < 60) {
                        Ext.defer(me.suivreEnvoi, essais < 5 ? 1000 : 2000, me, [id, essais + 1]);
                    } else {
                        PrestigeToast.afficher('L\'envoi de votre demande n\'est pas encore terminé : actualisez la liste dans quelques minutes.',
                                {niveau: 'alerte', duree: 12000});
                    }
                    return;
                }
                if (!grille.isDestroyed) {
                    grille.getStore().load();
                }
                if (statut === 'ENVOYEE') {
                    PrestigeToast.afficher('Votre demande est partie au support.', {niveau: 'ok'});
                } else {
                    PrestigeToast.afficher('Votre demande n\'est pas partie : ' + (ligne.erreurEnvoi || 'raison inconnue'),
                            {niveau: 'erreur', duree: 12000});
                }
            }
        });
    },

    onVoir: function (view, rowIndex, colIndex, item, e, record) {
        const data = record.data;
        let html = '<b>Date :</b> ' + Ext.String.htmlEncode(data.createdAt) + '<br/>'
                + '<b>Objet :</b> ' + Ext.String.htmlEncode(data.objet) + '<br/>'
                + '<b>Module :</b> ' + Ext.String.htmlEncode(data.moduleConcerne) + '<br/>'
                + '<b>Urgence :</b> ' + Ext.String.htmlEncode(data.urgence) + '<br/>'
                + '<b>Utilisateur :</b> ' + Ext.String.htmlEncode(data.creePar) + '<br/><br/>'
                + '<b>Message :</b><br/>' + Ext.String.htmlEncode(data.message).replace(/\n/g, '<br/>');
        if (data.statutEnvoi === 'ECHOUEE' && data.erreurEnvoi) {
            html += '<br/><br/><b style="color:red;">Erreur d\'envoi :</b> '
                    + Ext.String.htmlEncode(data.erreurEnvoi);
        }
        Ext.create('Ext.window.Window', {
            title: 'Détail de la demande',
            modal: true,
            width: 550,
            maxHeight: 450,
            autoScroll: true,
            bodyPadding: 10,
            html: html
        }).show();
    }
});
