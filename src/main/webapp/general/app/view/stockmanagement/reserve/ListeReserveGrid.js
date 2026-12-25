/* global Ext, PrestigeConfirmation, PrestigeChargement, PrestigeToast */

/*
 * Onglet LISTE RESERVE (15/11) : premiere configuration de la reserve sur une longue liste de produits (base d'appaul),
 * sans ouvrir la fiche de chaque produit.
 *  - recherche et filtres (emplacement, famille, grossiste, etat) ; les coches sont gardees sur toutes les pages et
 *    tous les filtres, leur nombre reste affiche dans le bandeau ;
 *  - a l'ouverture, les produits deja en reserve sont coches ; un produit qui a du stock en reserve ne peut pas etre
 *    decoche (cadenas) ;
 *  - regle visible : capacite maxi rayon = VMJ x N jours (1 par defaut), seuil mini rayon = ½, ⅔ ou = capacite ; les
 *    valeurs proposees s'affichent en bleu des qu'on coche ; une valeur saisie a la main passe en violet (✎) ;
 *  - un seul « Enregistrer », confirme dans le bouton (aucune fenetre surgissante) ; refus affiches dans le bandeau ;
 *  - Excel et PDF (rp_liste_reserve) de toute la recherche, telle qu'enregistree en base.
 *  - demande du 13/12 (ferke, apres l'inventaire et la mise en place de la reserve) : la capacite peut aussi partir du
 *    stock rayon compte (capacite = stock rayon, ou stock reserve si le rayon est a 0 ; seuil ½ par defaut), et
 *    « Appliquer la règle à la recherche » regle aussi les produits deja en reserve (ils restaient a capacite 0).
 *  - plan du 24/12, point 2 : troisieme base « valeurs fixes », mini et maxi tapes a cote de la regle et proposes a
 *    chaque produit (ex. 1 et 1 : tout produit recu passe par la reserve). Une seule base a la fois : les champs des
 *    autres bases sont desactives.
 * VMJ : prevision du mois / 30, la meme que les autres ecrans. Retirer un produit garde sa capacite et son seuil.
 * Plan du 15/12, point 1 : saisie enchainee au clavier. Recherche + Entree -> capacite maxi rayon du premier produit
 * trouve -> Entree -> seuil mini rayon -> Entree -> retour a la recherche. Le texte de chaque champ est preselectionne
 * a l'arrivee du curseur (une frappe remplace la valeur au lieu de la completer). Un produit hors reserve n'est coche
 * que si une valeur differente est tapee ; Entree sans frappe ne change rien.
 */
