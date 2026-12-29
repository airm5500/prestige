/* global Ext, PrestigeConfirmation */

/*
 * Plan du 14/12, point 10 (décisions du 15/12) : menu « Reprise de l'historique » (ANALYSE DE GESTION).
 * Saisie, mois par mois, des chiffres de l'ancien logiciel : CA TTC et achats TTC obligatoires, CA HT et nombre de
 * ventes facultatifs (jamais bloquants). Les mois repris s'ajoutent au pilotage (onglet Achats / Ventes), marqués
 * « repris » ; le mois du basculement s'additionne aux ventes Prestige. Confirmation dans le bouton ou dans l'icône,
 * aucune fenêtre ; les messages s'affichent dans la page. Une seule route serveur : ../api/v1/reprise-historique.
 *
 * Demande du 28/12 : deux réglages, changés ici (confirmation dans le bouton) :
 *  - saisie « simple » (CA TTC et achats, par défaut) ou « détaillée » (comptant, crédit, marge et TVA en plus,
 *    facultatifs ; ils remplissent les colonnes de la balance et du récapitulatif d'activité) ;
 *  - mois couvert en partie par la période d'un écran : « non compté » (signalé, par défaut) ou « prorata » (estimé).
 * Les mois repris apparaissent aussi dans la balance vente / caisse, le récapitulatif d'activité et les tableaux de
 * bord, sur une ligne à part (« Repris d'un autre logiciel ») suivie du total « Prestige + repris ».
 *
 * Décision du 29/12 : import d'un fichier CSV, Excel ou PDF. Le fichier est lu par le serveur et montré à la place de
 * la saisie ; rien n'est enregistré avant la confirmation. Un mois déjà repris n'est remplacé que s'il est coché ; une
 * ligne douteuse est refusée avec son motif.
 */
