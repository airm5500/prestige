/* global Ext */

/*
 * RESSOURCES HUMAINES (plan d'octobre, section 3, lot L11a). Quatre onglets :
 *  - Planning de la semaine : une case par employe et par jour (travail, garde, repos ; debut, fin, pause), total des
 *    heures prevues, absences validees rappelees, copie de la semaine precedente ;
 *  - Conges et absences : calendrier du mois (couleur par type, demande en clair, valide en plein) et liste des
 *    demandes a valider / refuser (droit P_RH_VALIDER_CONGE) ;
 *  - Employes : matricule et badge uniques, lien facultatif vers un utilisateur du logiciel ;
 *  - Connexions : connexion / deconnexion de chaque utilisateur (poste, adresse, duree) ;
 *  - (L11b) Presence du jour : pointages, entree, sortie, presence, retard, heures sup., anomalies ; pointage manuel ;
 *  - (L11b) Pointages : import de la pointeuse en trois etapes (lecture, controle, enregistrement) selon le modele de la
 *    marque, modeles, historique des imports ;
 *  - (L11b) Tableau : retards, absences, heures supplementaires sur une periode, Excel et PDF (dans l'onglet).
 * Les fenetres sont des fenetres de saisie (aucune edition en pop-up).
 */
Ext.define('testextjs.view.rh.RhManager', {
    extend: 'Ext.tab.Panel',
    xtype: 'rhmanager',
    id: 'rhmanagerID',
    title: 'Ressources humaines',
    frame: true,
    width: '98%',
    height: 640,
    cls: 'rh',

    JOURS: ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'],
    TYPES_PLANNING: {TRAVAIL: ['Travail', '#2e86c1'], GARDE: ['Garde', '#8e44ad'], REPOS: ['Repos', '#7f8c8d']},
    TYPES_ABSENCE: {CONGE: ['Congé', '#27ae60'], PERMISSION: ['Permission', '#16a085'], REPOS: ['Repos', '#7f8c8d'], MALADIE: ['Maladie', '#e67e22'], AUTRE: ['Autre', '#2c3e50']},
    STATUTS: {DEMANDE: ['Demandée', '#b9770e'], VALIDE: ['Validée', '#1e8449'], REFUSE: ['Refusée', '#c0392b']},

    initComponent: function () {
        var me = this;
        me.lundi = me.lundiDe(new Date());
        me.mois = Ext.Date.getFirstDateOfMonth(new Date());
        me.items = [me.ongletPlanning(), me.ongletPresence(), me.ongletAbsences(), me.ongletPointages(), me.ongletTableau(),
            me.ongletEmployes(), me.ongletBadges(), me.ongletConnexions(), me.ongletMobile(), me.ongletBornes()];
        me.callParent(arguments);
        me.on('afterrender', function () {
            me.appel('GET', '../api/v1/rh/droits', null, function (r) {
                me.peutValider = !!r.valider;
                /* retours du 07/10 : les utilisateurs actifs du logiciel deviennent des employes rattaches, sans
                   ressaisie (rien n'est fait quand tout est deja rattache) */
                me.appel('POST', '../api/v1/rh/employes/synchroniser', null, function () {
                    me.chargerPlanning();
                });
            });
        });
        me.on('tabchange', function (p, t) {
            if (t.itemId === 'ongletAbsences') {
                me.chargerAbsences();
            } else if (t.itemId === 'ongletEmployes') {
                me.down('#ongletEmployes').getStore().load();
            } else if (t.itemId === 'ongletBadges') {
                me.chargerBadges();
            } else if (t.itemId === 'ongletConnexions') {
                me.down('#ongletConnexions').getStore().load();
            } else if (t.itemId === 'ongletPlanning') {
                me.chargerPlanning();
            } else if (t.itemId === 'ongletPresence') {
                me.chargerPresence();
            } else if (t.itemId === 'ongletPointages') {
                me.chargerModeles();
                me.down('#grilleLots').getStore().load();
            } else if (t.itemId === 'ongletTableau') {
                me.chargerTableau();
            } else if (t.itemId === 'ongletBornes') {
                me.down('#ongletBornes').getStore().load();
            }
            /* QR du pointage mobile : rafraichi seulement quand l'onglet est visible */
            if (t.itemId === 'ongletMobile') {
                me.demarrerQr();
                me.down('#grilleTerminaux').getStore().load();
            } else {
                me.arreterQr();
            }
        });
    },

    /* ------------------------------------------------------------------ outils */

    lundiDe: function (d) {
        var j = Ext.Date.clearTime(d, true), n = (j.getDay() + 6) % 7;
        return Ext.Date.add(j, Ext.Date.DAY, -n);
    },
    iso: function (d) {
        return Ext.Date.format(d, 'Y-m-d');
    },
    fr: function (s) {
        return s ? s.split('-').reverse().join('/') : '';
    },
    heures: function (m) {
        m = Number(m) || 0;
        return Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + Ext.String.leftPad(m % 60, 2, '0') : '');
    },
    esc: function (s) {
        return Ext.String.htmlEncode(s || '');
    },

    appel: function (methode, url, corps, suite) {
        var me = this;
        me.setLoading(true);
        Ext.Ajax.request({
            url: url, method: methode, headers: corps ? {'Content-Type': 'application/json'} : undefined, jsonData: corps || undefined,
            success: function (response) {
                me.setLoading(false);
                var r = Ext.JSON.decode(response.responseText, true) || {};
                if (r.success === false) {
                    Ext.MessageBox.alert('Ressources humaines', me.esc(r.msg || r.message || 'Action refusée.'));
                    return;
                }
                suite(r);
            },
            failure: function () {
                me.setLoading(false);
                Ext.MessageBox.alert('Ressources humaines', 'Le serveur n\'a pas répondu.');
            }
        });
    },

    /* ------------------------------------------------------------------ planning */

    ongletPlanning: function () {
        var me = this, colonnes = [
            {text: 'Employé', dataIndex: 'employe', width: 190, locked: false, renderer: function (v, m, r) {
                    return '<b>' + me.esc(v) + '</b><div style="color:#7f8c8d;font-size:11px">' + me.esc(r.get('matricule'))
                            + (r.get('poste') ? ' · ' + me.esc(r.get('poste')) : '') + '</div>';
                }}
        ];
        for (var i = 0; i < 7; i++) {
            colonnes.push({text: me.JOURS[i], itemId: 'col' + i, dataIndex: 'j' + i, flex: 1, minWidth: 105, sortable: false, menuDisabled: true,
                renderer: (function (k) {
                    return function (v, m, r) {
                        var abs = r.get('a' + k), h = '';
                        if (v && v.type) {
                            var t = me.TYPES_PLANNING[v.type] || [v.type, '#555'];
                            h = '<span class="rh-case" style="border-left:4px solid ' + t[1] + '"><b style="color:' + t[1] + '">' + t[0] + '</b>'
                                    + (v.type !== 'REPOS' ? '<br>' + v.debut + ' – ' + v.fin + (v.pause ? ' <span style="color:#7f8c8d">(pause ' + v.pause + ' min)</span>' : '') : '') + '</span>';
                        } else {
                            h = '<span style="color:#b0bec5">—</span>';
                        }
                        if (abs) {
                            var a = me.TYPES_ABSENCE[abs.split(' ')[0]] || [abs, '#555'];
                            h += '<div style="color:#fff;background:' + a[1] + ';border-radius:3px;padding:0 4px;font-size:10px;margin-top:2px">' + a[0] + ' (validé)</div>';
                        }
                        m.tdAttr = 'data-qtip="Cliquer pour saisir"';
                        return h;
                    };
                }(i))});
        }
        colonnes.push({text: 'Heures prévues', dataIndex: 'minutes', width: 130, align: 'right', renderer: function (v) {
                return '<b>' + me.heures(v) + '</b>';
            }});
        var store = Ext.create('Ext.data.Store', {
            fields: ['employeId', 'matricule', 'employe', 'poste', 'minutes', 'j0', 'j1', 'j2', 'j3', 'j4', 'j5', 'j6', 'a0', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6'],
            data: []
        });
        return {
            xtype: 'grid', itemId: 'ongletPlanning', title: 'Planning de la semaine', store: store, columns: colonnes,
            viewConfig: {emptyText: 'Aucun employé actif : créez les employés dans l\'onglet « Employés ».', deferEmptyText: false, stripeRows: true},
            tbar: [
                {text: '◀', itemId: 'semainePrec', tooltip: 'Semaine précédente', handler: function () {
                        me.lundi = Ext.Date.add(me.lundi, Ext.Date.DAY, -7);
                        me.chargerPlanning();
                    }},
                {xtype: 'datefield', itemId: 'semaine', width: 130, format: 'd/m/Y', editable: false, listeners: {select: function (f, d) {
                            me.lundi = me.lundiDe(d);
                            me.chargerPlanning();
                        }}},
                {text: '▶', itemId: 'semaineSuiv', tooltip: 'Semaine suivante', handler: function () {
                        me.lundi = Ext.Date.add(me.lundi, Ext.Date.DAY, 7);
                        me.chargerPlanning();
                    }},
                {xtype: 'tbtext', itemId: 'titreSemaine', text: ''},
                '->',
                /* retours du 10/10 : equipes et programme commun, en fenetre modale (menu RH) */
                {text: 'Équipes', itemId: 'btnEquipes', tooltip: 'Constituer des équipes et leur appliquer un programme commun',
                    handler: function () {
                        me.afficherEquipes(true);
                    }},
{text: 'Imprimer', itemId: 'pdfPlanning', iconCls: 'printable', tooltip: 'Imprimer le planning de la semaine affichée (PDF)', handler: function () {
                        me.imprimerOnglet('planning', {semaine: me.iso(me.lundi)});
                    }},
                {text: 'Copier la semaine précédente', itemId: 'btnCopier', tooltip: 'Recopier le planning de la semaine précédente', handler: function () {
                        me.copierSemaine();
                    }}
            ],
            listeners: {
                cellclick: function (v, td, col, rec) {
                    var c = v.getGridColumns()[col];
                    if (c && /^j\d$/.test(c.dataIndex)) {
                        me.editerCase(rec, Number(c.dataIndex.substring(1)));
                    }
                }
            }
        };
    },

    /* ------------------------------------------------------------------ equipes (retours du 10/10) */

    panneauEquipes: function () {
        var me = this;
        var membres = Ext.create('Ext.data.Store', {fields: ['id', 'matricule', 'nom', 'prenoms', 'poste'],
            proxy: {type: 'ajax', url: '../api/v1/rh/employes', reader: {type: 'json', root: 'data'}},
            /* le rechargement redessine la liste : la selection affichee est refaite d'apres les membres retenus */
            listeners: {beforeload: function () {
                    me.filtrageMembres = true;
                }, load: function () {
                    me.filtrageMembres = false;
                    me.recocherMembres();
                }}});
        var programme = Ext.create('Ext.data.Store', {fields: [{name: 'jour', type: 'int'}, 'libelle', 'type', 'debut', 'fin', {name: 'pause', type: 'int'}]});
        var equipes = Ext.create('Ext.data.Store', {fields: ['id', 'nom', 'membres', 'programme'], proxy: {type: 'memory'}});
        var types = Ext.create('Ext.data.Store', {fields: ['v', 'l'], data: [{v: '', l: '(rien)'}, {v: 'TRAVAIL', l: 'Travail'}, {v: 'GARDE', l: 'Garde'}, {v: 'REPOS', l: 'Repos'}]});
        return {
            xtype: 'panel', itemId: 'panneauEquipes', border: false, bodyPadding: 8, autoScroll: true,
            cls: 'rh-equipes fen-section', layout: {type: 'vbox', align: 'stretch'},
            tbar: [
                {xtype: 'combobox', itemId: 'equipeChoisie', flex: 1, editable: false, queryMode: 'local', store: equipes, valueField: 'id', displayField: 'nom',
                    emptyText: 'Choisir une équipe…', tooltip: 'Équipe à modifier ou à appliquer', listeners: {select: function (c, r) {
                            me.afficherEquipe(r[0]);
                        }}},
                {text: 'Nouvelle', itemId: 'btnNouvelleEquipe', tooltip: 'Créer une équipe', handler: function () {
                        me.afficherEquipe(null);
                    }},
                {text: 'Supprimer', itemId: 'btnSupprimerEquipe', tooltip: 'Supprimer l\'équipe (le planning déjà saisi est gardé)', handler: function () {
                        me.supprimerEquipe();
                    }}
            ],
            items: [
                {xtype: 'textfield', itemId: 'equipeNom', fieldLabel: 'Nom', labelWidth: 50, emptyText: 'Ex. : Équipe du matin', maxLength: 60, enforceMaxLength: true},
                /* plan du 12/11 : recherche dans les employes (nom, prenoms, matricule, poste, sans tenir compte des
                   accents) ; les membres coches restent coches quand la recherche les masque */
                {xtype: 'textfield', itemId: 'rechercheMembre', margin: '6 0 4 0', emptyText: 'Rechercher un employé (nom, matricule, poste)…',
                    listeners: {change: {buffer: 150, fn: function (f, v) {
                                me.filtrerMembres(v);
                            }}}},
                {xtype: 'grid', itemId: 'equipeMembres', title: 'Membres (un employé n\'est que dans une équipe)', height: 220, store: membres,
                    viewConfig: {emptyText: 'Aucun employé ne correspond à la recherche.', deferEmptyText: false},
                    selModel: Ext.create('Ext.selection.CheckboxModel', {checkOnly: false, listeners: {
                            select: function (sm, r) {
                                me.cocherMembre(r, true);
                            },
                            deselect: function (sm, r) {
                                me.cocherMembre(r, false);
                            }}}),
                    columns: [{text: 'Employé', dataIndex: 'nom', flex: 1, renderer: function (v, m, r) {
                                return me.esc(v + ' ' + (r.get('prenoms') || ''));
                            }}, {text: 'Matricule', dataIndex: 'matricule', width: 90, renderer: me.esc},
                        {text: 'Poste', dataIndex: 'poste', width: 120, renderer: me.esc}]},
                {xtype: 'grid', itemId: 'equipeProgramme', title: 'Programme commun de la semaine (cliquer une case pour la modifier)', height: 250, margin: '8 0 0 0',
                    store: programme, plugins: [Ext.create('Ext.grid.plugin.CellEditing', {clicksToEdit: 1})],
                    columns: [
                        {text: 'Jour', dataIndex: 'libelle', width: 80},
                        {text: 'Type', dataIndex: 'type', width: 90, editor: {xtype: 'combobox', store: types, queryMode: 'local', valueField: 'v', displayField: 'l', editable: false},
                            renderer: function (v) {
                                var t = me.TYPES_PLANNING[v];
                                return t ? '<b style="color:' + t[1] + '">' + t[0] + '</b>' : '<span style="color:#b0bec5">—</span>';
                            }},
                        {text: 'Début', dataIndex: 'debut', width: 70, editor: {xtype: 'textfield', emptyText: '08:00', maskRe: /[0-9:]/}},
                        {text: 'Fin', dataIndex: 'fin', width: 70, editor: {xtype: 'textfield', emptyText: '17:00', maskRe: /[0-9:]/}},
                        {text: 'Pause (min)', dataIndex: 'pause', flex: 1, editor: {xtype: 'numberfield', minValue: 0, maxValue: 600, allowDecimals: false}}
                    ]},
                {xtype: 'container', layout: 'hbox', margin: '8 0 0 0', items: [
                        {xtype: 'button', text: 'Enregistrer l\'équipe', itemId: 'btnEnregistrerEquipe', cls: 'fen-btn fen-btn-principal', tooltip: 'Enregistrer le nom, les membres et le programme',
                            handler: function () {
                                me.enregistrerEquipe();
                            }},
                        {xtype: 'tbspacer', flex: 1},
                        {xtype: 'checkbox', itemId: 'equipeRemplacer', boxLabel: 'remplacer les cases déjà saisies', margin: '0 8 0 0'},
                        {xtype: 'button', text: 'Appliquer à la semaine', itemId: 'btnAppliquerEquipe', tooltip: 'Écrire le programme dans le planning de la semaine affichée, pour chaque membre',
                            handler: function () {
                                me.appliquerEquipe();
                            }}]}
            ]
        };
    },

    /**
     * Retours du 10/10 : les editions du menu RH s'ouvrent en fenetre modale, au-dessus de l'ecran. Une fenetre par
     * usage, creee a la premiere ouverture puis reutilisee (fermer = cacher), detruite avec l'ecran.
     */
    fenetreRh: function (cle, titre, contenu, largeur, hauteur) {
        var me = this;
        me.fenetres = me.fenetres || {};
        var w = me.fenetres[cle];
        if (!w || w.isDestroyed) {
            var haut = Ext.getBody().getViewSize().height - 40;
            w = me.fenetres[cle] = Ext.create('Ext.window.Window', {itemId: cle, title: titre, modal: true, width: largeur,
                height: hauteur ? Math.min(hauteur, haut) : undefined, maxHeight: haut, layout: 'fit', closeAction: 'hide',
                cls: 'fen-rh', items: [contenu],
                /* plan du 08/12, point 3 : la hauteur suit l'ecran a chaque ouverture (fenetre redimensionnee entre-temps) */
                listeners: {beforeshow: function (f) {
                        var h = Ext.getBody().getViewSize().height - 40;
                        f.maxHeight = h;
                        if (hauteur) {
                            f.setHeight(Math.min(hauteur, h));
                        }
                    }}});
            me.on('destroy', function () {
                if (!w.isDestroyed) {
                    w.destroy();
                }
            });
        }
        return w;
    },

    equipesCmp: function () {
        return this.fenetreRh('fenetreEquipes', 'Équipes', this.panneauEquipes(), 540, 680).down('#panneauEquipes');
    },

    ficheEmployeCmp: function () {
        return this.fenetreRh('fenetreEmploye', 'Employé', this.ficheEmploye(), 460, 720).down('#ficheEmploye');
    },

    afficherEquipes: function (actif) {
        var me = this, p = me.equipesCmp();
        p.up('window').setTitle('Équipes');
        p.up('window')[actif ? 'show' : 'hide']();
        if (actif) {
            p.down('#equipeMembres').getStore().load({params: {inactifs: false}});
            me.chargerEquipes();
        }
    },

    chargerEquipes: function (choisir) {
        var me = this, p = me.equipesCmp();
        me.appel('GET', '../api/v1/rh/equipes', null, function (r) {
            var st = p.down('#equipeChoisie').getStore();
            st.loadData(r.data || []);
            var rec = choisir ? st.getById(choisir) : null;
            if (rec) {
                p.down('#equipeChoisie').setValue(choisir);
            }
            me.afficherEquipe(rec || null);
        });
    },

    afficherEquipe: function (rec) {
        var me = this, p = me.equipesCmp(), d = rec ? rec.data : {membres: [], programme: []};
        me.equipeCourante = rec ? rec.get('id') : null;
        if (!rec) {
            p.down('#equipeChoisie').clearValue();
        }
        p.down('#equipeNom').setValue(d.nom || '');
        var g = p.down('#equipeMembres');
        me.viderRechercheMembres();
        me.membresCoches = {};
        Ext.each(d.membres || [], function (m) {
            me.membresCoches[m.id] = true;
        });
        var cocher = function () {
            me.recocherMembres();
        };
        if (g.getStore().isLoading()) {
            g.getStore().on('load', cocher, me, {single: true});
        } else {
            cocher();
        }
        var lignes = [];
        Ext.each(me.JOURS, function (j, i) {
            var c = Ext.Array.findBy(d.programme || [], function (x) {
                return x.jour === i + 1;
            }) || {};
            lignes.push({jour: i + 1, libelle: j, type: c.type || '', debut: c.debut || '', fin: c.fin || '', pause: c.pause || 0});
        });
        p.down('#equipeProgramme').getStore().loadData(lignes);
    },

    /** Texte compare sans casse ni accents. */
    sansAccent: function (t) {
        return String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    },

    /** Employe coche ou decoche par l'utilisateur (ignore pendant un filtrage ou un chargement, qui redessinent la liste). */
    cocherMembre: function (r, coche) {
        var me = this;
        if (me.filtrageMembres) {
            return;
        }
        me.membresCoches = me.membresCoches || {};
        if (coche) {
            me.membresCoches[r.get('id')] = true;
        } else {
            delete me.membresCoches[r.get('id')];
        }
        me.compterMembres();
    },

    /** Employes coches, parmi tous ceux de la liste (meme masques par la recherche). */
    membresChoisis: function () {
        var me = this, coches = me.membresCoches || {};
        return me.equipesCmp().down('#equipeMembres').getStore().queryBy(function (r) {
            return coches[r.get('id')] === true;
        }).getRange();
    },

    /** Coche, sans evenement, les employes affiches qui sont membres. */
    recocherMembres: function () {
        var me = this, g = me.equipesCmp().down('#equipeMembres'), coches = me.membresCoches || {}, sel = [];
        g.getStore().each(function (r) {
            if (coches[r.get('id')] === true) {
                sel.push(r);
            }
        });
        me.filtrageMembres = true;
        g.getSelectionModel().deselectAll(true);
        g.getSelectionModel().select(sel, false, true);
        me.filtrageMembres = false;
        me.compterMembres();
    },

    compterMembres: function () {
        var me = this, g = me.equipesCmp().down('#equipeMembres'), n = me.membresChoisis().length;
        g.setTitle('Membres : ' + n + ' coché' + (n > 1 ? 's' : '') + ' (un employé n\'est que dans une équipe)');
    },

    filtrerMembres: function (texte) {
        var me = this, st = me.equipesCmp().down('#equipeMembres').getStore();
        var mots = me.sansAccent(texte).split(/\s+/).filter(function (x) {
            return x;
        });
        me.filtrageMembres = true;
        st.clearFilter(mots.length > 0);
        if (mots.length) {
            st.filterBy(function (r) {
                var t = me.sansAccent([r.get('nom'), r.get('prenoms'), r.get('matricule'), r.get('poste')].join(' '));
                return mots.every(function (m) {
                    return t.indexOf(m) >= 0;
                });
            });
        }
        me.filtrageMembres = false;
        me.recocherMembres();
    },

    viderRechercheMembres: function () {
        var me = this, f = me.equipesCmp().down('#rechercheMembre');
        f.suspendEvents();
        f.setValue('');
        f.resumeEvents();
        me.filtrageMembres = true;
        me.equipesCmp().down('#equipeMembres').getStore().clearFilter();
        me.filtrageMembres = false;
    },

    enregistrerEquipe: function () {
        var me = this, p = me.equipesCmp();
        /* tous les employes coches, y compris ceux que la recherche masque */
        var membres = Ext.Array.map(me.membresChoisis(), function (r) {
            return r.get('id');
        });
        var programme = [];
        p.down('#equipeProgramme').getStore().each(function (r) {
            programme.push({jour: r.get('jour'), type: r.get('type') || '', debut: r.get('debut') || '', fin: r.get('fin') || '', pause: r.get('pause') || 0});
        });
        me.appel('POST', '../api/v1/rh/equipes', {id: me.equipeCourante || null, nom: p.down('#equipeNom').getValue(), membres: membres, programme: programme}, function (r) {
            p.up('window').setTitle('Équipes — <span style="color:#1e8449">' + me.esc(r.message || 'Équipe enregistrée.') + '</span>');
            me.chargerEquipes(r.id);
        });
    },

    supprimerEquipe: function () {
        var me = this, p = me.equipesCmp();
        if (!me.equipeCourante) {
            return;
        }
        Ext.MessageBox.confirm('Équipes', 'Supprimer l\'équipe « ' + me.esc(p.down('#equipeNom').getValue()) + ' » ? Le planning déjà saisi est gardé.', function (b) {
            if (b === 'yes') {
                me.appel('DELETE', '../api/v1/rh/equipes/' + encodeURIComponent(me.equipeCourante), null, function () {
                    me.chargerEquipes();
                });
            }
        });
    },

    appliquerEquipe: function () {
        var me = this, p = me.equipesCmp();
        if (!me.equipeCourante) {
            Ext.MessageBox.alert('Équipes', 'Enregistrez ou choisissez d\'abord une équipe.');
            return;
        }
        me.appel('POST', '../api/v1/rh/equipes/' + encodeURIComponent(me.equipeCourante) + '/appliquer?semaine=' + me.iso(me.lundi)
                + '&remplacer=' + !!p.down('#equipeRemplacer').getValue(), null, function (r) {
            p.up('window').setTitle('Équipes — <span style="color:#1e8449">' + me.esc(r.message || '') + '</span>');
            me.chargerPlanning();
        });
    },

    /** Retours du 10/10 : edition PDF (jrxml) d'un onglet, memes criteres que l'ecran, ouverte dans un nouvel onglet. */
    imprimerOnglet: function (onglet, params) {
        window.open('../api/v1/rh/edition/' + onglet + '/pdf?' + Ext.Object.toQueryString(params || {}), '_blank');
    },

    chargerPlanning: function () {
        var me = this, g = me.down('#ongletPlanning');
        me.appel('GET', '../api/v1/rh/planning?semaine=' + me.iso(me.lundi), null, function (r) {
            me.joursSemaine = r.jours;
            Ext.each(r.jours, function (j, i) {
                var c = g.down('#col' + i);
                if (c) {
                    c.setText(me.JOURS[i] + ' ' + me.fr(j).substring(0, 5));
                }
            });
            g.down('#semaine').setValue(me.lundi);
            g.down('#titreSemaine').setText('Semaine du ' + me.fr(r.jours[0]) + ' au ' + me.fr(r.jours[6]));
            g.getStore().loadData(r.data);
        });
    },

    editerCase: function (rec, i) {
        var me = this, v = rec.get('j' + i) || {}, jour = me.joursSemaine[i];
        var win = Ext.create('Ext.window.Window', {
            title: me.esc(rec.get('employe')) + ' — ' + me.JOURS[i] + ' ' + me.fr(jour), modal: true, width: 380, bodyPadding: 12, cls: 'rh-fenetre',
            itemId: 'fenetreCase',
            items: [{xtype: 'form', border: false, defaults: {anchor: '100%', labelWidth: 110}, items: [
                        {xtype: 'combobox', name: 'type', fieldLabel: 'Type', editable: false, queryMode: 'local', displayField: 'l', valueField: 'v',
                            value: v.type || 'TRAVAIL', store: Ext.create('Ext.data.Store', {fields: ['v', 'l'], data: [
                                    {v: 'TRAVAIL', l: 'Travail'}, {v: 'GARDE', l: 'Garde'}, {v: 'REPOS', l: 'Repos'}]}),
                            listeners: {change: function (c, t) {
                                    Ext.each(['debut', 'fin', 'pause'], function (n) {
                                        c.up('form').down('[name=' + n + ']').setDisabled(t === 'REPOS');
                                    });
                                }}},
                        {xtype: 'textfield', name: 'debut', fieldLabel: 'Début', emptyText: '08:00', value: v.debut || '', disabled: v.type === 'REPOS'},
                        {xtype: 'textfield', name: 'fin', fieldLabel: 'Fin', emptyText: '17:00 (avant le début = le lendemain)', value: v.fin || '', disabled: v.type === 'REPOS'},
                        {xtype: 'numberfield', name: 'pause', fieldLabel: 'Pause (minutes)', minValue: 0, value: v.pause || 0, disabled: v.type === 'REPOS'},
                        {xtype: 'textfield', name: 'commentaire', fieldLabel: 'Commentaire', value: v.commentaire || ''},
                        {xtype: 'checkbox', name: 'semaine', boxLabel: 'Appliquer du lundi au vendredi', hideLabel: true}
                    ]}],
            buttons: [
                {text: 'Vider la case', itemId: 'btnVider', cls: 'fen-btn', handler: function () {
                        me.appel('POST', '../api/v1/rh/planning', [{employeId: rec.get('employeId'), jour: jour, type: ''}], function () {
                            win.close();
                            me.chargerPlanning();
                        });
                    }},
                {text: 'Annuler', cls: 'fen-btn', handler: function () {
                        win.close();
                    }},
                {text: 'Enregistrer', itemId: 'btnEnregistrerCase', cls: 'fen-btn fen-btn-principal', handler: function () {
                        var f = win.down('form').getForm().getValues(false, false, false, true), cases = [];
                        var jours = f.semaine ? me.joursSemaine.slice(0, 5) : [jour];
                        Ext.each(jours, function (j) {
                            cases.push({employeId: rec.get('employeId'), jour: j, type: win.down('[name=type]').getValue(), debut: f.debut || '',
                                fin: f.fin || '', pause: Number(f.pause) || 0, commentaire: f.commentaire || ''});
                        });
                        me.appel('POST', '../api/v1/rh/planning', cases, function () {
                            win.close();
                            me.chargerPlanning();
                        });
                    }}
            ]
        });
        win.show();
    },

    copierSemaine: function () {
        var me = this, prec = Ext.Date.add(me.lundi, Ext.Date.DAY, -7);
        Ext.MessageBox.show({
            title: 'Copier la semaine précédente', icon: Ext.MessageBox.QUESTION,
            msg: 'Copier le planning de la semaine du ' + Ext.Date.format(prec, 'd/m/Y') + ' sur cette semaine ?<br>« Oui » garde les cases déjà saisies, « Non » les remplace.',
            buttons: Ext.MessageBox.YESNOCANCEL, buttonText: {yes: 'Garder les cases saisies', no: 'Tout remplacer', cancel: 'Annuler'},
            fn: function (b) {
                if (b === 'cancel') {
                    return;
                }
                me.appel('POST', '../api/v1/rh/planning/copier?source=' + me.iso(prec) + '&cible=' + me.iso(me.lundi) + '&remplacer=' + (b === 'no'), null, function (r) {
                    me.infoPlanning = r.message;
                    me.chargerPlanning();
                    Ext.MessageBox.alert('Planning', me.esc(r.message));
                });
            }
        });
    },

    /* ------------------------------------------------------------------ conges et absences */

    ongletAbsences: function () {
        var me = this;
        var liste = Ext.create('Ext.data.Store', {
            fields: ['id', 'employeId', 'employe', 'type', 'debut', 'fin', 'demiJournee', 'motif', 'statut', 'demandeLe', 'demandePar', 'decidePar', 'jours'],
            data: []
        });
        return {
            xtype: 'panel', itemId: 'ongletAbsences', title: 'Congés et absences', layout: {type: 'vbox', align: 'stretch'},
            tbar: [
                {text: '◀', itemId: 'moisPrec', handler: function () {
                        me.mois = Ext.Date.add(me.mois, Ext.Date.MONTH, -1);
                        me.chargerAbsences();
                    }},
                {xtype: 'tbtext', itemId: 'titreMois', text: '', width: 130, style: 'text-align:center;font-weight:700'},
                {text: '▶', itemId: 'moisSuiv', handler: function () {
                        me.mois = Ext.Date.add(me.mois, Ext.Date.MONTH, 1);
                        me.chargerAbsences();
                    }},
                {xtype: 'combobox', itemId: 'filtreStatut', width: 170, editable: false, queryMode: 'local', displayField: 'l', valueField: 'v', value: '',
                    store: Ext.create('Ext.data.Store', {fields: ['v', 'l'], data: [{v: '', l: 'Tous les statuts'}, {v: 'DEMANDE', l: 'À valider'},
                            {v: 'VALIDE', l: 'Validées'}, {v: 'REFUSE', l: 'Refusées'}]}),
                    listeners: {select: function () {
                            me.chargerAbsences();
                        }}},
                '->',
{text: 'Imprimer', itemId: 'pdfAbsences', iconCls: 'printable', tooltip: 'Imprimer les congés et absences du mois (PDF)', handler: function () {
                        me.imprimerOnglet('absences', {du: me.iso(me.mois), au: me.iso(Ext.Date.getLastDateOfMonth(me.mois)), statut: me.down('#filtreStatut').getValue() || ''});
                    }},
                {text: 'Nouvelle demande', itemId: 'btnNouvelleAbsence', tooltip: 'Saisir une demande de congé ou une absence', handler: function () {
                        me.editerAbsence(null);
                    }}
            ],
            items: [
                {xtype: 'component', itemId: 'calendrier', autoScroll: true, flex: 1, style: 'background:#fff'},
                {xtype: 'grid', itemId: 'grilleAbsences', store: liste, flex: 1, title: 'Demandes et absences du mois',
                    viewConfig: {emptyText: 'Aucune absence sur le mois.', deferEmptyText: false},
                    columns: [
                        {text: 'Employé', dataIndex: 'employe', flex: 1},
                        {text: 'Type', dataIndex: 'type', width: 90, renderer: function (v) {
                                var t = me.TYPES_ABSENCE[v] || [v, '#555'];
                                return '<b style="color:' + t[1] + '">' + t[0] + '</b>';
                            }},
                        {text: 'Du', dataIndex: 'debut', width: 90, renderer: function (v, m, r) {
                                return me.fr(v) + (r.get('demiJournee') ? ' (' + (r.get('demiJournee') === 'MATIN' ? 'matin' : 'après-midi') + ')' : '');
                            }},
                        {text: 'Au', dataIndex: 'fin', width: 90, renderer: function (v) {
                                return me.fr(v);
                            }},
                        {text: 'Jours', dataIndex: 'jours', width: 55, align: 'right', renderer: function (v) {
                                return String(v).replace('.', ',');
                            }},
                        {text: 'Motif', dataIndex: 'motif', flex: 1, renderer: function (v) {
                                return me.esc(v);
                            }},
                        {text: 'Statut', dataIndex: 'statut', width: 100, renderer: function (v, m, r) {
                                var s = me.STATUTS[v] || [v, '#555'];
                                if (r.get('decidePar')) {
                                    m.tdAttr = 'data-qtip="par ' + me.esc(r.get('decidePar')) + '"';
                                }
                                return '<b style="color:' + s[1] + '">' + s[0] + '</b>';
                            }},
                        /* plan du 12/11 : icones au dessin du theme commun (act-ico), rendues telles quelles par
                           l'habillage. Les anciennes (police d'icones en « :before » sur une image) ne se dessinaient
                           pas : Valider et Supprimer restaient vides, Refuser prenait l'icone du client. */
                        {xtype: 'actioncolumn', width: 136, items: [
                                {tooltip: 'Valider', getClass: function (v, m, r) {
                                        return me.peutValider && r.get('statut') === 'DEMANDE' ? 'act-ico act-valider rh-act-valider' : 'x-hide-display';
                                    }, handler: function (g, i) {
                                        me.decider(g.getStore().getAt(i), 'VALIDE');
                                    }},
                                {tooltip: 'Refuser', getClass: function (v, m, r) {
                                        return me.peutValider && r.get('statut') === 'DEMANDE' ? 'act-ico act-refuser rh-act-refuser' : 'x-hide-display';
                                    }, handler: function (g, i) {
                                        me.decider(g.getStore().getAt(i), 'REFUSE');
                                    }},
                                {tooltip: 'Modifier', getClass: function (v, m, r) {
                                        return r.get('statut') === 'DEMANDE' ? 'act-ico act-modifier rh-act-modifier' : 'x-hide-display';
                                    }, handler: function (g, i) {
                                        me.editerAbsence(g.getStore().getAt(i));
                                    }},
                                {tooltip: 'Supprimer', getClass: function (v, m, r) {
                                        return r.get('statut') === 'DEMANDE' || me.peutValider ? 'act-ico act-supprimer rh-act-supprimer' : 'x-hide-display';
                                    }, handler: function (g, i) {
                                        me.supprimerAbsence(g.getStore().getAt(i));
                                    }}
                            ]}
                    ]}
            ]
        };
    },

    chargerAbsences: function () {
        var me = this, p = me.down('#ongletAbsences'), du = me.mois, au = Ext.Date.getLastDateOfMonth(me.mois);
        p.down('#titreMois').setText(Ext.Date.format(me.mois, 'F Y'));
        var statut = p.down('#filtreStatut').getValue() || '';
        /* retours du 25/10 (point 12) : droit de valider relu a chaque chargement (accorde ou retire en cours de
           session, sans se deconnecter) */
        me.appel('GET', '../api/v1/rh/droits', null, function (dr) {
            me.peutValider = !!dr.valider;
            me.appel('GET', '../api/v1/rh/employes', null, function (e) {
                me.employes = e.data;
                me.appel('GET', '../api/v1/rh/absences?du=' + me.iso(du) + '&au=' + me.iso(au) + '&statut=' + statut, null, function (r) {
                    p.down('#grilleAbsences').getStore().loadData(r.data);
                    me.dessinerCalendrier(e.data, r.data, du, au);
                });
            });
        });
    },

    dessinerCalendrier: function (employes, absences, du, au) {
        var me = this, n = au.getDate(), h = '<table class="rh-cal"><tr><th class="rh-cal-nom">Employé</th>';
        for (var j = 1; j <= n; j++) {
            var d = new Date(du.getFullYear(), du.getMonth(), j), we = d.getDay() === 0 || d.getDay() === 6;
            h += '<th class="' + (we ? 'rh-we' : '') + '">' + me.JOURS[(d.getDay() + 6) % 7].charAt(0) + '<br>' + j + '</th>';
        }
        h += '</tr>';
        Ext.each(employes, function (e) {
            h += '<tr><td class="rh-cal-nom">' + me.esc(e.nom + ' ' + (e.prenoms || '')) + '</td>';
            for (var j = 1; j <= n; j++) {
                var iso = me.iso(new Date(du.getFullYear(), du.getMonth(), j)), c = '', titre = '';
                Ext.each(absences, function (a) {
                    if (a.employeId === e.id && a.debut <= iso && a.fin >= iso && a.statut !== 'REFUSE') {
                        var t = me.TYPES_ABSENCE[a.type] || [a.type, '#555'];
                        c = a.statut === 'VALIDE' ? 'background:' + t[1] : 'background:repeating-linear-gradient(45deg,' + t[1] + '55,' + t[1] + '55 3px,#fff 3px,#fff 6px)';
                        titre = t[0] + (a.statut === 'VALIDE' ? ' (validé)' : ' (demandé)');
                    }
                });
                h += '<td' + (c ? ' style="' + c + '" title="' + titre + '" data-abs="1"' : '') + '></td>';
            }
            h += '</tr>';
        });
        h += '</table><div class="rh-legende">' + Ext.Object.getKeys(me.TYPES_ABSENCE).map(function (k) {
            return '<span><i style="background:' + me.TYPES_ABSENCE[k][1] + '"></i>' + me.TYPES_ABSENCE[k][0] + '</span>';
        }).join('') + '<span><i style="background:repeating-linear-gradient(45deg,#99999955,#99999955 3px,#fff 3px,#fff 6px)"></i>Demandé (à valider)</span></div>';
        me.down('#calendrier').update(employes.length ? h : '<div style="padding:20px;color:#7f8c8d">Aucun employé actif.</div>');
    },

    editerAbsence: function (rec) {
        var me = this;
        var win = Ext.create('Ext.window.Window', {
            title: rec ? 'Modifier la demande' : 'Nouvelle demande de congé ou d\'absence', modal: true, width: 420, bodyPadding: 12, itemId: 'fenetreAbsence',
            items: [{xtype: 'form', border: false, defaults: {anchor: '100%', labelWidth: 110}, items: [
                        {xtype: 'combobox', name: 'employeId', fieldLabel: 'Employé', queryMode: 'local', displayField: 'l', valueField: 'id', forceSelection: true,
                            allowBlank: false, value: rec ? rec.get('employeId') : null, emptyText: 'Choisir l\'employé…', anyMatch: true,
                            store: Ext.create('Ext.data.Store', {fields: ['id', 'l'], data: Ext.Array.map(me.employes || [], function (e) {
                                    return {id: e.id, l: e.nom + ' ' + (e.prenoms || '') + ' (' + e.matricule + ')'};
                                })})},
                        {xtype: 'combobox', name: 'type', fieldLabel: 'Type', editable: false, queryMode: 'local', displayField: 'l', valueField: 'v',
                            value: rec ? rec.get('type') : 'CONGE', store: Ext.create('Ext.data.Store', {fields: ['v', 'l'], data: Ext.Object.getKeys(me.TYPES_ABSENCE).map(function (k) {
                                    return {v: k, l: me.TYPES_ABSENCE[k][0]};
                                })})},
                        {xtype: 'datefield', name: 'debut', fieldLabel: 'Du', format: 'd/m/Y', allowBlank: false, value: rec ? Ext.Date.parse(rec.get('debut'), 'Y-m-d') : new Date()},
                        {xtype: 'datefield', name: 'fin', fieldLabel: 'Au', format: 'd/m/Y', allowBlank: false, value: rec ? Ext.Date.parse(rec.get('fin'), 'Y-m-d') : new Date()},
                        {xtype: 'combobox', name: 'demiJournee', fieldLabel: 'Demi-journée', editable: false, queryMode: 'local', displayField: 'l', valueField: 'v',
                            value: rec ? rec.get('demiJournee') : '', store: Ext.create('Ext.data.Store', {fields: ['v', 'l'], data: [
                                    {v: '', l: 'Journée(s) entière(s)'}, {v: 'MATIN', l: 'Matin'}, {v: 'APRES_MIDI', l: 'Après-midi'}]})},
                        {xtype: 'textarea', name: 'motif', fieldLabel: 'Motif', height: 60, value: rec ? rec.get('motif') : '', emptyText: 'Facultatif : raison, remplaçant prévu…', maxLength: 250, enforceMaxLength: true}
                    ]}],
            buttons: [{text: 'Annuler', cls: 'fen-btn', handler: function () {
                        win.close();
                    }}, {text: 'Enregistrer', itemId: 'btnEnregistrerAbsence', cls: 'fen-btn fen-btn-principal', handler: function () {
                        var f = win.down('form');
                        if (!f.isValid()) {
                            return;
                        }
                        var v = function (n) {
                            return f.down('[name=' + n + ']').getValue();
                        };
                        me.appel('POST', '../api/v1/rh/absences', {id: rec ? rec.get('id') : null, employeId: v('employeId'), type: v('type'),
                            debut: me.iso(v('debut')), fin: me.iso(v('fin')), demiJournee: v('demiJournee') || '', motif: v('motif') || ''}, function () {
                            win.close();
                            me.chargerAbsences();
                        });
                    }}]
        });
        win.show();
    },

    decider: function (rec, statut) {
        var me = this;
        me.appel('POST', '../api/v1/rh/absences/' + rec.get('id') + '/decision?statut=' + statut, null, function () {
            me.chargerAbsences();
        });
    },

    supprimerAbsence: function (rec) {
        var me = this;
        Ext.MessageBox.confirm('Supprimer', 'Supprimer cette absence de ' + me.esc(rec.get('employe')) + ' ?', function (b) {
            if (b === 'yes') {
                me.appel('DELETE', '../api/v1/rh/absences/' + rec.get('id'), null, function () {
                    me.chargerAbsences();
                });
            }
        });
    },

    /* ------------------------------------------------------------------ employes */

    ongletEmployes: function () {
        var me = this;
        var store = Ext.create('Ext.data.Store', {
            fields: ['id', 'matricule', 'badge', 'nom', 'prenoms', 'poste', 'telephone', 'dtEntree', 'dtSortie', 'statut', 'userId', 'login', 'compteDesactive', 'horaires', 'horairesDepuis'],
            proxy: {type: 'ajax', url: '../api/v1/rh/employes', reader: {type: 'json', root: 'data', totalProperty: 'total'}}
        });
        store.on('beforeload', function (s) {
            var g = me.down('#ongletEmployes');
            /* plan du 21/12, point 6 : comptes utilisateurs desactives retires de cet onglet seulement */
            s.getProxy().extraParams = {query: g.down('#rechercheEmploye').getValue() || '', inactifs: !!g.down('#inactifs').getValue(), comptesActifs: true};
        });
        return {
            xtype: 'grid', itemId: 'ongletEmployes', title: 'Employés', store: store,
            viewConfig: {emptyText: 'Aucun employé.', deferEmptyText: false},
            tbar: [
                {xtype: 'textfield', itemId: 'rechercheEmploye', emptyText: 'Matricule, nom, badge…', width: 220, listeners: {specialkey: function (f, e) {
                            if (e.getKey() === e.ENTER) {
                                store.load();
                            }
                        }}},
                {xtype: 'checkbox', itemId: 'inactifs', boxLabel: 'Afficher les inactifs', listeners: {change: function () {
                            store.load();
                        }}},
                {text: 'Rechercher', handler: function () {
                        store.load();
                    }},
                '->',
{text: 'Imprimer', itemId: 'pdfEmployes', iconCls: 'printable', tooltip: 'Imprimer la liste des employés affichée (PDF)', handler: function () {
                        me.imprimerOnglet('employes', {query: me.down('#rechercheEmploye').getValue() || '', inactifs: !!me.down('#inactifs').getValue()});
                    }},
                {text: 'Nouvel employé', itemId: 'btnNouvelEmploye', tooltip: 'Créer un employé à partir d\'un utilisateur existant', handler: function () {
                        me.editerEmploye(null);
                    }}
            ],
            columns: [
                {text: 'Matricule', dataIndex: 'matricule', width: 100},
                {text: 'Nom', dataIndex: 'nom', flex: 1, renderer: function (v, m, r) {
                        return '<b>' + me.esc(v) + '</b> ' + me.esc(r.get('prenoms'));
                    }},
                {text: 'Poste', dataIndex: 'poste', width: 140},
                {text: 'Badge', dataIndex: 'badge', width: 100},
                {text: 'Téléphone', dataIndex: 'telephone', width: 110},
                {text: 'Entrée', dataIndex: 'dtEntree', width: 90, renderer: function (v) {
                        return me.fr(v);
                    }},
                {text: 'Sortie', dataIndex: 'dtSortie', width: 90, renderer: function (v) {
                        return me.fr(v);
                    }},
                {text: 'Utilisateur', dataIndex: 'login', width: 120, renderer: function (v) {
                        return v ? me.esc(v) : '<span style="color:#b0bec5">—</span>';
                    }},
                {text: 'Statut', dataIndex: 'statut', width: 80, renderer: function (v, m, r) {
                        if (v === 'ACTIF' && r.get('compteDesactive')) {
                            m.tdAttr = 'data-qtip="Utilisateur désactivé"';
                            return '<span style="color:#7f8c8d">Désactivé</span>';
                        }
                        return v === 'ACTIF' ? '<b style="color:#1e8449">Actif</b>' : '<span style="color:#7f8c8d">Inactif</span>';
                    }}
            ],
            /* retours du 10/10 : creation a partir d'un utilisateur existant ; fiche en fenetre modale (menu RH) */
            listeners: {itemdblclick: function (v, r) {
                    me.editerEmploye(r);
                }}
        };
    },

    ficheEmploye: function () {
        var me = this;
        var utilisateurs = Ext.create('Ext.data.Store', {fields: ['id', 'libelle', 'login', 'nom', 'prenoms', 'poste', 'telephone'],
            proxy: {type: 'ajax', url: '../api/v1/rh/utilisateurs-libres', reader: {type: 'json', root: 'data'}}});
        return {
            xtype: 'form', itemId: 'ficheEmploye', bodyPadding: 12, autoScroll: true, border: false,
            cls: 'rh-fiche fen-section',
            defaults: {anchor: '100%', labelWidth: 120, xtype: 'textfield'},
            items: [
                {xtype: 'hiddenfield', name: 'id'},
                {xtype: 'combobox', name: 'userId', itemId: 'userEmploye', fieldLabel: 'Utilisateur', store: utilisateurs, queryMode: 'local',
                    displayField: 'libelle', valueField: 'id', emptyText: 'Choisir l\'utilisateur', forceSelection: true, anyMatch: true,
                    tooltip: 'Un employé se crée à partir d\'un utilisateur existant du logiciel',
                    listeners: {select: function (c, recs) {
                            var u = recs && recs[0], f = c.up('form');
                            if (!u || f.getForm().findField('id').getValue()) {
                                return;
                            }
                            /* nouvel employe : la fiche reprend l'utilisateur (comme le rattachement automatique) */
                            Ext.Object.each({matricule: u.get('login'), nom: u.get('nom'), prenoms: u.get('prenoms'), poste: u.get('poste'),
                                telephone: u.get('telephone')}, function (k, v) {
                                var champ = f.getForm().findField(k);
                                if (!champ.getValue()) {
                                    champ.setValue(v);
                                }
                            });
                        }}},
                {name: 'matricule', fieldLabel: 'Matricule', allowBlank: false, emptyText: 'Ex. : EMP-012', maxLength: 30, enforceMaxLength: true},
                {name: 'nom', fieldLabel: 'Nom', allowBlank: false, emptyText: 'Nom de famille', maxLength: 80, enforceMaxLength: true},
                {name: 'prenoms', fieldLabel: 'Prénoms', emptyText: 'Prénoms', maxLength: 120, enforceMaxLength: true},
                {name: 'poste', fieldLabel: 'Poste', emptyText: 'Ex. : caissière, préparateur', maxLength: 80, enforceMaxLength: true},
                {name: 'badge', fieldLabel: 'Badge (pointeuse)', emptyText: 'Numéro du badge à la pointeuse', maxLength: 40, enforceMaxLength: true},
                {name: 'telephone', fieldLabel: 'Téléphone', emptyText: 'Ex. : 07 08 09 10 11', maxLength: 30, enforceMaxLength: true},
                {xtype: 'datefield', name: 'dtEntree', fieldLabel: 'Entrée', format: 'd/m/Y', emptyText: 'jj/mm/aaaa'},
                {xtype: 'datefield', name: 'dtSortie', fieldLabel: 'Sortie', format: 'd/m/Y', emptyText: 'jj/mm/aaaa (si parti)'},
                {xtype: 'combobox', name: 'statut', fieldLabel: 'Statut', editable: false, queryMode: 'local', displayField: 'l', valueField: 'v',
                    value: 'ACTIF', store: Ext.create('Ext.data.Store', {fields: ['v', 'l'], data: [{v: 'ACTIF', l: 'Actif'}, {v: 'INACTIF', l: 'Inactif'}]})},
                me.champsHoraire()
            ],
            buttons: [{text: 'Fermer', itemId: 'btnFermerEmploye', cls: 'fen-btn', tooltip: 'Fermer la fiche sans enregistrer', handler: function () {
                        me.ficheEmployeCmp().up('window').hide();
                    }}, {text: 'Enregistrer', itemId: 'btnEnregistrerEmploye', cls: 'fen-btn fen-btn-principal', tooltip: 'Enregistrer l\'employé',
                    handler: function () {
                        me.enregistrerEmploye();
                    }}]
        };
    },

    /*
     * Plan du 08/12, point 3 : horaire habituel (un jour par ligne). Quand le planning du jour n'est pas saisi, le
     * retard se mesure sur cet horaire. Jour laisse vide = pas d'horaire habituel ce jour-la.
     */
    JOURS_LONGS: ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'],

    champsHoraire: function () {
        var me = this, lignes = [];
        for (var i = 1; i <= 7; i++) {
            lignes.push({xtype: 'fieldcontainer', itemId: 'horaire' + i, fieldLabel: me.JOURS_LONGS[i - 1], labelWidth: 80, layout: 'hbox',
                margin: '0 0 3 0', items: [
                    {xtype: 'textfield', itemId: 'hDebut', name: 'hDebut' + i, width: 70, emptyText: 'début', maxLength: 5, enforceMaxLength: true},
                    {xtype: 'displayfield', value: 'à', margin: '0 6'},
                    {xtype: 'textfield', itemId: 'hFin', name: 'hFin' + i, width: 70, emptyText: 'fin', maxLength: 5, enforceMaxLength: true},
                    {xtype: 'numberfield', itemId: 'hPause', name: 'hPause' + i, width: 92, margin: '0 0 0 8', minValue: 0, maxValue: 600,
                        allowDecimals: false, emptyText: 'pause min', hideTrigger: true}
                ]});
        }
        return {xtype: 'fieldset', itemId: 'horaireHabituel', title: 'Horaire habituel', margin: '10 0 0 0', anchor: '100%',
            defaults: {anchor: '100%'}, items: [{xtype: 'component', margin: '0 0 6 0', style: 'color:#566573;font-size:11px',
                    html: "Sert à mesurer les retards les jours où le planning n’est pas saisi. Ex. : 08:00 à 17:00, pause 60. Jour vide = pas d’horaire."
                            + " Une modification vaut à partir d’aujourd’hui : les jours passés gardent l’horaire d’alors."},
                {xtype: 'component', itemId: 'horaireDepuis', margin: '0 0 6 0', style: 'color:#566573;font-size:11px', html: ''}]
                    .concat(lignes)};
    },

    /** Horaire habituel saisi dans la fiche : [{jour, debut, fin, pause}] pour les 7 jours. */
    lireHoraires: function (f) {
        var a = [];
        for (var i = 1; i <= 7; i++) {
            var c = f.down('#horaire' + i);
            a.push({jour: i, debut: Ext.String.trim(c.down('#hDebut').getValue() || ''), fin: Ext.String.trim(c.down('#hFin').getValue() || ''),
                pause: c.down('#hPause').getValue() || 0});
        }
        return a;
    },

    remplirHoraires: function (f, horaires) {
        var parJour = {};
        Ext.Array.each(horaires || [], function (h) {
            parJour[h.jour] = h;
        });
        for (var i = 1; i <= 7; i++) {
            var c = f.down('#horaire' + i), h = parJour[i];
            c.down('#hDebut').setValue(h ? h.debut : '');
            c.down('#hFin').setValue(h ? h.fin : '');
            c.down('#hPause').setValue(h && h.pause ? h.pause : null);
        }
    },

    editerEmploye: function (rec) {
        var me = this, d = rec ? rec.data : {}, f = me.ficheEmployeCmp(), u = f.down('#userEmploye');
        var date = function (s) {
            return s ? Ext.Date.parse(s, 'Y-m-d') : null;
        };
        f.getForm().reset();
        f.up('window').setTitle(rec ? 'Employé ' + me.esc(d.nom) : 'Nouvel employé (à partir d\'un utilisateur)');
        u.allowBlank = !!rec;
        u.getStore().getProxy().extraParams = {employeId: d.id || ''};
        u.getStore().load(function () {
            if (d.userId) {
                u.setValue(d.userId);
            }
        });
        f.getForm().setValues({id: d.id || '', matricule: d.matricule || '', nom: d.nom || '', prenoms: d.prenoms || '', poste: d.poste || '',
            badge: d.badge || '', telephone: d.telephone || '', dtEntree: date(d.dtEntree), dtSortie: date(d.dtSortie), statut: d.statut || 'ACTIF'});
        me.remplirHoraires(f, d.horaires);
        f.down('#horaireDepuis').update(d.horairesDepuis ? 'Horaire en vigueur depuis le <b>' + me.fr(d.horairesDepuis) + '</b>.' : '');
        f.up('window').show();
        (rec ? f.getForm().findField('matricule') : u).focus(false, 200);
    },

    enregistrerEmploye: function () {
        var me = this, f = me.ficheEmployeCmp();
        if (!f.getForm().isValid()) {
            return;
        }
        var v = function (n) {
            return f.getForm().findField(n).getValue();
        };
        var id = v('id') || null;
        if (!id && !v('userId')) {
            Ext.MessageBox.alert('Ressources humaines', 'Un employé se crée à partir d\'un utilisateur existant : choisissez l\'utilisateur.');
            return;
        }
        me.appel('POST', '../api/v1/rh/employes', {id: id, matricule: v('matricule'), nom: v('nom'), prenoms: v('prenoms'),
            poste: v('poste'), badge: v('badge'), telephone: v('telephone'), dtEntree: v('dtEntree') ? me.iso(v('dtEntree')) : '',
            dtSortie: v('dtSortie') ? me.iso(v('dtSortie')) : '', userId: v('userId') || '', statut: v('statut'), horaires: me.lireHoraires(f)}, function () {
            f.up('window').hide();
            me.down('#ongletEmployes').getStore().load();
        });
    },

    /* ------------------------------------------------------------------ badges (retours du 13/10, point 3) */

    /*
     * Badges des employes : creer, modifier, desactiver, imprimer. Le formulaire est a droite de la liste (aucune
     * fenetre) ; la desactivation se confirme dans le bouton ; les messages s'affichent sous le formulaire.
     */
    ongletBadges: function () {
        var me = this;
        var store = Ext.create('Ext.data.Store', {
            fields: ['id', 'employeId', 'numero', 'statut', 'dtEmission', 'dtExpiration', 'motif', 'dtDesactivation', 'impressions',
                'dtImpression', 'matricule', 'nom', 'prenoms', 'poste', 'expire', 'compte', 'codeImpression'],
            proxy: {type: 'ajax', url: '../api/v1/rh/badges', reader: {type: 'json', root: 'data', totalProperty: 'total'}}
        });
        store.on('beforeload', function (s) {
            var o = me.down('#ongletBadges');
            s.getProxy().extraParams = {query: o.down('#rechercheBadge').getValue() || '', inactifs: !!o.down('#badgesInactifs').getValue()};
        });
        var employes = Ext.create('Ext.data.Store', {fields: ['id', 'matricule', 'nom', 'prenoms', 'badge', {name: 'libelle', convert: function (v, r) {
                        return (r.get('nom') + ' ' + (r.get('prenoms') || '')).trim() + ' (' + r.get('matricule') + ')' + (r.get('badge') ? ' · badge ' + r.get('badge') : '');
                    }}],
            proxy: {type: 'ajax', url: '../api/v1/rh/employes', reader: {type: 'json', root: 'data'}}});
        return {
            xtype: 'panel', itemId: 'ongletBadges', title: 'Badges', layout: {type: 'hbox', align: 'stretch'}, bodyPadding: 8,
            items: [{
                    xtype: 'grid', itemId: 'grilleBadges', flex: 1, margin: '0 10 0 0', store: store,
                    selModel: Ext.create('Ext.selection.CheckboxModel', {mode: 'MULTI'}),
                    viewConfig: {emptyText: 'Aucun badge.', deferEmptyText: false},
                    /* retours du 25/10 (test d'ergonomie) : sur une seule ligne, « Imprimer les badges cochés » sortait de
                       l'ecran ; recherche sur la premiere ligne, impression et ses reglages sur la seconde */
                    dockedItems: [{xtype: 'toolbar', dock: 'top', items: [
                        {xtype: 'textfield', itemId: 'rechercheBadge', emptyText: 'Numéro, nom, matricule…', width: 220, listeners: {specialkey: function (f, e) {
                                    if (e.getKey() === e.ENTER) {
                                        store.load();
                                    }
                                }}},
                        {xtype: 'checkbox', itemId: 'badgesInactifs', boxLabel: 'Afficher les désactivés', listeners: {change: function () {
                                    store.load();
                                }}},
                        {text: 'Rechercher', handler: function () {
                                store.load();
                            }}
                        ]}, {xtype: 'toolbar', dock: 'top', items: [
                        /* demande du 16/10 : QR code (numero, login, secret du badge) par defaut, ou code-barres du numero */
                        {xtype: 'combo', itemId: 'typeCodeBadge', fieldLabel: 'Code', labelWidth: 35, width: 165,
                            editable: false, queryMode: 'local', displayField: 'libelle', valueField: 'code', value: 'QR',
                            store: Ext.create('Ext.data.Store', {fields: ['code', 'libelle'],
                                data: [{code: 'QR', libelle: 'QR code'}, {code: 'CODE128', libelle: 'Code-barres'}]}),
                            listeners: {afterrender: function (c) {
                                    Ext.create('Ext.tip.ToolTip', {target: c.getEl(), html: '<div style="white-space:normal;width:260px;line-height:1.5">'
                                                + '<b>QR code</b> : numéro du badge, login et secret propre au badge (jamais le mot de passe). '
                                                + 'La réimpression redonne le même QR : le badge reste valable jusqu\'à son expiration. « Régénérer le QR » (fiche du badge) '
                                                + 'rend les exemplaires déjà imprimés invalides.<br><b>Code-barres</b> : numéro seul.</div>'});
                                }}},
                        /* demande du 17/10 : planche A4 a decouper, ou une carte par page pour une imprimante a cartes PVC */
                        {xtype: 'combo', itemId: 'formatBadge', fieldLabel: 'Format', labelWidth: 45, width: 215,
                            editable: false, queryMode: 'local', displayField: 'libelle', valueField: 'code', value: 'A4',
                            store: Ext.create('Ext.data.Store', {fields: ['code', 'libelle'],
                                data: [{code: 'A4', libelle: 'A4, 10 cartes à découper'}, {code: 'CARTE', libelle: 'Une carte par page'}]}),
                            listeners: {afterrender: function (c) {
                                    Ext.create('Ext.tip.ToolTip', {target: c.getEl(), html: '<div style="white-space:normal;width:280px;line-height:1.5">'
                                                + '<b>A4, 10 cartes à découper</b> : imprimante ordinaire, papier épais, découpe le long des traits.<br>'
                                                + '<b>Une carte par page</b> : imprimante à cartes PVC (Evolis, Zebra…), page au format exact '
                                                + '85,6 × 54 mm, sans trait de coupe.<br>Dans les deux cas, imprimer à 100 % (taille réelle).</div>'});
                                }}},
                        {text: 'Imprimer les badges cochés', itemId: 'btnImprimerBadges', iconCls: 'printable', tooltip: 'Cartes au format carte bancaire (PDF), selon le format choisi',
                            handler: function () {
                                me.imprimerBadges();
                            }}
                        ]}
                    ],
                    columns: [
                        {text: 'Badge', dataIndex: 'numero', width: 110, renderer: function (v) {
                                return '<b>' + me.esc(v) + '</b>';
                            }},
                        {text: 'Employé', dataIndex: 'nom', flex: 1, renderer: function (v, m, r) {
                                /* retour du 23/10 : sans compte utilisateur, le QR porte un login vide et ne connecte pas */
                                return '<b>' + me.esc(v) + '</b> ' + me.esc(r.get('prenoms')) + '<div style="color:#7f8c8d;font-size:11px">'
                                        + me.esc(r.get('matricule')) + (r.get('poste') ? ' · ' + me.esc(r.get('poste')) : '') + '</div>'
                                        + (r.get('statut') === 'ACTIF' && !r.get('compte') ? '<div style="color:#c0392b;font-size:11px;font-weight:bold">'
                                                + 'Sans compte utilisateur : le QR ne permet pas de se connecter</div>' : '');
                            }},
                        {text: 'Émis le', dataIndex: 'dtEmission', width: 90, renderer: function (v) {
                                return me.fr(v);
                            }},
                        {text: 'Expire le', dataIndex: 'dtExpiration', width: 90, renderer: function (v, m, r) {
                                return v ? (r.get('expire') ? '<b style="color:#c0392b">' + me.fr(v) + '</b>' : me.fr(v)) : '<span style="color:#b0bec5">—</span>';
                            }},
                        {text: 'Imprimé', dataIndex: 'impressions', width: 80, align: 'center', renderer: function (v) {
                                return v ? v + ' fois' : '<span style="color:#b0bec5">jamais</span>';
                            }},
                        /* demande 79 : format de la derniere impression, celui que montre le telephone de l'employe */
                        {text: 'Code', dataIndex: 'codeImpression', width: 95, renderer: function (v) {
                                return v === 'QR' ? 'QR code' : v === 'CODE128' ? 'Code-barres' : '<span style="color:#b0bec5">—</span>';
                            }},
                        {text: 'État', dataIndex: 'statut', width: 170, renderer: function (v, m, r) {
                                if (v === 'ACTIF') {
                                    return r.get('expire') ? '<b style="color:#c0392b">Expiré</b>' : '<b style="color:#1e8449">Actif</b>';
                                }
                                return '<span style="color:#7f8c8d">Désactivé</span>' + (r.get('motif') ? '<div style="color:#7f8c8d;font-size:11px">' + me.esc(r.get('motif')) + '</div>' : '');
                            }}
                    ],
                    listeners: {select: function (sm, r) {
                            me.editerBadge(r);
                        }}
                }, {
                    xtype: 'form', itemId: 'ficheBadge', width: 340, bodyPadding: 12, title: 'Nouveau badge', cls: 'rh-fiche fen-section', autoScroll: true,
                    defaults: {anchor: '100%', labelWidth: 110},
                    items: [
                        {xtype: 'hiddenfield', name: 'id'},
                        {xtype: 'combobox', name: 'employeId', itemId: 'badgeEmploye', fieldLabel: 'Employé', store: employes, queryMode: 'local', anyMatch: true,
                            displayField: 'libelle', valueField: 'id', forceSelection: true, emptyText: 'Choisir l\'employé'},
                        {xtype: 'textfield', name: 'numero', itemId: 'badgeNumero', fieldLabel: 'Numéro', maxLength: 40, enforceMaxLength: true,
                            emptyText: 'Vide : numéro attribué (ex. PGB-26-00017-K)', maskRe: /[A-Za-z0-9-]/},
                        {xtype: 'datefield', name: 'dtExpiration', itemId: 'badgeExpiration', fieldLabel: 'Expire le', format: 'd/m/Y', emptyText: 'jj/mm/aaaa (facultatif)',
                            minValue: new Date()},
                        {xtype: 'component', itemId: 'badgeInfo', margin: '4 0 8 0', html: ''},
                        {xtype: 'textfield', name: 'motif', itemId: 'badgeMotif', fieldLabel: 'Motif', hidden: true, maxLength: 200, enforceMaxLength: true,
                            emptyText: 'Ex. : badge perdu, départ'},
                        {xtype: 'component', itemId: 'badgeMessage', margin: '8 0 0 0', html: ''}
                    ],
                    /* retour du 05/11 : quatre boutons sur une ligne debordaient de la fiche (« Nouveau » coupe a gauche) ;
                       les actions sur le badge en haut, « Enregistrer » seul en dessous */
                    dockedItems: [{xtype: 'toolbar', dock: 'bottom', ui: 'footer', itemId: 'barreBadgeActions', layout: {type: 'hbox', pack: 'end'}, items: [
                        {text: 'Nouveau', itemId: 'btnNouveauBadge', cls: 'fen-btn', tooltip: 'Vider le formulaire pour créer un badge', handler: function () {
                                me.editerBadge(null);
                            }},
                        {text: 'Désactiver', itemId: 'btnDesactiverBadge', cls: 'fen-btn', disabled: true, tooltip: 'Le badge ne sera plus reconnu au pointage',
                            handler: function (b) {
                                me.desactiverBadge(b);
                            }},
                        /* retour du 23/10 : la reimpression garde le QR ; la regeneration est une action a part */
                        {text: 'Régénérer le QR', itemId: 'btnRegenererBadge', cls: 'fen-btn', disabled: true,
                            tooltip: 'Nouveau QR pour ce badge (exemplaire perdu ou photographié) : les exemplaires déjà imprimés ne permettront plus de se connecter',
                            handler: function (b) {
                                me.regenererBadge(b);
                            }}
                        ]}, {xtype: 'toolbar', dock: 'bottom', ui: 'footer', itemId: 'barreBadgeEnregistrer', layout: {type: 'hbox', pack: 'end'}, items: [
                        {text: 'Enregistrer', itemId: 'btnEnregistrerBadge', cls: 'fen-btn fen-btn-principal', handler: function (b) {
                                me.enregistrerBadge(b);
                            }}
                        ]}]
                }]
        };
    },

    chargerBadges: function () {
        var me = this, o = me.down('#ongletBadges');
        o.down('#grilleBadges').getStore().load();
        o.down('#badgeEmploye').getStore().load();
    },

    messageBadge: function (texte, ok) {
        var c = this.down('#badgeMessage');
        c.update(texte ? '<div style="padding:6px 8px;border-radius:4px;font-weight:bold;background:' + (ok === false ? '#fdecea;color:#c0392b' : '#e8f6ef;color:#1e8449') + '">'
                + this.esc(texte) + '</div>' : '');
    },

    editerBadge: function (rec) {
        var me = this, f = me.down('#ficheBadge'), d = rec ? rec.data : {}, actif = !rec || d.statut === 'ACTIF';
        var b = f.down('#btnDesactiverBadge'), regen = f.down('#btnRegenererBadge');
        clearTimeout(b.minuteur);
        b.arme = false;
        PrestigeConfirmation.desarmer(b);
        b.setText('Désactiver');
        clearTimeout(regen.minuteur);
        regen.arme = false;
        PrestigeConfirmation.desarmer(regen);
        regen.setText('Régénérer le QR');
        regen.setDisabled(!rec || !actif);
        f.getForm().reset();
        f.setTitle(rec ? 'Badge ' + me.esc(d.numero) : 'Nouveau badge');
        f.getForm().setValues({id: d.id || '', employeId: d.employeId || '', numero: d.numero || '',
            dtExpiration: d.dtExpiration ? Ext.Date.parse(d.dtExpiration, 'Y-m-d') : null});
        f.down('#badgeEmploye').setDisabled(!!rec);
        f.down('#badgeNumero').setDisabled(!actif);
        f.down('#badgeExpiration').setDisabled(!actif);
        f.down('#btnEnregistrerBadge').setDisabled(!actif);
        b.setDisabled(!rec || !actif);
        f.down('#badgeMotif').hide();
        f.down('#badgeInfo').update(rec ? '<span style="color:#7f8c8d">' + me.esc((d.nom + ' ' + (d.prenoms || '')).trim()) + ' · émis le ' + me.fr(d.dtEmission)
                + (actif ? '' : '<br>Désactivé le ' + me.fr((d.dtDesactivation || '').substring(0, 10)) + (d.motif ? ' : ' + me.esc(d.motif) : '')) + '</span>'
                : '<span style="color:#7f8c8d">Un employé qui a déjà un badge actif reçoit le nouveau ; l\'ancien est désactivé.</span>');
        me.messageBadge('');
    },

    appelBadge: function (bouton, texte, url, corps, suite) {
        var me = this, fin = PrestigeChargement.occuper(bouton, texte);
        Ext.Ajax.request({
            url: url, method: 'POST', jsonData: corps,
            success: function (response) {
                var r = Ext.JSON.decode(response.responseText, true) || {};
                if (r.success === false) {
                    fin('Refusé', false);
                    me.messageBadge(r.msg || 'Action refusée.', false);
                    return;
                }
                fin('Fait', true);
                me.messageBadge(r.msg || 'Enregistré.', true);
                suite(r);
            },
            failure: function (response) {
                fin('Échec', false);
                me.messageBadge('Le serveur n\'a pas répondu (' + response.status + ').', false);
            }
        });
    },

    enregistrerBadge: function (bouton) {
        var me = this, f = me.down('#ficheBadge'), v = f.getForm().getValues(), id = v.id || null;
        if (!id && !v.employeId) {
            me.messageBadge('Choisissez l\'employé.', false);
            return;
        }
        var exp = f.down('#badgeExpiration').getValue();
        me.appelBadge(bouton, 'Enregistrement', '../api/v1/rh/badges', {id: id, employeId: v.employeId || f.down('#badgeEmploye').getValue(),
            numero: Ext.String.trim(f.down('#badgeNumero').getValue() || ''), dtExpiration: exp ? me.iso(exp) : ''}, function (r) {
            var g = me.down('#grilleBadges');
            g.getStore().load({callback: function () {
                    var rec = g.getStore().findRecord('id', r.id, 0, false, false, true);
                    if (rec) {
                        g.getSelectionModel().select(rec);
                        me.messageBadge(r.msg, true);
                    }
                }});
            me.down('#badgeEmploye').getStore().load();
        });
    },

    /* retour du 23/10 : premier clic arme (confirmation dans le bouton), second regenere le QR du badge */
    regenererBadge: function (b) {
        var me = this, f = me.down('#ficheBadge');
        if (!b.arme) {
            b.arme = true;
            b.setText('Confirmer : nouveau QR');
            PrestigeConfirmation.armer(b);
            me.messageBadge('Les exemplaires déjà imprimés de ce badge ne permettront plus de se connecter. Cliquez de nouveau pour confirmer.', false);
            b.minuteur = setTimeout(function () {
                if (!b.isDestroyed && b.arme) {
                    b.arme = false;
                    PrestigeConfirmation.desarmer(b);
                    b.setText('Régénérer le QR');
                    me.messageBadge('');
                }
            }, 8000);
            return;
        }
        clearTimeout(b.minuteur);
        b.arme = false;
        PrestigeConfirmation.desarmer(b);
        b.setText('Régénérer le QR');
        var id = f.getForm().findField('id').getValue();
        me.appelBadge(b, 'Régénération', '../api/v1/rh/badges/' + encodeURIComponent(id) + '/regenerer', {}, function () {
        });
    },

    desactiverBadge: function (b) {
        var me = this, f = me.down('#ficheBadge'), motif = f.down('#badgeMotif');
        if (!b.arme) {
            /* premier clic : motif propose et confirmation dans le bouton */
            b.arme = true;
            motif.show();
            motif.focus(false, 50);
            b.setText('Confirmer la désactivation');
            PrestigeConfirmation.armer(b);
            b.minuteur = setTimeout(function () {
                if (!b.isDestroyed && b.arme) {
                    b.arme = false;
                    PrestigeConfirmation.desarmer(b);
                    b.setText('Désactiver');
                }
            }, 8000);
            return;
        }
        clearTimeout(b.minuteur);
        b.arme = false;
        PrestigeConfirmation.desarmer(b);
        b.setText('Désactiver');
        var id = f.getForm().findField('id').getValue();
        me.appelBadge(b, 'Désactivation', '../api/v1/rh/badges/' + encodeURIComponent(id) + '/desactiver', {motif: motif.getValue() || ''}, function (r) {
            var msg = r.msg;
            me.down('#grilleBadges').getStore().load();
            me.down('#badgeEmploye').getStore().load();
            me.editerBadge(null);
            me.messageBadge(msg, true);
        });
    },

    imprimerBadges: function () {
        var me = this, g = me.down('#grilleBadges');
        var ids = Ext.Array.map(Ext.Array.filter(g.getSelectionModel().getSelection(), function (r) {
            return r.get('statut') === 'ACTIF';
        }), function (r) {
            return r.get('id');
        });
        if (!ids.length) {
            me.messageBadge('Cochez au moins un badge actif à imprimer.', false);
            return;
        }
        var code = me.down('#typeCodeBadge') ? me.down('#typeCodeBadge').getValue() : 'QR';
        var format = me.down('#formatBadge') ? me.down('#formatBadge').getValue() : 'A4';
        window.open('../api/v1/rh/badges/pdf?ids=' + encodeURIComponent(ids.join(',')) + '&code=' + encodeURIComponent(code || 'QR')
                + '&format=' + encodeURIComponent(format || 'A4'), '_blank');
        var sansCompte = (code || 'QR') === 'QR' ? Ext.Array.filter(g.getSelectionModel().getSelection(), function (r) {
            return r.get('statut') === 'ACTIF' && !r.get('compte');
        }) : [];
        if (sansCompte.length) {
            me.messageBadge(ids.length + ' badge(s) envoyé(s) à l\'impression. Attention : ' + Ext.Array.map(sansCompte, function (r) {
                return r.get('numero');
            }).join(', ') + ' sans compte utilisateur : leur QR ne permettra pas de se connecter. Rattachez l\'employé à un utilisateur'
                    + ' (onglet Employés) puis réimprimez.', false);
        } else {
            me.messageBadge(ids.length + ' badge(s) envoyé(s) à l\'impression.', true);
        }
        Ext.defer(function () {
            g.getStore().load();
        }, 1500);
    },

    /* ------------------------------------------------------------------ connexions */

    ongletConnexions: function () {
        var me = this;
        var store = Ext.create('Ext.data.Store', {
            fields: ['debut', 'fin', 'finPar', 'poste', 'ip', 'login', 'utilisateur', 'minutes', 'ouverte'],
            proxy: {type: 'ajax', url: '../api/v1/rh/sessions', reader: {type: 'json', root: 'data', totalProperty: 'total'}}
        });
        store.on('beforeload', function (s) {
            var g = me.down('#ongletConnexions');
            s.getProxy().extraParams = {du: me.iso(g.down('#sesDu').getValue()), au: me.iso(g.down('#sesAu').getValue()),
                userId: g.down('#sesUtilisateur').getValue() || ''};
        });
        var h = function (v) {
            return v ? me.fr(v.substring(0, 10)) + ' ' + v.substring(11, 16) : '';
        };
        return {
            xtype: 'grid', itemId: 'ongletConnexions', title: 'Connexions', store: store,
            viewConfig: {emptyText: 'Aucune connexion sur la période.', deferEmptyText: false},
            tbar: [
                {xtype: 'datefield', itemId: 'sesDu', fieldLabel: 'Du', labelWidth: 25, width: 145, format: 'd/m/Y', value: Ext.Date.add(new Date(), Ext.Date.DAY, -6)},
                {xtype: 'datefield', itemId: 'sesAu', fieldLabel: 'Au', labelWidth: 25, width: 145, format: 'd/m/Y', value: new Date()},
                /* retours du 10/10 : filtre par utilisateur */
                {xtype: 'combobox', itemId: 'sesUtilisateur', width: 220, editable: false, queryMode: 'local', valueField: 'lgUSERID',
                    displayField: 'fullName', emptyText: 'Tous les utilisateurs', tooltip: 'Connexions d\'un seul utilisateur',
                    store: Ext.create('Ext.data.Store', {model: 'testextjs.model.caisse.User', autoLoad: true, pageSize: 999,
                        proxy: {type: 'ajax', url: '../api/v1/common/users', reader: {type: 'json', root: 'data', totalProperty: 'total'}},
                        listeners: {load: function (st) {
                                st.insert(0, {lgUSERID: '', fullName: 'Tous les utilisateurs'});
                            }}}),
                    listeners: {select: function () {
                            store.load();
                        }}},
                {text: 'Rechercher', itemId: 'sesRechercher', tooltip: 'Afficher les connexions de la période', handler: function () {
                        store.load();
                    }},
                '->',
                {text: 'Imprimer', itemId: 'pdfConnexions', iconCls: 'printable', tooltip: 'Imprimer les connexions affichées (PDF)', handler: function () {
                        var s0 = me.down('#ongletConnexions');
                        me.imprimerOnglet('connexions', {du: me.iso(s0.down('#sesDu').getValue()), au: me.iso(s0.down('#sesAu').getValue()), userId: s0.down('#sesUtilisateur').getValue() || ''});
                    }}
            ],
            columns: [
                {text: 'Utilisateur', dataIndex: 'utilisateur', flex: 1, renderer: function (v, m, r) {
                        return '<b>' + me.esc(v) + '</b> <span style="color:#7f8c8d">' + me.esc(r.get('login')) + '</span>';
                    }},
                {text: 'Connexion', dataIndex: 'debut', width: 130, renderer: h},
                {text: 'Déconnexion', dataIndex: 'fin', width: 130, renderer: function (v, m, r) {
                        return r.get('ouverte') ? '<b style="color:#1e8449">en cours</b>' : h(v);
                    }},
                {text: 'Durée', dataIndex: 'minutes', width: 80, align: 'right', renderer: function (v) {
                        return me.heures(v);
                    }},
                {text: 'Fin par', dataIndex: 'finPar', width: 140, renderer: function (v) {
                        return {DECONNEXION: 'déconnexion', NOUVELLE_CONNEXION: 'nouvelle connexion'}[v] || v || '';
                    }},
                {text: 'Poste', dataIndex: 'poste', width: 140},
                {text: 'Adresse', dataIndex: 'ip', width: 120}
            ]
        };
    },
    /* ------------------------------------------------------------------ pointage mobile et telephones (L13) */

    /**
     * Demande mobile 57 : bornes de pointage (application Prestige Pointage) enrolees par un administrateur, depuis la
     * borne. Liste et retrait (effet immediat ; une borne retiree ne se reactive pas : elle doit etre enrolee a
     * nouveau). Confirmation du retrait dans le bouton lui-meme, sans fenetre.
     */
    ongletBornes: function () {
        var me = this;
        var store = Ext.create('Ext.data.Store', {
            fields: ['id', 'nom', 'statut', 'enroleePar', 'enroleeLe', 'derniereActivite', 'derniereAdresse', 'retireeLe', 'empreinte'],
            proxy: {type: 'ajax', url: '../api/v1/rh/bornes', reader: {type: 'json', root: 'data'}}
        });
        /* apres un rechargement (retrait), la selection garderait l'ancienne ligne (meme identifiant, ancien statut) :
           elle est videe, et « Retirer » attend un nouveau choix */
        store.on('load', function () {
            var g = me.down('#ongletBornes'), bouton = me.down('#retirerBorne');
            if (g && bouton) {
                g.getSelectionModel().deselectAll();
                bouton.setDisabled(true);
            }
        });
        var retirer = function (b) {
            var rec = me.down('#ongletBornes').getSelectionModel().getSelection()[0];
            if (!rec || rec.get('statut') !== 'ACTIVE') {
                return;
            }
            if (!b.confirmer) {
                b.confirmer = true;
                b.setText('Confirmer le retrait de « ' + Ext.String.htmlEncode(rec.get('nom')) + ' »');
                PrestigeConfirmation.armer(b);
                Ext.defer(function () {
                    if (!b.isDestroyed && b.confirmer) {
                        b.confirmer = false;
                        PrestigeConfirmation.desarmer(b);
                        b.setText('Retirer');
                    }
                }, 5000);
                return;
            }
            b.confirmer = false;
            PrestigeConfirmation.desarmer(b);
            b.setText('Retirer');
            me.appel('POST', '../api/v1/rh/bornes/' + encodeURIComponent(rec.get('id')) + '/retirer', null, function () {
                store.load();
            });
        };
        return {
            xtype: 'grid', itemId: 'ongletBornes', title: 'Bornes de pointage', store: store,
            viewConfig: {emptyText: 'Aucune borne enrôlée. L\'administrateur enrôle une borne depuis l\'application Prestige Pointage.', deferEmptyText: false},
            tbar: [{xtype: 'component', flex: 1, html: '<span class="rh-aide">Bornes partagées, sans compte : un administrateur les enrôle une seule fois'
                            + ' depuis l\'application Prestige Pointage. Une borne retirée ne pointe plus et doit être enrôlée à nouveau.</span>'},
                {text: 'Actualiser', handler: function () {
                        store.load();
                    }},
                {text: 'Retirer', itemId: 'retirerBorne', disabled: true, tooltip: 'Effet immédiat : la borne ne peut plus pointer', handler: retirer}],
            listeners: {
                selectionchange: function (sm, sel) {
                    var b = me.down('#retirerBorne');
                    b.confirmer = false;
                    b.setText('Retirer');
                    b.setDisabled(!sel.length || sel[0].get('statut') !== 'ACTIVE');
                }
            },
            columns: [
                {text: 'Borne', dataIndex: 'nom', flex: 1, renderer: function (v, m, r) {
                        return '<b>' + me.esc(v) + '</b> <span style="color:#7f8c8d">' + me.esc(r.get('empreinte')) + '…</span>';
                    }},
                {text: 'Enrôlée par', dataIndex: 'enroleePar', width: 160, renderer: function (v) {
                        return me.esc(v);
                    }},
                {text: 'Le', dataIndex: 'enroleeLe', width: 120},
                {text: 'Dernière activité', dataIndex: 'derniereActivite', width: 130},
                {text: 'Adresse', dataIndex: 'derniereAdresse', width: 130, renderer: function (v) {
                        return me.esc(v);
                    }},
                {text: 'Statut', dataIndex: 'statut', width: 130, renderer: function (v, m, r) {
                        return v === 'ACTIVE' ? '<b style="color:#1e8449">Active</b>'
                                : '<span style="color:#c0392b">Retirée</span>' + (r.get('retireeLe') ? ' <span style="color:#7f8c8d;font-size:11px">le ' + me.esc(r.get('retireeLe')) + '</span>' : '');
                    }}
            ]
        };
    },

    ongletMobile: function () {
        var me = this;
        var store = Ext.create('Ext.data.Store', {
            fields: ['id', 'login', 'utilisateur', 'appareil', 'statut', 'creeLe', 'derniereActivite', 'adresse', 'autorisePar', 'autoriseLe'],
            proxy: {type: 'ajax', url: '../api/v1/rh/mobile/terminaux', reader: {type: 'json', root: 'data'}},
            /* plan du 03/12, point 21 : nombre d'appareils en attente d'autorisation dans le titre */
            listeners: {load: function (st) {
                    var g = me.down('#grilleTerminaux'), n = 0;
                    st.each(function (r) {
                        n += r.get('statut') === 'EN_ATTENTE' ? 1 : 0;
                    });
                    if (g) {
                        g.setTitle('Téléphones enregistrés' + (n ? ' <span class="rh-attente-autorisation" style="color:#b9770e">— ' + n
                                + ' en attente d\'autorisation</span>' : ''));
                    }
                }}
        });
        var adresse = window.location.origin + window.location.pathname.replace(/\/general\/.*$/, '/mobile/index.html');
        return {
            xtype: 'panel', itemId: 'ongletMobile', title: 'Pointage mobile', layout: {type: 'hbox', align: 'stretch'}, bodyPadding: 8,
            items: [{
                    xtype: 'panel', width: 330, margin: '0 12 0 0', title: 'QR code de pointage', bodyPadding: 12, autoScroll: true,
                    items: [{xtype: 'component', itemId: 'zoneQr', cls: 'rh-qr', html: '<div class="rh-qr-attente">Chargement…</div>'}]
                }, {
                    xtype: 'grid', itemId: 'grilleTerminaux', flex: 1, title: 'Téléphones enregistrés', store: store,
                    tools: [{type: 'print', itemId: 'pdfTelephones', tooltip: 'Imprimer la liste des téléphones (PDF)', handler: function () {
                                me.imprimerOnglet('telephones', {});
                            }}],
                    viewConfig: {emptyText: 'Aucun téléphone ne s\'est encore connecté.', deferEmptyText: false},
                    /* plan du 03/12, point 21 : un appareil ne pointe qu'une fois autorisé ici */
                    tbar: [{xtype: 'component', flex: 1, html: '<span class="rh-aide">Page à ouvrir sur le téléphone : <b>' + me.esc(adresse)
                                    + '</b> (HTTPS conseillé pour la caméra et la position)</span>'},
                        {text: 'Actualiser', handler: function () {
                                store.load();
                            }},
                        {text: 'Déconnecter tous les téléphones', handler: function () {
                                Ext.MessageBox.confirm('Pointage mobile', 'Tous les téléphones devront se reconnecter et être autorisés de nouveau pour pointer. Continuer ?', function (b) {
                                    if (b === 'yes') {
                                        me.appel('POST', '../api/v1/rh/mobile/deconnecter-tous', null, function (r) {
                                            Ext.MessageBox.alert('Pointage mobile', me.esc(r.message));
                                            store.load();
                                        });
                                    }
                                });
                            }}],
                    columns: [
                        {text: 'Utilisateur', dataIndex: 'utilisateur', flex: 1, renderer: function (v, m, r) {
                                return '<b>' + me.esc(v) + '</b> <span style="color:#7f8c8d">' + me.esc(r.get('login')) + '</span>';
                            }},
                        {text: 'Appareil', dataIndex: 'appareil', flex: 1, renderer: function (v) {
                                return me.esc(v);
                            }},
                        /* plan du 08/12, point 3 (retour du 09/12) : adresse IP de la derniere connexion */
                        {text: 'Adresse IP', dataIndex: 'adresse', width: 125, renderer: function (v) {
                                return me.esc(v);
                            }},
                        {text: 'Enregistré le', dataIndex: 'creeLe', width: 125},
                        {text: 'Dernière activité', dataIndex: 'derniereActivite', width: 145},
                        {text: 'Statut', dataIndex: 'statut', width: 100, renderer: function (v) {
                                return v === 'ACTIF' ? '<b style="color:#1e8449">autorisé</b>'
                                        : (v === 'EN_ATTENTE' ? '<b style="color:#b9770e">en attente</b>' : '<b style="color:#c0392b">retiré</b>');
                            }},
                        {text: 'Autorisé par', dataIndex: 'autorisePar', width: 150, renderer: function (v, m, r) {
                                return r.get('statut') === 'ACTIF' && v ? me.esc(v) + '<br><span style="color:#7f8c8d">' + me.esc(r.get('autoriseLe')) + '</span>' : '';
                            }},
                        {text: 'Action', width: 170, sortable: false, menuDisabled: true, renderer: function (v, m, r) {
                                var s = r.get('statut');
                                if (s === 'EN_ATTENTE') {
                                    return '<span class="rh-bouton-ligne rh-bouton-autoriser" data-action="autoriser" data-qtip="Le téléphone pourra pointer">Autoriser</span> '
                                            + '<span class="rh-bouton-ligne rh-bouton-retirer" data-action="retirer" data-qtip="Le téléphone est déconnecté">Retirer</span>';
                                }
                                return s === 'ACTIF'
                                        ? '<span class="rh-bouton-ligne rh-bouton-retirer" data-action="retirer" data-qtip="Le téléphone est déconnecté">Retirer</span>'
                                        : '<span class="rh-bouton-ligne rh-bouton-reactiver" data-action="reactiver">Réactiver</span>';
                            }}
                    ],
                    listeners: {itemclick: function (v, r, item, i, e) {
                            var cible = e.getTarget('.rh-bouton-ligne');
                            if (!cible) {
                                return;
                            }
                            var action = cible.getAttribute('data-action') || (r.get('statut') === 'ACTIF' ? 'retirer' : 'reactiver');
                            me.appel('POST', '../api/v1/rh/mobile/terminaux/' + encodeURIComponent(r.get('id')) + '/' + action, null, function () {
                                store.load();
                            });
                        }}
                }]
        };
    },

    demarrerQr: function () {
        var me = this;
        me.arreterQr();
        var suite = function () {
            me.majQr();
            me.minuteurQr = setInterval(function () {
                if (me.isDestroyed || !me.down('#zoneQr')) {
                    me.arreterQr();
                    return;
                }
                me.majQr();
            }, 5000);
        };
        if (window.qrcode) {
            suite();
        } else {
            Ext.Loader.loadScript({url: 'resources/js/qrcode-generator-1.4.4.js', onLoad: suite});
        }
    },

    arreterQr: function () {
        if (this.minuteurQr) {
            clearInterval(this.minuteurQr);
            this.minuteurQr = null;
        }
    },

    majQr: function () {
        var me = this;
        Ext.Ajax.request({url: '../api/v1/rh/mobile/code', method: 'GET', success: function (response) {
                var r = Ext.JSON.decode(response.responseText, true) || {}, z = me.down('#zoneQr');
                if (!z || !r.success) {
                    return;
                }
                var html;
                if (!r.actif) {
                    html = '<div class="rh-qr-attente">Le pointage par téléphone est désactivé (paramètre KEY_RH_MOBILE_POINTAGE).</div>';
                } else if (!r.qr) {
                    html = '<div class="rh-qr-attente">QR code non exigé (paramètre KEY_RH_MOBILE_QR à 0) : les employés pointent directement.</div>';
                } else {
                    var q = window.qrcode(0, 'M');
                    q.addData(r.contenu);
                    q.make();
                    html = '<div class="rh-qr-image">' + q.createSvgTag({cellSize: 6, margin: 2, scalable: true}) + '</div>'
                            + '<div class="rh-qr-code">' + me.esc(r.code) + '</div>'
                            + '<div class="rh-qr-reste">change dans ' + r.resteSec + ' s</div>';
                }
                html += '<ul class="rh-qr-regles"><li>Position vérifiée : <b>' + (r.gps ? 'oui, ' + r.rayon + ' m autour de l\'officine' : 'non') + '</b></li>'
                        + (r.gps && !(r.latitude && r.longitude) ? '<li style="color:#c0392b">Position de l\'officine à renseigner (KEY_RH_MOBILE_LATITUDE / LONGITUDE)</li>' : '')
                        + '<li>Seuls les utilisateurs rattachés à un employé actif peuvent pointer.</li></ul>';
                z.update(html);
            }});
    },

    onDestroy: function () {
        this.arreterQr();
        this.callParent(arguments);
    },

    /* ------------------------------------------------------------------ presence (L11b) */

    ANOMALIES: {DOUBLON: 'doublon', DEUX_ENTREES: 'deux entrées', SORTIE_SANS_ENTREE: 'sortie sans entrée', ENTREE_SANS_SORTIE: 'entrée sans sortie',
        JOURNEE_LONGUE: 'journée anormalement longue', POINTAGE_EN_CONGE: 'pointage pendant une absence', ABSENT: 'absent (non justifié)',
        HORS_PLANNING: 'hors planning'},

    anomaliesTexte: function (v) {
        var me = this;
        return (v || '').split(',').filter(function (a) {
            return a;
        }).map(function (a) {
            return '<span class="rh-anomalie' + (a === 'ABSENT' ? ' rh-anomalie-forte' : '') + '">' + (me.ANOMALIES[a] || a) + '</span>';
        }).join(' ');
    },

    ongletPresence: function () {
        var me = this;
        var store = Ext.create('Ext.data.Store', {
            fields: ['employeId', 'employe', 'matricule', 'jour', 'prevu', 'entree', 'sortie', 'minutesPrevues', 'minutesPresence', 'retard',
                'departAnticipe', 'heuresSup', 'absence', 'anomalies', 'pointages'], data: []
        });
        var min = function (v) {
            return v ? me.heures(v) : '';
        };
        return {
            xtype: 'grid', itemId: 'ongletPresence', title: 'Présence du jour', store: store,
            viewConfig: {emptyText: 'Rien de prévu ni de pointé ce jour-là.', deferEmptyText: false},
            tbar: [
                {text: '◀', itemId: 'jourPrec', handler: function () {
                        var f = me.down('#jourPresence');
                        f.setValue(Ext.Date.add(f.getValue(), Ext.Date.DAY, -1));
                        me.chargerPresence();
                    }},
                {xtype: 'datefield', itemId: 'jourPresence', width: 130, format: 'd/m/Y', value: new Date(), editable: false, listeners: {select: function () {
                            me.chargerPresence();
                        }}},
                {text: '▶', itemId: 'jourSuiv', handler: function () {
                        var f = me.down('#jourPresence');
                        f.setValue(Ext.Date.add(f.getValue(), Ext.Date.DAY, 1));
                        me.chargerPresence();
                    }},
                '->',
{text: 'Imprimer', itemId: 'pdfPresence', iconCls: 'printable', tooltip: 'Imprimer la présence du jour (PDF)', handler: function () {
                        me.imprimerOnglet('presence', {jour: me.iso(me.down('#jourPresence').getValue())});
                    }},
                {text: 'Pointage manuel', itemId: 'btnPointageManuel', handler: function () {
                        me.pointageManuel();
                    }}
            ],
            columns: [
                {text: 'Employé', dataIndex: 'employe', flex: 1, renderer: function (v, m, r) {
                        return '<b>' + me.esc(v) + '</b> <span style="color:#7f8c8d">' + me.esc(r.get('matricule')) + '</span>';
                    }},
                {text: 'Prévu', dataIndex: 'prevu', width: 120},
                {text: 'Pointages', dataIndex: 'pointages', width: 190, renderer: function (v) {
                        return me.esc(v);
                    }},
                {text: 'Entrée', dataIndex: 'entree', width: 60},
                {text: 'Sortie', dataIndex: 'sortie', width: 60},
                {text: 'Présence', dataIndex: 'minutesPresence', width: 80, align: 'right', renderer: min},
                {text: 'Retard', dataIndex: 'retard', width: 70, align: 'right', renderer: function (v) {
                        return v ? '<b style="color:#c0392b">' + v + ' min</b>' : '';
                    }},
                {text: 'Départ anticipé', dataIndex: 'departAnticipe', width: 95, align: 'right', renderer: function (v) {
                        return v ? '<span style="color:#c0392b">' + v + ' min</span>' : '';
                    }},
                {text: 'Heures sup.', dataIndex: 'heuresSup', width: 80, align: 'right', renderer: function (v) {
                        return v ? '<b style="color:#1e8449">' + me.heures(v) + '</b>' : '';
                    }},
                {text: 'Absence', dataIndex: 'absence', width: 110},
                {text: 'Anomalies', dataIndex: 'anomalies', flex: 1, renderer: function (v) {
                        return me.anomaliesTexte(v);
                    }}
            ]
        };
    },

    chargerPresence: function () {
        var me = this, g = me.down('#ongletPresence');
        me.appel('GET', '../api/v1/rh/presence?jour=' + me.iso(g.down('#jourPresence').getValue()), null, function (r) {
            g.getStore().loadData(r.data);
            me.pointagesJour = r.pointages;
        });
    },

    pointageManuel: function () {
        var me = this, jour = me.down('#jourPresence') ? me.down('#jourPresence').getValue() : new Date();
        var ouvrir = function () {
            var win = Ext.create('Ext.window.Window', {
                title: 'Pointage manuel', modal: true, width: 400, bodyPadding: 12, itemId: 'fenetrePointage',
                items: [{xtype: 'form', border: false, defaults: {anchor: '100%', labelWidth: 90}, items: [
                            {xtype: 'combobox', name: 'employeId', fieldLabel: 'Employé', queryMode: 'local', displayField: 'l', valueField: 'id', forceSelection: true,
                                allowBlank: false, store: Ext.create('Ext.data.Store', {fields: ['id', 'l'], data: Ext.Array.map(me.employes || [], function (e) {
                                        return {id: e.id, l: e.nom + ' ' + (e.prenoms || '') + ' (' + e.matricule + ')'};
                                    })})},
                            {xtype: 'datefield', name: 'jour', fieldLabel: 'Date', format: 'd/m/Y', value: jour, allowBlank: false, maxValue: new Date()},
                            {xtype: 'textfield', name: 'heure', fieldLabel: 'Heure', emptyText: '08:00', allowBlank: false},
                            {xtype: 'combobox', name: 'sens', fieldLabel: 'Sens', editable: false, queryMode: 'local', displayField: 'l', valueField: 'v', value: 'ENTREE',
                                store: Ext.create('Ext.data.Store', {fields: ['v', 'l'], data: [{v: 'ENTREE', l: 'Entrée'}, {v: 'SORTIE', l: 'Sortie'}]})},
                            {xtype: 'textarea', name: 'motif', fieldLabel: 'Motif', allowBlank: false, height: 60, emptyText: 'obligatoire (oubli de badge, panne…)'}
                        ]}],
                buttons: [{text: 'Annuler', cls: 'fen-btn', handler: function () {
                            win.close();
                        }}, {text: 'Enregistrer', itemId: 'btnEnregistrerPointage', cls: 'fen-btn fen-btn-principal', handler: function () {
                            var f = win.down('form');
                            if (!f.isValid()) {
                                return;
                            }
                            var v = function (n) {
                                return f.down('[name=' + n + ']').getValue();
                            };
                            me.appel('POST', '../api/v1/rh/pointages', {employeId: v('employeId'), jour: me.iso(v('jour')), heure: v('heure'), sens: v('sens'),
                                motif: v('motif')}, function () {
                                win.close();
                                me.chargerPresence();
                            });
                        }}]
            });
            win.show();
        };
        if (me.employes) {
            ouvrir();
        } else {
            me.appel('GET', '../api/v1/rh/employes', null, function (e) {
                me.employes = e.data;
                ouvrir();
            });
        }
    },

    /* ------------------------------------------------------------------ pointages (import, L11b) */

    ongletPointages: function () {
        var me = this;
        var modeles = Ext.create('Ext.data.Store', {fields: ['id', 'marque', 'colBadge', 'colDate', 'colHeure', 'colSens', 'formatDate', 'formatHeure', 'entete',
                'valeursEntree', 'valeursSortie'], data: []});
        var lots = Ext.create('Ext.data.Store', {fields: ['date', 'fichier', 'marque', 'lues', 'retenues', 'rejetees', 'dejaConnues', 'rapport', 'par'],
            proxy: {type: 'ajax', url: '../api/v1/rh/pointages/lots', reader: {type: 'json', root: 'data'}}});
        var rapport = Ext.create('Ext.data.Store', {fields: ['ligne', 'badge', 'employe', 'horodatage', 'sens', 'statut', 'motif'], data: []});
        var couleur = {RETENUE: '#1e8449', REJETEE: '#c0392b', CONNUE: '#7f8c8d', DOUBLON: '#b9770e'};
        return {
            xtype: 'panel', itemId: 'ongletPointages', title: 'Pointages', layout: {type: 'vbox', align: 'stretch'}, bodyPadding: 8,
            items: [
                {xtype: 'form', itemId: 'formImport', border: false, layout: 'hbox', defaults: {margin: '0 8 0 0'}, items: [
                        {xtype: 'combobox', itemId: 'modeleImport', fieldLabel: 'Pointeuse', labelWidth: 70, width: 330, store: modeles, queryMode: 'local',
                            displayField: 'marque', valueField: 'id', editable: false},
                        {xtype: 'button', text: 'Modèle…', itemId: 'btnModele', handler: function () {
                                var m = me.down('#modeleImport'), r = m.getValue() ? modeles.getById(m.getValue()) : null;
                                me.editerModele(r);
                            }},
                        {xtype: 'button', text: 'Nouveau modèle', itemId: 'btnNouveauModele', handler: function () {
                                me.editerModele(null);
                            }},
                        {xtype: 'filefield', name: 'fichier', itemId: 'fichierImport', buttonText: 'Choisir le fichier…', width: 320, hideLabel: true},
                        {xtype: 'button', text: '1. Lire', itemId: 'btnLire', handler: function () {
                                me.lireFichier();
                            }},
                        {xtype: 'button', text: '2. Contrôler', itemId: 'btnControler', disabled: true, handler: function () {
                                me.etapeImport(false);
                            }},
                        {xtype: 'button', text: '3. Enregistrer', itemId: 'btnExecuter', disabled: true, cls: 'fen-btn-principal', handler: function () {
                                me.etapeImport(true);
                            }}
                    ]},
                {xtype: 'component', itemId: 'apercuImport', margin: '6 0', html: '<div style="color:#7f8c8d">Choisissez la pointeuse et le fichier exporté (CSV, TXT, XLS ou XLSX), puis « Lire ».</div>'},
                {xtype: 'grid', itemId: 'grilleRapport', store: rapport, flex: 1, title: 'Contrôle ligne à ligne',
                    viewConfig: {emptyText: 'Le contrôle s\'affiche ici avant tout enregistrement.', deferEmptyText: false},
                    columns: [
                        {text: 'Ligne', dataIndex: 'ligne', width: 55},
                        {text: 'Badge', dataIndex: 'badge', width: 90},
                        {text: 'Employé', dataIndex: 'employe', flex: 1},
                        {text: 'Date et heure', dataIndex: 'horodatage', width: 140},
                        {text: 'Sens', dataIndex: 'sens', width: 80},
                        {text: 'Statut', dataIndex: 'statut', width: 90, renderer: function (v) {
                                return '<b style="color:' + (couleur[v] || '#555') + '">' + ({RETENUE: 'retenue', REJETEE: 'rejetée', CONNUE: 'déjà connue', DOUBLON: 'répétée'}[v] || v) + '</b>';
                            }},
                        {text: 'Motif', dataIndex: 'motif', flex: 1}
                    ]},
                {xtype: 'grid', itemId: 'grilleLots', store: lots, height: 150, title: 'Historique des imports',
                    tools: [{type: 'print', itemId: 'pdfImports', tooltip: 'Imprimer l\'historique des imports (PDF)', handler: function () {
                                me.imprimerOnglet('imports', {});
                            }}],
                    viewConfig: {emptyText: 'Aucun import.', deferEmptyText: false},
                    columns: [
                        {text: 'Date', dataIndex: 'date', width: 130},
                        {text: 'Fichier', dataIndex: 'fichier', flex: 1},
                        {text: 'Pointeuse', dataIndex: 'marque', width: 180},
                        {text: 'Lues', dataIndex: 'lues', width: 55, align: 'right'},
                        {text: 'Enregistrées', dataIndex: 'retenues', width: 85, align: 'right'},
                        {text: 'Rejetées', dataIndex: 'rejetees', width: 70, align: 'right'},
                        {text: 'Déjà connues', dataIndex: 'dejaConnues', width: 85, align: 'right'},
                        {text: 'Par', dataIndex: 'par', width: 140}
                    ]}
            ]
        };
    },

    chargerModeles: function () {
        var me = this;
        me.appel('GET', '../api/v1/rh/pointages/modeles', null, function (r) {
            var c = me.down('#modeleImport'), v = c.getValue();
            c.getStore().loadData(r.data);
            c.setValue(v && c.getStore().getById(v) ? v : (r.data[0] ? r.data[0].id : null));
        });
    },

    lireFichier: function () {
        var me = this, f = me.down('#formImport');
        if (!me.down('#fichierImport').getValue()) {
            Ext.MessageBox.alert('Pointages', 'Choisissez d\'abord le fichier exporté par la pointeuse.');
            return;
        }
        me.down('#btnControler').disable();
        me.down('#btnExecuter').disable();
        f.getForm().submit({
            url: '../api/v1/rh/pointages/import/analyse', waitMsg: 'Lecture du fichier…',
            success: function (form, action) {
                me.apresLecture(action.result);
            },
            failure: function (form, action) {
                var r = action.result || Ext.JSON.decode(action.response && action.response.responseText, true) || {};
                if (r.success) {
                    me.apresLecture(r);
                } else {
                    Ext.MessageBox.alert('Pointages', me.esc(r.message || r.msg || 'Lecture impossible.'));
                }
            }
        });
    },

    apresLecture: function (r) {
        var me = this;
        me.jetonImport = r.jeton;
        var h = '<div style="margin-bottom:4px"><b>' + me.esc(r.fichier) + '</b> : ' + r.lignes + ' ligne(s), ' + r.colonnes + ' colonne(s). Premières lignes :</div>'
                + '<table class="rh-apercu"><tr>';
        for (var c = 1; c <= r.colonnes; c++) {
            h += '<th>' + c + '</th>';
        }
        h += '</tr>' + (r.apercu || []).map(function (l) {
            var t = '<tr>';
            for (var c = 0; c < r.colonnes; c++) {
                t += '<td>' + me.esc(l[c] || '') + '</td>';
            }
            return t + '</tr>';
        }).join('') + '</table>';
        me.down('#apercuImport').update(h);
        me.down('#btnControler').enable();
    },

    etapeImport: function (ecrire) {
        var me = this, modele = me.down('#modeleImport').getValue();
        if (!me.jetonImport) {
            return;
        }
        var faire = function () {
            me.appel('POST', '../api/v1/rh/pointages/import/' + (ecrire ? 'executer' : 'controle') + '?jeton=' + encodeURIComponent(me.jetonImport)
                    + '&modeleId=' + encodeURIComponent(modele || ''), null, function (r) {
                        me.down('#grilleRapport').getStore().loadData(r.detail || []);
                        me.down('#grilleRapport').setTitle('Contrôle ligne à ligne — ' + me.esc(r.message));
                        if (ecrire) {
                            me.jetonImport = null;
                            me.down('#btnControler').disable();
                            me.down('#btnExecuter').disable();
                            me.down('#grilleLots').getStore().load();
                        } else {
                            me.down('#btnExecuter').setDisabled(!r.retenues);
                        }
                    });
        };
        if (ecrire) {
            Ext.MessageBox.confirm('Pointages', 'Enregistrer les pointages retenus ?', function (b) {
                if (b === 'yes') {
                    faire();
                }
            });
        } else {
            faire();
        }
    },

    editerModele: function (rec) {
        var me = this, d = rec ? rec.data : {colBadge: 1, colDate: 2, colHeure: 3, colSens: 4, formatDate: 'dd/MM/yyyy', formatHeure: 'HH:mm', entete: true,
            valeursEntree: 'ENTREE,IN,E,0', valeursSortie: 'SORTIE,OUT,S,1'};
        var win = Ext.create('Ext.window.Window', {
            title: rec ? 'Modèle de pointeuse : ' + me.esc(d.marque) : 'Nouveau modèle de pointeuse', modal: true, width: 480, bodyPadding: 12, itemId: 'fenetreModele',
            items: [{xtype: 'form', border: false, defaults: {anchor: '100%', labelWidth: 170}, items: [
                        {xtype: 'textfield', name: 'marque', fieldLabel: 'Marque / modèle', allowBlank: false, value: d.marque},
                        {xtype: 'numberfield', name: 'colBadge', fieldLabel: 'Colonne du badge', minValue: 1, value: d.colBadge},
                        {xtype: 'numberfield', name: 'colDate', fieldLabel: 'Colonne de la date', minValue: 1, value: d.colDate},
                        {xtype: 'numberfield', name: 'colHeure', fieldLabel: 'Colonne de l\'heure (0 = avec la date)', minValue: 0, value: d.colHeure},
                        {xtype: 'numberfield', name: 'colSens', fieldLabel: 'Colonne du sens (0 = aucune)', minValue: 0, value: d.colSens},
                        {xtype: 'textfield', name: 'formatDate', fieldLabel: 'Format de la date', value: d.formatDate, emptyText: 'dd/MM/yyyy ou yyyy-MM-dd HH:mm:ss'},
                        {xtype: 'textfield', name: 'formatHeure', fieldLabel: 'Format de l\'heure', value: d.formatHeure, emptyText: 'HH:mm ou HH:mm:ss'},
                        {xtype: 'checkbox', name: 'entete', fieldLabel: 'Première ligne', boxLabel: 'ligne de titres (ignorée)', checked: d.entete !== false},
                        {xtype: 'textfield', name: 'valeursEntree', fieldLabel: 'Valeurs « entrée »', value: d.valeursEntree},
                        {xtype: 'textfield', name: 'valeursSortie', fieldLabel: 'Valeurs « sortie »', value: d.valeursSortie}
                    ]}],
            buttons: [{text: 'Annuler', cls: 'fen-btn', handler: function () {
                        win.close();
                    }}, {text: 'Enregistrer', itemId: 'btnEnregistrerModele', cls: 'fen-btn fen-btn-principal', handler: function () {
                        var f = win.down('form'), v = function (n) {
                            return f.down('[name=' + n + ']').getValue();
                        };
                        if (!f.isValid()) {
                            return;
                        }
                        me.appel('POST', '../api/v1/rh/pointages/modeles', {id: rec ? d.id : null, marque: v('marque'), colBadge: v('colBadge'), colDate: v('colDate'),
                            colHeure: v('colHeure') || 0, colSens: v('colSens') || 0, formatDate: v('formatDate'), formatHeure: v('formatHeure'),
                            entete: !!v('entete'), valeursEntree: v('valeursEntree'), valeursSortie: v('valeursSortie')}, function (r) {
                            win.close();
                            me.chargerModeles();
                            me.down('#modeleImport').setValue(r.id);
                        });
                    }}]
        });
        win.show();
    },

    /* ------------------------------------------------------------------ tableau (L11b) */

    ongletTableau: function () {
        var me = this;
        var store = Ext.create('Ext.data.Store', {fields: ['employeId', 'employe', 'matricule', 'joursPrevus', 'joursPresents', 'joursAbsenceJustifiee',
                'absencesNonJustifiees', 'retards', 'minutesRetard', 'departsAnticipes', 'minutesPrevues', 'minutesPresence', 'heuresSup', 'anomalies',
                'joursControles', 'tauxRetard', 'retardMoyen', 'rang'], data: [],
            /* plan du 08/12, point 3 : classement des retards (taux, puis minutes, puis nom) */
            sorters: [{property: 'rang', direction: 'ASC'}, {property: 'employe', direction: 'ASC'}]});
        var params = function () {
            var t = me.down('#ongletTableau');
            return 'du=' + me.iso(t.down('#tabDu').getValue()) + '&au=' + me.iso(t.down('#tabAu').getValue());
        };
        return {
            xtype: 'grid', itemId: 'ongletTableau', title: 'Tableau', store: store,
            viewConfig: {emptyText: 'Aucune donnée de présence sur la période.', deferEmptyText: false},
            tbar: [
                {xtype: 'datefield', itemId: 'tabDu', fieldLabel: 'Du', labelWidth: 25, width: 145, format: 'd/m/Y', value: Ext.Date.getFirstDateOfMonth(new Date())},
                {xtype: 'datefield', itemId: 'tabAu', fieldLabel: 'Au', labelWidth: 25, width: 145, format: 'd/m/Y', value: new Date()},
                {text: 'Rechercher', itemId: 'btnTableau', handler: function () {
                        me.chargerTableau();
                    }},
                '->',
                {text: 'Excel', itemId: 'btnTableauExcel', iconCls: 'export_excel_icon', handler: function () {
                        window.location = '../api/v1/rh/tableau/excel?' + params();
                    }},
                {text: 'Excel (détail par jour)', itemId: 'btnPresenceExcel', iconCls: 'export_excel_icon', handler: function () {
                        window.location = '../api/v1/rh/tableau/excel?detail=true&' + params();
                    }},
                {text: 'Imprimer', itemId: 'btnTableauPdf', iconCls: 'printable', handler: function () {
                        window.open('../api/v1/rh/tableau/pdf?' + params(), '_blank');
                    }},
                {text: 'Rapport de l\'employé', itemId: 'btnRapportEmploye', disabled: true,
                    tooltip: 'Détail jour par jour de l\'employé choisi sur la période (double-clic sur la ligne)', handler: function () {
                        var r = me.down('#ongletTableau').getSelectionModel().getSelection()[0];
                        if (r) {
                            me.ouvrirRapport(r);
                        }
                    }}
            ],
            listeners: {
                selectionchange: function (sm, sel) {
                    me.down('#btnRapportEmploye').setDisabled(!sel.length);
                },
                itemdblclick: function (v, r) {
                    me.ouvrirRapport(r);
                }
            },
            columns: [
                {text: 'Rang', dataIndex: 'rang', width: 62, align: 'right', tooltip: 'Classement des retards : taux, puis durée des retards'},
                {text: 'Employé', dataIndex: 'employe', flex: 1, minWidth: 190, renderer: function (v, m, r) {
                        return '<b>' + me.esc(v) + '</b> <span style="color:#7f8c8d">' + me.esc(r.get('matricule')) + '</span>';
                    }},
                {text: 'Jours prévus', dataIndex: 'joursPrevus', width: 85, align: 'right'},
                {text: 'Jours présents', dataIndex: 'joursPresents', width: 95, align: 'right'},
                {text: 'Absences justifiées', dataIndex: 'joursAbsenceJustifiee', width: 120, align: 'right', renderer: function (v) {
                        return v ? String(v).replace('.', ',') + ' j' : '';
                    }},
                {text: 'Absences non justifiées', dataIndex: 'absencesNonJustifiees', width: 140, align: 'right', renderer: function (v) {
                        return v ? '<b style="color:#c0392b">' + v + '</b>' : '';
                    }},
                {text: 'Retards', dataIndex: 'retards', width: 65, align: 'right'},
                {text: 'Durée des retards', dataIndex: 'minutesRetard', width: 110, align: 'right', renderer: function (v) {
                        return v ? me.heures(v) : '';
                    }},
                {text: 'Taux de retard', dataIndex: 'tauxRetard', width: 112, align: 'right',
                    tooltip: 'Retards ÷ jours contrôlés (présent avec un horaire prévu : planning ou horaire habituel)', renderer: function (v, m, r) {
                        if (v === null || v === undefined || v === '') {
                            return '<span style="color:#95a5a6" title="Aucun jour contrôlé">—</span>';
                        }
                        var t = me.taux(v);
                        return '<span title="' + r.get('retards') + ' sur ' + r.get('joursControles') + ' jour(s) contrôlé(s)">'
                                + (v > 0 ? '<b style="color:#c0392b">' + t + '</b>' : t) + '</span>';
                    }},
                {text: 'Retard moyen', dataIndex: 'retardMoyen', width: 104, align: 'right', renderer: function (v) {
                        return v ? v + ' min' : '';
                    }},
                {text: 'Départs anticipés', dataIndex: 'departsAnticipes', width: 110, align: 'right'},
                {text: 'Prévu', dataIndex: 'minutesPrevues', width: 80, align: 'right', renderer: function (v) {
                        return me.heures(v);
                    }},
                {text: 'Présence', dataIndex: 'minutesPresence', width: 80, align: 'right', renderer: function (v) {
                        return me.heures(v);
                    }},
                {text: 'Heures sup.', dataIndex: 'heuresSup', width: 85, align: 'right', renderer: function (v) {
                        return v ? '<b style="color:#1e8449">' + me.heures(v) + '</b>' : '';
                    }},
                {text: 'Anomalies', dataIndex: 'anomalies', width: 80, align: 'right'}
            ]
        };
    },

    taux: function (v) {
        return Ext.util.Format.number(Number(v), '0.0').replace('.', ',') + ' %';
    },

    /*
     * Plan du 08/12, point 3 : rapport d'un employe sur la periode du tableau (synthese + detail jour par jour),
     * en Excel et en PDF. Lecture seule.
     */
    ouvrirRapport: function (rec) {
        /* periode du tableau CHARGE (celle de la ligne et de sa synthese), pas les dates saisies depuis */
        var me = this, t = me.down('#ongletTableau'), per = me.periodeTableau || {}, du = per.du, au = per.au;
        var id = rec.get('employeId'), q = 'du=' + du + '&au=' + au + '&employeId=' + encodeURIComponent(id);
        var w = me.fenetreRh('fenetreRapport', 'Rapport', me.rapportEmploye(), 1000, 640), g = w.down('#rapportJours');
        w.rapport = q;
        w.setTitle('Rapport de ' + me.esc(rec.get('employe')) + ' — du ' + me.fr(du) + ' au ' + me.fr(au));
        var taux = rec.get('tauxRetard');
        w.down('#rapportSynthese').update('<div class="rh-synthese" style="padding:6px 4px;line-height:1.7">'
                + '<b>' + rec.get('joursPresents') + '</b> jour(s) présent(s) sur <b>' + rec.get('joursPrevus') + '</b> prévu(s)'
                + ' · <b>' + rec.get('retards') + '</b> retard(s), ' + (rec.get('minutesRetard') ? me.heures(rec.get('minutesRetard')) : '0 h')
                + ' · taux de retard <b data-taux="1">' + (taux === null || taux === undefined || taux === '' ? '—' : me.taux(taux)) + '</b>'
                + (rec.get('retardMoyen') ? ' (' + rec.get('retardMoyen') + ' min en moyenne)' : '')
                + ' · rang <b>' + rec.get('rang') + '</b> sur ' + t.getStore().getCount()
                + '<br>Absences non justifiées : <b>' + (rec.get('absencesNonJustifiees') || 0) + '</b>'
                + ' · départs anticipés : <b>' + (rec.get('departsAnticipes') || 0) + '</b>'
                + ' · présence ' + me.heures(rec.get('minutesPresence')) + ' pour ' + me.heures(rec.get('minutesPrevues')) + ' prévues'
                + (rec.get('heuresSup') ? ' · heures sup. ' + me.heures(rec.get('heuresSup')) : '') + '</div>');
        g.getStore().removeAll();
        w.show();
        me.appel('GET', '../api/v1/rh/presences?' + q, null, function (r) {
            /* reponse tardive d'un rapport precedent : ignoree */
            if (w.rapport === q && w.isVisible()) {
                g.getStore().loadData(r.data);
            }
        });
    },

    rapportEmploye: function () {
        var me = this;
        var store = Ext.create('Ext.data.Store', {fields: ['jour', 'prevu', 'sourcePrevu', 'pointages', 'entree', 'sortie', 'minutesPrevues',
                'minutesPresence', 'retard', 'departAnticipe', 'heuresSup', 'absence', 'anomalies'], data: [],
            sorters: [{property: 'jour', direction: 'ASC'}]});
        var w = function () {
            return me.fenetres.fenetreRapport;
        };
        return {
            xtype: 'panel', itemId: 'panneauRapport', layout: {type: 'vbox', align: 'stretch'}, border: false,
            items: [
                {xtype: 'component', itemId: 'rapportSynthese', html: ''},
                {xtype: 'grid', itemId: 'rapportJours', flex: 1, store: store,
                    viewConfig: {emptyText: 'Aucune journée sur la période.', deferEmptyText: false},
                    columns: [
                        {text: 'Jour', dataIndex: 'jour', width: 95, renderer: function (v) {
                                return me.JOURS[(Ext.Date.parse(v, 'Y-m-d').getDay() + 6) % 7] + ' ' + me.fr(v);
                            }},
                        {text: 'Prévu', dataIndex: 'prevu', width: 150, renderer: function (v, m, r) {
                                return r.get('sourcePrevu') === 'HABITUEL' ? '<span style="color:#566573" title="Planning non saisi : horaire habituel">'
                                        + me.esc(v) + '</span>' : me.esc(v);
                            }},
                        {text: 'Entrée', dataIndex: 'entree', width: 60},
                        {text: 'Sortie', dataIndex: 'sortie', width: 60},
                        {text: 'Présence', dataIndex: 'minutesPresence', width: 75, align: 'right', renderer: function (v) {
                                return v ? me.heures(v) : '';
                            }},
                        {text: 'Retard', dataIndex: 'retard', width: 70, align: 'right', renderer: function (v) {
                                return v ? '<b style="color:#c0392b">' + v + ' min</b>' : '';
                            }},
                        {text: 'Départ anticipé', dataIndex: 'departAnticipe', width: 100, align: 'right', renderer: function (v) {
                                return v ? v + ' min' : '';
                            }},
                        {text: 'Heures sup.', dataIndex: 'heuresSup', width: 80, align: 'right', renderer: function (v) {
                                return v ? me.heures(v) : '';
                            }},
                        {text: 'Absence', dataIndex: 'absence', width: 90},
                        {text: 'Anomalies', dataIndex: 'anomalies', flex: 1, renderer: function (v) {
                                return v ? Ext.Array.map(v.split(','), function (a) {
                                    return me.esc(me.ANOMALIES[a] || a);
                                }).join(', ') : '';
                            }}
                    ]}
            ],
            buttons: [
                {text: 'Excel', itemId: 'btnRapportExcel', iconCls: 'export_excel_icon', handler: function () {
                        window.location = '../api/v1/rh/tableau/excel?detail=true&' + w().rapport;
                    }},
                {text: 'Imprimer', itemId: 'btnRapportPdf', iconCls: 'printable', handler: function () {
                        window.open('../api/v1/rh/rapport/pdf?' + w().rapport, '_blank');
                    }},
                {text: 'Fermer', itemId: 'btnFermerRapport', cls: 'fen-btn', handler: function () {
                        w().hide();
                    }}
            ]
        };
    },

    chargerTableau: function () {
        var me = this, t = me.down('#ongletTableau');
        me.appel('GET', '../api/v1/rh/tableau?du=' + me.iso(t.down('#tabDu').getValue()) + '&au=' + me.iso(t.down('#tabAu').getValue()), null, function (r) {
            me.periodeTableau = {du: r.du, au: r.au};
            t.getStore().loadData(r.data);
        });
    }
});
