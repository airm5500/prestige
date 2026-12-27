/* global Ext */

var OFFICINE = localStorage.getItem("OFFICINE");
var str_PIC = localStorage.getItem("str_PIC");
/* Sans photo de profil, str_PIC vaut null/"undefined" et genere une requete 404 vers general/undefined */
if (!str_PIC || str_PIC === 'null' || str_PIC === 'undefined') {
    str_PIC = 'resources/images/photo_personne/default.png';
}
var lg_EMPLACEMENT_ID = localStorage.getItem("lg_EMPLACEMENT_ID");
var lg_USER_ID;
Ext.define('testextjs.view.Header', {
    extend: 'Ext.Container',
    xtype: 'appHeader',
    id: 'app-header',
    height: 64,
    layout: {
        type: 'hbox',
        align: 'middle'
    },
    initComponent: function () {
        Me_header = this;
//alert("str_PIC:"+str_PIC);
        this.items = [{
                xtype: 'component',
                id: 'app-header-title',
                html: '<a href="#" onclick="loadMainMenu();" class="hdr-brand" title="Retour au menu principal">'
                        /* plan du 09/11, point 16 : icone Prestige 3 a la place de la croix */
                        + '<span class="hdr-brand-ico hdr-brand-ico--image"><img src="../resources/images/icone-prestige/icone-prestige-64.png?v=3" alt=""></span>'
                        + '<span class="hdr-brand-txt hdr-animated-text--brand">PRESTIGE 3</span>'
                        + '</a>'
            }
        ];

        lg_USER_ID = new Ext.form.field.Display(
                {
                    xtype: 'displayfield',
                    fieldLabel: 'User Id',
                    hidden: true,
                    name: 'lg_USER_ID',
                    id: lg_USER_ID,
                    emptyText: 'lg_USER_ID'
                });



        /* Icone + libelle d'un item du menu Options (meme rendu que les
         * flyouts du menu navigation) */
        var mkOptionItem = function (faIcon, label) {
            return '<span style="display:inline-flex;align-items:center;justify-content:center;'
                    + 'width:22px;height:22px;flex-shrink:0;margin-right:8px;vertical-align:middle">'
                    + '<i class="fa ' + faIcon + '" style="color:#85c1e9;font-size:13px"></i>'
                    + '</span><span style="vertical-align:middle">' + label + '</span>';
        };

        var btnConfig = new Ext.button.Split({
            xtype: 'splitbutton',
            icon: 'resources/images/icons/fam/cog.png',
            id: 'commonsettingapp',
            tooltip: 'Options',
            text: '',
            /* Ext.create explicite : l'alias widget "menu" est ecrase par
             * testextjs.store.Menu (xtype errone herite du KitchenSink),
             * une config objet creerait donc un store au lieu d'un menu */
            menu: Ext.create('Ext.menu.Menu', {
                cls: 'prestige-flyout-menu',
                plain: true,
                items: [{
                        xtype: 'component',
                        cls: 'pft-header-wrap',
                        html: '<div class="pft-title">Options</div>'
                    }, {
                        xtype: 'menuseparator'
                    }, {
                        text: mkOptionItem('fa-user', 'Mon compte'),
                        cls: 'pft-item',
                        handler: function () {
                            testextjs.app.getController('App').onLoadNewComponent("myaccountmanager", "Mon compte", "");
                        }
                    }, {
                        /* themes du menu (demande du 24/10) : le menu actuel par defaut, A, C ou D au choix */
                        text: mkOptionItem('fa-table-columns', 'Affichage du menu'),
                        cls: 'pft-item',
                        itemId: 'affichageMenu',
                        menu: Ext.create('Ext.menu.Menu', {
                            cls: 'prestige-flyout-menu',
                            plain: true,
                            itemId: 'choixThemeMenu',
                            defaults: {xtype: 'menucheckitem', group: 'themeMenu', cls: 'pft-item', checked: false},
                            /* liste declaree dans correctifs-affichage.js */
                            items: ((window.PrestigeAffichage && window.PrestigeAffichage.THEMES_MENU) || [{code: 'actuel', libelle: 'Menu actuel'}]).map(function (t) {
                                return {text: t.libelle, theme: t.code};
                            }),
                            listeners: {
                                beforeshow: function (m) {
                                    var actuel = window.PrestigeMenu ? window.PrestigeMenu.theme() : 'actuel';
                                    m.items.each(function (i) {
                                        i.setChecked(i.theme === actuel, true);
                                    });
                                },
                                click: function (m, item) {
                                    if (!item || !item.theme || !window.PrestigeMenu || item.theme === window.PrestigeMenu.theme()) {
                                        return;
                                    }
                                    item.setText(item.text + ' — application…');
                                    window.PrestigeMenu.choisir(item.theme, function () {
                                        window.location.reload();
                                    });
                                }
                            }
                        })
                    }, {
                        text: mkOptionItem('fa-power-off', 'Deconnexion'),
                        cls: 'pft-item',
                        handler: function () {
                            Me_header.Deconnexion();
                        }

                    }, {
                        text: mkOptionItem('fa-question-circle', 'Aide'),
                        cls: 'pft-item',
                        handler: function () {
                            /* plan du 24/12, point 6 : alert() arretait toute la page tant qu'il restait ouvert (la sonde y
                             * comptait un gel) ; message dans la page, l'ecran reste utilisable */
                            PrestigeToast.afficher('Veuillez appeler le service D.I.C.I au 07 08 08 00 68', {niveau: 'info', titre: 'Aide', duree: 20000});
                        }
                    }
                    , {
                        text: mkOptionItem('fa-th-large', 'Metro'),
                        cls: 'pft-item',
                        handler: function () {
//                        testextjs.app.getController('App').onLoadNewComponent("mainmenumanager", "", "");
                            testextjs.app.getController('App').onLoadNewComponent(xtypeload, "", "");

                        }
                    }

                    , {
                        text: mkOptionItem('fa-info-circle', 'A propos'),
                        cls: 'pft-item',
                        handler: function () {
                            /* plan du 09/11, point 8 : volet a droite, l'ecran en cours reste ouvert derriere */
                            testextjs.view.sm_user.about.AboutManager.ouvrir();
                        }
                    }]
            })
        });




        /* NOTE anti-chevauchement : chaque element du header a une largeur
         * FIXE cote ExtJS (le contenu charge en Ajax ne peut plus deborder
         * sur ses voisins) ; seul le nom de l'officine est flexible et
         * absorbe le manque de place sur les petits ecrans (ellipse CSS). */
        if (!Ext.getCmp('options-toolbar')) {
            this.items.push(
                    /* Horloge : date et heure du jour, a droite de PRESTIGE 3 */
                    {
                        xtype: 'component',
                        id: 'hdr-clock',
                        width: 225,
                        margin: '0 0 0 12',
                        html: '<div class="hdr-clock">'
                                + '<i class="fa fa-clock-o"></i>'
                                + '<span id="hdr-clock-text"></span>'
                                + '</div>'
                    },
                    /* Acces direct au menu Metro (largeur fixe : pas de chevauchement) */
                    {
                        xtype: 'component',
                        id: 'hdr-metro-btn',
                        width: 38,
                        margin: '0 0 0 12',
                        html: '<span class="hdr-metro" onclick="prestigeShowMetro()" title="Accueil">'
                                + '<i class="fa fa-th-large"></i>'
                                + '</span>'
                    },
                    /* suite du plan du 27/12, point 8 : une vente en un clic des la connexion (droit du menu « Ventes ») */
                    {
                        xtype: 'component',
                        id: 'vente-btn',
                        hidden: true,
                        width: 124,
                        margin: '0 0 0 8',
                        html: '<button type="button" class="hdr-vente" onclick="PrestigeAccesRapides.nouvelleVente()"'
                                + ' title="Ouvrir l\'écran de vente"><i class="fa fa-shopping-cart"></i>Nouvelle vente</button>'
                    },
                    /* Nom de l'officine : flexible, centre, ellipse si etroit */
                    {
                        xtype: 'component',
                        id: 'hdr-officine',
                        flex: 1,
                        minWidth: 0,
                        html: '<div class="hdr-officine" title="' + OFFICINE + '">'
                                + '<i class="fa fa-medkit"></i>'
                                + '<span id="officine" class="hdr-animated-text--pharmacy">' + OFFICINE + '</span>'
                                + '</div>'
                    },
                    /* Ventes ratees : panier + petite croix, pastille = produits distincts
                     * non commandes du jour. A gauche de la cloche. */
                    {
                        xtype: 'component',
                        id: 'vr-panier-btn',
                        width: 38,
                        margin: '0 6 0 6',
                        html: '<span class="hdr-bell hdr-panier" onclick="prestigeShowVentesRatees()"'
                                + ' title="Ventes ratées : produits demandés non vendus">'
                                + '<i class="fa fa-shopping-basket"></i>'
                                + '<span class="hdr-panier-croix">✕</span>'
                                + '<span id="vr-badge" style="display:none;">0</span>'
                                + '</span>'
                    },
                    /* 15/12 : messages entre collegues (onglet « Messages » de « Tâches en attente »), pour tout
                     * utilisateur connecte ; pastille = messages recus non lus (resources/js/toasts-internes.js). */
                    {
                        xtype: 'component',
                        id: 'msg-btn',
                        width: 38,
                        margin: '0 6 0 6',
                        html: '<span class="hdr-bell hdr-messages" onclick="prestigeOuvrirMessages()"'
                                + ' title="Messages entre collègues">'
                                + '<i class="fa fa-envelope"></i>'
                                + '<span id="msg-badge" style="display:none;">0</span>'
                                + '</span>'
                    },
                    /* Plan du 14/12, point 9 : taches en attente des charges de commande (boites ouvertes, prix
                     * modifies, ventes a stock nul). Cachee sans le droit du menu ; pastille rouge en retard. */
                    {
                        xtype: 'component',
                        id: 'tache-btn',
                        hidden: true,
                        width: 38,
                        margin: '0 6 0 6',
                        html: '<span class="hdr-bell hdr-taches" onclick="prestigeOuvrirTaches()"'
                                + ' title="Tâches en attente : boîtes ouvertes, prix modifiés, ventes à stock nul">'
                                + '<i class="fa ' + PRESTIGE_ICONE_TACHES + '"></i>'
                                + '<span id="tache-badge" style="display:none;">0</span>'
                                + '</span>'
                    }, {
                xtype: 'component',
                id: 'notif-bell',
                width: 38,
                margin: '0 14 0 6',
                html: '<span class="hdr-bell" onclick="showNotificationCenter()" title="Notifications">'
                        + '<i class="fa fa-bell"></i>'
                        + '<span id="notif-badge" style="display:none;">0</span>'
                        + '</span>'
            },
                    /* Carte utilisateur : photo + nom + role (informatif, sans action) */
                    {
                        xtype: 'component',
                        id: 'hdr-user-card',
                        width: 195,
                        margin: '0 12 0 0',
                        html: '<div class="hdr-user">'
                                + '<img src="' + str_PIC + '" class="hdr-avatar" alt="photo_profile" id="photo_profile"/>'
                                + '<div class="hdr-user-info">'
                                + '<div class="hdr-user-name" id="hdr-user-name">...</div>'
                                + '<div class="hdr-user-role" id="hdr-user-role">Profil</div>'
                                + '</div>'
                                + '</div>'
                    },
                    {
                        xtype: 'themeSwitcher'
                    }, lg_USER_ID, btnConfig,
                    {
                        xtype: 'component',
                        id: 'hdr-logout-btn',
                        width: 36,
                        margin: '0 12 0 10',
                        html: '<span class="hdr-logout" onclick="prestigeHeaderLogout()" title="Se déconnecter">'
                                + '<i class="fa fa-power-off"></i>'
                                + '</span>'
                    }

                    );
        }

        testextjs.app.getController('App').inituserName(); // a decommenter en cas de probleme
        this.callParent();

        // Charge le compteur de notifications (articles a reassortir)
        this.on('afterrender', function () {
            refreshNotificationBadge();
            // Pastille des ventes ratees (produits distincts non commandes du jour)
            if (typeof prestigeVentesRateesBadge === 'function') {
                prestigeVentesRateesBadge();
            }
            prestigeTachesBadge();
            if (window.PrestigeAccesRapides) {
                window.PrestigeAccesRapides.bouton();
            }
            // Rafraichissement du badge de la cloche ET du panier des ventes ratees : un seul cycle, au delai du
            // parametre KEY_NOTIFICATION_REFRESH_SECONDS (t_parameters), defaut 60 s, minimum 15 s.
            // Retour du 18/11 : le parametre est relu a chaque cycle. Lu une seule fois a la connexion, un changement
            // ne s'appliquait qu'apres rechargement de la page, et les postes restent connectes des jours.
            if (!window.PRESTIGE_NOTIF_TIMER) {
                var cycleNotifications = function () {
                    Ext.Ajax.request({
                        method: 'GET',
                        url: '../api/v1/app-params/value/KEY_NOTIFICATION_REFRESH_SECONDS',
                        callback: function (opts, succes, response) {
                            var r = succes ? Ext.JSON.decode(response.responseText, true) : null;
                            var delai = prestigeDelaiNotifications(r && r.success ? r.data : null);
                            window.PRESTIGE_NOTIF_DELAI = delai;
                            window.PRESTIGE_NOTIF_TIMER = setTimeout(function () {
                                refreshNotificationBadge();
                                if (typeof prestigeVentesRateesBadge === 'function') {
                                    prestigeVentesRateesBadge();
                                }
                                prestigeTachesBadge();
                                cycleNotifications();
                            }, delai * 1000);
                        }
                    });
                };
                window.PRESTIGE_NOTIF_TIMER = true;
                cycleNotifications();
            }
            // Animation lettre par lettre du branding et du nom officine.
            prestigeHeaderAnimateTexts();

            // Horloge du header (date + heure, mise a jour chaque seconde)
            prestigeHeaderClock();
            if (!window.PRESTIGE_CLOCK_TIMER) {
                window.PRESTIGE_CLOCK_TIMER = setInterval(prestigeHeaderClock, 1000);
            }
        }, this, {delay: 500, single: true});
    },
    /*
     * Journal de capitale du 15/11 (n° 61, Header.js:297 et :314) : une reponse vide (serveur coupe, requete
     * interrompue, session deja fermee) faisait echouer le decodage (« invalid JSON String ») ou la lecture de
     * « success » ; un second clic envoyait une seconde deconnexion. Une seule deconnexion a la fois ; session deja
     * fermee (401, 403) = deconnexion faite ; sinon un message lisible, et l'on peut recommencer.
     */
    /*
     * Journal support du 28/11, capitale (J28-8) : sur les postes, la deconnexion restait parfois 30 s sans rien
     * montrer, puis une fenetre « Le serveur ne répond pas ». Aucune trace : la demande n'arrivait pas au serveur
     * (coupures du reseau local, J28-1). Desormais :
     *  - le bouton rond montre l'attente (« Déconnexion… »), puis l'echec, sur lequel on clique pour recommencer ;
     *  - une demande sans reponse en 15 s est refaite une fois, automatiquement ;
     *  - une deconnexion lente (plus de 5 s) ou sans reponse est notee sur le poste, puis envoyee au journal support
     *    (module DECONNEXION) des que la session le permet : tout de suite si elle n'a pas ete fermee, sinon a la
     *    connexion suivante.
     */
    Deconnexion: function () {
        if (window.PRESTIGE_DECONNEXION_EN_COURS) {
            return;
        }
        window.PRESTIGE_DECONNEXION_EN_COURS = true;
        const debut = Date.now();
        const essais = [];
        const noter = function (resultat) {
            const duree = Date.now() - debut;
            if (resultat === 'faite' && duree <= PrestigeNoteDeconnexion.SEUIL_MS && essais.length < 2) {
                return;
            }
            PrestigeNoteDeconnexion.garder({heure: Ext.Date.format(new Date(debut), 'd/m/Y H:i:s'), dureeMs: duree,
                resultat: resultat, essais: essais.slice()});
        };
        const terminer = function () {
            noter('faite');
            /* plan du 09/11, point 7 : la deconnexion vide les donnees de la session, pas le nom du poste */
            if (window.PrestigePoste && window.PrestigePoste.viderSession) {
                window.PrestigePoste.viderSession();
            } else {
                localStorage.clear();
            }
            window.location.replace("../index.jsp?content=panelInfos.jsp&lng=fr&action=logout");
        };
        /* echec : la session reste ouverte ; le message est porte par le bouton, un clic dessus recommence */
        const echec = function (texte) {
            window.PRESTIGE_DECONNEXION_EN_COURS = false;
            noter('non faite');
            PrestigeNoteDeconnexion.envoyer();
            prestigeEtatDeconnexion('echec', texte);
        };
        const essayer = function (n) {
            prestigeEtatDeconnexion(n === 1 ? 'attente' : 'nouvel-essai');
            const t0 = Date.now();
            Ext.Ajax.request({
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                url: '../api/v1/user/logout',
                timeout: PrestigeNoteDeconnexion.DELAI_MS,
                success: function (response) {
                    essais.push({n: n, ms: Date.now() - t0, statut: response.status});
                    const result = Ext.JSON.decode(response.responseText, true);
                    if (result && result.success) {
                        terminer();
                        return;
                    }
                    echec('La déconnexion n\'a pas abouti. Cliquer pour réessayer.');
                },
                failure: function (response) {
                    essais.push({n: n, ms: Date.now() - t0, statut: response.status, delaiDepasse: !!response.timedout});
                    if (response.status === 401 || response.status === 403) {
                        terminer();
                        return;
                    }
                    if (!response.status && n === 1) {
                        /* aucune reponse (delai depasse, liaison coupee) : une seconde demande, apres une courte pause */
                        Ext.defer(function () {
                            essayer(2);
                        }, PrestigeNoteDeconnexion.PAUSE_MS);
                        return;
                    }
                    echec(response.status
                            ? 'La déconnexion n\'a pas abouti (erreur ' + response.status + ' du serveur). Cliquer pour réessayer.'
                            : 'Le serveur ne répond pas : la déconnexion n\'a pas été faite. Cliquer pour réessayer.');
                }
            });
        };
        /*
         * Point 1 du 30/11 (analyse du 01/12) : un navigateur n'ouvre que 6 connexions a la fois vers le serveur. Quand
         * des requetes de la page restaient bloquees (attente du pool, verrou de la base, liaison lente : capitale, 29 et
         * 30/11), la demande de deconnexion attendait son tour sans partir, depassait son delai, et la session restait
         * ouverte. Les requetes en cours sont abandonnees : la page va etre quittee, leurs reponses ne serviraient plus.
         * Le serveur termine ce qu'il a recu ; seule l'attente du poste est levee.
         */
        try {
            if (window.Ext && Ext.Ajax && typeof Ext.Ajax.abortAll === 'function') {
                Ext.Ajax.abortAll();
            }
        } catch (e) {
            /* rien : la deconnexion part quand meme */
        }
        essayer(1);
    }
});

