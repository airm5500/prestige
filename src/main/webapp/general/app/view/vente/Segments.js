/* global Ext */

/*
 * Boutons segmentes pour un combo court (theme commun, maquette validee le 30/09) : type et nature de vente.
 *
 * Le combo reste le composant de reference : les controleurs lisent getValue(), posent setValue() et ecoutent 'select'
 * comme avant. Le plugin cache seulement sa zone de saisie et dessine a la place un bouton par ligne du store ; un clic
 * pose la valeur et emet 'select' exactement comme un choix dans la liste. Les changements venus du code (setValue)
 * sont repris a l'ecran, et un combo en lecture seule ou desactive rend les boutons inactifs.
 *
 * Options : libelles (valeur -> texte affiche), exclure (valeurs a ne pas proposer), pastille (point clignotant sur le
 * bouton actif), confirmer (demande du 14/11) : fonction (valeur visee, valeur courante) qui rend le texte de
 * confirmation quand le choix a des consequences, ou rien. Le premier clic ne change rien : le bouton vise affiche ce
 * texte (aucune fenetre) ; un second clic dans les 6 secondes confirme. Video du 22/12 : le temps de la question, le
 * groupe garde sa largeur et ne montre que la question et « Non » ; rien ne bouge sur la ligne. Le combo porte alors confirmationDonnee
 * (= la valeur) pendant le 'select', pour que le controleur sache que l'operateur a confirme.
 */
