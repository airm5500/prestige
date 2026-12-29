/* global Ext, testextjs */

/*
 * NOUVEAU TABLEAU DE BORD (plan d'octobre, section 8, lot L8 ; maquette tableau-de-bord-1-v3).
 *
 * Un composant ExtJS SANS iframe : tuiles en haut, cartes en grille. Chaque carte a sa route (v1/tableau-bord/...) et
 * n'est lue que lorsqu'elle devient visible a l'ecran ; une carte retiree n'est jamais lue. La disposition (ordre,
 * elements retires), les periodes des alertes et les interrupteurs sont memorises par utilisateur (v1/preferences).
 *
 * Les clics menent aux menus lies seulement si l'utilisateur les a dans son menu (memes droits). « Voir plus » et les
 * listes des alertes s'ouvrent dans une fenetre de consultation (aucune impression).
 */
Ext.define('testextjs.view.tableaubord.TableauBord', {
    extend: 'Ext.panel.Panel',
    xtype: 'tableaubord',
    border: false,
    autoScroll: true,
    cls: 'tb-panneau',
    bodyCls: 'tb-corps',

    statics: {
        /** Date forcee (tests) : AAAA-MM-JJ ; vide = aujourd'hui. */
        dateForcee: '',
        /**
         * Bulle de l'accueil (Metro, demande du 11/12) : chiffre du jour et alertes actives du tableau de bord, lus
         * par le tableau lui-meme (meme classe, memes preferences de l'utilisateur, memes routes et reglages), sans
         * l'afficher : la bulle montre donc exactement ce que le tableau montrera. suite({ok, tuiles, actives}).
         */
        resumeBulle: function (classe, suite) {
            var t = Ext.create(classe), fini = function (r) {
                if (!t.isDestroyed) {
                    t.destroy();
                }
                suite(r);
            };
            t.chargerPreferences(function () {
                var a = t.alertesPrefs();
                t.lire('../api/v1/tableau-bord/tuiles', {date: t.jour(), achats: t.prefs.achats || 'saisie', rup: a.rup, frais: 0}, function (o1) {
                    /* carte « Alertes » retiree par l'utilisateur : le tableau n'en montre aucune, la bulle non plus */
                    if (t.retire('alertes')) {
                        fini({ok: !!(o1 && o1.success), tuiles: o1, actives: []});
                        return;
                    }
                    t.lire('../api/v1/tableau-bord/alertes', Ext.apply({frais: 0}, a), function (o2) {
                        fini({ok: !!(o1 && o1.success && o2 && o2.success), tuiles: o1, actives: o2 && o2.success ? t.alertesActives(o2) : []});
                    });
                });
            });
        },
        /**
         * Plan du 04/12, point 8 : largeurs (en colonnes, sur 12) des cartes dans l'ordre d'affichage -> largeurs sans
         * zone vide. Une carte qui ne tient pas dans le reste de la ligne passe a la suivante et la derniere carte de la
         * ligne s'elargit jusqu'au bord droit ; de meme pour la derniere ligne. Fonction pure (test de coherence).
         */
        /**
         * Ordre des cartes : celui memorise par l'utilisateur (identifiants connus seulement) ; une carte qu'il n'a pas
         * encore vue prend place juste apres sa voisine de la liste par defaut (plan du 08/12, point 8 : « CA par
         * semaine » a cote de l'activite des equipes), en tete si elle est la premiere. Fonction pure (testee).
         */
        ordonner: function (ids, memorise) {
            var r = [], i, x, k, pos;
            for (i = 0; i < (memorise || []).length; i++) {
                x = memorise[i];
                if (ids.indexOf(x) >= 0 && r.indexOf(x) < 0) {
                    r.push(x);
                }
            }
            for (i = 0; i < ids.length; i++) {
                x = ids[i];
                if (r.indexOf(x) >= 0) {
                    continue;
                }
                pos = 0;
                for (k = i - 1; k >= 0; k--) {
                    if (r.indexOf(ids[k]) >= 0) {
                        pos = r.indexOf(ids[k]) + 1;
                        break;
                    }
                }
                r.splice(pos, 0, x);
            }
            return r;
        },
        comblerLargeurs: function (initiales) {
            var largeurs = [], reste = 12, derniere = -1, i, n;
            for (i = 0; i < initiales.length; i++) {
                n = Math.max(1, Math.min(12, parseInt(initiales[i], 10) || 12));
                if (n > reste && derniere >= 0) {
                    largeurs[derniere] += reste;
                    reste = 12;
                }
                largeurs.push(n);
                reste -= n;
                derniere = i;
                if (reste === 0) {
                    reste = 12;
                    derniere = -1;
                }
            }
            if (derniere >= 0) {
                largeurs[derniere] += reste;
            }
            return largeurs;
        },
        PREFERENCE: 'tableau-bord',
        MOIS: ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc'],
        /** Tuiles : id, titre, icone, couleur. */
        TUILES: [
            {id: 'ca', titre: 'CA net du jour', ico: 'fa-chart-line', k: 'k1'},
            {id: 'marge', titre: 'Marge nette', ico: 'fa-percent', k: 'k2'},
            {id: 'panier', titre: 'Panier moyen', ico: 'fa-basket-shopping', k: 'k3'},
            {id: 'achats', titre: 'Achats du jour', ico: 'fa-truck', k: 'k4'},
            {id: 'ruptures', titre: 'Ruptures', ico: 'fa-triangle-exclamation', k: 'k5'}
        ],
        /** Cartes : id, titre, icone, couleur (t-), largeur (l4 / l6 / l8). */
        CARTES: [
            {id: 'evolution', titre: 'Évolution du chiffre d\'affaires (Net TTC)', ico: 'fa-chart-area', t: 't-bleu', l: 'l8'},
            {id: 'valorisation', titre: 'Valorisation du stock', ico: 'fa-cubes', t: 't-cyan', l: 'l4'},
            /* Plan du 21/11 : carte BFR retiree (six lectures lourdes a chaque ouverture) ; le menu « BFR » reste. */
            {id: 'encaissements', titre: 'Encaissements du jour', ico: 'fa-money-bill-wave', t: 't-vert', l: 'l4'},
            {id: 'mouvements', titre: 'Mouvements de caisse du jour', ico: 'fa-right-left', t: 't-violet', l: 'l4'},
            {id: 'alertes', titre: 'Alertes', ico: 'fa-bell', t: 't-ambre', l: 'l4'},
            /* Plan avoir du 08/11, point 1 : reperes du jour de l'activite des equipes ; reservee au droit du menu
               (droit : xtype du menu, la carte n'est pas construite s'il manque au menu de l'utilisateur) */
            {id: 'activite', titre: 'Activité des équipes (jour)', ico: 'fa-user-clock', t: 't-violet', l: 'l6', droit: 'activiteequipes'},
            /* Plan du 08/12, point 8 : CA de la semaine et de la semaine d'avant, a cote de l'activite des equipes
               (qui passe de l12 a l6 : elle laissait une zone vide) ; semaine au choix */
            {id: 'casemaine', titre: 'CA par semaine', ico: 'fa-calendar-week', t: 't-bleu', l: 'l6'},
            /* Retours du 06/10 : frequentation par tranche de 2 h, semaine precedente et semaine en cours. */
            {id: 'frequentation', titre: 'Fréquentation par tranche horaire', ico: 'fa-clock', t: 't-cyan', l: 'l12'},
            /* Retour du 24/10 : carte d'affluence jour x heure, semaine au choix */
            {id: 'affluence', titre: 'Carte d\'affluence (jour × heure)', ico: 'fa-fire', t: 't-cyan', l: 'l12'},
            {id: 'topmois', titre: 'Top 5 des ventes du mois', ico: 'fa-trophy', t: 't-bleu', l: 'l6'},
            /* Plan du 19/11, point 13 : produits qui apportent le plus de marge (memes chiffres que Marges > Analyse) */
            {id: 'topmarges', titre: 'Top 10 des marges du mois', ico: 'fa-coins', t: 't-vert', l: 'l6'},
            /* Plan du 04/12, point 8 : reduite (l6 -> l4) pour que les deux « Top 5 » du jour soient a cote d'elle */
            {id: 'grossistes', titre: 'Achats par grossiste (mois)', ico: 'fa-truck-fast', t: 't-violet', l: 'l4'},
            {id: 'topca', titre: 'Top 5 du chiffre d\'affaires (jour)', ico: 'fa-chart-column', t: 't-vert', l: 'l4'},
            {id: 'topqte', titre: 'Top 5 des quantités vendues (jour)', ico: 'fa-arrow-down-wide-short', t: 't-cyan', l: 'l4'},
            {id: 'tva', titre: 'Ventes par taux de TVA (mois)', ico: 'fa-chart-pie', t: 't-rose', l: 'l4'},
            /* Retours du 06/10 (2) : emplacement ou famille d'articles (interrupteur), top 10 */
            {id: 'emplacements', titre: 'CA par emplacement / famille : top 10 (mois)', ico: 'fa-location-dot', t: 't-ambre', l: 'l6'},
            {id: 'tiers', titre: 'Encours tiers payants : top 10 (mois)', ico: 'fa-users', t: 't-rose', l: 'l6'}
        ]
    },

    initComponent: function () {
        var me = this;
        me.prefs = {};
        me.html = '<div class="tb"><div class="tb-entete"><div><div class="tb-titre" data-tb="titre">TABLEAU DE BORD</div>'
                + '<div class="tb-sous" data-tb="date"></div></div><div class="tb-esp"></div>'
                + '<span class="tb-lien tb-retires-rappel" data-tb="perso-rappel" style="display:none"></span>'
                + '<button class="tb-btn tb-sombre" data-tb="perso">Personnaliser</button>'
                + '<button class="tb-btn tb-sombre" data-tb="actualiser"><i class="fa-solid fa-rotate"></i> Actualiser</button>'
                /* retours du 07/10 : impression en PDF, page A4 paysage */
                + '<button class="tb-btn tb-sombre" data-tb="imprimer" title="Imprimer ou enregistrer en PDF (A4 paysage)">'
                + '<i class="fa-solid fa-print"></i> Imprimer (PDF)</button></div>'
                + '<div class="tb-bandeau"><b>Mode personnalisation.</b> Glissez une carte ou une tuile par sa poignée ⠿ pour la déplacer, ✕ pour la retirer. '
                + 'Les éléments retirés apparaissent ci-dessous : un clic les remet en place. La disposition est enregistrée pour votre compte.'
                + '<div class="tb-retires" data-tb="retires"></div><div style="margin-top:8px"><button class="tb-btn tb-mini" data-tb="defaut">Rétablir la disposition par défaut</button></div></div>'
                + '<div class="tb-tuiles" data-tb="tuiles" data-dd="tuiles"></div><div class="tb-grille" data-tb="cartes" data-dd="cartes"></div></div>';
        me.callParent(arguments);
        me.on('afterrender', me.demarrer, me, {single: true});
        me.on('destroy', function () {
            if (me.observateur) {
                me.observateur.disconnect();
            }
        });
    },

    /* ------------------------------------------------------------------ outils */

    /**
     * Plan du 04/12, point 8 : largeur disponible pour un graphique dans le corps d'une carte, marges interieures
     * deduites. clientWidth - 8 les comptait : les courbes depassaient de 20 px et leurs 5 derniers pixels etaient
     * coupes par le bord de la carte.
     */
    largeurUtile: function (c) {
        var st = window.getComputedStyle(c);
        return c.clientWidth - (parseFloat(st.paddingLeft) || 0) - (parseFloat(st.paddingRight) || 0);
    },

    /*
     * Plan du 11/12, point 1 : le tableau de bord du charge de commande (TableauBordCommande) reprend ce composant avec
     * ses propres tuiles, cartes, preferences et titre. Sans ces proprietes (accueil du pharmacien), rien ne change.
     */
    tuilesDef: function () {
        return this.TUILES_ECRAN || testextjs.view.tableaubord.TableauBord.TUILES;
    },

    cartesDef: function () {
        return this.CARTES_ECRAN || testextjs.view.tableaubord.TableauBord.CARTES;
    },

    clePreference: function () {
        return this.PREFERENCE_ECRAN || testextjs.view.tableaubord.TableauBord.PREFERENCE;
    },

    /** La carte fait-elle partie de cet ecran ? */
    aCarte: function (id) {
        return Ext.Array.some(this.cartesDef(), function (x) {
            return x.id === id;
        });
    },

    q: function (sel) {
        /* ecran ferme pendant un chargement ou un redimensionnement : plus rien a dessiner */
        return this.isDestroyed || !this.body || !this.body.dom ? null : this.body.dom.querySelector(sel);
    },

    jour: function () {
        var f = testextjs.view.tableaubord.TableauBord.dateForcee;
        return f || Ext.Date.format(new Date(), 'Y-m-d');
    },

    fmt: function (v) {
        return Math.round(Number(v) || 0).toLocaleString('fr-FR');
    },

    esc: function (s) {
        return Ext.String.htmlEncode(String(s === null || s === undefined ? '' : s));
    },

    /** Lecture d'une route : JSON, ou null en cas d'echec (la carte affiche alors un message). */
    lire: function (url, params, suite) {
        var me = this;
        /* lecture lancee d'avance (prechauffer) : reprise une fois, deja recue ou encore en route */
        var cle = me.cleAvance(url, params), avance = me.avance && me.avance[cle];
        if (avance && !avance.echec) {
            delete me.avance[cle];
            if (avance.fini) {
                Ext.defer(function () {
                    if (!me.isDestroyed) {
                        suite(avance.reponse);
                    }
                }, 1);
            } else {
                avance.suites.push(suite);
            }
            return;
        }
        Ext.Ajax.request({
            url: url, method: 'GET', params: params || {}, timeout: 120000,
            success: function (r) {
                if (!me.isDestroyed) {
                    suite(Ext.decode(r.responseText, true));
                }
            },
            failure: function () {
                if (!me.isDestroyed) {
                    suite(null);
                }
            }
        });
    },

    /** Le menu de l'utilisateur contient-il cet ecran ? Rend son libelle, ou null. */
    menu: function (xtype) {
        var nav = Ext.ComponentQuery.query('navigation')[0];
        var store = nav && nav.getStore ? nav.getStore() : null;
        var trouve = null;
        if (store && store.getRootNode) {
            store.getRootNode().cascadeBy(function (n) {
                if (n.get('id') === xtype) {
                    trouve = n.get('text');
                    return false;
                }
            });
        }
        return trouve;
    },

    /** Ouvre un menu de l'utilisateur ; « donnees » (facultatif) est passe a l'ecran ouvert (filtre deja pose). */
    ouvrirMenu: function (xtype, donnees) {
        var titre = this.menu(xtype);
        if (!titre) {
            Ext.MessageBox.alert('Tableau de bord', 'Ce menu n\'est pas dans vos accès.');
            return;
        }
        if (donnees) {
            testextjs.app.getController('App').onLoadNewComponentWithDataSource(xtype, titre, '', donnees);
            return;
        }
        testextjs.app.getController('App').onLoadNewComponent(xtype, titre, '');
    },

    /** Lien vers un menu, seulement si l'utilisateur y a acces. */
    lien: function (xtype, texte) {
        return this.menu(xtype) ? '<span class="tb-lien" data-menu="' + xtype + '">' + texte + '</span>' : '';
    },

    /** Cle d'une lecture : route et parametres, dans l'ordre des noms. */
    cleAvance: function (url, params) {
        var p = params || {};
        return url + '?' + Ext.Array.map(Ext.Object.getKeys(p).sort(), function (k) {
            return k + '=' + p[k];
        }).join('&');
    },

    /*
     * Retour du 06/12 (connexion) : le tableau de bord attend le menu (cartes reservees a un droit du menu), et ses
     * lectures lentes ne partaient qu'apres lui (8,9 s apres la connexion sur domain1, tuiles 4 s, evolution 4,9 s).
     * Les lectures sans droit de menu, affichees en haut, partent des que les preferences sont lues : tuiles, evolution
     * et valorisation (sauf retirees). Le tableau, construit apres le menu comme avant, reprend leurs reponses au lieu
     * de les redemander. Une lecture en echec est refaite normalement.
     */
    prechauffer: function () {
        var me = this, a = me.alertesPrefs(), an = new Date().getFullYear();
        var annee = Number(me.prefs.annee) || an;
        if (annee > an || annee < an - 2) {
            annee = an;
        }
        var lectures = [];
        if (Ext.Array.some(me.tuilesDef(), function (d) {
            return !me.retire('tuile-' + d.id);
        })) {
            lectures.push(['../api/v1/tableau-bord/tuiles', {date: me.jour(), achats: me.prefs.achats || 'saisie', rup: a.rup, frais: 0}]);
        }
        if (me.aCarte('evolution') && !me.retire('evolution')) {
            lectures.push(['../api/v1/tableau-bord/evolution', {annee: annee, frais: 0}]);
        }
        if (me.aCarte('valorisation') && !me.retire('valorisation')) {
            lectures.push(['../api/v1/tableau-bord/valorisation', {frais: 0}]);
        }
        me.avance = me.avance || {};
        Ext.each(lectures, function (l) {
            var entree = {fini: false, reponse: null, suites: [], echec: false};
            var cle = me.cleAvance(l[0], l[1]);
            me.avance[cle] = entree;
            var echec = function () {
                entree.echec = true;
                if (me.avance && me.avance[cle] === entree) {
                    delete me.avance[cle];
                }
                /* lecteurs deja en attente : lecture normale */
                Ext.each(entree.suites, function (s) {
                    if (!me.isDestroyed) {
                        me.lire(l[0], l[1], s);
                    }
                });
            };
            Ext.Ajax.request({
                url: l[0], method: 'GET', params: l[1], timeout: 120000,
                success: function (r) {
                    var o = Ext.decode(r.responseText, true);
                    /* contre-verification de Codex : reponse en echec (success:false, serveur charge pendant le menu)
                       = lecture normale ensuite, comme un echec reseau, au lieu d'afficher « indisponible » */
                    if (!o || o.success === false) {
                        echec();
                        return;
                    }
                    entree.fini = true;
                    entree.reponse = o;
                    Ext.each(entree.suites, function (s) {
                        if (!me.isDestroyed) {
                            s(entree.reponse);
                        }
                    });
                },
                failure: echec
            });
        });
    },

    /* ------------------------------------------------------------------ preferences */

    chargerPreferences: function (suite) {
        var me = this;
        me.lire('../api/v1/preferences/' + me.clePreference(), null, function (o) {
            me.prefs = (o && o.success && o.valeur && typeof o.valeur === 'object') ? o.valeur : {};
            suite();
        });
    },

    enregistrerPreferences: function () {
        var me = this;
        clearTimeout(me.minuteurPrefs);
        me.minuteurPrefs = setTimeout(function () {
            Ext.Ajax.request({
                url: '../api/v1/preferences/' + me.clePreference(), method: 'PUT',
                headers: {'Content-Type': 'application/json'}, jsonData: me.prefs
            });
        }, 400);
    },

    alertesPrefs: function () {
        /* retour du 22/11 (lot 9) : cr = periode des articles crees (jours) */
        /* plan du 29/11, point 4 : ev = periode des retours, annulations, ajustements et prix (jours), imp = seuil des
         * impayes, off = alertes decochees (cles separees par des virgules) */
        return Ext.apply({per: 6, rup: 7, ren: 7, sug: 2, nv: 30, cr: 30, ev: 7, imp: 3, off: ''}, this.prefs.alertes || {});
    },

    /* ------------------------------------------------------------------ construction */

    demarrer: function () {
        var me = this;
        me.body.dom.querySelector('[data-tb="date"]').textContent = 'Tableau de bord · situation du ' + Ext.Date.format(Ext.Date.parse(me.jour(), 'Y-m-d'), 'd/m/Y');
        /* « Bienvenu(e), Dr ... » comme l'ancien tableau de bord : nom du pharmacien lu sur l'officine. Plan du 11/12,
           point 1 : un ecran derive (charge de commande) a son propre titre, sans le nom du pharmacien. */
        if (me.TITRE_ECRAN) {
            me.body.dom.querySelector('[data-tb="titre"]').textContent = me.TITRE_ECRAN;
        } else {
            me.lire('../api/v1/officine', null, function (o) {
                var off = o && o.length ? o[0] : (o || {});
                var nom = String(off.fullName || off.nomComplet || '').trim();
                var t = me.body ? me.body.dom.querySelector('[data-tb="titre"]') : null;
                if (nom && t) {
                    t.textContent = 'Bienvenu(e), ' + nom;
                }
            });
        }
        me.brancherClics();
        /* Priorite au menu de navigation (comme l'ancien tableau de bord) : on attend son chargement, 5 s au plus. */
        var nav = Ext.ComponentQuery.query('navigation')[0];
        var store = nav && nav.getStore ? nav.getStore() : null;
        var lance = false, construit = false;
        /* retour du 06/12 (connexion) : preferences lues tout de suite, puis lectures lentes lancees d'avance
           (prechauffer) pendant que le menu se charge ; la construction attend toujours le menu */
        var prefsLues = false, apresPrefs = [];
        me.chargerPreferences(function () {
            prefsLues = true;
            me.prechauffer();
            Ext.each(apresPrefs, function (f) {
                f();
            });
            apresPrefs = [];
        });
        var lancer = function () {
            if (lance || me.isDestroyed) {
                return;
            }
            lance = true;
            var construireTableau = function () {
                construit = true;
                me.construire();
            };
            if (prefsLues) {
                construireTableau();
            } else {
                apresPrefs.push(construireTableau);
            }
        };
        if (store && !store._menuCharge) {
            /* Retour du 12/11 : menu lent (premiere connexion apres un deploiement, serveur charge) ou premiere lecture
               en echec. Le tableau se construit au bout de 5 s sans attendre davantage, mais les cartes reservees a un
               droit du menu (« Activite des equipes ») y manquaient pour toute la session : a l'arrivee du menu, le
               tableau deja construit sans lui l'est une seconde fois. Une lecture en echec (menu non charge) attend la
               tentative suivante au lieu de lancer le tableau sans menu. */
            var sansMenu = false;
            var surMenu = function () {
                if (!store._menuCharge || me.isDestroyed) {
                    return;
                }
                store.un('load', surMenu);
                Ext.defer(function () {
                    if (!lance) {
                        lancer();
                    } else if (sansMenu && construit && !me.isDestroyed) {
                        me.construire();
                    }
                }, 100);
            };
            store.on('load', surMenu);
            Ext.defer(function () {
                if (!lance) {
                    sansMenu = true;
                    lancer();
                }
            }, 5000);
        } else {
            Ext.defer(lancer, 50);
        }
    },

    ordre: function (liste, cle) {
        return testextjs.view.tableaubord.TableauBord.ordonner(Ext.Array.pluck(liste, 'id'), this.prefs[cle] || []);
    },

    retire: function (id) {
        return (this.prefs.retires || []).indexOf(id) >= 0;
    },

    construire: function () {
        var me = this, TUILES = me.tuilesDef(), CARTES = me.cartesDef();
        var zt = me.q('[data-tb="tuiles"]'), zc = me.q('[data-tb="cartes"]');
        zt.innerHTML = '';
        zc.innerHTML = '';
        if (me.observateur) {
            me.observateur.disconnect();
        }
        Ext.each(me.ordre(TUILES, 'ordreTuiles'), function (id) {
            var d = Ext.Array.findBy(TUILES, function (x) {
                return x.id === id;
            });
            if (me.retire('tuile-' + id)) {
                return;
            }
            var el = document.createElement('div');
            el.className = 'tb-kpi tb-tuile ' + d.k;
            el.setAttribute('draggable', 'true');
            el.setAttribute('data-id', 'tuile-' + id);
            el.setAttribute('data-nom', 'Tuile : ' + d.titre);
            el.innerHTML = '<span class="tb-poignee">⠿</span><span class="tb-masquer" title="Retirer">✕</span><span class="tb-ico"><i class="fa-solid ' + d.ico + '"></i></span>'
                    + '<div class="tb-meta"><div class="tb-l">' + d.titre + '</div><div data-tuile="' + id + '"><div class="tb-v">…</div></div></div>';
            zt.appendChild(el);
        });
        me.observateur = window.IntersectionObserver ? new IntersectionObserver(function (entrees) {
            Ext.each(entrees, function (e) {
                if (e.isIntersecting) {
                    me.observateur.unobserve(e.target);
                    me.chargerCarte(e.target.getAttribute('data-carte'));
                }
            });
        }, {root: me.body.dom, rootMargin: '200px'}) : null;
        Ext.each(me.ordre(CARTES, 'ordreCartes'), function (id) {
            var d = Ext.Array.findBy(CARTES, function (x) {
                return x.id === id;
            });
            if (me.retire(id) || (d.droit && !me.menu(d.droit))) {
                return;
            }
            var el = document.createElement('div');
            el.className = 'tb-carte ' + d.t + ' ' + d.l;
            el.setAttribute('data-l', d.l);
            el.setAttribute('draggable', 'true');
            el.setAttribute('data-id', id);
            el.setAttribute('data-nom', d.titre);
            el.setAttribute('data-carte', id);
            el.innerHTML = '<div class="tb-tete"><span class="tb-poignee">⠿</span><i class="fa-solid ' + d.ico + '"></i>' + d.titre
                    + '<div class="tb-outils" data-outils="' + id + '"></div><span class="tb-masquer" title="Retirer">✕</span></div>'
                    + '<div class="tb-c" data-corps="' + id + '"><div class="tb-attente">Chargement…</div></div>';
            zc.appendChild(el);
            if (me.observateur) {
                me.observateur.observe(el);
            } else {
                me.chargerCarte(id);
            }
        });
        me.majRetires();
        me.comblerGrille();
        me.brancherGlisser();
        me.chargerTuiles();
    },

    /**
     * Plan du 04/12, point 8 : aucune zone vide dans la grille des cartes (12 colonnes). Chaque carte garde sa largeur
     * (data-l) ; quand la suivante ne tient pas dans le reste de la ligne, ou en fin de grille, la derniere carte de la
     * ligne s'elargit jusqu'au bord droit. Recalcule a la construction, apres un deplacement et apres un retrait.
     */
    comblerGrille: function () {
        var zc = this.q('[data-tb="cartes"]');
        if (!zc) {
            return;
        }
        var cartes = Ext.Array.filter(Ext.Array.slice(zc.children), function (el) {
            return el.hasAttribute('data-l');
        });
        var largeurs = testextjs.view.tableaubord.TableauBord.comblerLargeurs(Ext.Array.map(cartes, function (el) {
            return parseInt(el.getAttribute('data-l').replace('l', ''), 10);
        }));
        Ext.each(cartes, function (el, i) {
            el.className = el.className.replace(/(^|\s)l\d+(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim() + ' l' + largeurs[i];
        });
    },


    /* ------------------------------------------------------------------ tuiles */

    chargerTuiles: function (frais) {
        var me = this, a = me.alertesPrefs();
        if (!me.q('[data-tuile]')) {
            return;
        }
        /* meme regle que les cartes : seule la derniere lecture des tuiles s'affiche */
        var version = me.versionTuiles = (me.versionTuiles || 0) + 1;
        me.lire('../api/v1/tableau-bord/tuiles', {date: me.jour(), achats: me.prefs.achats || 'saisie', rup: a.rup, frais: frais ? 1 : 0}, function (o) {
            if (version === me.versionTuiles) {
                me.dessinerTuiles(o);
            }
        });
    },

    /**
     * Impression (PDF, A4 paysage) FIDELE a l'ecran (retours du 08/10) : copie de la page telle qu'affichee (en-tete,
     * tuiles, cartes, graphiques SVG, interrupteurs et listes avec la valeur choisie), avec la MEME disposition : colonnes
     * des tuiles et largeur de chaque carte relevees a l'ecran (sur papier, la largeur A4 declencherait sinon la
     * disposition « petit ecran », cartes empilees). La copie garde la largeur de l'ecran et est reduite (zoom) pour
     * tenir sur la largeur de la page. Seuls les boutons d'action (Personnaliser, Actualiser, Imprimer, outils des
     * cartes) ne sont pas imprimes. La mise en page paysage n'est posee que le temps de cette impression.
     */
    imprimer: function () {
        var me = this, racine = me.q('.tb');
        if (!racine) {
            return;
        }
        var ancienne = document.getElementById('tb-impression');
        if (ancienne) {
            ancienne.parentNode.removeChild(ancienne);
        }
        var copie = racine.cloneNode(true);
        /* disposition de l'ecran, element par element (meme ordre dans l'original et la copie) */
        var orig = Ext.Array.slice(racine.querySelectorAll('.tb-tuiles, .tb-grille, .tb-tuile, .tb-carte, select, input'));
        var dest = Ext.Array.slice(copie.querySelectorAll('.tb-tuiles, .tb-grille, .tb-tuile, .tb-carte, select, input'));
        Ext.each(orig, function (o, i) {
            var d = dest[i], cs = window.getComputedStyle(o);
            if (!d) {
                return;
            }
            if (o.classList.contains('tb-tuiles') || o.classList.contains('tb-grille')) {
                d.style.gridTemplateColumns = cs.gridTemplateColumns;
            } else if (o.classList.contains('tb-tuile') || o.classList.contains('tb-carte')) {
                d.style.gridColumn = cs.gridColumnStart + ' / ' + cs.gridColumnEnd;
                d.style.display = cs.display;
            } else if (o.tagName === 'SELECT') {
                Ext.each(Ext.Array.slice(d.options), function (opt, k) {
                    opt.selected = k === o.selectedIndex;
                    if (k === o.selectedIndex) {
                        opt.setAttribute('selected', 'selected');
                    }
                });
            } else {
                d.setAttribute('value', o.value);
                if (o.checked) {
                    d.setAttribute('checked', 'checked');
                }
            }
        });
        Ext.each(Ext.Array.slice(copie.querySelectorAll('[data-tb="perso"], [data-tb="actualiser"], [data-tb="imprimer"], '
                + '[data-tb="perso-rappel"], .tb-bandeau, .tb-tuile-outils, .tb-carte-outils')), function (e) {
            e.parentNode.removeChild(e);
        });
        var esp = copie.querySelector('.tb-esp');
        if (esp) {
            esp.innerHTML = '<span class="tb-imprime-le">Imprimé le ' + Ext.Date.format(new Date(), 'd/m/Y à H:i') + '</span>';
        }
        /* meme largeur qu'a l'ecran, reduite a la largeur utile d'une page A4 paysage (297 - 2 x 8 mm, a 96 ppp) */
        var largeur = Math.round(racine.getBoundingClientRect().width), utile = Math.floor((297 - 16) / 25.4 * 96);
        copie.style.width = largeur + 'px';
        copie.style.zoom = Math.min(1, utile / largeur).toFixed(4);
        var zone = document.createElement('div');
        zone.id = 'tb-impression';
        zone.appendChild(copie);
        document.body.appendChild(zone);
        var page = document.createElement('style');
        page.id = 'tb-page-paysage';
        page.textContent = '@page { size: A4 landscape; margin: 8mm; }';
        document.head.appendChild(page);
        document.documentElement.classList.add('tb-imprime');
        var fin = function () {
            document.documentElement.classList.remove('tb-imprime');
            Ext.each(['tb-impression', 'tb-page-paysage'], function (id) {
                var e = document.getElementById(id);
                if (e) {
                    e.parentNode.removeChild(e);
                }
            });
            window.removeEventListener('afterprint', fin);
        };
        window.addEventListener('afterprint', fin);
        setTimeout(function () {
            window.print();
        }, 50);
    },

    dessinerTuiles: function (o) {
        var me = this, f = me.fmt;
        var poser = function (id, html) {
            var z = me.q('[data-tuile="' + id + '"]');
            if (z) {
                z.innerHTML = html;
            }
        };
        if (!o || !o.success) {
            Ext.each(['ca', 'marge', 'panier', 'achats', 'ruptures'], function (id) {
                poser(id, '<div class="tb-v">—</div><div class="tb-d">indisponible</div>');
            });
            return;
        }
        var ev = o.evolutionJ7;
        poser('ca', '<div class="tb-v">' + f(o.ca) + '</div><div class="tb-d"><b>' + f(o.clients) + '</b> clients'
                + (ev === null || ev === undefined ? '' : ' · <span class="' + (ev >= 0 ? 'tb-hausse' : 'tb-baisse') + '">'
                        + (ev >= 0 ? '+' : '') + String(ev).replace('.', ',') + ' % vs J-7</span>') + '</div>'
                /* retours du 07/10 : comparaison a la veille */
                + (o.caVeille === undefined ? '' : '<div class="tb-d tb-veille">Veille : <b>' + f(o.caVeille) + '</b>'
                        + (o.evolutionVeille === null || o.evolutionVeille === undefined ? ''
                                : ' · <span class="' + (o.evolutionVeille >= 0 ? 'tb-hausse' : 'tb-baisse') + '">'
                                + (o.evolutionVeille >= 0 ? '+' : '') + String(o.evolutionVeille).replace('.', ',') + ' %</span> vs veille') + '</div>'));
        poser('marge', '<div class="tb-v">' + f(o.marge) + '</div><div class="tb-d"><b>' + String(o.tauxMarge).replace('.', ',') + ' %</b> du CA HT</div>');
        poser('panier', '<div class="tb-v">' + f(o.panier) + '</div><div class="tb-d">par client</div>');
        var bl = (me.prefs.achats || 'saisie') === 'bl';
        poser('achats', '<span class="tb-seg tb-seg-tuile" data-seg="achats"><button class="' + (bl ? '' : 'on') + '" data-v="saisie">saisie</button>'
                + '<button class="' + (bl ? 'on' : '') + '" data-v="bl">date BL</button></span>'
                + '<div class="tb-v">' + f(o.achats.ttc) + '</div><div class="tb-d">HT <b>' + f(o.achats.ht) + '</b> + TVA <b>' + f(o.achats.tva)
                + '</b> · <b>' + f(o.achats.bl) + '</b> BL</div>'
                /* retours du 06/10 (4) : ratio vente / achat du jour (CA net TTC / achats TTC) ; plan du 11/12 : pas
                   sur le tableau du charge de commande (il ne montre pas le chiffre d'affaires) */
                + (me.SANS_RATIO_ACHATS ? '' : '<div class="tb-d" title="Chiffre d\'affaires net TTC du jour divisé par les achats TTC du jour">Ratio vente/achat : <b>'
                + (o.achats.ttc > 0 ? (Math.round(o.ca * 100 / o.achats.ttc) / 100).toLocaleString('fr-FR', {minimumFractionDigits: 2}) : '—') + '</b></div>')
                + '<div class="tb-d tb-petit">' + (bl ? 'selon la date figurant sur le BL du grossiste'
                : 'selon la date de saisie (entrée en stock)') + '</div>');
        /* meme libelle que la ligne « Rupture » de la carte Alertes (retours du 07/10) */
        poser('ruptures', '<div class="tb-v tb-clic" data-liste="ruptures" title="Produits à stock zéro, vendus ces 90 derniers jours">' + f(o.ruptures.produits)
                + '</div><div class="tb-d"><span class="tb-baisse">produits à zéro, dont <b>' + f(o.ruptures.vendusRecemment)
                + '</b> vendus ces <b>' + o.ruptures.jours + '</b> derniers jours</span></div>'
                /* plan du 09/11, point 6 : le taux de rupture du menu Prevision (memes parametres, meme chiffre) */
                + (o.ruptures.taux === undefined ? '' : '<div class="tb-d tb-clic" data-liste="tauxRupture" data-taux="' + o.ruptures.taux + '" title="Produits vendus au moins '
                        + o.ruptures.moisVente + ' mois sur les ' + o.ruptures.mois + ' derniers et au moins ' + o.ruptures.quantiteMin
                        + ' unités : part de ceux dont le stock actuel est nul (réglage du menu Prévision). Clic : la liste.">Taux de rupture : <b>'
                        + o.ruptures.taux.toLocaleString('fr-FR') + ' %</b> (' + f(o.ruptures.frequentsAZero) + ' sur ' + f(o.ruptures.frequents) + ' produits fréquents)</div>'));
        me.animerNombres(me.q('[data-tb="tuiles"]'));
    },

    /**
     * Retours du 06/10 (4) : les grands nombres des tuiles defilent jusqu'a leur valeur (0,8 s). Sans effet si
     * l'utilisateur a demande moins d'animations au systeme.
     */
    animerNombres: function (zone) {
        if (!zone || !window.requestAnimationFrame || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) {
            return;
        }
        Ext.each(Ext.Array.slice(zone.querySelectorAll('.tb-v')), function (el) {
            var texte = el.textContent, cible = Number(texte.replace(/[^0-9-]/g, ''));
            if (!texte || isNaN(cible) || !/^[-\d\s\u202f\u00a0.]+$/.test(texte.trim()) || Math.abs(cible) < 2) {
                return;
            }
            var debut = null, duree = 800;
            var pas = function (t) {
                debut = debut || t;
                var k = Math.min(1, (t - debut) / duree), e = 1 - Math.pow(1 - k, 3);
                el.textContent = k < 1 ? Math.round(cible * e).toLocaleString('fr-FR') : texte;
                if (k < 1) {
                    window.requestAnimationFrame(pas);
                }
            };
            window.requestAnimationFrame(pas);
        });
    },

    /* ------------------------------------------------------------------ cartes */

    corps: function (id) {
        return this.q('[data-corps="' + id + '"]');
    },

    outils: function (id) {
        return this.q('[data-outils="' + id + '"]');
    },

    erreur: function (id) {
        var c = this.corps(id);
        if (c) {
            c.innerHTML = '<div class="tb-attente">Données indisponibles. <span class="tb-lien" data-recharger="' + id + '">Réessayer</span></div>';
        }
    },

    chargerCarte: function (id, frais) {
        var me = this, j = me.jour(), fr = frais ? 1 : 0;
        if (!me.corps(id)) {
            return;
        }
        /* Une seule lecture fait foi par carte : la reponse d'une lecture plus ancienne (date changee, actualiser,
           interrupteur) arrivee en retard est ignoree au lieu d'ecraser la bonne. */
        me.versions = me.versions || {};
        var version = me.versions[id] = (me.versions[id] || 0) + 1;
        var lire = function (url, params, suite) {
            me.lire(url, params, function (o) {
                if (me.versions[id] === version) {
                    suite(o);
                }
            });
        };
        var routes = {
            evolution: function () {
                me.dessinerEvolution(fr);
            },
            valorisation: function () {
                lire('../api/v1/tableau-bord/valorisation', {frais: fr}, function (o) {
                    me.dessinerValorisation(o);
                });
            },
            bfr: function () {
                lire('../api/v1/tableau-bord/bfr', {frais: fr}, function (o) {
                    me.dessinerBfr(o);
                });
            },
            encaissements: function () {
                lire('../api/v1/tableau-bord/encaissements', {date: j, frais: fr}, function (o) {
                    me.dessinerEncaissements(o);
                });
            },
            mouvements: function () {
                lire('../api/v1/tableau-bord/mouvements', {date: j, frais: fr}, function (o) {
                    me.dessinerMouvements(o);
                });
            },
            alertes: function () {
                var a = me.alertesPrefs();
                lire('../api/v1/tableau-bord/alertes', Ext.apply({frais: fr}, a), function (o) {
                    me.dessinerAlertes(o);
                });
            },
            frequentation: function () {
                lire('../api/v1/tableau-bord/frequentation', {date: me.dateFreq || j, frais: fr}, function (o) {
                    me.donneesFreq = o;
                    me.dessinerFrequentation();
                });
            },
            affluence: function () {
                lire('../api/v1/tableau-bord/affluence', {date: me.semaineAffluence || j, frais: fr}, function (o) {
                    me.donneesAff = o;
                    me.dessinerAffluence();
                });
            },
            topmois: function () {
                lire('../api/v1/tableau-bord/top-mois', {date: j, limite: 5, frais: fr}, function (o) {
                    me.donneesTopMois = o;
                    me.dessinerTopMois();
                });
            },
            casemaine: function () {
                lire('../api/v1/tableau-bord/ca-semaine', {date: me.semaineCa || j, aujourdhui: j, frais: fr}, function (o) {
                    me.donneesCaSemaine = o;
                    me.dessinerCaSemaine();
                });
            },
            topmarges: function () {
                lire('../api/v1/tableau-bord/top-marges', {date: j, limite: 10, periode: me.periodeMarges(), frais: fr}, function (o) {
                    me.donneesTopMarges = o;
                    me.dessinerTopMarges();
                });
            },
            grossistes: function () {
                lire('../api/v1/tableau-bord/grossistes', {date: j, limite: 5, frais: fr}, function (o) {
                    me.dessinerBarres('grossistes', o, '#7c3aed', 'grossistes');
                });
            },
            topca: function () {
                lire('../api/v1/tableau-bord/top-jour', {date: j, limite: 5, frais: fr}, function (o) {
                    me.dessinerBarres('topca', o && o.success ? {success: true, data: o.ca} : null, '#16a34a', 'topca');
                    me.dessinerBarres('topqte', o && o.success ? {success: true, data: o.quantites} : null, '#0891b2', 'topqte');
                });
            },
            topqte: function () {
                /* Meme route que le top du CA (une lecture, servie par le cache court) : les deux cartes se remplissent. */
                routes.topca();
            },
            tva: function () {
                me.dessinerTva();
            },
            emplacements: function () {
                var axe = me.prefs.empl === 'famille' ? 'famille' : 'emplacement';
                lire('../api/v1/tableau-bord/emplacements', {date: j, limite: 10, axe: axe, frais: fr}, function (o) {
                    me.dessinerBarres('emplacements', o, '#f59e0b', 'emplacements', '<span class="tb-seg" data-seg="empl">'
                            + '<button data-v="emplacement" class="' + (axe === 'emplacement' ? 'on' : '') + '">Emplacement</button>'
                            + '<button data-v="famille" class="' + (axe === 'famille' ? 'on' : '') + '">Famille</button></span> ');
                });
            },
            activite: function () {
                /* meme route et memes chiffres que le menu Activite des equipes (onglet Analyses, bandeau Reperes) */
                lire('../api/v1/activite-equipes/analyses', {debut: j, fin: j}, function (o) {
                    me.dessinerActivite(o);
                    /* plan du 09/11, point 6 : CA conseille du jour, meme route que le menu (indicateur Conseil) */
                    if (o && o.success && o.data) {
                        lire('../api/v1/activite-equipes/indicateurs', {debut: j, fin: j}, function (i) {
                            me.dessinerConseil(i);
                        });
                    }
                });
            },
            tiers: function () {
                lire('../api/v1/tableau-bord/tiers-payants', {date: j, limite: 10, frais: fr}, function (o) {
                    me.dessinerBarres('tiers', o, '#e11d48', 'tiers');
                });
            }
        };
        if (routes[id]) {
            routes[id]();
        } else if (me.routeCarte) {
            /* plan du 11/12, point 1 : cartes propres a un ecran derive (tableau de bord du charge de commande) */
            me.routeCarte(id, lire, j, fr);
        }
    },

    /** Barres horizontales (top 5) avec « Voir plus ». */
    dessinerBarres: function (id, o, couleur, plus, avant) {
        var me = this, c = me.corps(id);
        if (!c) {
            return;
        }
        if (!o || !o.success) {
            me.erreur(id);
            return;
        }
        var l = o.data || [];
        var out = me.outils(id);
        if (out) {
            out.innerHTML = (avant || '') + '<span class="tb-lien" data-plus="' + plus + '">Voir plus →</span>';
        }
        if (!l.length) {
            c.innerHTML = '<div class="tb-attente">Aucune donnée sur la période.</div>';
            return;
        }
        var max = Ext.Array.max(Ext.Array.map(l, function (x) {
            return Number(x.valeur) || 0;
        })) || 1;
        var tot = Ext.Array.sum(Ext.Array.map(l, function (x) {
            return Number(x.valeur) || 0;
        })) || 1;
        /* la liste est deja limitee par le serveur (5 ou 10 selon la carte). Le nombre (clients) est place APRES le
           montant, a droite : un nom long le cachait quand il suivait le libelle (retours du 07/10). */
        var avecNombre = Ext.Array.some(l, function (x) {
            return x.nombre !== undefined;
        });
        c.innerHTML = '<table class="tb-fixe">' + Ext.Array.map(l.slice(0, 10), function (x, i) {
            var nb = x.nombre !== undefined ? ' <span class="tb-note tb-nb" title="' + me.fmt(x.nombre) + ' client(s)">(' + me.fmt(x.nombre) + ')</span>' : '';
            return '<tr><td class="tb-nom1" style="width:' + (avecNombre ? 40 : 46) + '%" title="' + me.esc(x.libelle) + '">' + (i + 1) + '. ' + me.esc(x.libelle) + '</td>'
                    + '<td><div class="tb-barre"><i style="width:' + (x.valeur * 100 / max) + '%;background:' + couleur + '"></i></div></td>'
                    + '<td class="tb-n" style="width:' + (avecNombre ? 28 : 22) + '%;white-space:nowrap"><b>' + me.fmt(x.valeur) + '</b>' + nb + '</td><td class="tb-n tb-note" style="width:11%">'
                    + Math.round(x.valeur * 100 / tot) + ' %</td></tr>';
        }).join('') + '</table>';
    },

    /* --- courbe */

    dessinerEvolution: function (frais) {
        var me = this, an = new Date().getFullYear();
        var annee = Number(me.prefs.annee) || an;
        if (annee > an || annee < an - 2) {
            annee = an;
        }
        var cmp = me.prefs.cmp !== false;
        var out = me.outils('evolution');
        if (out) {
            out.innerHTML = '<label class="tb-note"><input type="checkbox" data-cmp ' + (cmp ? 'checked' : '') + '> comparer à N-1</label>'
                    + '<span class="tb-seg" data-seg="annee">' + [an, an - 1, an - 2].map(function (a) {
                return '<button data-v="' + a + '" class="' + (a === annee ? 'on' : '') + '">' + a + '</button>';
            }).join('') + '</span>';
        }
        me.lire('../api/v1/tableau-bord/evolution', {annee: annee, frais: frais ? 1 : 0}, function (o) {
            if (!o || !o.success) {
                me.erreur('evolution');
                return;
            }
            me.donneesEvolution = o;
            me.tracerCourbe();
        });
    },

    tracerCourbe: function () {
        var me = this, o = me.donneesEvolution, c = me.corps('evolution'), M = testextjs.view.tableaubord.TableauBord.MOIS;
        if (!o || !c) {
            return;
        }
        var cmp = me.prefs.cmp !== false, annee = o.annee, now = new Date();
        var enCours = annee === now.getFullYear();
        /* Annee en cours : les mois clos seulement (le mois en cours, incomplet, est rappele dans la legende). */
        var s1 = o.mois.map(function (v, i) {
            return enCours && i >= now.getMonth() ? null : v / 1e6;
        });
        var s0 = o.precedente.map(function (v) {
            return v / 1e6;
        });
        /* Demande du 28/12 : mois repris d'un autre logiciel (menu « Reprise de l'historique »). Les series Prestige ne
           changent pas ; une serie a part, en orange, donne « Prestige + repris » pour les mois repris seulement. */
        var rep = o.reprisMois || [], repP = o.reprisPrecedente || [];
        var avecRepris = function (serie, repris) {
            return serie.map(function (v, i) {
                return repris[i] > 0 ? ((v || 0) + repris[i] / 1e6) : null;
            });
        };
        var r1 = avecRepris(o.mois.map(function (v) {
            return v / 1e6;
        }), rep), r0 = cmp ? avecRepris(s0, repP) : [];
        var vals = s1.concat(cmp ? s0 : []).concat(r1).concat(r0).filter(function (v) {
            return v !== null;
        });
        if (!vals.length) {
            c.innerHTML = '<div class="tb-attente">Aucune vente sur l\'année.</div>';
            return;
        }
        var w = Math.max(this.largeurUtile(c), 320), h = 280, pg = 56, pd = 14, ph = 26, pb = 34;
        var pas = Math.max(1, Math.pow(10, Math.floor(Math.log10(Math.max.apply(null, vals) || 1))));
        var max = Math.ceil(Math.max.apply(null, vals) / pas) * pas || 1;
        var min = Math.max(0, Math.floor(Math.min.apply(null, vals) / pas) * pas - pas);
        var X = function (i) {
            return pg + i * (w - pg - pd) / 11;
        }, Y = function (v) {
            return ph + (h - ph - pb) * (1 - (v - min) / ((max - min) || 1));
        };
        var nb = function (v) {
            return (Math.round(v * 10) / 10).toLocaleString('fr-FR');
        };
        var s = '<svg width="' + w + '" height="' + h + '" style="display:block">';
        for (var g = min; g <= max + 1e-9; g += pas) {
            s += '<line x1="' + pg + '" x2="' + (w - pd) + '" y1="' + Y(g) + '" y2="' + Y(g) + '" stroke="#e3e9f0"/><text x="' + (pg - 8) + '" y="' + (Y(g) + 4)
                    + '" font-size="12" font-weight="700" fill="#1e3a5f" text-anchor="end">' + nb(g) + ' M</text>';
        }
        s += '<line x1="' + pg + '" x2="' + pg + '" y1="' + (ph - 6) + '" y2="' + (h - pb) + '" stroke="#1e3a5f" stroke-width="2"/>'
                + '<line x1="' + pg + '" x2="' + (w - pd) + '" y1="' + (h - pb) + '" y2="' + (h - pb) + '" stroke="#1e3a5f" stroke-width="2"/>';
        M.forEach(function (m, i) {
            s += '<text x="' + X(i) + '" y="' + (h - 12) + '" font-size="12" font-weight="700" fill="#1e3a5f" text-anchor="middle">' + m + '</text>';
        });
        var pts = function (a) {
            return a.map(function (v, i) {
                return v === null ? null : [X(i), Y(v)];
            }).filter(Boolean);
        };
        if (cmp) {
            s += '<polyline fill="none" stroke="#9fb3c8" stroke-width="1.8" stroke-dasharray="5 4" points="' + pts(s0).map(function (p) {
                return p.join(',');
            }).join(' ') + '"/>';
        }
        var p1 = pts(s1);
        if (p1.length) {
            s += '<path d="M' + p1[0][0] + ',' + (h - pb) + ' L' + p1.map(function (p) {
                return p.join(',');
            }).join(' L') + ' L' + p1[p1.length - 1][0] + ',' + (h - pb) + ' Z" fill="rgba(46,117,182,.10)"/>';
            s += '<polyline fill="none" stroke="#1e3a5f" stroke-width="2.8" points="' + p1.map(function (p) {
                return p.join(',');
            }).join(' ') + '"/>';
        }
        var reprisSvg = function (a, plein) {
            var q = pts(a), t = '';
            if (q.length > 1) {
                t += '<polyline fill="none" stroke="#d97706" stroke-width="2" stroke-dasharray="' + (plein ? '6 3' : '2 4') + '" points="' + q.map(function (p) {
                    return p.join(',');
                }).join(' ') + '"/>';
            }
            a.forEach(function (v, i) {
                if (v !== null) {
                    t += '<circle data-tb="repris" cx="' + X(i) + '" cy="' + Y(v) + '" r="4" fill="#d97706"><title>' + M[i] + ' ' + (plein ? annee : annee - 1)
                            + ' : Prestige + repris ' + nb(v) + ' M FCFA (repris d\'un autre logiciel : ' + nb((plein ? rep : repP)[i] / 1e6) + ' M)</title></circle>';
                }
            });
            return t;
        };
        s += reprisSvg(r1, true) + (cmp ? reprisSvg(r0, false) : '');
        s1.forEach(function (v, i) {
            if (v === null) {
                return;
            }
            var x = X(i), y = Y(v);
            s += '<circle cx="' + x + '" cy="' + y + '" r="3.5" fill="#fff" stroke="#1e3a5f" stroke-width="2"><title>' + M[i] + ' ' + annee + ' : ' + nb(v) + ' M FCFA</title></circle>';
            s += '<text x="' + x + '" y="' + (y + 18) + '" font-size="11" font-weight="700" fill="#1e2a36" text-anchor="middle">' + nb(v) + '</text>';
            var prev = i > 0 ? s1[i - 1] : null;
            if (prev) {
                var pct = Math.round((v / prev - 1) * 100), tx = (pct > 0 ? '+' : '') + pct + '%', col = pct > 0 ? '#16a34a' : pct < 0 ? '#dc2626' : '#64748b', pw = tx.length * 6.5 + 10;
                s += '<rect x="' + (x - pw / 2) + '" y="' + (y - 24) + '" width="' + pw + '" height="15" rx="7.5" fill="' + col + '"/><text x="' + x + '" y="' + (y - 13)
                        + '" font-size="10" font-weight="800" fill="#fff" text-anchor="middle">' + tx + '</text>';
            }
        });
        s += '</svg>';
        var n = s1.filter(function (v) {
            return v !== null;
        }).length;
        var tot = function (a) {
            return a.slice(0, n).reduce(function (x, y) {
                return x + (y || 0);
            }, 0);
        };
        var lg = n ? '<span><i style="background:#1e3a5f"></i>' + annee + ' (jan → ' + M[n - 1].toLowerCase() + ') : <b>' + nb(tot(s1)) + ' M FCFA</b></span>' : '';
        if (cmp && n && tot(s0) > 0) {
            var e = (tot(s1) / tot(s0) - 1) * 100;
            lg += '<span><i style="background:#9fb3c8"></i>' + (annee - 1) + ' même période : ' + nb(tot(s0)) + ' M <b class="' + (e >= 0 ? 'tb-hausse' : 'tb-baisse') + '">'
                    + (e >= 0 ? '+' : '') + nb(e) + ' %</b></span>';
        }
        if (enCours) {
            lg += '<span>' + M[now.getMonth()] + ' en cours : ' + nb(o.mois[now.getMonth()] / 1e6) + ' M (non tracé)</span>';
        }
        var nbRepris = rep.filter(function (v) {
            return v > 0;
        }).length;
        if (nbRepris) {
            var totRepris = rep.reduce(function (x, y) {
                return x + (y || 0);
            }, 0);
            lg += '<span data-tb="legendeRepris"><i style="background:#d97706"></i>Repris d\'un autre logiciel : ' + nbRepris + ' mois, <b data-repris="'
                    + totRepris + '">' + nb(totRepris / 1e6) + ' M FCFA</b> (points orange : Prestige + repris)</span>';
        }
        lg += '<span>Pastilles : évolution par rapport au mois précédent</span>';
        c.innerHTML = s + '<div class="tb-legende">' + lg + '</div>';
    },

    /* --- valorisation */

    dessinerValorisation: function (o) {
        var me = this, c = me.corps('valorisation'), f = function (v) {
            return (Math.round(v / 1e5) / 10).toLocaleString('fr-FR') + ' M';
        };
        if (!c) {
            return;
        }
        if (!o || !o.success) {
            me.erreur('valorisation');
            return;
        }
        var tot = o.total.achat || 1, pr = Math.round(o.rayon.achat * 100 / tot), ps = 100 - pr;
        if (!o.total.achat) {
            pr = 0;
            ps = 0;
        }
        c.innerHTML = '<table><tr><th></th><th class="tb-n">Achat</th><th class="tb-n">Vente</th><th class="tb-n" title="Part dans la valeur du stock (achat)">Part</th></tr>'
                + '<tr><td><i class="tb-puce" style="background:#2E75B6"></i> Rayon</td><td class="tb-n">' + f(o.rayon.achat) + '</td><td class="tb-n">' + f(o.rayon.vente) + '</td><td class="tb-n">' + pr + ' %</td></tr>'
                + '<tr><td><i class="tb-puce" style="background:#9fc3e6"></i> Réserve</td><td class="tb-n">' + f(o.reserve.achat) + '</td><td class="tb-n">' + f(o.reserve.vente) + '</td><td class="tb-n">' + ps + ' %</td></tr>'
                + '<tr><td><b>Total</b></td><td class="tb-n"><b>' + f(o.total.achat) + '</b></td><td class="tb-n"><b>' + f(o.total.vente) + '</b></td><td class="tb-n"><b>100 %</b></td></tr></table>'
                + '<div class="tb-note" style="margin-top:8px">Répartition (valeur d\'achat)</div><div class="tb-empile"><i style="width:' + pr + '%;background:#2E75B6"></i><i style="width:' + ps + '%;background:#9fc3e6"></i></div>'
                + '<div class="tb-encart"><div class="tb-l">Entrés il y a plus d\'un mois, jamais vendus depuis</div>'
                + '<div style="display:flex;gap:16px;align-items:baseline"><div class="tb-v" style="font-size:19px">' + me.fmt(o.dormants.produits) + ' produits</div>'
                + '<div class="tb-d"><b>' + f(o.dormants.valeurAchat) + '</b> FCFA (achat)</div></div><div class="tb-d">' + me.lien('stockmort', 'Voir la liste →')
                + ' · à comparer : <b>' + me.fmt(o.dormants.vendus) + '</b> produits entrés et vendus</div></div>';
    },

    /* --- BFR (plan du 19/11) : synthese ; le detail est dans le menu « BFR » */

    dessinerBfr: function (o) {
        var me = this, c = me.corps('bfr');
        if (!c) {
            return;
        }
        if (!o || !o.success) {
            me.erreur('bfr');
            return;
        }
        var l = function (libelle, v, cle, signe) {
            return '<tr><td>' + libelle + '</td><td class="tb-n" data-bfr="' + cle + '">' + (signe || '') + me.fmt(v) + '</td></tr>';
        };
        var jours = o.joursCalculable ? Number(o.jours).toLocaleString('fr-FR', {minimumFractionDigits: 1, maximumFractionDigits: 1}) + ' j'
                : 'non calculable (CA HT nul)';
        c.innerHTML = '<div style="display:flex;gap:16px;align-items:baseline"><div class="tb-v" style="font-size:22px" data-bfr="bfr">' + me.fmt(o.bfr) + '</div>'
                + '<div class="tb-d">FCFA, soit <b data-bfr="jours">' + jours + '</b> de CA HT</div></div>'
                + '<table style="margin-top:6px">' + l('Stock valorisé (achat)', o.stock.total, 'stock', '+ ')
                + l('Créances clients', o.creances.total, 'creances', '+ ') + l('Dettes fournisseurs', o.dettes.total, 'dettes', '− ') + '</table>'
                + '<div class="tb-note" style="margin-top:6px" data-bfr="mention">' + me.esc(o.mention) + ' ; dettes fiscales et sociales : '
                + me.esc(o.dettes.nonSuivi) + '.</div><div class="tb-d">' + me.lien('bfr', 'Voir le détail →') + '</div>';
    },

    /* --- encaissements */

    dessinerEncaissements: function (o) {
        var me = this, c = me.corps('encaissements');
        var couleurs = ['#1e3a5f', '#17987e', '#7b68c8', '#e08a1e', '#2a9bb3', '#d0576b', '#8a99a8'];
        if (!c) {
            return;
        }
        if (!o || !o.success) {
            me.erreur('encaissements');
            return;
        }
        var modes = o.modes || [];
        var typeVente = me.blocTypeVente(o.typeVente);
        if (!modes.length) {
            c.innerHTML = '<div class="tb-attente">Aucun encaissement ce jour.</div>' + typeVente;
            return;
        }
        var tot = Ext.Array.sum(Ext.Array.pluck(modes, 'montant')) || 1, r = 46, C = 2 * Math.PI * r, off = 0, seg = '';
        modes.forEach(function (m, i) {
            m.c = couleurs[i % couleurs.length];
            var l = m.montant / tot * C;
            seg += '<circle cx="60" cy="60" r="' + r + '" fill="none" stroke="' + m.c + '" stroke-width="20" stroke-dasharray="' + l + ' ' + (C - l)
                    + '" stroke-dashoffset="' + (-off) + '" transform="rotate(-90 60 60)"><title>' + me.esc(m.libelle) + ' : ' + me.fmt(m.montant) + '</title></circle>';
            off += l;
        });
        var t = '<tr><th>Mode</th><th class="tb-n">Montant</th><th class="tb-n">Part</th></tr>';
        modes.forEach(function (m) {
            var mm = !!m.operateurs;
            t += '<tr class="' + (mm ? 'tb-clic' : '') + '"' + (mm ? ' data-mm' : '') + '><td><i class="tb-puce" style="background:' + m.c + '"></i> '
                    + (mm ? '<span class="tb-chevron">' + (me.mmOuvert ? '▾' : '▸') + '</span>' : '') + me.esc(m.libelle) + '</td><td class="tb-n">' + me.fmt(m.montant)
                    + '</td><td class="tb-n">' + (m.montant * 100 / tot).toFixed(1).replace('.', ',') + ' %</td></tr>';
            if (mm && me.mmOuvert) {
                m.operateurs.forEach(function (x) {
                    t += '<tr class="tb-sous-ligne"><td>' + me.esc(x.libelle) + '</td><td class="tb-n">' + me.fmt(x.montant) + '</td><td class="tb-n">'
                            + (x.montant * 100 / m.montant).toFixed(1).replace('.', ',') + ' % <span class="tb-note">du MM</span></td></tr>';
                });
            }
        });
        t += '<tr><td><b>Total</b></td><td class="tb-n"><b>' + me.fmt(tot) + '</b></td><td class="tb-n">100 %</td></tr>';
        me.donneesEnc = o;
        c.innerHTML = '<div class="tb-donut"><svg width="120" height="120">' + seg + '<text x="60" y="56" text-anchor="middle" font-size="10" fill="#5b6b7c">Total</text>'
                + '<text x="60" y="71" text-anchor="middle" font-size="12" font-weight="800" fill="#1e3a5f">' + (tot / 1e6).toFixed(2).replace('.', ',') + ' M</text></svg>'
                + '<div class="tb-note" style="flex:1">' + (Ext.Array.findBy(modes, function (m) {
                    return !!m.operateurs;
                }) ? 'Clic sur <b>Mobile money</b> pour le détail par opérateur.' : '') + '</div></div><table style="margin-top:8px">' + t + '</table>'
                + typeVente;
    },

    /**
     * Retours du 07/10 : le graphique « Type de vente » de l'ancien tableau de bord (Comptant / Crédit / Dépôt, memes
     * chiffres), sous les encaissements : les deux informations ensemble.
     */
    blocTypeVente: function (tv) {
        var me = this;
        if (!tv) {
            return '';
        }
        var parts = [{l: 'Comptant', v: tv.comptant || 0, c: '#17987e', aide: 'Ventes au comptant (VNO) et part payée par les clients des ventes assurées'},
            {l: 'Crédit', v: tv.credit || 0, c: '#1e3a5f', aide: 'Part des ventes assurées prise en charge par les tiers payants'},
            {l: 'Dépôt', v: tv.depot || 0, c: '#e08a1e', aide: 'Ventes de nature dépôt'}];
        var tot = parts[0].v + parts[1].v + parts[2].v;
        var html = '<div class="tb-typevente"><div class="tb-typevente-t">Type de vente</div>';
        if (!tot) {
            return html + '<div class="tb-attente">Aucune vente ce jour.</div></div>';
        }
        var r = 34, C = 2 * Math.PI * r, off = 0, seg = '';
        parts.forEach(function (p) {
            var l = p.v / tot * C;
            seg += '<circle cx="45" cy="45" r="' + r + '" fill="none" stroke="' + p.c + '" stroke-width="16" stroke-dasharray="' + l + ' ' + (C - l)
                    + '" stroke-dashoffset="' + (-off) + '" transform="rotate(-90 45 45)"><title>' + p.l + ' : ' + me.fmt(p.v) + '</title></circle>';
            off += l;
        });
        return html + '<div class="tb-donut"><svg width="90" height="90">' + seg + '</svg><table class="tb-typevente-l">'
                + parts.map(function (p) {
                    return '<tr title="' + me.esc(p.aide) + '"><td><i class="tb-puce" style="background:' + p.c + '"></i> ' + p.l + '</td><td class="tb-n">'
                            + me.fmt(p.v) + '</td><td class="tb-n">' + (p.v * 100 / tot).toFixed(1).replace('.', ',') + ' %</td></tr>';
                }).join('') + '</table></div></div>';
    },

    /* --- mouvements */

    dessinerMouvements: function (o) {
        var me = this, c = me.corps('mouvements');
        if (!c) {
            return;
        }
        if (!o || !o.success) {
            me.erreur('mouvements');
            return;
        }
        var l = o.data || [];
        var lienMenu = me.menu('mvtcaissemanager');
        var html = '<table><tr><th>Mouvement</th><th class="tb-n">Montant</th></tr>' + (l.length ? Ext.Array.map(l, function (x) {
            return '<tr class="' + (lienMenu ? 'tb-clic' : '') + '"' + (lienMenu ? ' data-menu="mvtcaissemanager"' : '') + '><td>' + me.esc(x.libelle) + '</td><td class="tb-n '
                    + (x.sortie ? 'tb-baisse' : 'tb-hausse') + '">' + me.fmt(x.montant) + '</td></tr>';
        }).join('') : '<tr><td colspan="2" class="tb-note">Aucun mouvement ce jour.</td></tr>')
                + '<tr><td><b>Solde</b></td><td class="tb-n"><b>' + me.fmt(o.solde) + '</b></td></tr></table>'
                + '<div class="tb-note" style="margin-top:6px">Hors ventes. Entrées en vert, sorties en rouge.' + (lienMenu ? ' Clic : écran des mouvements de caisse.' : '') + '</div>'
                + me.rapportTicketMonnaie(o.ticketMonnaie);
        c.innerHTML = html;
    },

    /* Retour du 03/12 : rapport du ticket monnaie du jour, sous les mouvements de caisse (memes chiffres que la base :
     * encours de fin = debut + crees - utilises - rembourses - annules + corrections). Montre si le ticket monnaie est
     * active ou s'il a un encours ou un mouvement ; clic : menu « Tickets monnaie » s'il est dans le menu. */
    rapportTicketMonnaie: function (tm) {
        var me = this;
        /* Demande du 04/12 (capitale) : ticket monnaie inactif = aucune partie « Ticket monnaie » dans la carte,
           meme s'il reste un encours ou un mouvement ; le menu « Tickets monnaie » les montre toujours. */
        if (!tm || !tm.actif) {
            return '';
        }
        var lien = me.menu('ticketsmonnaie');
        var attr = lien ? ' class="tb-clic" data-menu="ticketsmonnaie"' : '';
        var ligne = function (k, libelle, classe) {
            var x = tm[k] || {nombre: 0, montant: 0};
            return '<tr' + attr + ' data-tm="' + k + '"><td>' + libelle + ' <span class="tb-note">(' + x.nombre + ')</span></td><td class="tb-n '
                    + (x.nombre ? classe : '') + '">' + me.fmt(x.montant) + '</td></tr>';
        };
        return '<div class="tb-tm" style="margin-top:10px"><div class="vb-titre" style="font-weight:600;margin-bottom:4px">Ticket monnaie du jour</div>'
                + '<table><tr><th>Tickets</th><th class="tb-n">Montant</th></tr>'
                + '<tr' + attr + ' data-tm="encoursDebut"><td>Encours au début du jour</td><td class="tb-n">' + me.fmt(tm.encoursDebut) + '</td></tr>'
                + ligne('crees', 'Créés', 'tb-hausse') + ligne('utilises', 'Utilisés en vente', 'tb-baisse')
                + ligne('rembourses', 'Remboursés', 'tb-baisse') + ligne('annules', 'Annulés', 'tb-baisse')
                + (tm.corrections && tm.corrections.nombre ? ligne('corrections', 'Corrections', '') : '')
                + '<tr' + attr + ' data-tm="encoursFin"><td><b>Encours en fin de jour</b></td><td class="tb-n"><b>' + me.fmt(tm.encoursFin) + '</b></td></tr></table>'
                + '<div class="tb-note" style="margin-top:6px">Monnaie gardée par les clients, toutes caisses.' + (lien ? ' Clic : écran « Tickets monnaie ».' : '') + '</div></div>';
    },

    /* --- alertes */

    dessinerAlertes: function (o) {
        var me = this, c = me.corps('alertes'), a = me.alertesPrefs();
        if (!c) {
            return;
        }
        if (!o || !o.success) {
            me.erreur('alertes');
            return;
        }
        var out = me.outils('alertes');
        if (out) {
            out.innerHTML = '<span class="tb-lien" data-periodes title="Régler les périodes des alertes"><i class="fa-solid fa-gear"></i> Périodes</span>';
        }
        var ligne = function (attr, pastille, classe, texte) {
            return '<tr class="tb-clic" ' + attr + '><td style="width:118px"><span class="tb-pastille ' + classe + '">' + pastille + '</span></td><td>' + texte + '</td></tr>';
        };
        var menuOu = function (x) {
            return me.menu(x) ? 'data-menu="' + x + '"' : '';
        };
        /* plan du 29/11, point 4 : une alerte decochee n'est ni lue par le serveur ni affichee */
        var off = me.alertesDecochees(), vu = function (k) {
            return off.indexOf(k) < 0;
        };
        var si = function (k, champ, html) {
            return vu(k) && o[champ] !== undefined ? html() : '';
        };
        var ev = a.ev, j = function (n) {
            return n === 1 ? 'aujourd\'hui' : 'ces <b>' + n + '</b> derniers jours';
        };
        var coches = me.ALERTES.map(function (x) {
            return '<label class="tb-coche"><input type="checkbox" data-off="' + x[0] + '"' + (vu(x[0]) ? ' checked' : '') + '> ' + x[1] + '</label>';
        }).join('');
        var imp = o.impayes || {}, ip = imp.partielles || {};
        /* plan du 11/12, point 1 : un ecran derive ne montre que les reglages de ses alertes (REGLAGES_ALERTES) */
        var reglage = function (cle, html) {
            return !me.REGLAGES_ALERTES || me.REGLAGES_ALERTES.indexOf(cle) >= 0 ? html : '';
        };
        c.innerHTML = '<div class="tb-reglage' + (me.reglageOuvert ? ' ouvert' : '') + '">'
                + reglage('per', '<label>Péremption sous <input type="number" min="1" max="24" value="' + a.per + '" data-p="per"> mois</label>')
                + reglage('rup', '<label>Ruptures vendues depuis <input type="number" min="1" max="90" value="' + a.rup + '" data-p="rup"> jours</label>')
                + reglage('ren', '<label>Renouvellements sous <input type="number" min="0" max="60" value="' + a.ren + '" data-p="ren"> jours</label>')
                + reglage('sug', '<label>Suggestions de commande clôturées depuis <input type="number" min="0" max="60" value="' + a.sug + '" data-p="sug"> jours</label>')
                + reglage('nv', '<label>Articles entrés non vendus depuis <input type="number" min="1" max="365" value="' + a.nv + '" data-p="nv"> jours</label>')
                + reglage('cr', '<label>Articles créés ces <input type="number" min="1" max="365" value="' + a.cr + '" data-p="cr"> derniers jours</label>')
                + reglage('ev', '<label>' + (me.LIBELLE_PERIODE_EV || 'Retours, ventes annulées, ajustements, prix') + ' : ces <input type="number" min="1" max="365" value="' + a.ev + '" data-p="ev"> derniers jours</label>')
                + reglage('imp', '<label>Impayés : au moins <input type="number" min="1" max="99" value="' + a.imp + '" data-p="imp"> factures impayées</label>')
                + '<div class="tb-reglage-titre">Alertes affichées (décochée : rien n\'est lu)</div><div class="tb-coches">' + coches + '</div>'
                + '<div class="tb-note">Enregistré pour votre compte. La période des ruptures vaut aussi pour la tuile « Ruptures ».</div></div>'
                + '<table>' + si('ruptures', 'ruptures', function () {
                    return ligne('data-liste="ruptures"', 'Rupture', 'p-r', '<b>' + me.fmt(o.ruptures.produits) + '</b> produits à zéro, dont <b>' + me.fmt(o.ruptures.vendusRecemment)
                            + '</b> vendus ces <b>' + a.rup + '</b> derniers jours');
                })
                + si('peremptions', 'peremptions', function () {
                    return ligne('data-liste="peremptions"', 'Péremption', 'p-a', '<b>' + me.fmt(o.peremptions.lots) + '</b> lots périment sous <b>' + a.per + '</b> mois ('
                            + (Math.round(o.peremptions.valeurAchat / 1e5) / 10).toLocaleString('fr-FR') + ' M)');
                })
                /* demande 60 : compteurs absents de la reponse sans le droit « Voir les suggestions de reserve » */
                + si('reserve', 'suggestionsReserve', function () {
                    return ligne(menuOu('reservemanager'), 'Sugg. réserve', 'p-b', '<b>' + me.fmt(o.suggestionsReserve) + '</b> suggestions de réserve à traiter');
                })
                + si('rayon', 'suggestionsRayon', function () {
                    return ligne('data-liste="rayon"', 'Sugg. rayon', 'p-b', '<b>' + me.fmt(o.suggestionsRayon) + '</b> suggestions de rayon à traiter');
                })
                + si('commande', 'suggestionsCommande', function () {
                    return ligne(menuOu('i_sugg_manager'), 'Sugg. commande', 'p-v', '<b>' + me.fmt(o.suggestionsCommande.cloturees) + '</b> suggestions de commande clôturées depuis <b>'
                            + a.sug + '</b> j, non commandées');
                })
                + si('renouvellements', 'renouvellements', function () {
                    return ligne(menuOu('ordonnanceclient'), 'Renouvellement', 'p-g', '<b>' + me.fmt(o.renouvellements.patients) + '</b> ordonnances à renouveler sous <b>' + a.ren + '</b> j');
                })
                /* retours du 22/11 (lot 10) : les avoirs en cours s'ouvrent dans une fenetre, au-dessus du tableau de bord */
                + si('avoirs', 'avoirs', function () {
                    return ligne(me.menu('venteavoirmanager') ? 'data-avoirs="' + me.esc(o.avoirsDepuis || '') + '"' : '', 'Avoirs', 'p-a', '<b>' + me.fmt(o.avoirs) + '</b> ventes en avoir en cours');
                })
                + si('negatifs', 'negatifs', function () {
                    return ligne('data-liste="negatifs"', 'Stock négatif', 'p-r', '<b>' + me.fmt(o.negatifs) + '</b> articles en stock négatif');
                })
                /* retours du 06/10 (4) : articles commandes (entres en stock) et jamais vendus depuis */
                + si('nonvendus', 'nonVendus', function () {
                    return ligne('data-liste="nonvendus"', 'Entrés non vendus', 'p-a', '<b>' + me.fmt((o.nonVendus || {}).produits || 0) + '</b> articles entrés depuis <b>'
                            + a.nv + '</b> j et pas vendus depuis');
                })
                /* retour du 22/11 (lot 9) : articles crees sur la periode, liste et impression au clic */
                + si('crees', 'crees', function () {
                    return ligne('data-liste="crees"', 'Articles créés', 'p-v', '<b>' + me.fmt(o.crees.produits || 0) + '</b> articles créés ces <b>'
                            + (o.crees.jours || a.cr) + '</b> derniers jours');
                })
                /* plan du 29/11, point 4 : clic → detail groupe, consultable et imprimable */
                + si('retours', 'retours', function () {
                    return ligne('data-evt="retours"', 'Retours fourn.', 'p-a', '<b>' + me.fmt(o.retours.nombre) + '</b> retours fournisseurs sur <b>' + me.fmt(o.retours.bl)
                            + '</b> BL ' + j(ev) + ' (' + me.fmt(o.retours.quantite) + ' unités)');
                })
                + si('annulees', 'annulees', function () {
                    return ligne('data-evt="annulees"', 'Ventes annulées', 'p-r', '<b>' + me.fmt(o.annulees.nombre) + '</b> ventes annulées ' + j(ev) + ' (' + me.fmt(o.annulees.montant) + ')');
                })
                + si('ajustements', 'ajustements', function () {
                    return ligne('data-evt="ajustements"', 'Ajustements', 'p-b', '<b>' + me.fmt(o.ajustements.nombre) + '</b> ajustements ' + j(ev) + ' (' + me.fmt(o.ajustements.lignes) + ' lignes)');
                })
                + si('prix', 'prix', function () {
                    return ligne('data-evt="prix"', 'Prix modifiés', 'p-v', '<b>' + me.fmt(o.prix.nombre) + '</b> modifications de prix ' + j(ev) + ' (' + me.fmt(o.prix.produits) + ' produits)');
                })
                + si('impayes', 'impayes', function () {
                    return ligne('data-evt="impayes"', 'Impayés', 'p-r', '<b>' + me.fmt(imp.organismes) + '</b> organismes avec au moins <b>' + (imp.seuil || a.imp) + '</b> factures impayées (<b>'
                            + me.fmt(imp.factures) + '</b> factures, reste ' + me.fmt(imp.montant) + ')' + (ip.factures ? ' ; <b>' + me.fmt(ip.factures) + '</b> réglées en partie : réglé '
                            + me.fmt(ip.regle) + ', reste ' + me.fmt(ip.reste) : ''));
                })
                /* demande du 28/12, points 2 et 6 : absents de la reponse sans le droit, ou si le controle est desactive */
                + si('reimpressions', 'reimpressions', function () {
                    var n = o.reimpressions.nombre;
                    return ligne('data-reimpressions', 'Réimpressions', 'p-r', '<b>' + me.fmt(n) + '</b> ticket' + (n > 1 ? 's' : '') + ' réimprimé' + (n > 1 ? 's' : '') + ' aujourd\'hui'
                            + (n ? ' par <b>' + me.fmt(o.reimpressions.utilisateurs) + '</b> utilisateur' + (o.reimpressions.utilisateurs > 1 ? 's' : '') : ''));
                })
                + si('tvabl', 'tvaBl', function () {
                    var n = o.tvaBl.nombre;
                    return ligne(me.menu('etatscontrolemanager') ? 'data-tvabl="' + o.tvaBl.jours + '"' : '', 'TVA des BL', 'p-r', '<b>' + me.fmt(n) + '</b> BL à TVA incohérente, entré' + (n > 1 ? 's' : '')
                            + ' ces <b>' + o.tvaBl.jours + '</b> derniers jours');
                }) + '</table>'
                + (off.length ? '<div class="tb-note" style="margin-top:6px">' + off.length + ' alerte(s) masquée(s) : <span class="tb-lien" data-periodes>Réglages</span>.</div>' : '')
                + '<div class="tb-note" style="margin-top:6px">Ruptures, péremptions, rayon, stock négatif, entrés non vendus, articles créés, retours, ventes annulées, ajustements, prix, impayés, réimpressions : clic → liste. Autres lignes : ouvre le menu.</div>';
    },

    /**
     * Alertes actives (bulle de l'accueil, 11/12) : les lignes que la carte « Alertes » affiche (alerte cochee et
     * presente dans la reponse, comme dessinerAlertes) dont le nombre principal n'est pas nul. Rend leurs cles.
     */
    NOMBRES_ALERTES: {
        ruptures: ['ruptures', 'produits'], peremptions: ['peremptions', 'lots'], reserve: ['suggestionsReserve'],
        rayon: ['suggestionsRayon'], commande: ['suggestionsCommande', 'cloturees'], renouvellements: ['renouvellements', 'patients'],
        avoirs: ['avoirs'], negatifs: ['negatifs'], nonvendus: ['nonVendus', 'produits'], crees: ['crees', 'produits'],
        retours: ['retours', 'nombre'], annulees: ['annulees', 'nombre'], ajustements: ['ajustements', 'nombre'],
        prix: ['prix', 'nombre'], impayes: ['impayes', 'organismes'], reimpressions: ['reimpressions', 'nombre'],
        tvabl: ['tvaBl', 'nombre']
    },

    alertesActives: function (o) {
        var me = this, off = me.alertesDecochees(), r = [];
        Ext.Object.each(me.NOMBRES_ALERTES, function (k, chemin) {
            var v = o ? o[chemin[0]] : undefined;
            if (off.indexOf(k) >= 0 || v === undefined) {
                return;
            }
            if (chemin[1]) {
                v = (v || {})[chemin[1]];
            }
            if ((Number(v) || 0) > 0) {
                r.push(k);
            }
        });
        return r;
    },

    /** Plan du 29/11, point 4 : les alertes que l'on peut cocher ou decocher (cle, libelle), ordre de la carte. */
    ALERTES: [['ruptures', 'Ruptures'], ['peremptions', 'Péremptions'], ['reserve', 'Sugg. réserve'], ['rayon', 'Sugg. rayon'], ['commande', 'Sugg. commande'],
        ['renouvellements', 'Renouvellements'], ['avoirs', 'Avoirs'], ['negatifs', 'Stock négatif'], ['nonvendus', 'Entrés non vendus'], ['crees', 'Articles créés'],
        ['retours', 'Retours fournisseurs'], ['annulees', 'Ventes annulées'], ['ajustements', 'Ajustements'], ['prix', 'Modifications de prix'], ['impayes', 'Factures impayées'],
        ['reimpressions', 'Tickets réimprimés'], ['tvabl', 'BL à TVA incohérente']],

    alertesDecochees: function () {
        var s = this.alertesPrefs().off || '';
        return s ? s.split(',') : [];
    },

    /** Plan du 29/11, point 4 : detail groupe d'une nouvelle alerte (fenetre, impression de la liste complete). */
    listeEvenements: function (type) {
        var me = this, a = me.alertesPrefs(), p = {type: type, ev: a.ev, imp: a.imp};
        me.lire('../api/v1/tableau-bord/alertes/evenements', p, function (o) {
            if (!o || !o.success) {
                me.fenetre('Alerte', '<div class="tb-attente">Liste indisponible.</div>');
                return;
            }
            var col = o.colonnes || [], dr = o.droite || [];
            var entete = '<tr>' + col.map(function (x, i) {
                return '<th' + (dr[i] ? ' class="tb-n"' : '') + (i === 1 ? ' style="width:30%"' : '') + '>' + me.esc(x) + '</th>';
            }).join('') + '</tr>';
            var cellule = function (v, i) {
                return '<td class="' + (dr[i] ? 'tb-n' : 'tb-nom1') + '"' + (dr[i] ? '' : ' title="' + me.esc(v) + '"') + '>' + (typeof v === 'number' ? me.fmt(v) : me.esc(v)) + '</td>';
            };
            var html = (o.groupes || []).map(function (g) {
                return '<div class="tb-groupe" data-groupe="' + me.esc(g.cle) + '"><div class="tb-groupe-titre">' + me.esc(g.titre) + ' <span class="tb-note">(' + g.nombreLignes + ' ligne'
                        + (g.nombreLignes > 1 ? 's' : '') + ')</span></div><table class="tb-fixe">' + entete + g.lignes.map(function (l) {
                    return '<tr>' + l.cellules.map(cellule).join('') + '</tr>';
                }).join('') + '</table></div>';
            }).join('');
            var compte = type === 'impayes' ? o.nombreGroupes + ' organisme(s)' : o.nombreGroupes + (type === 'retours' ? ' BL' : type === 'annulees' ? ' vente(s)' : type === 'ajustements' ? ' ajustement(s)' : ' groupe(s)')
                    + ', ' + o.nombreLignes + ' ligne(s)';
            var periode = type === 'impayes' ? 'au moins ' + o.seuil + ' factures impayées' : (o.jours === 1 ? 'aujourd\'hui' : 'ces ' + o.jours + ' derniers jours');
            var tronque = type !== 'impayes' && o.nombreLignes >= 2000;
            me.fenetre(o.titre + ' — ' + periode + ' (' + compte + ')', (html || '<div class="tb-attente">Aucune ligne.</div>')
                    + (tronque ? '<div class="tb-note" style="margin-top:8px">Les 2 000 premières lignes ; l\'impression donne la liste complète.</div>' : ''),
                    null, '../api/v1/tableau-bord/alertes/evenements/pdf?' + Ext.Object.toQueryString(p), 980);
        });
    },

    /* --- carte d'affluence (retour du 24/10) : ventes par jour et par heure, semaine choisie avec ◀ ▶ */

    JOURS_AFF: ['', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'],

    /* semaine affichee : decalage de « pas » semaines depuis la semaine regardee (null = semaine du jour) */
    changerSemaineAffluence: function (pas) {
        var me = this, base = Ext.Date.parse(me.semaineAffluence || me.jour(), 'Y-m-d');
        if (pas === 0) {
            me.semaineAffluence = null;
        } else {
            me.semaineAffluence = Ext.Date.format(Ext.Date.add(base, Ext.Date.DAY, 7 * pas), 'Y-m-d');
        }
        me.chargerCarte('affluence');
    },

    dessinerAffluence: function () {
        var me = this, o = me.donneesAff, c = me.corps('affluence'), out = me.outils('affluence');
        if (!c) {
            return;
        }
        if (!o || !o.success) {
            me.erreur('affluence');
            return;
        }
        var d = Ext.Date.parse(o.debut, 'Y-m-d'), f = Ext.Date.parse(o.fin, 'Y-m-d'), jour = Ext.Date.parse(me.jour(), 'Y-m-d');
        var courante = jour >= d && jour <= Ext.Date.add(f, Ext.Date.DAY, 1);
        if (out) {
            out.innerHTML = '<span class="tb-seg"><button data-aff="prec" title="Semaine précédente">◀</button>'
                    + '<button data-aff="libelle" class="on" style="cursor:default">Semaine du ' + Ext.Date.format(d, 'd/m') + ' au ' + Ext.Date.format(f, 'd/m') + '</button>'
                    + '<button data-aff="suiv" title="Semaine suivante"' + (courante ? ' disabled style="opacity:.4;cursor:default"' : '') + '>▶</button></span> '
                    + (courante ? '' : '<span class="tb-lien" data-aff="courante">Cette semaine</span>');
        }
        var m = {}, max = 0, hmin = 24, hmax = -1, total = 0, pic = null;
        (o.cases || []).forEach(function (x) {
            m[x.jour * 100 + x.heure] = x;
            total += x.ventes;
            if (x.ventes > max) {
                max = x.ventes;
                pic = x;
            }
            hmin = Math.min(hmin, x.heure);
            hmax = Math.max(hmax, x.heure);
        });
        if (!total) {
            c.innerHTML = '<div class="tb-attente">Aucune vente cette semaine.</div>';
            return;
        }
        var html = '<table class="tb-aff" style="border-collapse:separate;border-spacing:3px;width:100%;font-size:11px;table-layout:fixed">'
                + '<tr><th style="width:74px"></th>';
        for (var h = hmin; h <= hmax; h++) {
            html += '<th style="font-weight:700;color:#1e3a5f">' + h + ' h</th>';
        }
        html += '</tr>';
        for (var j = 1; j <= 7; j++) {
            html += '<tr><th style="text-align:right;padding-right:6px;font-weight:700;color:#1e3a5f">' + me.JOURS_AFF[j] + '</th>';
            for (var h2 = hmin; h2 <= hmax; h2++) {
                var x = m[j * 100 + h2], v = x ? x.ventes : 0, t = max ? v / max : 0;
                /* du clair au cyan fonce ; chiffre blanc sur les cases foncees */
                var fond = v ? 'rgba(8,145,178,' + (0.10 + 0.90 * t).toFixed(2) + ')' : '#f1f5f9';
                html += '<td data-n="' + v + '" title="' + me.JOURS_AFF[j] + ' ' + h2 + ' h – ' + (h2 + 1) + ' h : ' + me.fmt(v) + ' vente' + (v > 1 ? 's' : '')
                        + (x && x.ca ? ' — ' + me.fmt(x.ca) + ' F' : '') + '" style="height:26px;text-align:center;border-radius:4px;background:' + fond
                        + ';color:' + (t > 0.55 ? '#fff' : '#0f172a') + ';font-weight:' + (t > 0.8 ? '700' : '400') + '">' + (v ? me.fmt(v) : '') + '</td>';
            }
            html += '</tr>';
        }
        html += '</table><div class="tb-note" style="margin-top:6px">' + me.fmt(total) + ' ventes sur la semaine'
                + (pic ? ' — plus forte affluence : ' + me.JOURS_AFF[pic.jour].toLowerCase() + ' ' + pic.heure + ' h – ' + (pic.heure + 1) + ' h (' + me.fmt(pic.ventes) + ' ventes)' : '')
                + '. Plus la case est foncée, plus il y a de ventes : pour placer présences et pauses.</div>';
        c.innerHTML = html;
    },

    /* --- CA par semaine (plan du 08/12, point 8) : semaine du lundi au dimanche, au choix (◀ ▶, calendrier, cette
       semaine) ; jamais apres aujourd'hui. Memes ventes que la tuile « CA net du jour ». */

    choisirSemaineCa: function (valeur) {
        var me = this, auj = me.jour();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(valeur || '') || !Ext.Date.parse(valeur, 'Y-m-d')) {
            return;
        }
        me.semaineCa = valeur >= auj ? null : valeur;
        me.chargerCarte('casemaine');
    },

    changerSemaineCa: function (sens) {
        var me = this;
        if (sens === 'courante') {
            me.choisirSemaineCa(me.jour());
            return;
        }
        var d = Ext.Date.parse(me.semaineCa || me.jour(), 'Y-m-d');
        me.choisirSemaineCa(Ext.Date.format(Ext.Date.add(d, Ext.Date.DAY, sens === 'prec' ? -7 : 7), 'Y-m-d'));
    },

    dessinerCaSemaine: function () {
        var me = this, o = me.donneesCaSemaine, c = me.corps('casemaine');
        if (!c) {
            return;
        }
        if (!o || !o.success) {
            me.erreur('casemaine');
            return;
        }
        var auj = me.jour(), choisi = me.semaineCa || auj, courante = !me.semaineCa;
        var jj = function (iso) {
            return String(iso).split('-').reverse().slice(0, 2).join('/');
        };
        var noms = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
        var out = me.outils('casemaine');
        if (out) {
            out.innerHTML = '<span class="tb-freq-date"><span class="tb-seg"><button data-cs="prec" title="Semaine précédente">◀</button>'
                    + '<button data-cs="suiv" title="Semaine suivante"' + (courante ? ' disabled' : '') + '>▶</button></span> '
                    + '<input type="date" class="tb-select" data-csjour="1" title="Un jour de la semaine voulue" value="' + choisi + '" max="' + auj + '"> '
                    + (courante ? '<span class="tb-note">cette semaine</span>' : '<span class="tb-lien" data-cs="courante">Cette semaine</span>') + '</span>';
        }
        var j = o.jours || [], p = o.precedente || [];
        var max = Math.max.apply(null, j.concat(p).map(function (x) {
            return Math.max(0, x.ca || 0);
        }).concat([1]));
        var evo = o.evolution;
        var fleche = evo === null || evo === undefined ? '' : '<span class="tb-cs-evo" style="color:' + (evo >= 0 ? '#16a34a' : '#dc2626') + ';font-weight:bold">'
                + (evo >= 0 ? '▲ +' : '▼ ') + String(evo).replace('.', ',') + ' %</span>';
        var lignes = j.map(function (x, i) {
            var y = p[i] || {ca: 0};
            return '<tr data-cs-jour="' + x.date + '" data-ca="' + x.ca + '" data-ca-prec="' + y.ca + '"><td>' + noms[i] + ' ' + jj(x.date) + '</td>'
                    + '<td class="tb-n">' + (x.futur ? '<span class="tb-note">—</span>' : '<b>' + me.fmt(x.ca) + '</b>') + '</td>'
                    + '<td><div class="tb-barre"><i style="width:' + (x.futur ? 0 : Math.max(0, x.ca) * 100 / max) + '%;background:#2E75B6"></i></div>'
                    + '<div class="tb-barre" style="margin-top:2px"><i style="width:' + (Math.max(0, y.ca) * 100 / max) + '%;background:#9ca3af"></i></div></td>'
                    + '<td class="tb-n tb-note">' + me.fmt(y.ca) + '</td></tr>';
        }).join('');
        c.innerHTML = '<div class="tb-cs-tete"><div class="tb-l">CA net ' + (courante ? 'de la semaine en cours' : 'de la semaine') + ' (du ' + jj(o.lundi) + ' au '
                + jj(j.length ? j[6].date : o.lundi) + ')</div><div class="tb-v tb-cs-total" data-total="' + o.semaine + '">' + me.fmt(o.semaine) + ' ' + fleche + '</div>'
                + '<div class="tb-note tb-cs-comparaison">Semaine précédente' + (o.joursEcoules < 7 ? ', mêmes jours (' + o.joursEcoules + ' j)' : '') + ' : <b data-a-date="'
                + o.precedenteADate + '">' + me.fmt(o.precedenteADate) + '</b>' + (o.joursEcoules < 7 ? ' · complète : <b data-complete="' + o.precedenteComplete + '">'
                + me.fmt(o.precedenteComplete) + '</b>' : '') + '</div></div>'
                + '<table class="tb-fixe tb-casemaine" style="margin-top:6px"><tr><th style="width:24%">Jour</th><th class="tb-n" style="width:22%">Semaine</th>'
                + '<th style="width:32%"></th><th class="tb-n" style="width:22%">Sem. préc.</th></tr>' + lignes + '</table>'
                + '<div class="tb-note" style="margin-top:6px">CA net TTC (remises déduites), mêmes ventes que la tuile « CA net du jour » ; '
                + '<span style="color:#2E75B6">■</span> semaine, <span style="color:#9ca3af">■</span> semaine précédente.</div>';
    },

    /* --- frequentation : date au choix (plan du 21/11) : ◀ Veille, calendrier, Aujourd'hui. La semaine affichee va du
       lundi au jour choisi ; la semaine precedente suit. Jamais apres aujourd'hui. */

    dateFreqCourante: function () {
        return this.dateFreq || this.jour();
    },

    outilsDateFreq: function () {
        var me = this, d = me.dateFreqCourante(), auj = me.jour();
        return '<span class="tb-freq-date" data-freqdate="1"><span class="tb-seg"><button data-fd="veille" title="Jour précédent">◀ Veille</button></span> '
                + '<input type="date" class="tb-select" data-freqjour="1" title="Date de la fréquentation" value="' + d + '" max="' + auj + '"> '
                + (d === auj ? '<span class="tb-note">aujourd\'hui</span>' : '<span class="tb-lien" data-fd="aujourdhui">Aujourd\'hui</span>') + '</span>';
    },

    choisirDateFreq: function (valeur) {
        var me = this, auj = me.jour();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(valeur || '') || !Ext.Date.parse(valeur, 'Y-m-d')) {
            return;
        }
        me.dateFreq = valeur >= auj ? null : valeur;
        me.chargerCarte('frequentation');
    },

    /* --- frequentation (retours du 06/10) : ventes par tranche de 2 h, semaine precedente / semaine en cours */

    dessinerFrequentation: function () {
        var me = this, o = me.donneesFreq, c = me.corps('frequentation');
        if (!c) {
            return;
        }
        if (!o || !o.success) {
            me.erreur('frequentation');
            return;
        }
        var moy = me.prefs.freq !== 'total';
        var pas = Math.min(6, Math.max(1, parseInt(me.prefs.tranche, 10) || 2));
        var out = me.outils('frequentation');
        if (out) {
            out.innerHTML = '<select class="tb-select" data-tranche="1" title="Tranche horaire">' + [1, 2, 3, 4, 5, 6].map(function (n) {
                return '<option value="' + n + '"' + (n === pas ? ' selected' : '') + '>Tranche de ' + n + ' h</option>';
            }).join('') + '</select> <span class="tb-seg" data-seg="freq"><button data-v="moyenne" class="' + (moy ? 'on' : '') + '">Moyenne par jour</button>'
                    + '<button data-v="total" class="' + (moy ? '' : 'on') + '">Total de la semaine</button></span> ' + me.outilsDateFreq();
        }
        /* Ventes par heure (24 cases) regroupees par tranche de « pas » heures ; repli sur les tranches de 2 h. */
        var regrouper = function (sem) {
            var h = sem.ventesH, n = Math.ceil(24 / pas), r = [], ca = [];
            for (var k = 0; k < n; k++) {
                r[k] = 0;
                ca[k] = 0;
            }
            if (!h) {
                (sem.ventes || []).forEach(function (v, i) {
                    r[Math.floor(i * 2 / pas)] += v || 0;
                    ca[Math.floor(i * 2 / pas)] += (sem.ca || [])[i] || 0;
                });
            } else {
                h.forEach(function (v, i) {
                    r[Math.floor(i / pas)] += v || 0;
                    ca[Math.floor(i / pas)] += (sem.caH || [])[i] || 0;
                });
            }
            return {ventes: r, ca: ca, caTotal: Ext.Array.sum(ca), jours: sem.jours, debut: sem.debut, fin: sem.fin};
        };
        var p = regrouper(o.precedente), s = regrouper(o.semaine);
        var val = function (sem, i) {
            var v = sem.ventes[i] || 0;
            return moy ? (sem.jours ? v / sem.jours : 0) : v;
        };
        /* retours du 06/10 (4) : part de la tranche dans le chiffre d'affaires de la semaine */
        var partCa = function (sem, i) {
            return sem.caTotal > 0 ? ' — ' + (Math.round(sem.ca[i] * 1000 / sem.caTotal) / 10).toLocaleString('fr-FR') + ' % du CA de la semaine' : '';
        };
        var etiquette = function (i) {
            return (i * pas) + 'h-' + Math.min(24, i * pas + pas) + 'h';
        };
        /* Plan du 21/11, point 2 : toute la journee est representee, de 0 h a 24 h, tranches sans vente comprises (avant :
           seules les tranches avec au moins une vente etaient dessinees, 0-6 h et 22-24 h disparaissaient). */
        var tranches = [], venteSurDeuxSemaines = false;
        for (var i = 0; i < p.ventes.length; i++) {
            tranches.push(i);
            venteSurDeuxSemaines = venteSurDeuxSemaines || (p.ventes[i] || 0) + (s.ventes[i] || 0) > 0;
        }
        if (!venteSurDeuxSemaines) {
            c.innerHTML = '<div class="tb-attente">Aucune vente sur les deux semaines.</div>';
            return;
        }
        var max = 0;
        tranches.forEach(function (i) {
            max = Math.max(max, val(p, i), val(s, i));
        });
        max = max || 1;
        var w = Math.max(this.largeurUtile(c), 360), h = 250, pg = 46, pd = 10, ph = 24, pb = 34;
        var bande = (w - pg - pd) / tranches.length, lb = Math.min(28, bande * 0.32);
        var Y = function (v) {
            return ph + (h - ph - pb) * (1 - v / max);
        };
        var nb = function (v) {
            return moy ? (Math.round(v * 10) / 10).toLocaleString('fr-FR') : Math.round(v).toLocaleString('fr-FR');
        };
        var svg = '<svg width="' + w + '" height="' + h + '" style="display:block">';
        [0, 0.5, 1].forEach(function (f) {
            var y = Y(max * f);
            svg += '<line x1="' + pg + '" x2="' + (w - pd) + '" y1="' + y + '" y2="' + y + '" stroke="#e3e9f0"/><text x="' + (pg - 6) + '" y="' + (y + 4)
                    + '" font-size="11" font-weight="700" fill="#1e3a5f" text-anchor="end">' + nb(max * f) + '</text>';
        });
        svg += '<line x1="' + pg + '" x2="' + (w - pd) + '" y1="' + (h - pb) + '" y2="' + (h - pb) + '" stroke="#1e3a5f" stroke-width="2"/>';
        tranches.forEach(function (i, k) {
            var x0 = pg + k * bande + bande / 2, v0 = val(p, i), v1 = val(s, i);
            var ev = v0 > 0 ? Math.round((v1 / v0 - 1) * 100) : null;
            svg += '<rect x="' + (x0 - lb - 1) + '" y="' + Y(v0) + '" width="' + lb + '" height="' + (h - pb - Y(v0)) + '" rx="3" fill="#9fb3c8"><title>Semaine précédente, '
                    + etiquette(i) + ' : ' + nb(v0) + partCa(p, i) + '</title></rect>';
            svg += '<rect x="' + (x0 + 1) + '" y="' + Y(v1) + '" width="' + lb + '" height="' + (h - pb - Y(v1)) + '" rx="3" fill="#0891b2"><title>' + (me.dateFreq ? 'Semaine du jour choisi, ' : 'Semaine en cours, ')
                    + etiquette(i) + ' : ' + nb(v1) + partCa(s, i) + '</title></rect>';
            svg += '<text x="' + (x0 - lb / 2 - 1) + '" y="' + (Y(v0) - 4) + '" font-size="10" fill="#5b6b7c" text-anchor="middle">' + nb(v0) + '</text>';
            svg += '<text x="' + (x0 + lb / 2 + 1) + '" y="' + (Y(v1) - 4) + '" font-size="10" font-weight="700" fill="#0e5f73" text-anchor="middle">' + nb(v1) + '</text>';
            svg += '<text x="' + x0 + '" y="' + (h - 18) + '" font-size="11" font-weight="700" fill="#1e3a5f" text-anchor="middle">' + etiquette(i) + '</text>';
            if (ev !== null && moy) {
                svg += '<text x="' + x0 + '" y="' + (h - 4) + '" font-size="10" font-weight="800" fill="' + (ev > 0 ? '#16a34a' : ev < 0 ? '#dc2626' : '#64748b')
                        + '" text-anchor="middle">' + (ev > 0 ? '+' : '') + ev + '%</text>';
            }
        });
        svg += '</svg>';
        var d = function (x) {
            return x.split('-').reverse().slice(0, 2).join('/');
        };
        var totP = Ext.Array.sum(p.ventes), totS = Ext.Array.sum(s.ventes);
        c.innerHTML = svg + '<div class="tb-legende"><span><i style="background:#9fb3c8"></i>Semaine précédente (' + d(p.debut) + ' → ' + d(p.fin) + ') : <b>'
                + me.fmt(totP) + '</b> ventes sur ' + p.jours + ' j</span><span><i style="background:#0891b2"></i>' + (me.dateFreq ? 'Semaine du jour choisi' : 'Semaine en cours') + ' (' + d(s.debut) + ' → ' + d(s.fin)
                + ') : <b>' + me.fmt(totS) + '</b> ventes sur ' + s.jours + ' j</span><span>' + (moy ? 'Moyenne par jour de vente ; % : évolution de la semaine en cours'
                : 'Total de chaque semaine (la semaine en cours n\'est pas terminée)') + '</span></div>';
    },

    /* --- top du mois (interrupteur CA / quantite, marge) */

    dessinerTopMois: function () {
        var me = this, o = me.donneesTopMois, c = me.corps('topmois');
        if (!c) {
            return;
        }
        if (!o || !o.success) {
            me.erreur('topmois');
            return;
        }
        var mode = me.prefs.top === 'qte' ? 'qte' : 'ca';
        var out = me.outils('topmois');
        if (out) {
            out.innerHTML = '<span class="tb-seg" data-seg="top"><button data-v="ca" class="' + (mode === 'ca' ? 'on' : '') + '">Chiffre d\'affaires</button>'
                    + '<button data-v="qte" class="' + (mode === 'qte' ? 'on' : '') + '">Quantité</button></span>';
        }
        var l = (o.data || []).slice().sort(function (x, y) {
            return mode === 'ca' ? y.ca - x.ca : y.quantite - x.quantite;
        }).slice(0, 5);
        if (!l.length) {
            c.innerHTML = '<div class="tb-attente">Aucune vente ce mois-ci.</div>';
            return;
        }
        var cle = mode === 'ca' ? 'ca' : 'quantite', autre = mode === 'ca' ? 'quantite' : 'ca', max = l[0][cle] || 1;
        c.innerHTML = '<table class="tb-fixe"><tr><th style="width:5%">#</th><th style="width:35%">Produit</th><th class="tb-n" style="width:13%">' + (mode === 'ca' ? 'CA' : 'Qté') + '</th>'
                + '<th style="width:14%"></th><th class="tb-n" style="width:11%">' + (mode === 'ca' ? 'Qté' : 'CA') + '</th><th class="tb-n" style="width:12%">Marge</th><th class="tb-n" style="width:10%">Taux</th></tr>'
                + l.map(function (p, i) {
                    return '<tr><td>' + (i + 1) + '</td><td class="tb-nom1" title="' + me.esc(p.libelle) + '">' + me.esc(p.libelle) + '</td><td class="tb-n"><b>' + me.fmt(p[cle]) + '</b></td>'
                            + '<td><div class="tb-barre"><i style="width:' + (p[cle] * 100 / max) + '%;background:#1d4ed8"></i></div></td><td class="tb-n">' + me.fmt(p[autre]) + '</td>'
                            + '<td class="tb-n">' + me.fmt(p.marge) + '</td><td class="tb-n">' + String(p.taux).replace('.', ',') + ' %</td></tr>';
                }).join('') + '</table><div class="tb-note" style="margin-top:6px">Marge = prix de vente HT − prix d\'achat × quantité, sur les ventes du mois.</div>';
    },

    /* --- plan du 19/11, point 13 : top 10 des marges du mois, « Voir plus » */

    /** Lignes d'un tableau de produits par marge : #, produit, marge (barre), taux de marque, CA HT, quantite. */
    lignesMarges: function (l, debut) {
        var me = this, max = Ext.Array.max(Ext.Array.map(l, function (p) {
            return Math.max(0, p.marge);
        })) || 1;
        /* plan du 08/12, point 8 : stock restant (rayon + réserve), VMJ et couverture (couv), mêmes règles que la commande */
        return '<table class="tb-fixe tb-marges"><tr><th style="width:4%">#</th><th style="width:26%">Produit</th><th class="tb-n" style="width:11%">Marge</th>'
                + '<th style="width:7%"></th><th class="tb-n" style="width:8%">Taux</th><th class="tb-n" style="width:11%">CA HT</th><th class="tb-n" style="width:7%">Qté</th>'
                + '<th class="tb-n" style="width:8%" title="Stock restant : rayon + réserve">Stock</th><th class="tb-n" style="width:8%" title="Vente moyenne par jour (prévision du mois / 30)">VMJ</th>'
                + '<th class="tb-n" style="width:10%" title="Couverture : jours de vente que le stock assure au rythme de la VMJ">Couv</th></tr>'
                + l.map(function (p, i) {
                    return '<tr data-marge-id="' + me.esc(p.id) + '"><td>' + ((debut || 0) + i + 1) + '</td><td class="tb-nom1" title="' + me.esc(p.libelle + (p.cip ? ' · ' + p.cip : '')) + '">' + me.esc(p.libelle)
                            + '</td><td class="tb-n"><b>' + me.fmt(p.marge) + '</b></td><td><div class="tb-barre"><i style="width:' + (Math.max(0, p.marge) * 100 / max)
                            + '%;background:#16a34a"></i></div></td><td class="tb-n">' + String(p.tauxMarque).replace('.', ',') + ' %</td><td class="tb-n">' + me.fmt(p.ht)
                            + '</td><td class="tb-n">' + me.fmt(p.quantite) + '</td><td class="tb-n" data-col="stock">' + (p.stock === undefined ? '' : me.fmt(p.stock))
                            + '</td><td class="tb-n" data-col="vmj">' + (p.vmj === null || p.vmj === undefined ? '—' : String(p.vmj).replace('.', ','))
                            + '</td><td class="tb-n" data-col="couv">' + me.couvTexte(p.couverture) + '</td></tr>';
                }).join('') + '</table>';
    },

    /** Couverture : « — » sans prévision, « ∞ » si rien ne se vend, sinon des jours. */
    couvTexte: function (c) {
        if (c === null || c === undefined) {
            return '—';
        }
        return c < 0 ? '<span title="Aucune vente prévue">∞</span>' : this.fmt(c) + ' j';
    },

    /** Plan du 08/12, point 8 : période du top des marges (mois en cours, 2 ou 3 derniers mois fermés). */
    periodeMarges: function () {
        var p = this.prefs.periodeMarges;
        return p === '2mois' || p === '3mois' ? p : 'mois';
    },

    selecteurMarges: function () {
        var p = this.periodeMarges();
        return '<span class="tb-seg" data-seg="marges" title="Période : mois en cours, ou les derniers mois fermés">'
                + '<button data-v="mois" class="' + (p === 'mois' ? 'on' : '') + '">Mois</button>'
                + '<button data-v="2mois" class="' + (p === '2mois' ? 'on' : '') + '">2 mois</button>'
                + '<button data-v="3mois" class="' + (p === '3mois' ? 'on' : '') + '">3 mois</button></span> ';
    },

    dessinerTopMarges: function () {
        var me = this, o = me.donneesTopMarges, c = me.corps('topmarges');
        if (!c) {
            return;
        }
        if (!o || !o.success) {
            me.erreur('topmarges');
            return;
        }
        var out = me.outils('topmarges'), l = o.data || [];
        if (out) {
            out.innerHTML = me.selecteurMarges() + '<span class="tb-lien" data-plus="topmarges">Voir plus →</span>';
            /* le titre suit la période choisie (contre-vérification Codex, point 6) */
            var titre = out.previousSibling;
            if (titre && titre.nodeType === 3) {
                titre.nodeValue = {mois: 'Top 10 des marges du mois', '2mois': 'Top 10 des marges des 2 derniers mois', '3mois': 'Top 10 des marges des 3 derniers mois'}[me.periodeMarges()];
            }
        }
        if (!l.length) {
            c.innerHTML = '<div class="tb-attente">Aucune vente sur la période.</div>';
            return;
        }
        c.innerHTML = me.lignesMarges(l.slice(0, 10)) + '<div class="tb-note" style="margin-top:6px">Marge = CA HT (remises et TVA déduites) − prix d\'achat '
                + 'des produits vendus, du ' + String(o.debut || '').split('-').reverse().join('/') + ' au ' + String(o.fin || '').split('-').reverse().join('/')
                + ' ; mêmes chiffres que Marges › Analyse.</div>';
    },

    /* --- TVA : la route de l'ecran « Statistique par TVA » (memes chiffres) */

    dessinerTva: function () {
        var me = this, j = Ext.Date.parse(me.jour(), 'Y-m-d');
        me.lire('../api/v3/tvas', {dtStart: Ext.Date.format(Ext.Date.getFirstDateOfMonth(j), 'Y-m-d'), dtEnd: me.jour(), typeVente: 'TOUT'}, function (o) {
            var c = me.corps('tva');
            if (!c) {
                return;
            }
            if (!o || !o.data) {
                me.erreur('tva');
                return;
            }
            var l = o.data || [], couleurs = ['#2E75B6', '#e08a1e', '#d0576b', '#17987e', '#7b68c8'];
            var lien = me.menu('statistiqueTVA');
            if (!l.length) {
                c.innerHTML = '<div class="tb-attente">Aucune vente ce mois-ci.</div>';
                return;
            }
            var ht = 0, tva = 0, ttc = 0;
            var lignes = l.map(function (x) {
                ht += Number(x['Total HT']) || 0;
                tva += Number(x['Total TVA']) || 0;
                ttc += Number(x['Total TTC']) || 0;
                return '<tr class="' + (lien ? 'tb-clic' : '') + '"' + (lien ? ' data-menu="statistiqueTVA"' : '') + '><td>' + me.esc(x.TAUX) + ' %</td><td class="tb-n">' + me.fmt(x['Total HT'])
                        + '</td><td class="tb-n">' + me.fmt(x['Total TVA']) + '</td><td class="tb-n">' + me.fmt(x['Total TTC']) + '</td></tr>';
            }).join('');
            var empile = l.map(function (x, i) {
                return '<i style="width:' + ((Number(x['Total TTC']) || 0) * 100 / (ttc || 1)) + '%;background:' + couleurs[i % couleurs.length] + '"></i>';
            }).join('');
            var legende = l.map(function (x, i) {
                return '<span><i style="background:' + couleurs[i % couleurs.length] + '"></i>' + me.esc(x.TAUX) + ' % : ' + Math.round((Number(x['Total TTC']) || 0) * 100 / (ttc || 1)) + ' %</span>';
            }).join('');
            c.innerHTML = '<table><tr><th>Taux</th><th class="tb-n">HT</th><th class="tb-n">TVA</th><th class="tb-n">TTC</th></tr>' + lignes
                    + '<tr><td><b>Total</b></td><td class="tb-n"><b>' + me.fmt(ht) + '</b></td><td class="tb-n"><b>' + me.fmt(tva) + '</b></td><td class="tb-n"><b>' + me.fmt(ttc) + '</b></td></tr></table>'
                    + '<div class="tb-empile" style="margin-top:10px">' + empile + '</div><div class="tb-legende">' + legende + '</div><div class="tb-note">Mêmes chiffres que le menu « Statistique par TVA ».</div>';
        });
    },

    /* ------------------------------------------------------------------ activite des equipes (plan avoir du 08/11, point 1) */

    dessinerActivite: function (o) {
        var me = this, c = me.corps('activite'), AE = testextjs.view.activiteequipes.ActiviteEquipes;
        if (!c) {
            return;
        }
        if (!o || !o.success || !o.data) {
            me.erreur('activite');
            return;
        }
        AE.styles();
        var out = me.outils('activite');
        if (out) {
            out.innerHTML = '<span class="tb-lien" data-activite="1">Détail →</span>';
        }
        /* quatre reperes et une ligne d'alerte : pas de grand vide sous la carte (hauteur minimale commune de 300 px) */
        c.style.minHeight = '0';
        c.innerHTML = '<div class="tb-clic tb-activite" data-activite="1" title="Ouvrir le détail : mêmes cartes que le menu Activité des équipes">'
                + AE.htmlResume(o.data.resume) + me.htmlActivitePlus(o.data) + '</div>';
    },

    /**
     * Plan du 09/11, point 6 : tuiles de plus sur la carte Activite (raccourci avant le clic sur le detail), memes
     * chiffres que le menu : preventes perdues (annulees + abandonnees), ventes annulees, BL entres et part saisie a
     * J+2 ou plus, CA conseille (rempli a l'arrivee de l'indicateur Conseil). Meme style que les reperes, sans cadre
     * de couleur.
     */
    htmlActivitePlus: function (d) {
        var me = this, N = function (v) {
            return me.fmt(Math.round(Number(v) || 0));
        };
        var ind = {};
        Ext.each(d.indicateurs || [], function (i) {
            ind[i.code] = i;
        });
        var perdues = 0, total = 0;
        Ext.each(d.preventes || [], function (p) {
            perdues += (Number(p.annulees) || 0) + (Number(p.abandonnees) || 0);
            total += Number(p.total) || 0;
        });
        var v = function (c) {
            return ind[c] ? Number(ind[c].valeur) || 0 : 0;
        };
        /* sans cadre colore (proposition du 09/11) : bordure fine grise, quelle que soit la valeur */
        var tuile = function (code, libelle, valeur, detail, nombre) {
            return '<div class="ae-rep" data-rep="' + code + '" data-v="' + nombre + '"><div class="l">' + me.esc(libelle)
                    + '</div><div class="v">' + valeur + '</div><div class="d">' + detail + '</div></div>';
        };
        return '<div class="ae-reps tb-activite-plus">'
                + tuile('PREVENTES_PERDUES', 'Préventes perdues', N(perdues), 'sur ' + N(total) + ' préventes'
                        + (total ? ' (' + (Math.round(perdues * 1000 / total) / 10).toLocaleString('fr-FR') + ' %)' : ''), perdues)
                + tuile('ANNULATIONS', 'Ventes annulées', N(v('ANNULATIONS')), 'annulées dans la journée', v('ANNULATIONS'))
                + tuile('BL', 'BL entrés', N(v('BL')), v('BL') ? (v('BL_RETARD').toLocaleString('fr-FR') + ' % saisis à J+2 ou plus') : 'aucun BL clôturé', v('BL'))
                + tuile('CONSEIL', 'CA conseillé', '…', 'ventes avec un conseil', '')
                + '</div>';
    },

    /** Plan du 09/11, point 6 : tuile « CA conseille » de la carte Activite (indicateur Conseil du menu). */
    dessinerConseil: function (o) {
        var me = this, c = me.corps('activite'), t = c && c.querySelector('[data-rep="CONSEIL"]');
        if (!t) {
            return;
        }
        var x = o && o.success && o.data && o.data.CONSEIL ? o.data.CONSEIL.total || {} : null;
        t.setAttribute('data-v', x ? Number(x.caConseille) || 0 : '');
        t.querySelector('.v').innerHTML = x ? me.fmt(Number(x.caConseille) || 0) : '—';
        t.querySelector('.d').innerHTML = x ? me.fmt(Number(x.conseils) || 0) + ' conseil' + ((Number(x.conseils) || 0) > 1 ? 's' : '') + ', '
                + me.fmt(Number(x.ventesConseillees) || 0) + ' vente' + ((Number(x.ventesConseillees) || 0) > 1 ? 's' : '') : 'indisponible';
    },

    /** Fenetre de consultation : le composant du menu, onglet Analyses seul, periode du jour (Hier, 3 jours, 1 semaine). */
    ouvrirActivite: function () {
        var me = this, vue = Ext.getBody().getViewSize(), pied = [];
        if (me.menu('activiteequipes')) {
            pied.push({text: 'Ouvrir le menu Activité des équipes', itemId: 'tbActiviteMenu', cls: 'fen-btn-principal', handler: function (b) {
                    b.up('window').close();
                    me.ouvrirMenu('activiteequipes');
                }});
        }
        pied.push({text: 'Fermer', itemId: 'tbActiviteFermer', cls: 'fen-btn', handler: function (b) {
                b.up('window').close();
            }});
        Ext.create('Ext.window.Window', {
            title: 'Activité des équipes', itemId: 'tbActiviteFenetre', modal: true, layout: 'fit', cls: 'tb-fenetre fen-theme',
            width: Math.min(1400, vue.width - 40), height: vue.height - 60,
            items: [{xtype: 'activiteequipes', modeFenetre: true, dateReference: Ext.Date.parse(me.jour(), 'Y-m-d')}], buttons: pied
        }).show();
    },

    /* ------------------------------------------------------------------ fenetres de consultation */

    fenetre: function (titre, html, menu, imprimer, largeur) {
        var me = this;
        var pied = menu && me.menu(menu.xtype) ? [{text: menu.texte, cls: 'fen-btn-principal', handler: function (b) {
                    b.up('window').close();
                    me.ouvrirMenu(menu.xtype, menu.donnees);
                }}] : [];
        /* plan du 21/11 : impression de la liste (PDF ouvert dans un onglet, dans le clic) */
        if (imprimer) {
            pied.push({text: 'Imprimer', itemId: 'tbImprimerListe', cls: 'fen-btn', icon: 'resources/images/icons/fam/printer.png',
                tooltip: 'Imprimer la liste complète (PDF)', handler: function () {
                    window.open(imprimer, '_blank');
                }});
        }
        pied.push({text: 'Fermer', cls: 'fen-btn', handler: function (b) {
                b.up('window').close();
            }});
        Ext.create('Ext.window.Window', {
            title: titre, modal: true, width: Math.min(largeur || 760, Ext.getBody().getViewSize().width - 40), maxHeight: Ext.getBody().getViewSize().height - 80,
            autoScroll: true, bodyPadding: 12, cls: 'tb-fenetre fen-theme', html: '<div class="tb tb-dans-fenetre">' + html + '</div>', buttons: pied
        }).show();
    },

    voirPlus: function (cle) {
        var me = this, j = me.jour();
        if (cle === 'topmarges') {
            me.lire('../api/v1/tableau-bord/top-marges', {date: j, limite: 0, periode: me.periodeMarges()}, function (o) {
                var l = o && o.success ? o.data || [] : [];
                me.fenetre('Produits qui apportent le plus de marge (' + {mois: 'mois', '2mois': '2 derniers mois', '3mois': '3 derniers mois'}[me.periodeMarges()] + ')', l.length ? me.lignesMarges(l)
                        + '<div class="tb-note" style="margin-top:8px">' + l.length + ' produit(s) sur ' + me.fmt(o.nombreProduits) + ' vendu(s), du '
                        + String(o.debut).split('-').reverse().join('/') + ' au ' + String(o.fin).split('-').reverse().join('/') + '.</div>'
                        : '<div class="tb-attente">Aucune donnée.</div>', {xtype: 'margeproducts', texte: 'Ouvrir les marges'});
            });
            return;
        }
        var def = {
            grossistes: ['Achats par grossiste (mois)', '../api/v1/tableau-bord/grossistes'],
            emplacements: [me.prefs.empl === 'famille' ? 'CA par famille (mois)' : 'CA par emplacement (mois)', '../api/v1/tableau-bord/emplacements'],
            tiers: ['Encours tiers payants (mois)', '../api/v1/tableau-bord/tiers-payants'],
            topca: ['Meilleures ventes du jour : chiffre d\'affaires', '../api/v1/tableau-bord/top-jour'],
            topqte: ['Meilleures ventes du jour : quantités', '../api/v1/tableau-bord/top-jour']
        }[cle];
        if (!def) {
            return;
        }
        me.lire(def[1], {date: j, limite: 0, axe: me.prefs.empl === 'famille' ? 'famille' : 'emplacement'}, function (o) {
            var l = !o || !o.success ? [] : (cle === 'topca' ? o.ca : cle === 'topqte' ? o.quantites : o.data) || [];
            var tot = Ext.Array.sum(Ext.Array.map(l, function (x) {
                return Number(x.valeur) || 0;
            })) || 1;
            me.fenetre(def[0], l.length ? '<table class="tb-fixe"><tr><th style="width:7%">#</th><th style="width:60%">Libellé</th><th class="tb-n">Valeur</th><th class="tb-n">Part</th></tr>'
                    + l.map(function (x, i) {
                        var nb = x.nombre !== undefined ? ' (' + me.fmt(x.nombre) + ' client' + (x.nombre > 1 ? 's' : '') + ')' : '';
                        return '<tr><td>' + (i + 1) + '</td><td class="tb-nom1" title="' + me.esc(x.libelle) + nb + '">' + me.esc(x.libelle) + nb + '</td><td class="tb-n">' + me.fmt(x.valeur)
                                + '</td><td class="tb-n">' + (x.valeur * 100 / tot).toFixed(1).replace('.', ',') + ' %</td></tr>';
                    }).join('') + '</table>' : '<div class="tb-attente">Aucune donnée.</div>');
        });
    },

    /** Retour du 22/11 (lot 9) : articles crees sur la periode (fenetre, impression de la liste complete). */
    listeCrees: function () {
        var me = this, a = me.alertesPrefs();
        me.lire('../api/v1/tableau-bord/alertes/crees', {cr: a.cr, limite: 500}, function (o) {
            var l = o && o.success ? o.data || [] : [];
            /* retours du 23/11 : date et heure sur une seule ligne, nom de l'auteur entier en infobulle */
            var t = '<tr><th style="width:31%">Produit</th><th style="width:13%">CIP</th><th style="width:17%;white-space:nowrap">Créé le</th><th>Créé par</th><th>Grossiste</th><th class="tb-n" style="width:9%">Prix</th></tr>'
                    + l.map(function (x) {
                        return '<tr><td class="tb-nom1" title="' + me.esc(x.libelle) + '">' + me.esc(x.libelle) + '</td><td class="tb-nom1" title="' + me.esc(x.cip) + '">' + me.esc(x.cip) + '</td><td class="tb-cree-le" style="white-space:nowrap">'
                                + me.esc(x.creeLe) + '</td><td class="tb-nom1"' + (x.creePar ? ' title="' + me.esc(x.creePar) + '">' + me.esc(x.creePar) : '><span class="tb-note">—</span>')
                                + '</td><td class="tb-nom1" title="' + me.esc(x.grossiste) + '">' + me.esc(x.grossiste) + '</td><td class="tb-n">' + me.fmt(x.prix) + '</td></tr>';
                    }).join('');
            var total = o && o.success ? o.nombre || 0 : 0;
            me.fenetre('Articles créés ces ' + a.cr + ' derniers jours (' + total + ')', '<table class="tb-fixe">' + t + '</table>'
                    + (total > l.length ? '<div class="tb-note" style="margin-top:8px">Les ' + l.length + ' plus récents ; l\'impression donne la liste complète.</div>' : '')
                    + (l.length ? '' : '<div class="tb-attente">Aucun produit.</div>'),
                    {xtype: 'famillemanager', texte: 'Ouvrir la fiche article'}, '../api/v1/tableau-bord/alertes/crees/pdf?cr=' + encodeURIComponent(a.cr));
        });
    },

    /*
     * Retours du 22/11 (lot 10) : la liste des avoirs (venteavoirmanager) dans une fenetre modale, sur l'onglet des
     * avoirs en cours, depuis le plus ancien d'entre eux (depuis : AAAA-MM-JJ) jusqu'a aujourd'hui : elle montre les
     * ventes que l'alerte compte. « Rappeler avoir » ferme la fenetre et ouvre la vente.
     */
    ouvrirAvoirs: function (depuis) {
        var debut = depuis ? Ext.Date.parse(depuis, 'Y-m-d') : null;
        Ext.create('Ext.window.Window', {
            title: 'Liste des avoirs en cours', itemId: 'tbAvoirsFenetre', modal: true, layout: 'fit', cls: 'tb-fenetre fen-theme',
            width: Math.min(Ext.Element.getViewportWidth() - 40, 1300), height: Math.min(Ext.Element.getViewportHeight() - 40, 640),
            maximizable: true, constrain: true,
            items: [{xtype: 'venteavoirmanager', debutPeriode: debut, title: null, header: false, frame: false, width: null, minHeight: null}]
        }).show();
    },

    listeAlerte: function (type) {
        var me = this, a = me.alertesPrefs();
        if (type === 'crees') {
            me.listeCrees();
            return;
        }
        /* plan du 27/12, point 7 : periode au choix, produits a cocher puis a suggerer */
        if (type === 'ruptures') {
            Ext.create('testextjs.view.tableaubord.RupturesASuggerer', {
                peutSuggerer: !!me.menu('i_sugg_manager'),
                ouvrirSuggestions: function () {
                    me.ouvrirMenu('i_sugg_manager');
                }
            }).show();
            return;
        }
        me.lire('../api/v1/tableau-bord/alertes/liste', {type: type, per: a.per, rup: a.rup, nv: a.nv, limite: 500}, function (o) {
            var l = o && o.success ? o.data : [], t;
            var date = function (d) {
                return d ? d.split('-').reverse().join('/') : '';
            };
            if (type === 'tauxRupture') {
                t = '<tr><th style="width:50%">Produit</th><th>CIP</th><th class="tb-n">Vendus</th><th class="tb-n">Mois vendus</th><th class="tb-n">Stock rayon</th></tr>'
                        + l.map(function (x) {
                            return '<tr><td class="tb-nom1" title="' + me.esc(x.libelle) + '">' + me.esc(x.libelle) + '</td><td>' + me.esc(x.cip) + '</td><td class="tb-n">'
                                    + me.fmt(x.vendus) + '</td><td class="tb-n">' + me.fmt(x.moisVendus) + '</td><td class="tb-n">' + me.fmt(x.rayon) + '</td></tr>';
                        }).join('');
                me.fenetre('Produits fréquents à stock nul (' + l.length + ')', '<table class="tb-fixe">' + t + '</table><div class="tb-note" style="margin-top:8px">'
                        + 'Ceux que compte le taux de rupture, du plus vendu au moins vendu ; même liste que « En rupture (vendus fréquemment) » du menu Prévision.</div>',
                        {xtype: 'i_sugg_manager', texte: 'Ouvrir les suggestions de commande'});
            } else if (type === 'nonvendus') {
                t = '<tr><th style="width:44%">Produit</th><th>CIP</th><th>Entré le</th><th class="tb-n">Qté entrée</th><th>Grossiste</th></tr>' + l.map(function (x) {
                    return '<tr><td class="tb-nom1" title="' + me.esc(x.libelle) + '">' + me.esc(x.libelle) + '</td><td>' + me.esc(x.cip) + '</td><td>' + date(x.entree)
                            + '</td><td class="tb-n">' + me.fmt(x.quantite) + '</td><td class="tb-nom1">' + me.esc(x.grossiste) + '</td></tr>';
                }).join('');
                me.fenetre('Articles entrés depuis ' + a.nv + ' j et non vendus (' + l.length + ')', '<table class="tb-fixe">' + t + '</table>'
                        + '<div class="tb-note" style="margin-top:8px">Entrés en stock (bons de livraison clôturés) sur la période, sans aucune vente depuis leur entrée.</div>',
                        {xtype: 'i_order_manager', texte: 'Ouvrir les commandes'});
            } else if (type === 'negatifs') {
                t = '<tr><th style="width:52%">Produit</th><th>CIP</th><th class="tb-n">Stock</th><th>Emplacement</th></tr>' + l.map(function (x) {
                    return '<tr><td class="tb-nom1" title="' + me.esc(x.libelle) + '">' + me.esc(x.libelle) + '</td><td>' + me.esc(x.cip) + '</td><td class="tb-n tb-baisse">'
                            + me.fmt(x.quantite) + '</td><td class="tb-nom1">' + me.esc(x.emplacement) + '</td></tr>';
                }).join('');
                me.fenetre('Articles en stock négatif (' + l.length + ')', '<table class="tb-fixe">' + t + '</table>', {xtype: 'etatstock', texte: 'Ouvrir l\'état du stock', donnees: {stock: 'negatif'}}, /* plan du 21/11, point 2 : negatifs deja filtres */
                        '../api/v1/tableau-bord/alertes/negatifs/pdf');
            } else if (type === 'peremptions') {
                t = '<tr><th style="width:46%">Produit</th><th>CIP</th><th>Lot</th><th>Péremption</th><th class="tb-n">Qté</th></tr>' + l.map(function (x) {
                    return '<tr><td class="tb-nom1" title="' + me.esc(x.libelle) + '">' + me.esc(x.libelle) + '</td><td>' + me.esc(x.cip) + '</td><td>' + me.esc(x.lot) + '</td><td>'
                            + date(x.peremption) + '</td><td class="tb-n">' + me.fmt(x.quantite) + '</td></tr>';
                }).join('');
                me.fenetre('Lots qui périment sous ' + a.per + ' mois (' + l.length + ')', '<table class="tb-fixe">' + t + '</table>', {xtype: 'peremptionquery', texte: 'Ouvrir les péremptions'});
            } else {
                t = '<tr><th style="width:52%">Produit</th><th>CIP</th><th class="tb-n">Qté</th><th>Suggestion</th></tr>' + l.map(function (x) {
                    return '<tr><td class="tb-nom1" title="' + me.esc(x.libelle) + '">' + me.esc(x.libelle) + '</td><td>' + me.esc(x.cip) + '</td><td class="tb-n">' + me.fmt(x.quantite)
                            + '</td><td>' + me.esc(x.reference) + '</td></tr>';
                }).join('');
                me.fenetre('Produits à réapprovisionner en rayon (' + l.length + ')', '<table class="tb-fixe">' + t + '</table>', {xtype: 'reservemanager', texte: 'Ouvrir la réserve'});
            }
            if (!l.length) {
                var w = Ext.WindowManager.getActive();
                if (w && w.body) {
                    w.body.dom.querySelector('table').insertAdjacentHTML('afterend', '<div class="tb-attente">Aucun produit.</div>');
                }
            }
        });
    },

    /* ------------------------------------------------------------------ personnalisation */

    majRetires: function () {
        var me = this, z = me.q('[data-tb="retires"]');
        var noms = {};
        Ext.each(me.tuilesDef(), function (x) {
            noms['tuile-' + x.id] = 'Tuile : ' + x.titre;
        });
        Ext.each(me.cartesDef(), function (x) {
            noms[x.id] = x.titre;
        });
        var r = me.prefs.retires || [];
        /* retours du 06/10 (4) : hors personnalisation, un rappel montre qu'il y a des elements retires */
        var rappel = me.q('[data-tb="perso-rappel"]');
        if (rappel) {
            rappel.style.display = r.length && !me.edition ? '' : 'none';
            rappel.innerHTML = '<i class="fa-solid fa-eye-slash"></i> ' + r.length + ' élément' + (r.length > 1 ? 's' : '') + ' retiré' + (r.length > 1 ? 's' : '') + ' — remettre';
            rappel.title = 'Ouvre la personnalisation : chaque élément retiré a son bouton « + » pour le remettre';
        }
        z.innerHTML = r.length ? r.map(function (id) {
            return '<button class="tb-btn tb-mini" data-remettre="' + id + '">+ ' + me.esc(noms[id] || id) + '</button>';
        }).join('') : '<span class="tb-note">Aucun élément retiré.</span>';
    },

    memoriserOrdre: function () {
        var me = this;
        me.prefs.ordreTuiles = Ext.Array.map(Ext.Array.slice(me.q('[data-tb="tuiles"]').children), function (e) {
            return e.getAttribute('data-id').replace('tuile-', '');
        });
        me.prefs.ordreCartes = Ext.Array.map(Ext.Array.slice(me.q('[data-tb="cartes"]').children), function (e) {
            return e.getAttribute('data-id');
        });
        me.enregistrerPreferences();
    },

    brancherGlisser: function () {
        var me = this;
        Ext.each(Ext.Array.slice(me.body.dom.querySelectorAll('[data-dd]')), function (zone) {
            var src = null;
            Ext.each(Ext.Array.slice(zone.children), function (el) {
                el.addEventListener('dragstart', function (e) {
                    if (!me.edition) {
                        e.preventDefault();
                        return;
                    }
                    src = el;
                    el.classList.add('tb-glisse');
                });
                el.addEventListener('dragend', function () {
                    el.classList.remove('tb-glisse');
                    Ext.each(Ext.Array.slice(zone.querySelectorAll('.tb-cible')), function (x) {
                        x.classList.remove('tb-cible');
                    });
                    if (src) {
                        src = null;
                        me.comblerGrille();
                        me.memoriserOrdre();
                        me.tracerCourbe();
                    }
                });
                el.addEventListener('dragover', function (e) {
                    if (src && src !== el) {
                        e.preventDefault();
                        el.classList.add('tb-cible');
                    }
                });
                el.addEventListener('dragleave', function () {
                    el.classList.remove('tb-cible');
                });
                el.addEventListener('drop', function (e) {
                    e.preventDefault();
                    el.classList.remove('tb-cible');
                    if (!src || src === el) {
                        return;
                    }
                    var r = Ext.Array.slice(zone.children);
                    if (r.indexOf(src) < r.indexOf(el)) {
                        el.parentNode.insertBefore(src, el.nextSibling);
                    } else {
                        el.parentNode.insertBefore(src, el);
                    }
                });
            });
        });
    },

    /* ------------------------------------------------------------------ clics */

    brancherClics: function () {
        var me = this, racine = me.body.dom;
        racine.addEventListener('change', function (e) {
            var t = e.target;
            if (t.hasAttribute('data-freqjour')) {
                me.choisirDateFreq(t.value);
                return;
            }
            if (t.hasAttribute('data-csjour')) {
                me.choisirSemaineCa(t.value);
                return;
            }
            if (t.hasAttribute('data-tranche')) {
                /* Retours du 06/10 (2) : tranche de 1 a 6 h, la vue est regroupee sans relire la base */
                me.prefs.tranche = parseInt(t.value, 10) || 2;
                me.enregistrerPreferences();
                me.dessinerFrequentation();
            } else if (t.hasAttribute('data-cmp')) {
                me.prefs.cmp = t.checked;
                me.enregistrerPreferences();
                me.tracerCourbe();
            } else if (t.hasAttribute('data-off')) {
                /* plan du 29/11, point 4 : alerte cochee / decochee, la carte est relue sans elle */
                var ao = me.alertesPrefs(), k = t.getAttribute('data-off'), l = me.alertesDecochees().filter(function (x) {
                    return x !== k;
                });
                if (!t.checked) {
                    l.push(k);
                }
                ao.off = l.join(',');
                me.prefs.alertes = ao;
                me.enregistrerPreferences();
                me.reglageOuvert = true;
                me.chargerCarte('alertes');
            } else if (t.hasAttribute('data-p')) {
                var a = me.alertesPrefs(), v = parseInt(t.value, 10);
                if (isNaN(v) || v < 0) {
                    return;
                }
                a[t.getAttribute('data-p')] = v;
                me.prefs.alertes = a;
                me.enregistrerPreferences();
                me.reglageOuvert = true;
                me.chargerCarte('alertes');
                if (t.getAttribute('data-p') === 'rup') {
                    me.chargerTuiles();
                }
            }
        });
        racine.addEventListener('click', function (e) {
            var cible = function (sel) {
                return e.target.closest ? e.target.closest(sel) : null;
            };
            var x;
            if (cible('[data-tb="perso-rappel"]') && !me.edition) {
                x = me.q('[data-tb="perso"]');
                me.edition = true;
                racine.querySelector('.tb').classList.add('tb-edition');
                x.textContent = 'Terminer';
                me.majRetires();
                return;
            }
            if ((x = cible('[data-tb="perso"]'))) {
                me.edition = !me.edition;
                racine.querySelector('.tb').classList.toggle('tb-edition', me.edition);
                x.textContent = me.edition ? 'Terminer' : 'Personnaliser';
                me.majRetires();
                return;
            }
            if (cible('[data-tb="imprimer"]')) {
                me.imprimer();
                return;
            }
            if (cible('[data-tb="actualiser"]')) {
                me.chargerTuiles(true);
                Ext.each(Ext.Array.slice(racine.querySelectorAll('[data-carte]')), function (el) {
                    me.chargerCarte(el.getAttribute('data-carte'), true);
                });
                return;
            }
            if (cible('[data-tb="defaut"]')) {
                me.prefs = {alertes: me.prefs.alertes};
                me.enregistrerPreferences();
                me.construire();
                return;
            }
            if ((x = cible('.tb-masquer'))) {
                e.stopPropagation();
                var el = x.closest('[data-id]'), id = el.getAttribute('data-id');
                me.prefs.retires = Ext.Array.unique((me.prefs.retires || []).concat([id]));
                el.parentNode.removeChild(el);
                me.majRetires();
                me.comblerGrille();
                me.enregistrerPreferences();
                return;
            }
            if ((x = cible('[data-remettre]'))) {
                var rid = x.getAttribute('data-remettre');
                me.prefs.retires = Ext.Array.remove((me.prefs.retires || []).slice(), rid);
                me.enregistrerPreferences();
                me.construire();
                return;
            }
            if (me.edition) {
                return;
            }
            if ((x = cible('[data-fd]'))) {
                if (x.getAttribute('data-fd') === 'aujourdhui') {
                    me.choisirDateFreq(me.jour());
                } else {
                    me.choisirDateFreq(Ext.Date.format(Ext.Date.add(Ext.Date.parse(me.dateFreqCourante(), 'Y-m-d'), Ext.Date.DAY, -1), 'Y-m-d'));
                }
                return;
            }
            if ((x = cible('[data-cs]'))) {
                if (!x.disabled) {
                    me.changerSemaineCa(x.getAttribute('data-cs'));
                }
                return;
            }
            if ((x = cible('[data-aff]'))) {
                var aff = x.getAttribute('data-aff');
                if (!x.disabled && aff !== 'libelle') {
                    me.changerSemaineAffluence(aff === 'prec' ? -1 : aff === 'suiv' ? 1 : 0);
                }
                return;
            }
            if ((x = cible('[data-seg] button'))) {
                var seg = x.parentNode.getAttribute('data-seg'), v = x.getAttribute('data-v');
                if (seg === 'achats') {
                    me.prefs.achats = v;
                    me.chargerTuiles();
                } else if (seg === 'annee') {
                    me.prefs.annee = Number(v);
                    me.chargerCarte('evolution');
                } else if (seg === 'top') {
                    me.prefs.top = v;
                    me.dessinerTopMois();
                } else if (seg === 'freq') {
                    me.prefs.freq = v;
                    me.dessinerFrequentation();
                } else if (seg === 'empl') {
                    me.prefs.empl = v;
                    me.chargerCarte('emplacements');
                } else if (seg === 'marges') {
                    me.prefs.periodeMarges = v;
                    me.chargerCarte('topmarges');
                } else if (me.segmentEcran) {
                    /* plan du 11/12, point 1 : interrupteurs propres a un ecran derive */
                    me.segmentEcran(seg, v);
                }
                me.enregistrerPreferences();
                return;
            }
            if (cible('[data-periodes]')) {
                me.reglageOuvert = !me.reglageOuvert;
                var r = racine.querySelector('.tb-reglage');
                if (r) {
                    r.classList.toggle('ouvert', me.reglageOuvert);
                }
                return;
            }
            if (cible('[data-mm]')) {
                me.mmOuvert = !me.mmOuvert;
                me.dessinerEncaissements(me.donneesEnc);
                return;
            }
            if (cible('[data-activite]')) {
                me.ouvrirActivite();
                return;
            }
            if ((x = cible('[data-plus]'))) {
                me.voirPlus(x.getAttribute('data-plus'));
                return;
            }
            if ((x = cible('[data-recharger]'))) {
                me.chargerCarte(x.getAttribute('data-recharger'), true);
                return;
            }
            if ((x = cible('[data-evt]'))) {
                me.listeEvenements(x.getAttribute('data-evt'));
                return;
            }
            if ((x = cible('[data-liste]'))) {
                me.listeAlerte(x.getAttribute('data-liste'));
                return;
            }
            if ((x = cible('[data-reimpressions]'))) {
                Ext.create('testextjs.view.vente.ControleReimpressions', {du: new Date(), au: new Date()}).show();
                return;
            }
            if ((x = cible('[data-tvabl]'))) {
                prestigeOuvrirControleTva({jours: Number(x.getAttribute('data-tvabl'))});
                return;
            }
            if ((x = cible('[data-avoirs]'))) {
                me.ouvrirAvoirs(x.getAttribute('data-avoirs'));
                return;
            }
            if ((x = cible('[data-menu]'))) {
                me.ouvrirMenu(x.getAttribute('data-menu'));
            }
        });
        me.on('destroy', function () {
            clearTimeout(me.minuteurCourbe);
        });
        me.on('resize', function () {
            clearTimeout(me.minuteurCourbe);
            me.minuteurCourbe = setTimeout(function () {
                if (me.isDestroyed) {
                    return;
                }
                me.tracerCourbe();
                me.dessinerFrequentation();
            }, 200);
        });
    }
});
