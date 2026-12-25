/* global Ext */

var valheight = screen.height;
var valwidth = screen.width;
var xtypeload = localStorage.getItem("xtypeuser");

if (valheight >= 900) {
    valheight = 595;
} else if (valheight < 900 && valheight >= 768) {
    valheight = 580;
}
if (valwidth >= 1600) {
    valwidth = 1300;
} else if (valwidth < 1600 && valwidth >= 1366) {
    valwidth = 1050;
}

/* Badge icône unique par module (fond pastel + icône FA colorée) */
var PRESTIGE_ICON_MAP = [
    /* retours du 07/10 : RH et Centre de support avaient la meme pastille par defaut */
    { keys: ['ressources humaines'],                        icon: 'fa-id-badge',                    bg: '#ecfeff', fg: '#0e7490' },
    { keys: ['centre de support', 'support'],               icon: 'fa-headset',                     bg: '#fef2f2', fg: '#dc2626' },
    { keys: ['facturation client'],                         icon: 'fa-file-invoice-dollar',         bg: '#ede9fe', fg: '#7c3aed' },
    { keys: ['tiers-payant', 'tiers payant', 'tiers-pay'], icon: 'fa-handshake',                   bg: '#cffafe', fg: '#0891b2' },
    { keys: ['menu pharmacien', 'pharmacien'],              icon: 'fa-prescription-bottle-medical', bg: '#f0fdf4', fg: '#16a34a' },
    { keys: ['gestion courante'],                           icon: 'fa-briefcase',                   bg: '#e0e7ff', fg: '#4f46e5' },
    { keys: ['commande', 'approvision'],                    icon: 'fa-clipboard-list',              bg: '#f3e8ff', fg: '#9333ea' },
    { keys: ['gestion du stock', 'stock'],                  icon: 'fa-boxes-stacked',               bg: '#e0f2fe', fg: '#0284c7' },
    { keys: ['fichier'],                                    icon: 'fa-folder-open',                 bg: '#fef3c7', fg: '#b45309' },
    { keys: ['rétrocession', 'retrocession'],               icon: 'fa-right-left',                  bg: '#ecfdf5', fg: '#059669' },
    { keys: ['analyse de gestion', 'analyse'],              icon: 'fa-chart-line',                  bg: '#fef9c3', fg: '#ca8a04' },
    /* plan du 09/11, point 19 : « CAMPAGNES SMS / WHATSAPP » prenait la cloche des notifications (« sms ») ; la cle la
       plus longue est essayee en premier */
    { keys: ['campagnes sms', 'campagne'],                  icon: 'fa-bullhorn',                    bg: '#f5f3ff', fg: '#7c3aed' },
    { keys: ['notification', 'sms', 'alerte'],              icon: 'fa-bell',                        bg: '#fff1f2', fg: '#e11d48' },
    { keys: ['gestion des utilisateurs', 'utilisateur'],    icon: 'fa-users-gear',                  bg: '#f1f5f9', fg: '#475569' },
    { keys: ['configuration', 'config', 'param'],           icon: 'fa-sliders',                     bg: '#f8fafc', fg: '#64748b' },
    { keys: ['facturation'],                                icon: 'fa-receipt',                     bg: '#f5f3ff', fg: '#6d28d9' },
    { keys: ['vente'],                                      icon: 'fa-cart-shopping',               bg: '#fef3c7', fg: '#d97706' },
    { keys: ['caisse', 'encaiss'],                          icon: 'fa-cash-register',               bg: '#dcfce7', fg: '#16a34a' },
    { keys: ['paiement', 'règlement'],                      icon: 'fa-credit-card',                 bg: '#d1fae5', fg: '#059669' },
    { keys: ['client'],                                     icon: 'fa-users',                       bg: '#dbeafe', fg: '#2563eb' },
    { keys: ['fournisseur', 'grossiste'],                   icon: 'fa-building',                    bg: '#fce7f3', fg: '#be185d' },
    { keys: ['article', 'produit'],                         icon: 'fa-pills',                       bg: '#f0fdf4', fg: '#15803d' },
    { keys: ['rapport', 'statistique', 'bilan'],            icon: 'fa-chart-bar',                   bg: '#fff7ed', fg: '#ea580c' },
    { keys: ['livraison', 'expédition'],                    icon: 'fa-truck',                       bg: '#fff7ed', fg: '#c2410c' },
    { keys: ['retour', 'avoir'],                            icon: 'fa-rotate-left',                 bg: '#fdf4ff', fg: '#c026d3' },
    { keys: ['tarif', 'prix', 'promotion'],                 icon: 'fa-tags',                        bg: '#fefce8', fg: '#eab308' },
    { keys: ['agenda', 'rdv', 'calendrier'],                icon: 'fa-calendar-days',               bg: '#ecfdf5', fg: '#10b981' },
    { keys: ['dashboard', 'tableau de bord', 'accueil'],    icon: 'fa-gauge-high',                  bg: '#eff6ff', fg: '#3b82f6' },
    { keys: ['devis'],                                      icon: 'fa-file-pen',                    bg: '#f5f3ff', fg: '#8b5cf6' },
    { keys: ['achat'],                                      icon: 'fa-bag-shopping',                bg: '#fdf4ff', fg: '#a21caf' },
    { keys: ['message'],                                    icon: 'fa-envelope',                    bg: '#eff6ff', fg: '#3b82f6' }
];

