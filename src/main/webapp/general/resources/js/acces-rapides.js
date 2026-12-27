/* global Ext, testextjs */

/*
 * Suite du plan du 27/12, point 8.
 *  - Bulle de l'ecran de vente : mouvement de caisse (saisi par-dessus la vente, sans la quitter), ventes terminees,
 *    cloture de caisse (une vente en cours est protegee par la fenetre habituelle « mettre en attente / rester »).
 *    Seuls les acces permis a l'utilisateur apparaissent ; aucun acces permis : pas de bulle.
 *  - Bouton « Nouvelle vente » de l'en-tete, des la connexion, pour qui a le menu « Ventes ».
 * La bulle se deplace a la souris ; sa place est gardee sur le poste.
 */
window.PrestigeAccesRapides = (function () {
    'use strict';
    var CLE = 'prestige-bulle-vente', ICONES = {mouvement: 'fa-exchange', ventes: 'fa-list-alt', cloture: 'fa-lock'};
    var bulle = null;

    function lire(suite) {
        Ext.Ajax.request({
            method: 'GET', url: '../api/v1/acces-rapides',
            success: function (rep) {
                var r = Ext.decode(rep.responseText, true);
                if (r && r.success) {
                    suite(r);
                }
            }
        });
    }

    function aller(ecran, donnees) {
        testextjs.app.getController('App').onRedirectTo(ecran, donnees || {});
    }

    function mouvement() {
        /* la fenetre de saisie est celle du menu « Mouvements de Caisse » ; son ecran porte des fonctions qu'elle utilise */
        Ext.require(['testextjs.view.sm_user.mvtcaisse.MvtCaisseManager', 'testextjs.view.sm_user.mvtcaisse.action.add'], function () {
            if (Ext.getCmp('paydebtID')) {
                return;
            }
            Ext.create('testextjs.view.sm_user.mvtcaisse.action.add', {
                odatasource: '', parentview: {onRechClick: Ext.emptyFn}, mode: 'create', titre: 'Effectuer Mouvement de Caisse'
            });
        });
    }

    function agir(a) {
        ouvrir(false);
        if (a.id === 'mouvement') {
            mouvement();
        } else {
            aller(a.ecran);
        }
    }

    function ouvrir(oui) {
        if (!bulle) {
            return;
        }
        bulle.classList.toggle('par-ouverte', oui);
        bulle.querySelector('.par-bouton').setAttribute('aria-expanded', oui ? 'true' : 'false');
    }

    function placer(x, y) {
        var l = bulle.offsetWidth || 46, h = 46;
        x = Math.max(4, Math.min(x, window.innerWidth - l - 4));
        y = Math.max(4, Math.min(y, window.innerHeight - h - 4));
        bulle.style.left = x + 'px';
        bulle.style.top = y + 'px';
        /* le menu s'ouvre du cote ou il y a la place */
        bulle.classList.toggle('par-bas', y < 200);
        bulle.classList.toggle('par-gauche', x > window.innerWidth - 240);
        return [x, y];
    }

    function placeGardee(vue) {
        try {
            var p = JSON.parse(window.localStorage.getItem(CLE));
            if (p && p.length === 2 && isFinite(p[0]) && isFinite(p[1])) {
                return p;
            }
        } catch (e) {
            /* stockage indisponible : place par defaut */
        }
        var cp = Ext.getCmp('content-panel'), b = cp && cp.body ? cp.body.getBox() : vue.getBox();
        return [b.x + 10, b.y + b.height - 56];
    }

    /* fin d'un deplacement en cours (bouton relache, ou ecran ferme pendant le geste) */
    var lacher = null;

    function deplacable(bouton) {
        var depart = null, bouge = false;
        var suivre = function (e) {
            if (Math.abs(e.clientX - depart[0]) + Math.abs(e.clientY - depart[1]) > 5) {
                bouge = true;
            }
            if (bouge) {
                ouvrir(false);
                placer(depart[2] + e.clientX - depart[0], depart[3] + e.clientY - depart[1]);
            }
        }, fin = function () {
            document.removeEventListener('mousemove', suivre, true);
            document.removeEventListener('mouseup', fin, true);
            lacher = null;
            if (bouge && bulle) {
                try {
                    window.localStorage.setItem(CLE, JSON.stringify([bulle.offsetLeft, bulle.offsetTop]));
                } catch (e) {
                    /* la place n'est pas gardee */
                }
            }
        };
        bouton.addEventListener('mousedown', function (e) {
            if (e.button !== 0) {
                return;
            }
            /* le curseur reste dans le champ de la vente (douchette) */
            e.preventDefault();
            bouge = false;
            depart = [e.clientX, e.clientY, bulle.offsetLeft, bulle.offsetTop];
            document.addEventListener('mousemove', suivre, true);
            document.addEventListener('mouseup', fin, true);
            lacher = fin;
        });
        bouton.addEventListener('click', function () {
            if (!bouge) {
                ouvrir(!bulle.classList.contains('par-ouverte'));
            }
            bouge = false;
        });
    }

    function dehors(e) {
        if (bulle && !bulle.contains(e.target)) {
            ouvrir(false);
        }
    }

    function recaler() {
        if (bulle) {
            placer(bulle.offsetLeft, bulle.offsetTop);
        }
    }

    function retirer() {
        if (lacher) {
            lacher();
        }
        if (bulle) {
            bulle.parentNode.removeChild(bulle);
            bulle = null;
            document.removeEventListener('mousedown', dehors, true);
            window.removeEventListener('resize', recaler);
        }
    }

    function monter(vue) {
        retirer();
        lire(function (r) {
            if (!r.actions.length || !vue || vue.isDestroyed || !vue.rendered) {
                return;
            }
            retirer();
            bulle = document.createElement('div');
            bulle.id = 'bulle-acces-rapides';
            bulle.className = 'par-bulle';
            var menu = document.createElement('div');
            menu.className = 'par-menu';
            menu.setAttribute('role', 'menu');
            Ext.each(r.actions, function (a) {
                var b = document.createElement('button');
                b.type = 'button';
                b.setAttribute('role', 'menuitem');
                b.setAttribute('data-acces', a.id);
                b.innerHTML = '<i class="fa ' + (ICONES[a.id] || 'fa-angle-right') + '"></i>';
                b.appendChild(document.createTextNode(a.libelle));
                b.addEventListener('click', function () {
                    agir(a);
                });
                menu.appendChild(b);
            });
            var bouton = document.createElement('button');
            bouton.type = 'button';
            bouton.className = 'par-bouton';
            bouton.title = 'Accès rapides (glisser pour déplacer)';
            bouton.setAttribute('aria-label', 'Accès rapides');
            bouton.setAttribute('aria-expanded', 'false');
            bouton.innerHTML = '<i class="fa fa-bolt"></i>';
            bulle.appendChild(menu);
            bulle.appendChild(bouton);
            document.body.appendChild(bulle);
            deplacable(bouton);
            var p = placeGardee(vue);
            placer(p[0], p[1]);
            document.addEventListener('mousedown', dehors, true);
            window.addEventListener('resize', recaler);
            vue.on('destroy', retirer);
        });
    }

    return {
        monter: monter,
        retirer: retirer,
        /** En-tete : montre le bouton a qui a le menu « Ventes ». */
        bouton: function () {
            lire(function (r) {
                var b = Ext.getCmp('vente-btn');
                if (b && !b.isDestroyed) {
                    b.setVisible(r.vente === true);
                }
            });
        },
        nouvelleVente: function () {
            aller('doventemanager', {isEdit: false, categorie: 'VENTE', record: {}});
        }
    };
})();