Ext.define('testextjs.view.analyse.RepriseHistorique', {
    extend: 'Ext.panel.Panel',
    xtype: 'reprisehistorique',
    title: 'Reprise de l\'historique',
    requires: ['Ext.grid.column.CheckColumn', 'Ext.form.field.File'],
    layout: {type: 'vbox', align: 'stretch'},
    bodyPadding: 10,

    statics: {
        MOIS: ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre',
            'Novembre', 'Décembre'],
        /** « 2025-03 » -> « Mars 2025 ». */
        libelleMois: function (m) {
            if (!m || !/^\d{4}-\d{2}$/.test(m)) {
                return m || '';
            }
            return testextjs.view.analyse.RepriseHistorique.MOIS[Number(m.slice(5, 7)) - 1] + ' ' + m.slice(0, 4);
        },
        fmt: function (v) {
            /* Ext ne separe pas les milliers d'un nombre negatif : signe pose a part */
            return v === null || v === undefined || v === '' ? ''
                    : (Number(v) < 0 ? '-' : '') + Ext.util.Format.number(Math.abs(Number(v)), '0,000');
        }
    },

    initComponent: function () {
        var me = this, R = testextjs.view.analyse.RepriseHistorique;
        var an = new Date().getFullYear(), annees = [];
        for (var a = an; a >= an - 15; a--) {
            annees.push({v: a});
        }
        var mois = [];
        Ext.each(R.MOIS, function (l, i) {
            mois.push({v: i + 1, l: l});
        });
        var montant = function (itemId, libelle, facultatif, negatif) {
            return {xtype: 'numberfield', itemId: itemId, fieldLabel: libelle + (facultatif ? ' (facultatif)' : ''),
                labelAlign: 'top', width: 170, margin: '0 10 0 0', minValue: negatif ? undefined : 0, allowDecimals: false,
                hideTrigger: true, keyNavEnabled: false, mouseWheelEnabled: false, allowBlank: true};
        };
        /* montant lu dans le fichier ; en dessous, celui deja repris s'il va changer */
        var montantImport = function (cle) {
            return function (v, m, r) {
                var a = r.get('avant'), h = R.fmt(v);
                if (r.get('etat') === 'REMPLACE' && a && a[cle] !== v) {
                    h += '<div style="color:#b45309">avant : ' + (R.fmt(a[cle]) || 'vide') + '</div>';
                }
                return h;
            };
        };
        var choix = function (itemId, texte, reglage, valeur) {
            return {xtype: 'button', itemId: itemId, text: texte, reglage: reglage, valeur: valeur, margin: '0 4 0 0', enableToggle: true,
                handler: function (b) {
                    me.changerReglage(b);
                }};
        };
        me.items = [{
                xtype: 'container', itemId: 'reglages', layout: {type: 'hbox', align: 'middle'}, margin: '0 0 6 0',
                items: [{xtype: 'component', html: '<b>Saisie :</b>', margin: '0 6 0 0'},
                    choix('saisieSimple', 'Simple', 'saisie', 'SIMPLE'),
                    choix('saisieDetaillee', 'Détaillée', 'saisie', 'DETAILLEE'),
                    {xtype: 'component', html: '<b>Mois couvert en partie par une période :</b>', margin: '0 6 0 24'},
                    choix('partielleNonCompte', 'Non compté', 'periodePartielle', 'NON_COMPTE'),
                    choix('partielleProrata', 'Prorata (estimé)', 'periodePartielle', 'PRORATA')]
            }, {
                xtype: 'component', itemId: 'aide', margin: '0 0 6 0',
                html: '<div style="color:#475569">Chiffres mensuels de l\'ancien logiciel, pour les mois d\'avant '
                        + 'Prestige. Ils s\'ajoutent au pilotage (onglet Achats / Ventes), marqués « repris ».</div>'
            }, {
                xtype: 'component', itemId: 'basculement', margin: '0 0 8 0', html: ''
            }, {
                xtype: 'container', itemId: 'ligneImport', layout: {type: 'hbox', align: 'middle'}, margin: '0 0 8 0',
                items: [{xtype: 'filefield', itemId: 'fichierImport', name: 'fichier', buttonOnly: true, hideLabel: true,
                        width: 230, margin: '0 6 0 0', buttonText: 'Importer un fichier (CSV, Excel, PDF)',
                        listeners: {change: function (f, v) {
                                if (v) {
                                    me.lireFichier();
                                }
                            }}
                    }, {xtype: 'button', itemId: 'btnModele', text: 'Modèle à remplir', margin: '0 10 0 0',
                        tooltip: 'Fichier CSV avec les titres attendus, à compléter dans Excel',
                        handler: function () {
                            window.location.href = '../api/v1/reprise-historique/import/modele';
                        }
                    }, {xtype: 'component', html: '<span style="color:#475569">Une ligne par mois, avec les titres Mois, '
                                + 'CA TTC et Achats TTC. Rien n\'est enregistré avant votre confirmation.</span>'}]
            }, {
                xtype: 'container', itemId: 'ligneSaisie', layout: {type: 'hbox', align: 'end'}, margin: '0 0 6 0',
                items: [{
                        xtype: 'combobox', itemId: 'annee', fieldLabel: 'Année', labelAlign: 'top', width: 100,
                        margin: '0 10 0 0', editable: false, queryMode: 'local', valueField: 'v', displayField: 'v',
                        store: Ext.create('Ext.data.Store', {fields: ['v'], data: annees}), value: an - 1
                    }, {
                        xtype: 'combobox', itemId: 'mois', fieldLabel: 'Mois', labelAlign: 'top', width: 130,
                        margin: '0 10 0 0', editable: false, queryMode: 'local', valueField: 'v', displayField: 'l',
                        store: Ext.create('Ext.data.Store', {fields: ['v', 'l'], data: mois})
                    },
                    montant('caTtc', 'CA TTC'), montant('achatsTtc', 'Achats TTC'), montant('caHt', 'CA HT', true),
                    montant('nbVentes', 'Nombre de ventes', true), {
                        xtype: 'button', itemId: 'btnEnregistrer', text: 'Enregistrer', iconCls: 'fa fa-save',
                        margin: '0 0 1 0', handler: function (b) {
                            me.enregistrer(b);
                        }
                    }]
            }, {
                /* saisie detaillee seulement : chaque montant est facultatif ; comptant + credit = CA TTC */
                xtype: 'container', itemId: 'detail', hidden: true, layout: {type: 'hbox', align: 'end'},
                margin: '0 0 6 240', items: [montant('comptant', 'Comptant TTC', true), montant('credit', 'Crédit TTC', true),
                    montant('marge', 'Marge', true, true), montant('tva', 'TVA', true)]
            }, {
                xtype: 'component', itemId: 'message', margin: '2 0 8 0', minHeight: 18, html: ''
            }, {
                xtype: 'grid', itemId: 'grille', flex: 1, minHeight: 160,
                emptyText: 'Aucun mois repris.',
                store: Ext.create('Ext.data.Store', {
                    fields: ['mois', {name: 'caTtc', useNull: true}, {name: 'achatsTtc', useNull: true},
                        {name: 'caHt', useNull: true}, {name: 'nbVentes', useNull: true},
                        {name: 'comptant', useNull: true}, {name: 'credit', useNull: true},
                        {name: 'marge', useNull: true}, {name: 'tva', useNull: true}, 'source', 'auteur',
                        'creeLe', 'modifiePar', 'modifieLe'],
                    data: []
                }),
                columns: [
                    {text: 'Mois', dataIndex: 'mois', width: 140, renderer: R.libelleMois},
                    {text: 'CA TTC', dataIndex: 'caTtc', width: 130, align: 'right', renderer: R.fmt},
                    {text: 'Achats TTC', dataIndex: 'achatsTtc', width: 130, align: 'right', renderer: R.fmt},
                    {text: 'CA HT', dataIndex: 'caHt', width: 120, align: 'right', renderer: R.fmt},
                    {text: 'Ventes', dataIndex: 'nbVentes', width: 90, align: 'right', renderer: R.fmt},
                    {text: 'Comptant', dataIndex: 'comptant', itemId: 'colComptant', width: 115, align: 'right', renderer: R.fmt, hidden: true},
                    {text: 'Crédit', dataIndex: 'credit', itemId: 'colCredit', width: 115, align: 'right', renderer: R.fmt, hidden: true},
                    {text: 'Marge', dataIndex: 'marge', itemId: 'colMarge', width: 115, align: 'right', renderer: R.fmt, hidden: true},
                    {text: 'TVA', dataIndex: 'tva', itemId: 'colTva', width: 105, align: 'right', renderer: R.fmt, hidden: true},
                    {text: 'Origine', dataIndex: 'source', width: 80, renderer: function (v) {
                            return v === 'IMPORT' ? 'Import' : 'Saisie';
                        }},
                    {text: 'Saisi par', dataIndex: 'auteur', flex: 1, minWidth: 150, renderer: function (v, m, r) {
                            return Ext.String.htmlEncode(v || '') + (r.get('creeLe') ? ' <span style="color:#64748b">le '
                                    + r.get('creeLe') + '</span>' : '');
                        }},
                    {text: 'Modifié par', dataIndex: 'modifiePar', flex: 1, minWidth: 150, renderer: function (v, m, r) {
                            return v ? Ext.String.htmlEncode(v) + ' <span style="color:#64748b">le ' + r.get('modifieLe')
                                    + '</span>' : '';
                        }},
                    {xtype: 'actioncolumn', width: 40, align: 'center', sortable: false, menuDisabled: true,
                        items: [{iconCls: 'fa fa-trash reprise-retirer', tooltip: 'Retirer ce mois',
                                handler: function (grid, rowIndex, colIndex, item, e) {
                                    var r = grid.getStore().getAt(rowIndex);
                                    PrestigeConfirmation.icone(e.getTarget(), 'Confirmer ?', function () {
                                        me.retirer(r.get('mois'));
                                    });
                                }}]}
                ],
                listeners: {
                    itemclick: function (v, r, item, i, e) {
                        if (e && e.getTarget('.x-action-col-cell')) {
                            return;
                        }
                        me.charger(r);
                    }
                }
            }, me.creerApercu(montantImport)];
        me.callParent(arguments);
        me.on('afterrender', me.recharger, me);
    },

    /** Aperçu du fichier lu ; il prend la place de la saisie et de la liste jusqu'à l'import ou l'annulation. */
    creerApercu: function (montantImport) {
        var me = this, R = testextjs.view.analyse.RepriseHistorique;
        var col = function (texte, cle, largeur, detail) {
            return {text: texte, dataIndex: cle, width: largeur, align: 'right', hidden: !!detail, detailImport: !!detail,
                sortable: false, renderer: montantImport(cle)};
        };
        var nul = function (n) {
            return {name: n, useNull: true};
        };
        return {
            xtype: 'container', itemId: 'apercu', hidden: true, flex: 1, layout: {type: 'vbox', align: 'stretch'},
            items: [{xtype: 'component', itemId: 'resumeImport', margin: '0 0 6 0', html: ''}, {
                    xtype: 'container', layout: {type: 'hbox', align: 'middle'}, margin: '0 0 8 0',
                    items: [{xtype: 'button', itemId: 'btnImporter', text: 'Importer', iconCls: 'fa fa-save', disabled: true,
                            margin: '0 8 0 0', handler: function (b) {
                                me.importer(b);
                            }},
                        {xtype: 'button', itemId: 'btnToutCocher', text: 'Tout cocher', margin: '0 8 0 0',
                            tooltip: 'Coche les mois nouveaux et ceux qui remplacent l\'existant',
                            handler: function () {
                                if (me.importEnCours || me.down('#btnImporter').prestigeConfirmation) {
                                    return;
                                }
                                me.down('#grilleImport').getStore().each(function (r) {
                                    if (me.importable(r)) {
                                        r.set('coche', true);
                                    }
                                });
                                me.majImport();
                            }},
                        {xtype: 'button', itemId: 'btnAnnulerImport', text: 'Annuler', handler: function () {
                                if (!me.importEnCours) {
                                    me.montrerApercu(false);
                                    if (me.resultatInconnu) {
                                        /* reponse perdue : l'import a pu etre enregistre */
                                        me.resultatInconnu = false;
                                        me.recharger();
                                        me.dire('Le résultat du dernier import est inconnu : vérifiez la liste.', true);
                                        return;
                                    }
                                    me.dire('Import annulé : rien n\'a été enregistré.');
                                }
                            }}]
                }, {
                    xtype: 'grid', itemId: 'grilleImport', flex: 1, minHeight: 140,
                    store: Ext.create('Ext.data.Store', {
                        fields: [{name: 'coche', type: 'boolean'}, 'mois', 'etat', 'message', 'avant', nul('caTtc'),
                            nul('achatsTtc'), nul('caHt'), nul('nbVentes'), nul('comptant'), nul('credit'), nul('marge'),
                            nul('tva')], data: []}),
                    columns: [{xtype: 'checkcolumn', dataIndex: 'coche', width: 36, sortable: false, menuDisabled: true,
                            listeners: {
                                beforecheckchange: function (c, i) {
                                    var r = me.down('#grilleImport').getStore().getAt(i);
                                    /* bouton arme : la selection confirmee ne change plus */
                                    return !!r && me.importable(r) && !me.importEnCours
                                            && !me.down('#btnImporter').prestigeConfirmation;
                                },
                                checkchange: function () {
                                    me.majImport();
                                }
                            }},
                        {text: 'Mois', dataIndex: 'mois', width: 115, sortable: false, renderer: R.libelleMois},
                        {text: 'État', dataIndex: 'etat', flex: 1, minWidth: 190, sortable: false, renderer: function (v, m, r) {
                                m.style = 'white-space:normal';
                                return ({NOUVEAU: '<span style="color:#15803d">Nouveau</span>',
                                    REMPLACE: '<span style="color:#b45309">Remplace l\'existant</span>',
                                    IDENTIQUE: '<span style="color:#64748b">Déjà repris</span>'}[v]
                                        || '<span style="color:#b91c1c">Refusé</span>')
                                        + (r.get('message') ? '<div>' + Ext.String.htmlEncode(r.get('message')) + '</div>' : '');
                            }},
                        col('CA TTC', 'caTtc', 112), col('Achats TTC', 'achatsTtc', 112), col('CA HT', 'caHt', 108),
                        col('Ventes', 'nbVentes', 80), col('Comptant', 'comptant', 105, true),
                        col('Crédit', 'credit', 105, true), col('Marge', 'marge', 105, true), col('TVA', 'tva', 100, true)]
                }]
        };
    },

    importable: function (r) {
        return r.get('etat') === 'NOUVEAU' || r.get('etat') === 'REMPLACE';
    },

    montrerApercu: function (oui) {
        var me = this;
        /* un bouton arme pour un autre fichier demande une nouvelle confirmation */
        PrestigeConfirmation.rendre(me.down('#btnImporter'));
        Ext.suspendLayouts();
        Ext.each(['#reglages', '#aide', '#ligneImport', '#ligneSaisie', '#grille'], function (c) {
            me.down(c).setVisible(!oui);
        });
        me.down('#detail').setVisible(!oui && me.saisie === 'DETAILLEE');
        me.down('#apercu').setVisible(oui);
        if (!oui) {
            me.down('#grilleImport').getStore().removeAll();
        }
        Ext.resumeLayouts(true);
    },

    /** Nombre de mois cochés, dans le bouton. */
    majImport: function () {
        var n = 0, b = this.down('#btnImporter');
        this.down('#grilleImport').getStore().each(function (r) {
            n += r.get('coche') ? 1 : 0;
        });
        b.setText('Importer ' + n + ' mois');
        b.setDisabled(n === 0);
    },

    lireFichier: function () {
        var me = this, champ = me.down('#fichierImport'), dom = champ.fileInputEl && champ.fileInputEl.dom;
        var f = dom && dom.files && dom.files.length ? dom.files[0] : null;
        if (!f) {
            return;
        }
        var d = new FormData(), x = new XMLHttpRequest();
        d.append('fichier', f, f.name);
        x.open('POST', '../api/v1/reprise-historique/import/lecture');
        x.onloadend = function () {
            if (me.isDestroyed) {
                return;
            }
            me.setLoading(false);
            var o = x.status === 200 ? Ext.JSON.decode(x.responseText, true) || {} : {};
            if (!o.success) {
                me.dire(o.message || (x.status ? 'Le fichier n\'a pas pu être lu.' : 'Le serveur n\'a pas répondu.'), true);
                return;
            }
            me.afficherApercu(o, f.name);
        };
        me.dire('');
        me.setLoading('Lecture du fichier…');
        x.send(d);
        champ.reset();
    },

    afficherApercu: function (o, nom) {
        var me = this, e = Ext.String.htmlEncode, lignes = o.lignes || [], n = {}, alerte = (o.alertes || []).length > 0;
        Ext.each(lignes, function (l) {
            n[l.etat] = (n[l.etat] || 0) + 1;
            /* total du fichier different des mois lus : rien n'est coche d'avance */
            l.coche = l.etat === 'NOUVEAU' && !alerte;
        });
        var paires = function (l) {
            return Ext.Array.map(l || [], function (c) {
                return '« ' + e(c.titre) + ' » → ' + e(c.champ);
            }).join(' ; ');
        };
        var h = '<div><b>' + e(nom) + '</b> (' + e(o.format) + ') : ' + (n.NOUVEAU || 0) + ' nouveau(x), '
                + (n.REMPLACE || 0) + ' qui remplace(nt) un mois déjà repris, ' + (n.IDENTIQUE || 0) + ' déjà repris à '
                + 'l\'identique, ' + (n.ERREUR || 0) + ' refusé(s).</div><div style="color:#475569">Colonnes lues : '
                + paires(o.colonnes) + '.</div>';
        if ((o.colonnesNonImportees || []).length) {
            h += '<div style="color:#b45309">Non importé en saisie simple : ' + paires(o.colonnesNonImportees)
                    + '. Choisissez la saisie « Détaillée » pour le reprendre.</div>';
        }
        if (alerte) {
            /* hauteur bornee : les boutons restent a l'ecran */
            h += '<div style="max-height:64px;overflow:auto">' + Ext.Array.map(o.alertes, function (a) {
                return '<div data-import="alerte" style="color:#b91c1c"><b>' + e(a) + '</b></div>';
            }).join('') + '</div>';
        }
        if (o.format === 'PDF') {
            h += '<div style="color:#b45309">Lecture d\'un PDF : comparez les montants avec le document avant d\'importer.</div>';
        }
        if ((o.ignorees || []).length) {
            h += '<div data-import="ignorees" style="color:#64748b;max-height:48px;overflow:auto">Lignes non lues : '
                    + e(o.ignorees.join(' | ')) + '</div>';
        }
        var g = me.down('#grilleImport');
        Ext.each(g.columns, function (c) {
            if (c.detailImport) {
                c.setVisible(o.saisie === 'DETAILLEE');
            }
        });
        me.down('#resumeImport').update(h);
        g.getStore().loadData(lignes);
        me.saisieLue = o.saisie;
        me.resultatInconnu = false;
        me.montrerApercu(true);
        me.majImport();
    },

    /** Import des mois cochés : tous, ou aucun si l'un est refusé par le serveur. */
    importer: function (b) {
        var me = this, lignes = [];
        me.down('#grilleImport').getStore().each(function (r) {
            if (r.get('coche')) {
                var l = {mois: r.get('mois'), remplace: r.get('etat') === 'REMPLACE', avant: r.get('avant')};
                Ext.each(['caTtc', 'achatsTtc', 'caHt', 'nbVentes', 'comptant', 'credit', 'marge', 'tva'], function (k) {
                    l[k] = r.get(k);
                });
                lignes.push(l);
            }
        });
        PrestigeConfirmation.bouton(b, 'Confirmer ?', function () {
            me.importEnCours = true;
            b.disable();
            Ext.Ajax.request({
                url: '../api/v1/reprise-historique/import', method: 'POST',
                headers: {'Content-Type': 'application/json'}, params: Ext.JSON.encode({saisie: me.saisieLue, lignes: lignes}),
                callback: function (opt, ok, rep) {
                    me.importEnCours = false;
                    if (me.isDestroyed) {
                        return;
                    }
                    var r = ok ? Ext.JSON.decode(rep.responseText, true) || {} : {};
                    /* une tentative refusee ensuite ne dit rien de celle dont la reponse s'est perdue */
                    me.resultatInconnu = !r.success && (me.resultatInconnu || r.success === undefined);
                    me.dire(r.message || (ok ? 'L\'import n\'a pas pu être enregistré.'
                            : 'Le serveur n\'a pas répondu. Vérifiez la liste avant de recommencer.'), !r.success);
                    if (r.success) {
                        me.montrerApercu(false);
                        me.recharger();
                    } else {
                        me.majImport();
                    }
                }
            });
        });
    },

    /** Message dans la page (jamais de fenêtre) ; erreur en rouge. */
    dire: function (texte, erreur) {
        var c = this.down('#message');
        c.update(texte ? '<span style="color:' + (erreur ? '#b91c1c' : '#15803d') + '">'
                + Ext.String.htmlEncode(texte) + '</span>' : '');
    },

    recharger: function () {
        var me = this, grille = me.down('#grille'), store = grille.getStore();
        store.loading = true;
        Ext.Ajax.request({
            url: '../api/v1/reprise-historique', method: 'GET',
            callback: function () {
                store.loading = false;
            },
            success: function (rep) {
                var r = Ext.JSON.decode(rep.responseText, true) || {};
                if (me.isDestroyed) {
                    return;
                }
                if (!r.success) {
                    me.dire(r.message || 'La liste n\'a pas pu être lue.', true);
                    return;
                }
                store.loadData(r.data || []);
                me.appliquerReglages(r.saisie, r.periodePartielle);
                me.down('#basculement').update(r.basculement
                        ? '<div>Premier mois de ventes dans Prestige : <b>'
                        + testextjs.view.analyse.RepriseHistorique.libelleMois(r.basculement)
                        + '</b>. Ce mois-là s\'additionne aux ventes Prestige ; les mois suivants ne se reprennent pas.</div>'
                        : '<div>Aucune vente dans Prestige pour l\'instant : tout mois passé peut être repris.</div>');
            },
            failure: function () {
                me.dire('Le serveur n\'a pas répondu.', true);
            }
        });
    },

    /** Clic sur une ligne : le mois et ses montants reviennent dans la saisie, pour modification. */
    charger: function (r) {
        var me = this, m = r.get('mois');
        me.down('#annee').setValue(Number(m.slice(0, 4)));
        me.down('#mois').setValue(Number(m.slice(5, 7)));
        me.down('#caTtc').setValue(r.get('caTtc'));
        me.down('#achatsTtc').setValue(r.get('achatsTtc'));
        me.down('#caHt').setValue(r.get('caHt'));
        me.down('#nbVentes').setValue(r.get('nbVentes'));
        Ext.each(['comptant', 'credit', 'marge', 'tva'], function (id) {
            me.down('#' + id).setValue(r.get(id));
        });
        me.dire('');
    },

    /** Demande du 28/12 : boutons des réglages (le choix en cours est enfoncé) ; champs et colonnes détaillés. */
    appliquerReglages: function (saisie, partielle) {
        var me = this, detaillee = saisie === 'DETAILLEE';
        me.saisie = detaillee ? 'DETAILLEE' : 'SIMPLE';
        me.periodePartielle = partielle === 'PRORATA' ? 'PRORATA' : 'NON_COMPTE';
        Ext.each(Ext.ComponentQuery.query('button[reglage]', me), function (b) {
            var actif = b.valeur === (b.reglage === 'saisie' ? me.saisie : me.periodePartielle);
            b.toggle(actif, true);
            b.actif = actif;
        });
        me.down('#detail').setVisible(detaillee);
        var g = me.down('#grille');
        Ext.each(['#colComptant', '#colCredit', '#colMarge', '#colTva'], function (c) {
            g.down(c).setVisible(detaillee);
        });
    },

    /** Clic sur un réglage non choisi : le bouton demande « Confirmer ? », le second clic enregistre. */
    changerReglage: function (b) {
        var me = this;
        if (b.actif) {
            b.toggle(true, true);
            return;
        }
        b.toggle(false, true);
        PrestigeConfirmation.bouton(b, 'Confirmer ?', function () {
            var c = {};
            c[b.reglage] = b.valeur;
            Ext.Ajax.request({
                url: '../api/v1/reprise-historique/reglages', method: 'POST',
                headers: {'Content-Type': 'application/json'}, params: Ext.JSON.encode(c),
                success: function (rep) {
                    var r = Ext.JSON.decode(rep.responseText, true) || {};
                    if (me.isDestroyed) {
                        return;
                    }
                    me.dire(r.success ? 'Réglage enregistré : ' + b.getText().replace(/ \(.*\)$/, '') + '.'
                            : (r.message || 'Le réglage n\'a pas pu être enregistré.'), !r.success);
                    me.recharger();
                },
                failure: function () {
                    me.dire('Le serveur n\'a pas répondu.', true);
                }
            });
        });
    },

    corps: function () {
        var me = this, v = function (id) {
            var x = me.down('#' + id).getRawValue();
            return x === null || x === undefined || String(x).trim() === '' ? null : String(x).replace(/\s/g, '');
        };
        var an = me.down('#annee').getValue(), mois = me.down('#mois').getValue();
        var c = {mois: an && mois ? an + '-' + (mois < 10 ? '0' : '') + mois : '', caTtc: v('caTtc'),
            achatsTtc: v('achatsTtc'), caHt: v('caHt'), nbVentes: v('nbVentes')};
        if (me.saisie === 'DETAILLEE') {
            Ext.each(['comptant', 'credit', 'marge', 'tva'], function (id) {
                c[id] = v(id);
            });
        }
        return c;
    },

    enregistrer: function (b) {
        var me = this, c = me.corps();
        if (!c.mois) {
            me.dire('Choisissez l\'année et le mois.', true);
            return;
        }
        PrestigeConfirmation.bouton(b, 'Confirmer ?', function () {
            b.disable();
            Ext.Ajax.request({
                url: '../api/v1/reprise-historique', method: 'POST',
                headers: {'Content-Type': 'application/json'}, params: Ext.JSON.encode(c),
                callback: function () {
                    if (!b.isDestroyed) {
                        b.enable();
                    }
                },
                success: function (rep) {
                    var r = Ext.JSON.decode(rep.responseText, true) || {};
                    if (me.isDestroyed) {
                        return;
                    }
                    me.dire(r.success ? testextjs.view.analyse.RepriseHistorique.libelleMois(c.mois) + ' enregistré.'
                            : (r.message || 'Le mois n\'a pas pu être enregistré.'), !r.success);
                    if (r.success) {
                        /* la saisie suivante repart a vide : un montant du mois precedent ne se reporte jamais */
                        Ext.each(['caTtc', 'achatsTtc', 'caHt', 'nbVentes', 'comptant', 'credit', 'marge', 'tva'], function (id) {
                            me.down('#' + id).setValue(null);
                        });
                        me.recharger();
                    }
                },
                failure: function () {
                    me.dire('Le serveur n\'a pas répondu.', true);
                }
            });
        });
    },

    retirer: function (mois) {
        var me = this;
        Ext.Ajax.request({
            url: '../api/v1/reprise-historique/' + encodeURIComponent(mois), method: 'DELETE',
            success: function (rep) {
                var r = Ext.JSON.decode(rep.responseText, true) || {};
                if (me.isDestroyed) {
                    return;
                }
                me.dire(r.success ? testextjs.view.analyse.RepriseHistorique.libelleMois(mois) + ' retiré.'
                        : (r.message || 'Le mois n\'a pas pu être retiré.'), !r.success);
                me.recharger();
            },
            failure: function () {
                me.dire('Le serveur n\'a pas répondu.', true);
            }
        });
    }
});