/*
 * Journal support du 28/11 (J28-8) : deconnexions lentes ou sans reponse, notees sur le poste (cle gardee par
 * PrestigePoste.viderSession) puis envoyees au journal support des qu'une session le permet. Ni nom ni texte saisi :
 * heure, durees, statuts.
 */
var PrestigeNoteDeconnexion = {
    CLE: 'prestige.deconnexion.notes',
    DELAI_MS: 15000,
    PAUSE_MS: 2000,
    SEUIL_MS: 5000,
    MAX: 10,
    lire: function () {
        try {
            const l = JSON.parse(window.localStorage.getItem(this.CLE) || '[]');
            return Array.isArray(l) ? l : [];
        } catch (e) {
            return [];
        }
    },
    ecrire: function (l) {
        try {
            if (l.length) {
                window.localStorage.setItem(this.CLE, JSON.stringify(l.slice(-this.MAX)));
            } else {
                window.localStorage.removeItem(this.CLE);
            }
        } catch (e) {
            // stockage indisponible : la note est perdue, la deconnexion n'en depend pas
        }
    },
    garder: function (note) {
        const l = this.lire();
        note.id = String(Date.now()) + '-' + Math.floor(Math.random() * 1e6);
        l.push(note);
        this.ecrire(l);
    },
    detail: function (note) {
        return 'Heure : ' + note.heure + '\nDurée totale : ' + note.dureeMs + ' ms\nRésultat : déconnexion '
                + note.resultat + '\nTentatives : ' + (note.essais || []).map(function (e) {
            return e.n + ' : ' + e.ms + ' ms, ' + (e.statut ? 'HTTP ' + e.statut : (e.delaiDepasse ? 'sans réponse (délai dépassé)' : 'sans réponse (liaison coupée)'));
        }).join(' ; ');
    },
    envoyer: function () {
        const me = this;
        me.lire().forEach(function (note) {
            Ext.Ajax.request({
                method: 'POST',
                url: '/prestige/api/v1/support/events',
                headers: {'Content-Type': 'application/json'},
                params: Ext.JSON.encode({type: 'PERF', niveau: 'WARN', module: 'DECONNEXION',
                    messageCourt: note.resultat === 'faite' ? 'Déconnexion lente (> 5 s)' : 'Déconnexion sans réponse du serveur',
                    urlOuEcran: 'POST /prestige/api/v1/user/logout', stack: me.detail(note)}),
                success: function (response) {
                    const r = Ext.JSON.decode(response.responseText, true);
                    if (r && r.success) {
                        me.ecrire(me.lire().filter(function (x) {
                            return x.id !== note.id;
                        }));
                    }
                },
                failure: Ext.emptyFn
            });
        });
    }
};

