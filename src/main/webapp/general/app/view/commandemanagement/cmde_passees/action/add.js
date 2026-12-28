/* global Ext */

var url_services_transaction_order_add = '../webservices/commandemanagement/order/ws_transaction.jsp?mode=';
var url_services_data_etatarticle = '../webservices/configmanagement/etatarticle/ws_data.jsp';
var url_services_transaction_etatarticle = '../webservices/configmanagement/etatarticle/ws_transaction.jsp?mode=';

var Oview;
var Omode;
var Me;
var ref;
var montantachat;

Ext.define('testextjs.view.commandemanagement.cmde_passees.action.add', {
    extend: 'Ext.window.Window',
    xtype: 'addbonlivraisonOreder',
    id: 'addbonlivraisonOrederID',
    requires: [
        'Ext.form.*',
        'Ext.window.Window',
        'testextjs.view.commandemanagement.order.EnvoiPharmaMl',
        'testextjs.view.commandemanagement.cmde_passees.MontantBl',
        'testextjs.view.commandemanagement.cmde_passees.ControleTva'
    ],
    config: {
        odatasource: '',
        idOrder: '',
        /* demande du 01/12 : numero de BL lu a l'import de la commande, propose dans « NUMERO BL » */
        numeroBl: '',
        montantachat: '',
        parentview: '',
        mode: '',
        titre: ''
    },
    initComponent: function () {
        /* retour support du 18/11 (R4) : « CREER BON DE LIVRAISON » clique deux fois ouvrait deux fenetres aux memes
           identifiants ; le second « Enregistrer » tombait sur une fenetre detruite. Une seule fenetre a la fois : un
           second clic ramene celle qui est ouverte. */
        var ouverte = Ext.getCmp('fenetreCreerBl');
        if (ouverte) {
            ouverte.toFront();
            return;
        }

        Oview = this.getParentview();
        montantachat = this.getMontantachat();

        Omode = this.getMode();
        var Oodatasource = this.getOdatasource(), idOrder = (Omode == "create" ? this.getIdOrder() : Oodatasource.str_ORDER_REF);
        //alert("idOrder 2  " + idOrder);
        Me = this;
        /* demande du 01/12 : numero semblable en attente de « Créer quand même ? » (aucun a l'ouverture) */
        Me.semblableEnAttente = null;




        var form = new Ext.form.Panel({
            bodyPadding: 10,
            fieldDefaults: {
                labelAlign: 'right',
                labelWidth: 115,
                msgTarget: 'side'
            },
            items: [{
                    /* retours du 08/10 (11) : bon de livraison valorise recu par PharmaML */
                    xtype: 'container', id: 'blvPmlZone', hidden: true, margin: '0 0 8 0', layout: 'anchor',
                    items: [{
                            xtype: 'combo', id: 'cmbBlvPml', fieldLabel: 'BLV PharmaML', labelAlign: 'right', labelWidth: 115, anchor: '100%',
                            queryMode: 'local', editable: false, forceSelection: true, displayField: 'libelle', valueField: 'id',
                            store: Ext.create('Ext.data.Store', {fields: ['id', 'libelle', 'refLivraison', 'date', 'montantHt', 'montantTaxes', 'rattache', 'utilise']}),
                            listeners: {select: function (c, recs) {
                                    Me.appliquerBlv(recs && recs[0] ? recs[0] : null);
                                }}
                        }, {xtype: 'component', id: 'infoBlvPml', cls: 'blv-info', margin: '2 0 0 120'}]
                }, {
                    xtype: 'fieldset',
                    //   width: 55,
                    title: 'Saisie du bon de livraison',
                    defaultType: 'textfield',
                    defaults: {
                        anchor: '100%'
                    },
                    items: [
                        {
                            fieldLabel: 'ID Commande',
                            name: 'lg_ORDER_ID',
                            id: 'lg_ORDER_ID',
                            disabled: true,
                            value: idOrder,
                            hidden: true
                        },
                        {
                            xtype: 'displayfield',
                            fieldLabel: 'REF CMD:',
                            name: 'str_REF_',
                            id: 'str_REF_',
                            fieldStyle: "color:blue;",
                            value: "0"
                        },
                        {
                            fieldLabel: 'NUMERO BL:',
                            emptyText: 'NUMERO BL',
                            name: 'str_REF_LIVRAISON',
                            allowBlank: false,
                            id: 'str_REF_LIVRAISON',
                            enableKeyEvents: true,
                            /* retour du 06/12 : numero a caractere special refuse (« N°01812420 ») ; le numero deja
                               porte par un BL existant reste accepte tant qu'il ne change pas */
                            validator: function (v) {
                                return Me.refusCaracteresBl(v);
                            },
                            /* la question ne vaut que pour le numero affiche : elle s'efface s'il change vraiment
                               (un « change » tardif de la meme valeur arrive apres la reponse) */
                            listeners: {change: function (champ, valeur) {
                                    if (Me.semblableEnAttente && Ext.String.trim(valeur || '').toUpperCase() !== Me.semblableEnAttente) {
                                        Me.oublierSemblable();
                                    }
                                }}
                        },
                        /*
                         * demande du 01/12 : un BL au numero semblable existe (R7-123 pour R7123, BKE/765220 pour
                         * BKE-765220) ; il est affiche ici et « Enregistrer » devient « Créer quand même ? » (pas de
                         * fenetre surgissante). Annuler, ou changer le numero, n'en cree aucun.
                         */
                        {
                            xtype: 'component',
                            id: 'infoNumeroSemblable',
                            hidden: true,
                            style: 'color:#b45309;font-weight:bold;margin:0 0 6px 105px;'
                        },
                        /* retours du 09/10 (5) : N° de sequence client imprime sur le BL, facultatif (pointage) */
                        {
                            fieldLabel: 'N° SÉQUENCE:',
                            emptyText: 'Facultatif (ex. 48)',
                            name: 'str_SEQ_CLIENT',
                            id: 'str_SEQ_CLIENT',
                            allowBlank: true,
                            maxLength: 20,
                            enforceMaxLength: true,
                            maskRe: /[A-Za-z0-9 .\/-]/,
                            enableKeyEvents: true
                        },
                        {
                            xtype: 'datefield',
                            fieldLabel: 'Date BL',
                            name: 'dt_DATE_LIVRAISON',
                            id: 'dt_DATE_LIVRAISON',
                            submitFormat: 'Y-m-d',
                            allowBlank: false,
                            blankText: 'La date du BL est obligatoire',
                            /* plan du 03/12, point 9c : vide a l'ouverture (la date du jour affichee d'office n'etait
                               pas toujours corrigee) ; sa saisie est obligatoire */
                            emptyText: 'jj/mm/aaaa',
                            maxValue: new Date(),
                            enableKeyEvents: true
                        },
                        {
                            fieldLabel: 'Montant Hors Taxe',
                            emptyText: 'Montant Hors Taxe',
                            name: 'int_MHT',
                            allowBlank: false,
                            id: 'int_MHT',
                            maskRe: /[0-9.]/,
                            minValue: 0,
                            enableKeyEvents: true,
                            listeners: {change: function () {
                                    Me.afficherTtc();
                                    Me.afficherFrais();
                                    Me.relireTva();
                                }}
                        },
                        /* demande du 24/12 : grossiste a la case « Ajout frais d'expédition » cochee : frais obligatoires
                           (0 admis), compris dans le montant hors taxe ; masque pour les autres grossistes */
                        {
                            fieldLabel: 'Frais d\'expédition',
                            emptyText: 'Obligatoire (0 si aucun)',
                            name: 'fraisExpedition',
                            id: 'fraisExpeditionBl',
                            hidden: true,
                            maskRe: /[0-9.]/,
                            maxLength: 12,
                            enforceMaxLength: true,
                            enableKeyEvents: true,
                            listeners: {change: function () {
                                    Me.afficherFrais();
                                    Me.relireTva();
                                }}
                        },
                        {
                            xtype: 'component',
                            id: 'infoFraisBl',
                            hidden: true,
                            style: 'color:#5a6b7d;font-size:11px;margin:0 0 5px 120px;'
                        },
                        {
                            fieldLabel: 'Montant TVA',
                            emptyText: 'Montant TVA',
                            name: 'int_TVA',
                            allowBlank: false,
                            id: 'int_TVA',
                            maskRe: /[0-9.]/,
                            minValue: 0,
                            enableKeyEvents: true,
                            listeners: {change: function () {
                                    Me.afficherTtc();
                                    if (Ext.getCmp('controleTvaBl')) {
                                        Ext.getCmp('controleTvaBl').tvaChangee();
                                    }
                                }}
                        },
                        /* demande du 26/12 : TVA des produits de la commande, comparee a la saisie */
                        Ext.create('testextjs.view.commandemanagement.cmde_passees.ControleTva', {
                            id: 'controleTvaBl',
                            champTva: function () {
                                return Ext.getCmp('int_TVA');
                            },
                            champHt: function () {
                                return Ext.getCmp('int_MHT');
                            },
                            bouton: function () {
                                return Ext.getCmp('fenetreCreerBl').down('#btnEnregistrerBl');
                            },
                            adresse: function () {
                                return Omode == "create" ? '../api/v1/commande/' + encodeURIComponent(idOrder) + '/tva-attendue' : null;
                            },
                            parametres: function () {
                                var frais = Ext.getCmp('fraisExpeditionBl');
                                return {
                                    frais: frais.isHidden() ? null : testextjs.view.commandemanagement.cmde_passees.MontantBl.francs(frais.getValue()),
                                    blv: Ext.getCmp('cmbBlvPml').getValue()
                                };
                            },
                            texteBouton: function () {
                                return Me.semblableEnAttente ? 'Créer quand même ?' : 'Enregistrer';
                            }
                        }),
                        /* plan du 03/12, point 9c : montant TTC (HT + TVA saisis), comme le serveur l'enregistre */
                        {
                            xtype: 'displayfield',
                            fieldLabel: 'Montant TTC',
                            id: 'int_TTC_BL',
                            cls: 'bl-ttc-champ',
                            value: '0 F CFA'
                        }
                    ]
                }]
        });


        if (Omode == "create") {
            Ext.getCmp('str_REF_').setValue(this.getOdatasource());
            if (this.getNumeroBl()) {
                Ext.getCmp('str_REF_LIVRAISON').setValue(this.getNumeroBl());
            }
        } else {
            Ext.getCmp('str_REF_').setValue(Oodatasource.str_ORDER_REF);
            Ext.getCmp('str_REF_LIVRAISON').setValue(Oodatasource.str_BL_REF);
            /* retour du 06/12 : le numero d'un BL existant n'est pas refuse s'il ne change pas */
            this.refBlInitiale = Oodatasource.str_BL_REF;
            Ext.getCmp('dt_DATE_LIVRAISON').setValue(Oodatasource.dt_DATE_LIVRAISON);
            Ext.getCmp('int_MHT').setValue(Oodatasource.int_ORDER_PRICE);
            Ext.getCmp('int_TVA').setValue(Oodatasource.int_TVA);
        }


        //Initialisation des valeur

        Me.afficherTtc();

        var win = new Ext.window.Window({
            id: 'fenetreCreerBl',
            /* plan du 03/12, point 9a : la fenetre est modale */
            modal: true,
            defaultFocus: 'str_REF_LIVRAISON',
            autoShow: true,
            title: this.getTitre(),
            width: 500,
            height: 350,
            minWidth: 300,
            minHeight: 200,
            layout: 'fit',
            plain: true,
            items: form,
            buttons: [{
                    text: 'Enregistrer',
                    itemId: 'btnEnregistrerBl',
                    handler: this.onbtncreerbl
//                    handler: this.onbtnsave
                }, {
                    text: 'Annuler',
                    handler: function () {
                        win.close();
                    }
                }]
        });
        if (Omode == "create") {
            Me.chargerBlv(idOrder, win);
            Me.chargerFrais(idOrder);
            Ext.getCmp('controleTvaBl').lire();
        }
        Me.brancherEntree(win);
        /* plan du 03/12, point 9c : le curseur est dans le numero de BL a l'ouverture */
        Ext.getCmp('str_REF_LIVRAISON').focus(true, 150);

    },

    /** Plan du 03/12, point 9c : champ bleu « Montant TTC » = HT + TVA saisis. */
    afficherTtc: function () {
        var champ = Ext.getCmp('int_TTC_BL'), ht = Ext.getCmp('int_MHT'), tva = Ext.getCmp('int_TVA');
        if (champ && ht && tva) {
            champ.setValue(testextjs.view.commandemanagement.cmde_passees.MontantBl.libelle(ht.getValue(), tva.getValue()));
        }
    },

    relireTva: function () {
        var c = Ext.getCmp('controleTvaBl');
        if (c && Ext.getCmp('fenetreCreerBl')) {
            c.lireBientot();
        }
    },

    /** Demande du 24/12 : la case du grossiste de la commande, et les frais lus a l'import (repris dans le champ). */
    chargerFrais: function (idOrder) {
        Me.fraisLus = false;
        Me.fraisAttente = null;
        Ext.Ajax.request({
            url: '../api/v1/commande/' + encodeURIComponent(idOrder) + '/frais-expedition',
            method: 'GET',
            success: function (resp) {
                var r = Ext.JSON.decode(resp.responseText, true) || {}, champ = Ext.getCmp('fraisExpeditionBl');
                /* fenetre fermee, ou rouverte pour une autre commande, avant la reponse */
                if (!champ || !r.success || !r.actif || Ext.getCmp('lg_ORDER_ID').getValue() !== idOrder) {
                    return;
                }
                Me.montrerFrais();
                if (r.frais !== null && r.frais !== undefined && !champ.getValue()) {
                    champ.setValue(String(r.frais));
                }
            },
            /* lecture finie, reussie ou non (non : le serveur refait le controle) : un « Enregistrer » en attente repart */
            callback: function () {
                var champ = Ext.getCmp('lg_ORDER_ID'), attente = Me.fraisAttente;
                if (!champ || champ.getValue() !== idOrder) {
                    return;
                }
                Me.fraisLus = true;
                Me.fraisAttente = null;
                if (attente) {
                    attente();
                }
            }
        });
    },

    montrerFrais: function () {
        var champ = Ext.getCmp('fraisExpeditionBl'), win = Ext.getCmp('fenetreCreerBl');
        if (champ && champ.isHidden()) {
            champ.show();
            Ext.getCmp('infoFraisBl').show();
            win.setHeight(win.getHeight() + 50);
            Me.afficherFrais();
        }
    },

    /** Montant de la commande (produits), en nombre ; null s'il n'est pas connu. */
    montantProduits: function () {
        var n = montantachat === null || montantachat === undefined || montantachat === '' ? NaN : Number(montantachat);
        return isNaN(n) ? null : n;
    },

    /** Sous le champ : commande + frais = HT attendu de la facture, a comparer au montant hors taxe saisi. */
    afficherFrais: function () {
        var champ = Ext.getCmp('fraisExpeditionBl'), info = Ext.getCmp('infoFraisBl'), produits = Me.montantProduits();
        if (!champ || !info || champ.isHidden()) {
            return;
        }
        var M = testextjs.view.commandemanagement.cmde_passees.MontantBl, brut = Ext.String.trim(champ.getValue() || ''),
                frais = brut === '' ? null : M.francs(brut), ht = M.francs(Ext.getCmp('int_MHT').getValue());
        if (brut !== '') {
            champ.clearInvalid();
        }
        if (frais === null || produits === null) {
            info.update('Compris dans le montant hors taxe de la facture.');
            return;
        }
        var ecart = Ext.getCmp('int_MHT').getValue() && ht !== produits + frais;
        info.update('Commande ' + M.formater(produits) + ' + frais ' + M.formater(frais) + ' = <b' + (ecart ? ' style="color:#b45309"' : '') + '>'
                + M.formater(produits + frais) + '</b> attendu en montant hors taxe');
    },

    /**
     * Frais a envoyer : null si le champ n'est pas demande ; false si la saisie est a reprendre (message a cote du
     * champ, curseur dessus, aucune fenetre).
     */
    fraisSaisis: function (ht) {
        var champ = Ext.getCmp('fraisExpeditionBl');
        if (!champ || champ.isHidden()) {
            return null;
        }
        /* la derniere frappe est signalee avec 50 ms de retard : prise maintenant, elle n'effacera pas le message */
        champ.checkChange();
        Ext.getCmp('int_MHT').checkChange();
        var brut = Ext.String.trim(champ.getValue() || ''), msg = null,
                frais = testextjs.view.commandemanagement.cmde_passees.MontantBl.francs(brut);
        if (brut === '') {
            msg = 'Frais d\'expédition obligatoires pour ce grossiste : saisissez le montant (0 s\'il n\'y en a pas)';
        } else if (frais === null) {
            msg = 'Frais d\'expédition invalides';
        } else if (ht !== '' && ht !== null && frais > ht) {
            msg = 'Les frais d\'expédition dépassent le montant hors taxe, qui les comprend';
        }
        if (msg) {
            Me.refuserFrais(msg);
            return false;
        }
        return frais;
    },

    refuserFrais: function (msg) {
        var champ = Ext.getCmp('fraisExpeditionBl'), info = Ext.getCmp('infoFraisBl');
        Me.montrerFrais();
        champ.markInvalid(msg);
        info.update('<span style="color:#b91c1c;font-weight:bold">' + Ext.String.htmlEncode(msg) + '</span>');
        champ.focus(true);
    },

    /**
     * Plan du 03/12, point 9c : Entree passe au champ suivant (numero, sequence, date, HT, TVA), puis au bouton
     * « Enregistrer » ; Entree sur le bouton l'actionne. Calendrier ouvert : Entree y choisit la date, sans avancer.
     */
    brancherEntree: function (win) {
        var ordre = ['str_REF_LIVRAISON', 'str_SEQ_CLIENT', 'dt_DATE_LIVRAISON', 'int_MHT', 'fraisExpeditionBl', 'int_TVA'];
        Ext.each(ordre, function (id, i) {
            var champ = Ext.getCmp(id);
            if (!champ) {
                return;
            }
            champ.on('specialkey', function (f, e) {
                if (e.getKey() !== e.ENTER || (f.isExpanded === true)) {
                    return;
                }
                e.stopEvent();
                /* focus immediat : une frappe rapide apres Entree va bien dans le champ suivant */
                var rang = i + 1;
                while (rang < ordre.length && Ext.getCmp(ordre[rang]).isHidden()) {
                    rang++;
                }
                var suivant = rang < ordre.length ? Ext.getCmp(ordre[rang]) : null;
                if (suivant) {
                    suivant.focus(true);
                } else {
                    win.down('#btnEnregistrerBl').focus();
                }
            });
        });
        /* Entree sur « Enregistrer » : meme action qu'un clic (une seule fois : l'evenement est arrete) */
        var bouton = win.down('#btnEnregistrerBl');
        bouton.getEl().on('keydown', function (e) {
            if (e.getKey() === e.ENTER) {
                e.stopEvent();
                if (!bouton.isDisabled()) {
                    bouton.handler.call(bouton, bouton, e);
                }
            }
        });
    },

    /** Retours du 08/10 (11) : BLV recus pour cette commande ; le premier rattache pre-remplit la saisie. */
    chargerBlv: function (idOrder, win) {
        Ext.Ajax.request({
            url: '../api/v1/pharma/blv/commande/' + encodeURIComponent(idOrder),
            method: 'GET',
            success: function (resp) {
                var r = Ext.JSON.decode(resp.responseText, true) || {}, zone = Ext.getCmp('blvPmlZone'), cmb = Ext.getCmp('cmbBlvPml');
                if (!zone || !r.success || !r.data || !r.data.length) {
                    return;
                }
                var E = testextjs.view.commandemanagement.order.EnvoiPharmaMl, data = [{id: '', libelle: 'Aucun (saisie manuelle)'}], choix = null;
                Ext.each(r.data, function (b) {
                    data.push(Ext.apply({libelle: E.libelleBlv(b)}, b));
                    if (!choix && b.rattache && !b.utilise) {
                        choix = b.id;
                    }
                });
                cmb.getStore().loadData(data);
                zone.show();
                win.setHeight(win.getHeight() + 70);
                cmb.setValue(choix || '');
                Me.appliquerBlv(cmb.getStore().findRecord('id', choix || '', 0, false, false, true));
            }
        });
    },

    appliquerBlv: function (rec) {
        var info = Ext.getCmp('infoBlvPml');
        if (!info) {
            return;
        }
        /* les quantites livrees du BLV changent la TVA des produits */
        Me.relireTva();
        if (!rec || !rec.get('id')) {
            info.update('<span class="blv-muet">Saisie manuelle : les quantités reçues viennent de la réponse du grossiste.</span>');
            return;
        }
        Ext.getCmp('str_REF_LIVRAISON').setValue(rec.get('refLivraison'));
        var d = rec.get('date') ? Ext.Date.parse(rec.get('date'), 'Y-m-d') : null;
        if (d && d <= new Date()) {
            Ext.getCmp('dt_DATE_LIVRAISON').setValue(d);
        }
        if (rec.get('montantHt') !== null && rec.get('montantHt') !== undefined) {
            Ext.getCmp('int_MHT').setValue(rec.get('montantHt'));
        }
        if (rec.get('montantTaxes') !== null && rec.get('montantTaxes') !== undefined) {
            Ext.getCmp('int_TVA').setValue(rec.get('montantTaxes'));
        }
        info.update('Numéro, date, montants et quantités reçues repris du bon de livraison valorisé'
                + (rec.get('rattache') ? '' : ' <b>(non rattaché à cette commande : vérifiez)</b>')
                + ' · <a href="#" class="blv-voir" data-voir-blv="1">Voir le détail et les écarts</a>');
        var lien = info.getEl() && info.getEl().down('[data-voir-blv]');
        if (lien) {
            lien.on('click', function (e) {
                e.stopEvent();
                testextjs.view.commandemanagement.order.EnvoiPharmaMl.voirBlv(rec.get('id'), Ext.getCmp('lg_ORDER_ID').getValue());
            });
        }
    },

    /** Retour du 06/12 : true si le numero est admis, sinon le message (meme regle que le serveur, RegleNumeroBl). */
    refusCaracteresBl: function (v) {
        var t = Ext.String.trim(v || ''), initial = Ext.String.trim(this.refBlInitiale || '');
        if (!t || (initial && t.toUpperCase() === initial.toUpperCase())) {
            return true;
        }
        var fautifs = Ext.Array.unique(t.match(/[^A-Za-z0-9\-\/._ ]/g) || []);
        return fautifs.length ? 'Numéro de BL : caractères non admis (' + fautifs.join(' ')
                + '). Seuls les lettres sans accent, les chiffres, - / . _ et l’espace sont acceptés (ex. 01812420 au lieu de N°01812420).' : true;
    },

    onbtncreerbl: function (button) {
        var champRef = Ext.getCmp('str_REF_LIVRAISON');
        if (champRef && Me.refusCaracteresBl(champRef.getValue()) !== true) {
            champRef.validate();
            champRef.focus(true);
            return;
        }
        var today = new Date();
        var dd = today.getDate();
        var mm = today.getMonth() + 1; //January is 0!
        var yyyy = today.getFullYear();

        if (dd < 10) {
            dd = '0' + dd;
        }

        if (mm < 10) {
            mm = '0' + mm;
        }
        today = yyyy + '/' + mm + '/' + dd;
        var url_transaction = url_services_transaction_order_add + (Omode == "create" ? 'createBL' : 'updateBL');
        var int_TVA = 0;
        var str_REF_LIVRAISON = Ext.getCmp('str_REF_LIVRAISON').getValue();
        var dt_DATE_LIVRAISON = Ext.getCmp('dt_DATE_LIVRAISON').getSubmitValue();
        var int_MHT = Ext.getCmp('int_MHT').getValue();
        if (Ext.getCmp('int_TVA').getValue() != null) {
            int_TVA = Ext.getCmp('int_TVA').getValue();
        }
        /* defaut du 04/12 : le serveur attend des francs entiers ; un montant saisi avec decimales (« 1250.5 ») etait
           refuse et le BL n'etait pas cree. Chaque montant est arrondi au franc, comme le champ bleu l'affiche. */
        var montant = testextjs.view.commandemanagement.cmde_passees.MontantBl;
        if (int_MHT !== "" && int_MHT !== null) {
            if (montant.francs(int_MHT) === null) {
                Ext.getCmp('int_MHT').markInvalid('Montant HT invalide');
                Ext.getCmp('int_MHT').focus(true);
                return;
            }
            int_MHT = montant.francs(int_MHT);
        }
        if (int_TVA !== "" && int_TVA !== null) {
            if (montant.francs(int_TVA) === null) {
                Ext.getCmp('int_TVA').markInvalid('Montant TVA invalide');
                Ext.getCmp('int_TVA').focus(true);
                return;
            }
            int_TVA = montant.francs(int_TVA);
        }

        //var int_HTTC = Ext.getCmp('int_HTTC').getValue();

        //  alert("str_REF_LIVRAISON "+str_REF_LIVRAISON);
        /* plan du 03/12, point 9c : la date du BL est obligatoire ; rappel dans le champ, curseur dessus */
        var champDate = Ext.getCmp('dt_DATE_LIVRAISON');
        if (str_REF_LIVRAISON !== "" && !champDate.getValue()) {
            champDate.markInvalid('La date du BL est obligatoire');
            champDate.focus(true);
            return;
        }
        if (str_REF_LIVRAISON === "" || dt_DATE_LIVRAISON === "" || int_MHT === "" || int_TVA === "") {
            Ext.MessageBox.alert('VALIDATION', 'Veuillez renseigner les champs vides svp!');
            return;
        }
        /* demande du 24/12 : la case du grossiste n'est pas encore lue : le clic attend la reponse */
        if (Omode == "create" && !Me.fraisLus) {
            if (!button.isDisabled()) {
                button.disable();
                Me.fraisAttente = function () {
                    if (!button.isDestroyed) {
                        button.enable();
                        Me.onbtncreerbl(button);
                    }
                };
            }
            return;
        }
        /* frais d'expedition obligatoires si la case du grossiste est cochee */
        var frais = Me.fraisSaisis(int_MHT);
        if (frais === false) {
            return;
        }
        /* demande du 26/12 : TVA gardee : la raison est obligatoire */
        if (Ext.getCmp('controleTvaBl').motif(int_TVA) === false) {
            return;
        }
        /* R4 (18/11) : grise des le premier clic, jusqu'a la reponse ; un double clic n'envoie qu'une fois */
        if (button.isDisabled()) {
            return;
        }
        /* un double clic juste apres « Créer quand même ? » ne vaut pas confirmation */
        if (Me.semblableArme && Date.now() - Me.semblableArme < 400) {
            return;
        }
        button.disable();


        if (Omode == "create") {
            /* demande du 24/12 : le HT de la facture comprend les frais d'expedition, la commande non */
            if (int_MHT != (frais ? Number(montantachat) + frais : montantachat)) {
                Ext.MessageBox.confirm('Attention!',
                        'Le prix d\'achat du bon de livraision est different du prix d\'achat machine' + (frais ? ' plus les frais d\'expédition' : '') + '. Voulez-vous continuer',
                        function (btn) {
                            if (btn == 'yes') {
                                Me.doCreateBL(button, url_transaction, Ext.getCmp('lg_ORDER_ID').getValue(), str_REF_LIVRAISON, dt_DATE_LIVRAISON, int_MHT, int_TVA, frais);
                            } else {
                                button.enable();
                            }
                        });

            } else {
                Me.doCreateBL(button, url_transaction, Ext.getCmp('lg_ORDER_ID').getValue(), str_REF_LIVRAISON, dt_DATE_LIVRAISON, int_MHT, int_TVA, frais);
            }
        } else {
            Me.doCreateBL(button, url_transaction, Ext.getCmp('lg_ORDER_ID').getValue(), str_REF_LIVRAISON, dt_DATE_LIVRAISON, int_MHT, int_TVA, frais);
        }


    },
    /* demande du 01/12 : la question s'affiche dans la fenetre, la confirmation se fait dans le bouton */
    demanderSemblable: function (button, ref, msg) {
        var info = Ext.getCmp('infoNumeroSemblable'), win = button.up('window');
        Me.semblableEnAttente = Ext.String.trim(ref || '').toUpperCase();
        Me.semblableArme = Date.now();
        if (info) {
            info.update(Ext.String.htmlEncode(msg || 'Un BL au numéro semblable existe déjà.'));
            if (info.isHidden()) {
                info.show();
                win.setHeight(win.getHeight() + 60);
            }
        }
        button.setText('Créer quand même ?');
        PrestigeConfirmation.armer(button);
    },
    oublierSemblable: function () {
        var info = Ext.getCmp('infoNumeroSemblable'), win = Ext.getCmp('fenetreCreerBl'),
                button = win ? win.down('#btnEnregistrerBl') : null;
        if (!Me.semblableEnAttente) {
            return;
        }
        Me.semblableEnAttente = null;
        Me.semblableArme = null;
        if (info && !info.isHidden()) {
            info.hide();
            win.setHeight(win.getHeight() - 60);
        }
        /* la TVA attend encore sa reponse : le bouton garde sa question */
        if (button && !Ext.getCmp('controleTvaBl').refus) {
            PrestigeConfirmation.desarmer(button);
            button.setText('Enregistrer');
        }
    },
    doCreateBL: function (button, Ovalue_add_url, Ofirstvalue_param, Osecondvalue_param, Othirdvalue_param, Ofourthvalue_param, Ofifthvalue_param, frais) {

        testextjs.app.getController('App').ShowWaitingProcess();
        Ext.Ajax.request({
            timeout: 240000,
//            url: Ovalue_add_url,
            url: '../api/v1/commande/creerbl',
            headers: {'Content-Type': 'application/json'},
            method: 'POST',
            params: Ext.JSON.encode({
                refParent: Ofirstvalue_param,
                ref: Osecondvalue_param,
                dtStart: Othirdvalue_param,
                value: Ofourthvalue_param,
                valueTwo: Ofifthvalue_param,
                /* demande du 24/12 : null si le champ n'est pas demande ; le serveur refait le controle */
                fraisExpedition: frais,
                /* demande du 01/12 : second clic sur « Créer quand même ? » pour ce meme numero */
                confirmerSemblable: !!Me.semblableEnAttente && Me.semblableEnAttente === Ext.String.trim(Osecondvalue_param || '').toUpperCase(),
                /* demande du 26/12 : cet ecran sait repondre au controle de la TVA */
                controleTva: true,
                motifTva: Ext.getCmp('controleTvaBl').motif(Ofifthvalue_param) || null,
                refTwo: Ext.getCmp('cmbBlvPml') ? (Ext.getCmp('cmbBlvPml').getValue() || null) : null,
                sequence: Ext.getCmp('str_SEQ_CLIENT') ? (Ext.String.trim(Ext.getCmp('str_SEQ_CLIENT').getValue() || '') || null) : null

            }),
            success: function (response)
            {
                testextjs.app.getController('App').StopWaitingProcess();
                const result = Ext.JSON.decode(response.responseText, true) || {};
                /* retours du 25/10 (point 8) : plus de message quand le BL est cree ; en cas d'echec, le message
                   reste et la fenetre aussi (la saisie n'est pas perdue) */
                if (result.success === false) {
                    if (!button.isDestroyed) {
                        button.enable();
                    }
                    if (result.code === 'NUMERO_BL_SEMBLABLE' && !button.isDestroyed) {
                        Me.demanderSemblable(button, Osecondvalue_param, result.msg);
                        return;
                    }
                    if (!button.isDestroyed && Ext.getCmp('controleTvaBl').refuser(result, result.msg, Ofifthvalue_param)) {
                        return;
                    }
                    if (/^FRAIS_EXPEDITION_/.test(result.code || '') && !button.isDestroyed) {
                        Me.refuserFrais(result.msg);
                        return;
                    }
                    Ext.MessageBox.alert('Création du bon de livraison', result.msg || 'Le bon de livraison n\'a pas été créé.');
                    return;
                }
                button.up('window').close();
                /* demande du 28/12 : fiches mises au taux de TVA du fichier importe */
                var fiches = result.fichesTva || [];
                if (fiches.length) {
                    PrestigeToast.afficher(Ext.Array.map(fiches.slice(0, 3), function (f) {
                        return f.nom + ' : ' + (f.avant === null ? 'aucun taux' : f.avant + ' %') + ' → ' + f.apres + ' %';
                    }).join(' ; ') + (fiches.length > 3 ? ' ; et ' + (fiches.length - 3) + ' autres' : ''), {niveau: 'ok', titre: 'TVA mise à jour sur ' + fiches.length + ' fiche' + (fiches.length > 1 ? 's' : '')});
                }

                testextjs.app.getController('App').onLoadNewComponentWithDataSource("bonlivraisonmanager", "", "", "");

            },
            failure: function (response)
            {
                testextjs.app.getController('App').StopWaitingProcess();
                if (!button.isDestroyed) {
                    button.enable();
                }
                Ext.JSON.decode(response.responseText, false);
                console.log("Bug " + response.responseText);
                Ext.MessageBox.alert('Error Message', response.responseText);

            }
        });
    }
});