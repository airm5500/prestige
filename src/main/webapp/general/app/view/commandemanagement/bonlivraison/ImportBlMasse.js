/* global Ext, PrestigeConfirmation */
/*
 * Demande du 01/12 (lot B) : import de BL en masse, une commande par numero de BL du fichier (DPCI, UBIPHARM ;
 * COPHARMED depuis le plan du 15/12, point 6).
 * 1. « Analyser » : le serveur lit le fichier sans rien ecrire et rend une ligne par BL (lignes, unites, montant HT,
 *    produits non reconnus, etat) ; tout est coche, sauf les BL deja en commande en cours (cochables a la main)
 *    ou deja saisis (bloques).
 * 2. « Importer les N BL » : confirmation dans le bouton (premier clic : « Confirmer… », second clic : import), grise
 *    des le second clic ; le bilan s'affiche dans le meme tableau (importe, ignore, en echec avec la raison).
 * 3. Demande du 02/12 : une fois l'import fait, la fenetre le dit (« Import terminé », dans la fenetre, sans fenetre
 *    surgissante) et ne laisse plus rien revalider (bouton d'import retire, analyse, fichier, modele et grossiste
 *    inactifs). « OK » ferme et revient a la liste des commandes, rechargee.
 * Reserve au droit P_IMPORT_BL_MASSE (le serveur refuse les deux routes sans lui).
 */
