/* global Ext */

/*
 * Retours du 10/10 (point 7) : « Retours fournisseur » en deux onglets, comme le contrôle des achats :
 *  - Liste des retours : l'ecran existant (retourfrsmanager), sans changement de fonctionnement ;
 *  - Tableau de bord : retours par mois, produits les plus retournes, motifs les plus utilises (retours clotures de la
 *    periode, meme perimetre que la liste).
 * Le menu ouvre ce conteneur (App.ecranReel) ; la liste garde ses identifiants, ses gestionnaires et ses tests.
 */
Ext.define('testextjs.view.commandemanagement.retourfournisseur.RetoursFournisseur', {
    extend: 'Ext.panel.Panel',
    xtype: 'retoursfournisseur',
    requires: ['testextjs.view.commandemanagement.retourfournisseur.retourFrsManager'],
    layout: 'card',
    border: false,
    header: false,
    cls: 'cec-hub rf-hub',
    config: {
        nameintern: '',
        titre: '',
        odatasource: ''
    },

    ONGLETS: [{cle: 'liste', texte: 'Liste des retours'}, {cle: 'tableau', texte: 'Tableau de bord'}],

    initComponent: function () {
        var me = this;
        me.liste = Ext.create('testextjs.view.commandemanagement.retourfournisseur.retourFrsManager', {
            nameintern: me.nameintern, titre: me.titre, header: false
        });
        me.habiller(me.liste);
        me.tableau = me.creerTableau();
        Ext.apply(me, {
            items: [me.liste, me.tableau],
            dockedItems: [{
                    xtype: 'toolbar', dock: 'top', itemId: 'ongletsRf', cls: 'cec-onglets', layout: {type: 'hbox', pack: 'start', align: 'middle'},
                    items: Ext.Array.map(me.ONGLETS, function (o) {
                        return {xtype: 'button', itemId: 'rf-' + o.cle, text: o.texte, cls: 'cec-onglet', toggleGroup: 'rf-onglets-' + me.id,
                            allowDepress: false, pressed: o.cle === 'liste', tooltip: o.cle === 'liste' ? 'Retours fournisseur de la période'
                                    : 'Retours par mois, produits les plus retournés, motifs les plus utilisés', handler: function () {
                                me.afficher(o.cle);
                            }};
                    })
                }]
        });
        me.callParent(arguments);
    },

    habiller: function (ecran) {
        var A = window.PrestigeAffichage;
        if (!A) {
            return;
        }
        if (Ext.Array.some(A.ECRANS_STYLE_VENTE || [], function (x) {
            return ecran.isXType(x);
        }) || A.THEME_PARTOUT) {
            A.habillerStyleVente(ecran);
        }
    },

    afficher: function (cle) {
        var me = this;
        Ext.each(me.ONGLETS, function (x) {
            var b = me.down('#rf-' + x.cle);
            if (b && b.pressed !== (x.cle === cle)) {
                b.toggle(x.cle === cle, true);
            }
        });
        if (cle === 'tableau') {
            me.getLayout().setActiveItem(me.tableau);
            me.chargerTableau();
            return me.tableau;
        }
        me.getLayout().setActiveItem(me.liste);
        return me.liste;
    },

    /* ------------------------------------------------------------------ tableau de bord */

    creerTableau: function () {
        var me = this, aujourdhui = new Date();
        return Ext.create('Ext.panel.Panel', {
            itemId: 'tableauRetours', autoScroll: true, bodyPadding: 12, cls: 'rf-tableau',
            dockedItems: [{xtype: 'toolbar', dock: 'top', itemId: 'barreTableau', items: [
                        {xtype: 'datefield', itemId: 'tbDebut', fieldLabel: 'Du', labelWidth: 22, width: 135, format: 'd/m/Y', submitFormat: 'Y-m-d',
                            value: Ext.Date.add(Ext.Date.getFirstDateOfMonth(aujourdhui), Ext.Date.MONTH, -5), maxValue: aujourdhui,
                            tooltip: 'Début de la période (date de clôture du retour)'},
                        {xtype: 'datefield', itemId: 'tbFin', fieldLabel: 'au', labelWidth: 20, width: 133, format: 'd/m/Y', submitFormat: 'Y-m-d',
                            value: aujourdhui, maxValue: aujourdhui, tooltip: 'Fin de la période'},
                        {xtype: 'combobox', itemId: 'tbGrossiste', width: 200, editable: false, queryMode: 'local', valueField: 'lg_GROSSISTE_ID',
                            displayField: 'str_LIBELLE', emptyText: 'Tous les grossistes', tooltip: 'Limiter le tableau à un grossiste',
                            store: Ext.create('Ext.data.Store', {model: 'testextjs.model.Grossiste', autoLoad: true, pageSize: 999,
                                proxy: {type: 'ajax', url: '../api/v1/grossiste/all', reader: {type: 'json', root: 'results', totalProperty: 'total'}},
                                listeners: {load: function (st) {
                                        st.insert(0, {lg_GROSSISTE_ID: '', str_LIBELLE: 'Tous les grossistes'});
                                    }}}),
                            listeners: {select: function () {
                                    me.chargerTableau();
                                }}},
                        {xtype: 'combobox', itemId: 'tbLimite', width: 150, editable: false, queryMode: 'local', fieldLabel: 'Top produits', labelWidth: 78,
                            valueField: 'v', displayField: 'v', value: 20, tooltip: 'Nombre de produits les plus retournés affichés',
                            store: Ext.create('Ext.data.Store', {fields: ['v'], data: [{v: 10}, {v: 20}, {v: 50}, {v: 100}]}),
                            listeners: {select: function () {
                                    me.chargerTableau();
                                }}},
                        /* demande du 29/10 (point 1) : filtre utilisateur, impression et export Excel du tableau */
                        {xtype: 'combobox', itemId: 'tbUtilisateur', width: 200, queryMode: 'remote', minChars: 2, typeAhead: true,
                            valueField: 'lgUSERID', displayField: 'fullName', emptyText: 'Tous les utilisateurs', tooltip: 'Retours d\'un utilisateur',
                            store: Ext.create('Ext.data.Store', {model: 'testextjs.model.caisse.User', pageSize: 999, autoLoad: false,
                                proxy: {type: 'ajax', url: '../api/v1/common/users', reader: {type: 'json', root: 'data', totalProperty: 'total'}}}),
                            listeners: {select: function () {
                                    me.chargerTableau();
                                }, change: function (c, v) {
                                    if (!v) {
                                        me.chargerTableau();
                                    }
                                }}},
                        {text: 'Actualiser', itemId: 'tbActualiser', iconCls: 'refresh', tooltip: 'Recalculer le tableau sur la période choisie', handler: function () {
                                me.chargerTableau();
                            }},
                        '->',
                        {text: 'Imprimer', itemId: 'tbImprimer', iconCls: 'ic7 ic7-imprimer' /* plan du 17/12, point 4 */, tooltip: 'Imprimer le tableau affiché', handler: function () {
                                me.imprimerTableau();
                            }},
                        {text: 'Export Excel', itemId: 'tbExcel', iconCls: 'export_excel_icon', tooltip: 'Exporter le tableau affiché (une feuille par rubrique)', handler: function () {
                                window.open('../api/v1/retourfournisseur/tableau-bord/excel?' + Ext.Object.toQueryString(me.criteresTableau()));
                            }}]}],
            items: [{xtype: 'component', itemId: 'tbContenu', html: '<div style="color:#7f8c8d">Chargement…</div>'}]
        });
    },

    criteresTableau: function () {
        var t = this.tableau;
        return {dtStart: t.down('#tbDebut').getSubmitValue(), dtEnd: t.down('#tbFin').getSubmitValue(),
            fourId: t.down('#tbGrossiste').getValue() || '', limite: t.down('#tbLimite').getValue(),
            userId: t.down('#tbUtilisateur').getValue() || ''};
    },

    /* demande du 29/10 (point 1) : impression du tableau affiche (periode et filtres en tete).
       Plan du 08/11, point 7 : PDF jrxml (rp_edition_sections) au lieu de l'impression du navigateur. */
    imprimerTableau: function () {
        var me = this, t = me.tableau, bouton = t.down('#tbImprimer');
        if (!me.donnees) {
            return;
        }
        var c = Ext.apply({}, me.criteresAffiches || me.criteresTableau());
        bouton.setDisabled(true);
        Ext.Ajax.request({url: '../api/v1/retourfournisseur/tableau-bord/pdf', method: 'GET', params: c, timeout: 240000,
            success: function (r) {
                bouton.setDisabled(false);
                var o = Ext.decode(r.responseText, true) || {};
                if (o.success && o.url) {
                    window.open('..' + o.url, '_blank');
                } else if (window.PrestigeToast) {
                    PrestigeToast.afficher(o.msg || 'Le PDF n\'a pas pu être généré.', {niveau: 'erreur', titre: 'Impression'});
                }
            },
            failure: function (r) {
                bouton.setDisabled(false);
                var o = Ext.decode(r.responseText, true) || {};
                if (window.PrestigeToast) {
                    PrestigeToast.afficher(o.msg || ('Le serveur n\'a pas répondu (' + r.status + ').'), {niveau: 'erreur', titre: 'Impression'});
                }
            }});
    },

    chargerTableau: function () {
        var me = this, t = me.tableau, contenu = t.down('#tbContenu'), c = me.criteresTableau();
        if (c.dtStart && c.dtEnd && c.dtStart > c.dtEnd) {
            contenu.update('<span style="color:#b42318">La date de début doit précéder la date de fin.</span>');
            return;
        }
        var gr = t.down('#tbGrossiste'), ut = t.down('#tbUtilisateur'),
                libelles = Ext.Array.filter([gr.getValue() ? 'Grossiste : ' + gr.getRawValue() : '',
                    ut.getValue() ? 'Utilisateur : ' + ut.getRawValue() : ''], function (x) {
                    return !!x;
                }).join(' · ');
        t.setLoading('Calcul…');
        Ext.Ajax.request({url: '../api/v1/retourfournisseur/tableau-bord', method: 'GET', params: c, timeout: 240000,
            success: function (r) {
                if (t.isDestroyed) {
                    return;
                }
                t.setLoading(false);
                var o = Ext.decode(r.responseText, true) || {};
                if (!o.success) {
                    contenu.update('<span style="color:#b42318">' + Ext.String.htmlEncode(o.msg || 'Tableau indisponible') + '</span>');
                    return;
                }
                me.donnees = o;
                /* plan du 08/11, point 7 : l'impression reprend les criteres du tableau affiche, et le libelle de ses
                   filtres (grossiste, utilisateur) tel qu'il etait au calcul */
                me.criteresAffiches = Ext.apply({filtres: libelles}, c);
                contenu.update(me.htmlTableau(o));
            },
            failure: function (r) {
                if (t.isDestroyed) {
                    return;
                }
                t.setLoading(false);
                var o = Ext.decode(r.responseText, true) || {};
                contenu.update('<span style="color:#b42318">' + Ext.String.htmlEncode(o.msg || ('Le serveur n\'a pas répondu (' + r.status + ').')) + '</span>');
            }});
    },

    MOIS: ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'],

    libelleMois: function (m) {
        var p = String(m || '').split('-');
        return p.length === 2 ? this.MOIS[parseInt(p[1], 10) - 1] + ' ' + p[0] : m;
    },

    htmlTableau: function (o) {
        var me = this, enc = Ext.String.htmlEncode, tot = o.total || {}, nb = function (v) {
            /* separateur de milliers fixe : la liste des retours change Ext.util.Format.thousandSeparator */
            return String(Math.round(v || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
        };
        var tuile = function (cls, titre, valeur, detail, aide) {
            return '<div class="pml-tuile ' + cls + '" data-qtip="' + enc(aide) + '"><div class="pml-tuile-valeur">' + valeur + '</div>'
                    + '<div class="pml-tuile-titre">' + titre + '</div><div class="pml-tuile-detail">' + detail + '</div></div>';
        };
        var pctAccepte = tot.quantite ? Math.round(tot.acceptee * 100 / tot.quantite) : 0;
        var html = '<div class="pml-tuiles rf-tuiles">'
                + tuile('info', 'Retours', nb(tot.retours), nb(tot.lignes) + ' ligne(s) · ' + nb(tot.produits) + ' produit(s)', 'Retours validés sur la période')
                + tuile('', 'Quantité retournée', nb(tot.quantite), 'unités', 'Total des quantités retournées')
                + tuile(pctAccepte >= 80 ? 'ok' : 'alerte', 'Acceptée en avoir', nb(tot.acceptee), pctAccepte + ' % du retourné',
                        'Quantités acceptées par le fournisseur (réponse saisie)')
                + tuile('', 'Montant retourné', nb(tot.montant) + ' F', 'au prix d\'achat', 'Somme de (prix d\'achat × quantité retournée)')
                + '</div>';
        /* partie 2 de la demande 59 : retours par état ; seuls les validés entrent dans les autres rubriques */
        var et = o.etats || {}, e = function (k) {
            return et[k] || {};
        };
        html += '<div class="pml-tuiles rf-etats" style="margin-top:10px">'
                + tuile('alerte rf-etat-attente', 'En attente de validation', nb(e('attente').retours), nb(e('attente').quantite) + ' unité(s)',
                        'Retours en attente de validation, quelle que soit leur date')
                + tuile('alerte rf-etat-refuse', 'Refusés', nb(e('refuse').retours), nb(e('refuse').quantite) + ' unité(s)',
                        'Retours refusés, à corriger ou à abandonner par leur auteur')
                + tuile('rf-etat-abandonne', 'Abandonnés', nb(e('abandonne').retours), nb(e('abandonne').quantite) + ' unité(s)',
                        'Retours refusés puis abandonnés sur la période : rien n\'est sorti du stock')
                + tuile('ok rf-etat-valide', 'Validés', nb(e('valide').retours), nb(e('valide').quantite) + ' unité(s)',
                        'Retours validés sur la période : les seuls comptés dans les rubriques ci-dessous')
                + '</div>';
        var lignesEtat = '';
        Ext.each(et.aTraiter || [], function (r) {
            lignesEtat += '<tr class="rf-a-traiter-ligne" data-ref="' + enc(r.ref || '') + '"><td>' + enc(r.ref || '') + '</td><td class="rf-etat">'
                    + enc(r.etat || '') + '</td><td class="rf-motif-refus">' + enc(r.motifRefus || '') + '</td><td class="rf-auteur">'
                    + enc(r.auteur || '') + '</td><td class="rf-date-etat">' + enc(r.dateEtat || '') + '</td><td class="n">' + r.lignes
                    + '</td><td class="n">' + nb(r.quantite) + '</td></tr>';
        });
        html += '<div class="ac-bloc-t" style="margin-top:14px">Retours en attente, refusés ou abandonnés</div>'
                + '<table class="ac-table rf-a-traiter"><tr><th>Référence</th><th>État</th><th>Motif du refus</th><th>Auteur de l\'état</th>'
                + '<th>Date de l\'état</th><th class="n">Lignes</th><th class="n">Qté</th></tr>'
                + (lignesEtat || '<tr><td colspan="7" style="color:#7f8c8d">Aucun retour en attente, refusé ou abandonné.</td></tr>') + '</table>';

        var max = 0;
        Ext.each(o.mois || [], function (m) {
            max = Math.max(max, m.quantite);
        });
        var lignes = '';
        Ext.each(o.mois || [], function (m) {
            var l = max ? Math.max(2, Math.round(m.quantite * 100 / max)) : 0;
            lignes += '<tr class="rf-mois"><td>' + enc(me.libelleMois(m.mois)) + '</td><td class="n">' + m.retours + '</td><td class="n">' + m.lignes
                    + '</td><td class="n">' + nb(m.quantite) + '</td><td class="n">' + nb(m.acceptee) + '</td><td class="n">' + nb(m.montant)
                    + '</td><td class="rf-barre"><div style="width:' + l + '%"></div></td></tr>';
        });
        html += '<div class="ac-bloc-t" style="margin-top:14px">Retours par mois</div>'
                + '<table class="ac-table rf-par-mois"><tr><th>Mois</th><th class="n">Retours</th><th class="n">Lignes</th><th class="n">Qté retournée</th>'
                + '<th class="n">Qté acceptée</th><th class="n">Montant</th><th style="width:30%"></th></tr>'
                + (lignes || '<tr><td colspan="7" style="color:#7f8c8d">Aucun retour sur la période.</td></tr>') + '</table>';
        lignes = '';
        Ext.each(o.produits || [], function (p, i) {
            lignes += '<tr class="rf-produit"><td class="n">' + (i + 1) + '</td><td>' + enc(p.cip || '') + '</td><td>' + enc(p.libelle || '')
                    + '</td><td class="n">' + p.retours + '</td><td class="n">' + nb(p.quantite) + '</td><td class="n">' + nb(p.acceptee)
                    + '</td><td class="n">' + nb(p.montant) + '</td></tr>';
        });
        html += '<div class="rf-deux"><div class="rf-col"><div class="ac-bloc-t" style="margin-top:14px">Produits les plus retournés</div>'
                + '<table class="ac-table rf-produits"><tr><th class="n">#</th><th>CIP</th><th>Produit</th><th class="n">Retours</th><th class="n">Qté retournée</th>'
                + '<th class="n">Qté acceptée</th><th class="n">Montant</th></tr>'
                + (lignes || '<tr><td colspan="7" style="color:#7f8c8d">Aucun produit retourné.</td></tr>') + '</table></div>';
        lignes = '';
        Ext.each(o.motifs || [], function (m) {
            lignes += '<tr class="rf-motif"><td>' + enc(m.libelle || '') + '</td><td class="n">' + m.lignes + '</td><td class="n">' + nb(m.quantite)
                    + '</td><td class="n">' + String(m.part).replace('.', ',') + ' %</td><td class="rf-barre"><div style="width:'
                    + Math.max(2, Math.round(m.part)) + '%"></div></td></tr>';
        });
        html += '<div class="rf-col"><div class="ac-bloc-t" style="margin-top:14px">Motifs les plus utilisés</div>'
                + '<table class="ac-table rf-motifs"><tr><th>Motif</th><th class="n">Lignes</th><th class="n">Qté</th><th class="n">Part</th><th style="width:30%"></th></tr>'
                + (lignes || '<tr><td colspan="5" style="color:#7f8c8d">Aucun motif.</td></tr>') + '</table></div></div>';
        /* demande du 29/10 (point 1) : retours par utilisateur, nombre et pourcentage des retours */
        lignes = '';
        Ext.each(o.utilisateurs || [], function (u) {
            lignes += '<tr class="rf-utilisateur"><td>' + enc(u.libelle || '') + '</td><td class="n">' + u.retours + '</td><td class="n">'
                    + String(u.part).replace('.', ',') + ' %</td><td class="n">' + u.lignes + '</td><td class="n">' + nb(u.quantite)
                    + '</td><td class="n">' + nb(u.montant) + '</td><td class="rf-barre"><div style="width:' + Math.max(2, Math.round(u.part)) + '%"></div></td></tr>';
        });
        html += '<div class="ac-bloc-t" style="margin-top:14px">Retours par utilisateur</div>'
                + '<table class="ac-table rf-utilisateurs"><tr><th>Utilisateur</th><th class="n">Retours</th><th class="n">Part des retours</th><th class="n">Lignes</th>'
                + '<th class="n">Qté retournée</th><th class="n">Montant</th><th style="width:25%"></th></tr>'
                + (lignes || '<tr><td colspan="7" style="color:#7f8c8d">Aucun retour sur la période.</td></tr>') + '</table>';
        return html;
    }
});
