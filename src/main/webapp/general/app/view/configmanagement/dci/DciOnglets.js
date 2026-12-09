/* global Ext */

/*
 * Plan du 29/11, point 8 : « Gestion DCI » en deux onglets.
 *  - Liste : l'ecran existant (dcimanager), sans changement ;
 *  - Mise a jour des produits : un fichier (CSV ou Excel : PICODE, PSACIP, PSLIBPSLIBC, PBDCIC, DCLIB) met a jour la
 *    DCI des produits reconnus par leur CIP, sinon leur ancien code, sinon leur libelle. Apercu d'abord (rien n'est
 *    modifie), puis mise a jour confirmee dans le bouton ; la derniere mise a jour peut etre annulee.
 * Le menu ouvre ce conteneur (App.ecranReel) ; la liste garde ses identifiants.
 */
Ext.define('testextjs.view.configmanagement.dci.DciOnglets', {
    extend: 'Ext.panel.Panel',
    xtype: 'dcionglets',
    requires: ['testextjs.view.configmanagement.dci.DciManager'],
    layout: 'card',
    border: false,
    header: false,
    cls: 'cec-hub dci-hub',
    config: {
        nameintern: '',
        titre: '',
        odatasource: ''
    },
    URL: '../api/v1/dci-mise-a-jour/',

    ONGLETS: [{cle: 'liste', texte: 'Liste', aide: 'DCI enregistrées'},
        {cle: 'maj', texte: 'Mise à jour des produits', aide: 'Mettre à jour la DCI des produits existants à partir d\'un fichier'}],

    initComponent: function () {
        var me = this;
        me.liste = Ext.create('testextjs.view.configmanagement.dci.DciManager', {header: false});
        me.habiller(me.liste);
        me.maj = me.creerMiseAJour();
        Ext.apply(me, {
            items: [me.liste, me.maj],
            dockedItems: [{
                    xtype: 'toolbar', dock: 'top', itemId: 'ongletsDci', cls: 'cec-onglets', layout: {type: 'hbox', pack: 'start', align: 'middle'},
                    items: Ext.Array.map(me.ONGLETS, function (o) {
                        return {xtype: 'button', itemId: 'dci-' + o.cle, text: o.texte, cls: 'cec-onglet', toggleGroup: 'dci-onglets-' + me.id,
                            allowDepress: false, pressed: o.cle === 'liste', tooltip: o.aide, handler: function () {
                                me.afficher(o.cle);
                            }};
                    })
                }]
        });
        me.callParent(arguments);
    },

    habiller: function (ecran) {
        var A = window.PrestigeAffichage;
        if (A && (A.THEME_PARTOUT || Ext.Array.some(A.ECRANS_STYLE_VENTE || [], function (x) {
            return ecran.isXType(x);
        }))) {
            A.habillerStyleVente(ecran);
        }
    },

    afficher: function (cle) {
        var me = this;
        Ext.each(me.ONGLETS, function (x) {
            var b = me.down('#dci-' + x.cle);
            if (b && b.pressed !== (x.cle === cle)) {
                b.toggle(x.cle === cle, true);
            }
        });
        if (cle === 'maj') {
            me.getLayout().setActiveItem(me.maj);
            me.chargerHistorique();
            return me.maj;
        }
        me.getLayout().setActiveItem(me.liste);
        me.liste.getStore().reload();
        return me.liste;
    },

    grille: function (itemId, titre, colonnes, paginee) {
        var store = Ext.create('Ext.data.Store', {
            /* colonnes avec donnees seulement (la colonne d'action n'a pas de dataIndex : un champ indefini casse le modele) */
            fields: Ext.Array.map(Ext.Array.filter(colonnes, function (c) {
                return !!c.dataIndex;
            }), function (c) {
                return c.dataIndex;
            }).concat(['id', 'lot', 'annulable']),
            pageSize: paginee ? 100 : 0,
            proxy: {type: 'memory', enablePaging: !!paginee, reader: {type: 'json'}},
            data: []
        });
        var g = {xtype: 'gridpanel', itemId: itemId, title: titre, store: store, columns: colonnes,
            viewConfig: {emptyText: 'Aucune ligne.', deferEmptyText: false}};
        if (paginee) {
            g.bbar = {xtype: 'pagingtoolbar', store: store, displayInfo: true};
        }
        return g;
    },

    creerMiseAJour: function () {
        var me = this;
        return Ext.create('Ext.panel.Panel', {
            itemId: 'majDci', layout: {type: 'vbox', align: 'stretch'}, border: false,
            dockedItems: [{xtype: 'toolbar', dock: 'top', itemId: 'barreMajDci', items: [
                        {xtype: 'filefield', name: 'fichier', itemId: 'fichierDci', buttonOnly: true, hideLabel: true,
                            buttonText: 'Choisir le fichier (CSV, Excel)', buttonConfig: {cls: 'btn-primary'},
                            listeners: {change: function (f, v) {
                                    if (v) {
                                        me.analyser();
                                    }
                                }}},
                        // interactions en local (08/12/2026) : DCI trouvees par la mise a jour Mayite, meme apercu qu'un fichier
                        {xtype: 'button', itemId: 'propositionsMayiteDci', text: 'Propositions Mayité', margin: '0 0 0 8',
                            tooltip: 'DCI trouvées par la mise à jour Mayité pour les articles sans DCI (l\'analyse ne modifie rien)',
                            handler: function () {
                                me.analyserMayite();
                            }},
                        {xtype: 'tbtext', itemId: 'nomFichierDci', text: ''},
                        {xtype: 'checkbox', itemId: 'viderDci', boxLabel: 'Vider les DCI existantes avant la mise à jour',
                            checked: false, margin: '0 0 0 12', listeners: {change: function () {
                                    me.reanalyser();
                                }}},
                        '->',
                        {xtype: 'button', itemId: 'appliquerDci', text: 'Mettre à jour les produits', disabled: true,
                            tooltip: 'Applique la mise à jour analysée (confirmation dans ce bouton)', handler: function (b) {
                                var n = me.analyse ? me.analyse.aModifier : 0;
                                PrestigeConfirmation.bouton(b, 'Confirmer : ' + (me.analyse && me.analyse.vider ? 'vider les DCI et ' : '')
                                        + 'mettre à jour ' + n + ' produit' + (n > 1 ? 's' : '') + ' ?', function () {
                                    me.appliquer();
                                });
                            }}
                    ]}, {xtype: 'toolbar', dock: 'top', itemId: 'barreEtatDci', items: [{xtype: 'tbtext', itemId: 'etatDci',
                            text: 'Colonnes attendues : PICODE (ou CIP), PSACIP (facultatif), PSLIBPSLIBC (ou Libellé), PBDCIC (ou Code DCI), DCLIB (ou DCI). '
                                    + 'L\'analyse ne modifie rien.'}]}],
            items: [{xtype: 'component', itemId: 'resumeDci', padding: '6 10', html: ''},
                {xtype: 'tabpanel', itemId: 'detailsDci', flex: 1, plain: true, items: [
                        me.grille('produitsDci', 'À mettre à jour', [
                            {header: 'CIP', dataIndex: 'cip', width: 95},
                            {header: 'Désignation', dataIndex: 'nom', flex: 2},
                            {header: 'DCI actuelle', dataIndex: 'dciActuelle', flex: 1.5},
                            {header: 'Code DCI', dataIndex: 'codeDci', width: 75},
                            {header: 'Nouvelle DCI', dataIndex: 'nomDci', flex: 1.5},
                            {header: 'Reconnu par', dataIndex: 'regle', width: 140},
                            {header: 'DCI', dataIndex: 'origine', width: 150}], true),
                        me.grille('ambigusDci', 'Ambigus (non modifiés)', [
                            {header: 'CIP', dataIndex: 'cip', width: 95},
                            {header: 'Désignation', dataIndex: 'nom', flex: 2},
                            {header: 'Reconnu par', dataIndex: 'regle', width: 140},
                            {header: 'Codes DCI possibles', dataIndex: 'dciPossibles', flex: 1},
                            {header: 'DCI actuelle', dataIndex: 'dciActuelle', flex: 1.5}], true),
                        Ext.apply(me.grille('sansDciDci', 'N\'auront plus de DCI', [
                            {header: 'CIP', dataIndex: 'cip', width: 95},
                            {header: 'Désignation', dataIndex: 'nom', flex: 2},
                            {header: 'DCI actuelle', dataIndex: 'dciActuelle', flex: 1.5},
                            {header: 'Raison', dataIndex: 'raison', flex: 1}], true), {tabConfig: {hidden: true}}),
                        me.grille('dciNouvellesDci', 'DCI créées ou reprises par nom', [
                            {header: 'Code du fichier', dataIndex: 'code', width: 110},
                            {header: 'Nom du fichier', dataIndex: 'nom', flex: 1},
                            {header: 'Traitement', dataIndex: 'traitement', flex: 1}], false),
                        me.grille('historiqueDci', 'Historique', [
                            {header: 'Date', dataIndex: 'date', width: 115},
                            {header: 'Utilisateur', dataIndex: 'utilisateur', width: 140},
                            {header: 'Fichier', dataIndex: 'fichier', flex: 1},
                            {header: 'Lignes', dataIndex: 'lignes', width: 70, align: 'right'},
                            {header: 'Produits', dataIndex: 'produits', width: 75, align: 'right'},
                            {header: 'DCI créées', dataIndex: 'dciCreees', width: 80, align: 'right'},
                            {header: 'Vidage', dataIndex: 'vider', width: 60, renderer: function (v) {
                                    return v ? 'Oui' : '';
                                }},
                            {header: 'DCI retirées', dataIndex: 'dciRetirees', width: 85, align: 'right'},
                            {header: 'Annulée le', dataIndex: 'annule', width: 115},
                            {xtype: 'actioncolumn', itemId: 'annulerDci', width: 70, menuDisabled: true, sortable: false,
                                items: [{icon: 'resources/images/icons/fam/delete.gif', tooltip: 'Annuler cette mise à jour',
                                        getClass: function (v, m, rec) {
                                            return rec.get('annulable') ? 'x-grid-center-icon' : 'x-hide-display';
                                        },
                                        handler: function (grid, rowIndex, colIndex, item, e) {
                                            var rec = grid.getStore().getAt(rowIndex);
                                            PrestigeConfirmation.icone(e.getTarget(), 'Annuler ?', function () {
                                                me.annuler(rec.get('lot'));
                                            });
                                        }}]}], false)
                    ]}]
        });
    },

    etat: function (texte, erreur) {
        var t = this.down('#etatDci');
        if (t) {
            t.setText('<span style="color:' + (erreur ? '#C62828;font-weight:bold' : '#2E7D32') + '">'
                    + Ext.String.htmlEncode(texte) + '</span>');
        }
    },

    remplir: function (itemId, lignes) {
        var store = this.down('#' + itemId).getStore();
        store.getProxy().data = lignes || [];
        store.currentPage = 1;
        store.load();
    },

    analyser: function () {
        var me = this, champ = me.down('#fichierDci'), dom = champ.fileInputEl && champ.fileInputEl.dom;
        var f = dom && dom.files && dom.files.length ? dom.files[0] : null;
        if (!f) {
            return;
        }
        var donnees = new FormData();
        donnees.append('fichier', f, f.name);
        donnees.append('vider', me.down('#viderDci').getValue() ? 'true' : 'false');
        me.analyse = null;
        me.down('#appliquerDci').disable();
        me.down('#nomFichierDci').setText(Ext.String.htmlEncode(f.name));
        var x = new XMLHttpRequest();
        x.open('POST', me.URL + 'apercu');
        x.onload = function () {
            me.maj.setLoading(false);
            var o = Ext.JSON.decode(x.responseText, true) || {};
            if (!o.success) {
                me.vider();
                me.etat(o.msg || 'Fichier illisible.', true);
                return;
            }
            me.jeton = o.jeton;
            me.afficherAnalyse(o);
        };
        x.onerror = function () {
            me.maj.setLoading(false);
            me.etat('Le serveur ne répond pas.', true);
        };
        me.maj.setLoading('Analyse du fichier...');
        x.send(donnees);
        champ.reset();
    },

    /* propositions de la mise a jour Mayite (interactions en local, 08/12/2026) : meme apercu, meme application */
    analyserMayite: function () {
        var me = this, vider = me.down('#viderDci');
        vider.suspendEvents(false);
        vider.setValue(false);
        vider.resumeEvents();
        me.analyse = null;
        me.down('#appliquerDci').disable();
        me.down('#nomFichierDci').setText('Propositions Mayité');
        me.maj.setLoading('Analyse des propositions...');
        Ext.Ajax.request({
            method: 'POST', url: me.URL + 'apercu-mayite', timeout: 600000,
            success: function (response) {
                me.maj.setLoading(false);
                var o = Ext.JSON.decode(response.responseText, true) || {};
                if (!o.success) {
                    me.jeton = null;
                    me.vider();
                    me.etat(o.msg || 'Analyse impossible.', true);
                    return;
                }
                me.jeton = o.jeton;
                me.afficherAnalyse(o);
            },
            failure: function () {
                me.maj.setLoading(false);
                me.etat('Le serveur ne répond pas.', true);
            }
        });
    },

    /* case « Vider les DCI existantes » : nouvel apercu du fichier deja lu, sans le renvoyer */
    reanalyser: function () {
        var me = this;
        if (!me.jeton) {
            return;
        }
        me.analyse = null;
        me.down('#appliquerDci').disable();
        me.maj.setLoading('Analyse du fichier...');
        Ext.Ajax.request({
            method: 'POST', url: me.URL + 'reanalyser', jsonData: {jeton: me.jeton, vider: me.down('#viderDci').getValue()},
            timeout: 600000,
            success: function (response) {
                me.maj.setLoading(false);
                var o = Ext.JSON.decode(response.responseText, true) || {};
                if (!o.success) {
                    me.jeton = null;
                    me.vider();
                    me.etat(o.msg || 'Analyse impossible.', true);
                    return;
                }
                me.jeton = o.jeton;
                me.afficherAnalyse(o);
            },
            failure: function () {
                me.maj.setLoading(false);
                me.etat('Le serveur ne répond pas.', true);
            }
        });
    },

    vider: function () {
        var me = this;
        me.analyse = null;
        me.down('#appliquerDci').disable();
        me.down('#resumeDci').update('');
        Ext.each(['produitsDci', 'ambigusDci', 'sansDciDci', 'dciNouvellesDci'], function (g) {
            me.remplir(g, []);
        });
    },

    afficherAnalyse: function (o) {
        var me = this, e = Ext.String.htmlEncode, r = o.regles || [];
        me.analyse = o;
        var lignesRegles = Ext.Array.map(r, function (x) {
            return '<tr><td>' + e(x.regle) + '</td><td class="n">' + x.reconnus + '</td><td class="n">' + x.aModifier
                    + '</td><td class="n">' + x.dejaAJour + '</td><td class="n">' + x.ambigus + '</td></tr>';
        }).join('');
        me.down('#resumeDci').update('<div class="dci-resume"><b>' + e(o.fichier) + '</b> : ' + o.lignes + ' lignes. DCI du fichier : '
                + o.dci.total + ' (' + o.dci.parCode + ' trouvées par code, ' + o.dci.parNom + ' par nom, ' + o.dci.aCreer
                + ' à créer, ' + o.dci.sansNom + ' sans nom).'
                + '<table class="dci-regles" style="margin-top:4px;border-collapse:collapse">'
                + '<tr><th style="text-align:left;padding-right:14px">Reconnus par</th><th style="padding-right:14px">Produits</th>'
                + '<th style="padding-right:14px">À mettre à jour</th><th style="padding-right:14px">Déjà à jour</th><th>Ambigus</th></tr>'
                + lignesRegles.replace(/<td class="n">/g, '<td style="text-align:right;padding-right:14px">') + '</table>'
                + (o.vider && o.vidage ? '<div class="dci-vidage" style="margin-top:4px;color:#C62828;font-weight:bold">Vidage : les '
                        + o.vidage.dciAvant + ' DCI et les ' + o.vidage.liensAvant + ' liens actuels seront retirés ; '
                        + o.vidage.dciApres + ' DCI recréées depuis le fichier (' + o.vidage.dciRecreees + ' avec leur ancien code, '
                        + o.vidage.dciNouvelles + ' nouvelles), ' + o.vidage.dciRetirees + ' DCI et ' + o.vidage.liensRetires
                        + ' liens disparaissent, ' + o.vidage.produitsSansDci + ' produit(s) n\'auront plus de DCI. '
                        + 'Tout est sauvegardé : annulation possible dans l\'historique.</div>' : '') + '</div>');
        me.remplir('produitsDci', o.produits);
        me.remplir('ambigusDci', o.ambigus);
        me.remplir('sansDciDci', o.vider && o.vidage ? o.vidage.sansDci : []);
        var nouvelles = Ext.Array.map(o.dciACreer || [], function (d) {
            return {code: d.code, nom: d.nom, traitement: 'Créée'};
        }).concat(Ext.Array.map(o.dciReprisesParNom || [], function (d) {
            return {code: d.code, nom: d.nom, traitement: 'Reprise : ' + d.codeBase + ' - ' + d.nomBase};
        }));
        me.remplir('dciNouvellesDci', nouvelles);
        var d = me.down('#detailsDci');
        d.down('#produitsDci').setTitle('À mettre à jour (' + o.aModifier + ')');
        d.down('#ambigusDci').setTitle('Ambigus, non modifiés (' + (o.ambigus || []).length + ')');
        d.down('#dciNouvellesDci').setTitle('DCI créées ou reprises par nom (' + nouvelles.length + ')');
        var sans = d.down('#sansDciDci');
        sans.setTitle('N\'auront plus de DCI (' + (o.vider && o.vidage ? o.vidage.produitsSansDci : 0) + ')');
        sans.tab.setVisible(!!o.vider);
        d.setActiveTab(d.down('#produitsDci'));
        var b = me.down('#appliquerDci');
        b.setDisabled(!o.aModifier);
        me.etat(o.aModifier ? (o.vider ? 'Vidage puis ' : '') + o.aModifier + ' produit' + (o.aModifier > 1 ? 's' : '') + ' à mettre à jour' + (o.vider && o.vidage ? ', ' + o.vidage.dciApres + ' DCI recréées dont '
                + o.vidage.dciNouvelles + ' nouvelle' + (o.vidage.dciNouvelles > 1 ? 's' : '') : o.aCreer ? ', '
                + o.aCreer + ' DCI à créer' : '') + '. Rien n\'est encore modifié : cliquez « Mettre à jour les produits ».'
                : 'Aucun produit à mettre à jour : tous les produits reconnus ont déjà leur DCI.', false);
    },

    appliquer: function () {
        var me = this, a = me.analyse;
        if (!a) {
            return;
        }
        me.down('#appliquerDci').disable();
        me.maj.setLoading('Mise à jour des produits...');
        Ext.Ajax.request({
            method: 'POST', url: me.URL + 'appliquer', jsonData: {jeton: a.jeton, empreinte: a.empreinte, vider: !!a.vider}, timeout: 600000,
            success: function (response) {
                me.maj.setLoading(false);
                var o = Ext.JSON.decode(response.responseText, true) || {};
                if (!o.success) {
                    me.etat(o.msg || 'Mise à jour impossible.', true);
                    me.down('#appliquerDci').setDisabled(!me.analyse);
                    return;
                }
                me.jeton = null;
                me.vider();
                me.etat((o.vider ? 'DCI vidées (' + o.dciRetirees + ' retirées, ' + o.liensRetires + ' liens retirés), puis ' : '')
                        + o.produits + ' produit' + (o.produits > 1 ? 's' : '') + ' mis à jour' + (o.dciCreees ? ', ' + o.dciCreees
                        + ' DCI créée' + (o.dciCreees > 1 ? 's' : '') : '') + '. Annulation possible dans l\'historique.', false);
                me.chargerHistorique(true);
            },
            failure: function () {
                me.maj.setLoading(false);
                me.etat('Le serveur ne répond pas : rien n\'a été modifié.', true);
                me.down('#appliquerDci').setDisabled(!me.analyse);
            }
        });
    },

    chargerHistorique: function (montrer) {
        var me = this;
        Ext.Ajax.request({
            method: 'GET', url: me.URL + 'historique',
            success: function (response) {
                var o = Ext.JSON.decode(response.responseText, true) || {};
                if (o.success) {
                    me.remplir('historiqueDci', o.data);
                    if (montrer) {
                        var d = me.down('#detailsDci');
                        d.setActiveTab(d.down('#historiqueDci'));
                    }
                }
            }
        });
    },

    annuler: function (lot) {
        var me = this;
        me.maj.setLoading('Annulation...');
        Ext.Ajax.request({
            method: 'POST', url: me.URL + 'annuler', jsonData: {lot: lot}, timeout: 600000,
            success: function (response) {
                me.maj.setLoading(false);
                var o = Ext.JSON.decode(response.responseText, true) || {};
                if (!o.success) {
                    me.etat(o.msg || 'Annulation impossible.', true);
                } else if (o.vider) {
                    me.etat('Vidage annulé : les ' + o.dciRemises + ' DCI et les liens d\'avant sont remis ; '
                            + o.produitsRetablis + ' produit(s) rétabli(s).', false);
                } else {
                    me.etat('Mise à jour annulée : ' + o.produitsRetablis + ' produit' + (o.produitsRetablis > 1 ? 's' : '')
                            + ' rétabli' + (o.produitsRetablis > 1 ? 's' : '') + (o.produitsLaisses ? ', ' + o.produitsLaisses
                            + ' laissé(s) tel(s) quel(s) car modifié(s) depuis' : '') + '.', false);
                }
                me.chargerHistorique(true);
            },
            failure: function () {
                me.maj.setLoading(false);
                me.etat('Le serveur ne répond pas.', true);
            }
        });
    }
});