/* etat de la deconnexion porte par le bouton rond : attente, nouvel essai, echec (cliquable), ou rien */
function prestigeEtatDeconnexion(etat, texte) {
    const bouton = document.querySelector('#hdr-logout-btn .hdr-logout');
    let etiquette = document.getElementById('hdr-logout-etat');
    if (!etiquette) {
        etiquette = document.createElement('span');
        etiquette.id = 'hdr-logout-etat';
        etiquette.className = 'hdr-logout-etat';
        document.body.appendChild(etiquette);
    }
    if (bouton) {
        bouton.innerHTML = etat === 'attente' || etat === 'nouvel-essai'
                ? '<i class="fa fa-spinner fa-spin"></i>' : '<i class="fa fa-power-off"></i>';
        bouton.classList.toggle('hdr-logout-attente', etat === 'attente' || etat === 'nouvel-essai');
        const r = bouton.getBoundingClientRect();
        etiquette.style.top = Math.round(r.bottom + 6) + 'px';
        etiquette.style.right = Math.max(8, Math.round(window.innerWidth - r.right)) + 'px';
    }
    etiquette.classList.toggle('echec', etat === 'echec');
    etiquette.onclick = etat === 'echec' ? function () {
        if (typeof Me_header !== 'undefined' && Me_header) {
            Me_header.Deconnexion();
        }
    } : null;
    etiquette.textContent = etat === 'attente' ? 'Déconnexion…'
            : etat === 'nouvel-essai' ? 'Pas de réponse du serveur : nouvel essai…' : (texte || '');
    etiquette.style.display = etat ? '' : 'none';
}

/* notes laissees par une deconnexion precedente : envoyees une fois la session ouverte */
Ext.onReady(function () {
    Ext.defer(function () {
        if (PrestigeNoteDeconnexion.lire().length) {
            PrestigeNoteDeconnexion.envoyer();
        }
    }, 3000);
});

// Animation lettre par lettre du header, avec mots non coupés.
function prestigeHeaderHasClass(target, className) {
    return (' ' + target.className + ' ').indexOf(' ' + className + ' ') > -1;
}

function prestigeHeaderRenderAnimatedLetters(target, text, modifier) {
    var safeText = text || '';
    var tokens = safeText.split(/(\s+)/);
    var letterIndex = 0;
    target.innerHTML = '';
    if (modifier && !prestigeHeaderHasClass(target, modifier)) {
        target.className = (target.className + ' ' + modifier).replace(/\s+/g, ' ');
    }
    for (var i = 0; i < tokens.length; i += 1) {
        if (/^\s+$/.test(tokens[i])) {
            target.appendChild(document.createTextNode(' '));
            continue;
        }
        var word = document.createElement('span');
        word.className = 'hdr-animated-word';
        for (var j = 0; j < tokens[i].length; j += 1) {
            var letter = document.createElement('span');
            letter.className = 'hdr-animated-letter';
            letter.style.cssText = '--hdr-letter-index:' + letterIndex + ';';
            letter.textContent = tokens[i].charAt(j);
            letter.setAttribute('data-lettre', tokens[i].charAt(j)); // lueur de la vague (header.css)
            word.appendChild(letter);
            letterIndex += 1;
        }
        target.appendChild(word);
    }
}

function prestigeHeaderAnimateTexts() {
    var brandText = document.querySelector('#app-header .hdr-brand-txt');
    var officineText = document.getElementById('officine');
    if (brandText) {
        prestigeHeaderRenderAnimatedLetters(brandText, brandText.textContent, 'hdr-animated-text--brand');
    }
    if (officineText) {
        prestigeHeaderRenderAnimatedLetters(officineText, officineText.textContent, 'hdr-animated-text--pharmacy');
    }
    prestigeHeaderRejouer();
    if (!window.prestigeHeaderMinuteurRejeu) {
        window.prestigeHeaderMinuteurRejeu = setInterval(prestigeHeaderRejouer, 30000);
    }
}

/*
 * Gels du 11/12 (profil Firefox de moaye) : la vague des lettres et le battement de la cloche tournaient sans fin et
 * faisaient redessiner toute la page en continu. Ils sont joues une fois puis rejoues toutes les 30 s (meme rythme
 * qu'avant pour la vague) : rien ne tourne entre deux rejeux. Page cachee (autre onglet, fenetre reduite) : rien n'est
 * rejoue.
 */
