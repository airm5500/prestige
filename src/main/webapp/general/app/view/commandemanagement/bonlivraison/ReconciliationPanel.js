/* global Ext, PrestigeConfirmation */

/*
 * Reconciliation des produits non reconnus apres l'import d'un BL.
 * Plan du 03/12, point 3b :
 *  - bouton « Vérifier les similarités » : chaque ligne est comparee aux produits existants par le code et par le nom
 *    (meme detection qu'a la creation d'un article) et aux lignes precedentes du BL ;
 *  - badges : vert (aucun doublon), rouge (a verifier), point d'exclamation rouge (information manquante ou
 *    incorrecte : TVA inconnue, prix absent...) ; une ligne avec le point d'exclamation ne se cree pas en masse ;
 *  - filtre : tous / produits corrects / produits avec point d'exclamation ;
 *  - TVA choisie dans la ligne, par une liste (point 4 : la TVA du fichier est deja rapprochee par sa valeur) ;
 *  - creation en masse des lignes cochees, par le meme chemin et avec les memes valeurs par defaut que « Créer »
 *    (emplacement « Default », famille « SPECIALITES PUBLIQUES », grossiste du BL), puis rapport des succes et
 *    echecs dans l'ecran ;
 *  - aucun defilement horizontal.
 */
Ext.define('testextjs.view.commandemanagement.bonlivraison.ReconciliationPanel', {
    extend: 'Ext.window.Window',
    xtype: 'reconciliation-panel',

    title: 'Réconciliation des produits non reconnus',
    width: 1280,
    height: 560,
    layout: 'border',
    modal: true,
    closable: true,
    resizable: true,
    maximizable: true,
    closeAction: 'destroy',

    config: {
        orderId: null,
        grossisteId: null,
        nonReconnus: [],
        nbReconnus: 0,
        nbTotal: 0,
        csvLink: null,
        parentGrid: null
    },

    initComponent: function () {
        var me = this;
        me.rows = [];
        me.reconcilesCount = 0;
        me.filtre = 'tous';
        me.verifie = false;

        /* la fenetre tient dans l'ecran (1280 x 600 compris) : jamais de defilement horizontal */
        var vue = Ext.getBody().getViewSize();
        me.width = Math.min(1280, Math.max(900, vue.width - 16));
        me.height = Math.min(560, Math.max(400, vue.height - 16));

        Ext.Array.each(me.getNonReconnus(), function (item, i) {
            /* Ext.apply(cible, valeurs, defauts) : la ligne garde son statut si elle en a un */
            var r = Ext.apply({}, item, {statut: 'pending', familleId: null, familleName: null});
            /* la verification se refait a chaque ouverture */
            me.rows.push(Ext.apply(r, {
                rang: i,
                codeTvaId: item.codeTvaId || null,
                anomalies: [],
                sim: null,
                semblables: [],
                coche: false
            }));
        });

        me.storeTva = Ext.create('Ext.data.Store', {
            model: 'testextjs.model.CodeTva',
            autoLoad: true,
            proxy: {type: 'ajax', url: '../webservices/sm_user/famille/ws_data_codetva.jsp', reader: {type: 'json', root: 'results'}},
            listeners: {
                load: function () {
                    if (me.gridStore && me.getGrid()) {
                        me.getGrid().getView().refresh();
                    }
                }
            }
        });

        me.items = [
            me.buildHeaderPanel(),
            me.buildGrid()
        ];

        me.buttons = [
            {
                text: 'Télécharger le CSV des non reconnus',
                handler: function () {
                    if (me.getCsvLink()) {
                        window.open(me.getCsvLink(), '_blank');
                    } else {
                        Ext.Msg.alert('Information', 'Le fichier CSV n\'est pas disponible pour cette commande.');
                    }
                }
            },
            '->',
            {
                text: 'Terminer',
                handler: function () {
                    var pg = me.getParentGrid();
                    if (pg) {
                        pg.getStore().reload();
                    }
                    me.destroy();
                }
            }
        ];

        me.callParent();
        me.updateScore();
        /*
         * retours du 07/12 : similarites verifiees d'office a l'ouverture (mesure sur 22 596 produits : ~3,5 ms par
         * ligne, 45 lignes 0,18 s, 200 lignes 0,7 s). Le bouton « Vérifier les similarités » reste pour relancer.
         */
        me.on('afterrender', function () {
            me.verifier(true);
        }, me, {single: true});
    },

    buildHeaderPanel: function () {
        var me = this;
        var filtre = function (valeur, texte, infobulle) {
            return {
                xtype: 'button',
                text: texte,
                tooltip: infobulle,
                itemId: 'filtre-' + valeur,
                toggleGroup: 'filtreReconciliation' + me.getId(),
                allowDepress: false,
                pressed: valeur === 'tous',
                handler: function () {
                    me.appliquerFiltre(valeur);
                }
            };
        };
        return {
            xtype: 'container',
            region: 'north',
            itemId: 'entete',
            layout: {type: 'vbox', align: 'stretch'},
            items: [
                {
                    xtype: 'component',
                    itemId: 'score',
                    padding: '6 15 2 15',
                    html: me.buildScoreHtml()
                },
                {
                    xtype: 'toolbar',
                    itemId: 'barreReconciliation',
                    border: false,
                    padding: '2 10',
                    items: [
                        {
                            xtype: 'button',
                            itemId: 'btnVerifier',
                            text: 'Vérifier les similarités',
                            iconCls: 'searchicon',
                            tooltip: 'Cherche, pour chaque ligne, un produit existant de même code ou de nom semblable',
                            handler: function () {
                                me.verifier(true);
                            }
                        },
                        '-',
                        {xtype: 'tbtext', text: 'Afficher :'},
                        filtre('tous', 'Tous', 'Toutes les lignes'),
                        filtre('corrects', 'Produits corrects', 'Lignes sans information manquante'),
                        filtre('incomplets', 'Produits avec « ! »', 'Lignes dont une information manque ou est incorrecte'),
                        '->',
                        {
                            xtype: 'button',
                            itemId: 'btnCocher',
                            text: 'Cocher les conformes',
                            tooltip: 'Coche les lignes vertes, sans point d\'exclamation (après la vérification)',
                            disabled: true,
                            handler: function () {
                                me.cocherConformes();
                            }
                        },
                        {
                            xtype: 'button',
                            itemId: 'btnCreerMasse',
                            text: 'Créer les produits cochés (0)',
                            iconCls: 'addicon',
                            disabled: true,
                            handler: function (b) {
                                var n = me.lignesCochees().length;
                                if (!n) {
                                    return;
                                }
                                PrestigeConfirmation.bouton(b, 'Confirmer : créer ' + n + ' produit' + (n > 1 ? 's' : '') + ' ?', function () {
                                    me.creerEnMasse();
                                });
                            }
                        }
                    ]
                },
                {
                    xtype: 'component',
                    itemId: 'rapport',
                    padding: '2 15 6 15',
                    hidden: true,
                    html: ''
                }
            ]
        };
    },

    buildScoreHtml: function () {
        var me = this;
        var total = me.rows.length;
        var done = me.reconcilesCount;
        var incomplets = Ext.Array.filter(me.rows, function (r) {
            return r.statut === 'pending' && r.anomalies && r.anomalies.length > 0;
        }).length;
        var aVerifier = Ext.Array.filter(me.rows, function (r) {
            return r.statut === 'pending' && (r.sim === 'rouge' || !!r.aVerifier);
        }).length;
        /* demande du 16/12 : les lignes aux codes contradictoires sont a verifier des l'ouverture */
        var codesEnConflit = Ext.Array.some(me.rows, function (r) {
            return r.statut === 'pending' && !!r.aVerifier;
        });
        return '<div style="font-size:14px;">'
            + '<b>Produits non reconnus à traiter : ' + total + '</b>'
            + ' &nbsp;|&nbsp; '
            + '<span id="reconcile-score" style="color:' + (done === total ? 'green' : 'darkorange') + ';font-weight:bold;">'
            + done + '/' + total + ' réconciliés</span>'
            + (me.verifie || codesEnConflit ? ' &nbsp;|&nbsp; <span class="reconcile-a-verifier" style="color:#c62828;">' + aVerifier + ' à vérifier</span>' : '')
            + ' &nbsp;|&nbsp; <span class="reconcile-incomplets" style="color:#c62828;">' + incomplets + ' avec « ! »</span>'
            + '</div>';
    },

    updateScore: function () {
        var me = this;
        me.reconcilesCount = Ext.Array.filter(me.rows, function (r) {
            return r.statut !== 'pending';
        }).length;
        Ext.Array.each(me.rows, function (r) {
            if (r.coche && !me.cochable(r)) {
                r.coche = false;
            }
        });

        var score = me.down('#score');
        if (score) {
            score.update(me.buildScoreHtml());
        }

        me.getGrid().getStore().reload();
        me.majBoutons();
        me.persistRemaining();
    },

    majBoutons: function () {
        var me = this;
        var n = me.lignesCochees().length;
        var creer = me.down('#btnCreerMasse');
        if (creer && !creer.prestigeConfirmation) {
            creer.setText('Créer les produits cochés (' + n + ')');
            creer.setDisabled(n === 0 || !!me.creationEnCours);
        }
        var cocher = me.down('#btnCocher');
        if (cocher) {
            cocher.setDisabled(!me.verifie || !!me.creationEnCours);
        }
        var verif = me.down('#btnVerifier');
        if (verif) {
            verif.setDisabled(!!me.creationEnCours);
        }
    },

    /** Ligne creable en masse : en attente, verifiee, sans information manquante. */
    cochable: function (r) {
        /* demande du 16/12 : une ligne aux codes contradictoires ne se cree pas, on choisit l'un des produits */
        return r.statut === 'pending' && !!r.sim && (!r.anomalies || r.anomalies.length === 0) && !r.aVerifier;
    },

    lignesCochees: function () {
        var me = this;
        return Ext.Array.filter(me.rows, function (r) {
            return r.coche && me.cochable(r);
        });
    },

    cocherConformes: function () {
        var me = this;
        Ext.Array.each(me.rows, function (r) {
            r.coche = me.cochable(r) && r.sim === 'vert';
        });
        me.getGrid().getStore().reload();
        me.majBoutons();
    },

    appliquerFiltre: function (valeur) {
        var me = this;
        me.filtre = valeur;
        var store = me.gridStore;
        /* retours du 07/12, point 2 : « Tous » vidait les filtres en silence (clearFilter(true)), puis le second
           clearFilter ne trouvait plus rien a vider et ne rafraichissait pas la grille : les lignes du filtre
           precedent restaient affichees. Le retrait silencieux ne sert plus qu'avant un nouveau filtre. */
        if (valeur !== 'corrects' && valeur !== 'incomplets') {
            store.clearFilter();
            return;
        }
        store.clearFilter(true);
        if (valeur === 'corrects') {
            store.filterBy(function (rec) {
                var a = rec.get('anomalies');
                return !a || a.length === 0;
            });
        } else if (valeur === 'incomplets') {
            store.filterBy(function (rec) {
                var a = rec.get('anomalies');
                return !!a && a.length > 0;
            });
        }
    },

    /**
     * Verification par le serveur : code TVA et informations manquantes ; avec similarites, les produits semblables.
     * La TVA choisie dans la ligne est renvoyee : elle fait foi.
     */
    verifier: function (similarites, apres) {
        var me = this;
        if (!me.rows.length) {
            return;
        }
        var grille = me.getGrid();
        if (similarites && grille) {
            grille.setLoading('Vérification des similarités...');
        }
        Ext.Ajax.request({
            url: '../api/v1/commande/reconciliation/verifier',
            method: 'POST',
            timeout: 300000,
            jsonData: {
                similarites: !!similarites,
                lignes: Ext.Array.map(me.rows, function (r) {
                    return {cip: r.cip, cipProduit: r.cipProduit || '', eanProduit: r.eanProduit || '', libelle: r.libelle, prixAchat: r.prixAchat, prixUn: r.prixUn, codeTvaId: r.codeTvaId};
                })
            },
            success: function (response) {
                if (me.isDestroyed) {
                    return;
                }
                if (grille) {
                    grille.setLoading(false);
                }
                var res = Ext.JSON.decode(response.responseText, true);
                if (!res || !res.success || !res.data) {
                    me.afficherRapport('<span style="color:#c62828;">Vérification impossible'
                        + (res && res.msg ? ' : ' + Ext.String.htmlEncode(res.msg) : '') + '.</span>');
                    return;
                }
                Ext.Array.each(res.data, function (d) {
                    var r = me.rows[d.rang];
                    if (!r) {
                        return;
                    }
                    r.codeTvaId = d.codeTvaId || null;
                    r.anomalies = d.anomalies || [];
                    if (similarites) {
                        r.sim = d.statut;
                        r.semblables = d.semblables || [];
                    }
                });
                if (similarites) {
                    me.verifie = true;
                }
                me.updateScore();
                if (apres) {
                    apres();
                }
            },
            failure: function () {
                if (grille && !me.isDestroyed) {
                    grille.setLoading(false);
                    me.afficherRapport('<span style="color:#c62828;">Vérification impossible : le serveur n\'a pas répondu.</span>');
                }
            }
        });
    },

    /**
     * Retours du 07/12, point 3 : boites payees d'une ligne. Une ligne qui porte des unites gratuites (UG) a sa
     * quantite payee dans « Qte liv. », meme 0 : les UG ne sont jamais ajoutees comme payees. Sans UG : comme avant
     * (quantite livree, sinon commandee).
     */
    quantitePayee: function (r) {
        var get = function (k) {
            return r && r.get ? r.get(k) : (r ? r[k] : null);
        };
        if ((get('ug') || 0) > 0) {
            return get('cmdeL') || 0;
        }
        return get('cmdeL') || get('cmde') || 0;
    },

    afficherRapport: function (html) {
        var rapport = this.down('#rapport');
        if (rapport) {
            rapport.update(html);
            rapport.setVisible(!!html);
        }
    },

    // Met à jour le fichier persisté côté serveur : on retire les lignes
    // définitivement traitées (associées/créées) pour éviter tout doublon
    // si l'utilisateur rouvre la réconciliation ultérieurement.
    persistRemaining: function () {
        var me = this;
        var remaining = Ext.Array.filter(me.rows, function (r) {
            return r.statut !== 'associe' && r.statut !== 'cree';
        });
        Ext.Ajax.request({
            url: '../commande?action=reconciliation-save&orderId=' + me.getOrderId(),
            method: 'POST',
            jsonData: {
                grossisteId: me.getGrossisteId(),
                nbReconnus: me.getNbReconnus(),
                nbTotal: me.getNbTotal(),
                /* contre-verification Codex du 16/12 : lignes d'origine (le serveur garde les siennes s'il en a) */
                origine: Ext.Array.map(me.getNonReconnus() || [], function (r) {
                    var c = Ext.apply({}, r);
                    Ext.Array.each(['statut', 'familleId', 'familleName', 'associeParTrace', 'version', 'anomalies', 'sim',
                        'semblables', 'coche', 'rang'], function (k) {
                        delete c[k];
                    });
                    return c;
                }),
                nonReconnus: Ext.Array.map(remaining, function (r) {
                    /* l'etat de la verification ne se garde pas : elle se refait a la reouverture */
                    var c = Ext.apply({}, r);
                    delete c.anomalies;
                    delete c.sim;
                    delete c.semblables;
                    delete c.coche;
                    delete c.rang;
                    return c;
                })
            }
        });
    },

    badges: function (rec) {
        var sim = rec.get('sim');
        var anomalies = rec.get('anomalies') || [];
        var semblables = rec.get('semblables') || [];
        var html = '';
        if (sim === 'vert') {
            html += '<span class="reconcile-badge reconcile-badge-vert" data-qtip="Aucun produit semblable"'
                + ' style="display:inline-block;padding:1px 6px;border-radius:9px;background:#2e7d32;color:#fff;font-size:11px;">OK</span>';
        } else if (sim === 'rouge') {
            var liste = Ext.Array.map(semblables, function (s) {
                return Ext.String.htmlEncode((s.nom || '') + (s.cip ? ' (' + s.cip + ')' : '') + ' : ' + (s.par || ''));
            }).join('<br>');
            html += '<span class="reconcile-badge reconcile-badge-rouge" data-qtip="'
                + Ext.String.htmlEncode('<b>À vérifier</b><br>' + liste) + '"'
                + ' style="display:inline-block;padding:1px 6px;border-radius:9px;background:#c62828;color:#fff;font-size:11px;">À vérifier</span>';
        } else {
            html += '<span class="reconcile-badge reconcile-badge-attente" data-qtip="Similarités non vérifiées" style="color:#9e9e9e;">—</span>';
        }
        if (anomalies.length) {
            html += ' <span class="reconcile-badge reconcile-badge-incomplet" data-qtip="'
                + Ext.String.htmlEncode(Ext.Array.map(anomalies, Ext.String.htmlEncode).join('<br>')) + '"'
                + ' style="display:inline-block;width:16px;height:16px;line-height:16px;text-align:center;border-radius:8px;'
                + 'background:#c62828;color:#fff;font-weight:bold;font-size:12px;">!</span>';
        }
        return html;
    },

    buildGrid: function () {
        var me = this;
        var store = Ext.create('Ext.data.Store', {
            fields: ['rang', 'cip', 'libelle', 'ligne', 'cmde', 'cmdeL', 'prixAchat', 'prixUn', 'ug', 'statut', 'familleName',
                'codeTvaId', 'anomalies', 'sim', 'semblables', 'coche', 'aVerifier', 'traceId', 'associeParTrace', 'version', 'cipProduit', 'eanProduit'],
            data: me.rows
        });

        me.gridStore = store;
        var prix = function (v) {
            var n = Number(v);
            return isFinite(n) ? String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') : '';
        };

        return {
            xtype: 'grid',
            region: 'center',
            itemId: 'reconcileGrid',
            store: store,
            stripeRows: true,
            forceFit: false,
            /* plan du 03/12 : aucun defilement horizontal */
            scroll: 'vertical',
            plugins: [
                Ext.create('Ext.grid.plugin.CellEditing', {
                    clicksToEdit: 1,
                    listeners: {
                        beforeedit: function (editor, e) {
                            return e.field === 'codeTvaId' && e.record.get('statut') === 'pending' && !me.creationEnCours;
                        },
                        edit: function (editor, e) {
                            if (e.field !== 'codeTvaId' || e.value === e.originalValue) {
                                return;
                            }
                            me.rows[e.record.get('rang')].codeTvaId = e.value || null;
                            me.verifier(false);
                        }
                    }
                })
            ],
            listeners: {
                cellclick: function (grid, td, cellIndex, record, tr, rowIndex, e) {
                    var rang = record.get('rang');
                    if (e.getTarget('.reconcile-coche')) {
                        var r = me.rows[rang];
                        if (me.cochable(r) && !me.creationEnCours) {
                            r.coche = !r.coche;
                            record.set('coche', r.coche);
                            record.commit();
                            me.majBoutons();
                        }
                        return;
                    }
                    var target = e.getTarget('.reconcile-action');
                    if (!target) {
                        return;
                    }
                    var action = target.getAttribute('data-action');
                    if (action === 'defaire') {
                        if (record.get('statut') === 'associe' && record.get('associeParTrace')) {
                            me.defaire(record, rang);
                        }
                        return;
                    }
                    if (action === 'choisir') {
                        if (record.get('statut') === 'pending' && record.get('aVerifier')) {
                            me.choisirProduit(record, rang, target.getAttribute('data-famille'));
                        }
                        return;
                    }
                    if (action === 'ignorer') {
                        if (record.get('statut') === 'ignore') {
                            // remettre en attente si ignoré par erreur
                            record.set('statut', 'pending');
                            me.rows[rang].statut = 'pending';
                            me.updateScore();
                        } else if (record.get('statut') === 'pending') {
                            record.set('statut', 'ignore');
                            me.rows[rang].statut = 'ignore';
                            me.updateScore();
                        }
                        return;
                    }
                    if (record.get('statut') !== 'pending') {
                        return;
                    }
                    if (action === 'associer') {
                        me.openAssocierDialog(record, rang);
                    } else if (action === 'creer') {
                        me.openCreerDialog(record, rang);
                    }
                }
            },
            columns: [
                {
                    text: '',
                    dataIndex: 'coche',
                    width: 30,
                    sortable: false,
                    menuDisabled: true,
                    renderer: function (v, meta, rec) {
                        var r = me.rows[rec.get('rang')];
                        if (!r || !me.cochable(r)) {
                            return '';
                        }
                        return '<input type="checkbox" class="reconcile-coche" ' + (v ? 'checked ' : '') + 'style="margin:0;cursor:pointer;">';
                    }
                },
                {
                    text: 'Contrôle',
                    dataIndex: 'sim',
                    width: 100,
                    sortable: false,
                    menuDisabled: true,
                    renderer: function (v, meta, rec) {
                        return me.badges(rec);
                    }
                },
                {
                    text: 'Statut',
                    dataIndex: 'statut',
                    width: 92,
                    renderer: function (v, meta, rec) {
                        if (v === 'associe') return '<span style="color:green;font-weight:bold;">&#10004; Associé</span>';
                        if (v === 'pending' && rec.get('aVerifier')) {
                            meta.tdAttr = 'data-qtip="' + Ext.String.htmlEncode(rec.get('aVerifier').message || '') + '"';
                            return '<span class="reconcile-codes-conflit" style="color:#c62828;font-weight:bold;">&#9888; À vérifier</span>';
                        }
                        if (v === 'cree') return '<span style="color:green;font-weight:bold;">&#10010; Créé</span>';
                        if (v === 'ignore') return '<span style="color:gray;">&#10006; Ignoré</span>';
                        return '<span style="color:darkorange;">&#9203; En attente</span>';
                    }
                },
                {
                    text: 'N°',
                    dataIndex: 'ligne',
                    width: 40,
                    align: 'center',
                    renderer: function (v) {
                        return v ? v : '';
                    }
                },
                {text: 'Code BL', dataIndex: 'cip', width: 100},
                {
                    text: 'Libellé BL',
                    dataIndex: 'libelle',
                    flex: 2,
                    minWidth: 120,
                    renderer: function (v, metaData, rec) {
                        if (v) {
                            metaData.tdAttr = 'data-qtip="' + Ext.String.htmlEncode(v) + '"';
                        }
                        var conflit = rec.get('statut') === 'pending' && rec.get('aVerifier');
                        return Ext.String.htmlEncode(v || '') + (conflit
                            ? '<div style="color:#c62828;font-size:11px;white-space:normal;">Codes du BL contradictoires : choisir le produit</div>'
                            : '');
                    }
                },
                {text: 'Qté cmd.', dataIndex: 'cmde', width: 55, align: 'center'},
                {text: 'Qté liv.', dataIndex: 'cmdeL', width: 55, align: 'center'},
                {text: 'Prix achat', dataIndex: 'prixAchat', width: 72, align: 'right', renderer: prix},
                {text: 'Prix vente', dataIndex: 'prixUn', width: 72, align: 'right', renderer: prix},
                {text: 'UG', dataIndex: 'ug', width: 38, align: 'center'},
                {
                    text: 'TVA',
                    dataIndex: 'codeTvaId',
                    width: 70,
                    tdCls: 'reconcile-tva',
                    editor: {
                        xtype: 'combobox',
                        store: me.storeTva,
                        valueField: 'lg_CODE_TVA_ID',
                        displayField: 'str_NAME',
                        queryMode: 'local',
                        editable: false,
                        forceSelection: true,
                        listeners: {
                            /* un clic dans la liste suffit : l'edition se termine, la ligne est recontrolee */
                            select: function (combo) {
                                var ed = combo.up('editor');
                                if (ed) {
                                    Ext.defer(function () {
                                        if (ed.editing) {
                                            ed.completeEdit();
                                        }
                                    }, 1);
                                }
                            }
                        }
                    },
                    renderer: function (v, meta, rec) {
                        var t = v ? me.storeTva.findRecord('lg_CODE_TVA_ID', v, 0, false, false, true) : null;
                        if (rec.get('statut') === 'pending') {
                            meta.tdAttr = 'data-qtip="Cliquer pour choisir la TVA"';
                        }
                        if (t) {
                            return Ext.String.htmlEncode(t.get('str_NAME'));
                        }
                        return v ? Ext.String.htmlEncode(v) : '<span style="color:#c62828;font-weight:bold;">?</span>';
                    }
                },
                {
                    text: 'Produit associé',
                    dataIndex: 'familleName',
                    flex: 1,
                    minWidth: 90,
                    renderer: function (v) {
                        return v ? '<span style="color:green;">' + Ext.String.htmlEncode(v) + '</span>' : '-';
                    }
                },
                {
                    text: 'Actions',
                    width: 196,
                    sortable: false,
                    menuDisabled: true,
                    dataIndex: 'statut',
                    renderer: function (v, meta, rec) {
                        if (v === 'associe' && rec.get('associeParTrace')) {
                            /* demande du 16/12 (suivi, point 2) : une association se defait tant que le BL n'est pas
                               cree ; confirmation dans le bouton (second clic), sans fenetre */
                            var armeD = me.defaireArme === rec.get('rang');
                            return '<span style="color:gray;">Associé</span>'
                                + '<a href="#" class="reconcile-action" data-action="defaire" title="Retirer cette ligne'
                                + ' de la commande et rendre au produit ses codes d\'avant" style="display:inline-block;margin:1px 2px;'
                                + 'padding:2px 6px;border:1px solid ' + (armeD ? '#c62828' : '#e65100') + ';border-radius:3px;'
                                + 'color:' + (armeD ? '#fff' : '#e65100') + ';background:' + (armeD ? '#c62828' : 'transparent') + ';'
                                + 'text-decoration:none;font-size:11px;cursor:pointer;">'
                                + (armeD ? 'Confirmer : défaire ?' : 'Défaire') + '</a>';
                        }
                        if (v === 'associe' || v === 'cree') {
                            return '<span style="color:gray;">Traité</span>';
                        }
                        var btn = function (action, label, color) {
                            return '<a href="#" class="reconcile-action" data-action="' + action + '" '
                                + 'style="display:inline-block;margin:1px 2px;padding:2px 6px;border:1px solid ' + color + ';'
                                + 'border-radius:3px;color:' + color + ';text-decoration:none;font-size:11px;cursor:pointer;">'
                                + label + '</a>';
                        };
                        if (v === 'ignore') {
                            return btn('ignorer', 'Remettre en attente', '#e65100');
                        }
                        var conflit = rec.get('aVerifier');
                        if (conflit) {
                            /* demande du 16/12 : un bouton par produit possible ; la confirmation se fait dans le
                               bouton (second clic), sans fenetre */
                            var arme = me.choixArme && me.choixArme.rang === rec.get('rang') ? me.choixArme.famille : null;
                            var html = '';
                            Ext.Array.each(conflit.candidats || [], function (c) {
                                var nom = c.nom || c.cip || '';
                                var court = nom.length > 22 ? nom.substring(0, 21) + '…' : nom;
                                var confirmer = arme === c.id;
                                html += '<a href="#" class="reconcile-action" data-action="choisir" data-famille="'
                                    + Ext.String.htmlEncode(c.id) + '" title="' + Ext.String.htmlEncode(nom + (c.cip ? ' (CIP ' + c.cip + ')' : '')) + '" '
                                    + 'style="display:block;margin:1px 2px;padding:2px 6px;border:1px solid ' + (confirmer ? '#c62828' : '#1565c0') + ';'
                                    + 'border-radius:3px;color:' + (confirmer ? '#fff' : '#1565c0') + ';background:' + (confirmer ? '#c62828' : 'transparent') + ';'
                                    + 'text-decoration:none;font-size:11px;cursor:pointer;white-space:nowrap;overflow:hidden;">'
                                    + (confirmer ? 'Confirmer : ' : 'Prendre ') + Ext.String.htmlEncode(court) + (confirmer ? ' ?' : '') + '</a>';
                            });
                            return html + btn('ignorer', 'Ignorer', '#757575');
                        }
                        return btn('associer', 'Associer', '#1565c0')
                            + btn('creer', 'Créer', '#2e7d32')
                            + btn('ignorer', 'Ignorer', '#757575');
                    }
                }
            ]
        };
    },

    /**
     * Plan du 03/12, point 3b : creation en masse des lignes cochees, une a une, par le meme service que « Créer »
     * (webservices famille, mode create) et avec les memes valeurs par defaut que sa fenetre ; chaque produit cree est
     * ajoute a la commande comme apres « Créer ». Rapport des succes et des echecs dans l'ecran, sans fenetre.
     */
    creerEnMasse: function () {
        var me = this;
        var lignes = me.lignesCochees().slice();
        if (!lignes.length || me.creationEnCours) {
            return;
        }
        me.creationEnCours = true;
        me.majBoutons();
        me.afficherRapport('');
        var grille = me.getGrid();
        grille.setLoading('Préparation de la création...');
        me.valeursParDefaut(function (defauts, erreur) {
            if (erreur) {
                grille.setLoading(false);
                me.creationEnCours = false;
                me.majBoutons();
                me.afficherRapport('<span style="color:#c62828;font-weight:bold;">' + Ext.String.htmlEncode(erreur) + '</span>');
                return;
            }
            var succes = 0, echecs = [], i = 0;
            var fin = function () {
                grille.setLoading(false);
                me.creationEnCours = false;
                var html = '<span class="reconcile-rapport" style="font-weight:bold;">Création en masse : '
                    + '<span class="reconcile-rapport-succes" style="color:#2e7d32;">' + succes + ' réussie' + (succes > 1 ? 's' : '') + '</span>, '
                    + '<span class="reconcile-rapport-echecs" style="color:' + (echecs.length ? '#c62828' : '#2e7d32') + ';">'
                    + echecs.length + ' échec' + (echecs.length > 1 ? 's' : '') + '</span>.</span>';
                if (echecs.length) {
                    html += '<div class="reconcile-rapport-detail" style="color:#c62828;max-height:48px;overflow-y:auto;">'
                        + Ext.Array.map(echecs, function (e) {
                            return Ext.String.htmlEncode((e.r.libelle || '') + ' (' + (e.r.cip || '') + ') : ' + e.motif);
                        }).join('<br>') + '</div>';
                }
                me.afficherRapport(html);
                me.updateScore();
            };
            var suivant = function () {
                if (me.isDestroyed) {
                    return;
                }
                if (i >= lignes.length) {
                    fin();
                    return;
                }
                var r = lignes[i++];
                grille.setLoading('Création des produits : ' + i + ' / ' + lignes.length + '...');
                me.creerLigne(r, defauts, function (ok, motif) {
                    if (ok) {
                        succes++;
                    } else {
                        echecs.push({r: r, motif: motif});
                    }
                    suivant();
                });
            };
            suivant();
        });
    },

    /** Memes valeurs par defaut que la fenetre « Créer » : emplacement « Default » (ou 1), famille « SPECIALITES PUBLIQUES ». */
    valeursParDefaut: function (callback) {
        var storeEmplacement = Ext.create('Ext.data.Store', {
            fields: ['id', 'libelle'],
            proxy: {type: 'ajax', url: '../api/v1/common/emplacement', reader: {type: 'json', root: 'data'}}
        });
        var storeFamille = Ext.create('Ext.data.Store', {
            fields: ['lg_FAMILLEARTICLE_ID', 'libelle'],
            proxy: {type: 'ajax', url: '../api/v1/common/famillearticle', reader: {type: 'json', root: 'data'}}
        });
        storeEmplacement.load({
            callback: function () {
                var emp = storeEmplacement.findRecord('libelle', 'Default', 0, false, false, true)
                    || storeEmplacement.findRecord('id', '1');
                storeFamille.load({
                    callback: function () {
                        var fam = storeFamille.findRecord('libelle', 'SPECIALITES PUBLIQUES', 0, false, false, true);
                        if (!emp) {
                            callback(null, 'Création impossible : emplacement par défaut introuvable.');
                        } else if (!fam) {
                            callback(null, 'Création impossible : famille « SPECIALITES PUBLIQUES » introuvable.');
                        } else {
                            callback({emplacement: emp.get('id'), famille: fam.get('lg_FAMILLEARTICLE_ID')});
                        }
                    }
                });
            }
        });
    },

    /** Une ligne : creation du produit puis ajout a la commande ; callback(ok, motif). */
    creerLigne: function (r, defauts, callback) {
        var me = this;
        var paf = parseInt(r.prixAchat, 10) || 0;
        var params = {
            /* plan du 27/12, point 5 : CIP et EAN 13 lus dans les colonnes du BL */
            int_CIP: r.cipProduit || r.cip,
            str_DESCRIPTION: r.libelle,
            lg_ZONE_GEO_ID: defauts.emplacement,
            lg_FAMILLEARTICLE_ID: defauts.famille,
            lg_CODE_TVA_ID: r.codeTvaId,
            int_PAF: paf,
            int_PRICE: parseInt(r.prixUn, 10) || 0,
            lg_GROSSISTE_ID: me.getGrossisteId() || '',
            int_EAN13: r.eanProduit || '',
            int_T: '',
            int_PAT: paf
        };
        var marquer = function (familleId, familleName) {
            r.statut = 'cree';
            r.familleId = familleId;
            r.familleName = familleName || r.libelle;
            r.coche = false;
        };
        var ajouter = function (familleId, familleName) {
            Ext.Ajax.request({
                url: '../api/v1/commande/reconcilier-ligne',
                method: 'POST',
                jsonData: {
                    orderId: me.getOrderId(),
                    familleId: familleId,
                    qty: me.quantitePayee(r),
                    prixAchat: r.prixAchat || 0,
                    ug: r.ug || 0,
                    traceId: r.traceId || null
                },
                success: function (response) {
                    var res = Ext.JSON.decode(response.responseText, true);
                    marquer(familleId, familleName);
                    if (res && res.success) {
                        callback(true);
                    } else {
                        callback(false, 'produit créé, mais la ligne n\'a pas pu être ajoutée à la commande');
                    }
                },
                failure: function () {
                    marquer(familleId, familleName);
                    callback(false, 'produit créé, mais la ligne n\'a pas pu être ajoutée à la commande (réseau)');
                }
            });
        };
        Ext.Ajax.request({
            url: '../webservices/sm_user/famille/ws_transaction.jsp?mode=create',
            params: params,
            success: function (response) {
                var res = Ext.JSON.decode(response.responseText, true);
                if (res && res.success === '1') {
                    if (res.ref) {
                        ajouter(res.ref, r.libelle);
                    } else {
                        me.rechercherProduitParCip(params.int_CIP, function (familleId, familleName) {
                            if (familleId) {
                                ajouter(familleId, familleName);
                            } else {
                                callback(false, 'produit créé mais introuvable');
                            }
                        });
                    }
                } else {
                    callback(false, res && res.errors ? String(res.errors) : 'création refusée');
                }
            },
            failure: function () {
                callback(false, 'le serveur n\'a pas répondu');
            }
        });
    },


    getGrid: function () {
        return this.down('#reconcileGrid');
    },

    openAssocierDialog: function (record, rowIndex) {
        var me = this;

        /* besoins du 11/10 (point 7) : recherche dediee, avec option « rechercher dans les desactives » */
        var searchStore = Ext.create('Ext.data.Store', {
            fields: ['lgFAMILLEID', 'strNAME', 'intCIP', 'intPRICE', 'intNUMBERAVAILABLE', {name: 'desactive', type: 'boolean'}],
            autoLoad: false,
            proxy: {
                type: 'ajax',
                url: '../api/v1/commande/produits-reconciliation',
                reader: { type: 'json', root: 'data' }
            }
        });
        var rechercher = function () {
            var val = dialog.down('#searchField').getValue();
            if (val && val.length >= 3) {
                searchStore.load({ params: { query: val, desactives: dialog.down('#chercherDesactives').getValue() } });
            } else {
                searchStore.removeAll();
            }
        };
        var nomProduit = function (v, meta, r) {
            var nom = Ext.String.htmlEncode(v || '');
            return r.get('desactive') ? '<span style="color:#c62828;font-weight:bold;">' + nom + ' (désactivé)</span>' : nom;
        };

        /* plan du 09/11, point 2 : prix d'achat et prix de vente de la ligne du BL, apres le nom du produit */
        var prix = function (v) {
            var n = Number(v);
            return isFinite(n) ? String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') : '-';
        };
        var dialog = Ext.create('Ext.window.Window', {
            title: 'Associer — Code BL : ' + Ext.String.htmlEncode(record.get('cip') || '') + '  |  '
                    + Ext.String.htmlEncode(record.get('libelle') || '') + '  |  Prix d\'achat : ' + prix(record.get('prixAchat'))
                    + '  |  Prix de vente : ' + prix(record.get('prixUn')),
            width: 760,
            height: 350,
            modal: true,
            layout: 'border',
            items: [
                {
                    xtype: 'panel',
                    region: 'north',
                    height: 50,
                    bodyPadding: '10 15',
                    layout: 'hbox',
                    items: [
                        {
                            xtype: 'textfield',
                            itemId: 'searchField',
                            fieldLabel: 'Rechercher',
                            labelWidth: 80,
                            width: 380,
                            emptyText: 'Nom ou code, contient (min. 3 caractères)...',
                            enableKeyEvents: true,
                            listeners: {
                                keyup: function () {
                                    rechercher();
                                }
                            }
                        },
                        {
                            xtype: 'checkboxfield',
                            itemId: 'chercherDesactives',
                            boxLabel: 'Rechercher dans les désactivés',
                            margin: '0 0 0 15',
                            checked: false,
                            listeners: {
                                /* effet immediat : la recherche est relancee */
                                change: function () {
                                    rechercher();
                                }
                            }
                        }
                    ]
                },
                {
                    xtype: 'grid',
                    region: 'center',
                    itemId: 'resultGrid',
                    store: searchStore,
                    columns: [
                        { text: 'CIP', dataIndex: 'intCIP', width: 100 },
                        { text: 'Nom', dataIndex: 'strNAME', flex: 1, renderer: nomProduit },
                        { text: 'Stock', dataIndex: 'intNUMBERAVAILABLE', width: 70, align: 'center' },
                        { text: 'Prix', dataIndex: 'intPRICE', width: 80, align: 'right' }
                    ],
                    listeners: {
                        itemdblclick: function (grid, selectedRecord) {
                            /* le produit double-cliqué est celui que le bouton « Associer » confirmera */
                            dialog.down('#resultGrid').getSelectionModel().select(selectedRecord);
                            me.associerSiActif(record, rowIndex, selectedRecord, dialog);
                        }
                    }
                }
            ],
            buttons: [
                {
                    text: 'Associer le produit sélectionné',
                    itemId: 'btnAssocier',
                    handler: function () {
                        var resultGrid = dialog.down('#resultGrid');
                        var sel = resultGrid.getSelectionModel().getSelection();
                        if (!sel.length) {
                            Ext.Msg.alert('Sélection requise', 'Veuillez sélectionner un produit dans la liste.');
                            return;
                        }
                        me.associerSiActif(record, rowIndex, sel[0], dialog);
                    }
                },
                {
                    text: 'Annuler',
                    handler: function () { dialog.destroy(); }
                }
            ],
            listeners: {
                show: function () {
                    Ext.defer(function () {
                        var sf = dialog.down('#searchField');
                        if (sf) {
                            sf.focus(true, 100);
                        }
                    }, 150);
                }
            }
        });

        dialog.show();
    },

    /** Produit desactive : proposer de l'activer avant de l'associer (sans quitter la commande). */
    associerSiActif: function (blRecord, rowIndex, produitRecord, dialog) {
        var me = this;
        if (!produitRecord.get('desactive')) {
            me.confirmerAssociation(blRecord, rowIndex, produitRecord, dialog);
            return;
        }
        /* plan du 09/11, point 2 : plus de fenetre ; la confirmation se fait dans le bouton « Associer » (rouge),
           le second clic active le produit puis poursuit l'association. Le produit retenu est celui selectionne au
           moment du second clic (a defaut, celui du premier clic). */
        PrestigeConfirmation.bouton(dialog.down('#btnAssocier'), 'Confirmer : activer et associer ?', function () {
                var sel = dialog.down('#resultGrid').getSelectionModel().getSelection();
                if (sel.length) {
                    produitRecord = sel[0];
                }
                if (!produitRecord.get('desactive')) {
                    me.confirmerAssociation(blRecord, rowIndex, produitRecord, dialog);
                    return;
                }
                Ext.Ajax.request({
                    url: '../api/v1/produit/enable-desactives/' + encodeURIComponent(produitRecord.get('lgFAMILLEID')),
                    method: 'POST',
                    success: function (response) {
                        var r = Ext.decode(response.responseText, true) || {};
                        if (!r.success) {
                            Ext.MessageBox.alert('Activation impossible', r.msg || 'Le produit n\'a pas pu être activé.');
                            return;
                        }
                        produitRecord.set('desactive', false);
                        produitRecord.commit();
                        me.confirmerAssociation(blRecord, rowIndex, produitRecord, dialog);
                    },
                    failure: function () {
                        Ext.MessageBox.alert('Activation impossible', 'Le serveur n\'a pas répondu.');
                    }
                });
            });
    },

    confirmerAssociation: function (blRecord, rowIndex, produitRecord, dialog) {
        var me = this;
        var codeImporte = blRecord.get('cip') || '';
        var len = codeImporte.replace(/\s/g, '').length;
        var nomProduit = produitRecord.get('strNAME');

        var cipActuel = String(produitRecord.get('intCIP') || '').trim();
        // Détermine le type du code pour orienter la question
        if (len >= 6 && len <= 7) {
            /* retours du 07/12, point 1 : un code de CIP d'un autre grossiste (produit connu chez Ubipharm, BL DPCI)
               remplacait le CIP du produit. Il s'AJOUTE desormais comme code du produit chez le grossiste du BL : le
               produit garde son CIP et ses codes chez les autres grossistes ; les BL des deux grossistes le
               reconnaissent. Seul un produit sans CIP (ou deja a ce code) recoit le code comme CIP, comme avant.
               Confirmation dans le bouton « Associer », sans fenetre. */
            var ajout = !!cipActuel && cipActuel !== codeImporte.trim();
            PrestigeConfirmation.bouton(dialog.down('#btnAssocier'),
                ajout ? 'Confirmer : ajouter le code ' + codeImporte + ' ?' : 'Confirmer : associer ?', function () {
                    me.appliquerAssociation(blRecord, rowIndex, produitRecord, dialog, ajout ? 'PRODUIT' : 'CIP');
                });
        } else {
            // Code EAN (13 car.) ou longueur inconnue — proposer le choix via
            // une fenêtre dédiée (Ext.Msg avec libellés longs masque les boutons).
            var msgType = len === 13 ? 'EAN13 (' + len + ' car.)' : 'longueur inhabituelle (' + len + ' car.)';
            /* plan du 12/11 : premier choix, « Utiliser le code du produit retrouvé » : le produit garde son CIP et
               son EAN13, le code du BL devient son code article chez ce grossiste (le prochain BL le reconnait).
               Les choix sont empiles, pleine largeur : les libelles longs restent lisibles sur un petit ecran. */
            var cipProduit = cipActuel;
            var choisir = function (champ) {
                choix.destroy();
                me.appliquerAssociation(blRecord, rowIndex, produitRecord, dialog, champ);
            };
            var choix = Ext.create('Ext.window.Window', {
                title: 'Type de code détecté',
                modal: true,
                width: 560,
                bodyPadding: 15,
                layout: {type: 'vbox', align: 'stretch'},
                defaults: {margin: '0 0 8 0'},
                items: [
                    {
                        xtype: 'component',
                        margin: '0 0 12 0',
                        html: '<div style="font-size:13px;line-height:1.5;">'
                            + 'Le code importé <b>' + Ext.String.htmlEncode(codeImporte) + '</b> est de type <b>' + msgType + '</b>.<br><br>'
                            + 'Que souhaitez-vous faire pour le produit <b>' + Ext.String.htmlEncode(nomProduit) + '</b> ?'
                            + '</div>'
                    },
                    {
                        xtype: 'button',
                        itemId: 'codeProduit',
                        scale: 'medium',
                        /* retours du 07/12, point 1 : libelle explicite, le code du BL s'ajoute */
                        text: 'Ajouter le code ' + Ext.String.htmlEncode(codeImporte) + ' pour ce grossiste'
                            + (cipProduit ? ' (CIP ' + Ext.String.htmlEncode(cipProduit) + ' conservé)' : ''),
                        tooltip: 'Le produit garde son code et ses codes chez les autres grossistes ; le code du BL est ajouté pour ce grossiste.',
                        handler: function () { choisir('PRODUIT'); }
                    },
                    {
                        xtype: 'button',
                        scale: 'medium',
                        text: 'Stocker comme EAN13 (CIP inchangé)',
                        handler: function () { choisir('EAN'); }
                    },
                    {
                        xtype: 'button',
                        scale: 'medium',
                        text: 'Remplacer le code CIP' + (cipProduit ? ' (' + Ext.String.htmlEncode(cipProduit) + ' remplacé)' : ''),
                        handler: function () { choisir('CIP'); }
                    }
                ],
                buttons: [
                    {
                        text: 'Annuler',
                        handler: function () { choix.destroy(); }
                    }
                ]
            });
            choix.show();
        }
    },

    appliquerAssociation: function (blRecord, rowIndex, produitRecord, dialog, field) {
        var me = this;
        /* demande du 16/12 (suivi, point 2) : ligne designee par sa trace d'import : code de la fiche et ligne de
           commande ecrits ensemble par le serveur, une seule fois, et l'association peut etre defaite */
        if (blRecord.get('traceId')) {
            me.associerParTrace(blRecord, rowIndex, produitRecord, dialog, field);
            return;
        }
        var familleId = produitRecord.get('lgFAMILLEID');
        var codeImporte = blRecord.get('cip');
        var qty = me.quantitePayee(blRecord);
        var prixAchat = blRecord.get('prixAchat') || 0;
        var ug = blRecord.get('ug') || 0;

        dialog.setLoading('Mise à jour en cours...');

        Ext.Ajax.request({
            url: '../api/v1/produit/update-cip/' + familleId,
            method: 'PUT',
            jsonData: {
                newCip: codeImporte,
                grossisteId: me.getGrossisteId(),
                field: field
            },
            success: function (response) {
                var res = Ext.JSON.decode(response.responseText, true);
                if (res && res.success) {
                    me.ajouterLigneCommande(familleId, qty, prixAchat, ug, function () {
                        blRecord.set('statut', 'associe');
                        blRecord.set('familleName', produitRecord.get('strNAME'));
                        me.rows[rowIndex].statut = 'associe';
                        me.rows[rowIndex].familleId = familleId;
                        me.rows[rowIndex].familleName = produitRecord.get('strNAME');
                        dialog.destroy();
                        me.updateScore();
                    });
                } else {
                    dialog.setLoading(false);
                    Ext.Msg.alert('Erreur', res && res.message ? res.message : 'Impossible de mettre à jour le code.');
                }
            },
            failure: function () {
                dialog.setLoading(false);
                Ext.Msg.alert('Erreur', 'Erreur réseau lors de la mise à jour du code.');
            }
        });
    },

    /**
     * Demande du 16/12 : ligne dont les codes se contredisaient. Premier clic sur « Prendre … » : le bouton demande
     * confirmation ; second clic : le produit devient la correspondance validee du code chez ce grossiste (BL suivants)
     * et la ligne s'ajoute a la commande.
     */
    choisirProduit: function (record, rang, familleId) {
        var me = this;
        if (!me.choixArme || me.choixArme.rang !== rang || me.choixArme.famille !== familleId) {
            me.choixArme = {rang: rang, famille: familleId};
            me.getGrid().getView().refresh();
            return;
        }
        me.choixArme = null;
        var candidat = Ext.Array.findBy(record.get('aVerifier').candidats || [], function (c) {
            return c.id === familleId;
        }) || {};
        me.getGrid().setLoading('Enregistrement du choix...');
        Ext.Ajax.request({
            url: '../api/v1/commande/reconcilier-ligne-a-verifier',
            method: 'POST',
            /* la ligne est designee par sa trace d'import : quantite, prix et UG sont relus par le serveur */
            jsonData: {
                orderId: me.getOrderId(),
                traceId: record.get('aVerifier').traceId,
                familleId: familleId
            },
            success: function (response) {
                me.getGrid().setLoading(false);
                var res = Ext.JSON.decode(response.responseText, true) || {};
                if (res.success) {
                    record.set('statut', 'associe');
                    record.set('familleName', candidat.nom || '');
                    me.rows[rang].statut = 'associe';
                    me.rows[rang].familleId = familleId;
                    me.rows[rang].familleName = candidat.nom || '';
                    me.updateScore();
                } else {
                    me.getGrid().getView().refresh();
                    me.afficherRapport('<span style="color:#c62828;font-weight:bold;">'
                        + Ext.String.htmlEncode(res.msg || res.message || 'Le choix n\'a pas pu être enregistré.') + '</span>');
                }
            },
            failure: function () {
                me.getGrid().setLoading(false);
                me.getGrid().getView().refresh();
                me.afficherRapport('<span style="color:#c62828;font-weight:bold;">Le serveur n\'a pas répondu.</span>');
            }
        });
    },

    associerParTrace: function (blRecord, rowIndex, produitRecord, dialog, field) {
        var me = this;
        var familleId = produitRecord.get('lgFAMILLEID');
        dialog.setLoading('Mise à jour en cours...');
        Ext.Ajax.request({
            url: '../api/v1/commande/reconciliation/associer',
            method: 'POST',
            jsonData: {
                orderId: me.getOrderId(),
                traceId: blRecord.get('traceId'),
                familleId: familleId,
                field: field,
                qty: me.quantitePayee(blRecord),
                prixAchat: blRecord.get('prixAchat') || 0,
                ug: blRecord.get('ug') || 0
            },
            success: function (response) {
                var res = Ext.JSON.decode(response.responseText, true) || {};
                if (res.success) {
                    blRecord.set('statut', 'associe');
                    blRecord.set('familleName', produitRecord.get('strNAME'));
                    blRecord.set('associeParTrace', true);
                    blRecord.set('version', res.version);
                    Ext.apply(me.rows[rowIndex], {statut: 'associe', familleId: familleId,
                        familleName: produitRecord.get('strNAME'), associeParTrace: true, version: res.version});
                    dialog.destroy();
                    me.updateScore();
                } else {
                    dialog.setLoading(false);
                    Ext.Msg.alert('Association refusée', Ext.String.htmlEncode(res.msg || 'L\'association n\'a pas pu être enregistrée.'));
                }
            },
            failure: function () {
                dialog.setLoading(false);
                Ext.Msg.alert('Erreur', 'Erreur réseau lors de l\'association.');
            }
        });
    },

    /** Demande du 16/12 (suivi, point 2) : premier clic arme le bouton, second clic defait l'association. */
    defaire: function (record, rang) {
        var me = this;
        if (me.defaireArme !== rang) {
            me.defaireArme = rang;
            me.getGrid().getView().refresh();
            return;
        }
        me.defaireArme = null;
        me.getGrid().setLoading('Retrait de l\'association...');
        Ext.Ajax.request({
            url: '../api/v1/commande/reconciliation/defaire',
            method: 'POST',
            jsonData: {orderId: me.getOrderId(), traceId: record.get('traceId'), version: record.get('version')},
            success: function (response) {
                me.getGrid().setLoading(false);
                var res = Ext.JSON.decode(response.responseText, true) || {};
                if (res.success) {
                    Ext.apply(me.rows[rang], {statut: 'pending', familleId: null, familleName: null,
                        associeParTrace: false, version: null});
                    me.updateScore();
                    me.afficherRapport('Association défaite : la ligne est de nouveau à associer.');
                } else {
                    me.getGrid().getView().refresh();
                    me.afficherRapport('<span style="color:#c62828;font-weight:bold;">'
                        + Ext.String.htmlEncode(res.msg || 'L\'association n\'a pas pu être défaite.') + '</span>');
                }
            },
            failure: function () {
                me.getGrid().setLoading(false);
                me.getGrid().getView().refresh();
                me.afficherRapport('<span style="color:#c62828;font-weight:bold;">Le serveur n\'a pas répondu.</span>');
            }
        });
    },

    ajouterLigneCommande: function (familleId, qty, prixAchat, ug, callback, traceId) {
        var me = this;
        Ext.Ajax.request({
            url: '../api/v1/commande/reconcilier-ligne',
            method: 'POST',
            jsonData: {
                orderId: me.getOrderId(),
                familleId: familleId,
                qty: qty,
                prixAchat: prixAchat,
                ug: ug,
                /* demande du 16/12 (suivi, point 2) : la trace marque la ligne traitee (refus sur un autre poste) */
                traceId: traceId || null
            },
            success: function (response) {
                var res = Ext.JSON.decode(response.responseText, true);
                if (res && res.success) {
                    if (callback) callback();
                } else {
                    Ext.Msg.alert('Avertissement', 'La ligne a été associée mais n\'a pas pu être ajoutée à la commande.');
                    if (callback) callback();
                }
            },
            failure: function () {
                Ext.Msg.alert('Erreur', 'Erreur réseau lors de l\'ajout de la ligne à la commande.');
            }
        });
    },

    openCreerDialog: function (record, rowIndex) {
        var me = this;

        var storeEmplacement = Ext.create('Ext.data.Store', {
            fields: ['id', 'libelle'],
            autoLoad: false,
            proxy: { type: 'ajax', url: '../api/v1/common/emplacement', reader: { type: 'json', root: 'data' } }
        });
        var storeFamille = Ext.create('Ext.data.Store', {
            fields: ['lg_FAMILLEARTICLE_ID', 'libelle'],
            autoLoad: false,
            proxy: { type: 'ajax', url: '../api/v1/common/famillearticle', reader: { type: 'json', root: 'data' } }
        });
        /* plan du 03/12, point 4 : la TVA du fichier, rapprochee par sa valeur, est proposee ; elle se choisit dans
           la liste, sans saisie */
        var storeCodetva = me.storeTva;

        var dialog = Ext.create('Ext.window.Window', {
            title: 'Créer le produit — Code BL : ' + record.get('cip') + '  |  ' + record.get('libelle'),
            width: 600,
            height: 520,
            modal: true,
            layout: 'fit',
            items: [
                {
                    xtype: 'form',
                    itemId: 'createForm',
                    bodyPadding: 15,
                    autoScroll: true,
                    fieldDefaults: { labelAlign: 'right', labelWidth: 140, anchor: '100%', msgTarget: 'side' },
                    items: [
                        {
                            xtype: 'fieldset',
                            title: 'Information article',
                            defaultType: 'textfield',
                            defaults: { anchor: '100%' },
                            items: [
                                {
                                    fieldLabel: 'Code CIP',
                                    name: 'int_CIP',
                                    maskRe: /[0-9.]/,
                                    width: 420,
                                    allowBlank: false,
                                    value: record.get('cipProduit') || record.get('cip')
                                },
                                {
                                    fieldLabel: 'Désignation',
                                    name: 'str_DESCRIPTION',
                                    width: 420,
                                    allowBlank: false,
                                    value: record.get('libelle')
                                },
                                {
                                    xtype: 'combobox',
                                    fieldLabel: 'Emplacement',
                                    name: 'lg_ZONE_GEO_ID',
                                    itemId: 'comboEmplacement',
                                    width: 420,
                                    store: storeEmplacement,
                                    valueField: 'id',
                                    displayField: 'libelle',
                                    typeAhead: true,
                                    allowBlank: false,
                                    queryMode: 'local',
                                    emptyText: 'Choisir un emplacement...'
                                },
                                {
                                    xtype: 'combobox',
                                    fieldLabel: 'Famille',
                                    name: 'lg_FAMILLEARTICLE_ID',
                                    itemId: 'comboFamille',
                                    width: 420,
                                    store: storeFamille,
                                    valueField: 'lg_FAMILLEARTICLE_ID',
                                    displayField: 'libelle',
                                    typeAhead: true,
                                    allowBlank: false,
                                    queryMode: 'local',
                                    emptyText: 'Choisir une famille...'
                                },
                                {
                                    xtype: 'combobox',
                                    fieldLabel: 'Code TVA',
                                    name: 'lg_CODE_TVA_ID',
                                    width: 420,
                                    store: storeCodetva,
                                    valueField: 'lg_CODE_TVA_ID',
                                    displayField: 'str_NAME',
                                    editable: false,
                                    allowBlank: false,
                                    queryMode: 'local',
                                    value: record.get('codeTvaId') || null,
                                    emptyText: 'Choisir un code TVA...'
                                },
                                {
                                    fieldLabel: 'Prix Achat (PAF)',
                                    name: 'int_PAF',
                                    itemId: 'fieldPaf',
                                    xtype: 'numberfield',
                                    maskRe: /[0-9.]/,
                                    width: 350,
                                    allowBlank: false,
                                    value: record.get('prixAchat') || 0
                                },
                                {
                                    fieldLabel: 'Prix Vente',
                                    name: 'int_PRICE',
                                    itemId: 'fieldPrice',
                                    xtype: 'numberfield',
                                    maskRe: /[0-9.]/,
                                    width: 350,
                                    allowBlank: false,
                                    value: record.get('prixUn') || 0
                                },
                                {
                                    xtype: 'hiddenfield',
                                    name: 'lg_GROSSISTE_ID',
                                    value: me.getGrossisteId()
                                },
                                {
                                    fieldLabel: 'Code EAN 13',
                                    name: 'int_EAN13',
                                    maskRe: /[0-9.]/,
                                    width: 420,
                                    value: record.get('eanProduit') || ''
                                },
                                {
                                    fieldLabel: 'Code Tableau',
                                    name: 'int_T',
                                    width: 350
                                }
                            ]
                        }
                    ]
                }
            ],
            listeners: {
                afterrender: function () {
                    storeEmplacement.load({
                        callback: function () {
                            var defRec = storeEmplacement.findRecord('libelle', 'Default', 0, false, false, true);
                            if (!defRec) {
                                defRec = storeEmplacement.findRecord('id', '1');
                            }
                            var combo = dialog.down('[itemId=comboEmplacement]');
                            if (defRec && combo) {
                                combo.setValue(defRec.get('id'));
                            }
                        }
                    });
                    storeFamille.load({
                        callback: function () {
                            var defRec = storeFamille.findRecord('libelle', 'SPECIALITES PUBLIQUES', 0, false, false, true);
                            var combo = dialog.down('[itemId=comboFamille]');
                            if (defRec && combo) {
                                combo.setValue(defRec.get('lg_FAMILLEARTICLE_ID'));
                            }
                        }
                    });
                }
            },
            buttons: [
                {
                    text: 'Créer le produit',
                    handler: function (btn) {
                        var form = dialog.down('#createForm');
                        if (!form.isValid()) {
                            Ext.Msg.alert('Formulaire incomplet', 'Veuillez remplir tous les champs obligatoires.');
                            return;
                        }
                        var paf = form.down('[itemId=fieldPaf]').getValue();
                        var price = form.down('[itemId=fieldPrice]').getValue();
                        if (paf > price) {
                            Ext.MessageBox.show({
                                title: 'Erreur de saisie',
                                msg: "Le prix d'achat ne peut pas être supérieur au prix de vente.",
                                buttons: Ext.MessageBox.OK,
                                icon: Ext.MessageBox.WARNING
                            });
                            return;
                        }
                        btn.setDisabled(true);
                        me.soumettreCreation(form.getValues(), record, rowIndex, dialog, btn);
                    }
                },
                {
                    text: 'Annuler',
                    handler: function () { dialog.destroy(); }
                }
            ]
        });

        dialog.show();
    },

    soumettreCreation: function (values, blRecord, rowIndex, dialog, btn) {
        var me = this;
        dialog.setLoading('Création en cours...');

        var paf = parseInt(values.int_PAF, 10) || 0;
        var params = Ext.apply({}, values, { int_PAT: paf });

        Ext.Ajax.request({
            url: '../webservices/sm_user/famille/ws_transaction.jsp?mode=create',
            params: params,
            success: function (response) {
                var res = Ext.JSON.decode(response.responseText, true);
                if (res && res.success === '1') {
                    // L'ID du produit créé est renvoyé directement (res.ref) par le
                    // service de création — on l'utilise pour ajouter la ligne à la
                    // commande en cours sans dépendre d'une recherche.
                    var ajouterAvecFamille = function (familleId, familleName) {
                        var qty = me.quantitePayee(blRecord);
                        var prixAchat = blRecord.get('prixAchat') || 0;
                        var ug = blRecord.get('ug') || 0;
                        me.ajouterLigneCommande(familleId, qty, prixAchat, ug, function () {
                            blRecord.set('statut', 'cree');
                            blRecord.set('familleName', familleName || values.str_DESCRIPTION);
                            me.rows[rowIndex].statut = 'cree';
                            me.rows[rowIndex].familleId = familleId;
                            me.rows[rowIndex].familleName = familleName || values.str_DESCRIPTION;
                            me.rows[rowIndex].codeTvaId = values.lg_CODE_TVA_ID || me.rows[rowIndex].codeTvaId;
                            dialog.destroy();
                            me.updateScore();
                        }, blRecord.get('traceId'));
                    };

                    if (res.ref) {
                        ajouterAvecFamille(res.ref, values.str_DESCRIPTION);
                    } else {
                        // Repli : on recherche le produit par son CIP
                        me.rechercherProduitParCip(values.int_CIP, function (familleId, familleName) {
                            if (familleId) {
                                ajouterAvecFamille(familleId, familleName);
                            } else {
                                dialog.setLoading(false);
                                if (btn) btn.enable();
                                Ext.Msg.alert('Erreur', 'Produit créé mais introuvable. Impossible de l\'ajouter à la commande.');
                            }
                        });
                    }
                } else {
                    dialog.setLoading(false);
                    if (btn) btn.enable();
                    Ext.Msg.alert('Erreur', res && res.errors ? res.errors : 'Erreur lors de la création du produit.');
                }
            },
            failure: function () {
                dialog.setLoading(false);
                if (btn) btn.enable();
                Ext.Msg.alert('Erreur', 'Erreur réseau lors de la création du produit.');
            }
        });
    },

    rechercherProduitParCip: function (cip, callback) {
        Ext.Ajax.request({
            url: '../api/v1/vente/search',
            method: 'GET',
            params: { query: cip },
            success: function (response) {
                var res = Ext.JSON.decode(response.responseText, true);
                var data = res && res.data ? res.data : [];
                if (data.length > 0) {
                    callback(data[0].lgFAMILLEID, data[0].strNAME);
                } else {
                    callback(null, null);
                }
            },
            failure: function () {
                callback(null, null);
            }
        });
    }
});