Ext.define('testextjs.view.stockmanagement.reserve.ListeReserveGrid', {
    extend: 'Ext.grid.Panel',
    xtype: 'reservelistegrid',
    border: false,
    frame: true,
    columnLines: true,
    cls: 'lr-grille',

    statics: {
        /* plan du 15/12, point 1 : texte preselectionne a l'arrivee du curseur (clavier ou clic), sans jamais avaler une
           frappe : la selection (differee, Chrome) n'a lieu que si rien n'a ete tape depuis ; un clic dans le champ deja
           actif reselectionne tout tant que la valeur n'a pas change. */
        preselection: function (f, valeurDepart) {
            var selectionner = function () {
                if (!f.isDestroyed && f.inputEl && document.activeElement === f.inputEl.dom) {
                    f.inputEl.dom.select();
                }
            };
            f.on('focus', function () {
                var v = f.getRawValue();
                Ext.defer(function () {
                    if (f.getRawValue() === v) {
                        selectionner();
                    }
                }, 1);
            });
            f.inputEl.on('mouseup', function (ev) {
                if (f.getRawValue() === valeurDepart(f)) {
                    ev.preventDefault();
                    selectionner();
                }
            });
        },
        /* meme regle que rest.service.impl.reserve.RegleListeReserve */
        capacite: function (vmj, jours) {
            if (vmj === null || vmj === undefined || !(vmj > 0) || !(jours > 0)) {
                return null;
            }
            return Math.max(1, Math.ceil(vmj * jours - 1e-9));
        },
        /* demande du 13/12 : capacite = stock rayon compte, ou stock reserve si le rayon est vide ; null si les deux sont vides */
        capaciteStock: function (stockRayon, stockReserve) {
            if (stockRayon > 0) {
                return stockRayon;
            }
            return stockReserve > 0 ? stockReserve : null;
        },
        seuil: function (capacite, regle) {
            if (!(capacite > 0)) {
                return null;
            }
            if (regle === 'EGAL') {
                return capacite;
            }
            return Math.min(capacite, Math.max(1, Math.ceil(capacite * (regle === 'DEMI' ? 1 / 2 : 2 / 3) - 1e-9)));
        }
    },

    initComponent: function () {
        var me = this, base = '../api/v1/reserve/';
        me.changements = {};
        me.jours = 1;
        me.baseCapacite = 'VMJ';
        me.regleSeuil = 'DEUX_TIERS';
        me.fixeMini = null;
        me.fixeMaxi = null;
        me.etat = 'TOUS';
        me.nbEnReserveBase = 0;
        me.refus = [];

        me.store = new Ext.data.Store({
            pageSize: 25,
            autoLoad: false,
            remoteSort: false,
            fields: ['id', 'cip', 'designation', 'emplacement', 'famille', 'grossiste',
                {name: 'stockRayon', type: 'int'}, {name: 'stockReserve', type: 'int'},
                {name: 'vmj', useNull: true}, {name: 'enReserve', type: 'boolean'},
                {name: 'capacite', useNull: true}, {name: 'seuilMini', useNull: true},
                /* plan du 08/12, point 5 : dernier refus garde en base */
                {name: 'refus', useNull: true}, 'refusLe'],
            proxy: {type: 'ajax', url: base + 'liste', reader: {type: 'json', root: 'data', totalProperty: 'total'}},
            listeners: {
                beforeload: function (st) {
                    st.getProxy().extraParams = me.parametres();
                },
                /* un echec de chargement se dit dans le bandeau : une liste vide muette laisserait croire « aucun produit » */
                load: function (st, recs, reussi) {
                    var c = me.down('#lrCompteur');
                    if (!reussi && c) {
                        c.setText('<b style="color:#b42318">La liste n\'a pas pu être chargée : réessayez dans un instant.</b>');
                    }
                }
            }
        });

        var combo = function (itemId, url, vide, largeur) {
            return {
                xtype: 'combo', itemId: itemId, emptyText: vide, width: largeur || 150, queryMode: 'remote',
                minChars: 2, displayField: 'libelle', valueField: 'id', forceSelection: true, triggerAction: 'all',
                store: new Ext.data.Store({fields: ['id', 'libelle'], pageSize: null,
                    proxy: {type: 'ajax', url: url, reader: {type: 'json', root: 'data'}}}),
                listeners: {select: function () {
                        me.chercher();
                    }, change: function (c, v) {
                        if (!v) {
                            me.chercher();
                        }
                    }}
            };
        };
        var segment = function (itemId, items, valeur, action) {
            return {xtype: 'segmentedbutton', itemId: itemId, allowMultiple: false,
                items: Ext.Array.map(items, function (x) {
                    return {text: x[1], valeur: x[0], pressed: x[0] === valeur, tooltip: x[2] || null};
                }),
                listeners: {toggle: function (s, b, pressed) {
                        if (pressed) {
                            action(b.valeur);
                        }
                    }}};
        };
        var aSegment = !!Ext.ClassManager.getNameByAlias('widget.segmentedbutton');
        var boutons = function (itemId, items, valeur, action) {
            if (aSegment) {
                return segment(itemId, items, valeur, action);
            }
            return {xtype: 'container', itemId: itemId, layout: 'hbox', items: Ext.Array.map(items, function (x) {
                    return {xtype: 'button', text: x[1], valeur: x[0], enableToggle: true, toggleGroup: itemId + me.id,
                        pressed: x[0] === valeur, allowDepress: false, tooltip: x[2] || null, margin: '0 2 0 0',
                        toggleHandler: function (b, pressed) {
                            if (pressed) {
                                action(b.valeur);
                            }
                        }};
                })};
        };

        /* mini et maxi de la base « valeurs fixes » ; mini <= maxi, sinon rien n'est propose */
        var champFixe = function (itemId, vide, min, bulle, cle) {
            return {xtype: 'numberfield', itemId: itemId, emptyText: vide, minValue: min, maxValue: 99999, allowDecimals: false, allowExponential: false,
                hideTrigger: true, width: 46, disabled: true, validator: function () {
                    return me.fixeMini === null || me.fixeMaxi === null || me.fixeMini <= me.fixeMaxi || 'Le mini ne peut pas dépasser le maxi';
                },
                listeners: {
                    render: function (f) {
                        f.getEl().set({'data-qtip': Ext.String.htmlEncode(bulle)});
                    },
                    change: function (f, v) {
                        me[cle] = Ext.isNumber(v) && v >= min && v % 1 === 0 ? v : null;
                        me.down('#lrFixeMini').validate();
                        me.down('#lrFixeMaxi').validate();
                        me.recalculer();
                    }}};
        };

        me.dockedItems = [{
                xtype: 'toolbar', dock: 'top', itemId: 'lrFiltres', items: [
                    {xtype: 'textfield', itemId: 'lrRecherche', emptyText: 'CIP, désignation… (Entrée)', width: 230, enableKeyEvents: true,
                        listeners: {specialkey: function (f, e) {
                                if (e.getKey() === e.ENTER) {
                                    me.chercher(true);
                                }
                            },
                            focus: function (f) {
                                f.valeurArrivee = f.getRawValue();
                            },
                            render: function (f) {
                                testextjs.view.stockmanagement.reserve.ListeReserveGrid.preselection(f, function () {
                                    return f.valeurArrivee;
                                });
                            }}},
                    combo('lrZone', '../api/v1/common/rayons', 'Emplacement'),
                    combo('lrFamille', '../api/v1/common/famillearticles', 'Famille'),
                    combo('lrGrossiste', '../api/v1/common/grossiste', 'Grossiste'),
                    boutons('lrEtat', [['TOUS', 'Tous'], ['EN_RESERVE', 'En réserve'], ['HORS_RESERVE', 'Hors réserve'],
                        ['AVEC_STOCK', 'Avec stock réserve'], ['SANS_VENTE', 'Aucune vente', 'Produits sans VMJ : capacité et seuil à saisir'],
                        ['REFUSES', 'Refusés', 'Produits refusés au dernier enregistrement (le refus disparaît quand le produit est enregistré)']],
                            'TOUS', function (v) {
                                me.etat = v;
                                me.chercher();
                            })
                ]
            }, {
                xtype: 'toolbar', dock: 'top', itemId: 'lrRegle', items: [
                    {xtype: 'tbtext', text: '<b>Règle :</b> capacité ='},
                    boutons('lrBase', [['VMJ', 'VMJ ×', 'Capacité = VMJ × nombre de jours'],
                        ['STOCK', 'stock rayon', 'Capacité = stock rayon compté (stock réserve si le rayon est à 0), seuil ½ par défaut'],
                        ['FIXE', 'valeurs fixes', 'Mêmes mini et maxi pour tous les produits (ex. 1 et 1 : tout produit reçu passe par la réserve)']], 'VMJ', function (v) {
                        me.choisirBase(v);
                    }),
                    champFixe('lrFixeMini', 'mini', 0, 'Seuil mini rayon proposé à chaque produit', 'fixeMini'),
                    champFixe('lrFixeMaxi', 'maxi', 1, 'Capacité maxi rayon proposée à chaque produit', 'fixeMaxi'),
                    {xtype: 'numberfield', itemId: 'lrJours', value: 1, minValue: 1, maxValue: 90, allowDecimals: false, width: 55,
                        listeners: {change: function (f, v) {
                                if (v >= 1) {
                                    me.jours = v;
                                    me.recalculer();
                                }
                            }}},
                    {xtype: 'tbtext', itemId: 'lrJoursTexte', text: 'j'},
                    {xtype: 'tbtext', text: '· seuil ='},
                    boutons('lrSeuil', [['DEMI', '½'], ['DEUX_TIERS', '⅔'], ['EGAL', '= capacité']], 'DEUX_TIERS', function (v) {
                        me.regleSeuil = v;
                        me.recalculer();
                    }),
                    {xtype: 'button', itemId: 'lrAppliquer', text: 'Appliquer',
                        tooltip: 'Appliquer la règle (capacité maxi rayon, seuil mini rayon) à tous les produits en réserve de la recherche (toutes les pages), sauf les valeurs saisies à la main ; à enregistrer ensuite',
                        handler: function (b) {
                            if (me.baseCapacite === 'FIXE' && !me.fixesValides()) {
                                PrestigeToast.afficher('Saisissez le mini et le maxi (mini inférieur ou égal au maxi, 99 999 au plus).', {niveau: 'alerte'});
                                me.down(me.fixeMini === null ? '#lrFixeMini' : '#lrFixeMaxi').focus(true);
                                return;
                            }
                            me.appliquerRecherche(b);
                        }},
                    '->',
                    {xtype: 'button', itemId: 'lrImporter', text: 'Importer CIP/EAN', iconCls: 'importicon',
                        tooltip: 'Fichier Excel ou CSV d\'une colonne de codes CIP ou EAN13 : les produits reconnus sont proposés au cochage',
                        handler: function (b) {
                            me.importer(b);
                        }},
                    {xtype: 'button', itemId: 'lrCocherTout', text: 'Cocher toute la recherche', iconCls: 'icon-check',
                        tooltip: 'Coche tous les produits de la recherche, sur toutes les pages', handler: function (b) {
                            me.cocherRecherche(b, true);
                        }},
                    {xtype: 'button', itemId: 'lrDecocherTout', text: 'Décocher la recherche', tooltip: 'Décoche toute la recherche ; les produits qui ont du stock en réserve restent cochés',
                        handler: function (b) {
                            me.cocherRecherche(b, false);
                        }}
                ]
            }, {
                xtype: 'toolbar', dock: 'top', itemId: 'lrBandeau', style: 'background:#fff7e6;border-bottom:1px solid #f1d9a8', items: [
                    {xtype: 'tbtext', itemId: 'lrCompteur', text: ''},
                    '->',
                    {xtype: 'button', itemId: 'lrAnnuler', text: 'Annuler les changements', disabled: true, handler: function () {
                            me.changements = {};
                            me.refus = [];
                            me.majBandeau();
                            me.getView().refresh();
                        }},
                    {xtype: 'button', itemId: 'lrEnregistrer', text: 'Enregistrer', cls: 'btn-primary', disabled: true,
                        handler: function (b) {
                            me.enregistrer(b);
                        }}
                ]
            }, {
                /* retour du 16/11 : resultat de l'import ancre au-dessus de la liste (pas de fenetre surgissante) */
                xtype: 'panel', dock: 'top', itemId: 'lrImport', hidden: true, bodyPadding: 0,
                style: 'border-bottom:2px solid #9cc3e6', layout: {type: 'vbox', align: 'stretch'},
                dockedItems: [{xtype: 'toolbar', dock: 'top', style: 'background:#eef5fc', items: [
                            {xtype: 'tbtext', itemId: 'lrImportResume', text: ''},
                            '->',
                            /* plan du 19/11, point 9 : liste entiere des codes non retenus (inconnus, ambigus, en double) */
                            {xtype: 'button', itemId: 'lrImportExcel', text: 'Excel des codes non retenus', iconCls: 'export_excel_icon', hidden: true,
                                handler: function (b) {
                                    me.excelNonRetenus(b);
                                }},
                            {xtype: 'button', itemId: 'lrImportImprimer', text: 'Imprimer', iconCls: 'printable', hidden: true,
                                handler: function (b) {
                                    me.imprimerNonRetenus(b);
                                }},
                            {xtype: 'button', itemId: 'lrImportValider', text: 'Cocher', cls: 'btn-primary', disabled: true,
                                handler: function (b) {
                                    me.validerImport(b);
                                }},
                            {xtype: 'button', itemId: 'lrImportFermer', text: 'Fermer', handler: function () {
                                    me.fermerImport();
                                }}]}],
                items: [{xtype: 'grid', itemId: 'lrImportGrille', height: 170, border: false,
                        store: new Ext.data.Store({fields: ['id', 'code', 'par', 'cip', 'designation', 'emplacement',
                                {name: 'stockReserve', type: 'int'}, {name: 'enReserve', type: 'boolean'}]}),
                        columns: [
                            {text: 'Code lu', dataIndex: 'code', width: 120},
                            {text: 'Par', dataIndex: 'par', width: 60},
                            {text: 'CIP', dataIndex: 'cip', width: 85},
                            {text: 'Désignation', dataIndex: 'designation', flex: 1},
                            {text: 'Emplacement', dataIndex: 'emplacement', width: 110},
                            {text: 'Stock réserve', dataIndex: 'stockReserve', width: 85, align: 'right'},
                            {text: 'État', width: 130, renderer: function (v, meta, rec) {
                                    var c = me.changements[rec.get('id')], coche = c ? c.enReserve : rec.get('enReserve');
                                    return rec.get('enReserve') ? 'Déjà en réserve'
                                            : coche ? '<b style="color:#17795f">Coché</b>' : 'À cocher';
                                }}
                        ]},
                    {xtype: 'component', itemId: 'lrImportDetail', padding: '4 8', style: 'color:#5b6b7c', html: '', maxHeight: 160, autoScroll: true}]
            }, {
                xtype: 'pagingtoolbar', dock: 'bottom', store: me.store, displayInfo: true,
                displayMsg: 'Produits {0} à {1} sur {2} · les coches sont gardées en changeant de page ou de filtre',
                items: ['-', {xtype: 'button', itemId: 'lrExcel', text: 'Excel', iconCls: 'export_excel_icon',
                        tooltip: 'Toute la recherche, telle qu\'enregistrée', handler: function (b) {
                            PrestigeChargement.telecharger(b, base + 'liste/excel?' + Ext.Object.toQueryString(me.parametres()), 'Excel', 'liste_reserve.xlsx');
                        }},
                    {xtype: 'button', itemId: 'lrPdf', text: 'PDF', iconCls: 'printable',
                        tooltip: 'Toute la recherche, telle qu\'enregistrée', handler: function (b) {
                            me.pdf(b);
                        }}]
            }];

        var rendu = function (champ) {
            return function (v, meta, rec) {
                var l = me.etatLigne(rec);
                if (!l.enReserve) {
                    return '<span style="color:#9aa5b1">' + (rec.get(champ) === null ? '—' : rec.get(champ)) + '</span>';
                }
                var val = l[champ];
                if (val === null || val === undefined) {
                    return '<span style="color:#b42318;font-weight:bold" title="Aucune vente : à saisir">à saisir</span>';
                }
                var c = me.changements[rec.get('id')];
                if (c && c.manuel && c.manuel[champ]) {
                    return '<span style="color:#5b3fa0;font-weight:bold" title="Saisi à la main : la règle ne l\'écrase plus">' + val + ' ✎</span>';
                }
                if (c && c.propose) {
                    return '<span style="color:#2563eb;font-weight:bold" title="Valeur proposée par la règle, pas encore enregistrée">'
                            + (rec.get(champ) === null ? '—' : rec.get(champ)) + ' → ' + val + '</span>';
                }
                return String(val);
            };
        };

        me.plugins = [Ext.create('Ext.grid.plugin.CellEditing', {clicksToEdit: 1, pluginId: 'lrEdition',
                listeners: {
                    beforeedit: function (ed, e) {
                        var l = me.etatLigne(e.record);
                        /* plan du 15/12, point 1 : un produit hors reserve s'edite seulement dans la saisie enchainee
                           (recherche + Entree) ; l'editeur montre la valeur en cours (changement compris) */
                        if (!l.enReserve && me.editionClavier !== e.record) {
                            return false;
                        }
                        e.value = l[e.field] === undefined ? null : l[e.field];
                        me.valeurDebut = e.value;
                        me.suiteClavier = null;
                        /* seul un clic fait PENDANT la saisie la termine (voir garderChampClique) */
                        me.dernierClic = null;
                        return true;
                    },
                    edit: function (ed, e) {
                        var suite = me.suiteClavier, rec = me.editionClavier;
                        me.suiteClavier = null;
                        /* retire apres coup : Tab ouvre la cellule suivante pendant cet evenement, elle doit rester
                           editable pour un produit hors reserve */
                        Ext.defer(function () {
                            if (me.editionClavier === rec) {
                                me.editionClavier = null;
                            }
                        }, 1);
                        me.saisie(e.record, e.field, e.value, me.valeurDebut);
                        if (suite === 'capacite') {
                            me.editerClavier(e.record, 'seuilMini');
                        } else if (suite === 'seuilMini') {
                            me.focusRecherche();
                        } else {
                            me.garderChampClique();
                        }
                    },
                    canceledit: function () {
                        me.suiteClavier = null;
                        me.editionClavier = null;
                    }
                }})];
        /* editeur de cellule : texte preselectionne ; Entree enchaine sur le champ suivant (voir edit) */
        var editeur = function (champ) {
            return {xtype: 'numberfield', minValue: 0, allowDecimals: false,
                listeners: {specialkey: function (f, e) {
                        if (e.getKey() === e.ENTER) {
                            me.suiteClavier = champ;
                        }
                    },
                    /* clic dans un editeur deja ouvert (le seuil ouvert apres Entree) : le navigateur y poserait le
                       curseur et la frappe completerait la valeur ; tant que rien n'est tape, le clic reselectionne tout */
                    render: function (f) {
                        testextjs.view.stockmanagement.reserve.ListeReserveGrid.preselection(f, function () {
                            return me.valeurDebut === null || me.valeurDebut === undefined ? '' : String(me.valeurDebut);
                        });
                    }}};
        };

        me.columns = [
            {text: '', dataIndex: 'enReserve', width: 34, sortable: false, menuDisabled: true, align: 'center', tdCls: 'lr-coche',
                renderer: function (v, meta, rec) {
                    var l = me.etatLigne(rec);
                    if (l.verrou) {
                        meta.tdAttr = 'data-qtip="' + Ext.String.htmlEncode('Encore ' + rec.get('stockReserve')
                                + ' en réserve : videz d\'abord la réserve vers le rayon pour retirer ce produit.') + '"';
                        return '<span class="lr-cadenas" style="cursor:not-allowed">🔒</span>';
                    }
                    return '<span class="lr-case" role="checkbox" aria-checked="' + l.enReserve + '" style="cursor:pointer;font-size:15px">'
                            + (l.enReserve ? '☑' : '☐') + '</span>';
                }},
            /* retour du 22/11 : a 1280×720 les colonnes faisaient 1 266 px pour 1 215 px de vue. Les colonnes de texte
               se partagent la place (avec un minimum), les en-tetes chiffres passent sur deux lignes. */
            {text: 'CIP', dataIndex: 'cip', width: 85},
            {text: 'Désignation', dataIndex: 'designation', flex: 2, minWidth: 180},
            {text: 'Emplacement', dataIndex: 'emplacement', flex: 1, minWidth: 85},
            {text: 'Famille', dataIndex: 'famille', flex: 1, minWidth: 85},
            {text: 'Grossiste', dataIndex: 'grossiste', flex: 1, minWidth: 85},
            {text: 'Stock<br>rayon', menuText: 'Stock rayon', tooltip: 'Stock rayon', dataIndex: 'stockRayon', width: 62, align: 'right'},
            {text: 'Stock<br>réserve', menuText: 'Stock réserve', tooltip: 'Stock réserve', dataIndex: 'stockReserve', width: 66, align: 'right'},
            {text: 'VMJ', dataIndex: 'vmj', width: 60, align: 'right', renderer: function (v) {
                    return v === null || v === undefined ? '—' : Ext.util.Format.number(v, '0,000.00').replace('.', ',');
                }},
            {text: 'Capacité<br>maxi rayon', menuText: 'Capacité maxi rayon', tooltip: 'Capacité maxi rayon', dataIndex: 'capacite', width: 92, align: 'right', renderer: rendu('capacite'),
                editor: editeur('capacite')},
            {text: 'Seuil mini<br>rayon', menuText: 'Seuil mini rayon', tooltip: 'Seuil mini rayon', dataIndex: 'seuilMini', width: 88, align: 'right', renderer: rendu('seuilMini'),
                editor: editeur('seuilMini')},
            {text: 'État', width: 150, sortable: false, renderer: function (v, meta, rec) {
                    return me.texteEtat(rec);
                }}
        ];

        me.listeners = {
            cellclick: function (view, td, col, rec, tr, row, e) {
                if (e.getTarget('.lr-case')) {
                    me.basculer(rec);
                }
            },
            afterrender: function () {
                /* plan du 15/12, point 1 : dernier clic de souris (voir garderChampClique) */
                me.clicCapture = function (ev) {
                    me.dernierClic = {el: ev.target, t: Date.now()};
                };
                document.addEventListener('mousedown', me.clicCapture, true);
                /* phase de capture : la navigation clavier de la grille (ExtJS) prend Espace pour la selection et
                   arrete l'evenement ; ici la touche est traitee avant elle */
                me.getEl().dom.addEventListener('keydown', function (ev) {
                    var dansSaisie = /^(INPUT|TEXTAREA|SELECT)$/.test((ev.target && ev.target.tagName) || ''),
                            touche = ev.keyCode, fin = function () {
                                ev.preventDefault();
                                ev.stopPropagation();
                            };
                    if (touche === 32 && !ev.ctrlKey && !dansSaisie) {
                        var sel = me.getSelectionModel().getSelection()[0];
                        if (sel) {
                            fin();
                            me.basculer(sel);
                        }
                    } else if (ev.ctrlKey && touche === 65 && !dansSaisie) {
                        fin();
                        me.cocherPage();
                    } else if (ev.ctrlKey && touche === 83) {
                        fin();
                        /* contre-verification de Codex : premiere saisie de cellule (sans Entree), le bouton est
                           encore grise ; la valeur tapee est d'abord validee */
                        var ed = me.getPlugin('lrEdition');
                        if (ed && ed.editing) {
                            ed.completeEdit();
                        }
                        var b = me.down('#lrEnregistrer');
                        if (b && !b.isDisabled()) {
                            me.enregistrer(b);
                        }
                    }
                }, true);
            }
        };
        me.callParent(arguments);
    },

    onDestroy: function () {
        if (this.clicCapture) {
            document.removeEventListener('mousedown', this.clicCapture, true);
        }
        this.callParent(arguments);
    },

    reloadGrid: function () {
        var me = this;
        me.store.loadPage(1);
        me.compterBase();
    },

    parametres: function () {
        var me = this, v = function (id) {
            var c = me.down('#' + id);
            return c && c.getValue() ? c.getValue() : '';
        };
        return {search: v('lrRecherche'), zoneId: v('lrZone'), familleId: v('lrFamille'), grossisteId: v('lrGrossiste'), etat: this.etat};
    },

    /* clavier : recherche validee par Entree, le curseur va ensuite dans la capacite du premier produit trouve */
    chercher: function (clavier) {
        var me = this;
        me.store.loadPage(1, clavier === true ? {callback: function (recs, op, reussi) {
                if (reussi && recs && recs.length) {
                    me.editerClavier(recs[0], 'capacite');
                } else {
                    me.focusRecherche();
                }
            }} : undefined);
    },

    /* ouvre l'editeur d'une cellule apres le retour de focus de la grille (CellEditing le rend a la vue en differe) */
    editerClavier: function (rec, champ) {
        var me = this;
        Ext.defer(function () {
            var col = me.down('gridcolumn[dataIndex=' + champ + ']'), pl = me.getPlugin('lrEdition');
            if (!col || !pl || me.store.indexOf(rec) < 0 || me.isDestroyed) {
                return;
            }
            me.editionClavier = rec;
            if (pl.startEdit(rec, col) !== true) {
                me.editionClavier = null;
            }
        }, 60);
    },

    /* saisie quittee par un clic dans un autre champ (recherche, filtre...) : CellEditing rend ensuite le focus a la
       grille et le vole au champ clique ; la frappe suivante (Ctrl + A : cocher la page) partait alors dans la grille.
       Le champ clique (retenu au mousedown, phase de capture) reprend le curseur apres ce retour de focus. */
    garderChampClique: function () {
        var me = this, vue = me.getView(), clic = me.dernierClic;
        me.dernierClic = null;
        if (!clic || Date.now() - clic.t > 1000 || !/^(INPUT|TEXTAREA|SELECT)$/.test(clic.el.tagName || '')
                || !vue.getEl() || vue.getEl().contains(clic.el)) {
            return;
        }
        vue.cancelFocus();
        Ext.defer(function () {
            if (!me.isDestroyed && document.activeElement !== clic.el && document.body.contains(clic.el)) {
                vue.cancelFocus();
                clic.el.focus();
            }
        }, 30);
    },

    focusRecherche: function () {
        var me = this;
        Ext.defer(function () {
            var f = me.down('#lrRecherche');
            if (f && !me.isDestroyed) {
                f.focus(true);
            }
        }, 60);
    },

    /* nombre de produits en reserve en base (pour le bandeau) */
    compterBase: function () {
        var me = this;
        Ext.Ajax.request({url: '../api/v1/reserve/liste', method: 'GET', params: {etat: 'EN_RESERVE', limit: 1},
            success: function (r) {
                var o = Ext.decode(r.responseText, true);
                me.nbEnReserveBase = o && o.total ? o.total : 0;
                me.majBandeau();
            }});
    },

    /* etat affiche d'une ligne : base + changement en attente */
    etatLigne: function (rec) {
        var c = this.changements[rec.get('id')];
        var enReserve = c ? c.enReserve : rec.get('enReserve');
        return {
            enReserve: enReserve,
            verrou: rec.get('enReserve') && rec.get('stockReserve') > 0,
            capacite: c && c.capacite !== undefined ? c.capacite : rec.get('capacite'),
            seuilMini: c && c.seuilMini !== undefined ? c.seuilMini : rec.get('seuilMini')
        };
    },

    texteEtat: function (rec) {
        var me = this, l = me.etatLigne(rec), c = me.changements[rec.get('id')];
        var refus = Ext.Array.findBy(me.refus, function (x) {
            return x.id === rec.get('id');
        });
        if (refus) {
            return '<span style="color:#b42318;font-weight:bold" title="' + Ext.String.htmlEncode(refus.motif) + '">Refusé : ' + Ext.String.htmlEncode(refus.motif) + '</span>';
        }
        /* plan du 08/12, point 5 : refus garde en base (enregistrement precedent), tant que rien n'est change ici */
        if (!c && rec.get('refus')) {
            var quand = rec.get('refusLe') ? 'Refusé le ' + rec.get('refusLe') + ' : ' : 'Refusé : ';
            return '<span style="color:#b42318;font-weight:bold" title="' + Ext.String.htmlEncode(quand + rec.get('refus')) + '">Refusé : '
                    + Ext.String.htmlEncode(rec.get('refus')) + '</span>';
        }
        /* demande du 13/12 : un produit verrouille (stock en reserve) peut recevoir un reglage, il s'affiche */
        if (c && c.enReserve && rec.get('enReserve')) {
            return '<span style="color:#5b3fa0;font-weight:bold">' + (c.regle && !(c.manuel.capacite || c.manuel.seuilMini) ? 'Règle appliquée' : 'Réglage modifié') + '</span>';
        }
        if (l.verrou) {
            return '<span style="color:#5b6b7c">En réserve, verrouillé</span>';
        }
        if (c && c.enReserve && !rec.get('enReserve')) {
            return '<span style="color:#17795f;font-weight:bold">Nouveau' + (c.manuel && (c.manuel.capacite || c.manuel.seuilMini) ? ', ajusté à la main' : '') + '</span>';
        }
        if (c && !c.enReserve && rec.get('enReserve')) {
            return '<span style="color:#a35400;font-weight:bold">À retirer</span>';
        }
        if (c && c.enReserve) {
            return '<span style="color:#5b3fa0;font-weight:bold">Réglage modifié</span>';
        }
        if (l.enReserve && (rec.get('vmj') === null || !(rec.get('vmj') > 0)) && (l.capacite === null || l.capacite === undefined)) {
            return '<span style="color:#b42318">Aucune vente : à saisir</span>';
        }
        return l.enReserve ? 'Déjà en réserve' : '';
    },

    /* proposition de la regle pour un produit nouvellement coche (sauf valeurs saisies a la main) */
    proposer: function (c) {
        var cap = this.capaciteRegle(c);
        if (!c.manuel.capacite) {
            c.capacite = cap === null ? c.base.capacite : cap;
        }
        if (!c.manuel.seuilMini) {
            c.seuilMini = cap === null ? c.base.seuilMini : this.seuilRegle(c.capacite);
        }
        c.propose = cap !== null;
    },

    nouveau: function (r) {
        return {base: {enReserve: r.enReserve, capacite: r.capacite, seuilMini: r.seuilMini}, vmj: r.vmj,
            stockReserve: r.stockReserve, stockRayon: r.stockRayon, manuel: {}};
    },

    /* capacite proposee selon la base choisie (VMJ x jours, ou stock compte) */
    capaciteRegle: function (c) {
        var S = testextjs.view.stockmanagement.reserve.ListeReserveGrid;
        if (this.baseCapacite === 'FIXE') {
            return this.fixesValides() ? this.fixeMaxi : null;
        }
        return this.baseCapacite === 'STOCK' ? S.capaciteStock(c.stockRayon, c.stockReserve) : S.capacite(c.vmj, this.jours);
    },

    fixesValides: function () {
        return this.fixeMini !== null && this.fixeMaxi !== null && this.fixeMini <= this.fixeMaxi && this.fixeMaxi <= 99999;
    },

    /* seuil mini propose pour une capacite : mini tape (jamais au-dessus de la capacite saisie a la main), ou part choisie */
    seuilRegle: function (capacite) {
        if (this.baseCapacite === 'FIXE') {
            return capacite === null || capacite === undefined ? null : Math.min(this.fixeMini, capacite);
        }
        return testextjs.view.stockmanagement.reserve.ListeReserveGrid.seuil(capacite, this.regleSeuil);
    },

    choisirBase: function (v) {
        var me = this, jours = me.down('#lrJours');
        me.baseCapacite = v;
        if (jours) {
            jours.setDisabled(v !== 'VMJ');
        }
        me.down('#lrFixeMini').setDisabled(v !== 'FIXE');
        me.down('#lrFixeMaxi').setDisabled(v !== 'FIXE');
        me.down('#lrSeuil').setDisabled(v === 'FIXE');
        if (v === 'FIXE') {
            me.down('#lrFixeMini').focus(true, 50);
        }
        if (v === 'STOCK' && me.regleSeuil !== 'DEMI') {
            /* demande du 13/12 : seuil mini = la moitie par defaut */
            var seg = me.down('#lrSeuil'), b = seg && Ext.Array.findBy(seg.query('button'), function (x) {
                return x.valeur === 'DEMI';
            });
            me.regleSeuil = 'DEMI';
            if (b) {
                b.toggle(true);
            }
        }
        me.recalculer();
    },

    /*
     * demande du 13/12 : la regle s'applique aussi aux produits deja en reserve de toute la recherche (apres la mise en
     * place, 264 produits restaient a capacite 0) ; valeurs saisies a la main gardees ; rien n'est ecrit avant
     * « Enregistrer ». Question dans le bouton.
     */
    appliquerRecherche: function (b) {
        var me = this;
        PrestigeConfirmation.bouton(b, 'Appliquer la règle aux produits en réserve de la recherche ?', function () {
            var fin = PrestigeChargement.occuper(b, 'Application');
            Ext.Ajax.request({url: '../api/v1/reserve/liste/tout', method: 'GET', params: me.parametres(),
                callback: function (o, succes, r) {
                    var rep = succes ? Ext.decode(r.responseText, true) : null;
                    if (!rep || !rep.success) {
                        fin('Échec', false);
                        return;
                    }
                    var faits = 0, sansValeur = 0;
                    Ext.Array.each(rep.data, function (x) {
                        var c = me.changements[x.id];
                        if (!(c ? c.enReserve : x.enReserve)) {
                            return;
                        }
                        if (!c) {
                            c = me.nouveau(x);
                            c.enReserve = true;
                            c.capacite = x.capacite;
                            c.seuilMini = x.seuilMini;
                        }
                        c.regle = true;
                        me.proposer(c);
                        if (!c.propose) {
                            sansValeur++;
                        }
                        if (c.enReserve === c.base.enReserve && c.capacite === c.base.capacite && c.seuilMini === c.base.seuilMini) {
                            delete me.changements[x.id];
                        } else {
                            me.changements[x.id] = c;
                            faits++;
                        }
                    });
                    me.majBandeau();
                    me.getView().refresh();
                    fin(faits + ' réglage(s) proposé(s)' + (sansValeur ? ', ' + sansValeur + ' sans valeur (rayon et réserve à 0, ou aucune vente)' : ''), true);
                }});
        });
    },

    /* Ctrl + A : coche toute la page affichee */
    cocherPage: function () {
        var me = this;
        me.store.each(function (rec) {
            if (!me.etatLigne(rec).enReserve) {
                me.appliquer(rec.get('id'), Ext.apply({id: rec.get('id')}, rec.data), true);
            }
        });
        me.majBandeau();
        me.getView().refresh();
        me.garderFocus();
    },

    /* apres un redessin, le focus revient sur la ligne choisie : Espace et les raccourcis restent utilisables */
    garderFocus: function () {
        var sel = this.getSelectionModel().getSelection()[0];
        if (sel && this.store.indexOf(sel) >= 0) {
            this.getView().focusRow(sel);
        }
    },

    /* coche ou decoche une ligne de la grille */
    basculer: function (rec) {
        var me = this, id = rec.get('id'), l = me.etatLigne(rec);
        if (l.verrou) {
            return;
        }
        me.appliquer(id, Ext.apply({id: id}, rec.data), !l.enReserve);
        me.refus = Ext.Array.filter(me.refus, function (x) {
            return x.id !== id;
        });
        me.majBandeau();
        me.getView().refreshNode(me.store.indexOf(rec));
        me.garderFocus();
    },

    appliquer: function (id, r, coche) {
        var me = this, c = me.changements[id];
        if (r.enReserve && r.stockReserve > 0 && !coche) {
            return false;
        }
        if (coche === r.enReserve) {
            delete me.changements[id];
            return true;
        }
        c = me.nouveau(r);
        c.enReserve = coche;
        if (coche) {
            me.proposer(c);
        } else {
            c.capacite = r.capacite;
            c.seuilMini = r.seuilMini;
        }
        me.changements[id] = c;
        return true;
    },

    saisie: function (rec, champ, valeur, debut) {
        var me = this, id = rec.get('id'), c = me.changements[id];
        valeur = valeur === '' || valeur === undefined ? null : valeur;
        /* Entree sans frappe (valeur inchangee) : rien ne change, un produit hors reserve n'est pas coche */
        if (arguments.length > 3 && valeur === (debut === undefined ? null : debut)) {
            rec.reject();
            return;
        }
        /* l'editeur a deja ecrit la saisie dans l'enregistrement : on revient d'abord a la valeur lue en base, sinon
           la base du changement serait la saisie elle-meme et un reglage d'un produit deja en reserve se perdrait */
        rec.reject();
        if (!c) {
            c = me.nouveau(rec.data);
            c.enReserve = false;
        }
        /* plan du 15/12, point 1 (relecture) : taper une valeur coche le produit, comme la case : valeurs de la regle
           VMJ proposees d'abord (un produit en attente de retrait est recoche) */
        if (!c.enReserve) {
            var n = me.nouveau(rec.data);
            n.enReserve = true;
            n.capacite = rec.get('capacite');
            n.seuilMini = rec.get('seuilMini');
            if (!n.base.enReserve) {
                me.proposer(n);
            }
            c = me.changements[id] = n;
        }
        c.manuel[champ] = true;
        c[champ] = valeur === null || valeur === '' ? null : valeur;
        /* produit nouvellement coche : le seuil non saisi suit la capacite tapee (meme regle que « recalculer ») */
        if (champ === 'capacite' && !c.base.enReserve && c.propose && !c.manuel.seuilMini) {
            c.seuilMini = me.seuilRegle(c.capacite);
        }
        if (c.enReserve === c.base.enReserve && c.capacite === c.base.capacite && c.seuilMini === c.base.seuilMini) {
            delete me.changements[id];
        }
        me.majBandeau();
        me.getView().refreshNode(me.store.indexOf(rec));
    },

    recalculer: function () {
        var me = this;
        Ext.Object.each(me.changements, function (id, c) {
            if (c.enReserve && (!c.base.enReserve || c.regle)) {
                me.proposer(c);
            }
        });
        me.majBandeau();
        me.getView().refresh();
    },

    bilan: function () {
        var n = {nouveaux: 0, retires: 0, reglages: 0};
        Ext.Object.each(this.changements, function (id, c) {
            if (c.enReserve && !c.base.enReserve) {
                n.nouveaux++;
            } else if (!c.enReserve && c.base.enReserve) {
                n.retires++;
            } else if (c.enReserve) {
                n.reglages++;
            }
        });
        n.total = n.nouveaux + n.retires + n.reglages;
        return n;
    },

    majBandeau: function () {
        var me = this, n = me.bilan(), coches = me.nbEnReserveBase + n.nouveaux - n.retires;
        var t = '<b style="color:#a35400">' + coches + ' produit(s) coché(s)</b> sur toutes les pages';
        if (n.total) {
            t += ' : ' + n.nouveaux + ' nouveau(x), ' + n.retires + ' retiré(s), ' + n.reglages + ' réglage(s) modifié(s)';
        }
        if (me.refus.length) {
            t += ' · <b style="color:#b42318">' + me.refus.length + ' refus</b> (colonne État, filtre « Refusés »)';
        }
        var cpt = me.down('#lrCompteur');
        if (cpt) {
            cpt.setText(t);
        }
        var b = me.down('#lrEnregistrer');
        if (b && !b.prestigeConfirmation) {
            b.setText(n.total ? 'Enregistrer ' + n.total + ' changement(s)' : 'Enregistrer');
            b.setDisabled(!n.total);
        }
        var a = me.down('#lrAnnuler');
        if (a) {
            a.setDisabled(!n.total && !me.refus.length);
        }
        if (me.importe) {
            me.majImport();
        }
    },

    cocherRecherche: function (b, coche) {
        var me = this, fin = PrestigeChargement.occuper(b, coche ? 'Cochage' : 'Décochage');
        Ext.Ajax.request({url: '../api/v1/reserve/liste/tout', method: 'GET', params: me.parametres(),
            callback: function (o, succes, r) {
                var rep = succes ? Ext.decode(r.responseText, true) : null;
                if (!rep || !rep.success) {
                    fin('Échec', false);
                    return;
                }
                var faits = 0, verrous = 0;
                Ext.Array.each(rep.data, function (x) {
                    var c = me.changements[x.id], actuel = c ? c.enReserve : x.enReserve;
                    if (actuel === coche) {
                        return;
                    }
                    if (me.appliquer(x.id, x, coche)) {
                        faits++;
                    } else {
                        verrous++;
                    }
                });
                me.majBandeau();
                me.getView().refresh();
                fin(coche ? faits + ' coché(s)' : faits + ' décoché(s)' + (verrous ? ', ' + verrous + ' restés cochés (stock réserve)' : ''), true);
            }});
    },

    enregistrer: function (b) {
        var me = this, pl = me.getPlugin('lrEdition');
        /* Ctrl + S pendant une saisie de cellule : la valeur tapee (sans Entree) compte */
        if (pl && pl.editing) {
            pl.completeEdit();
        }
        var n = me.bilan();
        if (!n.total) {
            return;
        }
        PrestigeConfirmation.bouton(b, 'Confirmer : ' + n.nouveaux + ' mis en réserve, ' + n.retires + ' retiré(s), ' + n.reglages + ' réglage(s) ?', function () {
            var lignes = [];
            Ext.Object.each(me.changements, function (id, c) {
                lignes.push({id: id, enReserve: c.enReserve,
                    capacite: c.enReserve ? (c.capacite === undefined ? null : c.capacite) : null,
                    seuilMini: c.enReserve ? (c.seuilMini === undefined ? null : c.seuilMini) : null});
            });
            var fin = PrestigeChargement.occuper(b, 'Enregistrement');
            Ext.Ajax.request({url: '../api/v1/reserve/liste/enregistrer', method: 'POST', jsonData: {lignes: lignes},
                callback: function (o, succes, r) {
                    var rep = succes ? Ext.decode(r.responseText, true) : null;
                    if (!rep || !rep.success) {
                        fin((rep && rep.msg) || 'Échec de l\'enregistrement', false);
                        return;
                    }
                    var ok = rep.misEnReserve + rep.retires + rep.reglages;
                    me.refus = rep.refus || [];
                    var gardes = {};
                    Ext.Array.each(me.refus, function (x) {
                        if (me.changements[x.id]) {
                            gardes[x.id] = me.changements[x.id];
                        }
                    });
                    me.changements = gardes;
                    /* l'import est enregistre : son etat (deja en reserve) serait perime */
                    if (me.importe) {
                        me.fermerImport();
                    }
                    fin(ok + ' produit(s) enregistré(s)' + (me.refus.length ? ', ' + me.refus.length + ' refus' : ''), !me.refus.length);
                    /* plan du 15/12 (ergonomie) : le « ✓ » efface (2,5 s, 6 s s'il y a des refus), le bouton reprenait
                       le libelle d'avant l'enregistrement (« Enregistrer 1 changement(s) ») : il dit l'etat reel */
                    setTimeout(function () {
                        if (!me.isDestroyed) {
                            me.majBandeau();
                        }
                    }, me.refus.length ? 6100 : 2600);
                    me.store.load();
                    me.compterBase();
                }});
        });
    },

    /* retour du 16/11 : fichier Excel ou CSV de codes CIP / EAN13 ; rien n'est coche avant la validation */
    importer: function (b) {
        var me = this, input = document.createElement('input');
        input.type = 'file';
        input.accept = '.xlsx,.xls,.csv,.txt';
        input.style.display = 'none';
        input.className = 'lr-fichier-import';
        document.body.appendChild(input);
        input.addEventListener('change', function () {
            var f = input.files && input.files[0];
            document.body.removeChild(input);
            if (!f) {
                return;
            }
            var fin = PrestigeChargement.occuper(b, 'Lecture du fichier');
            fetch('../api/v1/reserve/liste/import', {method: 'POST', credentials: 'same-origin',
                headers: {'Content-Type': 'application/octet-stream'}, body: f}).then(function (r) {
                return r.json();
            }).then(function (d) {
                if (!d || !d.success) {
                    fin((d && d.msg) || 'Fichier illisible', false);
                    return;
                }
                fin(d.reconnus.length + ' produit(s) reconnu(s)', true);
                me.afficherImport(d);
            })['catch'](function () {
                fin('Le serveur ne répond pas', false);
            });
        });
        input.click();
    },

    /* produits reconnus encore a cocher (ni deja en reserve, ni deja coches a l'ecran) */
    aCocherImport: function () {
        var me = this;
        return Ext.Array.filter(me.importe ? me.importe.reconnus : [], function (x) {
            var c = me.changements[x.id];
            return !(c ? c.enReserve : x.enReserve);
        });
    },

    afficherImport: function (d) {
        var me = this, p = me.down('#lrImport'), e = Ext.String.htmlEncode;
        me.importe = d;
        me.down('#lrImportGrille').getStore().loadData(d.reconnus);
        var deja = Ext.Array.filter(d.reconnus, function (x) {
            return x.enReserve;
        }).length;
        var t = '<b>Import : ' + d.lus + ' code(s) lu(s), ' + d.reconnus.length + ' produit(s) reconnu(s)</b>';
        if (deja) {
            t += ' dont ' + deja + ' déjà en réserve';
        }
        if (d.inconnus.length) {
            t += ' · <b style="color:#b42318">' + d.inconnus.length + ' inconnu(s)</b>';
        }
        if (d.ambigus.length) {
            t += ' · <b style="color:#a35400">' + d.ambigus.length + ' ambigu(s)</b>';
        }
        if (d.doublons || d.memeProduit) {
            t += ' · ' + (d.doublons + d.memeProduit) + ' en double';
        }
        me.down('#lrImportResume').setText(t);
        var detail = [];
        /* plan du 19/11, point 9 : tous les codes inconnus (avant : 30 au plus), et les codes en double un par un */
        if (d.inconnus.length) {
            detail.push('<b>Inconnus (' + d.inconnus.length + ')</b> : <span class="lr-inconnus">' + e(d.inconnus.join(', ')) + '</span>');
        }
        if (d.enDouble && d.enDouble.length) {
            detail.push('<b>En double (' + d.enDouble.length + ')</b> : ' + Ext.Array.map(d.enDouble, function (x) {
                return '<span class="lr-double">' + e(x.code) + ' → ' + e(x.designation) + ' (' + e(me.detailEnDouble(x)) + ')</span>';
            }).join(' ; '));
        }
        if (d.ambigus.length) {
            detail.push('<b>Ambigus</b> (plusieurs produits, à cocher à la main) : ' + Ext.Array.map(d.ambigus.slice(0, 10), function (a) {
                return e(a.code) + ' → ' + e(a.produits.join(' / '));
            }).join(' ; ') + (d.ambigus.length > 10 ? '…' : ''));
        }
        if (d.ignorees) {
            detail.push(d.ignorees + ' cellule(s) ignorée(s) (en-tête, texte, nombre trop court)');
        }
        var det = me.down('#lrImportDetail'), nonRetenus = me.lignesNonRetenus().length > 0;
        det.update(detail.join('<br>'));
        det.setVisible(detail.length > 0);
        me.down('#lrImportExcel').setVisible(nonRetenus);
        me.down('#lrImportImprimer').setVisible(nonRetenus);
        me.majImport();
        p.show();
    },

    /* plan du 19/11, point 9 : memes regles que ImportReserveExcel.detailEnDouble */
    detailEnDouble: function (x) {
        var l = [];
        if ((x.fois || 1) > 1) {
            l.push('lu ' + x.fois + ' fois');
        }
        if (x.memeQue) {
            l.push('même produit que ' + x.memeQue);
        }
        return l.join(' ; ');
    },

    /* lignes {motif, code, designation, detail} dans l'ordre de ImportReserveExcel.lignes : l'impression et l'Excel
       montrent les memes lignes */
    lignesNonRetenus: function () {
        var me = this, d = me.importe || {}, l = [];
        Ext.Array.each(d.inconnus || [], function (c) {
            l.push(['Inconnu', c, '', 'aucun produit ne porte ce code']);
        });
        Ext.Array.each(d.ambigus || [], function (a) {
            l.push(['Ambigu', a.code, (a.produits || []).join(' / '), 'à cocher à la main']);
        });
        Ext.Array.each(d.enDouble || [], function (x) {
            l.push(['En double', x.code, x.designation, me.detailEnDouble(x)]);
        });
        return l;
    },

    excelNonRetenus: function (b) {
        var d = this.importe || {};
        PrestigeChargement.telecharger(b, '../api/v1/reserve/liste/import/excel', 'Excel', 'import_reserve_codes_non_retenus.xlsx',
                {method: 'POST', headers: {'Content-Type': 'application/json'},
                    body: Ext.JSON.encode({lus: d.lus, inconnus: d.inconnus || [], ambigus: d.ambigus || [], enDouble: d.enDouble || []})});
    },

    /* impression par le navigateur, dans un cadre invisible (pas de fenetre) : titre, date, compte, tableau */
    imprimerNonRetenus: function (b) {
        var me = this, e = Ext.String.htmlEncode, l = me.lignesNonRetenus(), d = me.importe || {};
        var compte = {Inconnu: 0, Ambigu: 0, 'En double': 0};
        Ext.Array.each(l, function (x) {
            compte[x[0]]++;
        });
        var html = '<!DOCTYPE html><html><head><meta charset="utf-8"><title>Import liste réserve : codes non retenus</title>'
                + '<style>body{font:12px Arial,sans-serif;margin:12mm}h3{margin:0 0 4px}p{margin:0 0 8px;color:#444}'
                + 'table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:3px 6px;text-align:left;vertical-align:top}'
                + 'th{background:#eee}tr{page-break-inside:avoid}</style></head><body>'
                + '<h3>IMPORT LISTE RÉSERVE : CODES NON RETENUS</h3>'
                + '<p>' + e(Ext.Date.format(new Date(), 'd/m/Y H:i')) + ' · ' + (d.lus || 0) + ' code(s) lu(s) · ' + compte.Inconnu + ' inconnu(s) · '
                + compte.Ambigu + ' ambigu(s) · ' + compte['En double'] + ' code(s) en double</p>'
                + '<table class="lr-non-retenus"><thead><tr><th>Motif</th><th>Code</th><th>Désignation</th><th>Détail</th></tr></thead><tbody>'
                + Ext.Array.map(l, function (x) {
                    return '<tr><td>' + e(x[0]) + '</td><td>' + e(x[1]) + '</td><td>' + e(x[2]) + '</td><td>' + e(x[3]) + '</td></tr>';
                }).join('') + '</tbody></table></body></html>';
        var ancien = document.getElementById('lr-impression-non-retenus');
        if (ancien) {
            ancien.parentNode.removeChild(ancien);
        }
        var f = document.createElement('iframe');
        f.id = 'lr-impression-non-retenus';
        f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
        document.body.appendChild(f);
        var doc = f.contentWindow.document;
        doc.open();
        doc.write(html);
        doc.close();
        setTimeout(function () {
            f.contentWindow.focus();
            f.contentWindow.print();
        }, 100);
    },

    majImport: function () {
        var me = this, b = me.down('#lrImportValider'), n = me.aCocherImport().length;
        if (b && !b.prestigeConfirmation) {
            b.setText(n ? 'Cocher les ' + n + ' produit(s) reconnu(s)' : 'Rien à cocher');
            b.setDisabled(!n);
        }
        me.down('#lrImportGrille').getView().refresh();
    },

    validerImport: function (b) {
        var me = this, a = me.aCocherImport();
        if (!a.length) {
            return;
        }
        PrestigeConfirmation.bouton(b, 'Confirmer : cocher ' + a.length + ' produit(s) ?', function () {
            Ext.Array.each(a, function (x) {
                me.appliquer(x.id, x, true);
            });
            me.majBandeau();
            me.getView().refresh();
            me.majImport();
            me.down('#lrImportResume').setText(me.down('#lrImportResume').text
                    + ' · <b style="color:#17795f">' + a.length + ' coché(s) : enregistrez pour les mettre en réserve</b>');
        });
    },

    fermerImport: function () {
        this.importe = null;
        this.down('#lrImportGrille').getStore().removeAll();
        this.down('#lrImport').hide();
    },

    pdf: function (b) {
        var me = this, fin = PrestigeChargement.occuper(b, 'PDF');
        Ext.Ajax.request({url: '../api/v1/reserve/liste/pdf', method: 'GET', params: me.parametres(),
            callback: function (o, succes, r) {
                var rep = succes ? Ext.decode(r.responseText, true) : null;
                if (!rep || !rep.success || !rep.url) {
                    fin((rep && rep.msg) || 'Impression impossible', false);
                    return;
                }
                fin(rep.lignes + ' ligne(s)', true);
                window.open('..' + rep.url, '_blank');
            }});
    }
});