function prestigeHeaderRejouerClasse(el, classe) {
    if (!el) {
        return;
    }
    el.classList.remove(classe);
    void el.offsetWidth; // l'animation repart du debut
    el.classList.add(classe);
}
function prestigeHeaderRejouer() {
    if (document.hidden) {
        return;
    }
    prestigeHeaderRejouerClasse(document.querySelector('#app-header .hdr-brand-txt'), 'hdr-vague');
    prestigeHeaderRejouerClasse(document.getElementById('officine'), 'hdr-vague');
    var cloche = document.querySelector('#notif-bell .hdr-bell.has-notif');
    if (cloche) {
        prestigeHeaderRejouerClasse(cloche, 'hdr-rejeu');
    }
}



// Affiche le menu principal Metro (icone 4 carres du header)
function prestigeShowMetro() {
    /* Retours du 06/10 : administrateur, super administrateur, pharmacien -> tableau de bord ; autres profils -> Metro. */
    if (window.PRESTIGE_RETOUR_TB === true) {
        try {
            testextjs.app.getController('App').onLoadNewComponent('dashboard', 'Tableau de bord', '');
            return;
        } catch (e) {
        }
    }
    try {
        loadMainMenu();
    } catch (e) {
        // Secours si loadMainMenu n'est pas encore charge
        try {
            testextjs.app.getController('App').onLoadNewComponent(xtypeload, "", "");
        } catch (e2) {
        }
    }
}

// Deconnexion depuis le bouton rond du header (avec confirmation)
function prestigeHeaderLogout() {
    /* J28-8 : deconnexion deja en cours (attente affichee sur le bouton) : rien a demander de plus */
    if (window.PRESTIGE_DECONNEXION_EN_COURS) {
        return;
    }
    /* retours du 07/10 : meme dessin que les autres boites (bandeau bleu, fond clair, bouton principal) au lieu
       de l'ancienne boite sombre avec deux icones superposees */
    Ext.Msg.show({
        title: 'Déconnexion',
        msg: '<div class="deco-msg"><span class="deco-ico"><i class="fa fa-power-off"></i></span>'
                + '<div><b>Se déconnecter ?</b><br><span>La session sera fermée sur ce poste.</span></div></div>',
        buttons: Ext.Msg.YESNO,
        buttonText: {
            yes: '<i class="fa fa-sign-out"></i> Se déconnecter',
            no: 'Annuler'
        },
        cls: 'deco-boite',
        fn: function (btn) {
            if (btn === 'yes' && typeof Me_header !== 'undefined' && Me_header) {
                Me_header.Deconnexion();
            }
        }
    });
}


// Renseigne nom + role dans la carte utilisateur du header.
// Retente quelques fois si le DOM n'est pas encore rendu (Ajax plus rapide que le rendu).
function prestigeSetHeaderUser(name, role, attempt) {
    var nameEl = document.getElementById('hdr-user-name');
    var roleEl = document.getElementById('hdr-user-role');
    if (!nameEl) {
        if ((attempt || 0) < 10) {
            setTimeout(function () {
                prestigeSetHeaderUser(name, role, (attempt || 0) + 1);
            }, 400);
        }
        return;
    }
    nameEl.textContent = name || 'Utilisateur';
    if (roleEl && role) {
        roleEl.textContent = role;
    }
}

// Horloge du header : "jeu. 12 juin 2026 - 14:35:09"
function prestigeHeaderClock() {
    var el = document.getElementById('hdr-clock-text');
    if (!el) {
        return;
    }
    var now = new Date();
    var dateStr;
    try {
        dateStr = now.toLocaleDateString('fr-FR', {weekday: 'short', day: '2-digit', month: 'short', year: 'numeric'});
    } catch (e) {
        dateStr = now.toLocaleDateString();
    }
    function pad(n) {
        return n < 10 ? '0' + n : '' + n;
    }
    var timeStr = pad(now.getHours()) + ':' + pad(now.getMinutes()) + ':' + pad(now.getSeconds());
    el.innerHTML = dateStr + ' <b>' + timeStr + '</b>';
}

// ===================================================================
//  DROITS DE LA RESERVE (demande 60) : lus une fois par session (GET v1/reserve/droits).
//  voirSuggestions() : true / false une fois la reponse recue ; null avant, ou si la route ne repond pas (on garde
//  alors le comportement d'avant : onglet et cloche affiches, le serveur refusant de toute facon sans le droit).
// ===================================================================
var PrestigeDroitsReserve = window.PrestigeDroitsReserve = (function () {
    var droits = null, attente = [], enCours = false;

    function charger(suite) {
        if (droits !== null) {
            if (suite) {
                suite(droits);
            }
            return;
        }
        if (suite) {
            attente.push(suite);
        }
        if (enCours) {
            return;
        }
        enCours = true;
        Ext.Ajax.request({
            url: '../api/v1/reserve/droits', method: 'GET',
            callback: function (o, succes, r) {
                var v = succes ? Ext.JSON.decode(r.responseText, true) : null;
                droits = v && v.success ? v : {};
                enCours = false;
                var l = attente;
                attente = [];
                Ext.each(l, function (f) {
                    try {
                        f(droits);
                    } catch (e) {
                    }
                });
            }
        });
    }

    function voirSuggestions() {
        return droits === null || typeof droits.voirSuggestions !== 'boolean' ? null : droits.voirSuggestions;
    }

    /* plan du 21/11, point 13 : onglet LISTE RESERVE (droit P_RESERVE_LISTE). Meme convention : null tant que inconnu. */
    function voirListe() {
        return droits === null || typeof droits.voirListe !== 'boolean' ? null : droits.voirListe;
    }

    /* plan du 08/12, point 4 : onglet MAJ RAPIDES (droit P_RESERVE_MAJ_RAPIDE). null tant que inconnu. */
    function majRapide() {
        return droits === null || typeof droits.majRapide !== 'boolean' ? null : droits.majRapide;
    }

    /* demande du 11/12 : annuler une MAJ rapide enregistree (droit P_RESERVE_MAJ_RAPIDE_ANNULER) */
    function majRapideAnnuler() {
        return droits === null || typeof droits.majRapideAnnuler !== 'boolean' ? null : droits.majRapideAnnuler;
    }

    /**
     * Apres la creation d'une suggestion : sans le droit de voir les suggestions, on ne l'ouvre pas, on dit qu'elle
     * sera traitee par une personne habilitee. Rend true si le message a ete affiche (l'appelant s'arrete alors).
     */
    function demandeCreee(res) {
        if (voirSuggestions() !== false) {
            return false;
        }
        var ref = res && res.str_REF ? ' ' + Ext.String.htmlEncode(res.str_REF) : '';
        Ext.MessageBox.alert('Demande créée', 'Demande' + ref + ' créée : elle sera traitée par une personne habilitée.');
        return true;
    }

    return {charger: charger, voirSuggestions: voirSuggestions, voirListe: voirListe, majRapide: majRapide,
        majRapideAnnuler: majRapideAnnuler, demandeCreee: demandeCreee};
})();

// ===================================================================
//  MOTIF PAR DEFAUT D'UNE SUGGESTION DE RESERVE (plan du 21/11, point 13) : comme les deux boutons « Suggestion
//  sur ... » depuis le 20/11, le motif « journalier » du sens est propose d'office (« Reappro rayon journalier » vers
//  le rayon, « Reappro reserve journalier » vers la reserve) dans les autres facons de creer une suggestion (fleches
//  par ligne, reappro, « Voir les suggestions »). Il reste modifiable ; sans motif « journalier » actif pour ce sens,
//  rien n'est pose et le motif reste a choisir. Un motif deja choisi n'est jamais remplace.
// ===================================================================
var PrestigeMotifReserve = window.PrestigeMotifReserve = {
    /** Index du motif « journalier » du sens dans le magasin des motifs, -1 sans lui. */
    indexJournalier: function (store, categorie) {
        return store.findBy(function (r) {
            var cat = r.get('categorie') || (r.raw || {}).categorie || categorie;
            return /journalier/i.test(r.get('libelle') || '') && String(cat || '').toUpperCase() === String(categorie || '').toUpperCase();
        });
    },
    /** A chaque chargement des motifs, pose le motif « journalier » dans le combo s'il est vide. */
    proposer: function (store, combo, categorie) {
        store.on('load', function () {
            var c = combo();
            if (!c || c.isDestroyed || c.getValue()) {
                return;
            }
            var i = PrestigeMotifReserve.indexJournalier(store, categorie);
            if (i >= 0) {
                c.setValue(store.getAt(i).get('id'));
            }
        });
    }
};

