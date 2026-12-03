/* global Ext */

/*
 * Ticket monnaie, lot 4 (analyse du 02/12/2026) : menu « Tickets monnaie » (SERVICE CLIENT, droit
 * P_TICKET_MONNAIE_CONSULTER). Le guichet saisit ou scanne le numero du ticket, voit son solde et ses mouvements, et
 * rembourse en especes (droit P_TICKET_MONNAIE_REMBOURSER), dans sa caisse ouverte.
 *  - Aucune fenetre : la confirmation se fait dans le bouton (premier clic « Confirmer ... ? », second clic
 *    remboursement), Echap l'annule.
 *  - Au-dela du plafond de remboursement (ou plafond a 0), un responsable approuve dans le volet, avec son compte.
 *  - Chaque demande porte une reference (X-Client-Ref) : rejouee apres une reponse perdue, elle rend le resultat deja
 *    enregistre au lieu de rembourser deux fois.
 *  - Le justificatif (nouveau solde) s'imprime a la suite ; « Réimprimer » donne un DUPLICATA.
 * Le lot 5 ajoute a cet ecran la liste, les filtres et l'historique.
 */
Ext.define('testextjs.view.caisseManager.TicketsMonnaie', {
    extend: 'Ext.panel.Panel',
    xtype: 'ticketsmonnaie',
    cls: 'tm-ecran',
    bodyPadding: 12,
    autoScroll: true,

    ETATS: {EN_COURS: 'En cours', SOLDE: 'Soldé', ANNULE: 'Annulé', BLOQUE: 'Bloqué'},
    TYPES: {CREATION: 'Création', UTILISATION: 'Utilisation', REMBOURSEMENT: 'Remboursement', CORRECTION: 'Correction',
        ANNULATION: 'Annulation'},

    initComponent: function () {
        var me = this;
        Ext.applyIf(me, {
            items: [{
                    xtype: 'container', layout: 'hbox', margin: '0 0 10 0', items: [
                        {xtype: 'textfield', itemId: 'tmNumero', fieldLabel: 'N° du ticket', labelWidth: 85, width: 300,
                            emptyText: 'Saisir ou scanner (TM...)', enableKeyEvents: true, selectOnFocus: true,
                            listeners: {
                                specialkey: function (f, e) {
                                    if (e.getKey() === e.ENTER) {
                                        me.chercher();
                                    }
                                }
                            }},
                        {xtype: 'button', itemId: 'tmChercher', text: 'Rechercher', iconCls: 'searchicon', cls: 'ordo-btn-primaire',
                            margin: '0 0 0 8', handler: function () {
                                me.chercher();
                            }}
                    ]
                }, {
                    xtype: 'component', itemId: 'tmFiche', html: ''
                }, {
                    xtype: 'container', itemId: 'tmRembourser', hidden: true, margin: '10 0 0 0', items: [
                        {xtype: 'numberfield', itemId: 'tmMontant', fieldLabel: 'Montant à rembourser (espèces)', labelWidth: 200,
                            width: 330, allowDecimals: false, minValue: 1, hideTrigger: true, enableKeyEvents: true, selectOnFocus: true,
                            listeners: {
                                change: function () {
                                    me.majBouton();
                                },
                                specialkey: function (f, e) {
                                    me.touche(e);
                                }
                            }},
                        {xtype: 'container', itemId: 'tmApprobation', hidden: true, layout: 'hbox', margin: '4 0 4 0', items: [
                                {xtype: 'textfield', itemId: 'tmApprobLogin', fieldLabel: 'Responsable', labelWidth: 85, width: 240,
                                    listeners: {specialkey: function (f, e) {
                                            me.touche(e);
                                        }}},
                                {xtype: 'textfield', itemId: 'tmApprobMdp', inputType: 'password', fieldLabel: 'Mot de passe',
                                    labelWidth: 85, width: 240, margin: '0 0 0 8',
                                    listeners: {specialkey: function (f, e) {
                                            me.touche(e);
                                        }}}
                            ]},
                        {xtype: 'container', layout: 'hbox', margin: '6 0 0 0', items: [
                                {xtype: 'button', itemId: 'tmValider', text: 'Rembourser', cls: 'ordo-btn-primaire', scale: 'medium',
                                    handler: function () {
                                        me.valider();
                                    }},
                                {xtype: 'button', itemId: 'tmAnnuler', text: 'Annuler (Échap)', cls: 'ordo-btn', scale: 'medium',
                                    margin: '0 0 0 8', hidden: true, handler: function () {
                                        me.annulerConfirmation();
                                    }}
                            ]}
                    ]
                }, {
                    xtype: 'component', itemId: 'tmMessage', margin: '10 0 0 0', html: ''
                }, {
                    xtype: 'component', itemId: 'tmImpression', html: ''
                }, {
                    xtype: 'container', itemId: 'tmApres', hidden: true, layout: 'hbox', margin: '6 0 0 0', items: [
                        {xtype: 'button', itemId: 'tmReimprimer', text: 'Réimprimer le justificatif', iconCls: 'printable', cls: 'ordo-btn',
                            handler: function () {
                                me.imprimer(me.dernierMouvement);
                            }}
                    ]
                }]
        });
        me.callParent(arguments);
        me.on('afterrender', function () {
            Ext.defer(function () {
                me.down('#tmNumero').focus(true);
            }, 200);
        });
    },

    e: function (t) {
        return Ext.String.htmlEncode(t === undefined || t === null ? '' : String(t));
    },

    f: function (n) {
        return Ext.util.Format.number(n || 0, '0,000').replace(/,/g, ' ') + ' F';
    },

    message: function (texte, ok) {
        this.down('#tmMessage').update(texte ? '<div class="tm-message" style="font-weight:bold;color:' + (ok ? '#15803d' : '#b91c1c')
                + '">' + this.e(texte) + '</div>' : '');
    },

    chercher: function () {
        var me = this, numero = Ext.String.trim(me.down('#tmNumero').getValue() || '').toUpperCase();
        me.annulerConfirmation();
        me.down('#tmApres').hide();
        me.message('');
        me.down('#tmImpression').update('');
        if (!numero) {
            me.message('Saisissez ou scannez le numéro du ticket.');
            return;
        }
        Ext.Ajax.request({
            method: 'GET', url: '../api/v1/tickets-monnaie/' + encodeURIComponent(numero),
            success: function (r) {
                var o = Ext.JSON.decode(r.responseText, true) || {};
                if (!o.success) {
                    me.ticket = null;
                    me.afficher(null);
                    me.message(o.msg || 'Ticket introuvable.');
                    return;
                }
                me.ticket = o.data;
                me.peutRembourser = o.peutRembourser;
                me.afficher(o.data);
            },
            failure: function (r) {
                var o = Ext.JSON.decode(r.responseText, true) || {};
                me.message(o.msg || 'Recherche impossible (connexion).');
            }
        });
    },

    afficher: function (t) {
        var me = this, fiche = me.down('#tmFiche'), volet = me.down('#tmRembourser');
        if (!t) {
            fiche.update('');
            volet.hide();
            return;
        }
        var lignes = (t.mouvements || []).map(function (m) {
            return '<tr><td>' + me.e(m.le) + '</td><td>' + me.e(me.TYPES[m.type] || m.type) + '</td><td class="tm-num">'
                    + (m.soldeApres < m.soldeAvant ? '-' : '+') + me.f(m.montant) + '</td><td class="tm-num">' + me.f(m.soldeApres)
                    + '</td><td>' + me.e(m.par) + '</td></tr>';
        }).join('');
        fiche.update('<div class="tm-fiche" style="font-size:13px;line-height:1.6">'
                + '<div><b>Ticket ' + me.e(t.numero) + '</b> — ' + me.e(me.ETATS[t.statut] || t.statut)
                + (t.vente ? ' — vente ' + me.e(t.vente) : '') + ' — créé le ' + me.e(t.le) + '</div>'
                + '<div>Montant initial : <b class="tm-initial">' + me.f(t.initial) + '</b> &nbsp; Solde : <b class="tm-solde">'
                + me.f(t.solde) + '</b></div>'
                + '<table class="tm-mouvements" style="border-collapse:collapse;margin-top:6px"><tr><th align="left">Le</th>'
                + '<th align="left">Mouvement</th><th align="right">Montant</th><th align="right">Solde</th><th align="left">Par</th></tr>'
                + lignes + '</table></div>');
        var remboursable = t.statut === 'EN_COURS' && t.solde > 0 && me.peutRembourser;
        volet.setVisible(remboursable);
        if (!remboursable) {
            if (t.statut === 'EN_COURS' && !me.peutRembourser) {
                me.message('Droit manquant : Ticket monnaie : rembourser.');
            }
            return;
        }
        me.down('#tmApprobLogin').setValue('');
        me.down('#tmApprobMdp').setValue('');
        me.down('#tmMontant').setValue(t.solde);
        me.majBouton();
        Ext.defer(function () {
            me.down('#tmMontant').focus(true);
        }, 50);
    },

    montant: function () {
        var v = this.down('#tmMontant').getValue();
        return v === null || v === undefined || v === '' ? null : Number(v);
    },

    approbationRequise: function (m) {
        var p = this.ticket ? this.ticket.plafondRemboursement : 0;
        return !p || p <= 0 || m > p;
    },

    majBouton: function () {
        var me = this, m = me.montant();
        if (!me.ticket) {
            return;
        }
        me.confirmation = false;
        me.cle = null;
        me.down('#tmAnnuler').hide();
        me.down('#tmApprobation').setVisible(m > 0 && me.approbationRequise(m));
        me.down('#tmValider').setText(m > 0 ? 'Rembourser ' + me.f(m) : 'Rembourser');
    },

    touche: function (e) {
        if (e.getKey() === e.ENTER) {
            this.valider();
        } else if (e.getKey() === e.ESC) {
            this.annulerConfirmation();
        }
    },

    annulerConfirmation: function () {
        var me = this;
        me.confirmation = false;
        me.cle = null;
        if (me.down('#tmAnnuler')) {
            me.down('#tmAnnuler').hide();
            var m = me.montant();
            me.down('#tmValider').setText(m > 0 ? 'Rembourser ' + me.f(m) : 'Rembourser');
        }
    },

    /* premier clic : la question dans le bouton ; second clic : le remboursement */
    valider: function () {
        var me = this, m = me.montant(), t = me.ticket;
        if (!t || me.enCours) {
            return;
        }
        if (!(m > 0) || Math.floor(m) !== m) {
            me.message('Le montant doit être un entier strictement positif.');
            return;
        }
        if (m > t.solde) {
            me.message('Le montant dépasse le solde du ticket (' + me.f(t.solde) + ').');
            return;
        }
        if (me.approbationRequise(m) && (!me.down('#tmApprobLogin').getValue() || !me.down('#tmApprobMdp').getValue())) {
            me.down('#tmApprobation').show();
            me.message('Au-delà du plafond : un responsable saisit son identifiant et son mot de passe.');
            me.down('#tmApprobLogin').focus(true, 80);
            return;
        }
        if (!me.confirmation) {
            me.confirmation = true;
            me.cle = 'tm-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
            me.down('#tmValider').setText('Confirmer le remboursement de ' + me.f(m) + ' ?');
            me.down('#tmAnnuler').show();
            me.message('');
            return;
        }
        me.envoyer(m, me.cle, 0);
    },

    envoyer: function (m, cle, essai) {
        var me = this, t = me.ticket;
        me.enCours = true;
        me.down('#tmValider').disable();
        Ext.Ajax.request({
            method: 'POST', url: '../api/v1/tickets-monnaie/' + encodeURIComponent(t.numero) + '/remboursements',
            headers: {'X-Client-Ref': cle}, timeout: 60000,
            jsonData: {montant: m, approbateurLogin: me.down('#tmApprobLogin').getValue() || null,
                approbateurMotDePasse: me.down('#tmApprobMdp').getValue() || null},
            success: function (r) {
                me.reponse(Ext.JSON.decode(r.responseText, true) || {});
            },
            failure: function (r) {
                var o = Ext.JSON.decode(r.responseText, true);
                if (o && o.msg) {
                    me.reponse(o);
                    return;
                }
                /* reponse perdue : la meme reference ne rembourse jamais deux fois ; on retrouve le resultat */
                Ext.Ajax.request({
                    method: 'GET', url: '../api/v1/tickets-monnaie/remboursements/cle/' + encodeURIComponent(cle),
                    success: function (r2) {
                        var o2 = Ext.JSON.decode(r2.responseText, true) || {};
                        if (o2.success) {
                            me.reponse(o2);
                        } else if (essai < 1) {
                            me.envoyer(m, cle, essai + 1);
                        } else {
                            me.fin();
                            me.message('Connexion perdue : le remboursement n\'est pas enregistré. Réessayez.');
                        }
                    },
                    failure: function () {
                        me.fin();
                        me.message('Connexion perdue : vérifiez le solde du ticket avant de réessayer.');
                    }
                });
            }
        });
    },

    fin: function () {
        this.enCours = false;
        this.down('#tmValider').enable();
    },

    reponse: function (o) {
        var me = this;
        me.fin();
        if (!o.success) {
            if (o.approbationRequise) {
                me.down('#tmApprobation').show();
                me.down('#tmApprobMdp').setValue('');
            }
            me.annulerConfirmation();
            me.message(o.msg || 'Remboursement refusé.');
            return;
        }
        me.dernierMouvement = o.mouvementId;
        var numero = me.ticket.numero;
        me.down('#tmNumero').setValue(numero);
        me.chercherApres(numero, 'Remboursé ' + me.f(o.montant) + ' en espèces. Nouveau solde : ' + me.f(o.soldeApres) + '.');
        if (!o.rejoue) {
            me.imprimer(o.mouvementId);
        }
    },

    /* relit le ticket (solde et mouvements a jour) et garde le message du remboursement */
    chercherApres: function (numero, texte) {
        var me = this;
        Ext.Ajax.request({
            method: 'GET', url: '../api/v1/tickets-monnaie/' + encodeURIComponent(numero),
            success: function (r) {
                var o = Ext.JSON.decode(r.responseText, true) || {};
                if (o.success) {
                    me.ticket = o.data;
                    me.afficher(o.data);
                }
                me.message(texte, true);
                me.down('#tmApres').show();
            }
        });
    },

    imprimer: function (mouvementId) {
        var me = this;
        if (!mouvementId) {
            return;
        }
        Ext.Ajax.request({
            method: 'POST', url: '../api/v1/tickets-monnaie/remboursements/' + encodeURIComponent(mouvementId) + '/impression',
            timeout: 60000,
            success: function (r) {
                var o = Ext.JSON.decode(r.responseText, true) || {};
                me.down('#tmApres').show();
                me.down('#tmImpression').update(o.success ? '' : '<div class="tm-impression" style="color:#b45309">'
                        + me.e(o.msg || "Le justificatif n'a pas pu être imprimé.") + '</div>');
            }
        });
    }
});