Ext.define('testextjs.view.commandemanagement.bonlivraison.ImportBlMasse', {
    extend: 'Ext.window.Window',
    xtype: 'importblmasse',
    id: 'fenetreImportBlMasse',
    requires: ['testextjs.model.Grossiste', 'testextjs.view.configmanagement.grossiste.FichiersImport'],
    title: 'Importer des BL (une commande par numéro de BL)',
    modal: true,
    autoShow: true,
    closeAction: 'destroy',
    layout: 'border',
    URL: '../api/v1/commande/import-bl/',
    listeners: {
        close: function (w) {
            /* retour a la liste : rechargee pour montrer les commandes importees */
            var g = w.termine && Ext.getCmp('OderGrid');
            if (g) {
                g.getStore().load();
            }
        }
    },

    initComponent: function () {
        var me = this;
        /* tient dans 1280 x 600 : la fenetre suit la taille de l'ecran */
        me.width = Math.min(1100, Ext.Element.getViewportWidth() - 30);
        me.height = Math.min(720, Ext.Element.getViewportHeight() - 30);
        me.fichier = null;
        me.store = Ext.create('Ext.data.Store', {
            fields: ['numero', {name: 'lignes', type: 'int'}, {name: 'unites', type: 'int'}, {name: 'montantHt', type: 'int'}, {name: 'fraisExpedition', type: 'int', defaultValue: 0},
                {name: 'nonReconnus', type: 'int'}, 'etat', 'libelleEtat', 'detailEtat', {name: 'coche', type: 'boolean'},
                'resultat', 'raison', 'refCommande']
        });
        var grossistes = Ext.create('Ext.data.Store', {
            model: 'testextjs.model.Grossiste', pageSize: 999,
            proxy: {type: 'ajax', url: '../api/v1/grossiste/all', reader: {type: 'json', root: 'results', totalProperty: 'total'}}
        });
        me.items = [{
                region: 'north', xtype: 'form', itemId: 'formImportBl', bodyPadding: '8 10 4 10', border: false,
                layout: {type: 'hbox', align: 'middle'}, defaults: {labelAlign: 'right'},
                items: [{
                        xtype: 'filefield', name: 'fichier', itemId: 'fichierBl', fieldLabel: 'Fichier', labelWidth: 50,
                        flex: 2, buttonText: 'Choisir…', allowBlank: false,
                        listeners: {change: function () { me.vider(); }}
                    }, {
                        xtype: 'combobox', itemId: 'modeleBl', fieldLabel: 'Modèle', labelWidth: 60, width: 200,
                        editable: false, queryMode: 'local', valueField: 'name', displayField: 'value', allowBlank: false,
                        emptyText: 'Choisir…',
                        store: Ext.create('Ext.data.Store', {fields: ['name', 'value'],
                            data: [{name: 'DPCI', value: 'DPCI'}, {name: 'LABOREX', value: 'UBIPHARM'},
                                /* plan du 15/12, point 6 */
                                {name: 'COPHARMED', value: 'COPHARMED'}]}),
                        listeners: {change: function () { me.vider(); }}
                    }, {
                        xtype: 'combo', itemId: 'grossisteBl', fieldLabel: 'Grossiste', labelWidth: 70, flex: 1,
                        valueField: 'lg_GROSSISTE_ID', displayField: 'str_LIBELLE', typeAhead: true, queryMode: 'remote',
                        pageSize: 999, emptyText: 'Choisir un grossiste…', store: grossistes, allowBlank: false,
                        listeners: {change: function (c) {
                                me.vider();
                                /* demande du 23/12 : modeles regles pour ce grossiste, qui portent un numero de BL */
                                testextjs.view.configmanagement.grossiste.FichiersImport.modelesDuGrossiste(me.champ('modeleBl'), c.getValue(), true);
                            }}
                    }, {
                        xtype: 'button', itemId: 'btnAnalyserBl', text: 'Analyser', margin: '0 0 0 8', cls: 'btn-primary',
                        handler: function () { me.analyser(); }
                    }]
            }, {
                region: 'center', xtype: 'grid', itemId: 'grilleBl', store: me.store, border: true, margin: '0 10 0 10',
                columnLines: true,
                viewConfig: {emptyText: '<div style="padding:12px;color:#666">Choisissez le fichier, le modèle et le grossiste, puis « Analyser ». Rien n\'est écrit avant « Importer ».</div>',
                    deferEmptyText: false},
                columns: [{
                        xtype: 'checkcolumn', dataIndex: 'coche', width: 36, sortable: false, menuDisabled: true,
                        listeners: {
                            beforecheckchange: function (c, i) {
                                var r = me.store.getAt(i);
                                var b = me.champ('btnImporterBl');
                                /* bouton arme : la selection confirmee ne change plus */
                                return !!r && me.importable(r) && !r.get('resultat') && !me.enCours && !me.termine && !(b && b.prestigeConfirmation);
                            },
                            checkchange: function () { me.majBouton(); }
                        }
                    },
                    {header: 'N° BL', dataIndex: 'numero', width: 150, renderer: Ext.String.htmlEncode},
                    {header: 'Lignes', dataIndex: 'lignes', width: 70, align: 'right'},
                    {header: 'Unités', dataIndex: 'unites', width: 80, align: 'right'},
                    {header: 'Montant HT', dataIndex: 'montantHt', width: 110, align: 'right',
                        renderer: function (v, m, r) {
                            /* plan du 17/12, point 7 : frais d'expedition du grossiste, compris dans le HT */
                            if (r.get('fraisExpedition')) {
                                m.tdAttr = 'data-qtip="' + Ext.String.htmlEncode('dont frais d\'expédition '
                                        + Ext.util.Format.number(r.get('fraisExpedition'), '0,000')) + '"';
                            }
                            return Ext.util.Format.number(v || 0, '0,000');
                        }},
                    {header: 'Non reconnus', dataIndex: 'nonReconnus', width: 100, align: 'right',
                        renderer: function (v) { return v > 0 ? '<b style="color:#b45309">' + v + '</b>' : '0'; }},
                    {header: 'État', dataIndex: 'libelleEtat', width: 240,
                        renderer: function (v, m, r) {
                            m.tdAttr = r.get('detailEtat') ? 'data-qtip="' + Ext.String.htmlEncode(r.get('detailEtat')) + '"' : '';
                            var c = {A_IMPORTER: '#166534', DEJA_IMPORTE: '#b45309', SEMBLABLE_SAISI: '#b45309'}[r.get('etat')] || '#6b7280';
                            return '<span style="color:' + c + '">' + Ext.String.htmlEncode(v || '') + '</span>';
                        }},
                    {header: 'Résultat', dataIndex: 'resultat', flex: 1, minWidth: 180,
                        renderer: function (v, m, r) {
                            if (!v) {
                                return '';
                            }
                            var t = {IMPORTE: ['#166534', 'Importé'], IGNORE: ['#6b7280', 'Ignoré'], ECHEC: ['#b91c1c', 'En échec']}[v] || ['#000', v];
                            var s = '<b style="color:' + t[0] + '">' + t[1] + '</b>';
                            if (r.get('refCommande')) {
                                s += ' : commande ' + Ext.String.htmlEncode(r.get('refCommande'));
                            }
                            if (r.get('raison')) {
                                s += ' : ' + Ext.String.htmlEncode(r.get('raison'));
                            }
                            m.tdAttr = 'data-qtip="' + Ext.String.htmlEncode(s.replace(/<[^>]+>/g, '')) + '"';
                            return s;
                        }}
                ]
            }, {
                region: 'south', xtype: 'container', layout: {type: 'hbox', align: 'middle'}, padding: '8 10 8 10',
                items: [
                    {xtype: 'component', itemId: 'resumeBl', flex: 1, html: ''},
                    {xtype: 'button', itemId: 'btnImporterBl', text: 'Importer les 0 BL', disabled: true, cls: 'btn-primary',
                        margin: '0 8 0 0', handler: function (b) { me.importer(b); }},
                    {xtype: 'button', itemId: 'btnFermerBl', text: 'Fermer', handler: function () { me.close(); }}
                ]
            }];
        me.callParent();
    },

    champ: function (id) {
        return this.down('#' + id);
    },

    vider: function () {
        if (this.enCours || this.termine) {
            return;
        }
        this.store.removeAll();
        this.analyse = null;
        this.champ('resumeBl').update('');
        this.majBouton();
    },

    /** Le fichier choisi, garde pour la creation (le champ peut etre vide apres l'envoi). */
    fichierChoisi: function () {
        var dom = this.champ('fichierBl').fileInputEl && this.champ('fichierBl').fileInputEl.dom;
        return dom && dom.files && dom.files.length ? dom.files[0] : null;
    },

    donnees: function (f) {
        var d = new FormData();
        d.append('fichier', f, f.name);
        d.append('modele', this.champ('modeleBl').getValue());
        d.append('grossiste', this.champ('grossisteBl').getValue());
        return d;
    },

    envoyer: function (route, donnees, suite) {
        var me = this, x = new XMLHttpRequest();
        x.open('POST', me.URL + route);
        x.timeout = 1800000;
        x.onload = function () {
            me.setLoading(false);
            var o = Ext.JSON.decode(x.responseText, true) || {};
            if (x.status === 403) {
                o = {success: false, msg: o.msg || 'Droit manquant : Import de BL en masse'};
            }
            suite(o);
        };
        x.onerror = x.ontimeout = function () {
            me.setLoading(false);
            suite({success: false, msg: 'Le serveur ne répond pas.'});
        };
        x.send(donnees);
    },

    analyser: function () {
        var me = this, f = me.fichierChoisi();
        if (!f || !me.champ('modeleBl').getValue() || !me.champ('grossisteBl').getValue()) {
            me.champ('resumeBl').update('<span style="color:#b91c1c">Choisissez le fichier, le modèle et le grossiste.</span>');
            return;
        }
        me.vider();
        me.fichier = f;
        me.setLoading('Analyse du fichier…');
        me.envoyer('analyse', me.donnees(f), function (o) {
            if (!o.success) {
                var err = (o.erreurs || []).slice(0, 10).map(function (e) {
                    return (e.ligne ? 'ligne ' + e.ligne + ' : ' : '') + Ext.String.htmlEncode(e.msg);
                }).join('<br>');
                me.champ('resumeBl').update('<span style="color:#b91c1c"><b>' + Ext.String.htmlEncode(o.msg || 'Analyse impossible.')
                        + '</b>' + (err ? '<br>' + err : '') + ((o.nbErreurs || 0) > 10 ? '<br>…' : '') + '</span>');
                return;
            }
            me.analyse = o;
            me.store.loadData((o.bls || []).map(function (b) {
                return Ext.apply({coche: b.etat === 'A_IMPORTER'}, b);
            }));
            me.champ('resumeBl').update(o.nbBl + ' BL, ' + o.nbLignes + ' lignes, ' + Ext.util.Format.number(o.unites, '0,000')
                    + ' unités, ' + Ext.util.Format.number(o.montantHt, '0,000') + ' HT');
            me.majBouton();
        });
    },

    /**
     * Reporte le bilan de la creation dans le tableau : un seul passage sur les lignes (table des numeros) et un seul
     * dessin de la grille, au lieu d'une recherche et de deux dessins par BL (53 s de page figee pour 2 000 BL).
     */
    appliquerBilan: function (bilan) {
        var me = this, parNumero = {}, g = me.champ('grilleBl');
        me.store.each(function (rec) {
            parNumero[rec.get('numero')] = rec;
        });
        me.store.suspendEvents();
        try {
            Ext.each(bilan, function (r) {
                var rec = parNumero[r.numero];
                if (rec) {
                    rec.set({resultat: r.resultat, raison: r.raison || '', refCommande: r.refCommande || '', coche: false});
                    rec.commit(true);
                }
            });
        } finally {
            me.store.resumeEvents();
        }
        if (g && g.getView().rendered) {
            /* la grille reste a l'endroit ou l'utilisateur l'a laissee */
            var el = g.getView().getEl().dom, haut = el.scrollTop;
            g.getView().refresh();
            el.scrollTop = haut;
        }
    },

    /*
     * demande du 01/12 : un numero deja porte par une commande en cours (DEJA_IMPORTE) est une information ; il se coche
     * a la main et s'importe. Un BL au numero semblable (SEMBLABLE_SAISI : R7-123 pour R7123) aussi. Seul « Déjà
     * saisi » (BL non annule du MEME numero) reste bloque. Coche d'office : A_IMPORTER.
     */
    importable: function (r) {
        return r.get('etat') === 'A_IMPORTER' || r.get('etat') === 'DEJA_IMPORTE' || r.get('etat') === 'SEMBLABLE_SAISI';
    },

    coches: function () {
        var l = [], me = this;
        this.store.each(function (r) {
            if (r.get('coche') && me.importable(r) && !r.get('resultat')) {
                l.push(r.get('numero'));
            }
        });
        return l;
    },

    majBouton: function () {
        var b = this.champ('btnImporterBl'), n = this.coches().length;
        if (!b || this.enCours || this.termine) {
            return;
        }
        b.setText('Importer les ' + n + ' BL');
        b.setDisabled(!this.analyse || n === 0);
    },

    /**
     * Fin de l'import : message dans la fenetre, plus rien pour revalider ; « Fermer » devient « OK » (retour a la
     * liste, rechargee a la fermeture).
     */
    terminer: function (o) {
        var me = this, okB = me.champ('btnFermerBl');
        me.termine = true;
        me.champ('btnImporterBl').hide();
        Ext.each(['btnAnalyserBl', 'fichierBl', 'modeleBl', 'grossisteBl'], function (id) {
            me.champ(id).disable();
        });
        me.champ('resumeBl').update('<div style="padding:6px 10px;border-radius:4px;background:' + (o.echecs ? '#fef2f2;border:1px solid #fca5a5' : '#f0fdf4;border:1px solid #86efac') + '">'
                + '<b style="color:' + (o.echecs ? '#b91c1c' : '#166534') + '">Import terminé</b> : ' + o.importes + ' importé(s), ' + o.ignores + ' ignoré(s), '
                + '<span style="color:' + (o.echecs ? '#b91c1c' : 'inherit') + '">' + o.echecs + ' en échec</span>.'
                + ' Créez ensuite les bons de livraison par « CRÉER LES BL IMPORTÉS » de la liste (ou « Créer BL » sur une commande).'
                + ' <b>« OK » pour revenir aux commandes.</b></div>');
        okB.setText('OK');
        okB.addCls('btn-primary');
        okB.focus(false, 50);
    },

    importer: function (b) {
        var me = this, numeros = me.coches();
        if (!numeros.length || !me.fichier || me.enCours || me.termine) {
            return;
        }
        PrestigeConfirmation.bouton(b, 'Confirmer : importer ' + numeros.length + ' BL ?', function () {
            /* grise des le clic de confirmation : un double clic n'envoie qu'une fois */
            me.enCours = true;
            b.disable();
            b.setText('Import en cours…');
            me.champ('btnAnalyserBl').disable();
            var d = me.donnees(me.fichier);
            d.append('numeros', Ext.JSON.encode(numeros));
            d.append('versionModele', (me.analyse && me.analyse.versionModele) || '');
            me.setLoading('Import de ' + numeros.length + ' BL…');
            me.envoyer('creation', d, function (o) {
                me.enCours = false;
                me.champ('btnAnalyserBl').enable();
                if (!o.success) {
                    me.champ('resumeBl').update('<span style="color:#b91c1c"><b>' + Ext.String.htmlEncode([o.msg || 'Import impossible.'].concat(Ext.Array.map((o.erreurs || []).slice(0, 3), function (e) { return e.msg; })).join(' ')) + '</b></span>');
                    me.majBouton();
                    return;
                }
                me.appliquerBilan(o.bilan || []);
                me.terminer(o);
            });
        });
    }
});