// ===================================================================
//  CENTRE DE NOTIFICATIONS - architecture extensible par categories
// ===================================================================
//
// Pour ajouter une categorie (perimes, commandes, etc.), il suffit
// d'appeler PrestigeNotif.register({...}) avec :
//   key      : identifiant unique
//   label    : titre de la section
//   icon     : classe FontAwesome (ex: 'fa-flask')
//   color    : couleur d'accent (ex: '#e74c3c')
//   url      : endpoint REST renvoyant {total, results:[...]}
//   limit    : nb max d'elements charges (defaut 50)
//   renderItem(item) -> HTML d'une ligne
//   onItemClick(item) -> action au clic (ouvre la vue concernee)
//
var PrestigeNotif = (function () {

    var providers = [];
    // Cache des resultats par categorie : { key: {total, results} }
    var cache = {};

    function register(provider) {
        if (!provider || !provider.key) {
            return;
        }
        // Evite les doublons si Header recree
        for (var i = 0; i < providers.length; i++) {
            if (providers[i].key === provider.key) {
                providers[i] = provider;
                return;
            }
        }
        providers.push(provider);
    }

    // Charge tous les providers ; appelle done(totalGlobal) a la fin.
    // full=false (badge 60s) : si un provider expose countUrl, seul son
    // compteur leger est appele ; full=true (ouverture du panneau) : les
    // listes completes sont chargees pour l'affichage.
    /*
     * Plan d'octobre (section 7, lot L9) : la cloche est configurable. Categories actives et ordre viennent des
     * preferences de l'utilisateur (cle « cloche ») ; par defaut, les trois categories historiques, dans leur ordre.
     * Une nouvelle categorie n'est proposee que si son menu est dans le menu de l'utilisateur.
     */
    var prefs = null;
    /* question du 11/12 : periode des avoirs a la date du serveur (renvoyee avec les compteurs) ; null = pas encore lue */
    var periodeServeur = null;

    /* question du 11/12 : sur un poste lent, le premier passage de la cloche arrivait avant le menu de navigation et
       oubliait les categories facultatives (campagnes...) jusqu'au passage suivant (60 s). On attend le menu, 15 s au
       plus (menu en echec : on compte quand meme, comme avant). */
    var menuAttendu = false;
    function apresMenu(suite) {
        var debut = Date.now();
        (function essai() {
            var nav = Ext.ComponentQuery.query('navigation')[0];
            var store = nav && nav.getStore ? nav.getStore() : null;
            if (menuAttendu || (store && store._menuCharge) || Date.now() - debut > 15000) {
                menuAttendu = true;
                suite();
                return;
            }
            setTimeout(essai, 200);
        })();
    }

    function menuAccessible(xtype) {
        var nav = Ext.ComponentQuery.query('navigation')[0];
        var store = nav && nav.getStore ? nav.getStore() : null;
        var ok = false;
        if (!xtype) {
            return true;
        }
        if (store && store.getRootNode) {
            store.getRootNode().cascadeBy(function (n) {
                if (n.get('id') === xtype) {
                    ok = true;
                    return false;
                }
            });
        }
        return ok;
    }

    /** Categories proposables a l'utilisateur, dans l'ordre choisi. */
    function disponibles() {
        var ordre = (prefs && prefs.ordre) || [];
        var l = Ext.Array.filter(providers, function (p) {
            /* autorise : droit propre a la categorie (demande 60 : suggestions de reserve) */
            return (!p.optionnel || menuAccessible(p.menu)) && (!p.autorise || p.autorise());
        });
        return Ext.Array.sort(l.slice(), function (a, b) {
            var ia = ordre.indexOf(a.key), ib = ordre.indexOf(b.key);
            /* Sans ordre choisi : les categories historiques d'abord, dans leur ordre d'origine. */
            ia = ia < 0 ? 1000 + (a.optionnel ? 500 : 0) + providers.indexOf(a) : ia;
            ib = ib < 0 ? 1000 + (b.optionnel ? 500 : 0) + providers.indexOf(b) : ib;
            return ia - ib;
        });
    }

    /** Categories affichees : celles cochees (defaut : les categories historiques). */
    function actives() {
        var choix = prefs && prefs.actives;
        var vues = (prefs && prefs.ordre) || [];
        return Ext.Array.filter(disponibles(), function (p) {
            /* parDefaut : categorie optionnelle affichee d'office a ceux qui ont son menu, tant qu'ils ne l'ont pas
               vue dans « Choisir les notifications » (leur choix enregistre la mentionne alors, cochee ou non) */
            if (p.parDefaut) {
                return choix && vues.indexOf(p.key) >= 0 ? choix.indexOf(p.key) >= 0 : menuAccessible(p.menu);
            }
            return choix ? choix.indexOf(p.key) >= 0 : !p.optionnel;
        });
    }

    function chargerPreferences(suite) {
        Ext.Ajax.request({
            url: '../api/v1/preferences/cloche', method: 'GET',
            callback: function (o, succes, r) {
                var v = succes ? Ext.JSON.decode(r.responseText, true) : null;
                prefs = v && v.success && v.valeur && typeof v.valeur === 'object' ? v.valeur : {};
                /* demande 60 : les categories soumises a un droit attendent les droits de la reserve */
                PrestigeDroitsReserve.charger(function () {
                    if (suite) {
                        suite();
                    }
                });
            }
        });
    }

    function enregistrerPreferences(p, suite) {
        prefs = p;
        Ext.Ajax.request({
            url: '../api/v1/preferences/cloche', method: 'PUT', headers: {'Content-Type': 'application/json'}, jsonData: p,
            callback: function () {
                if (suite) {
                    suite();
                }
            }
        });
    }

    /** Badge : UNE requete pour toutes les categories actives (compteurs agreges). */
    function loadCompteurs(done, liste) {
        Ext.Ajax.request({
            url: '../api/v1/notifications-centre/compteurs', method: 'GET',
            params: {cles: Ext.Array.pluck(liste, 'key').join(',')},
            callback: function (opts, success, response) {
                var o = success ? Ext.JSON.decode(response.responseText, true) : null;
                if (!o || !o.success || !o.compteurs) {
                    /* Repli : l'ancien chargement, categorie par categorie. */
                    loadParCategorie(done, false, liste);
                    return;
                }
                if (o.periodeAvoirs && o.periodeAvoirs.debut && o.periodeAvoirs.fin) {
                    periodeServeur = {dtStart: o.periodeAvoirs.debut, dtEnd: o.periodeAvoirs.fin};
                }
                var newCache = {}, grand = 0;
                Ext.each(liste, function (p) {
                    var n = parseInt(o.compteurs[p.key], 10) || 0;
                    newCache[p.key] = {total: n, results: []};
                    grand += n;
                });
                cache = newCache;
                if (done) {
                    done(grand);
                }
            }
        });
    }

    function loadAll(done, full) {
        var lancer = function () {
            var liste = actives();
            if (!full) {
                loadCompteurs(done, liste);
            } else if (!periodeServeur) {
                /* question du 11/12 : panneau ouvert avant la premiere reponse des compteurs : on lit d'abord la
                   periode du serveur (la liste des avoirs ne doit pas partir de la date du poste) */
                /* Codex 7 : 3 s au plus (serveur des compteurs muet : le panneau s'ouvrait 30 s plus tard) ; ensuite,
                   repli sur la date du poste, comme avant */
                var parti = false, partir = function () {
                    if (!parti) {
                        parti = true;
                        loadParCategorie(done, true, liste);
                    }
                };
                setTimeout(partir, 3000);
                loadCompteurs(partir, liste);
            } else {
                loadParCategorie(done, true, liste);
            }
        };
        /* le menu est attendu aussi au clic (le clic pouvait passer avant le premier passage) */
        if (prefs === null) {
            chargerPreferences(function () {
                apresMenu(lancer);
            });
        } else {
            apresMenu(lancer);
        }
    }

    /* adresse d'une categorie : texte, ou fonction evaluee a chaque demande (periode des avoirs) */
    function adresse(p) {
        return typeof p.url === 'function' ? p.url() : p.url;
    }

    function loadParCategorie(done, full, liste) {
        var pending = liste.length;
        if (pending === 0) {
            cache = {};
            if (done) {
                done(0);
            }
            return;
        }
        var newCache = {};
        Ext.each(liste, function (p) {
            var limit = p.limit || 50;
            var useCount = !full && p.countUrl;
            Ext.Ajax.request({
                url: useCount ? p.countUrl
                        : adresse(p) + (adresse(p).indexOf('?') >= 0 ? '&' : '?') + 'start=0&limit=' + limit,
                method: 'GET',
                callback: function (opts, success, response) {
                    var results = [], total = 0;
                    if (success) {
                        try {
                            var obj = Ext.JSON.decode(response.responseText, true);
                            // Tolere les reponses {results:[]} ou {data:[]}
                            results = (obj && (obj.results || obj.data)) ? (obj.results || obj.data) : [];
                            total = (obj && obj.total != null) ? parseInt(obj.total, 10) : results.length;
                        } catch (e) {
                        }
                    }
                    newCache[p.key] = {total: total, results: results};
                    pending--;
                    if (pending === 0) {
                        cache = newCache;
                        var grand = 0;
                        Ext.Object.each(cache, function (k, v) {
                            grand += (v.total || 0);
                        });
                        if (done) {
                            done(grand);
                        }
                    }
                }
            });
        });
    }

    function updateBadge(total) {
        // Battement de la cloche tant qu'il y a des notifications.
        // Retour du 09/09 : le panier des ventes ratees porte lui aussi la classe .hdr-bell et
        // precede la cloche dans l'en-tete ; « le premier .hdr-bell » n'etait plus la cloche,
        // qui restait blanche et immobile. On vise la cloche par son conteneur.
        var bell = Ext.query('#notif-bell .hdr-bell')[0];
        if (bell) {
            if (total > 0) {
                if (!Ext.fly(bell).hasCls('has-notif')) {
                    Ext.fly(bell).addCls('has-notif');
                    prestigeHeaderRejouerClasse(bell, 'hdr-rejeu'); // nouvelles notifications : la cloche bat
                }
            } else {
                Ext.fly(bell).removeCls('has-notif');
            }
        }
        var badge = Ext.get('notif-badge');
        if (!badge) {
            return;
        }
        if (total > 0) {
            badge.dom.innerHTML = total > 99 ? '99+' : total;
            badge.setStyle('display', 'inline-block');
        } else {
            badge.setStyle('display', 'none');
        }
    }

    function refreshBadge() {
        loadAll(function (total) {
            updateBadge(total);
        });
    }

    function getCache() {
        return cache;
    }

    function getProviders() {
        return providers;
    }

    return {
        register: register,
        loadAll: loadAll,
        actives: actives,
        disponibles: disponibles,
        menuAccessible: menuAccessible,
        getPrefs: function () {
            return prefs || {};
        },
        enregistrerPreferences: enregistrerPreferences,
        refreshBadge: refreshBadge,
        updateBadge: updateBadge,
        getCache: getCache,
        periodeServeur: function () {
            return periodeServeur;
        },
        getProviders: getProviders
    };
})();

