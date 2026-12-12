/* global Ext, PrestigeConfirmation, PrestigeChargement */

/*
 * 15/11 : pointage des bons par organisme (onglet « Pointage » de « Liste des Bons par Organisme »).
 *  - organisme + periode : les memes bons que l'onglet « Bons » ; compteurs (en base, annonces et ecart, pointes,
 *    conformes, anomalies, alertes automatiques, montant attendu) ;
 *  - scanner ou taper le n° de bon (Entree) : la fiche de controle s'ouvre a droite ; ses six blocs sont verifies par
 *    le logiciel (vert = verifie, orange = a comparer au papier, rouge = alerte) ;
 *  - dans la fiche : Entree = conforme, 1 a 6 = bloc faux (puis motif et Entree), A = absent du papier ; le curseur
 *    revient sur le n° de bon pour le suivant ;
 *  - releve de l'organisme (Excel, CSV ou PDF) facultatif : colonnes reconnues puis modifiables, vue de comparaison
 *    ligne par ligne (demande du 15/11) ;
 *  - correction pendant le controle (demande du 15/11) : « Modifier infos client » et « Modifier la vente » (prix,
 *    quantites) appellent les boutons existants de « Ventes terminées », avec les memes droits ; on revient ensuite
 *    sur la fiche du bon ; delai maximal de saisie de l'organisme et de son groupe (vide =
 *    sans delai, comme avant) ; Excel complet et PDF des anomalies.
 * Retour du 05/12 : apres un pointage, la fiche du bon suivant s'ouvre ; fleches haut / bas dans la fiche ; une lecture
 * de code-barres arrivee dans la fiche cherche le bon ; colonnes Facture et Controle masquees ; delais et bons annonces
 * sous un bouton ; champ de l'organisme qui bat tant que rien n'est choisi ; actions de la fiche sur deux lignes, sans
 * defilement ; Excel et PDF disent au clic qu'il faut un organisme.
 * Aucune fenetre surgissante : chaque enregistrement se confirme dans son bouton.
 */