Ext.define('testextjs.view.vente.Segments', {
    extend: 'Ext.AbstractPlugin',
    alias: 'plugin.segments',
    libelles: null,
    exclure: null,
    pastille: false,
    confirmer: null,
    arme: null,

    init: function (combo) {
        var me = this;
        me.combo = combo;
        combo.addCls('seg-combo');
        combo.on('afterrender', me.monter, me, {single: true});
        /* changement venu d'ailleurs : une question posee avant ne vaut plus */
        combo.on('change', me.redessiner, me);
        combo.on('enable', me.redessiner, me);
        combo.on('disable', me.redessiner, me);
        combo.on('writeablechange', me.redessiner, me);
        /* Ecoute geree par le combo : retiree avec lui (a sa destruction, son store est deja detache). */
        combo.mon(combo.getStore(), 'load', me.redessiner, me);
    },

    monter: function () {
        var me = this, combo = me.combo, store = combo.getStore();
        me.zone = Ext.DomHelper.append(combo.bodyEl, {tag: 'div', cls: 'seg-groupe', role: 'radiogroup'}, true);
        /* mesure reportee (ligne masquee) : reprise a la mise en page suivante du parent, hors de la mise en page en cours */
        if (combo.ownerCt) {
            combo.mon(combo.ownerCt, 'afterlayout', function () {
                if (me.aMesurer) {
                    Ext.defer(me.ajuster, 1, me);
                }
            });
        }
        combo.bodyEl.setStyle('width', 'auto');
        me.zone.on('click', function (e) {
            var bouton = e.getTarget('button.seg-bouton');
            if (bouton && Ext.fly(bouton).hasCls('seg-non')) {
                me.desarmer();
            } else if (bouton) {
                /* detail 0 : choix fait au clavier */
                me.choisir(bouton.getAttribute('data-valeur'), e.browserEvent.detail === 0);
            }
        });
        /* touche gardee enfoncee : ses repetitions ne confirment pas la question qu'elle vient de poser */
        me.zone.dom.addEventListener('keydown', function (ev) {
            if (ev.repeat && (ev.key === 'Enter' || ev.key === ' ')) {
                ev.preventDefault();
            }
        });
        if (!store.getCount() && !store.isLoading()) {
            store.load();
        }
        me.dessiner();
    },

    redessiner: function () {
        this.desarmer(true);
        this.dessiner();
    },

    libelle: function (rec) {
        var me = this, v = String(rec.get(me.combo.valueField));
        if (me.libelles && me.libelles[v]) {
            return me.libelles[v];
        }
        var t = String(rec.get(me.combo.displayField) || '').replace(/_/g, ' ').toLowerCase();
        return t.charAt(0).toUpperCase() + t.slice(1);
    },

    dessiner: function () {
        var me = this, combo = me.combo;
        if (!me.zone || combo.isDestroyed) {
            return;
        }
        var courant = combo.getValue() === null || combo.getValue() === undefined ? '' : String(combo.getValue());
        var inactif = combo.disabled || combo.readOnly;
        var html = [];
        if (me.arme !== null) {
            me.demander(inactif);
            return;
        }
        me.zone.removeCls('seg-question');
        me.zone.dom.style.width = '';
        combo.getStore().each(function (rec) {
            var v = String(rec.get(combo.valueField));
            if (me.exclure && me.exclure.indexOf(v) >= 0 && v !== courant) {
                return;
            }
            var actif = v === courant;
            html.push('<button type="button" class="seg-bouton' + (actif ? ' seg-actif' : '') + '" role="radio" aria-checked="' + actif + '" data-valeur="' + Ext.String.htmlEncode(v) + '"'
                    + (inactif ? ' disabled' : '') + '>'
                    + (actif && me.pastille ? '<span class="seg-point"></span>' : '')
                    + Ext.String.htmlEncode(me.libelle(rec)) + '</button>');
        });
        me.zone.update(html.join(''));
        me.ajuster();
    },

    /* la question et « Non » a la place des boutons, dans la meme largeur */
    demander: function (inactif) {
        var me = this, largeur = me.zone.dom.offsetWidth, fin = inactif ? ' disabled' : '';
        if (largeur && !me.zone.hasCls('seg-question')) {
            me.zone.dom.style.width = largeur + 'px';
        }
        me.zone.addCls('seg-question');
        me.zone.update('<button type="button" class="seg-bouton seg-confirmer" data-valeur="' + Ext.String.htmlEncode(me.arme) + '"' + fin + '>'
                + Ext.String.htmlEncode(me.texteArme) + '</button><button type="button" class="seg-bouton seg-non"' + fin + '>Non</button>');
        /* au clavier, le bouton choisi vient d'etre redessine : le focus reste sur la question ; a la souris, aucun focus
           (l'Entree d'une douchette ne doit pas confirmer) */
        if (me.auClavier && !inactif) {
            me.zone.dom.querySelector('.seg-confirmer').focus();
        }
    },

    /* Le combo prend la largeur de ses boutons : l'espacement avec le champ suivant reste celui de la marge.
       Retour du 19/12 : mesure faite ligne masquee (boutons de largeur 0), le combo gardait 10 px et « Nature » passait
       sur les boutons. On ne mesure que des boutons affiches ; sinon on remesure a la prochaine mise en page du parent
       (ligne de nouveau affichee). */
    ajuster: function () {
        var me = this, combo = me.combo;
        if (!me.zone || combo.isDestroyed || !combo.rendered || me.arme !== null) {
            return;
        }
        var boutons = me.zone.dom.querySelectorAll('button.seg-bouton'), largeur = boutons.length ? 6 + 2 * (boutons.length - 1) : 0, masque = false;
        Ext.each(boutons, function (b) {
            if (!b.offsetWidth) {
                masque = true;
            }
            largeur += b.offsetWidth;
        });
        if (masque || !boutons.length) {
            me.aMesurer = boutons.length > 0;
            return;
        }
        me.aMesurer = false;
        if (Math.abs(combo.getWidth() - largeur) > 1) {
            combo.setWidth(largeur);
            if (combo.ownerCt) {
                combo.ownerCt.updateLayout();
            }
        }
    },

    choisir: function (valeur, clavier) {
        var me = this, combo = me.combo;
        if (combo.disabled || combo.readOnly || String(combo.getValue()) === valeur) {
            return;
        }
        var rec = combo.getStore().findRecord(combo.valueField, valeur, 0, false, false, true);
        if (!rec) {
            return;
        }
        // second clic sur un bouton arme (par le premier clic ou par le controleur) : c'est la confirmation
        var confirme = me.arme === valeur;
        // double-clic : le second clic arrive avant que la question ait pu etre lue
        if (confirme && Date.now() - me.armeLe < 400) {
            return;
        }
        var texte = !confirme && me.confirmer ? me.confirmer(valeur, String(combo.getValue())) : null;
        if (texte) {
            me.armer(valeur, texte, clavier);
            return;
        }
        me.desarmer(true);
        combo.confirmationDonnee = confirme ? valeur : null;
        try {
            combo.setValue(rec.get(combo.valueField));
            combo.fireEvent('select', combo, [rec]);
        } finally {
            combo.confirmationDonnee = null;
        }
    },

    /* premier clic d'un choix a consequences : le bouton affiche la question, un second clic confirme */
    armer: function (valeur, texte, clavier) {
        var me = this;
        me.arme = valeur;
        me.texteArme = texte;
        me.armeLe = Date.now();
        me.auClavier = clavier === true;
        clearTimeout(me.minuteur);
        me.minuteur = setTimeout(function () {
            me.desarmer();
        }, 6000);
        me.dessiner();
    },

    desarmer: function (sansDessin) {
        var me = this;
        clearTimeout(me.minuteur);
        if (me.arme === null) {
            return;
        }
        var vise = me.arme, clavier = me.auClavier && me.zone && me.zone.dom.contains(document.activeElement);
        me.arme = null;
        if (!sansDessin) {
            me.dessiner();
            var bouton = clavier && !me.combo.isDestroyed ? me.zone.dom.querySelector('.seg-bouton[data-valeur="' + vise + '"]') : null;
            if (bouton) {
                bouton.focus();
            }
        }
    }
});