/**
 * Delai en secondes du cycle de la cloche et du panier des ventes ratees, depuis la valeur du parametre
 * KEY_NOTIFICATION_REFRESH_SECONDS : entier d'au moins 15, sinon 60.
 */
function prestigeDelaiNotifications(valeur) {
    var delai = parseInt(valeur, 10);
    return isNaN(delai) || delai < 15 ? 60 : delai;
}

/*
 * Plan du 14/12, point 9 : icone des taches en attente. Une seule ligne a changer pour une autre icone :
 * 'fa-clipboard-check' (presse-papiers coche, retenu) ou 'fa-envelope' (enveloppe).
 */
var PRESTIGE_ICONE_TACHES = 'fa-clipboard-check';

/** Actualise la pastille des taches : cachee sans le droit du menu, rouge si une tache depasse le delai. */
function prestigeTachesBadge() {
    Ext.Ajax.request({
        method: 'GET',
        url: '../api/v1/taches-internes/compteur',
        callback: function (opts, succes, response) {
            var r = succes ? Ext.JSON.decode(response.responseText, true) : null;
            var btn = Ext.getCmp('tache-btn');
            if (!btn || !r) {
                return;
            }
            if (r.success !== true) {
                if (r.interdit) {
                    btn.hide();
                }
                return;
            }
            if (!btn.isVisible()) {
                btn.show();
            }
            var badge = Ext.get('tache-badge');
            if (!badge) {
                return;
            }
            var total = r.enAttente || 0;
            badge.dom.innerHTML = total > 99 ? '99+' : total;
            badge.setStyle('display', total > 0 ? 'inline-block' : 'none');
            badge[r.enRetard > 0 ? 'addCls' : 'removeCls']('tache-badge-retard');
            badge.dom.title = r.enRetard > 0 ? r.enRetard + ' en retard (plus de ' + r.delai + ' min)' : '';
        }
    });
}

/**
 * Clic sur l'icone (ou sur un toast) : ecran « Tâches en attente ». cible (facultative) : {onglet: 'messages', avec:
 * collegue} ou {tacheId}. Ecran deja ouvert : il va a la cible sans etre recree.
 */
function prestigeOuvrirTaches(cible) {
    var ouvert = Ext.ComponentQuery.query('tachesinternes')[0];
    if (ouvert && ouvert.isVisible(true) && typeof ouvert.allerA === 'function') {
        ouvert.allerA(cible || {});
        return;
    }
    testextjs.app.getController('App').onRedirectTo('tachesinternes', cible || {});
}

/** 15/12 : icone des messages : onglet « Messages » de « Tâches en attente ». */
function prestigeOuvrirMessages(avec) {
    prestigeOuvrirTaches({onglet: 'messages', avec: avec || null});
}

/** 15/12 : pastille des messages recus non lus. */
function prestigeMessagesBadge(nombre) {
    var badge = Ext.get('msg-badge');
    if (!badge) {
        return;
    }
    var n = Number(nombre) || 0;
    badge.dom.innerHTML = n > 99 ? '99+' : n;
    badge.setStyle('display', n > 0 ? 'inline-block' : 'none');
    badge.dom.title = n > 0 ? n + ' message' + (n > 1 ? 's' : '') + ' non lu' + (n > 1 ? 's' : '') : '';
}

// Alias retro-compatible (appele depuis add.js / ReserveManager.js)
function refreshNotificationBadge() {
    PrestigeNotif.refreshBadge();
}

function showNotificationCenter() {
    // Toggle : si le panneau est deja affiche, un nouveau clic sur la cloche le ferme
    var existing = Ext.getCmp('notif-center-win');
    if (existing) {
        existing.close();
        return;
    }
    // full=true : le panneau a besoin des listes completes
    PrestigeNotif.loadAll(function (total) {
        PrestigeNotif.updateBadge(total);
        buildNotificationWindow();
    }, true);
}

function buildNotificationWindow() {
    var existing = Ext.getCmp('notif-center-win');
    if (existing) {
        existing.close();
    }

    var cache = PrestigeNotif.getCache();
    var providers = PrestigeNotif.actives();
    var sections = '';
    var grandTotal = 0;

    Ext.each(providers, function (p) {
        var data = cache[p.key] || {total: 0, results: []};
        var items = data.results || [];
        var total = data.total || items.length;
        grandTotal += total;

        if (total === 0) {
            return; // section masquee si vide
        }

        var rows = '';
        for (var i = 0; i < items.length; i++) {
            var line = p.renderItem ? p.renderItem(items[i]) : (items[i].str_NAME || '');
            rows += '<div class="notif-item pn-row" '
                    + 'onclick="prestigeNotifItemClick(\'' + p.key + '\',' + i + ')">'
                    + line + '</div>';
        }

        // Titre cliquable + bouton toggle (replie par defaut)
        sections += '<div class="pn-section">'
                // En-tete : titre (cliquable) + toggle (+ / -)
                + '<div class="pn-head">'
                +   '<span class="pn-label" '
                +         'onclick="prestigeNotifCategoryClick(\'' + p.key + '\')">'
                +     '<i class="fa ' + (p.icon || 'fa-bell') + '" style="color:' + (p.color || '#5dade2') + '; margin-right:8px;"></i>'
                +     p.label + ' (' + total + ')'
                +   '</span>'
                +   '<span class="pn-toggle" onclick="prestigeNotifToggle(this)">'
                +     '+'
                +   '</span>'
                + '</div>'
                // Corps replie par defaut
                + '<div class="pn-body" style="display:none;">' + rows + '</div>'
                + '</div>';
    });

    if (sections === '') {
        sections = '<div class="pn-empty">Aucune notification.</div>';
    }

    var html = '<div id="pn-scroll">' + sections + '</div>';

    Ext.create('Ext.window.Window', {
        id: 'notif-center-win',
        cls: 'prestige-notif-win',
        title: 'Notifications (' + grandTotal + ')',
        width: 400,
        height: 420,
        minWidth: 300,
        minHeight: 200,
        resizable: true,
        modal: false,
        constrain: true,
        layout: 'fit',
        autoScroll: true,
        bodyPadding: 0,
        bodyStyle: 'overflow-y:auto;',
        html: html,
        /* Plan d'octobre (lot L9) : choisir les categories et leur ordre. */
        tools: [{type: 'gear', tooltip: 'Choisir les notifications', itemId: 'reglerCloche', handler: function () {
                    prestigeNotifConfigurer();
                }}],
        listeners: {
            show: function (win) {
                var bell = Ext.get('notif-bell');
                if (bell) {
                    var xy = bell.getXY();
                    win.setPosition(Math.max(0, xy[0] - 340), xy[1] + 45);
                }
            }
        }
    }).show();
}