Ext.define('testextjs.view.sm_user.journalvente.PointageBons', {
    extend: 'Ext.panel.Panel',
    xtype: 'pointagebons',
    requires: ['testextjs.view.commun.ChampPeriode'],
    layout: 'border',
    border: false,
    cls: 'pt-pointage',

    BLOCS: ['Assuré', 'Ayant droit', 'Taux', 'Produits et prix', 'Montant attendu', 'Date'],

    initComponent: function () {
        var me = this, api = '../api/v1/pointage-bons/';
        me.filtre = 'A_POINTER';
        me.blocChoisi = null;
        me.fiche = null;

        if (!document.getElementById('pt-styles')) {
            var s = document.createElement('style');
            s.id = 'pt-styles';
            s.textContent = [
                '.pt-tuiles { display:flex; gap:8px; flex-wrap:wrap; }',
                '.pt-tuile { border:1px solid #d5dde6; border-radius:6px; padding:4px 10px; background:#fff; min-width:92px; }',
                '.pt-tuile b { display:block; font-size:16px; color:#1e3a5f; }',
                '.pt-tuile span { font-size:11px; color:#4a5868; }',
                '.pt-tuile.pt-rouge b { color:#b42318; } .pt-tuile.pt-vert b { color:#1e7b34; }',
                '.pt-bloc { border:1px solid #d5dde6; border-left-width:6px; border-radius:4px; margin:0 0 6px; padding:5px 8px; background:#fff; }',
                '.pt-bloc.pt-OK { border-left-color:#1e7b34; } .pt-bloc.pt-INFO { border-left-color:#b45309; }',
                '.pt-bloc.pt-ALERTE { border-left-color:#b42318; background:#fff4f2; }',
                '.pt-bloc.pt-choisi { outline:3px solid #2b5287; }',
                '.pt-ticket { margin-top:4px; font-family:Consolas,monospace; font-size:12px; }',
                '.pt-art { border-top:1px dashed #c9d2dc; padding:3px 0; } .pt-art-l { display:flex; justify-content:space-between; gap:8px; }',
                '.pt-art-d { color:#4a5868; } .pt-art-t { color:#1e3a5f; font-weight:bold; padding-left:12px; }',
                '.pt-bloc .pt-tete { font-weight:bold; color:#1e3a5f; } .pt-bloc .pt-etat { float:right; font-size:11px; }',
                '.pt-OK .pt-etat { color:#1e7b34; } .pt-INFO .pt-etat { color:#b45309; } .pt-ALERTE .pt-etat { color:#b42318; }',
                '.pt-fiche-corps:focus { outline:2px solid #2b5287; }',
                '.pt-pointage .x-btn-disabled.x-btn-disabled { opacity:1 !important; }',
                '.pt-pointage .x-btn-disabled.x-btn-disabled .x-btn-inner { color:#4a5868 !important; }',
                '.pt-apercu { border-collapse:collapse; font-size:11px; margin:2px 0; } .pt-apercu td, .pt-apercu th { border:1px solid #d5dde6; padding:1px 5px; white-space:nowrap; }',
                '.pt-apercu th { background:#f3f5f8; } .pt-apercu th.pt-col-choisie { background:#dbeafe; }',
                /* retour du 05/12 : sans organisme ni groupe, le champ de l'organisme bat comme le champ actif de la
                   vente (vp-focus-beat, vente-theme.css) au lieu d'une ligne « Choisissez un organisme » */
                '.pt-a-choisir .x-form-text { border-color:#0de9ca !important; box-shadow:0 0 0 3px rgba(13,233,202,.55); animation: vp-focus-beat 1.4s ease-out 3; }',
                '@media (prefers-reduced-motion: reduce) { .pt-a-choisir .x-form-text { animation:none; box-shadow: inset 0 0 0 2px rgba(13,233,202,.55); } }'
            ].join('\n');
            document.head.appendChild(s);
        }

        var organismes = new Ext.data.Store({
            fields: ['lgTIERSPAYANTID', 'strFULLNAME'], pageSize: 9999, autoLoad: false,
            proxy: {type: 'ajax', url: '../api/v1/client/tiers-payants', reader: {type: 'json', root: 'data', totalProperty: 'total'}}
        });
        var groupes = new Ext.data.Store({
            fields: ['lg_GROUPE_ID', 'str_LIBELLE'], pageSize: 50, autoLoad: false,
            proxy: {type: 'ajax', url: '../api/v1/groupe-tierspayant/list', reader: {type: 'json', root: 'data', totalProperty: 'total'}}
        });
        me.store = new Ext.data.Store({
            fields: ['id', 'bon', 'vente', 'refVente', 'dateVente', 'dateOrdonnance', 'assure', 'matricule', 'ayantDroit',
                {name: 'taux', useNull: true}, {name: 'part', type: 'int'}, 'controles', 'alertesBon', 'alerte', 'resumeAlerte',
                'etat', 'resultat', 'blocAnomalie', 'motif', 'modifieDepuis', 'pointeLe', 'pointePar', 'organismeId', 'organisme',
                'facture', 'factureId'],
            autoLoad: false,
            proxy: {type: 'ajax', url: api + 'liste', reader: {type: 'json', root: 'data', totalProperty: 'total'}},
            listeners: {
                beforeload: function (st) {
                    /* plan du 19/11, point 11 : un organisme, ou un groupe d'organismes */
                    var p = me.parametresListe();
                    if (!p) {
                        return false;
                    }
                    p.filtre = me.filtre;
                    /* retour du 06/12 : bons d'un client cherche par son nom (champ de recherche, F3) ; oubliee des que
                       l'organisme, le groupe ou la periode change */
                    if (me.recherche && me.recherche.cle === Ext.encode(me.parametresListe())) {
                        p.search = me.recherche.texte;
                    } else {
                        me.recherche = null;
                    }
                    st.getProxy().extraParams = p;
                },
                load: function (st, recs, reussi) {
                    var rep = st.getProxy().getReader().rawData;
                    me.down('#ptBarreCompteurs').show();
                    if (!reussi || !rep || !rep.success) {
                        me.down('#ptCompteurs').update('<b style="color:#b42318">' + ((rep && rep.msg) || 'La liste n\'a pas pu être chargée : réessayez.') + '</b>');
                        return;
                    }
                    me.compteurs(rep.compteurs);
                }
            }
        });

        var jour = function (d) {
            return Ext.Date.format(d, 'Y-m-d');
        };
        /* plan du 29/11, point 13 : l'onglet s'ouvre sur la date du jour, comme « Bons » et « Bordereaux » */
        var debutMois = new Date();

        me.dockedItems = [{
                xtype: 'toolbar', dock: 'top', itemId: 'ptFiltres', items: [
                    {xtype: 'combobox', itemId: 'ptOrganisme', store: organismes, valueField: 'lgTIERSPAYANTID', displayField: 'strFULLNAME',
                        queryMode: 'remote', minChars: 1, width: 280, emptyText: 'Organisme…', forceSelection: true, pageSize: 9999,
                        cls: 'pt-a-choisir',
                        listeners: {change: function () {
                                me.guiderChoix();
                            }, select: function () {
                                me.modeGroupe(false);
                                me.chargerDelais();
                                me.recharger();
                            }}},
                    /* plan du 19/11, point 11 : ou un groupe : les bons de chaque organisme du groupe, l'un apres l'autre */
                    {xtype: 'combobox', itemId: 'ptGroupeFiltre', store: groupes, valueField: 'lg_GROUPE_ID', displayField: 'str_LIBELLE',
                        queryMode: 'remote', queryParam: 'query', minChars: 1, width: 200, emptyText: 'ou un groupe…', forceSelection: true,
                        listeners: {change: function () {
                                me.guiderChoix();
                            }, select: function () {
                                me.modeGroupe(true);
                                me.recharger();
                            }}},
                    {xtype: 'datefield', itemId: 'ptDebut', fieldLabel: 'Du', labelWidth: 22, width: 135, format: 'd/m/Y', submitFormat: 'Y-m-d', value: debutMois,
                        listeners: {select: function () {
                                me.recharger();
                            }, specialkey: function (f, e) {
                                if (e.getKey() === e.ENTER) {
                                    me.recharger();
                                }
                            }}},
                    {xtype: 'datefield', itemId: 'ptFin', fieldLabel: 'au', labelWidth: 18, width: 130, format: 'd/m/Y', submitFormat: 'Y-m-d', value: new Date(),
                        plugins: [{ptype: 'champperiode', debut: 'ptDebut', largeur: 205}], /* retour du 22/11 : un seul selecteur de periode, 205 px comme en facturation (cases Du / Au dans le calendrier) */
                        listeners: {select: function () {
                                me.recharger();
                            }, specialkey: function (f, e) {
                                if (e.getKey() === e.ENTER) {
                                    me.recharger();
                                }
                            }}},
                    {xtype: 'button', itemId: 'ptActualiser', text: 'Actualiser', handler: function () {
                            me.recharger();
                        }},
                    '-',
                    {xtype: 'button', itemId: 'ptReleve', text: '⤒ Importer le relevé de l\'organisme', tooltip: 'Excel, CSV ou PDF téléchargé sur la plateforme de l\'organisme (facultatif)',
                        handler: function (b) {
                            me.importerReleve(b);
                        }},
                    {xtype: 'button', itemId: 'ptVoirComparaison', text: 'Comparaison du relevé', hidden: true,
                        tooltip: 'Tableau du dernier relevé importé, ligne par ligne', handler: function () {
                            me.centre.getLayout().setActiveItem(me.comparaison);
                        }},
                    /* retour du 05/12 : les reglages (delais, bons annonces) sous un bouton, une ligne de gagnee */
                    {xtype: 'button', itemId: 'ptReglages', text: 'Délais et bons annoncés', enableToggle: true, iconCls: 'icon-config',
                        tooltip: 'Afficher ou masquer le délai maximal de saisie et le nombre de bons annoncés par l\'organisme',
                        toggleHandler: function (b, actif) {
                            me.down('#ptRegle').setVisible(actif);
                        }}
                ]
            }, {
                xtype: 'toolbar', dock: 'top', itemId: 'ptRegle', hidden: true, items: [
                    {xtype: 'tbtext', text: '<b>Délai max. de saisie</b> (ordonnance → vente) :'},
                    {xtype: 'numberfield', itemId: 'ptDelai', fieldLabel: 'organisme', labelWidth: 62, width: 140, minValue: 0, maxValue: 365, allowDecimals: false, emptyText: 'aucun'},
                    {xtype: 'numberfield', itemId: 'ptDelaiGroupe', fieldLabel: 'groupe', labelWidth: 45, width: 123, minValue: 0, maxValue: 365, allowDecimals: false, emptyText: 'aucun', disabled: true},
                    {xtype: 'tbtext', itemId: 'ptGroupe', text: ''},
                    {xtype: 'button', itemId: 'ptDelaiOk', text: 'Enregistrer le délai', tooltip: 'vide = sans délai ; l\'organisme passe avant son groupe', handler: function (b) {
                            me.enregistrerDelais(b);
                        }},
                    '-',
                    {xtype: 'numberfield', itemId: 'ptAnnonces', fieldLabel: 'Bons annoncés', labelWidth: 88, width: 150,
                        minValue: 0, allowDecimals: false, hideTrigger: true, emptyText: '—'},
                    {xtype: 'button', itemId: 'ptAnnoncesOk', text: 'Enregistrer', handler: function (b) {
                            me.enregistrerAnnonces(b);
                        }}
                ]
            }, {
                /* retour du 05/12 : plus de ligne « Choisissez un organisme » ; les compteurs paraissent avec la liste */
                xtype: 'toolbar', dock: 'top', itemId: 'ptBarreCompteurs', hidden: true, items: [{xtype: 'component', itemId: 'ptCompteurs', html: ''}]
            }];

        var rendEtat = function (v, meta, r) {
            var e = r.get('etat');
            if (e === 'CONFORME') {
                return '<span style="color:#1e7b34;font-weight:bold">conforme</span>';
            }
            if (e === 'ANOMALIE') {
                return '<span style="color:#b42318;font-weight:bold">anomalie ' + (r.get('blocAnomalie') || '') + '</span>';
            }
            if (e === 'ABSENT') {
                return '<span style="color:#b42318;font-weight:bold">absent du papier</span>';
            }
            return r.get('modifieDepuis') ? '<span style="color:#b45309;font-weight:bold">modifié : à repointer</span>' : 'à pointer';
        };
        /* barre de la liste (scan, filtres, Excel, PDF) : au-dessus des deux vues (bons, comparaison du releve), toujours
           visible pendant le controle */
        var barreBons = {
                    xtype: 'toolbar', dock: 'top', itemId: 'ptBarreBons', items: [
                        /* retour du 06/12 : F3 mene ici ; n° de bon ou nom du client (assure ou ayant droit) */
                        {xtype: 'textfield', itemId: 'ptScan', emptyText: 'F3 · ▮▮ N° de bon ou nom du client… (Entrée)', width: 300, enableKeyEvents: true,
                            listeners: {specialkey: function (f, e) {
                                    if (e.getKey() === e.ENTER) {
                                        me.scanner(f.getValue());
                                    }
                                }}},
                        {xtype: 'container', itemId: 'ptFiltre', layout: 'hbox', items: Ext.Array.map([['A_POINTER', 'À pointer'], ['TOUS', 'Tous'], ['ALERTES', 'Alertes'], ['ANOMALIES', 'Anomalies']], function (x) {
                                return {xtype: 'button', text: x[1], valeur: x[0], enableToggle: true, toggleGroup: 'ptFiltre' + me.id, allowDepress: false,
                                    pressed: x[0] === me.filtre, margin: '0 2 0 0', handler: function (b) {
                                        me.filtre = b.valeur;
                                        me.centre.getLayout().setActiveItem(me.grille);
                                        me.recharger();
                                    }};
                            })},
                        '->',
                        {xtype: 'button', itemId: 'ptExcel', text: 'Excel', iconCls: 'export_excel_icon', tooltip: 'Tous les bons de la période, avec leurs contrôles',
                            handler: function (b) {
                                var p = me.parametres();
                                if (!p) {
                                    me.organismeRequis('Excel', b);
                                    return;
                                }
                                PrestigeChargement.telecharger(b, api + 'excel?' + Ext.Object.toQueryString(p), 'Excel', 'pointage_bons.xlsx');
                            }},
                        {xtype: 'button', itemId: 'ptPdf', text: 'PDF des anomalies', iconCls: 'printable', handler: function (b) {
                                me.pdf(b);
                            }}
                    ]
                };
        me.groupement = Ext.create('Ext.grid.feature.Grouping', {
            groupHeaderTpl: '{name} · {rows.length} bon(s)', enableGroupingMenu: false, hideGroupedHeader: false
        });
        me.grille = Ext.create('Ext.grid.Panel', {
            itemId: 'ptGrille', store: me.store, columnLines: true, features: [me.groupement],
            columns: [
                {text: 'N° bon', dataIndex: 'bon', width: 110},
                /* retour du 30/11 : facture qui porte deja le bon, en bleu ; un clic propose de l'ouvrir */
                /* retour du 05/12 : masquee au pointage (le n° de facture reste dans l'onglet « Bons ») ; elle se
                   reaffiche par le menu des colonnes */
                {text: 'Facture', dataIndex: 'facture', itemId: 'ptColFacture', hidden: true, width: 80, renderer: function (v) {
                        if (!v) {
                            return '';
                        }
                        var t = Ext.String.htmlEncode(v);
                        return '<a class="pt-facture" data-qtip="Ouvrir la facture ' + t + '" style="color:#1565c0;'
                                + 'text-decoration:underline;cursor:pointer;font-weight:bold">' + t + '</a>';
                    }},
                {text: 'Date vente', dataIndex: 'dateVente', width: 120, renderer: function (v) {
                        return v ? Ext.Date.format(new Date(v), 'd/m/Y H:i') : '';
                    }},
                /* demande du 02/12 : colonne masquee faute de place ; la date d'ordonnance reste dans la fiche du bon (delai de saisie) */
                {text: 'Ordonnance', dataIndex: 'dateOrdonnance', itemId: 'ptColOrdonnance', hidden: true, width: 85, renderer: function (v) {
                        return v ? Ext.Date.format(Ext.Date.parse(v, 'Y-m-d'), 'd/m/Y') : '—';
                    }},
                {text: 'Assuré', dataIndex: 'assure', flex: 1, minWidth: 140},
                {text: 'Matricule', dataIndex: 'matricule', width: 100},
                {text: 'Ayant droit', dataIndex: 'ayantDroit', width: 130, renderer: function (v) {
                        return v || '— (lui-même)';
                    }},
                {text: 'Taux', dataIndex: 'taux', width: 55, align: 'right', renderer: function (v) {
                        return v === null ? '' : v + ' %';
                    }},
                {text: 'Attendu', dataIndex: 'part', width: 80, align: 'right', renderer: function (v) {
                        return Ext.util.Format.number(v, '0,000').replace(/,/g, ' ');
                    }},
                /* retour du 05/12 : masquee (« a comparer au papier » repetait le but de l'ecran) ; les alertes restent
                   dans le filtre « Alertes », les compteurs et la fiche ; elle se reaffiche par le menu des colonnes */
                {text: 'Contrôle', dataIndex: 'resumeAlerte', itemId: 'ptColControle', hidden: true, width: 230, renderer: function (v, meta, r) {
                        if (r.get('alerte') === 'ALERTE') {
                            meta.tdAttr = 'data-qtip="' + Ext.String.htmlEncode(Ext.String.htmlEncode(v || '')) + '"';
                            return '<span style="color:#b42318;font-weight:bold">' + Ext.String.htmlEncode(v || '') + '</span>';
                        }
                        return r.get('alerte') === 'OK' ? '<span style="color:#1e7b34">tout vérifié</span>' : '<span style="color:#b45309">à comparer au papier</span>';
                    }},
                {text: 'Pointage', dataIndex: 'etat', width: 130, renderer: rendEtat}
            ],
            listeners: {
                itemclick: function (v, rec, item, index, e) {
                    if (e && e.getTarget('.pt-facture') && rec.get('facture')) {
                        me.ouvrirFacture(rec);
                        return;
                    }
                    /* retour du 01/12 : en groupe, le clic affiche seulement la fiche du bon a droite ; le groupe et sa
                     * liste restent (avant : l'organisme du bon remplacait le groupe dans le filtre) */
                    me.ouvrir(rec);
                }
            }
        });

        me.panneau = Ext.create('Ext.panel.Panel', {
            /* retour du 05/12 : plus de barre de defilement sous la fiche (le bouton « Absent » sortait du cadre a 1366 px) :
               deux lignes d'actions dont les elements se partagent la largeur, et une largeur minimale de la fiche */
            region: 'east', itemId: 'ptFiche', width: 470, minWidth: 470, split: true, title: 'Fiche de contrôle', autoScroll: true, bodyPadding: 8,
            html: '<div style="color:#4a5868">Scannez ou tapez un n° de bon, ou cliquez une ligne.</div>',
            dockedItems: [{
                    xtype: 'toolbar', dock: 'bottom', itemId: 'ptActions', items: [
                        {xtype: 'button', itemId: 'ptConforme', text: '✓ Conforme (Entrée)', cls: 'btn-primary', disabled: true, flex: 1, handler: function () {
                                me.pointer('CONFORME');
                            }},
                        {xtype: 'button', itemId: 'ptAbsent', text: 'Absent du papier (A)', disabled: true, flex: 1, handler: function () {
                                me.pointer('ABSENT');
                            }}
                    ]
                }, {
                    xtype: 'toolbar', dock: 'bottom', itemId: 'ptAnomalies', items: [
                        {xtype: 'textfield', itemId: 'ptMotif', emptyText: 'Motif de l\'anomalie (touche 1 à 6 d\'abord)', flex: 1, disabled: true, maxLength: 255, enableKeyEvents: true,
                            listeners: {specialkey: function (f, e) {
                                    if (e.getKey() === e.ENTER) {
                                        e.stopEvent();
                                        me.pointer('ANOMALIE');
                                    }
                                }}},
                        {xtype: 'button', itemId: 'ptAnomalie', text: '✗ Anomalie…', disabled: true, handler: function () {
                                if (!me.blocChoisi) {
                                    me.message('Choisissez d\'abord le bloc faux : touche 1 à 6, ou clic sur le bloc.', false);
                                    return;
                                }
                                me.pointer('ANOMALIE');
                            }}
                    ]
                }, {
                    /* demande du 15/11 : corriger tout de suite ce que le controle montre, avec les boutons existants */
                    xtype: 'toolbar', dock: 'bottom', itemId: 'ptCorriger', items: [
                        {xtype: 'tbtext', text: 'Corriger :'},
                        {xtype: 'button', itemId: 'ptModifClient', text: 'Modifier infos client', disabled: true,
                            handler: function () {
                                me.modifierInfosClient();
                            }},
                        {xtype: 'button', itemId: 'ptModifVente', text: 'Modifier la vente (prix, quantités)', disabled: true,
                            handler: function (b) {
                                me.modifierVente(b);
                            }}
                    ]
                }, {
                    xtype: 'toolbar', dock: 'bottom', items: [{xtype: 'tbtext', itemId: 'ptMessage', text: ''}]
                }]
        });
        me.comparaison = me.vueComparaison();
        me.centre = Ext.create('Ext.panel.Panel', {region: 'center', layout: 'card', itemId: 'ptCentre', header: false, border: false,
            dockedItems: [barreBons], items: [me.grille, me.comparaison]});
        me.items = [me.centre, me.panneau];
        me.callParent(arguments);
        me.on('afterrender', function () {
            /* retour du 06/12 : F3, partout dans l'onglet (liste, fiche du bon, filtres) : curseur dans la recherche par
               n° de bon ou nom du client, texte selectionne ; la recherche du navigateur n'est pas ouverte */
            me.el.dom.addEventListener('keydown', function (ev) {
                if (ev.key === 'F3' && !ev.ctrlKey && !ev.altKey && !ev.metaKey) {
                    ev.preventDefault();
                    me.allerRecherche();
                }
            });
            me.panneau.body.on('click', function (e) {
                var b = e.getTarget('.pt-bloc');
                if (b && me.fiche) {
                    me.choisirBloc(parseInt(b.getAttribute('data-bloc'), 10));
                }
            });
        });
    },

    /* demande du 15/11 : « Modifier infos client » de la liste des bons (meme fenetre, memes droits) ; la fiche du bon est
       relue ensuite (le bon peut avoir change d'identifiant : on le retrouve par sa vente ou son numero) */
    modifierInfosClient: function () {
        var me = this, b = me.fiche && me.fiche.bon;
        if (!b) {
            return;
        }
        var reprise = {bonId: b.id, bon: b.bon, vente: b.vente};
        Ext.create('testextjs.view.vente.user.UpdateVenteClientTpForm', {venteId: b.vente,
            onSaved: function () {
                me.reprendre(Ext.apply({message: 'Infos client modifiées : vérifiez puis pointez.'}, reprise));
            }}).show();
    },

    /* demande du 15/11 : « Modifier » de « Ventes terminées » (verification, motif, ecran de vente) ; apres la
       modification ou son abandon, retour sur ce pointage et sur la fiche du bon */
    modifierVente: function (bouton) {
        /* retour du 01/12 : en groupe, les parametres de la fiche ouverte (organisme du bon) */
        var me = this, b = me.fiche && me.fiche.bon, p = me.parametres() || me.ficheParametres;
        if (!b || !p) {
            return;
        }
        /* demande du 15/11 (« oui, fenetre modale ») : l'ecran de vente s'ouvre dans une fenetre au-dessus du pointage,
           qui reste charge ; a la fermeture, la liste et la fiche du bon sont relues (la vente modifiee est une copie :
           le bon est retrouve par son numero) */
        testextjs.app.getController('VenteFinisCtr').modifierVente(b.vente, bouton.getEl ? bouton.getEl().dom : null, {
            record: {lgPREENREGISTREMENTID: b.vente, strREF: b.refVente},
            retour: {fenetre: true, apres: function () {
                    if (!me.isDestroyed && !me.destroyed) {
                        me.reprendre({bonId: b.id, bon: b.bon, vente: b.vente, message: 'Fenêtre de modification fermée : vérifiez la fiche puis pointez.'});
                    }
                }},
            refus: function (msg) {
                me.message(Ext.String.htmlEncode(msg), false);
            }
        });
    },

    /* Retour du 30/11 : ouvrir la facture du bon dans le menu des factures (memes droits que le menu), recherchee et
       affichee ; la question est demandee par l'utilisateur (simple navigation, rien n'est modifie). */
    ouvrirFacture: function (rec) {
        var code = rec.get('facture'), titre = null;
        Ext.Msg.confirm('Facture ' + Ext.String.htmlEncode(code), 'Voulez-vous ouvrir la facture ' + Ext.String.htmlEncode(code) + ' ?', function (r) {
            if (r !== 'yes') {
                return;
            }
            var nav = Ext.ComponentQuery.query('navigation')[0], st = nav && nav.getStore ? nav.getStore() : null;
            if (st && st.getRootNode) {
                st.getRootNode().cascadeBy(function (n) {
                    if (n.get('id') === 'facturemanager') {
                        titre = n.get('text');
                        return false;
                    }
                });
            }
            if (!titre) {
                Ext.MessageBox.alert('Facture ' + Ext.String.htmlEncode(code), "Le menu des factures n'est pas dans vos accès.");
                return;
            }
            testextjs.app.getController('App').onLoadNewComponentWithDataSource('facturemanager', titre, '',
                    {codeFacture: code, factureId: rec.get('factureId')});
        });
    },

    /* Reprise du pointage : organisme, periode, liste, puis fiche du bon (par identifiant, sinon numero, sinon vente) */
    reprendre: function (x) {
        var me = this;
        if (x.tiersPayantId) {
            var combo = me.down('#ptOrganisme');
            if (combo.getStore().findExact('lgTIERSPAYANTID', x.tiersPayantId) < 0) {
                combo.getStore().loadData([{lgTIERSPAYANTID: x.tiersPayantId, strFULLNAME: x.organisme || ''}], true);
            }
            combo.setValue(x.tiersPayantId);
            me.down('#ptDebut').setValue(Ext.Date.parse(x.dtStart, 'Y-m-d'));
            me.down('#ptFin').setValue(Ext.Date.parse(x.dtEnd, 'Y-m-d'));
            me.chargerDelais();
        }
        var filtre = me.down('#ptFiltre').query('button');
        me.filtre = 'TOUS';
        Ext.each(filtre, function (bt) {
            bt.toggle(bt.valeur === 'TOUS', true);
        });
        me.store.load({callback: function () {
                var i = me.store.findBy(function (r) {
                    return r.get('id') === x.bonId;
                });
                if (i < 0 && x.bon) {
                    i = me.store.findBy(function (r) {
                        return (r.get('bon') || '').toUpperCase() === String(x.bon).toUpperCase();
                    });
                }
                if (i < 0 && x.vente) {
                    i = me.store.findBy(function (r) {
                        return r.get('vente') === x.vente;
                    });
                }
                if (i < 0) {
                    me.message('Bon ' + Ext.String.htmlEncode(x.bon || '') + ' introuvable après la modification (période ou organisme changé ?).', false);
                    return;
                }
                me.grille.getSelectionModel().select(i);
                me.ouvrir(me.store.getAt(i), function () {
                    if (x.message) {
                        me.message(x.message, true);
                    }
                });
            }});
    },

    /* demande du 15/11 : vue de comparaison du releve (une ligne par ligne du releve, puis les bons absents du releve),
       avec les colonnes reconnues, modifiables avant de relancer le rapprochement */
    vueComparaison: function () {
        var me = this;
        me.storeComparaison = new Ext.data.Store({
            fields: ['statut', 'bonReleve', 'bon', 'matricule', 'date', {name: 'montantReleve', useNull: true},
                {name: 'part', useNull: true}, {name: 'ecart', useNull: true}, 'etat', 'id']
        });
        var colonne = function (champ, libelle) {
            return {xtype: 'combobox', itemId: 'ptCol-' + champ, fieldLabel: libelle, labelWidth: 70, width: 230, editable: false,
                queryMode: 'local', valueField: 'rang', displayField: 'nom',
                store: new Ext.data.Store({fields: ['rang', 'nom']})};
        };
        var nb = function (v) {
            return v === null || v === undefined ? '' : Ext.util.Format.number(v, '0,000').replace(/,/g, ' ');
        };
        var STATUTS = {APPARIE: ['apparié', '#1e7b34'], ECART: ['écart de montant', '#b45309'],
            ABSENT_CHEZ_NOUS: ['absent chez nous', '#b42318'], ABSENT_DU_RELEVE: ['absent du relevé', '#b42318']};
        return Ext.create('Ext.grid.Panel', {
            itemId: 'ptComparaison', store: me.storeComparaison, columnLines: true,
            dockedItems: [{
                    xtype: 'toolbar', dock: 'top', itemId: 'ptColonnes', items: [
                        {xtype: 'tbtext', text: '<b>Colonnes du relevé</b>'},
                        colonne('bon', 'N° de bon'), colonne('matricule', 'Matricule'), colonne('date', 'Date'), colonne('montant', 'Montant'),
                        {xtype: 'button', itemId: 'ptRapprocher', text: 'Relancer le rapprochement', handler: function (b) {
                                me.rapprocherReleve(b);
                            }}
                    ]
                }, {
                    xtype: 'toolbar', dock: 'top', items: [{xtype: 'component', itemId: 'ptApercu', html: ''}]
                }, {
                    xtype: 'toolbar', dock: 'top', items: [
                        {xtype: 'container', itemId: 'ptFiltreComp', layout: 'hbox', items: Ext.Array.map([['', 'Toutes'], ['ECART', 'Écarts'],
                                ['ABSENT_CHEZ_NOUS', 'Absents chez nous'], ['ABSENT_DU_RELEVE', 'Absents du relevé'], ['APPARIE', 'Appariés']], function (x) {
                                return {xtype: 'button', text: x[1], valeur: x[0], enableToggle: true, toggleGroup: 'ptFiltreComp' + me.id,
                                    allowDepress: false, pressed: x[0] === '', margin: '0 2 0 0', handler: function (b) {
                                        me.storeComparaison.clearFilter();
                                        if (b.valeur) {
                                            me.storeComparaison.filter('statut', b.valeur);
                                        }
                                    }};
                            })},
                        '->',
                        {xtype: 'tbtext', itemId: 'ptResumeComp', text: ''},
                        {xtype: 'button', text: '← Retour aux bons', handler: function () {
                                me.centre.getLayout().setActiveItem(me.grille);
                            }}
                    ]
                }],
            columns: [
                {text: 'Statut', dataIndex: 'statut', width: 130, renderer: function (v) {
                        var s = STATUTS[v] || [v, '#1e3a5f'];
                        return '<span style="color:' + s[1] + ';font-weight:bold">' + s[0] + '</span>';
                    }},
                {text: 'N° bon (relevé)', dataIndex: 'bonReleve', width: 120},
                {text: 'N° bon (chez nous)', dataIndex: 'bon', width: 120},
                {text: 'Matricule', dataIndex: 'matricule', width: 110},
                {text: 'Date', dataIndex: 'date', width: 90, renderer: function (v) {
                        var d = v ? Ext.Date.parse(String(v).substring(0, 10), 'Y-m-d') : null;
                        return d ? Ext.Date.format(d, 'd/m/Y') : (v || '');
                    }},
                {text: 'Montant relevé', dataIndex: 'montantReleve', width: 105, align: 'right', renderer: nb},
                {text: 'Part chez nous', dataIndex: 'part', width: 105, align: 'right', renderer: nb},
                {text: 'Écart', dataIndex: 'ecart', width: 80, align: 'right', renderer: function (v) {
                        return v ? '<b style="color:#b45309">' + (v > 0 ? '+' : '') + nb(v) + '</b>' : '';
                    }},
                {text: 'Pointage', dataIndex: 'etat', flex: 1, minWidth: 90, renderer: function (v) {
                        return v === 'A_POINTER' ? 'à pointer' : (v ? String(v).toLowerCase() : '');
                    }}
            ],
            listeners: {
                itemclick: function (v, rec) {
                    if (rec.get('id')) {
                        me.ouvrir(rec);
                    }
                }
            }
        });
    },

    parametres: function () {
        var me = this, tp = me.down('#ptOrganisme').getValue(), d = me.down('#ptDebut').getValue(), f = me.down('#ptFin').getValue();
        if (!tp || !d || !f) {
            return null;
        }
        return {tiersPayantId: tp, dtStart: Ext.Date.format(d, 'Y-m-d'), dtEnd: Ext.Date.format(f, 'Y-m-d')};
    },

    /* retour du 01/12 : parametres de la fiche d'un bon ; en groupe, l'organisme du bon (le groupe reste choisi) */
    parametresFiche: function (rec) {
        var me = this, p = me.parametres(), d = me.down('#ptDebut').getValue(), f = me.down('#ptFin').getValue();
        var tp = rec && rec.get ? rec.get('organismeId') : null;
        if (p || !me.enGroupe || !tp || !d || !f) {
            return p;
        }
        return {tiersPayantId: tp, dtStart: Ext.Date.format(d, 'Y-m-d'), dtEnd: Ext.Date.format(f, 'Y-m-d')};
    },

    /* plan du 19/11, point 11 : parametres de la liste : organisme, sinon groupe ; null si rien n'est choisi */
    parametresListe: function () {
        var me = this, p = me.parametres(), g = me.down('#ptGroupeFiltre').getValue(), d = me.down('#ptDebut').getValue(), f = me.down('#ptFin').getValue();
        if (p) {
            return p;
        }
        if (me.enGroupe && g && d && f) {
            return {groupeId: g, dtStart: Ext.Date.format(d, 'Y-m-d'), dtEnd: Ext.Date.format(f, 'Y-m-d')};
        }
        return null;
    },

    reloadGrid: function () {
        this.recharger();
    },

    /* plan du 19/11, point 11 : avant, sans organisme, « Actualiser » ne faisait rien et ne disait rien */
    recharger: function () {
        var me = this, org = me.down('#ptOrganisme'), d = me.down('#ptDebut').getValue(), f = me.down('#ptFin').getValue();
        var dire = function (t) {
            me.message(t, false);
            me.down('#ptBarreCompteurs').show();
            me.down('#ptCompteurs').update('<b style="color:#b42318">' + t + '</b>');
        };
        if (!d || !f) {
            dire('Saisissez une période valide (jj/mm/aaaa).');
            return;
        }
        if (f < d) {
            dire('Période : la date de fin précède la date de début.');
            return;
        }
        if (!me.parametresListe()) {
            /* retour du 05/12 : pas de ligne de compteurs pour le dire ; le champ de l'organisme bat */
            org.markInvalid('Choisissez un organisme ou un groupe');
            me.message('Choisissez un organisme ou un groupe.', false);
            me.guiderChoix(true);
            return;
        }
        org.clearInvalid();
        me.message('', true);
        me.store.load();
    },

    /* retour du 05/12 : tant qu'aucun organisme ni groupe n'est choisi, le champ de l'organisme bat (comme a la vente) ;
       « force » : le faire battre quelques secondes meme en groupe (Excel ou PDF demandes, qui sont par organisme) */
    guiderChoix: function (force) {
        var me = this, org = me.down('#ptOrganisme'), grp = me.down('#ptGroupeFiltre');
        if (!org || !grp) {
            return;
        }
        if (!org.getValue() && (force || !grp.getValue())) {
            org.addCls('pt-a-choisir');
        } else {
            org.removeCls('pt-a-choisir');
        }
        clearTimeout(me.minuteurGuide);
        if (force) {
            me.minuteurGuide = setTimeout(function () {
                if (!me.isDestroyed && !me.destroyed) {
                    me.guiderChoix(false);
                }
            }, 4000);
        }
    },

    /* retour du 05/12 : Excel et PDF des anomalies sont faits par organisme ; sans organisme (ou en groupe), le bouton
       le dit lui-meme au clic et le champ de l'organisme bat (avant : boutons grises en groupe, sans reaction visible) */
    organismeRequis: function (quoi, bouton) {
        var me = this, t = me.enGroupe ? quoi + ' : par organisme, choisissez-en un' : 'Choisissez d\'abord un organisme';
        if (bouton && window.PrestigeChargement) {
            PrestigeChargement.occuper(bouton, quoi)(t, false);
        }
        me.message(t + '.', false);
        me.guiderChoix(true);
    },

    /* plan du 19/11, point 11 : liste d'un groupe : bandeau par organisme ; actions propres a un organisme grisees */
    modeGroupe: function (actif) {
        var me = this;
        me.enGroupe = !!actif;
        if (actif) {
            me.down('#ptOrganisme').clearValue();
            me.store.group('organisme');
            me.groupement.enable();
        } else {
            me.down('#ptGroupeFiltre').clearValue();
            me.store.clearGrouping();
            me.groupement.disable();
        }
        /* retour du 05/12 : Excel et PDF restent cliquables en groupe ; ils disent au clic qu'il faut un organisme */
        Ext.each(['#ptAnnonces', '#ptAnnoncesOk', '#ptReleve', '#ptDelai', '#ptDelaiOk', '#ptScan'], function (id) {
            var c = me.down(id);
            if (c) {
                c.setDisabled(!!actif);
            }
        });
        if (actif) {
            me.down('#ptDelaiGroupe').setDisabled(true);
            me.down('#ptGroupe').setText('');
        }
    },

    /* clic sur un bon de la liste d'un groupe : son organisme est choisi, sa fiche s'ouvre */
    basculerOrganisme: function (rec) {
        var me = this, d = me.down('#ptDebut').getValue(), f = me.down('#ptFin').getValue();
        me.modeGroupe(false);
        me.reprendre({tiersPayantId: rec.get('organismeId'), organisme: rec.get('organisme'), dtStart: Ext.Date.format(d, 'Y-m-d'),
            dtEnd: Ext.Date.format(f, 'Y-m-d'), bonId: rec.get('id'), bon: rec.get('bon'), vente: rec.get('vente')});
    },

    compteurs: function (c) {
        var me = this, t = function (val, lib, cls) {
            return '<div class="pt-tuile ' + (cls || '') + '"><b>' + val + '</b><span>' + lib + '</span></div>';
        }, nb = function (v) {
            return Ext.util.Format.number(v, '0,000').replace(/,/g, ' ');
        };
        var ecart = c.ecart === null ? '' : (c.ecart > 0 ? '+' : '') + c.ecart;
        me.down('#ptCompteurs').update('<div class="pt-tuiles">' + t(c.enBase, 'Bons en base')
                + t(c.annonces === null ? '—' : c.annonces, 'Annoncés' + (c.annonces === null ? '' : ' · écart ' + ecart), c.ecart ? 'pt-rouge' : '')
                + t(c.pointes, 'Pointés') + t(c.aPointer, 'À pointer') + t(c.conformes, 'Conformes', 'pt-vert')
                + t(c.anomalies, 'Anomalies', c.anomalies ? 'pt-rouge' : '') + t(c.alertes, 'Alertes auto', c.alertes ? 'pt-rouge' : '')
                + t(nb(c.montant), 'Montant attendu') + '</div>');
        var a = me.down('#ptAnnonces');
        if (!a.hasFocus) {
            a.setValue(c.annonces);
        }
        me.dernierCompteurs = c;
    },

    chargerDelais: function () {
        var me = this, tp = me.down('#ptOrganisme').getValue();
        Ext.Ajax.request({url: '../api/v1/pointage-bons/delais', method: 'GET', params: {tiersPayantId: tp},
            callback: function (o, ok, r) {
                var d = ok ? Ext.decode(r.responseText, true) : null;
                if (!d || !d.success) {
                    return;
                }
                me.down('#ptDelai').setValue(d.organisme);
                var g = me.down('#ptDelaiGroupe');
                g.setValue(d.delaiGroupe);
                g.setDisabled(!d.groupeId);
                me.groupeId = d.groupeId;
                me.down('#ptGroupe').setText(d.groupeId ? '(groupe ' + Ext.String.htmlEncode(d.groupe) + ')' : '(sans groupe)');
            }});
    },

    enregistrerDelais: function (b) {
        var me = this, tp = me.down('#ptOrganisme').getValue();
        if (!tp) {
            me.message('Choisissez un organisme.', false);
            return;
        }
        var org = me.down('#ptDelai').getValue(), gr = me.down('#ptDelaiGroupe').getValue();
        var texte = 'Confirmer : organisme ' + (org === null ? 'sans délai' : org + ' j') + (me.groupeId ? ', groupe ' + (gr === null ? 'sans délai' : gr + ' j') : '') + ' ?';
        PrestigeConfirmation.bouton(b, texte, function () {
            var fin = PrestigeChargement.occuper(b, 'Enregistrement');
            var corps = {tiersPayantId: tp, organisme: org};
            if (me.groupeId) {
                corps.groupe = gr;
            }
            Ext.Ajax.request({url: '../api/v1/pointage-bons/delais', method: 'POST', jsonData: corps,
                callback: function (o, ok, r) {
                    var d = Ext.decode(r.responseText, true);
                    if (!d || !d.success) {
                        fin((d && d.msg) || 'Échec', false);
                        return;
                    }
                    fin('Délai enregistré', true);
                    me.recharger();
                }});
        });
    },

    enregistrerAnnonces: function (b) {
        var me = this, p = me.parametres();
        if (!p) {
            me.message('Choisissez un organisme et une période.', false);
            return;
        }
        var n = me.down('#ptAnnonces').getValue();
        PrestigeConfirmation.bouton(b, 'Confirmer : ' + (n === null ? 'effacer le nombre annoncé' : n + ' bon(s) annoncé(s)') + ' ?', function () {
            var fin = PrestigeChargement.occuper(b, 'Enregistrement');
            Ext.Ajax.request({url: '../api/v1/pointage-bons/annonces', method: 'POST', jsonData: Ext.apply({nombre: n}, p),
                callback: function (o, ok, r) {
                    var d = Ext.decode(r.responseText, true);
                    if (!d || !d.success) {
                        fin((d && d.msg) || 'Échec', false);
                        return;
                    }
                    fin('Enregistré', true);
                    me.recharger();
                }});
        });
    },

    importerReleve: function (b) {
        var me = this, p = me.parametres();
        if (!p) {
            me.message('Choisissez un organisme et une période avant d\'importer le relevé.', false);
            return;
        }
        var input = document.createElement('input');
        input.type = 'file';
        input.accept = '.xlsx,.xls,.csv,.txt,.pdf';
        input.style.display = 'none';
        input.className = 'pt-fichier-releve';
        document.body.appendChild(input);
        input.addEventListener('change', function () {
            var f = input.files && input.files[0];
            document.body.removeChild(input);
            if (!f) {
                return;
            }
            /* demande du 15/11 : 1) colonnes reconnues et apercu (rien n'est ecrit), 2) rapprochement avec ces colonnes,
               modifiables ensuite dans la vue de comparaison */
            var fin = PrestigeChargement.occuper(b, 'Lecture du relevé');
            fetch('../api/v1/pointage-bons/releve/analyse', {method: 'POST', credentials: 'same-origin',
                headers: {'Content-Type': 'application/octet-stream'}, body: f}).then(function (r) {
                return r.json();
            }).then(function (d) {
                if (!d || !d.success) {
                    fin((d && d.msg) || 'Relevé illisible', false);
                    return;
                }
                fin(d.lignes + ' ligne(s) lue(s) (' + d.format + ')', true);
                me.fichierReleve = f;
                me.afficherAnalyse(d);
                if (me.colonnesSuffisantes()) {
                    me.rapprocherReleve(me.down('#ptRapprocher'));
                } else {
                    me.storeComparaison.removeAll();
                    me.message('Colonnes non reconnues : choisissez-les au-dessus du tableau, puis « Relancer le rapprochement ».', false);
                }
            })['catch'](function () {
                fin('Le serveur ne répond pas', false);
            });
        });
        input.click();
    },

    /* Colonnes reconnues (modifiables) et apercu des premieres lignes du releve, colonnes choisies surlignees */
    afficherAnalyse: function (d) {
        var me = this, e = Ext.String.htmlEncode, choix = [{rang: -1, nom: '— aucune —'}];
        me.analyseReleve = d;
        Ext.each(d.entetes, function (t, i) {
            choix.push({rang: i, nom: (i + 1) + ' · ' + (t || 'Colonne ' + (i + 1))});
        });
        Ext.each(['bon', 'matricule', 'date', 'montant'], function (c) {
            var cb = me.down('#ptCol-' + c);
            cb.getStore().loadData(choix);
            cb.setValue(d.colonnes[c] === undefined ? -1 : d.colonnes[c]);
            if (!cb.surveille) {
                cb.surveille = true;
                cb.on('select', function () {
                    me.majApercu();
                });
            }
        });
        me.down('#ptVoirComparaison').show();
        me.centre.getLayout().setActiveItem(me.comparaison);
        me.majApercu();
    },

    colonnesChoisies: function () {
        var me = this, r = {};
        Ext.each(['bon', 'matricule', 'date', 'montant'], function (c) {
            var v = me.down('#ptCol-' + c).getValue();
            r[c] = v === null || v === undefined ? -1 : v;
        });
        return r;
    },

    colonnesSuffisantes: function () {
        var c = this.colonnesChoisies();
        return c.bon >= 0 || (c.matricule >= 0 && c.date >= 0 && c.montant >= 0);
    },

    majApercu: function () {
        var me = this, d = me.analyseReleve, e = Ext.String.htmlEncode;
        if (!d) {
            return;
        }
        var c = me.colonnesChoisies(), role = {};
        role[c.bon] = 'N° de bon';
        role[c.matricule] = 'Matricule';
        role[c.date] = 'Date';
        role[c.montant] = 'Montant';
        var tete = Ext.Array.map(d.entetes, function (t, i) {
            return '<th class="' + (role[i] ? 'pt-col-choisie' : '') + '">' + e(t || '') + (role[i] ? '<br><i>' + role[i] + '</i>' : '') + '</th>';
        }).join('');
        var corps = Ext.Array.map(d.apercu, function (l) {
            return '<tr>' + Ext.Array.map(d.entetes, function (t, i) {
                return '<td class="' + (role[i] ? 'pt-col-choisie' : '') + '">' + e(l[i] === null || l[i] === undefined ? '' : String(l[i])) + '</td>';
            }).join('') + '</tr>';
        }).join('');
        me.down('#ptApercu').update('<div style="max-height:170px;overflow:auto"><table class="pt-apercu"><tr>' + tete + '</tr>' + corps + '</table></div>');
        me.down('#ptRapprocher').setDisabled(!me.colonnesSuffisantes());
    },

    rapprocherReleve: function (b) {
        var me = this, p = me.parametres();
        if (!p || !me.fichierReleve) {
            me.message('Choisissez un organisme et une période, puis importez le relevé.', false);
            return;
        }
        if (!me.colonnesSuffisantes()) {
            me.message('Choisissez la colonne du n° de bon, ou à défaut celles du matricule, de la date et du montant.', false);
            return;
        }
        var c = me.colonnesChoisies();
        var q = Ext.apply({cBon: c.bon, cMatricule: c.matricule, cDate: c.date, cMontant: c.montant}, p);
        var fin = PrestigeChargement.occuper(b, 'Rapprochement');
        fetch('../api/v1/pointage-bons/releve?' + Ext.Object.toQueryString(q), {method: 'POST', credentials: 'same-origin',
            headers: {'Content-Type': 'application/octet-stream'}, body: me.fichierReleve}).then(function (r) {
            return r.json();
        }).then(function (d) {
            if (!d || !d.success) {
                fin((d && d.msg) || 'Relevé illisible', false);
                return;
            }
            fin(d.lignesReleve + ' ligne(s), ' + d.apparies + ' appariée(s)', true);
            me.afficherRapprochement(d);
            me.recharger();
        })['catch'](function () {
            fin('Le serveur ne répond pas', false);
        });
    },

    afficherRapprochement: function (d) {
        var me = this;
        me.storeComparaison.clearFilter();
        me.storeComparaison.loadData(d.comparaison || []);
        Ext.each(me.down('#ptFiltreComp').query('button'), function (bt) {
            bt.toggle(bt.valeur === '', true);
        });
        me.down('#ptResumeComp').setText(d.lignesReleve + ' ligne(s) au relevé · ' + d.apparies + ' appariée(s) · '
                + d.ecarts.length + ' écart(s) · ' + d.absentsChezNous.length + ' absent(s) chez nous · ' + d.absentsChezLui.length + ' absent(s) du relevé');
        me.down('#ptVoirComparaison').show();
        me.centre.getLayout().setActiveItem(me.comparaison);
        me.afficherResumeRapprochement(d);
    },

    afficherResumeRapprochement: function (d) {
        var me = this, liste = function (a, f) {
            return a.length ? '<ul style="margin:2px 0 6px 18px">' + Ext.Array.map(a.slice(0, 50), f).join('') + (a.length > 50 ? '<li>…</li>' : '') + '</ul>' : ' aucun<br>';
        }, e = Ext.String.htmlEncode;
        me.fiche = null;
        me.majBoutons();
        me.panneau.setTitle('Relevé de l\'organisme');
        me.panneau.update('<div class="pt-rapprochement"><b>' + d.lignesReleve + '</b> ligne(s) au relevé, <b>' + d.apparies + '</b> appariée(s).<br><br>'
                + '<b style="color:#b42318">Chez l\'organisme, absents chez nous (' + d.absentsChezNous.length + ') :</b>' + liste(d.absentsChezNous, function (x) {
            return '<li>' + e(x.bon || '(sans n°)') + ' · ' + e(x.matricule || '') + ' · ' + e(x.date || '') + ' · ' + (x.montant === null ? '' : x.montant) + '</li>';
        }) + '<b style="color:#b42318">Chez nous, absents du relevé (' + d.absentsChezLui.length + ') :</b>' + liste(d.absentsChezLui, function (x) {
            return '<li>' + e(x.bon || '(sans n°)') + ' · ' + x.part + '</li>';
        }) + '<b style="color:#b45309">Écarts de montant (' + d.ecarts.length + ') :</b>' + liste(d.ecarts, function (x) {
            return '<li>' + e(x.bon) + ' : chez nous ' + x.chezNous + ', relevé ' + x.chezLui + ' (écart ' + x.ecart + ')</li>';
        }) + '</div>');
    },

    /** Retour du 06/12 : F3 : curseur dans le champ de recherche, texte selectionne. */
    allerRecherche: function () {
        var champ = this.down('#ptScan');
        if (champ && !champ.isDisabled()) {
            champ.focus(true);
            champ.selectText();
        }
    },

    /*
     * N° de bon lu ou tape, ou (retour du 06/12) une partie du nom du client. N° exact : la fiche du bon s'ouvre (comme
     * avant). Sinon, bons dont le n°, le matricule ou le nom de l'assure ou de l'ayant droit contient le texte : un seul,
     * sa fiche s'ouvre ; plusieurs, la liste ne montre qu'eux (champ vide + Entree : toute la liste revient).
     */
    scanner: function (valeur) {
        var me = this, v = (valeur || '').trim();
        if (!v) {
            if (me.recherche) {
                me.recherche = null;
                me.recharger();
            }
            return;
        }
        var p = me.parametres();
        if (!p) {
            me.message('Choisissez un organisme et une période.', false);
            return;
        }
        var trouve = me.store.findBy(function (r) {
            return (r.get('bon') || '').toUpperCase() === v.toUpperCase();
        });
        if (trouve >= 0) {
            me.grille.getSelectionModel().select(trouve);
            me.ouvrir(me.store.getAt(trouve));
            return;
        }
        // hors du filtre en cours : recherche sur tous les bons de la periode
        Ext.Ajax.request({url: '../api/v1/pointage-bons/liste', method: 'GET', params: Ext.apply({filtre: 'TOUS', search: v}, p),
            callback: function (o, ok, r) {
                var d = ok ? Ext.decode(r.responseText, true) : null;
                var bon = d && d.success ? Ext.Array.findBy(d.data, function (x) {
                    return (x.bon || '').toUpperCase() === v.toUpperCase();
                }) : null;
                var trouves = d && d.success && Ext.isArray(d.data) ? d.data : [];
                if (!bon && trouves.length === 1) {
                    bon = trouves[0];
                }
                if (!bon && trouves.length > 1) {
                    /* plusieurs bons (nom du client) : la liste ne montre qu'eux, tous etats confondus */
                    me.filtre = 'TOUS';
                    me.recherche = {texte: v, cle: Ext.encode(me.parametresListe())};
                    Ext.each(me.query('#ptFiltre button'), function (b) {
                        b.toggle(b.valeur === 'TOUS', true);
                    });
                    me.centre.getLayout().setActiveItem(me.grille);
                    me.store.load({callback: function () {
                            me.message(trouves.length + ' bons pour « ' + Ext.String.htmlEncode(v) + ' » : choisissez-en un (champ vide + Entrée : toute la liste).', true);
                        }});
                    return;
                }
                if (!bon) {
                    me.message('Aucun bon pour « ' + Ext.String.htmlEncode(v) + ' » (n° de bon ou nom du client) pour cet organisme et cette période.', false);
                    me.down('#ptScan').focus(true);
                    return;
                }
                me.ouvrir({get: function (k) {
                        return bon[k];
                    }});
            }});
    },

    ouvrir: function (rec, apres) {
        var me = this, p = me.parametresFiche(rec);
        me.ficheParametres = p;
        Ext.Ajax.request({url: '../api/v1/pointage-bons/fiche', method: 'GET', params: Ext.apply({id: rec.get('id')}, p),
            callback: function (o, ok, r) {
                var d = ok ? Ext.decode(r.responseText, true) : null;
                if (!d || !d.success) {
                    me.message((d && d.msg) || 'Fiche indisponible.', false);
                    return;
                }
                me.fiche = d;
                me.blocChoisi = null;
                me.afficherFiche();
                me.majBoutons();
                me.message('', true);
                me.down('#ptScan').setValue('');
                me.focusFiche();
                if (apres) {
                    apres();
                }
            }});
    },

    afficherFiche: function () {
        var me = this, b = me.fiche.bon, e = Ext.String.htmlEncode, html = [];
        var lib = {OK: '✓ auto', INFO: 'à comparer', ALERTE: '⚠ alerte'};
        me.panneau.setTitle('Bon ' + e(b.bon || '(sans n°)') + ' · vente ' + e(b.refVente) + ' · ' + (b.etat === 'A_POINTER' ? 'à pointer' : b.etat.toLowerCase()));
        Ext.Array.each(b.alertesBon || [], function (a) {
            html.push('<div class="pt-bloc pt-ALERTE"><span class="pt-tete">N° de bon</span><span class="pt-etat">⚠ alerte</span><div>' + e(a) + '</div></div>');
        });
        Ext.Array.each(b.controles, function (c) {
            var detail = e(c.texte);
            if (c.bloc === 1) {
                detail = e(b.assure) + ' · ' + detail;
            } else if (c.bloc === 2 && b.ayantDroit) {
                detail = e(b.ayantDroit) + ' · ' + detail;
            } else if (c.bloc === 4 && me.fiche.ticket && me.fiche.ticket.length) {
                /* demande du 15/11 : les lignes comme sur le ticket (prix de reference, taux et part de chaque ligne) */
                detail += '<div class="pt-ticket">' + Ext.Array.map(me.fiche.ticket, function (x) {
                    return '<div class="pt-art"><div class="pt-art-l"><span>' + e(x.designation) + '</span><b>' + e(x.montant) + '</b></div>'
                            + '<div class="pt-art-d">' + e(x.detail) + (x.lot ? ' · lot ' + e(x.lot) : '') + '</div>'
                            + Ext.Array.map(x.lignes || [], function (l) {
                                return '<div class="pt-art-t">' + e(l) + '</div>';
                            }).join('') + '</div>';
                }).join('') + '</div>';
            } else if (c.bloc === 4) {
                detail += '<br>' + Ext.Array.map(me.fiche.produits, function (x) {
                    return e(x.produit) + ' × ' + x.quantite + ' à ' + x.prix + (x.prix !== x.prixFiche ? ' <span style="color:#b45309">(fiche ' + x.prixFiche + ')</span>' : '');
                }).join('<br>');
            }
            html.push('<div class="pt-bloc pt-' + c.niveau + (me.blocChoisi === c.bloc ? ' pt-choisi' : '') + '" data-bloc="' + c.bloc + '">'
                    + '<span class="pt-tete">' + c.bloc + ' · ' + me.BLOCS[c.bloc - 1] + '</span><span class="pt-etat">' + lib[c.niveau] + '</span><div>' + detail + '</div></div>');
        });
        if (b.resultat) {
            html.push('<div style="color:#4a5868;font-size:11px">Déjà pointé ' + (b.resultat === 'CONFORME' ? 'conforme' : b.resultat === 'ABSENT' ? 'absent du papier' : 'anomalie (bloc ' + b.blocAnomalie + ')')
                    + (b.motif ? ' : ' + e(b.motif) : '') + ' par ' + e(b.pointePar || '?') + (b.modifieDepuis ? ' — <b style="color:#b45309">bon modifié depuis : à repointer</b>' : '') + '</div>');
        }
        me.panneau.update('<div class="pt-fiche-corps" tabindex="0" style="outline:none">'
                + '<div style="color:#4a5868;margin-bottom:6px">Comparez avec le papier ; Entrée = tout conforme, 1 … 6 = bloc faux, A = absent du papier, ↑ ↓ = bon précédent / suivant</div>'
                + html.join('') + '</div>');
        var corps = me.panneau.body.dom.querySelector('.pt-fiche-corps');
        corps.addEventListener('keydown', function (ev) {
            me.touche(ev);
        });
    },

    /** Ecart maximal entre deux caracteres d'une lecture de code-barres (un lecteur tape en quelques millisecondes). */
    RAFALE_MS: 50,

    /*
     * Clavier de la fiche : Entree = conforme (ou anomalie si un bloc est choisi), 1 a 6 = bloc faux, A = absent,
     * Echap = n° de bon ; retour du 05/12 : fleches haut / bas = bon precedent / suivant de la liste.
     * Depuis que la fiche du bon suivant s'ouvre seule (05/12), une lecture de code-barres peut arriver ici : une rafale
     * de caracteres (moins de RAFALE_MS entre deux) n'est pas une suite de touches 1 a 6 ou A, c'est un n° de bon,
     * cherche comme dans le champ de lecture. Une touche seule est appliquee apres ce court delai.
     */
    touche: function (ev) {
        var me = this, k = ev.key, t = Date.now(), r = me.rafale;
        if (ev.ctrlKey || ev.altKey || ev.metaKey) {
            return;
        }
        if (k === 'ArrowDown' || k === 'ArrowUp') {
            ev.preventDefault();
            me.voisin(k === 'ArrowDown' ? 1 : -1);
            return;
        }
        if (k === 'Escape') {
            me.down('#ptScan').focus(true);
            return;
        }
        if (k === 'Enter') {
            ev.preventDefault();
            if (r) {
                clearTimeout(r.minuteur);
                me.rafale = null;
                if (r.texte.length > 1) {
                    me.down('#ptScan').setValue(r.texte);
                    me.scanner(r.texte);
                    return;
                }
                me.appliquerTouche(r.texte);
                return;
            }
            me.pointer(me.blocChoisi ? 'ANOMALIE' : 'CONFORME');
            return;
        }
        if (!k || k.length !== 1) {
            return;
        }
        ev.preventDefault();
        if (r && t - r.t < me.RAFALE_MS) {
            r.texte += k;
            r.t = t;
            clearTimeout(r.minuteur);
        } else {
            if (r) {
                clearTimeout(r.minuteur);
                me.appliquerTouche(r.texte);
            }
            r = me.rafale = {texte: k, t: t};
        }
        r.minuteur = setTimeout(function () {
            if (me.rafale !== r) {
                return;
            }
            me.rafale = null;
            if (r.texte.length === 1) {
                me.appliquerTouche(r.texte);
            } else {
                /* lecture sans Entree finale : le n° est pose dans le champ de lecture, Entree le cherche */
                var champ = me.down('#ptScan');
                champ.setValue(r.texte);
                champ.focus(false);
            }
        }, me.RAFALE_MS + 10);
    },

    appliquerTouche: function (k) {
        var me = this;
        if (!me.fiche) {
            return;
        }
        if (/^[1-6]$/.test(k)) {
            me.choisirBloc(parseInt(k, 10));
        } else if (k === 'a' || k === 'A') {
            me.pointer('ABSENT');
        }
    },

    /* retour du 05/12 : bon precedent (-1) ou suivant (+1) dans l'ordre de la liste affichee */
    voisin: function (sens) {
        var me = this, b = me.fiche && me.fiche.bon;
        if (!b) {
            return;
        }
        var i = me.store.findBy(function (x) {
            return x.get('id') === b.id;
        });
        if (i < 0) {
            me.message('Ce bon n\'est pas dans la liste affichée (filtre en cours).', false);
            return;
        }
        var j = i + sens;
        if (j < 0 || j >= me.store.getCount()) {
            me.message(sens > 0 ? 'Dernier bon de la liste.' : 'Premier bon de la liste.', true);
            return;
        }
        me.ouvrirLigne(j);
    },

    /* ouvre la fiche de la ligne j de la liste, la selectionne et la fait voir */
    ouvrirLigne: function (j, apres) {
        var me = this, n = me.grille.getView().getNode(j);
        me.grille.getSelectionModel().select(j);
        if (n && n.scrollIntoView) {
            n.scrollIntoView({block: 'nearest'});
        }
        me.ouvrir(me.store.getAt(j), apres);
    },

    focusFiche: function () {
        var c = this.panneau.body.dom.querySelector('.pt-fiche-corps');
        if (c) {
            c.focus();
        }
    },

    choisirBloc: function (n) {
        var me = this;
        me.blocChoisi = me.blocChoisi === n ? null : n;
        me.afficherFiche();
        me.majBoutons();
        if (me.blocChoisi) {
            me.down('#ptMotif').focus(true);
            me.message('Bloc ' + n + ' · ' + me.BLOCS[n - 1] + ' marqué faux : motif court puis Entrée.', true);
        } else {
            me.focusFiche();
        }
    },

    majBoutons: function () {
        var me = this, ouvert = !!me.fiche;
        me.down('#ptConforme').setDisabled(!ouvert);
        me.down('#ptAbsent').setDisabled(!ouvert);
        me.down('#ptAnomalie').setDisabled(!ouvert);
        var droits = (me.fiche && me.fiche.droits) || {};
        var bc = me.down('#ptModifClient'), bv = me.down('#ptModifVente');
        bc.setDisabled(!ouvert || !droits.clientTp);
        bv.setDisabled(!ouvert || !droits.vente);
        bc.setTooltip(ouvert && !droits.clientTp ? 'Droit requis : modifier les infos client d\'une vente terminée'
                : 'Assuré, ayant droit, organisme, taux, n° de bon (même fenêtre que « Ventes terminées »)');
        bv.setTooltip(ouvert && !droits.vente ? 'Droit requis : modification de vente'
                : 'Même modification que « Ventes terminées » : motif, puis écran de vente ; retour ici ensuite');
        var m = me.down('#ptMotif');
        m.setDisabled(!ouvert || !me.blocChoisi);
        if (!me.blocChoisi) {
            m.setValue('');
        }
    },

    message: function (t, ok) {
        this.down('#ptMessage').setText(t ? '<span style="color:' + (ok ? '#1e3a5f' : '#b42318') + ';font-weight:bold">' + t + '</span>' : '');
    },

    pointer: function (resultat) {
        var me = this;
        if (!me.fiche || me.envoiEnCours) {
            return;
        }
        if (resultat === 'ANOMALIE' && !me.blocChoisi) {
            me.message('Choisissez d\'abord le bloc faux : touche 1 à 6.', false);
            return;
        }
        var b = me.fiche.bon, rang = me.store.findBy(function (x) {
            return x.get('id') === b.id;
        });
        me.envoiEnCours = true;
        Ext.Ajax.request({url: '../api/v1/pointage-bons/pointer', method: 'POST',
            jsonData: {id: b.id, resultat: resultat, bloc: resultat === 'ANOMALIE' ? me.blocChoisi : null, motif: resultat === 'ANOMALIE' ? me.down('#ptMotif').getValue() : null},
            callback: function (o, ok, r) {
                me.envoiEnCours = false;
                var d = Ext.decode(r.responseText, true);
                if (!d || !d.success) {
                    me.message((d && d.msg) || 'Le pointage n\'a pas été enregistré : réessayez.', false);
                    return;
                }
                var fait = 'Bon ' + Ext.String.htmlEncode(b.bon || '') + ' : ' + (resultat === 'CONFORME' ? 'conforme' : resultat === 'ABSENT' ? 'absent du papier' : 'anomalie (bloc ' + me.blocChoisi + ')') + ' ✓';
                me.message(fait, true);
                me.fiche = null;
                me.blocChoisi = null;
                me.majBoutons();
                me.panneau.setTitle('Fiche de contrôle');
                me.panneau.update('<div style="color:#4a5868">Ouverture du bon suivant…</div>');
                /*
                 * retour du 05/12 : apres Conforme, Anomalie ou Absent, la fiche du bon suivant de la liste s'ouvre
                 * (avant : retour au champ de lecture). Avec le filtre « A pointer », le bon pointe sort de la liste :
                 * le suivant prend sa place. Bon ouvert par lecture hors de la liste, ou dernier bon : retour au champ.
                 */
                me.store.load({callback: function () {
                        var j = me.store.findBy(function (x) {
                            return x.get('id') === b.id;
                        }), suivant = j >= 0 ? j + 1 : rang;
                        if (rang >= 0 && suivant < me.store.getCount()) {
                            me.ouvrirLigne(suivant, function () {
                                me.message(fait + ' — bon suivant ouvert', true);
                            });
                            return;
                        }
                        me.panneau.update('<div style="color:#4a5868">' + (rang >= 0 ? 'Plus de bon à la suite dans la liste. ' : '')
                                + 'Scannez ou tapez un n° de bon, ou cliquez une ligne.</div>');
                        me.down('#ptScan').focus(true);
                    }});
            }});
    },

    pdf: function (b) {
        var me = this, p = me.parametres();
        if (!p) {
            me.organismeRequis('PDF des anomalies', b);
            return;
        }
        var fin = PrestigeChargement.occuper(b, 'PDF');
        Ext.Ajax.request({url: '../api/v1/pointage-bons/pdf', method: 'GET', params: p,
            callback: function (o, ok, r) {
                var d = ok ? Ext.decode(r.responseText, true) : null;
                if (!d || !d.success || !d.url) {
                    fin((d && d.msg) || 'Impression impossible', false);
                    return;
                }
                fin(d.lignes + ' anomalie(s)', true);
                window.open('..' + d.url, '_blank');
            }});
    }
});