Ext.define('testextjs.view.Navigation', {
    extend: 'Ext.tree.Panel',
    xtype: 'navigation',
    cls: 'prestige-nav',
    rootVisible: false,
    useArrows: false,
    frame: true,
    title: 'Prestige Navigation Menu',
    width: 350,
    height: 300,

    _flyoutMenu:    null,
    _flyoutRecord:  null,

    /* Annuler la fermeture native du panel flottant (slideOutTask) */
    _holdPanel: function () {
        if (this.slideOutTask) { this.slideOutTask.cancel(); }
    },

    /* Réarmer la fermeture native du panel flottant */
    _releasePanel: function (delay) {
        if (this.slideOutTask) { this.slideOutTask.delay(delay || 500); }
    },

    /*
     * Non-regression du lot 9 (22/11) : un ecran vient d'etre choisi dans le sous-menu - le volet ouvert par-dessus
     * l'ecran se referme tout de suite. Avant, sa fermeture dependait de la sortie de la souris ; depuis le tri
     * alphabetique (longs volets qui defilent), il restait parfois ouvert sur le haut gauche de l'ecran choisi et
     * prenait les clics destines a ses champs.
     */
    _fermerVolet: function () {
        var me = this;
        if (!me.el || me.isDestroyed || !me.el.hasCls(Ext.baseCSSPrefix + 'border-region-slide-in')
                || typeof me.slideOutFloatedPanel !== 'function') {
            return;
        }
        if (me.slideOutTask) { me.slideOutTask.cancel(); }
        me.slideOutFloatedPanel();
    },

    initComponent: function () {
        var me = this;

        Ext.apply(me, {
            store: new Ext.data.TreeStore({
                proxy: {
                    type: 'ajax',
                    /* retours du 06/12 : le menu passe par l'API REST (meme reponse que ws_tree_menu.jsp, gardee pour les anciens appels) */
                    url: '../api/v1/menu-navigation',
                    timeout: 30000
                },
                listeners: {
                    /*
                     * Robustesse : le menu se charge en une seule requete. Si elle echoue (HTTP 0 / requete
                     * interrompue / hoquet serveur au demarrage), le menu resterait vide jusqu'a un F5. On
                     * reessaie automatiquement jusqu'a 3 fois avec un petit delai croissant.
                     */
                    load: function (store, node, records, successful) {
                        if (successful === false) {
                            store._menuRetries = (store._menuRetries || 0) + 1;
                            if (store._menuRetries <= 3) {
                                Ext.defer(function () {
                                    store.load();
                                }, 1500 * store._menuRetries);
                            } else if (window.__prestigeSupport) {
                                window.__prestigeSupport.push('MENU: echec de chargement apres 3 tentatives');
                            }
                        } else {
                            store._menuRetries = 0;
                            /* retour du 24/10 : entrees dont l'ecran n'existe plus, declarees dans correctifs-affichage.js */
                            if (window.PrestigeAffichage && window.PrestigeAffichage.masquerMenus) {
                                window.PrestigeAffichage.masquerMenus(store.getRootNode());
                            }
                            /* Drapeau consulte par le dashboard : le menu est disponible,
                             * le dashboard peut lancer ses propres requetes. */
                            store._menuCharge = true;
                        }
                    }
                }
            }),
            dockedItems: [{
                xtype: 'container',
                dock: 'top',
                id: 'nav-profile-container',
                html: me._buildProfileHeader()
            }]
        });

        me.callParent();

        /*
         * Prechargement du menu des le demarrage de l'application. Le volet ouest etant
         * cree replie (collapsed), l'arbre ne se rend qu'au premier depliage : sans ce
         * prechargement la requete ws_tree_menu.jsp ne partait qu'a ce moment-la et se
         * retrouvait en file d'attente derriere la rafale de requetes du dashboard
         * (limite de connexions du navigateur + pool JDBC). Ici elle part en premier.
         */
        (function () {
            var store = me.getStore();
            var root = store.getRootNode ? store.getRootNode() : null;
            if (root && !store.isLoading() && root.childNodes.length === 0) {
                store.load();
            }
        })();

        me.listeners = {
            /* Clic sur un menu parent : toggle du flyout */
            itemclick: function (view, record, item) {
                if (!record.isLeaf() && record.childNodes && record.childNodes.length > 0) {
                    /* Même menu cliqué une 2ème fois → fermer */
                    if (me._flyoutRecord === record && me._flyoutMenu) {
                        me._flyoutMenu.destroy();
                        me._flyoutMenu   = null;
                        me._flyoutRecord = null;
                    } else {
                        me._showFlyout(record, item);
                    }
                    return false;
                }
                if (record.isLeaf()) { me.callItemMenu(view, record); }
            },
            itemdblclick: function () { return false; },
            beforeitemexpand: function () { return false; },
            afterrender: function () {
                me._loadRealUser();
                /* Bouton "rafraichir le menu" (recharge le store sans recharger la page) */
                var refreshEl = Ext.get('nav-refresh-btn');
                if (refreshEl) {
                    refreshEl.on('click', function (e) {
                        if (e) { e.stopEvent(); }
                        me._reloadMenu();
                    });
                }
                me.getStore().on('load', function () {
                    Ext.defer(function () { me._applyIcons(); }, 300);
                });
                me.getView().on('refresh', function () {
                    Ext.defer(function () { me._applyIcons(); }, 50);
                });
                /* Quand le panel flottant se referme (slideOut natif), détruire le flyout */
                if (typeof me.slideOutFloatedPanel === 'function') {
                    var origSlideOut = me.slideOutFloatedPanel;
                    me.slideOutFloatedPanel = function () {
                        if (me._flyoutMenu) { me._flyoutMenu.destroy(); me._flyoutMenu = null; }
                        return origSlideOut.apply(me, arguments);
                    };
                }
            },
            show: function () {
                Ext.defer(function () { me._applyIcons(); }, 200);
            },
            expand: function () {
                Ext.defer(function () { me._applyIcons(); }, 350);
            },
            itemexpand: function () {
                Ext.defer(function () { me._applyIcons(); }, 200);
            },
            beforecollapse: function () {
                if (me._flyoutMenu && !me._flyoutMenu.hidden) {
                    return false;
                }
            },
            /* Empêcher le fixage (expand) du panel — toujours en mode flottant */
            beforeexpand: function () { return false; },
            /* Empêcher le dépliage vertical des nœuds par double-clic */
            beforeitemexpand: function () { return false; },
            collapse: function () {},
            /*
             * Video du 25/11 (poste sur videoprojecteur, 1280 x 720) : bande vide a droite de l'ecran « Ventes » ouvert
             * depuis l'ecran de vente. A l'ouverture du volet par-dessus l'ecran, ExtJS le tient un instant pour deplie :
             * une mise en page lancee a ce moment (l'ecran de vente en relance une quand le clic sur le volet lui retire
             * le curseur) reserve sa largeur et retrecit la zone de travail d'autant (1280 - 260 - 5 = 1015), alors que
             * son cadre garde toute la largeur. Au repli, ExtJS ne refait pas la mise en page : l'ecran suivant etait
             * pose sur 1015 px. Le volet replie, si la mise en page de la zone ne correspond plus a son cadre, celle de
             * la fenetre est refaite (rien sinon).
             */
            unfloat: function () {
                Ext.defer(function () {
                    var fenetre = me.ownerCt, centre = Ext.getCmp('content-panel');
                    if (!fenetre || fenetre.isDestroyed || me.floatedFromCollapse || !centre || centre.isDestroyed
                            || !centre.lastBox || !centre.getEl()) {
                        return;
                    }
                    if (Math.abs(centre.getEl().getWidth() - centre.lastBox.width) > 1) {
                        fenetre.updateLayout();
                    }
                }, 1);
            }
        };
    },

    /* ---- Flyout ---- */

    _showFlyout: function (record, rowEl) {
        var me = this;
        if (me._flyoutMenu) { me._flyoutMenu.destroy(); me._flyoutMenu = null; }
        me._flyoutRecord = record;

        var children = record.childNodes;
        if (!children || children.length === 0) return;

        /* Construction des items du flyout */
        var items = [];

        /* En-tête titre */
        items.push({
            xtype: 'component',
            html: '<div class="pft-title">' + Ext.String.htmlEncode(record.get('text')) + '</div>',
            cls: 'pft-header-wrap'
        });
        items.push({ xtype: 'menuseparator' });

        /* retour du 22/11 (lot 9) : sous-menus par ordre alphabetique (accents, casse et espaces en double ignores :
           « Rapport  de Gestion » se range comme il s'affiche, apres « Rapport activite ») */
        var cle = function (n) {
            return String(n.data.text || '').replace(/\s+/g, ' ').trim();
        };
        var tries = Ext.Array.sort(Ext.Array.clone(children), function (a, b) {
            return cle(a).localeCompare(cle(b), 'fr', {sensitivity: 'base', numeric: true});
        });
        Ext.Array.each(tries, function (child) {
            var childId   = child.data.id;
            var childText = child.data.text;
            var childAide = child.raw && child.raw.aide;
            /* Flèche standard pour tous les sous-menus */
            var iconHtml  = '<span style="display:inline-flex;align-items:center;justify-content:center;'
                  + 'width:22px;height:22px;flex-shrink:0;margin-right:8px;vertical-align:middle">'
                  + '<i class="fa-solid fa-angle-right" style="color:#85c1e9;font-size:12px"></i>'
                  + '</span>';
            items.push({
                text:        iconHtml + '<span style="vertical-align:middle">' + Ext.String.htmlEncode(childText) + '</span>',
                cls:         'pft-item',
                /* retours du 07/10 : l'explication du menu au survol */
                tooltip:     childAide ? Ext.String.htmlEncode(childAide) : undefined,
                handler: function () {
                    if (me._flyoutMenu) { me._flyoutMenu.hide(); }
                    me._fermerVolet();
                    if (typeof childId !== 'undefined') {
                        testextjs.app.getController('App').onLoadNewComponent(childId, childText, '');
                    }
                }
            });
        });

        me._flyoutMenu = Ext.create('Ext.menu.Menu', {
            cls:            'prestige-flyout-menu',
            plain:          true,
            floating:       true,
            focusOnToFront: false,
            items:          items,
            listeners: {
                afterrender: function (menu) {
                    /* Maintenir le panel ouvert tant que la souris est sur le flyout */
                    menu.getEl().on('mouseenter', function () { me._holdPanel(); });
                    menu.getEl().on('mouseleave', function () { me._releasePanel(500); });
                },
                /* 14/12 (plantages de Firefox par manque de memoire a Ferke) : le menu cache etait seulement oublie, jamais
                   detruit ; chaque passage par un sous-menu laissait ~25 composants et ~750 noeuds en memoire jusqu'a la
                   fermeture de l'onglet. Il est detruit juste apres (pas dans son propre evenement hide). */
                hide: function (menu) {
                    if (me._flyoutMenu === menu) {
                        me._flyoutMenu   = null;
                        me._flyoutRecord = null;
                    }
                    Ext.defer(function () { if (!menu.isDestroyed) { menu.destroy(); } }, 1);
                }
            }
        });

        /* Position : à droite du panel, aligné sur la ligne cliquée */
        var navBox = me.getEl().getBox();
        var rowBox = Ext.get(rowEl).getBox();
        me._flyoutMenu.showAt([navBox.x + navBox.width + 1, rowBox.y]);
    },

    /* ---- Profil utilisateur ---- */

    _buildProfileHeader: function () {
        return '<div class="nav-profile-header">'
             + '<span class="nav-profile-avatar" id="nav-avatar-wrap" '
             + 'style="display:flex;align-items:center;justify-content:center">'
             + '<i class="fa-solid fa-user"></i></span>'
             + '<div class="nav-profile-info">'
             + '<div class="nav-profile-name" id="nav-user-name">...</div>'
             + '<div class="nav-profile-role" id="nav-user-role">Profil</div>'
             + '</div>'
             + '<span class="nav-profile-refresh" id="nav-refresh-btn" title="Rafraîchir le menu" '
             + 'style="cursor:pointer;display:inline-flex;align-items:center;justify-content:center;'
             + 'width:26px;height:26px;border-radius:7px;background:rgba(255,255,255,0.08);margin-left:8px">'
             + '<i class="fa-solid fa-arrows-rotate" style="color:#85c1e9;font-size:13px"></i></span>'
             + '<span class="nav-profile-status" title="En ligne"></span>'
             + '</div>';
    },

    _reloadMenu: function () {
        var me = this;
        var refreshEl = Ext.get('nav-refresh-btn');
        var icon = refreshEl ? refreshEl.down('i') : null;
        if (icon) {
            icon.addCls('fa-spin');
        }
        /* Fermer un eventuel flyout ouvert : ses noeuds vont etre detruits par le rechargement */
        if (me._flyoutMenu) {
            me._flyoutMenu.destroy();
            me._flyoutMenu = null;
            me._flyoutRecord = null;
        }
        var store = me.getStore();
        store._menuRetries = 0;
        /*
         * Bug ExtJS 4.2 : au reload d'un TreeStore la vue conserve les anciens noeuds et les
         * nouveaux s'ajoutent a la suite (menus dupliques a chaque clic sur actualiser).
         * On vide explicitement la racine avant le load pour repartir d'un arbre propre.
         */
        var root = store.getRootNode();
        if (root) {
            root.removeAll();
        }
        store.load({
            callback: function () {
                if (icon) {
                    icon.removeCls('fa-spin');
                }
            }
        });
    },

    _loadRealUser: function () {
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/user/account',
            success: function (response) {
                try {
                    var data = Ext.JSON.decode(response.responseText, true);
                    if (!data) return;
                    var info      = data.accountInfo || data;
                    var firstName = info.str_FIRST_NAME || info.firstName || '';
                    var lastName  = info.str_LAST_NAME  || info.lastName  || '';
                    var login     = info.str_LOGIN || info.login || '';
                    var role      = info.str_ROLE  || info.role  || '';
                    var fullName  = (firstName + ' ' + lastName).trim() || login || 'Utilisateur';

                    var nameEl = document.getElementById('nav-user-name');
                    var roleEl = document.getElementById('nav-user-role');
                    if (nameEl) nameEl.textContent = fullName;
                    if (roleEl && role) roleEl.textContent = role;

                    var pic = localStorage.getItem('str_PIC') || '';
                    if (pic && pic !== 'null' && pic.length > 5) {
                        var wrap = document.getElementById('nav-avatar-wrap');
                        if (wrap) {
                            wrap.innerHTML = '<img src="' + pic
                                + '" style="width:100%;height:100%;object-fit:cover;border-radius:8px"'
                                + ' onerror="this.parentNode.innerHTML=\'<i class=&quot;fa-solid fa-user&quot;></i>\'" />';
                        }
                    }
                } catch (e) {}
            },
            failure: function () {}
        });
    },

    /* ---- Icônes colorées ---- */

    _matchIcon: function (text) {
        var lower  = (text || '').toLowerCase();
        var result = null;
        var sorted = PRESTIGE_ICON_MAP.slice().sort(function (a, b) {
            return b.keys[0].length - a.keys[0].length;
        });
        Ext.Array.each(sorted, function (entry) {
            if (result) return;
            Ext.Array.each(entry.keys, function (k) {
                if (lower.indexOf(k) !== -1) { result = entry; return false; }
            });
        });
        return result;
    },

    _applyIcons: function () {
        var me = this;
        if (!me.getEl()) return;
        var nodes = Ext.query('.x-tree-node-text', me.getEl().dom);
        Ext.Array.each(nodes, function (node) {
            if (node.getAttribute('data-fa-done')) return;
            var rawText = node.textContent || node.innerText || '';
            if (!rawText.trim()) return;

            var entry = me._matchIcon(rawText);
            var badge = entry
                ? '<span style="display:inline-flex;align-items:center;justify-content:center;'
                  + 'width:26px;height:26px;border-radius:7px;flex-shrink:0;'
                  + 'background:' + entry.bg + ';margin-right:10px;vertical-align:middle">'
                  + '<i class="fa-solid ' + entry.icon + '" style="color:' + entry.fg + ';font-size:13px"></i>'
                  + '</span>'
                : '<span style="display:inline-flex;align-items:center;justify-content:center;'
                  + 'width:26px;height:26px;border-radius:7px;flex-shrink:0;'
                  + 'background:rgba(107,127,163,0.12);margin-right:10px;vertical-align:middle">'
                  + '<i class="fa-solid fa-circle-dot" style="color:#6b7fa3;font-size:11px"></i>'
                  + '</span>';

            node.innerHTML = badge + '<span style="vertical-align:middle">'
                           + Ext.String.htmlEncode(rawText) + '</span>';
            node.setAttribute('data-fa-done', '1');
        });
    },

    /* ---- Comportement original inchangé ---- */

    callItemMenu: function (parent, component) {
        if (typeof component.data.id !== 'undefined') {
            testextjs.app.getController('App').onLoadNewComponent(
                component.data.id, component.data.text, '');
        }
    },

    onCheckedNodesClick: function () {
        var records = this.getView().getChecked(), names = [];
        Ext.Array.each(records, function (rec) { names.push(rec.get('text')); });
        Ext.MessageBox.show({
            title: 'Selected Nodes',
            msg: names.join('<br />'),
            icon: Ext.MessageBox.INFO
        });
    }
});