// Deplier / replier une section (clic sur le +/-)
function prestigeNotifToggle(toggleEl) {
    var section = toggleEl.parentNode.parentNode; // .pn-section
    var body = section.querySelector('.pn-body');
    if (!body) {
        return;
    }
    var open = body.style.display !== 'none';
    body.style.display = open ? 'none' : 'block';
    toggleEl.innerHTML = open ? '+' : '&minus;';
}

// Clic sur le titre de la categorie : redirige vers la vue et ferme le panneau
function prestigeNotifCategoryClick(key) {
    var win = Ext.getCmp('notif-center-win');
    var providers = PrestigeNotif.getProviders();
    var provider = null;
    Ext.each(providers, function (p) {
        if (p.key === key) { provider = p; }
    });
    if (win) { win.close(); }
    if (provider && provider.onItemClick) {
        provider.onItemClick(null); // null = pas d'item specifique, juste ouvrir la vue
    }
}

// Dispatch du clic d'un element vers le onItemClick de sa categorie
function prestigeNotifItemClick(key, idx) {
    var win = Ext.getCmp('notif-center-win');
    var cache = PrestigeNotif.getCache();
    var providers = PrestigeNotif.getProviders();
    var provider = null;
    Ext.each(providers, function (p) {
        if (p.key === key) {
            provider = p;
        }
    });
    if (win) {
        win.close();
    }
    if (provider && provider.onItemClick) {
        var data = cache[key] || {results: []};
        provider.onItemClick(data.results[idx]);
    }
}

// ------------------------------------------- Choix des categories (plan d'octobre, lot L9)

function prestigeNotifConfigurer() {
    var win = Ext.getCmp('notif-center-win');
    if (win) {
        win.close();
    }
    var dispo = PrestigeNotif.disponibles();
    var actives = Ext.Array.pluck(PrestigeNotif.actives(), 'key');
    var lignes = Ext.Array.map(dispo, function (p) {
        return '<div class="pn-choix" draggable="true" data-cle="' + p.key + '">'
                + '<span class="pn-poignee" title="Glisser pour changer l\'ordre">⠿</span>'
                + '<label><input type="checkbox" ' + (actives.indexOf(p.key) >= 0 ? 'checked' : '') + '> '
                + '<i class="fa ' + (p.icon || 'fa-bell') + '" style="color:' + (p.color || '#5dade2') + ';margin:0 6px"></i>'
                + Ext.String.htmlEncode(p.label) + (p.optionnel ? ' <span class="pn-nouveau">nouveau</span>' : '') + '</label></div>';
    }).join('');
    var fen = Ext.create('Ext.window.Window', {
        id: 'notif-config-win', title: 'Choisir les notifications', modal: true, width: 440, cls: 'prestige-notif-win',
        bodyPadding: 10, autoScroll: true,
        html: '<div class="pn-config-aide">Cochez les catégories à suivre ; glissez-les pour choisir leur ordre. '
                + 'Enregistré pour votre compte.</div><div class="pn-choix-liste">' + lignes + '</div>',
        buttons: [{text: 'Annuler', handler: function () {
                    fen.close();
                }}, {text: 'Enregistrer', itemId: 'enregistrer', handler: function () {
                    var els = Ext.Array.slice(fen.body.dom.querySelectorAll('.pn-choix'));
                    var p = {
                        ordre: Ext.Array.map(els, function (e) {
                            return e.getAttribute('data-cle');
                        }),
                        actives: Ext.Array.map(Ext.Array.filter(els, function (e) {
                            return e.querySelector('input').checked;
                        }), function (e) {
                            return e.getAttribute('data-cle');
                        })
                    };
                    fen.close();
                    PrestigeNotif.enregistrerPreferences(p, function () {
                        refreshNotificationBadge();
                    });
                }}],
        listeners: {
            afterrender: function () {
                var liste = fen.body.dom.querySelector('.pn-choix-liste'), src = null;
                Ext.each(Ext.Array.slice(liste.children), function (el) {
                    el.addEventListener('dragstart', function () {
                        src = el;
                        el.style.opacity = '.4';
                    });
                    el.addEventListener('dragend', function () {
                        el.style.opacity = '';
                        src = null;
                    });
                    el.addEventListener('dragover', function (e) {
                        if (src && src !== el) {
                            e.preventDefault();
                        }
                    });
                    el.addEventListener('drop', function (e) {
                        e.preventDefault();
                        if (!src || src === el) {
                            return;
                        }
                        var r = Ext.Array.slice(liste.children);
                        if (r.indexOf(src) < r.indexOf(el)) {
                            liste.insertBefore(src, el.nextSibling);
                        } else {
                            liste.insertBefore(src, el);
                        }
                    });
                });
            }
        }
    });
    fen.show();
}

/** Ouvre un menu s'il est dans le menu de l'utilisateur (memes droits). */
function prestigeNotifOuvrirMenu(xtype) {
    var titre = null;
    var nav = Ext.ComponentQuery.query('navigation')[0];
    var store = nav && nav.getStore ? nav.getStore() : null;
    if (store && store.getRootNode) {
        store.getRootNode().cascadeBy(function (n) {
            if (n.get('id') === xtype) {
                titre = n.get('text');
                return false;
            }
        });
    }
    if (titre) {
        testextjs.app.getController('App').onLoadNewComponent(xtype, titre, '');
    }
}

/* Nouvelles categories (plan d'octobre, lot L9) : proposees dans « Choisir les notifications », non cochees par
   defaut ; listes et compteurs fournis par v1/notifications-centre. */
(function () {
    var nouvelles = [
        {key: 'renouvellements', label: 'Ordonnances à renouveler (7 jours)', icon: 'fa-repeat', color: '#5dade2', menu: 'ordonnanceclient'},
        {key: 'suggestions-commandees', label: 'Suggestions commandées non reçues', icon: 'fa-truck', color: '#f5b041', menu: 'i_sugg_manager'},
        {key: 'commandes', label: 'Commandes passées non reçues', icon: 'fa-clock-o', color: '#af7ac5', menu: 'i_order_manager'},
        {key: 'indisponibles', label: 'Produits indisponibles chez le grossiste', icon: 'fa-ban', color: '#ec7063', menu: 'i_sugg_manager'},
        /* plan d'octobre, 4.1 (L10) : traitements habituels dont le prochain achat arrive (piluliers) */
        {key: 'a-preparer', label: 'Traitements habituels à préparer', icon: 'fa-medkit', color: '#58d68d', menu: 'rappelshabitude'},
        /* plan d'octobre, 3 (L11) : demandes de conges et d'absences en attente de decision */
        {key: 'conges', label: 'Congés et absences à valider', icon: 'fa-calendar-check-o', color: '#a569bd', menu: 'rhmanager'},
        /* besoins du 11/10 (lot 4) : messages des campagnes proposees (anniversaires, fetes) a valider */
        {key: 'campagnes', label: 'Campagnes proposées à envoyer', icon: 'fa-bullhorn', color: '#f1948a', menu: 'campagnes', parDefaut: true}
    ];
    Ext.each(nouvelles, function (c) {
        PrestigeNotif.register({
            key: c.key, label: c.label, icon: c.icon, color: c.color, menu: c.menu, optionnel: true, parDefaut: !!c.parDefaut,
            url: '../api/v1/notifications-centre/liste?cle=' + c.key,
            limit: 50,
            renderItem: function (n) {
                return '<div style="font-weight:bold; color:#eaf4fc;"><i class="fa ' + c.icon + '" style="color:' + c.color
                        + '; margin-right:6px;"></i>' + Ext.String.htmlEncode(n.titre || '') + '</div>'
                        + '<div style="font-size:12px; color:#85c1e9; margin-top:3px;">' + Ext.String.htmlEncode(n.detail || '') + '</div>';
            },
            onItemClick: function () {
                prestigeNotifOuvrirMenu(c.menu);
            }
        });
    });
})();

// ------------------------------------------- Enregistrement des categories

