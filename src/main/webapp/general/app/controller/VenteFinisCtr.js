/* global Ext */

Ext.define('testextjs.controller.VenteFinisCtr', {
    extend: 'Ext.app.Controller',
    requires: [
        'testextjs.model.caisse.Vente', 'testextjs.view.commun.TelephoneSaisie',
        'testextjs.view.vente.user.UpdateVenteClientTpForm', 'testextjs.view.vente.DetailVente', 'testextjs.view.vente.form.VenteDateForm'
    ],
    views: ['testextjs.view.vente.VentesFinis'],
    refs: [{
            ref: 'ventemanager',
            selector: 'ventemanager'
        },
        {
            ref: 'queryBtn',
            selector: 'ventemanager #rechercher'
        },
        {
            ref: 'ventemanagerGrid',
            selector: 'ventemanager gridpanel'
        },
        {
            ref: 'pagingtoolbar',
            selector: 'ventemanager gridpanel pagingtoolbar'
        }
        , {
            ref: 'dtStart',
            selector: 'ventemanager #dtStart'
        }, {
            ref: 'dtEnd',
            selector: 'ventemanager #dtEnd'
        }

        , {
            ref: 'hStart',
            selector: 'ventemanager #hStart'
        }, {
            ref: 'hEnd',
            selector: 'ventemanager #hEnd'
        }
        , {
            ref: 'queryField',
            selector: 'ventemanager #query'
        }, {
            ref: 'nature',
            selector: 'ventemanager #nature'
        }, {
            ref: 'lgTypeVenteId',
            selector: 'ventemanager #lgTypeVenteId'
        }, {
            ref: 'modeReglementId',
            selector: 'ventemanager #modeReglementId'
        }, {
            ref: 'caissierId',
            selector: 'ventemanager #caissierId'
        }, {
            ref: 'posteVente',
            selector: 'ventemanager #posteVente'
        }, {
            ref: 'salesItem',
            selector: 'salesItem'
        }



    ],
    config: {
        datemisajour: null
    },
    init: function (application) {
        this.control({
            'ventemanager gridpanel pagingtoolbar': {
                beforechange: this.doBeforechange
            },
            'ventemanager #rechercher': {
                click: this.doSearch
            },
            'ventemanager #nature': {
                select: this.doSearch
            },
            'ventemanager #lgTypeVenteId': {
                select: this.doSearch
            },
            'ventemanager #modeReglementId': {
                select: this.doSearch
            },
            'ventemanager #caissierId': {
                select: this.doSearch
            },
            'ventemanager #posteVente': {
                select: this.doSearch,
                specialkey: this.onSpecialKey,
                change: function (combo, valeur) {
                    if (!valeur) {
                        this.doSearch();
                    }
                }
            },
            'ventemanager #exporterExcel': {
                click: this.onExporterExcel
            },
            'ventemanager #controleReimpressions': {
                click: this.ouvrirReimpressions
            },
            'ventemanager #imprimerPdf': {
                click: this.onImprimerPdf
            },
            'ventemanager gridpanel': {
                viewready: this.doInitStore
            },
            "ventemanager gridpanel actioncolumn": {
                printTicket: this.printTicket,
                apercuTicket: this.apercuTicket,
                remove: this.testSuppression,
                removeDatee: this.onAnnulerDatee,
                facture: this.onFacture,
                toEdit: this.onEdite,
                toExport: this.onbtnexportCsv,
                onSuggestion: this.onSuggestion,
                ticketModifie: this.printTicketR,
                toClientOrTp: this.onUpdateClientOrTp,
                toExportToJson: this.toExportToJson,
                goto: this.goto,
                onUpdateDate: this.onUpdateVenteDate
            },
            'ventemanager #query': {
                specialkey: this.onSpecialKey
            },
            'salesItem #btnCancel': {
                click: this.onCloseSalesItem
            }
        });
    },
    onCloseSalesItem: function () {
        const me = this;
        me.getSalesItem().destroy();
    },
    onUpdateClientOrTp: function (view, rowIndex, colIndex, item, e, rec, row) {
        const me = this;
        if (rec.get('intPRICE') > 0 && !rec.get('cancel') && rec.get('modificationClientTp')) {
            /* plan du 19/11, point 7 : apres l'enregistrement, retour a la recherche telle qu'elle etait (periode,
               criteres, page) : la liste est relue sur place, sans naviguer (avant : la vue etait rouverte a zero) */
            Ext.create('testextjs.view.vente.user.UpdateVenteClientTpForm', {venteId: rec.get('lgPREENREGISTREMENTID'),
                onSaved: function () {
                    me.rechargerRecherche();
                }}).show();
        }

    },
    /* plan du 19/11, point 7 : relit la liste avec les criteres affiches, sur la meme page */
    rechargerRecherche: function () {
        const me = this, grille = me.getVentemanagerGrid();
        if (!grille || grille.isDestroyed || grille.destroyed) {
            return;
        }
        const store = grille.getStore();
        store.loadPage(store.currentPage || 1, {params: me.criteres()});
    },
    onUpdateVenteDate: function (view, rowIndex, colIndex, item, e, rec, row) {
        if (rec.get('intPRICE') > 0 && !rec.get('cancel') && rec.get('modificationVenteDate') && rec.get('strTYPEVENTE') === "VO") {
            Ext.create('testextjs.view.vente.form.VenteDateForm', {vente: rec, grid: view}).show();
        }

    },
    /*
     * methode qui permet de rediriger l'impression du tiket selon que ça soit une ancienne version
     */
    checkIfODVersion: function () {
        const me = this;
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/common/datemisajour',
            success: function (response, options) {
                const result = Ext.JSON.decode(response.responseText, true);
                if (result.success) {
                    me.datemisajour = new Date(result.datemisajour);
                }
            }

        });
    },
    onEdite: function (view, rowIndex, colIndex, item, e, rec, row) {
        if (rec.get('intPRICE') > 0 && !rec.get('cancel') && rec.get('modification')) {
            this.ouvrirModification(rec, e && e.getTarget ? e.getTarget() : null);
        }
    },
    /* plan du 08/11, point 18 : la vente est d'abord verifiee (facturee : message, pas de motif demande) ; le motif est
       ensuite choisi dans un menu ancre sur l'icone, garde (en cours), puis l'ecran de vente s'ouvre */
    ouvrirModification: function (rec, cible) {
        /* demande du 28/10 (point 7) : la liste est rouverte avec ces criteres si la modification est refusee */
        this.filtresRetour = this.etatFiltres();
        /* plan du 19/11, point 7 : apres la vente modifiee (cloturee), retour a « Ventes terminées » avec ces criteres
           (avant : l'ecran de vente restait ouvert, vide) */
        this.modifierVente(rec.get('lgPREENREGISTREMENTID'), cible, {record: rec.data,
            retour: {xtype: 'ventemanager', data: {retourModification: true}}});
    },
    /* Demande du 15/11 : la meme modification, lancee aussi depuis le pointage des bons (pas une nouvelle
       fonctionnalite). options : record (donnees de la vente), retour {xtype, data} (ecran rouvert apres la
       modification ou son abandon), refus (fonction qui affiche le refus a la place de la boite de message). */
    modifierVente: function (venteId, cible, options) {
        const me = this, opt = options || {};
        {
            const data = {'isEdit': true, 'record': opt.record || {lgPREENREGISTREMENTID: venteId}, 'isDevis': false, 'categorie': 'COPY'};
            if (opt.retour) {
                data.retour = opt.retour;
            }
            const xtype = "doventemanager";
            const rec = {get: function (k) {
                    return k === 'lgPREENREGISTREMENTID' ? venteId : data.record[k];
                }};
            /* demande du 29/10 (point 5) : vente facturee (ou differe regle) : le motif s'affiche, l'ecran de vente ne
               s'ouvre pas */
            Ext.Ajax.request({
                method: 'GET',
                url: '../api/v1/vente/modifiable/' + venteId,
                success: function (response) {
                    const r = Ext.JSON.decode(response.responseText, true) || {};
                    if (r.success === false) {
                        if (opt.refus) {
                            opt.refus(r.msg || 'La vente ne peut pas être modifiée.');
                            return;
                        }
                        Ext.MessageBox.show({title: 'Modification impossible', width: 460, msg: Ext.String.htmlEncode(r.msg || ''),
                            buttons: Ext.MessageBox.OK, icon: Ext.MessageBox.WARNING});
                        return;
                    }
                    PrestigeMotifVente.choisir(cible, {titre: 'Motif de la modification'}, function (motif) {
                        me.enregistrerMotifPuisOuvrir(rec, motif, xtype, data);
                    });
                },
                failure: function () {
                    /* verification indisponible : comportement d'avant (ouverture), le motif reste demande */
                    PrestigeMotifVente.choisir(cible, {titre: 'Motif de la modification'}, function (motif) {
                        me.enregistrerMotifPuisOuvrir(rec, motif, xtype, data);
                    });
                }
            });
        }

    },
    /* Demande du 15/11 : l'ecran de vente (le meme, memes controles) dans une fenetre modale au-dessus de l'ecran qui
       l'a lance (pointage des bons), qui reste charge derriere. La croix vaut « Retour » (copie supprimee) ; la cloture,
       l'abandon ou le refus ferment la fenetre (VenteCtr.versListeApresModification) ; retour.apres est appele a la
       fermeture. */
    ouvrirEnFenetre: function (xtype, data) {
        const Cls = Ext.ClassManager.get(Ext.ClassManager.getNameByAlias('widget.' + xtype));
        const vue = new Cls({data: data});
        if (window.PrestigeAffichage) {
            window.PrestigeAffichage.appliquerSiConcerne(vue);
        }
        const taille = Ext.getBody().getViewSize();
        const fenetre = Ext.create('Ext.window.Window', {
            title: 'Modification de la vente' + (data.record && data.record.strREF ? ' ' + Ext.String.htmlEncode(data.record.strREF) : ''),
            cls: 'prestige-fenetre-vente', modal: true, layout: 'fit', closable: true, resizable: false, draggable: false,
            width: Math.max(900, taille.width - 30), height: Math.max(560, taille.height - 30),
            onEsc: Ext.emptyFn, items: [vue]
        });
        data.retour.fenetreCmp = fenetre;
        fenetre.on('beforeclose', function () {
            if (fenetre.fermeParCode) {
                return true;
            }
            /* croix : meme sortie que le bouton Retour de l'ecran de vente (la copie en attente est supprimee) */
            testextjs.app.getController('VenteCtr').goBack();
            return false;
        });
        fenetre.on('close', function () {
            if (typeof data.retour.apres === 'function') {
                data.retour.apres();
            }
        });
        fenetre.show();
        return fenetre;
    },
    enregistrerMotifPuisOuvrir: function (rec, motif, xtype, data) {
        const me = this;
        Ext.Ajax.request({
            method: 'POST', url: '../api/v1/vente-motifs/modification/' + rec.get('lgPREENREGISTREMENTID'),
            jsonData: {motifId: motif.motifId, commentaire: motif.commentaire},
            success: function (rm) {
                const m = Ext.JSON.decode(rm.responseText, true) || {};
                if (m.success === false) {
                    if (window.PrestigeToast) {
                        PrestigeToast.afficher(m.msg || 'Motif refusé.', {niveau: 'erreur', titre: 'Modification de la vente'});
                    }
                    return;
                }
                if (data.retour && data.retour.fenetre) {
                    me.ouvrirEnFenetre(xtype, data);
                    return;
                }
                testextjs.app.getController('App').onRedirectTo(xtype, data);
            },
            failure: function () {
                if (window.PrestigeToast) {
                    PrestigeToast.afficher('Motif non enregistré : réessayer.', {niveau: 'erreur', titre: 'Modification de la vente'});
                }
            }
        });
    },
    testSuppression: function (view, rowIndex, colIndex, item, e, record, row) {
        const me = this;
        if (record.get('intPRICE') > 0) {
            if (record.get('beCancel') && !record.get('cancel')) {
                me.onRemoveClick(record, e && e.getTarget ? e.getTarget() : null);
            }
        }
    },
    updateInfosvente: function (win, formulaire, rec, linkUrl) {
        const me = this;
        if (formulaire.isValid()) {
            const progress = Ext.MessageBox.wait('Veuillez patienter . . .', 'En cours de traitement!');
            Ext.Ajax.request({
                method: 'PUT',
                headers: {'Content-Type': 'application/json'},
                url: '../api/v1/client/add/venteclientinfos/' + rec.get('lgPREENREGISTREMENTID'),
                params: Ext.JSON.encode(formulaire.getValues()),
                success: function (response, options) {
                    progress.hide();
                    const result = Ext.JSON.decode(response.responseText, true);
                    if (result.success) {
                        win.destroy();
                        window.open(linkUrl);
                        me.doSearch();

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


    },
    onFacture: function (view, rowIndex, colIndex, item, e, rec, row) {
        const me = this;
        const client = rec.get('clientFullName');
        const linkUrl = '../api/v1/editions/facture-vente/' + rec.get('lgPREENREGISTREMENTID');
        if (client !== '') {
            window.open(linkUrl);
        } else {
            me.buildLambdaClientGrid(rec, linkUrl);
        }


    },
    onbtnexportCsv: function (view, rowIndex, colIndex, item, e, rec, row) {
        if (rec.get('lgTYPEVENTEID') === "5") {
            const liste_param = "search_value:" + rec.get('lgPREENREGISTREMENTID');
            const extension = "csv";
            window.location = '../MigrationServlet?table_name=TABLE_MISEAJOUR_STOCKDEPOT' + "&extension=" + extension + "&liste_param=" + liste_param;
        }

    },
    onSuggestion: function (view, rowIndex, colIndex, item, e, rec, row) {
        const me = this;
        if (rec.get('intPRICE') > 0 && !rec.get('cancel')) {
            PrestigeConfirmation.ligne('Message', 'Voulez-vous envoyer la vente ' + rec.get('strREF') + ' en suggestion', function () {

                            Ext.Ajax.request({
                                timeout: 240000,
                                url: "../webservices/sm_user/detailsvente/suggestion.jsp?mode=generate_suggestion",
                                params: {
                                    lg_PREENREGISTREMENT_ID: rec.get('lgPREENREGISTREMENTID')
                                },
                                success: function (response)
                                {
                                    const object = Ext.JSON.decode(response.responseText, false);
                                    if (object.success == "0") {
                                        Ext.MessageBox.alert('Error Message', object.errors);
                                    } else {
                                        Ext.MessageBox.alert('confirmation', object.errors);
                                        me.doSearch();
                                    }
                                },
                                failure: function (response)
                                {

                                    Ext.MessageBox.alert('Error Message', response.responseText);
                                }
                            });
                        });
        }

    },
    /* plan du 19/11, point 8 : « ticket vente modifiée » sort le ticket de la modification (vente d'origine, vente
       modifiee, differences, reglement) ; avant, le meme ticket que « Réimprimer le ticket » */
    printTicketR: function (view, rowIndex, colIndex, item, e, rec, row) {
        const progress = Ext.MessageBox.wait('Veuillez patienter . . .', 'En cours de traitement!');
        Ext.Ajax.request({
            method: 'POST',
            url: '../api/v1/vente/ticket/modifiee/' + rec.get('lgPREENREGISTREMENTID'),
            success: function (response) {
                progress.hide();
                const result = Ext.JSON.decode(response.responseText, true);
                if (result && result.success === false && result.msg) {
                    Ext.MessageBox.show({title: 'Ticket de la vente modifiée', width: 560, msg: Ext.String.htmlEncode(result.msg),
                        buttons: Ext.MessageBox.OK, icon: Ext.MessageBox.ERROR});
                }
            },
            failure: function () {
                progress.hide();
            }
        });
    },
    /*
     * Plan du 08/12, point 7 : aperçu du ticket que « Réimprimer le ticket » sortirait (même construction côté serveur,
     * dessinée à la largeur de l'imprimante du poste), lecture seule ; « Imprimer » passe par la même réimpression.
     */
    apercuTicket: function (view, rowIndex, colIndex, item, e, rec) {
        const me = this;
        const id = rec.get('lgPREENREGISTREMENTID');
        const type = rec.get('lgTYPEVENTEID') === '5' ? 'depot' : 'reedition';
        const ancienne = Ext.ComponentQuery.query('window[itemId=apercuTicketVente]')[0];
        if (ancienne) {
            ancienne.close();
        }
        const fenetre = Ext.create('Ext.window.Window', {
            itemId: 'apercuTicketVente',
            title: 'Aperçu du ticket ' + Ext.String.htmlEncode(rec.get('strREF') || ''),
            modal: true,
            width: 460,
            height: Math.min(720, Ext.getBody().getViewSize().height - 40),
            layout: 'fit',
            items: [{xtype: 'component', itemId: 'apercuTicketContenu', autoScroll: true, cls: 'apercu-ticket-vente',
                    style: 'background:#e9e9e9;text-align:center;padding:10px',
                    html: '<div style="padding:30px;color:#555">Chargement du ticket…</div>'}],
            /* plan du 31/12, point 4 : sous le ticket, l'envoi par WhatsApp et le PDF */
            dockedItems: [{xtype: 'container', dock: 'bottom', itemId: 'apercuTicketWhatsAppZone', padding: '8 10 4 10',
                    style: 'background:#f7f9fb;border-top:1px solid #d5dde6', items: [
                        {xtype: 'container', layout: {type: 'hbox', align: 'middle'}, items: [
                                {xtype: 'textfield', itemId: 'apercuTicketNumero', fieldLabel: 'WhatsApp', labelWidth: 65, flex: 1,
                                    emptyText: 'Numéro du client', maxLength: 20, enforceMaxLength: true, enableKeyEvents: true,
                                    listeners: {specialkey: function (c, ev) {
                                            if (ev.getKey() === ev.ENTER) {
                                                me.envoyerTicketWhatsApp(fenetre, type, id);
                                            }
                                        }}},
                                {xtype: 'button', itemId: 'apercuTicketWhatsApp', text: 'Envoyer', iconCls: 'fa fa-whatsapp', margin: '0 0 0 8',
                                    disabled: true, tooltip: 'Envoyer le ticket en PDF à ce numéro', handler: function () {
                                        me.envoyerTicketWhatsApp(fenetre, type, id);
                                    }}]},
                        {xtype: 'component', itemId: 'apercuTicketRetour', height: 36, autoScroll: true,
                            /* hauteur fixe : un message plus court ne deplace pas les boutons entre deux clics */
                            style: 'padding:3px 0 0 0;font-size:12px;line-height:15px'}]}],
            buttons: [{text: 'Imprimer', itemId: 'apercuTicketImprimer', iconCls: 'fa fa-print', disabled: true,
                    handler: function () {
                        fenetre.close();
                        me.printTicket(view, rowIndex, colIndex, item, e, rec);
                    }},
                {text: 'PDF', itemId: 'apercuTicketPdf', iconCls: 'fa fa-file-pdf-o', disabled: true,
                    tooltip: 'Ouvrir le ticket en PDF, pour l\'imprimer ou l\'enregistrer', handler: function () {
                        window.open('../api/v1/ticket-vente/' + type + '/' + encodeURIComponent(id) + '/pdf', '_blank');
                    }},
                {text: 'Fermer', itemId: 'apercuTicketFermer', handler: function () {
                        fenetre.close();
                    }}]
        });
        fenetre.show();
        me.proposerNumeroTicket(fenetre, id);
        const contenu = fenetre.down('#apercuTicketContenu');
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/vente/ticket/' + type + '/' + encodeURIComponent(id) + '/image',
            timeout: 60000,
            success: function (response) {
                if (fenetre.isDestroyed) {
                    return;
                }
                const r = Ext.JSON.decode(response.responseText, true);
                if (!r || r.success !== true || !r.tickets || !r.tickets.length) {
                    contenu.update('<div class="apercu-ticket-erreur" style="padding:30px;color:#c62828">Aperçu indisponible : '
                            + Ext.String.htmlEncode((r && r.msg) || 'réponse invalide') + '</div>');
                    return;
                }
                /* image a 203 dpi (576 points pour 80 mm) : affichee aux deux tiers, le ticket tient dans la fenetre */
                contenu.update(r.tickets.map(function (t) {
                    const l = Math.round(t.largeurPoints / 1.5);
                    const h = Math.round(t.hauteurPoints / 1.5);
                    return '<img class="apercu-ticket-image" alt="Ticket" data-modele="' + Ext.String.htmlEncode(t.modele)
                            + '" style="display:block;margin:0 auto 12px;background:#fff;box-shadow:0 1px 4px rgba(0,0,0,.25)"'
                            + ' width="' + l + '" height="' + h + '" src="data:image/png;base64,' + t.png + '">';
                }).join(''));
                fenetre.down('#apercuTicketImprimer').enable();
                fenetre.down('#apercuTicketPdf').enable();
                fenetre.down('#apercuTicketWhatsApp').enable();
            },
            failure: function (response) {
                if (!fenetre.isDestroyed) {
                    contenu.update('<div class="apercu-ticket-erreur" style="padding:30px;color:#c62828">Aperçu indisponible (erreur '
                            + response.status + ').</div>');
                }
            }
        });
    },
    /** Numero propose sous l'apercu : celui de la vente, sinon celui de la fiche du client ; vide, il se saisit. */
    proposerNumeroTicket: function (fenetre, id) {
        const me = this;
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/ticket-vente/' + encodeURIComponent(id) + '/numero',
            success: function (response) {
                const r = Ext.JSON.decode(response.responseText, true) || {};
                const champ = fenetre.isDestroyed ? null : fenetre.down('#apercuTicketNumero');
                if (!champ || r.success !== true || champ.getValue()) {
                    return;
                }
                champ.setValue(r.numero || '');
                me.direTicket(fenetre, r.source === 'VENTE' ? 'Numéro enregistré sur la vente.'
                        : r.source === 'CLIENT' ? 'Numéro de la fiche du client.'
                        : 'Aucun numéro sur cette vente : saisissez-le, il y sera enregistré.', '#5b6b7b');
            }
        });
    },
    direTicket: function (fenetre, texte, couleur) {
        const c = fenetre.isDestroyed ? null : fenetre.down('#apercuTicketRetour');
        if (c) {
            c.update('<span style="color:' + couleur + '">' + Ext.String.htmlEncode(texte) + '</span>');
            fenetre.doLayout();
        }
    },
    envoyerTicketWhatsApp: function (fenetre, type, id) {
        const me = this, champ = fenetre.down('#apercuTicketNumero'), bouton = fenetre.down('#apercuTicketWhatsApp');
        if (bouton.isDisabled()) {
            return;
        }
        const controle = testextjs.view.commun.TelephoneSaisie.controler(champ.getValue());
        if (!controle.valide) {
            me.direTicket(fenetre, 'Numéro invalide : ' + controle.motif + '. ' + testextjs.view.commun.TelephoneSaisie.aide(), '#c62828');
            champ.focus(true);
            return;
        }
        /* un seul envoi a la fois : le bouton revient avec la reponse */
        bouton.disable();
        me.direTicket(fenetre, 'Envoi en cours…', '#5b6b7b');
        Ext.Ajax.request({
            method: 'POST',
            url: '../api/v1/ticket-vente/' + type + '/' + encodeURIComponent(id) + '/whatsapp',
            jsonData: {numero: champ.getValue()},
            timeout: 90000,
            success: function (response) {
                const r = Ext.JSON.decode(response.responseText, true) || {};
                if (!fenetre.isDestroyed) {
                    bouton.enable();
                }
                me.direTicket(fenetre, (r.msg || 'Réponse illisible du serveur.')
                        + (r.numeroNote ? ' Numéro enregistré sur la vente.' : ''), r.success === true ? '#1b7f3b' : '#c62828');
            },
            failure: function (response) {
                if (!fenetre.isDestroyed) {
                    bouton.enable();
                }
                me.direTicket(fenetre, 'Le serveur n\'a pas répondu (erreur ' + response.status
                        + ') : vérifiez le journal des messages avant de renvoyer.', '#c62828');
            }
        });
    },
    printTicket: function (view, rowIndex, colIndex, item, e, rec, row) {
        const me = this;
        if (me.getDatemisajour()) {
            let dateVente = new Date(rec.get('mvdate'));
            if (dateVente.getTime() < me.getDatemisajour().getTime()) {
                const url_services_pdf_ticket = '../webservices/sm_user/detailsvente/ws_generate_pdf.jsp?lg_PREENREGISTREMENT_ID=' + rec.get('lgPREENREGISTREMENTID');
                Ext.Ajax.request({
                    url: url_services_pdf_ticket
                });
            } else {
                me.onPrintTicket(rec.get('lgPREENREGISTREMENTID'), rec.get('lgTYPEVENTEID'), rec.get('copy'));
            }
        } else {
            me.onPrintTicket(rec.get('lgPREENREGISTREMENTID'), rec.get('lgTYPEVENTEID'), rec.get('copy'));
        }
    },
    onPrintTicket: function (id, lgTYPEVENTEID, copy) {
        let url = (lgTYPEVENTEID === '1') ? '../api/v1/vente/ticket/vno/' + id : '../api/v1/vente/ticket/vo/' + id;
        /* Rapport du 26/10, A8 : la route vente/copy a ete retiree du serveur (juin 2024) ; une vente marquee copie
         * repondait 404 et le ticket ne sortait pas. Elle passe par la route d'impression de son type. */
        if (lgTYPEVENTEID === '5') {
            url = '../api/v1/vente/ticket/depot/' + id;
        } else {
            /* plan du 29/11, point 9 : vente assurance liee = son ticket seul ; vente comptant liee = ticket combine */
            url += '?reedition=true';
        }
        let progress = Ext.MessageBox.wait('Veuillez patienter . . .', 'En cours de traitement!');
        Ext.Ajax.request({
            headers: {'Content-Type': 'application/json'},
            method: 'POST',
            url: url,
            success: function (response, options) {
                progress.hide();
                // Ticket refusé par le serveur (vente incomplète : clôture interrompue, aucun
                // encaissement) : la caissière doit le savoir, au lieu d'attendre un ticket qui ne
                // sortira pas.
                const result = Ext.JSON.decode(response.responseText, true);
                if (result && result.success === false && result.msg) {
                    Ext.MessageBox.show({
                        title: result.venteIncomplete ? 'Vente incomplète' : 'Impression du ticket',
                        width: 560,
                        msg: result.msg,
                        buttons: Ext.MessageBox.OK,
                        icon: Ext.MessageBox.ERROR
                    });
                }
            },
            failure: function (response, options) {
                progress.hide();
                /* plan du 15/12, point 4 (contre-verification) : le ticket part sans question ; un echec ne reste plus silencieux */
                Ext.MessageBox.show({
                    title: 'Impression du ticket', width: 560, buttons: Ext.MessageBox.OK, icon: Ext.MessageBox.ERROR,
                    msg: "Le ticket n'a pas pu être imprimé (" + (response && response.status
                        ? 'erreur du serveur ' + response.status : 'le serveur ne répond pas')
                        + ').'
                });
            }

        });
    },
    /* plan du 08/11, point 18 : motif obligatoire, choisi dans un menu ancre sur l'icone ; la confirmation se fait
       dans le motif choisi (second clic), plus de fenetre « Voulez-Vous Annuler La Vente » */
    onRemoveClick: function (rec, cible) {
        const me = this;
        /* plan du 17/12, point 10 : parametre KEY_ANNULER_VENTE_LIEE a 1 et vente liee non annulee : le menu propose
           de l'annuler aussi (case non cochee) ; sans reponse du serveur, le menu habituel */
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/vente-motifs/annulation/' + encodeURIComponent(rec.get('lgPREENREGISTREMENTID')) + '/vente-liee',
            success: function (response) {
                const o = Ext.JSON.decode(response.responseText, true) || {};
                me.choisirMotifAnnulation(rec, cible, o.proposer ? o : null);
            },
            failure: function () {
                me.choisirMotifAnnulation(rec, cible, null);
            }
        });
    },
    choisirMotifAnnulation: function (rec, cible, liee) {
        const me = this;
        const options = {titre: 'Motif de l\'annulation', confirmer: 'Confirmer l\'annulation'};
        if (liee) {
            options.caseLiee = {texte: 'Annuler aussi la vente liée n° ' + (liee.venteLieeRef || ''),
                confirmer: 'Confirmer l\'annulation des 2 ventes'};
        }
        PrestigeMotifVente.choisir(cible, options,
                function (motif) {
                    {
                        let progress = Ext.MessageBox.wait('Veuillez patienter . . .', 'En cours de traitement!');
                        Ext.Ajax.request({
                            timeout: 240000,
                            method: 'POST',
                            url: '../api/v1/vente-motifs/annulation/' + rec.get('lgPREENREGISTREMENTID'),
                            jsonData: {motifId: motif.motifId, commentaire: motif.commentaire, avecLiee: !!motif.avecLiee},
                            success: function (response)
                            {
                                progress.hide();
                                const object = Ext.JSON.decode(response.responseText, false);
                                if (object.success) {
                                    /* plan du 15/12, point 4 : l'annulation vient d'etre confirmee dans le motif ; le
                                       ticket s'imprime directement, sans seconde question */
                                    me.onPrintTicket(object.ref, rec.get('lgTYPEVENTEID'));
                                    if (object.refLiee) {
                                        /* plan du 17/12, point 10 : le ticket d'annulation de la vente liee aussi */
                                        me.onPrintTicket(object.refLiee, object.typeLiee);
                                    }
                                    me.doSearch();
                                } else {
                                    progress.hide();
                                    // Le refus d'annulation porte un motif detaille (vente dont les produits ne
                                    // sont jamais sortis du stock) : la boite etroite le coupait.
                                    Ext.MessageBox.show({
                                        title: object.venteSansSortieStock ? 'Annulation impossible'
                                                : 'Annulation de la vente',
                                        width: 560,
                                        msg: object.msg,
                                        buttons: Ext.MessageBox.OK,
                                        icon: Ext.MessageBox.ERROR
                                    });
                                }

                            },
                            failure: function (response)
                            {
                                progress.hide();
                                Ext.MessageBox.alert('Error Message', "L'opération a échoué");
                            }
                        });
                    }
                });
    },
    /* « Tous » vaut ALL dans les combos de filtre : c'est l'absence de critere, et le serveur ne doit
     * donc rien recevoir. Sans cela le filtre chercherait un type de vente nomme « ALL ». */
    valeurFiltre: function (combo) {
        const valeur = combo.getValue();
        return (!valeur || valeur === 'ALL') ? null : valeur;
    },
    /* Les criteres de la liste, en un seul endroit : la pagination, la recherche et l'export doivent
     * porter exactement les memes, sinon la page 2 ou le fichier ne montrent pas la meme chose. */
    criteres: function () {
        const me = this;
        return {
            query: me.getQueryField().getValue(),
            dtStart: me.getDtStart().getSubmitValue(),
            dtEnd: me.getDtEnd().getSubmitValue(),
            hStart: me.getHStart().getSubmitValue(),
            hEnd: me.getHEnd().getSubmitValue(),
            onlyAvoir: false,
            sansBon: false,
            nature: me.getNature().getValue(),
            lgTypeVenteId: me.valeurFiltre(me.getLgTypeVenteId()),
            modeReglementId: me.valeurFiltre(me.getModeReglementId()),
            caissierId: me.valeurFiltre(me.getCaissierId()),
            poste: me.getPosteVente() ? (Ext.String.trim(me.getPosteVente().getRawValue() || '') || null) : null
        };
    },
    doBeforechange: function (page, currentPage) {
        const me = this;
        const myProxy = me.getVentemanagerGrid().getStore().getProxy();
        const criteres = me.criteres();
        myProxy.params = criteres;
        Ext.Object.each(criteres, function (cle, valeur) {
            myProxy.setExtraParam(cle, valeur);
        });
    },
    /* Valeurs affichees des filtres et page courante, pour rouvrir la liste a l'identique (demande du 28/10, point 7). */
    etatFiltres: function () {
        const me = this, etat = {champs: {}, page: me.getVentemanagerGrid().getStore().currentPage || 1};
        ['dtStart', 'dtEnd', 'hStart', 'hEnd', 'queryField', 'nature', 'lgTypeVenteId', 'modeReglementId', 'caissierId',
            'posteVente'].forEach(function (ref) {
            const champ = me['get' + Ext.String.capitalize(ref)]();
            if (champ) {
                etat.champs[ref] = champ.getValue();
            }
        });
        return etat;
    },
    restaurerFiltres: function (etat) {
        const me = this;
        Ext.Object.each(etat.champs, function (ref, valeur) {
            const champ = me['get' + Ext.String.capitalize(ref)]();
            if (champ) {
                champ.suspendEvents(false);
                champ.setValue(valeur);
                champ.resumeEvents();
            }
        });
        me.getVentemanagerGrid().getStore().currentPage = etat.page;
    },
    /* suite du plan du 27/12, point 9 : controle des reimpressions, sur la periode affichee */
    montrerReimpressions: function (vue) {
        const bouton = vue && vue.down('#controleReimpressions');
        if (!bouton) {
            return;
        }
        Ext.Ajax.request({
            method: 'GET', url: '../api/v1/duplicatas/droit',
            success: function (r) {
                const o = Ext.JSON.decode(r.responseText, true) || {};
                if (o.autorise && !bouton.isDestroyed) {
                    bouton.show();
                    bouton.compte = true;
                    testextjs.app.getController('VenteFinisCtr').compterReimpressions(bouton);
                }
            }
        });
    },
    /** Demande du 28/12, point 2 : nombre de reimpressions de la periode affichee, sur le bouton. */
    compterReimpressions: function (bouton) {
        const vue = bouton.up('ventemanager'), du = vue && vue.down('#dtStart').getSubmitValue(), au = vue && vue.down('#dtEnd').getSubmitValue();
        if (!du || !au) {
            return;
        }
        const demande = bouton.demande = (bouton.demande || 0) + 1;
        Ext.Ajax.request({
            method: 'GET', url: '../api/v1/duplicatas/utilisateurs', params: {du: du, au: au},
            callback: function (opt, ok, r) {
                if (bouton.isDestroyed || demande !== bouton.demande) {
                    return;
                }
                const o = ok ? Ext.JSON.decode(r.responseText, true) || {} : {};
                bouton.setText('Réimpressions' + (o.data ? ' (<b>' + Ext.util.Format.number(Ext.Array.sum(Ext.Array.map(o.data, function (l) {
                    return l.reimpressions;
                })), '0,000') + '</b>)' : ''));
            }
        });
    },
    ouvrirReimpressions: function (bouton) {
        const vue = bouton.up('ventemanager');
        Ext.create('testextjs.view.vente.ControleReimpressions', {
            du: vue.down('#dtStart').getValue(), au: vue.down('#dtEnd').getValue()
        }).show();
    },
    /* demande du 16/12 : droit et recul de l'annulation datee, lus une fois a l'ouverture de l'ecran */
    annulationDatee: null,
    chargerDroitAnnulationDatee: function (fin) {
        const me = this;
        Ext.Ajax.request({
            method: 'GET', url: '../api/v1/vente-motifs/annulation-datee/droit',
            success: function (r) {
                const o = Ext.JSON.decode(r.responseText, true) || {};
                me.annulationDatee = o.success && o.autorise ? {recul: o.reculJours || 0} : null;
                fin();
            },
            failure: function () {
                me.annulationDatee = null;
                fin();
            }
        });
    },
    /* jour de la vente tel que la liste le donne : dtUPDATED (jj/mm/aaaa), sinon mvdate (aaaa-mm-jj) */
    jourDeVente: function (rec) {
        return (rec.get('dtUPDATED') && Ext.Date.parse(rec.get('dtUPDATED'), 'd/m/Y'))
                || (rec.get('mvdate') && Ext.Date.parse(rec.get('mvdate'), 'Y-m-d')) || null;
    },
    /* icone visible : droit, vente terminee non annulee, d'un jour passe dans la limite du recul */
    annulationDateePossible: function (rec) {
        const me = this, droit = me.annulationDatee;
        if (!droit || rec.get('cancel') || !(rec.get('intPRICE') > 0)) {
            return false;
        }
        const jour = me.jourDeVente(rec);
        if (!jour) {
            return false;
        }
        const recul = Math.round((Ext.Date.clearTime(new Date()).getTime() - jour.getTime()) / 86400000);
        return recul >= 1 && recul <= droit.recul;
    },
    /* confirmation et avis dans le menu ancre sur l'icone (pas de fenetre) : motif choisi, puis second clic */
    onAnnulerDatee: function (view, rowIndex, colIndex, item, e, rec) {
        const me = this;
        if (!me.annulationDateePossible(rec)) {
            return;
        }
        const jour = Ext.Date.format(me.jourDeVente(rec), 'd/m/Y');
        PrestigeMotifVente.choisir(e && e.getTarget ? e.getTarget() : null, {
            titre: 'Annuler à la date de la vente (' + jour + ')',
            avis: 'L\'annulation sera enregistrée au ' + jour + ' (caisse, recette, stock). Les états déjà édités de ce'
                    + ' jour (ticket Z, relevés, balance) vont changer.',
            confirmer: 'Annuler au ' + jour
        }, function (motif) {
            Ext.Ajax.request({
                timeout: 240000, method: 'POST',
                url: '../api/v1/vente-motifs/annulation-datee/' + rec.get('lgPREENREGISTREMENTID'),
                jsonData: {motifId: motif.motifId, commentaire: motif.commentaire},
                success: function (response) {
                    const o = Ext.JSON.decode(response.responseText, true) || {};
                    if (window.PrestigeToast) {
                        PrestigeToast.afficher(o.success ? 'Vente ' + rec.get('strREF') + ' annulée au ' + (o.dateEffet || jour) + '.'
                                : (o.msg || 'Annulation refusée.'), {niveau: o.success ? 'ok' : 'erreur',
                            titre: 'Annulation à la date de la vente'});
                    }
                    if (o.success) {
                        /* plan du 21/12, point 5 : ticket d'annulation imprime directement, comme l'annulation habituelle */
                        if (o.ref) {
                            me.onPrintTicket(o.ref, rec.get('lgTYPEVENTEID'));
                        }
                        me.doSearch();
                    }
                },
                failure: function () {
                    if (window.PrestigeToast) {
                        PrestigeToast.afficher('L\'opération a échoué : réessayer.', {niveau: 'erreur',
                            titre: 'Annulation à la date de la vente'});
                    }
                }
            });
        });
    },
    doInitStore: function () {
        const me = this;
        if (me.annulationDatee === null && !me.droitDateeLu) {
            me.droitDateeLu = true;
            me.chargerDroitAnnulationDatee(function () {
                const g = me.getVentemanagerGrid();
                if (g && g.getView && !g.isDestroyed) {
                    g.getView().refresh();
                }
            });
        }
        const vue = me.getVentemanager();
        me.montrerReimpressions(vue);
        /* retour d'une modification refusee (aucun changement) : memes criteres, meme page */
        if (me.filtresRetour && vue && vue.data && vue.data.retourModification) {
            me.restaurerFiltres(me.filtresRetour);
            me.filtresRetour = null;
            me.doBeforechange();
            me.getVentemanagerGrid().getStore().loadPage(me.getVentemanagerGrid().getStore().currentPage, {params: me.criteres()});
            me.checkIfODVersion();
            return;
        }
        me.doSearch();
        me.checkIfODVersion();
    },
    onSpecialKey: function (field, e, options) {
        if (e.getKey() === e.ENTER) {
            const me = this;
            me.doSearch();
        }
    },
    doSearch: function () {
        const me = this;
        me.getVentemanagerGrid().getStore().load({params: me.criteres()});
        const reimpressions = me.getVentemanagerGrid().down('#controleReimpressions') || Ext.ComponentQuery.query('ventemanager #controleReimpressions')[0];
        if (reimpressions && reimpressions.compte) {
            me.compterReimpressions(reimpressions);
        }
    },
    /* Le fichier est produit par le serveur avec les criteres affiches. On passe par window.location et
     * non par Ext.Ajax : la reponse est un fichier, c'est au navigateur de le prendre en charge. */
    onExporterExcel: function () {
        const me = this;
        const criteres = me.criteres();
        const morceaux = [];
        Ext.Object.each(criteres, function (cle, valeur) {
            if (valeur !== null && valeur !== undefined && valeur !== '') {
                morceaux.push(encodeURIComponent(cle) + '=' + encodeURIComponent(valeur));
            }
        });
        window.location = '../api/v1/ventestats/excel?' + morceaux.join('&');
    },
    /* demande du 04/12 : edition PDF de la liste, avec les criteres affiches (memes ventes que l'ecran et l'export
     * Excel). Pendant la preparation, le bouton le dit lui-meme et ne reprend pas un second clic. */
    onImprimerPdf: function (btn) {
        const me = this;
        if (btn.vpEnCours) {
            return;
        }
        const libelle = btn.getText();
        const fin = function () {
            btn.vpEnCours = false;
            btn.setText(libelle);
            btn.enable();
        };
        btn.vpEnCours = true;
        btn.disable();
        btn.setText('PDF en préparation…');
        Ext.Ajax.request({
            url: '../api/v1/ventestats/pdf',
            method: 'GET',
            params: me.criteres(),
            timeout: 600000,
            success: function (reponse) {
                fin();
                const objet = Ext.JSON.decode(reponse.responseText, true) || {};
                if (objet.success && objet.url) {
                    window.open('..' + objet.url);
                } else {
                    Ext.MessageBox.alert('Message', Ext.String.htmlEncode(objet.msg || "L'édition n'a pas pu être générée."));
                }
            },
            failure: function (reponse) {
                fin();
                Ext.MessageBox.alert('Message', "L'édition n'a pas pu être générée (erreur " + reponse.status + ').');
            }
        });
    },
    toExportToJson: function (view, rowIndex, colIndex, item, e, rec, row) {
        window.location = '../api/v1/vente-depot/as/order/' + rec.get('lgPREENREGISTREMENTID');
    },
    goto: function (view, rowIndex, colIndex, item, e, rec, row) {
        /* verrou du double clic (15/10) : une seule ouverture tant que le serveur n'a pas repondu */
        const fin = window.PrestigeChargement ? PrestigeChargement.verrou('detail-vente', view, 'Ouverture du détail') : Ext.emptyFn;
        if (!fin) {
            return;
        }
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/ventestats/find-one/' + rec.get('lgPREENREGISTREMENTID'),
            callback: fin,
            success: function (response, options) {
                const result = Ext.JSON.decode(response.responseText, true);
                Ext.create('testextjs.view.vente.DetailVente', {vente: result.data}).show();
            }

        });
    },
    buildForm: function (rec, linkUrl) {
        const me = this;
        const form = Ext.create('Ext.window.Window',
                {
                    extend: 'Ext.window.Window',
                    autoShow: true,
                    height: 320,
                    width: '50%',
                    modal: true,
                    title: 'Mise à jour des infos du client',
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
                                type: 'fit',
                                align: 'stretch'
                            },
                            items: [

                                {
                                    xtype: 'fieldset',
                                    title: 'Information sur le client',
                                    layout: 'anchor',
                                    defaults: {
                                        anchor: '100%',
                                        xtype: 'textfield',
                                        msgTarget: 'side',
                                        labelAlign: 'right',
                                        labelWidth: 115
                                    },
                                    items: [
                                        {
                                            fieldLabel: 'Nom',
                                            emptyText: 'Nom',
                                            name: 'strFIRSTNAME',
                                            height: 35,
                                            allowBlank: false,
                                            enableKeyEvents: true,
                                            listeners: {
                                                afterrender: function (field) {
                                                    field.focus(true, 50);
                                                },
                                                specialKey: function (field, e) {
                                                    if (e.getKey() === e.ENTER) {
                                                        let formulaire = field.up('form');
                                                        me.updateInfosvente(form, formulaire, rec, linkUrl);
                                                    }
                                                }
                                            }

                                        }, {
                                            fieldLabel: 'Prénom',
                                            emptyText: 'Prénom',
                                            name: 'strLASTNAME',
                                            height: 35,
                                            allowBlank: false,
                                            enableKeyEvents: true,
                                            listeners: {
                                                specialKey: function (field, e) {
                                                    if (e.getKey() === e.ENTER) {
                                                        let formulaire = field.up('form');
                                                        me.updateInfosvente(form, formulaire, rec, linkUrl);
                                                    }
                                                }
                                            }

                                        },
                                        {
                                            fieldLabel: 'Téléphone',
                                            emptyText: 'Téléphone',
                                            name: 'strADRESSE',
                                            height: 35,
                                            regex: /[0-9.]/,
                                            allowBlank: false,
                                            enableKeyEvents: true,
                                            listeners: {
                                                specialKey: function (field, e) {
                                                    if (e.getKey() === e.ENTER) {
                                                        const formulaire = field.up('form');
                                                        me.updateInfosvente(form, formulaire, rec, linkUrl);
                                                    }
                                                }
                                            }
                                        },
                                        {
                                            xtype: 'hiddenfield',
                                            name: 'lgTYPECLIENTID',
                                            value: '6',
                                            allowBlank: false
                                        },
                                        {
                                            xtype: "radiogroup",
                                            fieldLabel: "Genre",
                                            allowBlank: true,
                                            vertical: true,
                                            items: [
                                                {boxLabel: 'Féminin', name: 'strSEXE', inputValue: 'F'},
                                                {boxLabel: 'Masculin', name: 'strSEXE', inputValue: 'M'}
                                            ]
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
                                                me.updateInfosvente(form, formulaire, rec, linkUrl);
                                            }
                                        },
                                        {
                                            xtype: 'button',
                                            text: 'Annuler',
                                            handler: function (btn) {
                                                form.destroy();
                                            }

                                        }
                                    ]
                                }
                            ]
                        }
                    ]

                });
    },
    buildLambdaClientGrid: function (rec, linkUrl) {
        const me = this;
        const form = Ext.create('Ext.window.Window',
                {
                    extend: 'Ext.window.Window',
                    autoShow: true,
                    height: 390,
                    width: '50%',
                    modal: true,
                    title: 'Mise à jour des infos du client',
                    closeAction: 'destroy',
                    maximizable: true,
                    closable: true,
                    layout: {
                        type: 'vbox',
                        align: 'stretch'
                    },
                    items: [{

                            xtype: 'grid',
                            itemId: 'lambdaClientGrid',
                            selModel: {
                                selType: 'rowmodel',
                                mode: 'SINGLE'
                            },
                            store: Ext.create('Ext.data.Store', {
                                autoLoad: false,
                                pageSize: null,
                                model: 'testextjs.model.caisse.ClientLambda',
                                proxy: {
                                    type: 'ajax',
                                    url: '../api/v1/client/lambda',
                                    reader: {
                                        type: 'json',
                                        root: 'data',
                                        totalProperty: 'total'
                                    }
                                }

                            }),
                            height: 'auto',
                            minHeight: 350,
                            columns: [
                                {
                                    text: '#',
                                    width: 30,
                                    dataIndex: 'lgCLIENTID',
                                    hidden: true

                                },
                                {
                                    xtype: 'rownumberer',
                                    text: 'LG',
                                    width: 45,
                                    sortable: true
                                }, {
                                    text: 'Nom',
                                    flex: 1,
                                    sortable: true,
                                    dataIndex: 'strFIRSTNAME'
                                }, {
                                    header: 'Prénom(s)',
                                    dataIndex: 'strLASTNAME',
                                    flex: 1

                                },
                                {
                                    header: 'Téléphone',
                                    dataIndex: 'strADRESSE',
                                    flex: 1

                                },
                                {
                                    header: 'E-mail',
                                    dataIndex: 'email',
                                    flex: 1

                                },
                                {
                                    xtype: 'actioncolumn',
                                    width: 30,
                                    sortable: false,
                                    menuDisabled: true,
                                    items: [
                                        {
                                            icon: 'resources/images/icons/add16.gif',
                                            tooltip: 'Ajouter',
                                            scope: this,
                                            handler: function (view, rowIndex, colIndex, item, e, record, row) {
                                                const progress = Ext.MessageBox.wait('Veuillez patienter . . .', 'En cours de traitement!');
                                                Ext.Ajax.request({
                                                    method: 'PUT',
                                                    url: '../api/v1/vente/update-vno-client/' + rec.get('lgPREENREGISTREMENTID') + '/' + record.get('lgCLIENTID'),

                                                    success: function (response, options) {
                                                        progress.hide();
                                                        form.destroy();
                                                        window.open(linkUrl);
                                                        me.doSearch();
                                                    },
                                                    failure: function (response, options) {
                                                        progress.hide();
                                                        Ext.Msg.alert("Message", 'Erreur du système ' + response.status);
                                                    }

                                                });


                                            }

                                        }]
                                }],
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
                                            text: 'Annuler',
                                            handler: function () {
                                                form.destroy();
                                            }

                                        }
                                    ]
                                },

                                {
                                    xtype: 'toolbar',
                                    dock: 'top',
                                    ui: 'footer',
                                    items: [
                                        {
                                            xtype: 'textfield',
                                            itemId: 'queryClientLambda',
                                            rechercheSansSigne: true, // plan du 11/12, point 4 : ni espace, ni - * + en tete
                                            emptyText: 'Taper ici pour rechercher',
                                            width: '60%',
                                            height: 35,
                                            enableKeyEvents: true,
                                            listeners: {
                                                specialKey: function (field, e) {
                                                    if (e.getKey() === e.ENTER) {
                                                        form.query('#lambdaClientGrid')[0].getStore().load({
                                                            params: {
                                                                query: field.getValue()
                                                            }
                                                        });
                                                    }
                                                }

                                            }
                                        }, '-', {
                                            text: 'rechercher',
                                            tooltip: 'rechercher',
                                            scope: this,
                                            itemId: 'btnRechercheLambda',
                                            iconCls: 'searchicon',
                                            handler: function (buton) {
                                                const query = form.query('#queryClientLambda')[0];

                                                form.query('#lambdaClientGrid')[0].getStore().load({
                                                    params: {
                                                        query: query.getValue()
                                                    }
                                                });

                                            }

                                        },
                                        '-', {
                                            text: 'Nouveau client',
                                            scope: this,
                                            itemId: 'btnAddNewLambda',
                                            icon: 'resources/images/icons/add16.gif',
                                            handler: function () {
                                                form.destroy();
                                                me.buildForm(rec, linkUrl);
                                            }

                                        }
                                    ]
                                }
                            ]


                        }]});
    }
});