// Categorie RESERVE : suggestions restant a traiter.
//
// La cloche annonçait des PRODUITS a reassortir, c'est-a-dire un calcul refait a chaque
// passage. Elle annonce desormais des SUGGESTIONS en attente : un chiffre y correspond a un
// dossier a ouvrir, et non plus a une estimation qui pouvait deja avoir ete traitee.
PrestigeNotif.register({
    key: 'reserve',
    label: 'Suggestions de reserve a traiter',
    /* demande 60 : masquee sans le droit « Voir les suggestions de reserve » */
    autorise: function () {
        return PrestigeDroitsReserve.voirSuggestions() !== false;
    },
    icon: 'fa-exchange',
    color: '#48c9b0',
    url: '../api/v1/suggestion-reserve/en-attente',
    // Badge (rafraichissement periodique) : compteur ultra-leger. La liste
    // complete ci-dessus n'est chargee qu'a l'ouverture du panneau.
    countUrl: '../api/v1/suggestion-reserve/en-attente/count',
    limit: 50,
    renderItem: function (n) {
        var sens = (n.str_CATEGORIE === 'RESERVE')
                ? 'Envoi en reserve' : 'Envoi en rayon';
        var statut = (n.str_STATUT === 'EN_COURS') ? 'En cours' : 'A traiter';
        return '<div style="font-weight:bold; color:#eaf4fc;">'
                + '<i class="fa fa-exclamation-circle" style="color:#e74c3c; margin-right:6px;"></i>'
                + (n.str_REF || '') + '</div>'
                + '<div style="font-size:12px; color:#85c1e9; margin-top:3px;">' + sens
                + ' &nbsp;|&nbsp; <b>' + (n.nb_produits || 0) + '</b> produit(s)'
                + ' &nbsp;|&nbsp; ' + statut
                + ' &nbsp;|&nbsp; ' + (n.dt_CREATED || '') + '</div>';
    },
    onItemClick: function (item) {
        try {
            // L'onglet est choisi AVANT l'ouverture : la vue s'affiche directement sur
            // SUGGESTIONS, sans afficher ni charger l'onglet TOUT au passage.
            window.PRESTIGE_RESERVE_ONGLET = 'SUGGESTIONS';
            testextjs.app.getController('App').onLoadNewComponent("reservemanager", "Gestion des reserves", "");
            // On vient de cliquer une SUGGESTION : c'est l'onglet SUGGESTIONS qu'on veut voir,
            // pas la liste generale des articles. Le differe laisse la vue finir son rendu.
            Ext.defer(function () {
                var manager = Ext.getCmp('reservemanagerID');
                var onglet = manager ? manager.down('#ongletSuggestions') : null;
                if (!manager || !onglet) {
                    return;
                }
                // La suggestion cliquee est ouverte directement, prete a etre traitee.
                if (item && item.lg_SUGGESTION_RESERVE_ID) {
                    Ext.create('testextjs.view.stockmanagement.reserve.action.traitementSuggestion', {
                        suggestionid: item.lg_SUGGESTION_RESERVE_ID,
                        parentview: onglet
                    });
                }
            }, 400);
        } catch (e) {
        }
    }
});

// Categorie PERIMES : produits dont la peremption est proche (6 mois)
PrestigeNotif.register({
    key: 'perimes',
    label: 'Peremptions proches (6 mois)',
    icon: 'fa-flask',
    color: '#ff6b6b',
    url: '../api/v1/fichearticle/perimes?nbreMois=6&codeFamile=&codeRayon=&codeGrossiste=&query=&dtStart=&dtEnd=',
    // Badge (toutes les 60 s) : compteur ultra-leger (1 requete COUNT). La liste complete
    // ci-dessus (3 requetes valorisees) n'est chargee qu'a l'ouverture du panneau.
    countUrl: '../api/v1/fichearticle/perimes/count?nbreMois=6&codeFamile=&codeRayon=&codeGrossiste=&query=&dtStart=&dtEnd=',
    limit: 50,
    renderItem: function (p) {
        return '<div style="font-weight:bold; color:#eaf4fc;">'
                + '<i class="fa fa-clock-o" style="color:#ff6b6b; margin-right:6px;"></i>'
                + (p.libelle || '') + '</div>'
                + '<div style="font-size:12px; color:#85c1e9; margin-top:3px;">'
                + (p.statut || '') + ' &nbsp;|&nbsp; Lot : ' + (p.numLot || '-')
                + ' &nbsp;|&nbsp; Qte : ' + (p.quantiteLot || 0)
                + ' &nbsp;|&nbsp; ' + (p.datePerement || '') + '</div>';
    },
    onItemClick: function () {
        try {
            // Pre-remplit le nombre de mois a 6 et lance la recherche auto
            window.PRESTIGE_PERIME_NBMOIS = 6;
            testextjs.app.getController('App').onLoadNewComponent("peremptionquery", "Gestion des peremptions", "");
        } catch (e) {
        }
    }
});

// Periode glissante d'un mois : dtEnd = aujourd'hui, dtStart = aujourd'hui - 1 mois + 1 jour
function prestigeAvoirPeriode() {
    /* question du 11/12 : la periode du serveur quand elle est connue (meme que le chiffre de la cloche) ; la date du
       poste seulement en repli (compteurs jamais lus) */
    var s = window.PrestigeNotif && PrestigeNotif.periodeServeur && PrestigeNotif.periodeServeur();
    if (s) {
        return {dtStart: s.dtStart, dtEnd: s.dtEnd};
    }
    var end = new Date();
    var start = new Date();
    start.setMonth(start.getMonth() - 1);
    start.setDate(start.getDate() + 1);
    return {
        dtStart: Ext.Date.format(start, 'Y-m-d'),
        dtEnd: Ext.Date.format(end, 'Y-m-d')
    };
}

// Categorie AVOIRS : ventes ayant un avoir en cours (non cloture)
(function () {
    /*
     * INTERRUPTEUR (prepare, inactif) — passer a true pour basculer sur les
     * endpoints "avoirs ouverts" SANS periode :
     *  - badge 60s : ../ventestats/avoirs-ouverts/count (compteur ultra-leger)
     *  - ouverture du panneau : ../ventestats/avoirs-ouverts (liste complete)
     * Avantages : plus de fenetre d'un mois qui masque les vieux avoirs
     * ouverts, et plus de requete lourde toutes les 60 s.
     */
    var AVOIRS_SANS_PERIODE = false;

    PrestigeNotif.register({
        key: 'avoirs',
        label: 'Ventes en avoir',
        icon: 'fa-reply-all',
        color: '#e67e22',
        /* question du 11/12 : periode evaluee a chaque demande (celle du serveur), et non une fois au chargement de la
           page : une page restee ouverte depuis la veille, ou un poste a la date fausse, listait une autre periode */
        url: function () {
            if (AVOIRS_SANS_PERIODE) {
                return '../api/v1/ventestats/avoirs-ouverts';
            }
            var p = prestigeAvoirPeriode();
            return '../api/v1/ventestats?onlyAvoir=true&sansBon=false&typeVenteId=&avoirStatut=EN_COURS'
                    + '&dtStart=' + p.dtStart + '&dtEnd=' + p.dtEnd;
        },
        countUrl: AVOIRS_SANS_PERIODE ? '../api/v1/ventestats/avoirs-ouverts/count' : null,
        limit: 50,
        renderItem: function (v) {
            // Produits uniquement en avoir, avec leur quantite en avoir
            var produits = '';
            if (v.items && v.items.length) {
                for (var i = 0; i < v.items.length; i++) {
                    var it = v.items[i];
                    produits += '<div style="font-size:12px; color:#cfe8fb; margin-left:18px;">- '
                            + (it.intCIP || '') + ' ' + (it.ticketName || it.strNAME || '')
                            + ' <b>(' + (it.intAVOIR || 0) + ')</b></div>';
                }
            }
            return '<div style="font-weight:bold; color:#eaf4fc;">'
                    + '<i class="fa fa-reply-all" style="color:#e67e22; margin-right:6px;"></i>'
                    + (v.strREF || '') + ' &nbsp;|&nbsp; ' + (v.clientFullName || 'Client comptant') + '</div>'
                    + '<div style="font-size:12px; color:#85c1e9; margin-top:3px;">'
                    + (v.strTYPEVENTE || '') + ' &nbsp;|&nbsp; Montant : <b>' + (v.intPRICE || 0) + '</b>'
                    + ' &nbsp;|&nbsp; ' + (v.dtUPDATED || '') + ' ' + (v.heure || '') + '</div>'
                    + produits;
        },
        onItemClick: function () {
            try {
                // Ouvre le menu des avoirs sur l'onglet "en cours", periode glissante, recherche auto
                var per = prestigeAvoirPeriode();
                window.PRESTIGE_AVOIR_PARAMS = {
                    dtStart: per.dtStart,
                    dtEnd: per.dtEnd,
                    activeTab: 'EN_COURS'
                };
                testextjs.app.getController('App').onLoadNewComponent("venteavoirmanager", "Liste des avoirs", "");
            } catch (e) {
            }
        }
    });
})();